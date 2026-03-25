const mongoose = require('mongoose');

const ticketSchema = new mongoose.Schema({
  passengerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  driverId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, // Optional (if reported during/after a ride)
  bookingId: { type: mongoose.Schema.Types.ObjectId, ref: 'Booking' }, // Optional
  
  type: { 
    type: String, 
    enum: ['SOS', 'Complaint', 'Lost Item', 'Feedback', 'Other'], 
    required: true 
  },
  priority: { 
    type: String, 
    enum: ['Low', 'Medium', 'High', 'CRITICAL'], 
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

  // === THE FIX: AUDIT TRAIL MEMORY ===
  handledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, // Tracks which Admin investigated/resolved it

}, { timestamps: true });

module.exports = mongoose.model('Ticket', ticketSchema);