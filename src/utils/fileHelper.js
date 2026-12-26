const fs = require('fs');
const path = require('path');
const { config } = require('../config/env');

function ensureUploadDir() {
  if (!fs.existsSync(config.uploadDir)) {
    fs.mkdirSync(config.uploadDir, { recursive: true });
  }
}

function getSafeFilePath(filename) {
  if (!filename || typeof filename !== 'string') return null;
  const base = path.basename(filename);
  const fullPath = path.resolve(config.uploadDir, base);
  if (!fullPath.startsWith(config.uploadDir)) {
    return null;
  }
  return fullPath;
}

async function deleteUploadedFile(filename) {
  const filePath = getSafeFilePath(filename);
  if (!filePath) return false;
  try {
    await fs.promises.unlink(filePath);
    return true;
  } catch (err) {
    if (err.code === 'ENOENT') {
      return false;
    }
    console.warn(`[FileHelper] Failed to delete file "${filename}":`, err.message);
    return false;
  }
}

function buildPublicImageUrl(filename) {
  if (!filename) return null;
  return `/uploads/${encodeURIComponent(path.basename(filename))}`;
}

module.exports = {
  ensureUploadDir,
  getSafeFilePath,
  deleteUploadedFile,
  buildPublicImageUrl,
};

