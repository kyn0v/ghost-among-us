import { Router, Request, Response } from 'express';
import db from '../db';
import { auth } from '../middleware/auth';

const router = Router();

// PUT /:roomCode — upsert note (one per user per room)
router.put('/:roomCode', auth, (req: Request, res: Response) => {
  const roomCode = req.params.roomCode as string;
  const { content } = req.body;
  const userId = req.user!.id;

  const room = db.prepare('SELECT id FROM rooms WHERE code = ?').get(roomCode) as { id: number } | undefined;
  if (!room) {
    res.status(404).json({ error: 'Room not found' });
    return;
  }

  db.prepare(`
    INSERT INTO notes (room_id, user_id, content, updated_at)
    VALUES (?, ?, ?, datetime('now'))
    ON CONFLICT(room_id, user_id)
    DO UPDATE SET content = excluded.content, updated_at = datetime('now')
  `).run(room.id, userId, content ?? '');

  res.json({ ok: true });
});

// GET /:roomCode — get note for current user in this room
router.get('/:roomCode', auth, (req: Request, res: Response) => {
  const roomCode = req.params.roomCode as string;
  const userId = req.user!.id;

  const room = db.prepare('SELECT id FROM rooms WHERE code = ?').get(roomCode) as { id: number } | undefined;
  if (!room) {
    res.status(404).json({ error: 'Room not found' });
    return;
  }

  const note = db.prepare(
    'SELECT content, updated_at FROM notes WHERE room_id = ? AND user_id = ?'
  ).get(room.id, userId);

  res.json({ note: note || null });
});

export default router;
