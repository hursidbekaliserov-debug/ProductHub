const mongoose = require('mongoose');

const syncStateSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      required: true,
      unique: true,
    },
    lastUpdateId: {
      type: Number,
      default: 0,
    },
    lastSyncAt: {
      type: Date,
      default: null,
    },
    lastError: {
      type: String,
      default: null,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

const SyncState = mongoose.model('SyncState', syncStateSchema);

module.exports = SyncState;

