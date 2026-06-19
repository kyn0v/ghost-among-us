#!/usr/bin/env tsx
/**
 * Ghost Among Us — Interactive multi-player test CLI
 *
 * Usage:
 *   1. Start the server:  cd server && npm run dev
 *   2. Run this CLI:      cd server && npx tsx test-cli.ts
 *
 * Type "help" for available commands.
 */

import * as readline from 'readline';

// ── Config ──────────────────────────────────────────────────────────
const BASE = process.env.API_URL || 'http://localhost:3001';

const TEST_NAMES = ['小明', '小红', '小刚', '小丽', '小强', '小芳', '小龙', '小雪', '小杰', '小美'];

// ── State ───────────────────────────────────────────────────────────
interface Player {
  index: number;       // 1-10
  name: string;
  token: string;
  userId: number;
}

const players = new Map<number, Player>(); // index → Player
let currentRoom: string | null = null;

// ── HTTP helpers ────────────────────────────────────────────────────
async function api(method: string, path: string, body?: any, token?: string): Promise<any> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const msg = data?.error || data?.message || `HTTP ${res.status}`;
    throw new Error(msg);
  }
  return data;
}

function getPlayer(indexOrName: string): Player | undefined {
  const n = parseInt(indexOrName);
  if (!isNaN(n)) return players.get(n);
  for (const p of players.values()) {
    if (p.name === indexOrName) return p;
  }
  return undefined;
}

function requirePlayer(indexOrName: string): Player {
  const p = getPlayer(indexOrName);
  if (!p) throw new Error(`玩家 "${indexOrName}" 未登录。先用 login ${indexOrName}`);
  return p;
}

function godPlayer(): Player | undefined {
  for (const p of players.values()) {
    if (p.name === '上帝') continue; // not relevant
  }
  return undefined;
}

// ── Display ─────────────────────────────────────────────────────────
function pad(s: string, len: number): string {
  // Handle CJK characters (width 2)
  let w = 0;
  for (const c of s) w += c.charCodeAt(0) > 0x7f ? 2 : 1;
  const need = len - w;
  return need > 0 ? s + ' '.repeat(need) : s;
}

function displayRoom(data: any) {
  if (!data || !data.room) {
    console.log('  (无房间数据)');
    return;
  }
  const r = data.room;
  const seats: any[] = data.seats || [];

  const statusMap: Record<string, string> = {
    waiting: '⏳ 等待中', seating: '💺 入座中', setting: '⚙️ 设词中',
    playing: '🎮 游戏中', finished: '🏁 已结束',
  };

  console.log();
  console.log(`  ╔══════════════════════════════════════════════════╗`);
  console.log(`  ║  房间: ${pad(r.code, 6)} │  状态: ${pad(statusMap[r.status] || r.status, 12)} │  在线: ${data.onlineCount ?? '?'}  ║`);
  console.log(`  ╠══════════════════════════════════════════════════╣`);

  // God info
  const godSeat = seats.find((s: any) => s.seat_index === -1);
  const godName = godSeat?.nickname || (godSeat?.user_id ? `user#${godSeat.user_id}` : '(无)');
  console.log(`  ║  上帝: ${pad(godName, 40)}  ║`);

  // Words info
  if (r.word_a || r.word_b) {
    const counts = `👥${r.majority_count || 0} 🕵️${r.minority_count || 0} 👻${r.ghost_count || 0}`;
    console.log(`  ║  词语: ${pad(`${r.word_a || '?'} / ${r.word_b || '?'}`, 20)} │  ${pad(counts, 18)}  ║`);
  }

  console.log(`  ╠──────────────────────────────────────────────────╣`);

  // Player seats (index >= 0)
  const playerSeats = seats.filter((s: any) => s.seat_index >= 0).sort((a: any, b: any) => a.seat_index - b.seat_index);
  if (playerSeats.length === 0) {
    console.log(`  ║  (暂无座位)                                       ║`);
  } else {
    for (const s of playerSeats) {
      const idx = `#${s.seat_index}`;
      const name = s.nickname || (s.user_id ? `user#${s.user_id}` : '(空座)');
      const role = s.role || '';
      const word = s.word !== undefined ? (s.word === null ? '[???]' : `[${s.word}]`) : '';
      const elim = s.is_eliminated ? ' ❌' : '';
      const line = `${pad(idx, 4)} ${pad(name, 8)} ${pad(role, 10)} ${pad(word, 10)}${elim}`;
      console.log(`  ║  ${pad(line, 48)}  ║`);
    }
  }

  console.log(`  ╚══════════════════════════════════════════════════╝`);
  console.log();
}

async function viewRoom(code: string, player?: Player) {
  // Use the god player or first available player to view
  const viewer = player || findGodPlayer(code) || players.values().next().value;
  if (!viewer) {
    console.log('  ⚠ 没有已登录的玩家来查看房间');
    return;
  }
  try {
    const data = await api('GET', `/api/rooms/${code}`, undefined, viewer.token);
    displayRoom(data);
  } catch (e: any) {
    console.log(`  ❌ 查看房间失败: ${e.message}`);
  }
}

function findGodPlayer(_code: string): Player | undefined {
  // We don't know who's god without querying, so just return first player
  return undefined;
}

// ── Commands ────────────────────────────────────────────────────────

async function cmdLogin(args: string[]) {
  const n = parseInt(args[0]);
  if (!n || n < 1 || n > 10) {
    console.log('  用法: login <1-10>');
    return;
  }
  const name = TEST_NAMES[n - 1];
  const code = `player_${n}`;
  try {
    const data = await api('POST', '/api/auth/login', { code });
    const p: Player = { index: n, name, token: data.accessToken, userId: data.user.id };
    players.set(n, p);
    // Set nickname
    await api('PUT', '/api/auth/me', { nickname: name }, p.token).catch(() => {});
    console.log(`  ✅ 登录成功: ${name} (id=${p.userId})`);
  } catch (e: any) {
    console.log(`  ❌ 登录失败: ${e.message}`);
  }
}

async function cmdLoginAll() {
  console.log('  登录 10 个测试用户...');
  for (let i = 1; i <= 10; i++) {
    await cmdLogin([String(i)]);
  }
  console.log('  ✅ 全部登录完成');
}

function cmdUsers() {
  if (players.size === 0) {
    console.log('  (无已登录用户，使用 login <n> 或 login-all)');
    return;
  }
  console.log('  已登录用户:');
  for (const [idx, p] of [...players.entries()].sort((a, b) => a[0] - b[0])) {
    console.log(`    ${idx}. ${pad(p.name, 8)} id=${p.userId}`);
  }
}

async function cmdCreate(args: string[]) {
  const pIdx = args[0] || '1';
  const p = requirePlayer(pIdx);
  try {
    const data = await api('POST', '/api/rooms', undefined, p.token);
    const code = data.room.code;
    currentRoom = code;
    console.log(`  ✅ ${p.name} 创建了房间 [${code}]`);
  } catch (e: any) {
    console.log(`  ❌ 创建房间失败: ${e.message}`);
  }
}

async function cmdJoin(args: string[]) {
  const code = args[0] || currentRoom;
  if (!code) { console.log('  用法: join <房间号> [玩家号]'); return; }
  const pIdx = args[1] || '1';
  const p = requirePlayer(pIdx);
  currentRoom = code;
  try {
    await api('POST', `/api/rooms/${code}/join`, undefined, p.token);
    console.log(`  ✅ ${p.name} 加入了房间 [${code}]`);
  } catch (e: any) {
    console.log(`  ❌ 加入失败: ${e.message}`);
  }
}

async function cmdJoinAll(args: string[]) {
  const code = args[0] || currentRoom;
  if (!code) { console.log('  用法: join-all <房间号>'); return; }
  currentRoom = code;
  for (const [, p] of [...players.entries()].sort((a, b) => a[0] - b[0])) {
    try {
      await api('POST', `/api/rooms/${code}/join`, undefined, p.token);
      console.log(`  ✅ ${p.name} 加入了房间 [${code}]`);
    } catch (e: any) {
      console.log(`  ❌ ${p.name} 加入失败: ${e.message}`);
    }
  }
}

async function cmdGod(args: string[]) {
  const code = args[0] || currentRoom;
  if (!code) { console.log('  用法: god <房间号> [玩家号]'); return; }
  const pIdx = args[1] || '1';
  const p = requirePlayer(pIdx);
  currentRoom = code;
  try {
    await api('POST', `/api/rooms/${code}/seat`, { seatIndex: -1 }, p.token);
    console.log(`  ✅ ${p.name} 成为了上帝 👑`);
    await viewRoom(code, p);
  } catch (e: any) {
    console.log(`  ❌ 设置上帝失败: ${e.message}`);
  }
}

async function cmdInit(args: string[]) {
  const code = args[0] || currentRoom;
  const count = parseInt(args[1] || args[0]);
  if (!code || !count) { console.log('  用法: init <房间号> <座位数>'); return; }
  currentRoom = code;
  // Find god player (the one who can init)
  const godP = findInitiator(code);
  if (!godP) { console.log('  ⚠ 没有找到上帝玩家来初始化座位'); return; }
  try {
    await api('POST', `/api/rooms/${code}/init-seats`, { playerCount: count }, godP.token);
    console.log(`  ✅ 初始化了 ${count} 个座位`);
    await viewRoom(code, godP);
  } catch (e: any) {
    console.log(`  ❌ 初始化座位失败: ${e.message}`);
  }
}

function findInitiator(_code: string): Player | undefined {
  // Try player 1 first (usually god), then any player
  return players.get(1) || players.values().next().value;
}

async function cmdSit(args: string[]) {
  const code = args[0] || currentRoom;
  const seatIdx = parseInt(args[1]);
  const pIdx = args[2] || '1';
  if (!code || isNaN(seatIdx)) { console.log('  用法: sit <房间号> <座位号> <玩家号>'); return; }
  const p = requirePlayer(pIdx);
  currentRoom = code;
  try {
    await api('POST', `/api/rooms/${code}/seat`, { seatIndex: seatIdx }, p.token);
    console.log(`  ✅ ${p.name} 坐到了座位 #${seatIdx}`);
  } catch (e: any) {
    console.log(`  ❌ 入座失败: ${e.message}`);
  }
}

async function cmdSitAll(args: string[]) {
  const code = args[0] || currentRoom;
  if (!code) { console.log('  用法: sit-all <房间号>'); return; }
  currentRoom = code;

  // Fetch room to see available seats
  const viewer = players.values().next().value;
  if (!viewer) { console.log('  ⚠ 没有已登录玩家'); return; }

  const data = await api('GET', `/api/rooms/${code}`, undefined, viewer.token);
  const emptySeats = (data.seats || [])
    .filter((s: any) => s.seat_index >= 0 && !s.user_id)
    .map((s: any) => s.seat_index)
    .sort((a: number, b: number) => a - b);

  // Get players who are not god (seat_index != -1)
  const godSeat = (data.seats || []).find((s: any) => s.seat_index === -1);
  const godUserId = godSeat?.user_id;

  const available = [...players.values()]
    .filter(p => p.userId !== godUserId)
    .sort((a, b) => a.index - b.index);

  let seated = 0;
  for (let i = 0; i < Math.min(emptySeats.length, available.length); i++) {
    const p = available[i];
    const seatIdx = emptySeats[i];
    try {
      await api('POST', `/api/rooms/${code}/seat`, { seatIndex: seatIdx }, p.token);
      console.log(`  ✅ ${p.name} → 座位 #${seatIdx}`);
      seated++;
    } catch (e: any) {
      console.log(`  ❌ ${p.name} 入座失败: ${e.message}`);
    }
  }
  console.log(`  共入座 ${seated} 人`);
  await viewRoom(code, viewer);
}

async function cmdStart(args: string[]) {
  const code = args[0] || currentRoom;
  if (!code) { console.log('  用法: start <房间号>'); return; }
  const godP = findInitiator(code);
  if (!godP) { console.log('  ⚠ 没有找到上帝玩家'); return; }
  currentRoom = code;
  try {
    const data = await api('POST', `/api/rooms/${code}/start`, undefined, godP.token);
    console.log(`  ✅ 推进到: ${data.status}`);
    await viewRoom(code, godP);
  } catch (e: any) {
    console.log(`  ❌ 推进失败: ${e.message}`);
  }
}

async function cmdWords(args: string[]) {
  const code = args[0] || currentRoom;
  if (!code || args.length < 6) {
    console.log('  用法: words <房间号> <词A> <词B> <多数人数> <少数人数> <鬼人数>');
    console.log('  例: words 42 苹果 梨子 4 1 1');
    return;
  }
  const godP = findInitiator(code);
  if (!godP) { console.log('  ⚠ 没有找到上帝玩家'); return; }
  currentRoom = code;

  const [, wordA, wordB, maj, min, ghost] = args;
  try {
    await api('POST', `/api/rooms/${code}/setup`, {
      wordA, wordB,
      majorityCount: parseInt(maj),
      minorityCount: parseInt(min),
      ghostCount: parseInt(ghost),
    }, godP.token);
    console.log(`  ✅ 设词成功: ${wordA} / ${wordB} (👥${maj} 🕵️${min} 👻${ghost})`);
    await viewRoom(code, godP);
  } catch (e: any) {
    console.log(`  ❌ 设词失败: ${e.message}`);
  }
}

async function cmdAssign(args: string[]) {
  const code = args[0] || currentRoom;
  if (!code) { console.log('  用法: assign <房间号>'); return; }
  const godP = findInitiator(code);
  if (!godP) { console.log('  ⚠ 没有找到上帝玩家'); return; }
  currentRoom = code;
  try {
    await api('POST', `/api/rooms/${code}/assign`, undefined, godP.token);
    console.log('  ✅ 角色已分配，游戏开始！');
    await viewRoom(code, godP);
  } catch (e: any) {
    console.log(`  ❌ 分配角色失败: ${e.message}`);
  }
}

async function cmdEliminate(args: string[]) {
  const code = args[0] || currentRoom;
  const seatIdx = parseInt(args[1]);
  if (!code || isNaN(seatIdx)) { console.log('  用法: eliminate <房间号> <座位号>'); return; }
  const godP = findInitiator(code);
  if (!godP) { console.log('  ⚠ 没有找到上帝玩家'); return; }
  currentRoom = code;
  try {
    const data = await api('POST', `/api/rooms/${code}/eliminate`, { seatIndex: seatIdx }, godP.token);
    console.log(`  ✅ 座位 #${seatIdx} 已淘汰`);
    if (data.winner) {
      console.log(`  🏁 游戏结束！ 获胜方: ${data.winner === 'civilians' ? '平民' : '卧底/鬼'}`);
    }
    await viewRoom(code, godP);
  } catch (e: any) {
    console.log(`  ❌ 淘汰失败: ${e.message}`);
  }
}

async function cmdReveal(args: string[]) {
  const code = args[0] || currentRoom;
  if (!code) { console.log('  用法: reveal <房间号>'); return; }
  const godP = findInitiator(code);
  if (!godP) { console.log('  ⚠ 没有找到上帝玩家'); return; }
  currentRoom = code;
  try {
    await api('POST', `/api/rooms/${code}/reveal`, undefined, godP.token);
    console.log('  ✅ 已揭晓所有角色');
    await viewRoom(code, godP);
  } catch (e: any) {
    console.log(`  ❌ 揭晓失败: ${e.message}`);
  }
}

async function cmdRestart(args: string[]) {
  const code = args[0] || currentRoom;
  if (!code) { console.log('  用法: restart <房间号>'); return; }
  const godP = findInitiator(code);
  if (!godP) { console.log('  ⚠ 没有找到上帝玩家'); return; }
  currentRoom = code;
  try {
    await api('POST', `/api/rooms/${code}/restart`, undefined, godP.token);
    console.log('  ✅ 游戏已重置');
    await viewRoom(code, godP);
  } catch (e: any) {
    console.log(`  ❌ 重置失败: ${e.message}`);
  }
}

async function cmdView(args: string[]) {
  const code = args[0] || currentRoom;
  if (!code) { console.log('  用法: view <房间号> [玩家号]'); return; }
  currentRoom = code;
  const p = args[1] ? getPlayer(args[1]) : undefined;
  await viewRoom(code, p);
}

async function cmdLeave(args: string[]) {
  const code = args[0] || currentRoom;
  const pIdx = args[1] || '1';
  if (!code) { console.log('  用法: leave <房间号> [玩家号]'); return; }
  const p = requirePlayer(pIdx);
  currentRoom = code;
  try {
    await api('POST', `/api/rooms/${code}/leave`, undefined, p.token);
    console.log(`  ✅ ${p.name} 离开了房间 [${code}]`);
  } catch (e: any) {
    console.log(`  ❌ 离开失败: ${e.message}`);
  }
}

async function cmdToggleGodView(args: string[]) {
  const code = args[0] || currentRoom;
  if (!code) { console.log('  用法: god-view <房间号>'); return; }
  const godP = findInitiator(code);
  if (!godP) { console.log('  ⚠ 没有找到上帝玩家'); return; }
  currentRoom = code;
  try {
    const data = await api('POST', `/api/rooms/${code}/toggle-god-view`, undefined, godP.token);
    console.log(`  ✅ 上帝视野: ${data.god_view_on ? '开启' : '关闭'}`);
    await viewRoom(code, godP);
  } catch (e: any) {
    console.log(`  ❌ 切换失败: ${e.message}`);
  }
}

async function cmdQuick(args: string[]) {
  const code = args[0] || 'default';
  const playerCount = parseInt(args[1] || '6');
  console.log(`\n  🚀 快速测试: 房间=${code}, ${playerCount} 个玩家\n`);

  // Step 1: Login all
  console.log('  [1/7] 登录所有用户...');
  await cmdLoginAll();

  // Step 2: Join all
  console.log('\n  [2/7] 所有用户加入房间...');
  await cmdJoinAll([code]);

  // Step 3: Player 1 becomes god
  console.log('\n  [3/7] 玩家1 成为上帝...');
  await cmdGod([code, '1']);

  // Step 4: Init seats
  console.log(`\n  [4/7] 初始化 ${playerCount} 个座位...`);
  await cmdInit([code, String(playerCount)]);

  // Step 5: Sit all (non-god)
  console.log('\n  [5/7] 所有玩家入座...');
  await cmdSitAll([code]);

  // Step 6: Start → seating → setting
  console.log('\n  [6/7] 推进到设词阶段...');
  await cmdStart([code]); // waiting → seating or seating → setting

  // Check if we need another start
  const viewer = players.get(1)!;
  const roomData = await api('GET', `/api/rooms/${code}`, undefined, viewer.token);
  if (roomData.room.status === 'seating') {
    await cmdStart([code]); // seating → setting
  }

  // Step 7: Set words
  const maj = Math.max(1, playerCount - 2);
  const min = 1;
  const ghost = playerCount - maj - min;
  console.log(`\n  [7/7] 设词: 苹果/梨子 (👥${maj} 🕵️${min} 👻${ghost})...`);
  await cmdWords([code, '苹果', '梨子', String(maj), String(min), String(ghost)]);

  console.log('\n  ✅ 快速测试完成！接下来你可以:');
  console.log(`    assign ${code}           - 分配角色并开始游戏`);
  console.log(`    eliminate ${code} <座位号> - 淘汰玩家`);
  console.log(`    reveal ${code}            - 揭晓所有角色`);
  console.log(`    view ${code} <玩家号>     - 查看某玩家视角`);
  console.log();
}

// ── Help ────────────────────────────────────────────────────────────
function cmdHelp() {
  console.log(`
  Ghost Among Us 测试控制台
  ════════════════════════════════════════

  登录:
    login <1-10>              登录第 n 号测试用户
    login-all                 一键登录所有 10 个用户
    users                     查看已登录用户

  房间:
    create [玩家号]            创建新房间
    join <房间号> [玩家号]      加入房间
    join-all <房间号>           所有用户加入房间
    leave <房间号> [玩家号]     离开房间

  座位:
    god <房间号> [玩家号]       指定用户成为上帝（默认玩家1）
    init <房间号> <座位数>      上帝初始化座位
    sit <房间号> <座位号> <玩家号>  指定用户入座
    sit-all <房间号>            所有非上帝用户自动入座

  游戏:
    start <房间号>             推进到下一阶段
    words <房间号> <词A> <词B> <多数> <少数> <鬼>  设词
    assign <房间号>            上帝分配角色，开始游戏
    eliminate <房间号> <座位号>  淘汰某座位玩家
    reveal <房间号>            揭晓所有角色
    restart <房间号>           重新开始
    god-view <房间号>          切换上帝视野

  查看:
    view <房间号> [玩家号]     查看房间状态（指定玩家视角）

  快速测试:
    quick [房间号] [人数]      一键完成准备（默认 default 房间, 6人）

  其他:
    help                      显示此帮助
    exit / quit               退出

  💡 提示:
    - 房间号可省略，会自动使用上次操作的房间
    - 玩家号为 1-10，对应 ${TEST_NAMES.join('、')}
  `);
}

// ── REPL ────────────────────────────────────────────────────────────
async function handleCommand(line: string) {
  const trimmed = line.trim();
  if (!trimmed) return;

  const parts = trimmed.split(/\s+/);
  const cmd = parts[0].toLowerCase();
  const args = parts.slice(1);

  try {
    switch (cmd) {
      case 'help': case 'h': case '?': cmdHelp(); break;
      case 'login': await cmdLogin(args); break;
      case 'login-all': await cmdLoginAll(); break;
      case 'users': case 'u': cmdUsers(); break;
      case 'create': await cmdCreate(args); break;
      case 'join': await cmdJoin(args); break;
      case 'join-all': await cmdJoinAll(args); break;
      case 'leave': await cmdLeave(args); break;
      case 'god': await cmdGod(args); break;
      case 'init': await cmdInit(args); break;
      case 'sit': await cmdSit(args); break;
      case 'sit-all': await cmdSitAll(args); break;
      case 'start': await cmdStart(args); break;
      case 'words': await cmdWords(args); break;
      case 'assign': await cmdAssign(args); break;
      case 'eliminate': case 'elim': await cmdEliminate(args); break;
      case 'reveal': await cmdReveal(args); break;
      case 'restart': await cmdRestart(args); break;
      case 'view': case 'v': await cmdView(args); break;
      case 'god-view': case 'gv': await cmdToggleGodView(args); break;
      case 'quick': case 'q': await cmdQuick(args); break;
      case 'exit': case 'quit': process.exit(0);
      default: console.log(`  未知命令: ${cmd}。输入 help 查看帮助。`);
    }
  } catch (e: any) {
    console.log(`  ❌ 错误: ${e.message}`);
  }
}

// ── Main ────────────────────────────────────────────────────────────
async function main() {
  console.log(`
  👻 Ghost Among Us 测试控制台
  ─────────────────────────────
  服务端: ${BASE}
  输入 help 查看命令列表
  输入 quick 快速开始一局测试
  `);

  // Check server health
  try {
    await api('GET', '/api/health');
    console.log('  ✅ 服务端连接正常\n');
  } catch {
    console.log('  ⚠ 无法连接服务端，请确保已运行: cd server && npm run dev\n');
  }

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    prompt: '👻 > ',
  });

  rl.prompt();

  rl.on('line', async (line) => {
    await handleCommand(line);
    rl.prompt();
  });

  rl.on('close', () => {
    console.log('\n  再见！👋');
    process.exit(0);
  });
}

main();
