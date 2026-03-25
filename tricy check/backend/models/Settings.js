const mongoose = require('mongoose');

const SettingsSchema = new mongoose.Schema({
  baseFare: { type: Number, required: true, default: 12 },
  perKmRate: { type: Number, required: true, default: 1 },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  lastUpdated: { type: Date, default: Date.now }
});

module.exports = mongoose.model('Settings', SettingsSchema);