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
        status,
        passengerNote // <--- INJECTED
    } = req.body;

    // === THE FIX: TARGET 1 - MALICIOUS SPAMMER LOCK ===
    // Prevent trolls from double-tapping or flooding the dispatch queue
    const existingRide = await Booking.findOne({
        passengerId: passengerId,
        status: { $in: ['pending', 'accepted', 'in-transit'] }
    });

    if (existingRide) {
        console.warn(`🚨 SPAM SHIELD ACTIVATED: Passenger ${passengerId} attempted double-booking.`);
        return res.status(409).json({ 
            success: false, 
            message: "You already have an active ride. Please complete or cancel it before booking another." 
        });
    }

    // === THE FIX: F1 Enterprise Anti-Theft Generator ===
    const crypto = require('crypto');
    const generatedPin = crypto.randomInt(1000, 10000).toString(); // Cryptographically secure 4-digit PIN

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
      status: status || "pending",
      boardingPin: generatedPin, // <--- INJECTED SECURITY PAYLOAD
      passengerNote: passengerNote || "" // <--- INJECTED NOTE PAYLOAD
    });

    const savedBooking = await newBooking.save();
    console.log("✅ Booking Success:", savedBooking._id);
    
    // 1. Immediately release the HTTP request so the Passenger's UI doesn't freeze
    res.status(201).json({ 
        success: true, 
        bookingId: savedBooking._id, 
        booking: savedBooking 
    });

    // === NEW FEATURE: THE 15-SECOND EXPANDING RIPPLE ENGINE ===
    // This executes in the server background as an asynchronous pulse
    const io = req.app.get('io');
    if (io) {
        const ripples = [1, 2, 4]; // The Expanding Radius distances (in km)
        const pulseDelay = (ms) => new Promise(resolve => setTimeout(resolve, ms));

        (async () => {
            for (let i = 0; i < ripples.length; i++) {
                // FAIL-SAFE: Check the database to see if a driver already took the ride!
                const currentBookingState = await Booking.findById(savedBooking._id);
                if (!currentBookingState || currentBookingState.status !== 'pending') {
                    console.log(`🛑 Ripple Terminated: Ride [${savedBooking._id}] was intercepted.`);
                    break; 
                }

                const currentRadius = ripples[i];
                console.log(`📡 BROADCAST PULSE ${i + 1}: Expanding radar to [${currentRadius}km]...`);
                
                // Fire the ping. The Driver's Capacitor App will do the Turf.js math.
                io.emit('new_ride_request', {
                    ...savedBooking.toObject(),
                    searchRadius: currentRadius // The threshold limit for this specific pulse
                });

                // Wait exactly 15 seconds before launching the next, wider pulse
                if (i < ripples.length - 1) {
                    await pulseDelay(15000); 
                }
            }
        })();
    }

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