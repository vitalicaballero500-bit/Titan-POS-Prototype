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
  passengerPhone: { type: String, default: "000" }, // <-- THE FIX: Added Phone Schema
  
  // Location Data
  pickupLocation: { type: String, required: true },
  dropoffLocation: { type: String, required: true },
  
  // Coordinates (Numbers)
  pickupLat: { type: Number },
  pickupLng: { type: Number },
  dropoffLat: { type: Number },
  dropoffLng: { type: Number },
  
  fare: { type: Number, required: true },
  passengerCount: { type: Number, default: 1 }, 
  
  // === THE FIX: LEGAL DISCOUNT TRACKER ===
  discountApplied: { type: Boolean, default: false },

  // === THE FIX: Authorizing the Passenger Note ===
  passengerNote: { type: String, default: "" },

  // === THE FIX: EXPANDED ENUM DICTIONARY FOR ACTIVE RIDES ===
  status: { 
    type: String, 
    enum: ['pending', 'accepted', 'in-transit', 'On Trip', 'in_progress', 'completed', 'cancelled'], 
    default: 'pending' 
  },
  
  rating: { type: Number },
  feedback: { type: String },
  
  // === THE FIX: The Anti-Theft Boarding PIN ===
  boardingPin: { type: String, required: false },
  
  createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('Booking', BookingSchema);