import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const isProd = process.env.NODE_ENV === 'production';

// Require a variable; in production a missing value is fatal. In development
// an optional fallback keeps local workflows running without real credentials.
function fromEnv(name: string, devFallback?: string): string {
  const val = process.env[name];
  if (val) return val;
  if (isProd || devFallback === undefined) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return devFallback;
}

export const config = {
  port: parseInt(process.env.PORT || '3001', 10),
  jwtSecret: fromEnv('JWT_SECRET', 'dev-only-jwt-secret-do-not-use-in-prod'),
  jwtRefreshSecret: fromEnv('JWT_REFRESH_SECRET', 'dev-only-refresh-secret-do-not-use-in-prod'),
  // No development fallback: WeChat credentials must never be hardcoded.
  wxAppId: fromEnv('WX_APPID', ''),
  wxSecret: fromEnv('WX_SECRET', ''),
  nodeEnv: process.env.NODE_ENV || 'development',
};
