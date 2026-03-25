const mongoose = require('mongoose');

const BookingSchema = new mongoose.Schema({
  // Link to the User who booked
  passengerId: { 
    type: mongoose.Schema.Types.ObjectId, 
    ref: 'User',
    required: false 
  },

  // === THE FIX: Add driverId so Mongoose accepts the stamp! ===
  driverId: { 
    type: mongoose.Schema.Types.ObjectId, 
    ref: 'User',
    required: false 
  },

  passengerName: { type: String, required: true },
  
  // Location Data
  pickupLocation: { type: String, required: true },
  dropoffLocation: { type: String, required: true },
  
  // Coordinates (Numbers)
  pickupLat: { type: Number },
  pickupLng: { type: Number },
  dropoffLat: { type: Number },
  dropoffLng: { type: Number },
  
  fare: { type: Number, required: true },
  // === THE FIX: Injecting Rating Fields ===
  status: { 
    type: String, 
    enum: ['pending', 'accepted', 'completed', 'cancelled'], 
    default: 'pending' 
  },
  
  rating: { type: Number },
  feedback: { type: String },
  
  createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('Booking', BookingSchema);