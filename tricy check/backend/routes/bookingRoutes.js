const express = require('express');
const router = express.Router();
const Booking = require('../models/Booking'); 

// 1. CREATE BOOKING
router.post('/create', async (req, res) => {
  try {
    console.log("📥 New Booking Request:", req.body);

    const { 
        passengerId, 
        passengerName, 
        pickupLocation, 
        dropoffLocation, 
        pickupLat,
        pickupLng,
        dropoffLat,
        dropoffLng,
        fare, 
        status 
    } = req.body;

    const newBooking = new Booking({
      passengerId,       
      passengerName: passengerName || "Guest User",
      pickupLocation,
      dropoffLocation,
      pickupLat,
      pickupLng,
      dropoffLat,
      dropoffLng,
      fare,
      status: status || "pending"
    });

    const savedBooking = await newBooking.save();
    
    console.log("✅ Booking Success:", savedBooking._id);
    
    res.status(201).json({ 
        success: true, 
        bookingId: savedBooking._id, 
        booking: savedBooking 
    });

  } catch (err) {
    console.error("❌ Database Error:", err);
    res.status(500).json({ success: false, message: "Failed to create booking", error: err.message });
  }
});

// 2. GET ALL BOOKINGS (For Driver)
router.get('/all', async (req, res) => {
  try {
    const bookings = await Booking.find().sort({ createdAt: -1 });
    res.json(bookings);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// 3. GET PASSENGER RIDE HISTORY
router.get('/history/:userId', async (req, res) => {
  try {
    const history = await Booking.find({ passengerId: req.params.userId })
      // === THE FIX: Bridge the Driver Data ===
      .populate('driverId', 'firstName lastName bodyNo plateNo phone profilePic') 
      .sort({ createdAt: -1 });
    res.json(history);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// === 3.5. GET DRIVER RIDE HISTORY (THE MISSING BRIDGE!) ===
router.get('/driver-history/:driverId', async (req, res) => {
  try {
    const history = await Booking.find({ 
      driverId: req.params.driverId,
      status: 'completed'
    }).sort({ createdAt: -1 });
    res.json(history);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// 4. GET SINGLE BOOKING
router.get('/:id', async (req, res) => {
  try {
    const booking = await Booking.findById(req.params.id)
      // === THE FIX: Bridge the Driver Data including Profile Pic! ===
      .populate('driverId', 'firstName lastName phone bodyNo plateNo profilePic');
      
    if (!booking) return res.status(404).json({ message: "Booking not found" });
    res.json(booking);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// 5. UPDATE STATUS (Now accepts driverId)
router.put('/:id', async (req, res) => {
  try {
    const { status, driverId } = req.body; 
    
    // === NEW TRACKING BEACON ===
    console.log(`🛠️ SAVING RIDE: Status is [${status}], Driver ID is [${driverId || "MISSING!"}]`);

    const updateData = { status: status };
    if (driverId) {
      updateData.driverId = driverId; 
    }

    const updatedBooking = await Booking.findByIdAndUpdate(
      req.params.id,
      updateData,
      { new: true }
    );
    res.json(updatedBooking);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// 6. DELETE BOOKING (For when Driver rejects or Passenger cancels)
router.delete('/delete/:id', async (req, res) => {
  try {
    await Booking.findByIdAndDelete(req.params.id);
    res.json({ message: "Booking deleted successfully" });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});
// === NEW: SAVE 5-STAR RATING & FEEDBACK ===
router.put('/:id/rate', async (req, res) => {
  try {
    const { rating, feedback } = req.body;
    // Updates the booking with the passenger's rating
    const booking = await Booking.findByIdAndUpdate(req.params.id, { rating, feedback }, { new: true });
    res.json(booking);
  } catch (error) {
    res.status(500).json({ error: "Failed to submit rating" });
  }
});
module.exports = router;