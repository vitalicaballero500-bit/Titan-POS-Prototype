const Ticket = require('../models/Ticket'); // <--- ADD THIS AT THE TOP
const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const Booking = require('../models/Booking');
const Settings = require('../models/Settings');
const AuditLog = require('../models/AuditLog'); // <--- INJECTED AUDIT LOG MODEL

// === THE NEW SECURITY SHIELD IMPORT ===
const { verifyToken, requireRole } = require('../middleware/authMiddleware');

// === THE GLOBAL AUDIT TRAIL HELPER ===
// === THE UPGRADED GLOBAL AUDIT TRAIL HELPER ===
const logActivity = async (adminId, moduleName, action, details) => {
  console.log(`\n🕵️‍♂️ AUDIT TRIGGERED: [${moduleName}] ${action}`);
  console.log(`🕵️‍♂️ RECEIVED ADMIN ID:`, adminId);

  try {
    if (!adminId) {
      console.log("❌ REJECTED: adminId is null or undefined! (You are using a Phantom Admin. Please log out and log back in.)");
      return;
    }

    const admin = await User.findById(adminId);
    if (!admin) {
      console.log(`❌ REJECTED: Could not find Admin in Database with ID: ${adminId}`);
      return;
    }

    await AuditLog.create({
      adminId: admin._id,
      adminName: `${admin.firstName} ${admin.lastName}`,
      role: admin.role,
      module: moduleName,
      action: action,
      details: details
    });

    console.log(`✅ AUDIT SAVED SUCCESSFULLY!\n`);
  } catch (error) {
    console.error("❌ Audit Logging Error:", error);
  }
};

const { upload } = require('../config/cloudinary');

const driverUploads = upload.fields([
  { name: 'profilePic', maxCount: 1 }, { name: 'licensePic', maxCount: 1 },
  { name: 'orcrPic', maxCount: 1 }, { name: 'franchisePic', maxCount: 1 }
]);

// === AUDIT TRAIL ROUTE (WITH RBAC) ===
router.get('/activity-feed', verifyToken, requireRole('superadmin', 'secretary', 'dispatcher'), async (req, res) => {
  try {
    const { role } = req.query;
    let filter = {};

    // Strict Role-Based Filtering
    if (role === 'secretary') {
      filter.module = { $in: ['fleet', 'passengers', 'compliance'] };
    } else if (role === 'dispatcher') {
      filter.module = { $in: ['reports', 'map'] };
    }
    // Superadmin sees everything (no filter needed)

    const logs = await AuditLog.find(filter).sort({ createdAt: -1 }).limit(50); // Get last 50 actions
    res.json(logs);
  } catch (error) {
    res.status(500).json({ error: "Failed to fetch activity feed" });
  }
});

// 1. GET ALL DRIVERS (Upgraded with Performance Aggregation)
// === NEW FEATURE: MongoDB Leaderboard Engine ===
router.get('/drivers', verifyToken, requireRole('superadmin', 'secretary', 'dispatcher'), async (req, res) => {
  try {
    // 1. Fetch all drivers and use .lean() for faster processing
    const drivers = await User.find({ role: 'driver' })
      .populate('registeredBy', 'firstName lastName role')
      .sort({ createdAt: -1 })
      .lean(); 

    // 2. Perform lightning-fast math on the database server
    const ratingsData = await Booking.aggregate([
      { $match: { status: 'completed', rating: { $exists: true, $ne: null } } },
      { $group: {
          _id: "$driverId",
          avgRating: { $avg: "$rating" },
          totalReviews: { $sum: 1 }
      }}
    ]);

    // 3. Map the math results back to the specific drivers
    const ratingMap = {};
    ratingsData.forEach(r => {
        if (r._id) {
            ratingMap[r._id.toString()] = {
                rating: r.avgRating.toFixed(1), // Rounds to 4.8
                totalReviews: r.totalReviews
            };
        }
    });

    // 4. Merge and send to frontend
    const driversWithRatings = drivers.map(driver => ({
        ...driver,
        rating: ratingMap[driver._id.toString()]?.rating || "0.0",
        totalReviews: ratingMap[driver._id.toString()]?.totalReviews || 0
    }));

    res.json(driversWithRatings);
  } catch (error) { 
    console.error("Aggregation Error:", error);
    res.status(500).json({ error: "Failed to fetch drivers" }); 
  }
});
// === NEW FEATURE: FETCH SPECIFIC DRIVER REVIEWS ===
router.get('/drivers/:id/reviews', verifyToken, requireRole('superadmin', 'secretary', 'dispatcher'), async (req, res) => {
  try {
     const reviews = await Booking.find({ 
         driverId: req.params.id, 
         rating: { $exists: true, $ne: null } 
     })
     .select('passengerName rating feedback createdAt')
     .sort({ createdAt: -1 });

     // Format data specifically for the React Frontend Modal
     const formattedReviews = reviews.map(r => ({
         name: r.passengerName,
         stars: r.rating,
         text: r.feedback || "No written feedback provided by passenger.",
         date: r.createdAt
     }));

     res.json(formattedReviews);
  } catch (error) {
     console.error("Review Fetch Error:", error);
     res.status(500).json({ error: "Failed to fetch driver reviews" });
  }
});

// 3. EDIT EXISTING DRIVER
router.put('/drivers/:id', verifyToken, requireRole('superadmin', 'secretary'), driverUploads, async (req, res) => {
  try {
    const updateData = { ...req.body };
    const adminId = updateData.adminId; 

    // === THE FIX: DYNAMIC NETWORK IMAGE PATHING ===
    const baseUrl = `${req.protocol}://${req.get('host')}`;

    if (req.files && req.files['profilePic']) updateData.profilePic = `${baseUrl}/uploads/${req.files['profilePic'][0].filename}`;
    if (req.files && req.files['licensePic']) updateData.licensePic = `${baseUrl}/uploads/${req.files['licensePic'][0].filename}`;
    if (req.files && req.files['orcrPic']) updateData.orcrPic = `${baseUrl}/uploads/${req.files['orcrPic'][0].filename}`;
    if (req.files && req.files['franchisePic']) updateData.franchisePic = `${baseUrl}/uploads/${req.files['franchisePic'][0].filename}`;

    const updatedDriver = await User.findByIdAndUpdate(req.params.id, updateData, { new: true });

    // 🔴 INJECT AUDIT LOG
    if (adminId) {
        await logActivity(adminId, 'fleet', 'Updated Driver Profile', `Body No: ${updateData.bodyNo} | Driver: ${updateData.firstName} ${updateData.lastName}`);
    }

    res.json({ message: "Driver updated successfully", driver: updatedDriver });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Failed to update driver" });
  }
});
// PASSENGER MANAGEMENT
router.put('/users/:id/status', verifyToken, requireRole('superadmin', 'secretary'), async (req, res) => {
  try {
    const { status, adminId } = req.body;
    const updatedUser = await User.findByIdAndUpdate(req.params.id, { status }, { new: true });
    if (!updatedUser) return res.status(404).json({ error: "User not found" });

    // 🔴 INJECT AUDIT LOG
    await logActivity(adminId, 'passengers', `Passenger Account ${status}`, `Affected User: ${updatedUser.phone}`);

    res.json({ message: `User status changed to ${status}`, user: updatedUser });
  } catch (error) { res.status(500).json({ error: "Failed to update user status." }); }
});

router.get('/passengers', verifyToken, requireRole('superadmin', 'secretary', 'dispatcher'), async (req, res) => {
  try {
    const passengers = await User.find({ role: 'passenger' }).sort({ createdAt: -1 });
    res.json(passengers);
  } catch (error) { res.status(500).json({ error: "Failed to fetch passengers" }); }
});

// PASSENGER/DRIVER/STAFF ADMIN PASSWORD RESET
router.put('/users/:id/reset-password', verifyToken, requireRole('superadmin', 'secretary'), async (req, res) => {
  try {
    const { adminId } = req.body;
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ error: "User not found" });

    const tempPassword = "poso" + Math.floor(1000 + Math.random() * 9000);
    const salt = await bcrypt.genSalt(10);
    user.password = await bcrypt.hash(tempPassword, salt);
    user.requiresPasswordChange = true;
    await user.save();

    // 🔴 INJECT AUDIT LOG (Now supports Staff routing!)
    let moduleTag = 'passengers';
    let detailIdentifier = user.phone;
    
    if (user.role === 'driver') { moduleTag = 'fleet'; }
    if (user.role === 'secretary' || user.role === 'dispatcher') { 
        moduleTag = 'staff'; 
        detailIdentifier = user.username; // Staff don't use real phones in the DB
    }

    await logActivity(adminId, moduleTag, `Reset Password`, `Reset credentials for ${user.role} (${detailIdentifier})`);

    res.json({ message: "Password reset successful", tempPassword });
  } catch (error) {
    res.status(500).json({ error: "Failed to reset password." });
  }
});

// SYSTEM SETTINGS
router.get('/settings', verifyToken, requireRole('superadmin', 'secretary', 'dispatcher'), async (req, res) => {
  try {
    let settings = await Settings.findOne();
    if (!settings) settings = await Settings.create({ baseFare: 12, perKmRate: 1 });
    res.json(settings);
  } catch (error) { res.status(500).json({ error: "Failed to fetch settings" }); }
});

router.put('/settings', verifyToken, requireRole('superadmin'), async (req, res) => {
  try {
    const { baseFare, perKmRate, adminId } = req.body;
    let settings = await Settings.findOne();
    if (!settings) settings = new Settings();

    settings.baseFare = baseFare;
    settings.perKmRate = perKmRate;
    settings.updatedBy = adminId;
    settings.lastUpdated = Date.now();
    await settings.save();

    // 🔴 INJECT AUDIT LOG
    await logActivity(adminId, 'settings', 'Broadcasted New Fare Matrix', `Base: ₱${baseFare} | Per KM: ₱${perKmRate}`);

    res.json({ message: "Settings updated successfully", settings });
  } catch (error) { res.status(500).json({ error: "Failed to update settings" }); }
});

// COMPLIANCE HUB ENGINE
router.get('/compliance', verifyToken, requireRole('superadmin', 'secretary', 'dispatcher'), async (req, res) => {
  try {
    const today = new Date();
    const thirtyDaysFromNow = new Date();
    thirtyDaysFromNow.setDate(today.getDate() + 30);

    const atRiskDrivers = await User.find({
      role: 'driver',
      $or: [
        { licenseExpiry: { $lte: thirtyDaysFromNow } },
        { orCrExpiry: { $lte: thirtyDaysFromNow } },
        { franchisePermitExpiry: { $lte: thirtyDaysFromNow } },
        { licenseExpiry: null },
        { orCrExpiry: null },
        { franchisePermitExpiry: null }
      ]
    }).select('firstName lastName bodyNo phone status driverStatus licenseExpiry orCrExpiry franchisePermitExpiry profilePic');
    res.json(atRiskDrivers);
  } catch (error) { res.status(500).json({ error: "Failed to fetch compliance data." }); }
});
// === THE LIVE STATS AGGREGATION ENGINE ===
router.get('/stats', verifyToken, requireRole('superadmin', 'secretary', 'dispatcher'), async (req, res) => {
  try {
    // 1. Get today's start and end timestamps for Revenue calculation
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const endOfDay = new Date();
    endOfDay.setHours(23, 59, 59, 999);

    // 2. Calculate Gross Fare (Today)
    // Finds all completed bookings for today and adds up their 'fare'
    const todaysBookings = await Booking.find({
        createdAt: { $gte: startOfDay, $lte: endOfDay },
        status: 'completed'
    });
    const todayRevenue = todaysBookings.reduce((sum, booking) => sum + (Number(booking.fare) || 0), 0);

    // 3. Count Drivers
    const activeDrivers = await User.countDocuments({ role: 'driver', driverStatus: 'Active' });
    const pendingDrivers = await User.countDocuments({ role: 'driver', driverStatus: 'Pending' });

    // 4. Count Active Rides (Any booking that isn't completed or cancelled)
    const activeRides = await Booking.countDocuments({
        status: { $in: ['pending', 'accepted', 'On Trip', 'in_progress'] }
    });

    // 5. Fetch Expiring/Missing Compliance Data (For the Priority Alerts Table)
    const thirtyDaysFromNow = new Date();
    thirtyDaysFromNow.setDate(new Date().getDate() + 30);
    const expiringDrivers = await User.find({
      role: 'driver',
      $or: [
        { licenseExpiry: { $lte: thirtyDaysFromNow } },
        { orCrExpiry: { $lte: thirtyDaysFromNow } },
        { franchisePermitExpiry: { $lte: thirtyDaysFromNow } },
        { licenseExpiry: null },
        { orCrExpiry: null },
        { franchisePermitExpiry: null }
      ]
    }).select('firstName lastName bodyNo phone');

    // === NEW: THE TICKET RADAR ===
    const activeTicketsCount = await Ticket.countDocuments({ status: { $in: ['Open', 'In Progress'] } });
    const activeTickets = await Ticket.find({ status: { $in: ['Open', 'In Progress'] } })
      .populate('passengerId', 'firstName lastName phone')
      .sort({ createdAt: -1 })
      .limit(10); // Grab the 10 most recent unresolved tickets

    // 6. Send the payload to the Dashboard
    res.json({
        activeDrivers,
        pendingDrivers,
        activeRides,
        todayRevenue,
        expiringDrivers,
        activeTicketsCount, 
        activeTickets,      
        todaysBookings      // <--- 🚨 ADD THIS ONE LINE 
    });

  } catch (error) {
    console.error("❌ Stats Engine Error:", error);
    res.status(500).json({ error: "Failed to aggregate dashboard statistics." });
  }
});
// === STAFF MANAGEMENT ENGINE ===

// 1. Fetch all Personnel
router.get('/staff', verifyToken, requireRole('superadmin'), async (req, res) => {
  try {
    const staff = await User.find({ role: { $in: ['secretary', 'dispatcher'] } }).sort({ createdAt: -1 });
    res.json(staff);
  } catch (error) {
    res.status(500).json({ error: "Failed to fetch staff" });
  }
});

// 2. Issue New Credentials
router.post('/staff', verifyToken, requireRole('superadmin'), async (req, res) => {
  try {
    const { firstName, lastName, username, password, role, adminId } = req.body;

    // Check if username is taken
    const existingUser = await User.findOne({ username });
    if (existingUser) return res.status(400).json({ error: "System Username is already taken." });

    // Hash the temporary password
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    // === THE FIX: Bypass the phone requirement for Staff ===
    const dummyPhone = `STAFF-${Math.floor(100000 + Math.random() * 900000)}`;

    const newStaff = new User({
      firstName, lastName, username, password: hashedPassword, role, status: 'Active',
      phone: dummyPhone, // <--- INJECTED DUMMY PHONE
      requiresPasswordChange: true // <--- 🛡️ ADD THIS LINE: Force Staff to change passwords too!
    });

    await newStaff.save();

    // 🔴 INJECT AUDIT LOG
    await logActivity(adminId, 'staff', 'Issued Personnel Credentials', `Created ${role.toUpperCase()} account for ${firstName} ${lastName}`);

    res.status(201).json({ message: "Staff account created.", staff: newStaff });
  } catch (error) {
    console.error("❌ Staff Creation Error:", error); // Logs the exact error to your backend terminal
    res.status(500).json({ error: "Failed to create staff account." });
  }
});

// 3. UPDATE STAFF STATUS (SOFT DELETE)
router.put('/staff/:id/status', verifyToken, requireRole('superadmin'), async (req, res) => {
  try {
    const { status, adminId } = req.body;
    
    const updatedStaff = await User.findByIdAndUpdate(req.params.id, { status }, { new: true });
    if (!updatedStaff) return res.status(404).json({ error: "Staff not found" });

    // Protect the Audit Trail!
    const actionDesc = status === 'Suspended' ? 'Revoked Staff Access' : 'Restored Staff Access';
    await logActivity(adminId, 'security', actionDesc, `Target: ${updatedStaff.firstName} ${updatedStaff.lastName} (${updatedStaff.role})`);

    res.json({ message: `Staff status updated to ${status}`, staff: updatedStaff });
  } catch (error) {
    console.error("❌ Status Update Error:", error);
    res.status(500).json({ error: "Failed to update staff status." });
  }
});
// === ADVANCED REPORTING ENGINE ===
router.get('/reports', verifyToken, requireRole('superadmin', 'secretary', 'dispatcher'), async (req, res) => {
  try {
    const { filter, startDate, endDate } = req.query;
    let query = { status: 'completed' };
    const now = new Date();

    if (filter === 'daily') {
      const start = new Date(now.setHours(0,0,0,0));
      query.createdAt = { $gte: start };
    } else if (filter === 'weekly') {
      const start = new Date(now.setDate(now.getDate() - 7));
      query.createdAt = { $gte: start };
    } else if (filter === 'monthly') {
      const start = new Date(now.setMonth(now.getMonth() - 1));
      query.createdAt = { $gte: start };
    } else if (filter === 'custom' && startDate && endDate) {
      const end = new Date(endDate);
      end.setHours(23, 59, 59, 999);
      query.createdAt = { $gte: new Date(startDate), $lte: end };
    }

    const bookings = await Booking.find(query).sort({ createdAt: -1 });
    res.json(bookings);
  } catch (error) {
    console.error("Report Generation Error:", error);
    res.status(500).json({ error: "Failed to generate report" });
  }
});
module.exports = router;