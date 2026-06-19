import Database, { Database as DatabaseType } from 'better-sqlite3';
import path from 'path';

const dbPath = path.resolve(__dirname, '../data/ghost.db');
const db: DatabaseType = new Database(dbPath);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.pragma('busy_timeout = 5000');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    openid TEXT UNIQUE NOT NULL,
    nickname TEXT DEFAULT '',
    avatar_url TEXT DEFAULT '',
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS rooms (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT UNIQUE NOT NULL,
    status TEXT DEFAULT 'waiting',
    god_user_id INTEGER,
    god_view_on INTEGER DEFAULT 0,
    word_length INTEGER,
    word_a TEXT,
    word_b TEXT,
    majority_count INTEGER,
    minority_count INTEGER,
    ghost_count INTEGER,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS seats (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    room_id INTEGER NOT NULL,
    seat_index INTEGER NOT NULL,
    user_id INTEGER,
    role TEXT,
    is_eliminated INTEGER DEFAULT 0,
    UNIQUE(room_id, seat_index),
    FOREIGN KEY (room_id) REFERENCES rooms(id),
    FOREIGN KEY (user_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS notes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    room_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    content TEXT DEFAULT '',
    updated_at TEXT DEFAULT (datetime('now')),
    UNIQUE(room_id, user_id),
    FOREIGN KEY (room_id) REFERENCES rooms(id),
    FOREIGN KEY (user_id) REFERENCES users(id)
  );

  -- Indexes for hot query paths
  CREATE INDEX IF NOT EXISTS idx_seats_room_id ON seats(room_id);
  CREATE INDEX IF NOT EXISTS idx_seats_room_user ON seats(room_id, user_id);
  CREATE INDEX IF NOT EXISTS idx_users_openid ON users(openid);
`);

export default db;
