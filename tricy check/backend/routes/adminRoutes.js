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
const crypto = require('crypto');
const axios = require('axios'); // <-- INJECTED HTTP CLIENT FOR BYPASS

// === THE NEW GATEKEEPER: RESEND HTTP API BYPASS ===
const transporter = {
    sendMail: async (mailOptions) => {
        const resendApiKey = process.env.RESEND_API_KEY;
        if (!resendApiKey) throw new Error("Missing RESEND_API_KEY in environment variables.");

        try {
            const response = await axios.post('https://api.resend.com/emails', {
                // Resend requires a verified domain, but allows you to use their testing domain 'onboarding@resend.dev' for free
                from: "POSO Command Center <no-reply@tricycheck.online>",
                to: [mailOptions.to],
                subject: mailOptions.subject,
                html: mailOptions.html
            }, {
                headers: { 
                    'Authorization': `Bearer ${resendApiKey}`, 
                    'Content-Type': 'application/json' 
                }
            });
            console.log(`✅ HTTP MAIL SUCCESS: Secure transmission delivered to ${mailOptions.to}`);
            return response.data;
        } catch (error) {
            console.error("🚨 RESEND API ERROR:", error.response?.data || error.message);
            throw error;
        }
    }
};

transporter.verify = () => {
    if (process.env.RESEND_API_KEY) console.log("✅ CLOUD MAILER READY: Resend API Bypass Engaged.");
};
transporter.verify();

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
// === THE FIX: POSO KYC AUDIT ENGINE (APPROVE / REJECT) ===

// 2A. APPROVE DRIVER
router.put('/drivers/:id/approve', verifyToken, requireRole('superadmin', 'secretary'), async (req, res) => {
  try {
    const driver = await User.findById(req.params.id);
    if (!driver || driver.role !== 'driver') return res.status(404).json({ error: "Driver application not found." });
    if (driver.driverStatus === 'Active') return res.status(400).json({ error: "Driver is already active." });

    const adminId = req.body.adminId;

    // 1. Cryptographic Credential Generation
    const crypto = require('crypto');
    const tempPassword = "poso" + crypto.randomInt(1000, 9999).toString();
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(tempPassword, salt);

    // 2. Activate Account
    driver.driverStatus = 'Active';
    driver.password = hashedPassword;
    driver.requiresPasswordChange = true;
    driver.rejectionReason = "";
    await driver.save();

    // 3. Audit Logging
    if (adminId) {
        await logActivity(adminId, 'fleet', 'Approved Pending Driver', `Body No: ${driver.bodyNo} | Driver: ${driver.firstName} ${driver.lastName}`);
    }

    // 4. Dispatch Official POSO Email (If email provided)
    if (driver.email) {
      const androidAppUrl = "https://drive.google.com/uc?export=download&id=1b1TemvNNIuvVwuNoJKhOksm6SG-vMKZ9";
      try {
        await transporter.sendMail({
          to: driver.email,
          subject: "Official LGU Notice: Application Approved",
          html: `
            <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 4px 15px rgba(0,0,0,0.1); border: 1px solid #e2e8f0;">
                <div style="background-color: #064e3b; padding: 30px 20px; text-align: center; border-bottom: 4px solid #fbbf24;">
                    <h1 style="color: #ffffff; margin: 0; font-size: 24px; font-weight: 900; letter-spacing: 1px;">POSO COMMAND CENTER</h1>
                    <p style="color: #34d399; margin: 5px 0 0 0; font-size: 12px; text-transform: uppercase; letter-spacing: 2px;">Application Approved</p>
                </div>
                <div style="padding: 40px 30px; background-color: #f8fafc;">
                    <h2 style="color: #0f172a; font-size: 20px; margin-top: 0;">Welcome to the Fleet, ${driver.firstName}!</h2>
                    <p style="color: #475569; font-size: 15px; line-height: 1.6;">Your documents have been audited and verified by POSO. You are now cleared for dispatch.</p>
                    
                    <div style="background-color: #ecfdf5; border-left: 4px solid #10b981; padding: 20px; margin: 25px 0;">
                        <p style="color: #065f46; margin: 0 0 10px 0; font-size: 12px; font-weight: bold;">YOUR APP LOGIN CREDENTIALS</p>
                        <p style="margin: 0 0 5px 0; color: #1e293b; font-size: 14px;"><b>Username / Phone:</b> <span style="font-family: monospace; font-size: 16px;">${driver.phone}</span></p>
                        <p style="margin: 0; color: #1e293b; font-size: 14px;"><b>Temp Password:</b> <span style="font-family: monospace; font-size: 16px; color: #059669;">${tempPassword}</span></p>
                    </div>
                    
                    <p style="color: #ef4444; font-size: 13px; font-weight: bold; margin-bottom: 30px;">⚠️ SECURITY ALERT: You must change this temporary password immediately upon your first login.</p>
                    
                    <div style="text-align: center;">
                        <a href="${androidAppUrl}" style="display: inline-block; padding: 14px 35px; background-color: #059669; color: #ffffff; text-decoration: none; font-weight: bold; font-size: 16px; border-radius: 6px; box-shadow: 0 4px 6px rgba(5, 150, 105, 0.25); text-transform: uppercase; letter-spacing: 1px;">Download Driver App</a>
                    </div>
                </div>
            </div>
          `
        });
      } catch (mailErr) {
        console.error("📧 Driver Welcome Mail dispatch failed.", mailErr);
      }
    }

    // 5. Instantly Unlock the Mobile App via WebSockets!
    const io = req.app.get('io');
    if (io) {
        io.emit('account_activated', { userId: driver._id });
    }

    res.status(200).json({ message: "Driver approved and activated successfully.", tempPassword });
  } catch (error) {
    console.error("Approval Error:", error);
    res.status(500).json({ error: "Failed to approve driver." });
  }
});

// 2B. REJECT DRIVER
router.put('/drivers/:id/reject', verifyToken, requireRole('superadmin', 'secretary'), async (req, res) => {
  try {
    const { adminId, reason } = req.body;
    if (!reason) return res.status(400).json({ error: "A rejection reason is strictly required." });

    const driver = await User.findById(req.params.id);
    if (!driver) return res.status(404).json({ error: "Driver application not found." });

    // Set to Rejected
    driver.driverStatus = 'Rejected';
    driver.rejectionReason = reason;
    await driver.save();

    // Audit Logging
    if (adminId) {
        await logActivity(adminId, 'fleet', 'Rejected Pending Driver', `Body No: ${driver.bodyNo} | Reason: ${reason}`);
    }

    // Email the Rejection
    if (driver.email) {
      try {
        await transporter.sendMail({
          to: driver.email,
          subject: "POSO Notice: Application Returned",
          html: `
            <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 4px 15px rgba(0,0,0,0.1); border: 1px solid #fca5a5;">
                <div style="background-color: #7f1d1d; padding: 30px 20px; text-align: center; border-bottom: 4px solid #ef4444;">
                    <h1 style="color: #ffffff; margin: 0; font-size: 24px; font-weight: 900; letter-spacing: 1px;">POSO COMMAND CENTER</h1>
                    <p style="color: #fca5a5; margin: 5px 0 0 0; font-size: 12px; text-transform: uppercase; letter-spacing: 2px;">Application Needs Revision</p>
                </div>
                <div style="padding: 40px 30px; background-color: #fef2f2;">
                    <h2 style="color: #991b1b; font-size: 18px; margin-top: 0;">Notice to Applicant</h2>
                    <p style="color: #7f1d1d; font-size: 15px; line-height: 1.6;">Dear <b>${driver.firstName}</b>,</p>
                    <p style="color: #7f1d1d; font-size: 15px; line-height: 1.6;">Your application to join the TricyCheck fleet has been reviewed and requires corrections before approval.</p>
                    
                    <div style="background-color: #fee2e2; border-left: 4px solid #dc2626; padding: 20px; margin: 25px 0;">
                        <p style="color: #991b1b; margin: 0; font-size: 14px; font-weight: bold;">REASON FOR REJECTION:</p>
                        <p style="color: #7f1d1d; margin: 5px 0 0 0; font-size: 15px; font-style: italic;">"${reason}"</p>
                    </div>

                    <p style="color: #7f1d1d; font-size: 15px; line-height: 1.6;">Please open your TricyCheck Driver app to update your details and resubmit your application.</p>
                </div>
            </div>
          `
        });
      } catch (mailErr) {
        console.error("📧 Rejection Mail dispatch failed.", mailErr);
      }
    }

    res.status(200).json({ message: "Driver application rejected." });
  } catch (error) {
    console.error("Rejection Error:", error);
    res.status(500).json({ error: "Failed to reject driver." });
  }
});
// 3. EDIT EXISTING DRIVER
router.put('/drivers/:id', verifyToken, requireRole('superadmin', 'secretary'), driverUploads, async (req, res) => {
  try {
    const updateData = { ...req.body };
    const adminId = updateData.adminId; 

    // === THE FIX: THE MONGODB NULLIFIER ===
    if (updateData.email === "" || updateData.email?.trim() === "") {
        updateData.email = undefined; 
    } 

    // === THE FIX: CLOUDINARY NETWORK IMAGE PATHING ===
    // Cloudinary automatically provides the live, secure URL in the '.path' property!
    if (req.files && req.files['profilePic']) updateData.profilePic = req.files['profilePic'][0].path;
    if (req.files && req.files['licensePic']) updateData.licensePic = req.files['licensePic'][0].path;
    if (req.files && req.files['orcrPic']) updateData.orcrPic = req.files['orcrPic'][0].path;
    if (req.files && req.files['franchisePic']) updateData.franchisePic = req.files['franchisePic'][0].path;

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

    // === THE FIX: INSTA-BAN WEBSOCKET LASER ===
    if (status === 'Banned' || status === 'Suspended') {
        // Grab the global Socket.io engine and fire directly at the targeted user
        const io = req.app.get('io');
        if (io) {
            io.emit('force_logout', { 
                userId: updatedUser._id.toString(), 
                message: "ACCOUNT SUSPENDED: Please contact POSO for clearance." 
            });
        }
    }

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

    // === THE FIX: MANDATORY EMAIL CHECK FOR DRIVERS ===
    if (user.role === 'driver' && !user.email) {
        return res.status(400).json({ error: "This driver has no registered email address. You cannot reset their credentials until an email is updated in their profile." });
    }

    const tempPassword = "poso" + Math.floor(1000 + Math.random() * 9000);
    const salt = await bcrypt.genSalt(10);
    user.password = await bcrypt.hash(tempPassword, salt);
    user.requiresPasswordChange = true;
    await user.save();

    // 🔴 INJECT AUDIT LOG
    let moduleTag = 'passengers';
    let detailIdentifier = user.phone;
    
    if (user.role === 'driver') { moduleTag = 'fleet'; }
    if (user.role === 'secretary' || user.role === 'dispatcher') { 
        moduleTag = 'staff'; 
        detailIdentifier = user.username; 
    }

    await logActivity(adminId, moduleTag, `Reset Password`, `Reset credentials for ${user.role} (${detailIdentifier})`);

    // === THE FIX: ENTERPRISE EMAIL DISPATCH FOR DRIVERS ===
    if (user.role === 'driver' && user.email) {
        await transporter.sendMail({
          to: user.email,
          subject: "Official LGU Notice: Password Reset",
          html: `
            <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 4px 15px rgba(0,0,0,0.1); border: 1px solid #e2e8f0;">
                <div style="background-color: #064e3b; padding: 30px 20px; text-align: center; border-bottom: 4px solid #fbbf24;">
                    <h1 style="color: #ffffff; margin: 0; font-size: 24px; font-weight: 900; letter-spacing: 1px;">POSO COMMAND CENTER</h1>
                    <p style="color: #34d399; margin: 5px 0 0 0; font-size: 12px; text-transform: uppercase; letter-spacing: 2px;">Calasiao Local Government Unit</p>
                </div>
                <div style="padding: 40px 30px; background-color: #f8fafc;">
                    <h2 style="color: #0f172a; font-size: 20px; margin-top: 0;">Security Alert: Credentials Reset</h2>
                    <p style="color: #475569; font-size: 15px; line-height: 1.6;">Dear <b>${user.firstName}</b>, your TricyCheck Driver account password has been reset by the POSO Command Center.</p>
                    
                    <div style="background-color: #ecfdf5; border-left: 4px solid #10b981; padding: 20px; margin: 25px 0;">
                        <p style="color: #065f46; margin: 0 0 10px 0; font-size: 12px; font-weight: bold;">NEW LOGIN CREDENTIALS</p>
                        <p style="margin: 0 0 5px 0; color: #1e293b; font-size: 14px;"><b>Username:</b> <span style="font-family: monospace; font-size: 16px;">${user.username || user.phone}</span></p>
                        <p style="margin: 0; color: #1e293b; font-size: 14px;"><b>Temp Password:</b> <span style="font-family: monospace; font-size: 16px; color: #059669;">${tempPassword}</span></p>
                    </div>
                    
                    <p style="color: #ef4444; font-size: 13px; font-weight: bold; margin-bottom: 10px;">⚠️ You will be required to change this temporary password immediately upon login.</p>
                </div>
                <div style="background-color: #1e293b; padding: 20px; text-align: center;">
                    <p style="color: #475569; font-size: 10px; margin: 0; text-transform: uppercase;">© ${new Date().getFullYear()} Municipality of Calasiao • Authorized Personnel Only</p>
                </div>
            </div>
          `
        });
    }

    res.json({ message: "Password reset successful" });
  } catch (error) {
    console.error("Reset Error:", error);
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

// === NEW FEATURE: ENTERPRISE REPORT ENGINE ===
router.get('/reports', verifyToken, requireRole('superadmin', 'secretary', 'dispatcher'), async (req, res) => {
  try {
    const { filter, startDate, endDate } = req.query;
    let dateQuery = {};
    const now = new Date();

    if (filter === 'daily') {
      const start = new Date(now.setHours(0, 0, 0, 0));
      dateQuery = { $gte: start };
    } else if (filter === 'weekly') {
      const start = new Date();
      start.setDate(now.getDate() - 7);
      dateQuery = { $gte: start };
    } else if (filter === 'monthly') {
      const start = new Date();
      start.setDate(now.getDate() - 30);
      dateQuery = { $gte: start };
    } else if (filter === 'custom' && startDate && endDate) {
      // Add 1 day to endDate to include the entire final day until 11:59PM
      const end = new Date(endDate);
      end.setDate(end.getDate() + 1);
      dateQuery = { $gte: new Date(startDate), $lt: end };
    } else {
        const start = new Date(now.setHours(0, 0, 0, 0));
        dateQuery = { $gte: start };
    }

    // Only pull 'completed' POSO rides and populate driver details
    const rides = await Booking.find({
        status: 'completed',
        createdAt: dateQuery
    }).populate('driverId', 'firstName lastName bodyNo').sort({ createdAt: -1 });

    // Format to match the exact Excel CSV requirements
    const formattedReport = rides.map(ride => ({
        _id: ride._id,
        createdAt: ride.createdAt,
        passengerName: ride.passengerName,
        driverName: ride.driverId ? `${ride.driverId.firstName} ${ride.driverId.lastName}` : 'Unassigned',
        driverBodyNo: ride.driverId ? ride.driverId.bodyNo : 'N/A',
        pickupLocation: ride.pickupLocation,
        pickupLat: ride.pickupLat,
        pickupLng: ride.pickupLng,
        dropoffLocation: ride.dropoffLocation,
        dropoffLat: ride.dropoffLat,
        dropoffLng: ride.dropoffLng,
        fare: ride.fare
    }));

    res.json(formattedReport);
  } catch (error) {
    console.error("Report Engine Error:", error);
    res.status(500).json({ error: "Failed to generate report." });
  }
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
    // === THE FIX: Count all legally registered POSO drivers, regardless of if they are currently online or offline ===
    const activeDrivers = await User.countDocuments({ role: 'driver', status: 'Active' });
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

// === THE FIX: THE MISSING STAFF REVOKE ENGINE ===
router.put('/staff/:id/status', verifyToken, requireRole('superadmin'), async (req, res) => {
  try {
    const { status, adminId } = req.body;
    const updatedStaff = await User.findByIdAndUpdate(req.params.id, { status }, { new: true });
    
    if (!updatedStaff) return res.status(404).json({ error: "Personnel not found" });

    // 🔴 INJECT AUDIT LOG
    await logActivity(adminId, 'staff', `Staff Account ${status}`, `Affected Username: ${updatedStaff.username}`);

    // === INSTA-BAN WEBSOCKET LASER ===
    // If you suspend a staff member while they are actively looking at the dashboard, this kicks them out instantly.
    if (status === 'Banned' || status === 'Suspended') {
        const io = req.app.get('io');
        if (io) {
            io.emit('force_logout', { 
                userId: updatedStaff._id.toString(), 
                message: "SECURITY CLEARANCE REVOKED: Your account has been suspended by the Superadmin." 
            });
        }
    }

    res.json({ message: `Staff clearance changed to ${status}`, user: updatedStaff });
  } catch (error) { 
    console.error("Staff Revoke Error:", error);
    res.status(500).json({ error: "Failed to update personnel clearance." }); 
  }
});

// === THE FIX: SECURE MAGIC LINK STAFF PROVISIONING ===
router.post('/staff', verifyToken, requireRole('superadmin'), async (req, res) => {
  try {
    const { firstName, lastName, email, role } = req.body;

    if (!email) return res.status(400).json({ error: "Email is required for staff accounts." });
    
    const existingEmail = await User.findOne({ email });
    if (existingEmail) return res.status(400).json({ error: "Email already exists in the system." });

    // === THE COLLISION-PROOF AUTO-ID ENGINE (PRESERVED) ===
    const prefix = role === 'secretary' ? 'SEC' : 'DISP';
    
    const latestStaff = await User.findOne({ username: new RegExp(`^POSO-${prefix}-`) })
                                  .sort({ username: -1 })
                                  .lean();
    
    let nextNumber = 1; 
    if (latestStaff && latestStaff.username) {
        const parts = latestStaff.username.split('-');
        if (parts.length === 3) {
            const lastNumber = parseInt(parts[2], 10);
            if (!isNaN(lastNumber)) {
                nextNumber = lastNumber + 1; 
            }
        }
    }
    
    const generatedUsername = `POSO-${prefix}-${nextNumber.toString().padStart(3, '0')}`;

    // === NEW: MAGIC LINK GENERATION ===
    const rawToken = crypto.randomBytes(32).toString('hex');
    const hashedToken = crypto.createHash('sha256').update(rawToken).digest('hex');
    const salt = await bcrypt.genSalt(10);
    
    // Create an impossible placeholder password since they will make their own
    const placeholderPassword = await bcrypt.hash(crypto.randomBytes(16).toString('hex'), salt);

    const newStaff = new User({ 
      firstName, 
      lastName, 
      username: generatedUsername, 
      email, 
      role, 
      password: placeholderPassword,
      resetPasswordToken: hashedToken, 
      resetPasswordExpires: Date.now() + 86400000, // Link valid for 24 hours
      requiresPasswordChange: true 
    });
    
    await newStaff.save();

    // === THE FIX: INJECTED REQUIRED 'ROLE' PARAMETER ===
    await AuditLog.create({
      adminId: req.body.adminId,
      adminName: "System",
      role: "superadmin", // <-- MongoDB requires this to prevent the crash
      module: 'staff',
      action: 'Provisioned Staff Account',
      details: `User: ${generatedUsername} | Email: ${email}`
    });

    // === NEW: DISPATCH ENTERPRISE INVITATION EMAIL ===
    const frontendUrl = req.headers.origin || 'https://tricycheck.online';
    const setupUrl = `${frontendUrl}/reset-password/${rawToken}`;

    try {
      await transporter.sendMail({
        to: email,
        subject: "Action Required: POSO System Invitation",
        html: `
          <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 4px 15px rgba(0,0,0,0.1); border: 1px solid #e2e8f0;">
              <div style="background-color: #064e3b; padding: 30px 20px; text-align: center; border-bottom: 4px solid #fbbf24;">
                  <h1 style="color: #ffffff; margin: 0; font-size: 24px; font-weight: 900; letter-spacing: 1px;">POSO COMMAND CENTER</h1>
                  <p style="color: #34d399; margin: 5px 0 0 0; font-size: 12px; text-transform: uppercase; letter-spacing: 2px;">Calasiao Local Government Unit</p>
              </div>
              <div style="padding: 40px 30px; background-color: #f8fafc;">
                  <h2 style="color: #0f172a; font-size: 20px; margin-top: 0;">Welcome to the Team, ${firstName}!</h2>
                  <p style="color: #475569; font-size: 15px; line-height: 1.6;">Your administrative clearance for the <strong>TricyCheck System</strong> has been approved.</p>
                  
                  <div style="background-color: #ecfdf5; border-left: 4px solid #10b981; padding: 20px; margin: 25px 0;">
                      <p style="color: #065f46; margin: 0 0 10px 0; font-size: 14px; font-weight: bold;">YOUR OFFICIAL USERNAME</p>
                      <p style="margin: 0; color: #1e293b; font-family: monospace; font-size: 18px; font-weight: bold;">${generatedUsername}</p>
                  </div>
                  
                  <p style="color: #475569; font-size: 15px; line-height: 1.6; margin-bottom: 30px;">To activate your account, you must create a secure cryptographic password. Click the secure link below to proceed:</p>
                  
                  <div style="text-align: center;">
                      <a href="${setupUrl}" style="display: inline-block; padding: 14px 35px; background-color: #059669; color: #ffffff; text-decoration: none; font-weight: bold; font-size: 16px; border-radius: 6px; box-shadow: 0 4px 6px rgba(5, 150, 105, 0.25); text-transform: uppercase; letter-spacing: 1px;">Initialize Security Key</a>
                  </div>
              </div>
              <div style="background-color: #1e293b; padding: 20px; text-align: center;">
                  <p style="color: #94a3b8; font-size: 11px; margin: 0; line-height: 1.5;">This invitation link expires in 24 hours.</p>
                  <p style="color: #475569; font-size: 10px; margin: 10px 0 0 0; text-transform: uppercase;">© ${new Date().getFullYear()} Municipality of Calasiao • Authorized Personnel Only</p>
              </div>
          </div>
        `
      });
    } catch (mailErr) {
      console.error("📧 Mail dispatch failed.", mailErr);
    }

    res.status(201).json({ message: "Staff provisioned. Secure link dispatched." });
  } catch (error) {
    console.error("❌ Staff Creation Error:", error);
    res.status(500).json({ error: "Failed to provision staff." });
  }
});

// B. Verify the Token & Save New Password
router.post('/reset-password/:token', async (req, res) => {
    try {
        const { newPassword } = req.body;
        
        // 1. === THE FIX: Hash the incoming RAW token from the URL ===
        const hashedIncomingToken = crypto.createHash('sha256').update(req.params.token).digest('hex');
        
        // 2. Find user by the HASHED token AND ensure it hasn't expired
        const user = await User.findOne({
            resetPasswordToken: hashedIncomingToken,
            resetPasswordExpires: { $gt: Date.now() }
        });

        if (!user) return res.status(400).json({ error: "Recovery link is invalid or has expired." });

        // 3. Hash new password and wipe the token data
        const salt = await bcrypt.genSalt(10);
        user.password = await bcrypt.hash(newPassword, salt);
        user.resetPasswordToken = undefined;
        user.resetPasswordExpires = undefined;
        user.requiresPasswordChange = false; // Security cleared
        await user.save();

        res.json({ message: "Password secured successfully." });
    } catch (err) {
        res.status(500).json({ error: "Failed to secure password." });
    }
});

// === THE FIX: STAFF/ADMIN "FORGOT PASSWORD" (MAGIC LINK GENERATOR) ===
router.post('/forgot-password', async (req, res) => {
    try {
        const { email } = req.body;
        if (!email) return res.status(400).json({ error: "Email is required." });

        // Find the staff/admin by email
        const user = await User.findOne({ email, role: { $in: ['superadmin', 'secretary', 'dispatcher'] } });
        
        // For security, do not reveal if the email exists or not. Always return success.
        if (!user) return res.json({ message: "If an account exists, a recovery link has been sent." });

        // Generate a new secure token
        const rawToken = crypto.randomBytes(32).toString('hex');
        const hashedToken = crypto.createHash('sha256').update(rawToken).digest('hex');

        user.resetPasswordToken = hashedToken;
        user.resetPasswordExpires = Date.now() + 86400000; // Link valid for 24 hours
        user.requiresPasswordChange = true; // Trigger the lockdown until they use the link
        await user.save();

        const frontendUrl = req.headers.origin || 'https://tricycheck.online';
        const setupUrl = `${frontendUrl}/reset-password/${rawToken}`;

        try {
            await transporter.sendMail({
                to: email,
                subject: "POSO System: Password Recovery",
                html: `
                  <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 4px 15px rgba(0,0,0,0.1); border: 1px solid #e2e8f0;">
                      <div style="background-color: #064e3b; padding: 30px 20px; text-align: center; border-bottom: 4px solid #fbbf24;">
                          <h1 style="color: #ffffff; margin: 0; font-size: 24px; font-weight: 900; letter-spacing: 1px;">POSO COMMAND CENTER</h1>
                          <p style="color: #34d399; margin: 5px 0 0 0; font-size: 12px; text-transform: uppercase; letter-spacing: 2px;">Calasiao Local Government Unit</p>
                      </div>
                      <div style="padding: 40px 30px; background-color: #f8fafc;">
                          <h2 style="color: #0f172a; font-size: 20px; margin-top: 0;">Password Recovery Request</h2>
                          <p style="color: #475569; font-size: 15px; line-height: 1.6;">A password recovery request was initiated for your official staff account.</p>
                          <p style="color: #475569; font-size: 15px; line-height: 1.6; margin-bottom: 30px;">Click the secure link below to generate a new cryptographic password:</p>
                          
                          <div style="text-align: center;">
                              <a href="${setupUrl}" style="display: inline-block; padding: 14px 35px; background-color: #059669; color: #ffffff; text-decoration: none; font-weight: bold; font-size: 16px; border-radius: 6px; box-shadow: 0 4px 6px rgba(5, 150, 105, 0.25); text-transform: uppercase; letter-spacing: 1px;">Reset Security Key</a>
                          </div>
                      </div>
                      <div style="background-color: #1e293b; padding: 20px; text-align: center;">
                          <p style="color: #94a3b8; font-size: 11px; margin: 0; line-height: 1.5;">This link expires in 24 hours. If you did not request this, please ignore this email.</p>
                          <p style="color: #475569; font-size: 10px; margin: 10px 0 0 0; text-transform: uppercase;">© ${new Date().getFullYear()} Municipality of Calasiao • Authorized Personnel Only</p>
                      </div>
                  </div>
                `
            });
        } catch (mailErr) {
            console.error("📧 Mail dispatch failed.", mailErr);
        }

        res.json({ message: "If an account exists, a recovery link has been sent." });
    } catch (error) {
        console.error("Recovery Error:", error);
        res.status(500).json({ error: "Failed to process recovery request." });
    }
});

// === NEW: STAFF "MY PROFILE" EDITOR ===
router.put('/profile', verifyToken, async (req, res) => {
  try {
    const { firstName, lastName, email } = req.body;
    const adminId = req.body.adminId || req.user?.id; // Grab from token/body

    const updatedAdmin = await User.findByIdAndUpdate(
        adminId, 
        { firstName, lastName, email }, 
        { new: true }
    ).select('-password');

    await logActivity(adminId, 'staff', 'Updated Own Profile', `Updated contact info for ${updatedAdmin.username}`);
    res.json({ message: "Profile updated successfully.", user: updatedAdmin });
  } catch (error) {
    res.status(500).json({ error: "Failed to update profile." });
  }
});

// === NEW: "INFORM" DRIVER WARNING EMAIL ===
router.post('/drivers/:id/inform', verifyToken, requireRole('superadmin', 'secretary'), async (req, res) => {
  try {
    const driver = await User.findById(req.params.id);
    if (!driver || !driver.email) return res.status(400).json({ error: "Driver has no registered email address." });

    await transporter.sendMail({
      to: driver.email,
      subject: "URGENT: POSO Calasiao - Document Compliance Warning",
      html: `
          <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 4px 15px rgba(0,0,0,0.1); border: 1px solid #fca5a5;">
              <div style="background-color: #7f1d1d; padding: 30px 20px; text-align: center; border-bottom: 4px solid #ef4444;">
                  <h1 style="color: #ffffff; margin: 0; font-size: 24px; font-weight: 900; letter-spacing: 1px;">OFFICIAL LGU CITATION</h1>
                  <p style="color: #fca5a5; margin: 5px 0 0 0; font-size: 12px; text-transform: uppercase; letter-spacing: 2px;">POSO Command Center • Compliance Division</p>
              </div>
              <div style="padding: 40px 30px; background-color: #fef2f2;">
                  <h2 style="color: #991b1b; font-size: 18px; margin-top: 0;">Notice of Document Expiry</h2>
                  <p style="color: #7f1d1d; font-size: 15px; line-height: 1.6;">Dear <b>${driver.firstName} ${driver.lastName} (Body No: ${driver.bodyNo})</b>,</p>
                  <p style="color: #7f1d1d; font-size: 15px; line-height: 1.6;">The TricyCheck System has detected missing or expiring regulatory documents attached to your profile.</p>
                  
                  <div style="background-color: #fee2e2; border-left: 4px solid #dc2626; padding: 20px; margin: 25px 0;">
                      <p style="color: #991b1b; margin: 0; font-size: 14px; font-weight: bold;">MANDATORY ACTION REQUIRED</p>
                      <p style="color: #7f1d1d; margin: 5px 0 0 0; font-size: 14px;">To avoid immediate suspension of your franchise permit, please visit the POSO LGU office immediately to update your records.</p>
                  </div>
              </div>
              <div style="background-color: #1e293b; padding: 20px; text-align: center;">
                  <p style="color: #ef4444; font-size: 11px; font-weight: bold; margin: 0;">Do not reply to this automated system email.</p>
                  <p style="color: #475569; font-size: 10px; margin: 10px 0 0 0; text-transform: uppercase;">© ${new Date().getFullYear()} Municipality of Calasiao • Authorized Personnel Only</p>
              </div>
          </div>
      `
    });

    await logActivity(req.body.adminId, 'compliance', 'Dispatched Compliance Warning', `Sent warning to Body No: ${driver.bodyNo}`);
    res.json({ message: "Official Warning Email Dispatched." });
  } catch (error) {
    res.status(500).json({ error: "Failed to dispatch warning email." });
  }
});

// === THE FIX: PHASE 2 - TRIBUNAL SUSPENSION ENGINE ===
router.post('/drivers/:id/suspend', verifyToken, requireRole('superadmin', 'secretary', 'dispatcher'), async (req, res) => {
  try {
    const { duration, reason, adminId } = req.body;
    const driver = await User.findById(req.params.id);
    if (!driver) return res.status(404).json({ error: "Driver not found." });

    let liftDate = null;
    let globalStatus = 'Suspended';

    // Mathematically calculate the exact unlock time
    if (duration === '24h') {
        liftDate = new Date(Date.now() + 24 * 60 * 60 * 1000);
    } else if (duration === '3d') {
        liftDate = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
    } else if (duration === '7d') {
        liftDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    } else if (duration === 'permanent') {
        globalStatus = 'Banned'; // Global ban
        liftDate = new Date('2099-12-31'); // Mathematically permanent
    }

    driver.status = globalStatus;
    driver.driverStatus = 'Suspended';
    driver.suspensionLiftDate = liftDate;
    driver.suspensionReason = reason;

    await driver.save();

    // 🔴 INJECT AUDIT LOG
    await logActivity(adminId, 'fleet', `Deployed Penalty`, `Suspended Body No: ${driver.bodyNo || 'N/A'} for ${duration}. Reason: ${reason}`);

    // === INSTA-BAN WEBSOCKET LASER ===
    const io = req.app.get('io');
    if (io) {
        io.emit('force_logout', {
            userId: driver._id.toString(),
            message: `ACCOUNT SUSPENDED: ${reason}`
        });
    }

    res.json({ message: "Penalty deployed. Driver has been locked out of the system." });
  } catch (error) {
    console.error("Penalty Error:", error);
    res.status(500).json({ error: "Failed to deploy penalty." });
  }
});
// === THE FIX: PHASE 3 - ADMINISTRATIVE UNBAN ENGINE ===
router.post('/drivers/:id/unban', verifyToken, requireRole('superadmin', 'secretary', 'dispatcher'), async (req, res) => {
  try {
    const { adminId } = req.body;
    const driver = await User.findById(req.params.id);
    if (!driver) return res.status(404).json({ error: "Driver not found." });

    // Wipe the suspension data and restore Active status
    driver.status = 'Active';
    driver.driverStatus = 'Active';
    driver.suspensionLiftDate = null;
    driver.suspensionReason = null;

    await driver.save();

    // 🔴 INJECT AUDIT LOG
    await logActivity(adminId, 'fleet', `Lifted Suspension`, `Restored access for Body No: ${driver.bodyNo || 'N/A'}`);

    res.json({ message: "Suspension lifted. Driver access has been fully restored." });
  } catch (error) {
    console.error("Unban Error:", error);
    res.status(500).json({ error: "Failed to lift suspension." });
  }
});
// === THE FIX: F1 HYBRID RADAR API (BOUNDARYLESS SYNC) ===
router.get('/radar', verifyToken, requireRole('superadmin', 'secretary', 'dispatcher'), async (req, res) => {
  try {
    // 1. Fetch all Active drivers (Strict Fortress Mode - No TODA constraints)
    const activeDrivers = await User.find({ 
        role: 'driver', 
        driverStatus: 'Active', 
        status: 'Active' 
    }).select('firstName lastName bodyNo phone operatorName isBoundary profilePic homeToda'); // <-- THE FIX: ADDED homeToda

    // 2. Fetch all Active Emergency/Complaint Tickets
    const activeTickets = await Ticket.find({ status: { $in: ['Open', 'In Progress'] } })
      .populate('passengerId', 'firstName lastName phone')
      .populate('driverId', 'firstName lastName bodyNo');

    res.json({ activeDrivers, activeTickets });
  } catch (error) {
    console.error("Radar Sync Error:", error);
    res.status(500).json({ error: "Failed to synchronize radar data." });
  }
});

module.exports = router;