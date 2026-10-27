const express = require('express');
const router = express.Router();
const Booking = require('../models/Booking'); 
const User = require('../models/User'); // <--- INJECTED TO FETCH DRIVER TOKENS

// === THE FIX: EQUIP PHASE 4 SECURITY ARMOR ===
const { verifyToken, requireRole } = require('../middleware/authMiddleware'); // Ensure path is correct for your folder structure

// === INJECTED: FIREBASE ADMIN SETUP ===
const admin = require('firebase-admin');
if (!admin.apps.length) {
  try {
    let serviceAccount;
    
    // Check if we are in the Cloud (Render) or Local
    if (process.env.FIREBASE_SERVICE_ACCOUNT) {
        // Parse the JSON string from Render's Environment Variables
        serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
    } else {
        // Fallback for local laptop testing
        serviceAccount = require('../firebase-key.json');
    }

    admin.initializeApp({
      credential: admin.credential.cert(serviceAccount)
    });
    console.log("🔥 Firebase Admin Armor: ONLINE");
  } catch (error) {
    console.error("🚨 Firebase Admin Init Error:", error.message);
  }
}

// 1. CREATE BOOKING (SHIELDED: Passengers Only)
router.post('/create', verifyToken, requireRole('passenger'), async (req, res) => {
  try {
    console.log("📥 New Booking Request:", req.body);

    const { 
        passengerId, 
        passengerName, 
        passengerCount,
        pickupLocation, 
        dropoffLocation, 
        pickupLat,
        pickupLng,
        dropoffLat,
        dropoffLng,
        fare, 
        status,
        passengerNote 
    } = req.body;

    // === THE FIX: TARGET 1 - MALICIOUS SPAMMER LOCK (ALL ACTIVE STATUSES) ===
    const existingRide = await Booking.findOne({
        passengerId: passengerId,
        status: { $in: ['pending', 'accepted', 'arrived', 'in_transit', 'in-transit', 'On Trip', 'in_progress'] }
    });

    if (existingRide) {
        console.warn(`🚨 SPAM SHIELD ACTIVATED: Passenger ${passengerId} attempted double-booking.`);
        return res.status(409).json({ 
            success: false, 
            message: "You already have an active ride. Please complete or cancel it before booking another." 
        });
    }

    const crypto = require('crypto');
    const generatedPin = crypto.randomInt(1000, 10000).toString();

    const passengerData = await User.findById(passengerId);
    if (passengerData && (passengerData.status === 'Suspended' || passengerData.status === 'Banned')) {
        return res.status(403).json({
            success: false,
            message: `Booking Restricted (${passengerData.offenseTier || passengerData.status}): ${passengerData.suspensionReason || 'Contact POSO for assistance.'}`
        });
    }

    const newBooking = new Booking({
      passengerId,       
      passengerName: passengerName || "Guest User",
      passengerPhone: passengerData ? passengerData.phone : "000",
      passengerCount: passengerCount || 1,
      pickupLocation,
      dropoffLocation,
      pickupLat,
      pickupLng,
      dropoffLat,
      dropoffLng,
      fare,
      status: status || "pending",
      boardingPin: generatedPin,
      passengerNote: passengerNote || "" 
    });

    const savedBooking = await newBooking.save();
    console.log("✅ Booking Success:", savedBooking._id);
    
    // 1. Immediately release the HTTP request so the Passenger's UI doesn't freeze
    res.status(201).json({ 
        success: true, 
        bookingId: savedBooking._id, 
        booking: savedBooking 
    });

    // === THE ROCKET LAUNCHER: FIREBASE PUSH NOTIFICATION ===
    try {
        // Find all active drivers who have registered their phones
        const activeDrivers = await User.find({ role: 'driver', driverStatus: 'Active', fcmToken: { $ne: null } });
        const tokens = activeDrivers.map(d => d.fcmToken);
        
        if (tokens.length > 0) {
            // === THE FIX: VALIDATED FCM PAYLOAD ===
            const message = {
                notification: {
                    title: '🛺 New Ride Request!',
                    body: `Pickup: ${pickupLocation} | Fare: ₱${fare}`
                },
                android: {
                    priority: 'high',
                    notification: {
                        sound: 'default',
                        channel_id: 'high_importance_channel',
                        defaultVibrateTimings: true, // Let Android handle the hardware motor legally
                        visibility: 'public' // Show content even on lock screen
                    }
                },
                tokens: tokens
            };
            
            // Blast the signal to Google
            const pushResponse = await admin.messaging().sendEachForMulticast(message);
            console.log(`🚀 FIREBASE PUSH FIRED: Woke up ${pushResponse.successCount} sleeping phones!`);
        } else {
            console.log(`⚠️ Firebase: No active drivers with FCM tokens found.`);
        }
    } catch (pushErr) {
        console.error("🚨 Firebase Push Failed:", pushErr);
    }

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

// 2. GET ALL PENDING BOOKINGS
router.get('/pending', async (req, res) => {
  try {
    const pendingBookings = await Booking.find({ status: 'pending' }).sort({ createdAt: -1 });
    res.json(pendingBookings);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// 3. GET PASSENGER RIDE HISTORY
router.get('/history/:userId', async (req, res) => {
  try {
    const history = await Booking.find({ passengerId: req.params.userId })
      .populate('driverId', 'firstName lastName bodyNo plateNo phone profilePic') 
      .sort({ createdAt: -1 });
    res.json(history);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// === 3.5. GET DRIVER RIDE HISTORY ===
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

// === 3.8. CRASH & AMNESIA RECOVERY: GET ACTIVE SESSION FOR PASSENGER OR DRIVER ===
router.get('/active-session/:userId', async (req, res) => {
  try {
    const { userId } = req.params;
    const activeStatuses = ['pending', 'accepted', 'arrived', 'in_transit', 'in-transit', 'On Trip', 'in_progress'];

    const activeBooking = await Booking.findOne({
      $or: [{ passengerId: userId }, { driverId: userId }],
      status: { $in: activeStatuses }
    })
      .populate('driverId', 'firstName lastName phone bodyNo plateNo profilePic')
      .sort({ createdAt: -1 });

    if (!activeBooking) {
      return res.json({ active: false, booking: null });
    }

    res.json({ active: true, booking: activeBooking });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// 4. GET SINGLE BOOKING
router.get('/:id', async (req, res) => {
  try {
    const booking = await Booking.findById(req.params.id)
      .populate('driverId', 'firstName lastName phone bodyNo plateNo profilePic');
      
    if (!booking) return res.status(404).json({ message: "Booking not found" });
    res.json(booking);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// 5. UPDATE STATUS (WITH ATOMIC LOCK & SHIELD)
// === THE FIX: Added 'passenger' to role array so they can cancel rides! ===
router.put('/:id', verifyToken, requireRole('driver', 'admin', 'passenger'), async (req, res) => {
  try {
    const { status, driverId, fare, discountApplied, cancelReason } = req.body; 
    
    // === THE FIX: PASSENGER SECURITY GATE ===
    // If a passenger accesses this route, they are ONLY allowed to cancel. Block malicious hacks.
    if (req.user?.role === 'passenger' && status !== 'cancelled') {
        console.warn(`🚨 SECURITY BREACH AVERTED: Passenger attempted to change ride status to [${status}].`);
        return res.status(403).json({ error: "Access Denied", message: "Passengers can only cancel rides." });
    }

    console.log(`🛠️ SAVING RIDE: Status is [${status}], Driver ID is [${driverId || "MISSING!"}]`);

    const updateData = { status: status };
    if (driverId) updateData.driverId = driverId; 
    if (fare !== undefined) updateData.fare = fare;
    if (discountApplied !== undefined) updateData.discountApplied = discountApplied;
    if (cancelReason !== undefined) updateData.cancelReason = cancelReason;

    // === MONGODB ATOMIC LOCK ===
    let query = { _id: req.params.id };

    if (status === 'accepted') {
        query.status = 'pending';
    }

    const updatedBooking = await Booking.findOneAndUpdate(
      query,
      updateData,
      { new: true }
    );

    if (!updatedBooking) {
        if (status === 'accepted') {
            return res.status(409).json({ error: "Ride Taken", message: "Another driver already accepted this request." });
        }
        return res.status(404).json({ error: "Not Found", message: "Booking not found or already completed." });
    }

    // === THE FIX: ISOLATED NOTIFICATION VAULT (WAKE UP PASSENGER OR DRIVER OVER TIKTOK/YOUTUBE) ===
    try {
        const io = req.app.get('io');
        if (io) {
            if (status === 'cancelled') {
                io.emit('ride_cancelled', { bookingId: updatedBooking._id, reason: cancelReason || "Cancelled by User" });
            } else if (status === 'accepted') {
                io.emit('ride_accepted', { ...updatedBooking.toObject(), bookingId: String(updatedBooking._id) });
            }
        }

        // 1. Alert Passenger via FCM Push when Driver Accepts Ride (Wakes phone over TikTok/YouTube)
        if (status === 'accepted' && updatedBooking.passengerId) {
            const passenger = await User.findById(updatedBooking.passengerId);
            if (passenger && passenger.fcmToken) {
                await admin.messaging().send({
                    token: passenger.fcmToken,
                    notification: {
                        title: '🛺 Driver Found!',
                        body: `${req.body.driverName || 'A verified POSO driver'} (Body #${req.body.driverBodyNo || 'N/A'}) accepted your booking!`
                    },
                    android: {
                        priority: 'high',
                        notification: {
                            sound: 'default',
                            channel_id: 'passenger_ride_alerts',
                            defaultVibrateTimings: true,
                            visibility: 'public'
                        }
                    }
                });
            }
        }

        // 2. Alert Driver if Passenger Cancels
        if (status === 'cancelled' && updatedBooking.driverId && req.user?.role === 'passenger') {
            const driver = await User.findById(updatedBooking.driverId);
            if (driver && driver.fcmToken) {
                await admin.messaging().send({
                    token: driver.fcmToken,
                    notification: { title: '❌ Ride Cancelled', body: 'The passenger has cancelled the trip.' },
                    android: { priority: 'high' }
                });
            }
        }
    } catch (vaultError) {
        console.error("🚨 ISOLATED VAULT ERROR (Safe to Ignore):", vaultError.message);
    }
    // ===========================================

    // Safely return success to the phone app
    res.json(updatedBooking);
  } catch (err) {
    console.error("❌ Route Error:", err);
    res.status(500).json({ message: err.message });
  }
});

// 6. DELETE BOOKING
router.delete('/delete/:id', async (req, res) => {
  try {
    await Booking.findByIdAndDelete(req.params.id);
    res.json({ message: "Booking deleted successfully" });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// === NEW: SAVE TRIP COMMENT (RATINGS PURGED) ===
router.put('/:id/rate', async (req, res) => {
  try {
    const { feedback } = req.body;
    const booking = await Booking.findByIdAndUpdate(req.params.id, { feedback }, { new: true });
    res.json(booking);
  } catch (error) {
    res.status(500).json({ error: "Failed to submit comment" });
  }
});

module.exports = router;