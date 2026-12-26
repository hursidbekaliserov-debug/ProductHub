const path = require('path');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');

const { config } = require('./config/env');
const { connectDatabase, disconnectDatabase, getDatabaseStatus } = require('./config/database');
const { ensureUploadDir } = require('./utils/fileHelper');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');
const productRoutes = require('./routes/productRoutes');
const telegramRoutes = require('./routes/telegramRoutes');
const telegramService = require('./services/telegramService');

const app = express();

// Ensure uploads directory exists on boot
ensureUploadDir();

// Security & middleware
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    contentSecurityPolicy: false,
  })
);
app.use(cors());
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));
if (config.nodeEnv !== 'test') {
  app.use(morgan('dev'));
}

// Static assets
app.use('/uploads', express.static(config.uploadDir, { maxAge: '7d' }));
app.use(express.static(path.resolve(process.cwd(), 'public')));

// Health endpoint (never exposes secrets!)
app.get('/api/health', async (_req, res) => {
  res.json({
    success: true,
    status: 'ok',
    uptimeSeconds: Math.floor(process.uptime()),
    database: getDatabaseStatus(),
    telegramConfigured: telegramService.configured,
    timestamp: new Date().toISOString(),
  });
});

// REST API routes
app.use('/api/products', productRoutes);
app.use('/api/telegram', telegramRoutes);

// SPA fallback for frontend
app.get('/', (_req, res) => {
  res.sendFile(path.resolve(process.cwd(), 'public', 'index.html'));
});

// 404 for unknown API routes
app.use('/api/*', notFoundHandler);
app.use(errorHandler);

let server = null;

async function startServer() {
  try {
    await connectDatabase();

    server = app.listen(config.port, () => {
      console.log(`[Server] Running on http://localhost:${config.port}`);
      console.log(`[Server] Upload limit: ${config.maxFileSizeMb} MB -> ${config.uploadDir}`);
    });

    // Start Telegram polling if configured
    telegramService.startPolling().catch((err) => {
      console.warn('[Telegram] Startup warning:', err.message);
    });
  } catch (err) {
    console.error('[Server] Fatal startup error:', err.message);
    process.exit(1);
  }
}

async function gracefulShutdown(signal) {
  console.log(`\n[Server] Received ${signal}. Shutting down gracefully...`);
  telegramService.stopPolling();

  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  await disconnectDatabase();
  process.exit(0);
}

process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));

startServer();

module.exports = app;

