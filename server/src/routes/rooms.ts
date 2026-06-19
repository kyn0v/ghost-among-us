import { Router, Request, Response } from 'express';
import db from '../db';
import { auth } from '../middleware/auth';
import { broadcastRoom, getWsOnlineCount } from '../ws';

const router = Router();

function code(req: Request): string {
  return req.params.code as string;
}

// ── Helpers ──────────────────────────────────────────────────────────

interface RoomRow {
  id: number; code: string; status: string; god_user_id: number | null;
  god_view_on: number; word_length: number | null;
  word_a: string | null; word_b: string | null;
  majority_count: number | null; minority_count: number | null; ghost_count: number | null;
  created_at: string; updated_at: string;
}

interface SeatRow {
  id: number; room_id: number; seat_index: number; user_id: number | null;
  role: string | null; is_eliminated: number;
}

function generateRoomCode(): string {
  // 2-digit code: 10-99
  const code = String(Math.floor(Math.random() * 90) + 10);
  const existing = db.prepare('SELECT id FROM rooms WHERE code = ? AND status != ?').get(code, 'finished');
  if (existing) return generateRoomCode();
  return code;
}

function touchRoom(roomId: number) {
  db.prepare("UPDATE rooms SET updated_at = datetime('now') WHERE id = ?").run(roomId);
}

function getRoom(code: string): RoomRow | undefined {
  return db.prepare('SELECT * FROM rooms WHERE code = ?').get(code) as RoomRow | undefined;
}

function getSeats(roomId: number): SeatRow[] {
  return db.prepare('SELECT * FROM seats WHERE room_id = ? ORDER BY seat_index').all(roomId) as SeatRow[];
}

function getPlayerSeats(roomId: number): SeatRow[] {
  return db.prepare('SELECT * FROM seats WHERE room_id = ? AND seat_index >= 0 ORDER BY seat_index').all(roomId) as SeatRow[];
}

function getUserSeat(roomId: number, userId: number): SeatRow | undefined {
  return db.prepare('SELECT * FROM seats WHERE room_id = ? AND user_id = ?').get(roomId, userId) as SeatRow | undefined;
}

function shuffleArray<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ── Online presence tracking (in-memory) ────────────────────────────
const roomPresence = new Map<number, Map<number, number>>() // roomId -> Map<userId, timestamp>

function touchPresence(roomId: number, userId: number) {
  if (!roomPresence.has(roomId)) roomPresence.set(roomId, new Map())
  roomPresence.get(roomId)!.set(userId, Date.now())
}

function getOnlineCount(roomId: number, roomCode: string): number {
  // Unique user IDs from HTTP polling presence
  const presenceUsers = new Set<number>()
  const map = roomPresence.get(roomId)
  if (map) {
    const cutoff = Date.now() - 15000
    for (const [uid, ts] of map) {
      if (ts >= cutoff) presenceUsers.add(uid)
      else map.delete(uid)
    }
  }
  // WS-connected users are also online
  const wsCount = getWsOnlineCount(roomCode)
  return Math.max(presenceUsers.size, wsCount)
}

// ── Build personalized room view (shared by GET and WebSocket broadcast) ──
export function buildRoomView(roomCode: string, userId: number) {
  const room = getRoom(roomCode);
  if (!room) return null;

  const seats = getSeats(room.id);
  const isGod = room.god_user_id === userId;

  // Batch fetch all user data
  const userIds = [...new Set(seats.filter(s => s.user_id).map(s => s.user_id!))];
  const userMap = new Map<number, { nickname: string; avatar_url: string }>();
  if (userIds.length > 0) {
    const placeholders = userIds.map(() => '?').join(',');
    const users = db.prepare(
      `SELECT id, nickname, avatar_url FROM users WHERE id IN (${placeholders})`
    ).all(...userIds) as { id: number; nickname: string; avatar_url: string }[];
    for (const u of users) userMap.set(u.id, { nickname: u.nickname, avatar_url: u.avatar_url });
  }

  const seatsView = seats.map(s => {
    const base: any = { seat_index: s.seat_index, user_id: s.user_id, is_eliminated: s.is_eliminated };
    if (s.user_id) {
      const u = userMap.get(s.user_id);
      if (u) { base.nickname = u.nickname; base.avatar_url = u.avatar_url; }
    }
    if (isGod || room.status === 'finished' || (s.user_id === userId && s.seat_index >= 0)) {
      base.role = s.role;
      if (s.role === 'majority') base.word = room.word_a;
      else if (s.role === 'minority') base.word = room.word_b;
      else if (s.role === 'ghost') base.word = null;
    }
    return base;
  });

  const roomView: any = {
    code: room.code, status: room.status,
    god_user_id: room.god_user_id, god_view_on: room.god_view_on,
    word_length: room.word_length,
    majority_count: room.majority_count, minority_count: room.minority_count, ghost_count: room.ghost_count,
    created_at: room.created_at, updated_at: room.updated_at,
  };
  if (isGod || room.status === 'finished') {
    roomView.word_a = room.word_a;
    roomView.word_b = room.word_b;
  }

  return { room: roomView, seats: seatsView, myUserId: userId, onlineCount: getOnlineCount(room.id, roomCode) };
}

// ── Routes ───────────────────────────────────────────────────────────

// POST / — create room
router.post('/', auth, (req: Request, res: Response) => {
  const code = generateRoomCode();
  const result = db.prepare('INSERT INTO rooms (code) VALUES (?)').run(code);
  const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(result.lastInsertRowid) as RoomRow;
  res.json({ room });
});

// GET /:code — get room state
router.get('/:code', auth, (req: Request, res: Response) => {
  const room = getRoom(code(req));
  if (!room) { res.status(404).json({ error: 'Room not found' }); return; }
  touchPresence(room.id, req.user!.id);
  const view = buildRoomView(code(req), req.user!.id);
  if (!view) { res.status(404).json({ error: 'Room not found' }); return; }
  res.json(view);
});

// POST /test — create a test room with fake players (reuses fixed code 'test', cleans up old one)
router.post('/test', auth, (req: Request, res: Response) => {
  const TEST_ROOM_CODE = 'test';
  const userId = req.user!.id;

  // Clean up existing test room
  const existing = db.prepare("SELECT id FROM rooms WHERE code = ?").get(TEST_ROOM_CODE) as RoomRow | undefined;
  if (existing) {
    db.prepare('DELETE FROM seats WHERE room_id = ?').run(existing.id);
    db.prepare('DELETE FROM rooms WHERE id = ?').run(existing.id);
    roomPresence.delete(existing.id);
  }

  // Create fresh test room
  const result = db.prepare("INSERT INTO rooms (code, status) VALUES (?, 'seating')").run(TEST_ROOM_CODE);
  const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(result.lastInsertRowid) as RoomRow;

  // Ensure test users exist
  const testNames = ['小明', '小红', '小刚', '小丽', '小强', '小芳', '小龙', '小雪', '小杰', '小美'];
  const testUserIds: number[] = [];
  for (let i = 0; i < testNames.length; i++) {
    const existing = db.prepare("SELECT id FROM users WHERE openid = ?").get(`test_user_${i}`) as { id: number } | undefined;
    if (existing) {
      testUserIds.push(existing.id);
    } else {
      const r = db.prepare("INSERT INTO users (openid, nickname, avatar_url) VALUES (?, ?, ?)").run(
        `test_user_${i}`, testNames[i], ''
      );
      testUserIds.push(Number(r.lastInsertRowid));
    }
  }

  // God sits at seat -1
  db.prepare('INSERT INTO seats (room_id, seat_index, user_id) VALUES (?, -1, ?)').run(room.id, userId);
  db.prepare('UPDATE rooms SET god_user_id = ? WHERE id = ?').run(userId, room.id);

  // Test users sit at seats 0-9
  for (let i = 0; i < testUserIds.length; i++) {
    db.prepare('INSERT INTO seats (room_id, seat_index, user_id) VALUES (?, ?, ?)').run(room.id, i, testUserIds[i]);
  }

  res.json({ room: { ...room, status: 'seating', god_user_id: userId }, code: TEST_ROOM_CODE });
});

// POST /:code/join — join room. 'default' code auto-creates a single shared room
router.post('/:code/join', auth, (req: Request, res: Response) => {
  let room = getRoom(code(req));
  
  // Auto-create default room if not exists (INSERT OR IGNORE prevents duplicates)
  if (!room && code(req) === 'default') {
    try {
      db.prepare("INSERT OR IGNORE INTO rooms (code, status) VALUES ('default', 'waiting')").run();
    } catch {}
    room = getRoom('default')!;
  }
  
  if (!room) { res.status(404).json({ error: 'Room not found' }); return; }

  // Auto-reset if game is over or stale (no activity for 30+ minutes without god)
  const isGameActive = ['setting', 'playing', 'finished'].includes(room.status);
  const updatedAt = new Date(room.updated_at + 'Z').getTime();
  const staleMs = 30 * 60 * 1000; // 30 minutes
  const isStale = Date.now() - updatedAt > staleMs;

  if ((room.status === 'finished') || (isGameActive && isStale)) {
    // Reset to fresh waiting state
    db.prepare(`UPDATE rooms SET status = 'waiting', god_view_on = 0,
      god_user_id = NULL, word_length = NULL, word_a = NULL, word_b = NULL,
      majority_count = NULL, minority_count = NULL, ghost_count = NULL,
      updated_at = datetime('now') WHERE id = ?`
    ).run(room.id);
    db.prepare('DELETE FROM seats WHERE room_id = ?').run(room.id);
    roomPresence.delete(room.id);
    room = getRoom(room.code)!;
  }

  // If room has stale seats but no god, reset seats
  if (['waiting', 'seating'].includes(room.status) && !room.god_user_id) {
    db.prepare('DELETE FROM seats WHERE room_id = ? AND seat_index >= 0').run(room.id);
    db.prepare("UPDATE rooms SET status = 'waiting', updated_at = datetime('now') WHERE id = ?").run(room.id);
    room = getRoom(room.code)!;
  }

  // Players just join — seats are created by god via /init-seats
  touchPresence(room.id, req.user!.id);
  res.json({ ok: true, roomCode: room.code, room });
  broadcastRoom(room.code);
});

// POST /:code/leave — leave room (unsit, clear god if applicable)
router.post('/:code/leave', auth, (req: Request, res: Response) => {
  const room = getRoom(code(req));
  if (!room) { res.status(404).json({ error: 'Room not found' }); return; }

  const userId = req.user!.id;

  // Only allow leaving before game starts
  if (!['waiting', 'seating'].includes(room.status)) {
    res.json({ ok: true, action: 'game_in_progress' }); return;
  }

  // Remove user's seat
  const seat = getUserSeat(room.id, userId);
  if (seat) {
    db.prepare('UPDATE seats SET user_id = NULL WHERE id = ?').run(seat.id);
  }

  // If user was god, clear god status and reset to waiting
  if (room.god_user_id === userId) {
    db.prepare(`UPDATE rooms SET god_user_id = NULL, status = 'waiting', updated_at = datetime('now') WHERE id = ?`).run(room.id);
    // Clear all player seats since god left
    db.prepare('DELETE FROM seats WHERE room_id = ? AND seat_index >= 0').run(room.id);
    // Delete god seat too
    db.prepare('DELETE FROM seats WHERE room_id = ? AND seat_index = -1').run(room.id);
  } else {
    touchRoom(room.id);
  }

  // Remove from presence
  const map = roomPresence.get(room.id);
  if (map) map.delete(userId);

  res.json({ ok: true, action: 'left' });
  broadcastRoom(code(req));
});

// POST /:code/seat — sit or unsit
router.post('/:code/seat', auth, (req: Request, res: Response) => {
  const room = getRoom(code(req));
  if (!room) { res.status(404).json({ error: 'Room not found' }); return; }
  if (!['waiting', 'seating'].includes(room.status)) {
    res.status(400).json({ error: 'Cannot change seats in current state' }); return;
  }

  const { seatIndex } = req.body;
  if (seatIndex === undefined || seatIndex === null) {
    res.status(400).json({ error: 'Missing seatIndex' }); return;
  }

  const userId = req.user!.id;

  // Check if user already sits somewhere in this room
  const existingSeat = getUserSeat(room.id, userId);

  // Unsit: if user clicks their current seat
  if (existingSeat && existingSeat.seat_index === seatIndex) {
    if (seatIndex === -1) {
      // God seat: delete and clear god_user_id
      db.prepare('DELETE FROM seats WHERE id = ?').run(existingSeat.id);
      db.prepare('UPDATE rooms SET god_user_id = NULL WHERE id = ?').run(room.id);
    } else {
      // Player seat: keep the seat row but clear user_id (seat stays visible but empty)
      db.prepare('UPDATE seats SET user_id = NULL WHERE id = ?').run(existingSeat.id);
    }
    touchRoom(room.id);
    res.json({ ok: true, action: 'unsit' });
    broadcastRoom(code(req));
    return;
  }

  // Check if target seat is occupied by someone else (NULL user_id = empty seat)
  const targetOccupied = db.prepare(
    'SELECT * FROM seats WHERE room_id = ? AND seat_index = ? AND user_id IS NOT NULL'
  ).get(room.id, seatIndex) as SeatRow | undefined;
  if (targetOccupied && targetOccupied.user_id !== userId) {
    res.status(400).json({ error: 'Seat is already occupied' }); return;
  }

  // Remove existing seat for this user if switching
  if (existingSeat) {
    if (existingSeat.seat_index === -1) {
      db.prepare('DELETE FROM seats WHERE id = ?').run(existingSeat.id);
      db.prepare('UPDATE rooms SET god_user_id = NULL WHERE id = ?').run(room.id);
    } else {
      // Keep seat row, just clear user_id
      db.prepare('UPDATE seats SET user_id = NULL WHERE id = ?').run(existingSeat.id);
    }
  }

  // Sit down: reuse existing empty seat if available, otherwise insert
  const emptyTarget = db.prepare(
    'SELECT * FROM seats WHERE room_id = ? AND seat_index = ? AND user_id IS NULL'
  ).get(room.id, seatIndex) as SeatRow | undefined;

  if (emptyTarget) {
    db.prepare('UPDATE seats SET user_id = ? WHERE id = ?').run(userId, emptyTarget.id);
  } else {
    db.prepare('INSERT INTO seats (room_id, seat_index, user_id) VALUES (?, ?, ?)').run(room.id, seatIndex, userId);
  }

  // If god seat: update god_user_id, only clear player seats if new god
  if (seatIndex === -1) {
    const isNewGod = room.god_user_id !== userId;
    db.prepare('UPDATE rooms SET god_user_id = ? WHERE id = ?').run(userId, room.id);
    if (isNewGod) {
      db.prepare('DELETE FROM seats WHERE room_id = ? AND seat_index >= 0').run(room.id);
      db.prepare("UPDATE rooms SET status = 'waiting', updated_at = datetime('now') WHERE id = ?").run(room.id);
    }
  }

  touchRoom(room.id);
  res.json({ ok: true, action: 'sit', seatIndex });
  broadcastRoom(code(req));
});

// POST /:code/init-seats — god creates N empty seats
router.post('/:code/init-seats', auth, (req: Request, res: Response) => {
  const room = getRoom(code(req));
  if (!room) { res.status(404).json({ error: 'Room not found' }); return; }
  if (room.god_user_id !== req.user!.id) {
    res.status(403).json({ error: 'Only god can init seats' }); return;
  }
  if (!['waiting', 'seating'].includes(room.status)) {
    res.status(400).json({ error: 'Can only init seats in waiting/seating phase' }); return;
  }

  const { playerCount } = req.body;
  const count = parseInt(playerCount);
  if (!count || count < 3 || count > 20) {
    res.status(400).json({ error: 'playerCount must be between 3 and 20' }); return;
  }

  // Clear existing player seats and create fresh empty ones
  db.prepare('DELETE FROM seats WHERE room_id = ? AND seat_index >= 0').run(room.id);
  const insert = db.prepare('INSERT INTO seats (room_id, seat_index, user_id) VALUES (?, ?, ?)');
  const insertEmpty = db.prepare('INSERT INTO seats (room_id, seat_index) VALUES (?, ?)');

  // For test rooms, auto-fill seats with test users
  if (room.code === 'test') {
    const testNames = ['小明', '小红', '小刚', '小丽', '小强', '小芳', '小龙', '小雪', '小杰', '小美'];
    const insertAll = db.transaction(() => {
      for (let i = 0; i < count; i++) {
        const openid = `test_user_${i}`;
        let testUser = db.prepare("SELECT id FROM users WHERE openid = ?").get(openid) as { id: number } | undefined;
        if (!testUser) {
          const r = db.prepare("INSERT INTO users (openid, nickname, avatar_url) VALUES (?, ?, '')").run(openid, testNames[i] || `测试${i + 1}`);
          testUser = { id: Number(r.lastInsertRowid) };
        }
        insert.run(room.id, i, testUser.id);
      }
    });
    insertAll();
  } else {
    const insertAll = db.transaction(() => {
      for (let i = 0; i < count; i++) insertEmpty.run(room.id, i);
    });
    insertAll();
  }

  // Move to seating if still waiting
  if (room.status === 'waiting') {
    db.prepare("UPDATE rooms SET status = 'seating', updated_at = datetime('now') WHERE id = ?").run(room.id);
  } else {
    touchRoom(room.id);
  }

  res.json({ ok: true, playerCount: count });
  broadcastRoom(code(req));
});

// POST /:code/start — transition to next phase (waiting→seating, seating→setting)
router.post('/:code/start', auth, (req: Request, res: Response) => {
  const room = getRoom(code(req));
  if (!room) { res.status(404).json({ error: 'Room not found' }); return; }
  
  if (room.status === 'waiting') {
    db.prepare("UPDATE rooms SET status = 'seating', updated_at = datetime('now') WHERE id = ?").run(room.id);
    res.json({ ok: true, status: 'seating' });
    broadcastRoom(code(req));
    return;
  }
  
  if (room.status === 'seating') {
    if (!room.god_user_id) {
      res.status(400).json({ error: 'No god assigned' }); return;
    }
    const allSeats = getPlayerSeats(room.id);
    const emptySeats = allSeats.filter(s => s.user_id == null);
    if (emptySeats.length > 0) {
      res.status(400).json({ error: `还有${emptySeats.length}个空位未入座` }); return;
    }
    if (allSeats.length < 3) {
      res.status(400).json({ error: '至少需要3名玩家' }); return;
    }
    db.prepare("UPDATE rooms SET status = 'setting', updated_at = datetime('now') WHERE id = ?").run(room.id);
    res.json({ ok: true, status: 'setting' });
    broadcastRoom(code(req));
    return;
  }
  
  res.status(400).json({ error: `Cannot start from ${room.status} state` });
});

// POST /:code/setup — god sets game parameters
router.post('/:code/setup', auth, (req: Request, res: Response) => {
  const room = getRoom(code(req));
  if (!room) { res.status(404).json({ error: 'Room not found' }); return; }
  if (room.god_user_id !== req.user!.id) {
    res.status(403).json({ error: 'Only god can set up the game' }); return;
  }
  if (room.status !== 'setting') {
    res.status(400).json({ error: 'Room must be in setting state' }); return;
  }

  const { wordLength, wordA, wordB, majorityCount, minorityCount, ghostCount } = req.body;

  // Validate player counts match seated players (seat_index >= 0)
  const playerSeats = getPlayerSeats(room.id);
  const totalPlayers = (majorityCount || 0) + (minorityCount || 0) + (ghostCount || 0);
  if (totalPlayers !== playerSeats.length) {
    res.status(400).json({
      error: `Role counts (${totalPlayers}) must match seated players (${playerSeats.length})`,
    });
    return;
  }

  db.prepare(`
    UPDATE rooms SET
      word_length = ?, word_a = ?, word_b = ?,
      majority_count = ?, minority_count = ?, ghost_count = ?,
      status = 'setting', updated_at = datetime('now')
    WHERE id = ?
  `).run(wordLength, wordA, wordB, majorityCount, minorityCount, ghostCount, room.id);

  res.json({ ok: true, status: 'setting' });
  broadcastRoom(code(req));
});

// POST /:code/assign — god confirms, randomly assign roles
router.post('/:code/assign', auth, (req: Request, res: Response) => {
  const room = getRoom(code(req));
  if (!room) { res.status(404).json({ error: 'Room not found' }); return; }
  if (room.god_user_id !== req.user!.id) {
    res.status(403).json({ error: 'Only god can assign roles' }); return;
  }
  if (room.status !== 'setting') {
    res.status(400).json({ error: 'Room must be in setting state' }); return;
  }

  const playerSeats = getPlayerSeats(room.id);
  const roles: string[] = [];
  for (let i = 0; i < (room.majority_count || 0); i++) roles.push('majority');
  for (let i = 0; i < (room.minority_count || 0); i++) roles.push('minority');
  for (let i = 0; i < (room.ghost_count || 0); i++) roles.push('ghost');

  const shuffled = shuffleArray(roles);

  const assignStmt = db.prepare('UPDATE seats SET role = ? WHERE room_id = ? AND seat_index = ?');
  const assignAll = db.transaction(() => {
    playerSeats.forEach((seat, idx) => {
      assignStmt.run(shuffled[idx], room.id, seat.seat_index);
    });
    db.prepare("UPDATE rooms SET status = 'playing', updated_at = datetime('now') WHERE id = ?").run(room.id);
  });
  assignAll();

  res.json({ ok: true, status: 'playing' });
  broadcastRoom(code(req));
});

// POST /:code/toggle-god-view
router.post('/:code/toggle-god-view', auth, (req: Request, res: Response) => {
  const room = getRoom(code(req));
  if (!room) { res.status(404).json({ error: 'Room not found' }); return; }
  if (room.god_user_id !== req.user!.id) {
    res.status(403).json({ error: 'Only god can toggle view' }); return;
  }

  const newVal = room.god_view_on ? 0 : 1;
  db.prepare("UPDATE rooms SET god_view_on = ?, updated_at = datetime('now') WHERE id = ?").run(newVal, room.id);
  res.json({ ok: true, god_view_on: newVal });
  broadcastRoom(code(req));
});

// POST /:code/eliminate — god directly eliminates a player
router.post('/:code/eliminate', auth, (req: Request, res: Response) => {
  const room = getRoom(code(req));
  if (!room) { res.status(404).json({ error: 'Room not found' }); return; }
  if (room.god_user_id !== req.user!.id) {
    res.status(403).json({ error: 'Only god can eliminate players' }); return;
  }
  if (room.status !== 'playing') {
    res.status(400).json({ error: 'Room must be in playing state' }); return;
  }
  const { seatIndex } = req.body;
  if (seatIndex === undefined || seatIndex === null) {
    res.status(400).json({ error: 'Missing seatIndex' }); return;
  }
  const seat = db.prepare('SELECT * FROM seats WHERE room_id = ? AND seat_index = ? AND is_eliminated = 0').get(room.id, seatIndex) as SeatRow | undefined;
  if (!seat) {
    res.status(400).json({ error: 'Seat not found or already eliminated' }); return;
  }
  db.prepare('UPDATE seats SET is_eliminated = 1 WHERE room_id = ? AND seat_index = ?').run(room.id, seatIndex);

  // Check win conditions (single aggregation query)
  const remaining = db.prepare(`
    SELECT
      SUM(CASE WHEN role = 'ghost' THEN 1 ELSE 0 END) as ghosts,
      SUM(CASE WHEN role = 'majority' THEN 1 ELSE 0 END) as majority,
      SUM(CASE WHEN role = 'minority' THEN 1 ELSE 0 END) as minority
    FROM seats WHERE room_id = ? AND is_eliminated = 0
  `).get(room.id) as { ghosts: number; majority: number; minority: number };

  if (remaining.ghosts === 0 || remaining.majority === 0 || remaining.minority === 0) {
    const winner = remaining.ghosts === 0 ? 'civilians' : 'ghost';
    db.prepare("UPDATE rooms SET status = 'finished', god_view_on = 1, updated_at = datetime('now') WHERE id = ?").run(room.id);
    res.json({ ok: true, status: 'finished', eliminated: seatIndex, winner });
    broadcastRoom(code(req));
    return;
  }

  touchRoom(room.id);
  res.json({ ok: true, status: 'playing', eliminated: seatIndex });
  broadcastRoom(code(req));
});

// POST /:code/reveal — god triggers reveal, show all roles/words
router.post('/:code/reveal', auth, (req: Request, res: Response) => {
  const room = getRoom(code(req));
  if (!room) { res.status(404).json({ error: 'Room not found' }); return; }
  if (room.god_user_id !== req.user!.id) {
    res.status(403).json({ error: 'Only god can reveal' }); return;
  }
  if (room.status !== 'playing') {
    res.status(400).json({ error: 'Not in reveal state' }); return;
  }

  db.prepare("UPDATE rooms SET status = 'finished', god_view_on = 1, updated_at = datetime('now') WHERE id = ?").run(room.id);

  res.json({ ok: true, status: 'finished' });
  broadcastRoom(code(req));
});

// POST /:code/restart — reset room for a new game
router.post('/:code/restart', auth, (req: Request, res: Response) => {
  const room = getRoom(code(req));
  if (!room) { res.status(404).json({ error: 'Room not found' }); return; }
  if (room.god_user_id !== req.user!.id) {
    res.status(403).json({ error: 'Only god can restart' }); return;
  }

  // Reset room state — back to waiting so god can re-init seats
  db.prepare(`
    UPDATE rooms SET
      status = 'waiting', god_view_on = 0,
      word_length = NULL, word_a = NULL, word_b = NULL,
      majority_count = NULL, minority_count = NULL, ghost_count = NULL,
      updated_at = datetime('now')
    WHERE id = ?
  `).run(room.id);

  // Clear all player seats (god seat stays), so god can re-init seats
  db.prepare('DELETE FROM seats WHERE room_id = ? AND seat_index >= 0').run(room.id);
  roomPresence.delete(room.id);

  res.json({ ok: true, status: 'waiting' });
  broadcastRoom(code(req));
});

export default router;
