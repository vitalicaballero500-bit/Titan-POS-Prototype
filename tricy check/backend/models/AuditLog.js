const mongoose = require('mongoose');

const auditLogSchema = new mongoose.Schema({
  adminId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  adminName: { type: String, required: true },
  role: { type: String, required: true },
  
  // The specific module where the action happened
  module: { 
    type: String, 
    enum: ['fleet', 'passengers', 'settings', 'reports', 'staff', 'compliance', 'auth', 'map'], 
    required: true 
  },
  
  // A short description (e.g., "Registered New Driver", "Changed Fare Matrix")
  action: { type: String, required: true },
  
  // Extra specific info (e.g., "Body No: 0143", "Base Fare: ₱15")
  details: { type: String },
  
  createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('AuditLog', auditLogSchema);