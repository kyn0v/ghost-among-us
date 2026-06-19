import { Server as HttpServer } from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import jwt from 'jsonwebtoken';
import { config } from './config';
import { buildRoomView } from './routes/rooms';
import { AuthUser } from './middleware/auth';

// roomCode → Map<userId, WebSocket>
const roomClients = new Map<string, Map<number, WebSocket>>();

// ws → metadata
const wsMeta = new Map<WebSocket, { userId: number; roomCode: string }>();

export function setupWebSocket(server: HttpServer) {
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws, req) => {
    const url = new URL(req.url || '', `http://${req.headers.host}`);
    const roomCode = url.searchParams.get('code');
    const token = url.searchParams.get('token');

    if (!roomCode || !token) {
      ws.close(4001, 'Missing code or token');
      return;
    }

    // Verify JWT
    let user: AuthUser;
    try {
      user = jwt.verify(token, config.jwtSecret) as AuthUser;
    } catch {
      ws.close(4002, 'Invalid token');
      return;
    }

    // Track connection
    if (!roomClients.has(roomCode)) roomClients.set(roomCode, new Map());
    const room = roomClients.get(roomCode)!;

    // Close old connection for same user (e.g. reconnect)
    const existing = room.get(user.id);
    if (existing && existing.readyState === WebSocket.OPEN) {
      existing.close(4003, 'Replaced by new connection');
    }

    room.set(user.id, ws);
    wsMeta.set(ws, { userId: user.id, roomCode });

    // Send initial state
    const view = buildRoomView(roomCode, user.id);
    if (view) {
      ws.send(JSON.stringify({ type: 'room_state', data: view }));
    }

    // Ping/pong keepalive
    const pingInterval = setInterval(() => {
      if (ws.readyState === WebSocket.OPEN) ws.ping();
    }, 30000);

    ws.on('pong', () => { /* client alive */ });

    ws.on('close', () => {
      clearInterval(pingInterval);
      const meta = wsMeta.get(ws);
      if (meta) {
        const clients = roomClients.get(meta.roomCode);
        if (clients) {
          // Only remove if this is still the active socket for this user
          if (clients.get(meta.userId) === ws) {
            clients.delete(meta.userId);
          }
          if (clients.size === 0) roomClients.delete(meta.roomCode);
        }
      }
      wsMeta.delete(ws);
    });

    ws.on('error', () => {
      ws.close();
    });
  });

  console.log('WebSocket server ready on /ws');
}

// Broadcast updated room state to all connected clients in a room
export function broadcastRoom(roomCode: string) {
  const clients = roomClients.get(roomCode);
  if (!clients || clients.size === 0) return;

  for (const [userId, ws] of clients) {
    if (ws.readyState !== WebSocket.OPEN) continue;
    try {
      const view = buildRoomView(roomCode, userId);
      if (view) {
        ws.send(JSON.stringify({ type: 'room_state', data: view }));
      }
    } catch (e) {
      console.error(`WS broadcast error for user ${userId}:`, e);
    }
  }
}

// Get count of active WS connections for a room code
export function getWsOnlineCount(roomCode: string): number {
  const clients = roomClients.get(roomCode);
  if (!clients) return 0;
  let count = 0;
  for (const ws of clients.values()) {
    if (ws.readyState === WebSocket.OPEN) count++;
  }
  return count;
}
