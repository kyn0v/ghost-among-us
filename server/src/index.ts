import express from 'express';
import { createServer } from 'http';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import { config } from './config';
import authRoutes from './routes/auth';
import roomRoutes from './routes/rooms';
import noteRoutes from './routes/notes';
import { setupWebSocket } from './ws';

const app = express();
const server = createServer(app);

// Trust proxy (behind Nginx)
app.set('trust proxy', 1);

// Security headers
app.use(helmet());

// CORS
const corsOptions: cors.CorsOptions = {
  origin: config.nodeEnv === 'production'
    ? ['https://servicewechat.com']
    : '*',
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
};
app.use(cors(corsOptions));

// Logging
app.use(morgan(config.nodeEnv === 'production' ? 'combined' : 'dev'));

// Body parser
app.use(express.json({ limit: '1mb' }));

// Rate limiting
const limiter = rateLimit({
  windowMs: 60 * 1000,
  max: 200,
  standardHeaders: true,
  legacyHeaders: false,
});
app.use(limiter);

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/rooms', roomRoutes);
app.use('/api/notes', noteRoutes);

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// 404
app.use((_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// Error handler
app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('Unhandled error:', err);
  res.status(500).json({ error: 'Internal server error' });
});

// WebSocket
setupWebSocket(server);

// Start server
const host = config.nodeEnv === 'production' ? '127.0.0.1' : '0.0.0.0';
server.listen(config.port, host, () => {
  console.log(`Ghost Among Us server running on ${host}:${config.port} [${config.nodeEnv}]`);
});

export default app;
