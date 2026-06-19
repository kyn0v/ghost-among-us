import { Router, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import https from 'https';
import crypto from 'crypto';
import { config } from '../config';
import db from '../db';
import { auth } from '../middleware/auth';

const router = Router();

interface WxSessionResponse {
  openid?: string;
  session_key?: string;
  errcode?: number;
  errmsg?: string;
}

function wxCode2Session(code: string): Promise<WxSessionResponse> {
  const url = `https://api.weixin.qq.com/sns/jscode2session?appid=${config.wxAppId}&secret=${config.wxSecret}&js_code=${code}&grant_type=authorization_code`;
  return new Promise((resolve, reject) => {
    https.get(url, (resp) => {
      let data = '';
      resp.on('data', (chunk) => { data += chunk; });
      resp.on('end', () => {
        try { resolve(JSON.parse(data)); }
        catch { reject(new Error('Failed to parse WeChat response')); }
      });
    }).on('error', reject);
  });
}

function generateTokens(user: { id: number; openid: string }) {
  const accessToken = jwt.sign(
    { id: user.id, openid: user.openid },
    config.jwtSecret,
    { expiresIn: '2h' }
  );
  const refreshToken = jwt.sign(
    { id: user.id, openid: user.openid },
    config.jwtRefreshSecret,
    { expiresIn: '30d' }
  );
  return { accessToken, refreshToken };
}

// POST /login
router.post('/login', async (req: Request, res: Response) => {
  try {
    const { code } = req.body;
    if (!code) {
      res.status(400).json({ error: 'Missing code' });
      return;
    }

    let openid: string;
    const wxRes = await wxCode2Session(code);
    if (!wxRes.openid) {
      if (config.nodeEnv !== 'development') {
        res.status(401).json({ error: 'WeChat login failed' });
        return;
      }
      // Dev-only fallback: use code as a pseudo-openid
      openid = `dev_${code}`;
    } else {
      openid = wxRes.openid;
    }

    const upsert = db.prepare(`
      INSERT INTO users (openid) VALUES (?)
      ON CONFLICT(openid) DO UPDATE SET openid = excluded.openid
      RETURNING id, openid, nickname, avatar_url
    `);
    const user = upsert.get(openid) as { id: number; openid: string; nickname: string; avatar_url: string };

    const tokens = generateTokens(user);
    res.json({
      ...tokens,
      user: { id: user.id, nickname: user.nickname, avatar_url: user.avatar_url },
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Internal server error' });
  }
});

// POST /refresh
router.post('/refresh', (req: Request, res: Response) => {
  try {
    const { refreshToken } = req.body;
    if (!refreshToken) {
      res.status(400).json({ error: 'Missing refreshToken' });
      return;
    }

    const payload = jwt.verify(refreshToken, config.jwtRefreshSecret) as { id: number; openid: string };
    const user = db.prepare('SELECT id, openid FROM users WHERE id = ?').get(payload.id) as { id: number; openid: string } | undefined;
    if (!user) {
      res.status(401).json({ error: 'User not found' });
      return;
    }

    const accessToken = jwt.sign(
      { id: user.id, openid: user.openid },
      config.jwtSecret,
      { expiresIn: '2h' }
    );
    res.json({ accessToken });
  } catch {
    res.status(401).json({ error: 'Invalid or expired refresh token' });
  }
});

// POST /login-web — web (H5) login with nickname
router.post('/login-web', (req: Request, res: Response) => {
  try {
    const { nickname, webId } = req.body;
    if (!nickname || !nickname.trim()) {
      res.status(400).json({ error: 'Missing nickname' });
      return;
    }

    // Reuse existing webId or generate a new one
    const openid = webId && typeof webId === 'string' && webId.startsWith('web_')
      ? webId
      : `web_${crypto.randomBytes(8).toString('hex')}`;

    const upsert = db.prepare(`
      INSERT INTO users (openid, nickname) VALUES (?, ?)
      ON CONFLICT(openid) DO UPDATE SET nickname = excluded.nickname
      RETURNING id, openid, nickname, avatar_url
    `);
    const user = upsert.get(openid, nickname.trim()) as { id: number; openid: string; nickname: string; avatar_url: string };

    const tokens = generateTokens(user);
    res.json({
      ...tokens,
      webId: openid,
      user: { id: user.id, nickname: user.nickname, avatar_url: user.avatar_url },
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Internal server error' });
  }
});

// GET /me
router.get('/me', auth, (req: Request, res: Response) => {
  const user = db.prepare('SELECT id, nickname, avatar_url, created_at FROM users WHERE id = ?').get(req.user!.id);
  if (!user) {
    res.status(404).json({ error: 'User not found' });
    return;
  }
  res.json({ user });
});

// PUT /me
router.put('/me', auth, (req: Request, res: Response) => {
  const { nickname, avatar_url } = req.body;
  const updates: string[] = [];
  const params: any[] = [];

  if (nickname !== undefined) { updates.push('nickname = ?'); params.push(nickname); }
  if (avatar_url !== undefined) { updates.push('avatar_url = ?'); params.push(avatar_url); }

  if (updates.length === 0) {
    res.status(400).json({ error: 'Nothing to update' });
    return;
  }

  params.push(req.user!.id);
  db.prepare(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`).run(...params);
  const user = db.prepare('SELECT id, nickname, avatar_url, created_at FROM users WHERE id = ?').get(req.user!.id);
  res.json({ user });
});

export default router;
