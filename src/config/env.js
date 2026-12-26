const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const config = {
  port: parseInt(process.env.PORT, 10) || 5000,
  nodeEnv: process.env.NODE_ENV || 'development',
  publicBaseUrl: (process.env.PUBLIC_BASE_URL || `http://localhost:${process.env.PORT || 5000}`).replace(/\/+$/, ''),
  mongoUri: process.env.MONGODB_URI || '',
  maxFileSizeMb: parseFloat(process.env.MAX_FILE_SIZE_MB) || 5,
  maxFileSizeBytes: (parseFloat(process.env.MAX_FILE_SIZE_MB) || 5) * 1024 * 1024,
  uploadDir: path.resolve(process.cwd(), process.env.UPLOAD_DIR || 'uploads'),
  telegram: {
    botToken: (process.env.TELEGRAM_BOT_TOKEN || '').trim(),
    channelId: (process.env.TELEGRAM_CHANNEL_ID || '').trim(),
    syncMode: (process.env.TELEGRAM_SYNC_MODE || 'polling').trim().toLowerCase(),
    webhookSecret: (process.env.TELEGRAM_WEBHOOK_SECRET || '').trim(),
    pollIntervalMs: Math.max(1500, parseInt(process.env.TELEGRAM_POLL_INTERVAL_MS, 10) || 3000),
  },
};

function isTelegramConfigured() {
  return Boolean(config.telegram.botToken && config.telegram.channelId);
}

module.exports = {
  config,
  isTelegramConfigured,
};

