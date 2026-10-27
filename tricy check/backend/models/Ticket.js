const mongoose = require('mongoose');

const ticketSchema = new mongoose.Schema({
  // === THE FIX: UNLOCK TICKET CREATION FOR BOTH ROLES ===
  passengerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, // Removed required: true
  driverId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  bookingId: { type: mongoose.Schema.Types.ObjectId, ref: 'Booking' }, 
  
  // === THE FIX: SYNC DATABASE ENUMS WITH FRONTEND UI ===
  type: { 
    type: String, 
    enum: [
        'General Inquiry', 'Lost Item', 'Driver Complaint', 'Safety Issue', 'App Bug', 'SOS', 'Complaint', 'Feedback', 'Other',
        // PASSENGER POSO VIOLATIONS
        'Overcharging / Fare Violation', 'Reckless Driving', 'Harassment / Rude Behavior', 'Refusal to Convey', 'Lost Item Retrieval',
        // DRIVER POSO VIOLATIONS
        'Unpaid / Shortchanged Fare', 'Rude / Aggressive Passenger', 'Damaged Tricycle', 'No Show / Scam Booking'
    ], 
    required: true 
  },
  priority: { 
    type: String, 
    enum: ['Normal', 'Low', 'Medium', 'High', 'CRITICAL'], 
    required: true 
  },
  description: { type: String, required: true },
  
  status: { 
    type: String, 
    enum: ['Open', 'In Progress', 'Resolved', 'Dismissed'], 
    default: 'Open' 
  },
  
  // For SOS Emergency Live Tracking
  location: {
    lat: { type: Number },
    lng: { type: Number }
  },

  // === THE FIX: DISPATCH UNIT MEMORY ===
  dispatchUnit: { type: String, default: null },

  // === THE FIX: AUDIT TRAIL MEMORY ===
  handledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, // Tracks which Admin investigated/resolved it

  // === THE FIX: RIGHT-TO-REPLY STATEMENT ===
  driverExplanation: { type: String, default: "" },
  driverExplanationSubmittedAt: { type: Date, default: null },

  // === THE FIX: MEDIATED INVESTIGATION MESSENGER THREAD (WITH PHOTO ATTACHMENTS) ===
  messages: [{
    senderId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: false },
    senderRole: { type: String, enum: ['passenger', 'driver', 'admin', 'superadmin', 'dispatcher', 'secretary'], required: true },
    senderName: { type: String, required: true },
    targetChannel: { type: String, enum: ['driver', 'passenger'], required: true },
    message: { type: String, default: "" },
    attachmentUrl: { type: String, default: "" },
    createdAt: { type: Date, default: Date.now }
  }]

}, { timestamps: true });

module.exports = mongoose.model('Ticket', ticketSchema);