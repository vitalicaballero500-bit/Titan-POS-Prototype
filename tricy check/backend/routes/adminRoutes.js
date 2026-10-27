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
  { name: 'orPic', maxCount: 1 }, { name: 'crPic', maxCount: 1 },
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
      .populate('lastRenewedBy', 'firstName lastName role')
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

// 2A. APPROVE DRIVER (WITH STRICT DUPLICATE CREDENTIAL GUARD)
router.put('/drivers/:id/approve', verifyToken, requireRole('superadmin', 'secretary'), async (req, res) => {
  try {
    const driver = await User.findById(req.params.id);
    if (!driver || driver.role !== 'driver') return res.status(404).json({ error: "Driver application not found." });
    if (driver.driverStatus === 'Active') return res.status(400).json({ error: "Driver is already active." });

    // Verify no other driver already holds this Body No., Plate No., or License No.
    if (driver.bodyNo && driver.bodyNo.trim() !== "") {
      const cleanBody = driver.bodyNo.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const dupBody = await User.findOne({ _id: { $ne: driver._id }, bodyNo: {$regex: new RegExp(`^${cleanBody}$`, 'i') } });
      if (dupBody) {
        return res.status(409).json({ error: `Cannot approve: Body No. "${driver.bodyNo}" is already registered to ${dupBody.firstName} ${dupBody.lastName}.` });
      }
    }

    if (driver.plateNo && driver.plateNo.trim() !== "") {
      const cleanPlate = driver.plateNo.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const dupPlate = await User.findOne({ _id: { $ne: driver._id }, plateNo: {$regex: new RegExp(`^${cleanPlate}$`, 'i') } });
      if (dupPlate) {
        return res.status(409).json({ error: `Cannot approve: Plate No. "${driver.plateNo}" is already registered to ${dupPlate.firstName} ${dupPlate.lastName} (Body #${dupPlate.bodyNo || 'N/A'}).` });
      }
    }

    if (driver.licenseNo && driver.licenseNo.trim() !== "") {
      const cleanLic = driver.licenseNo.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const dupLic = await User.findOne({ _id: { $ne: driver._id }, licenseNo: {$regex: new RegExp(`^${cleanLic}$`, 'i') } });
      if (dupLic) {
        return res.status(409).json({ error: `Cannot approve: License No. "${driver.licenseNo}" is already registered to ${dupLic.firstName} ${dupLic.lastName}.` });
      }
    }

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

    // 4. Dispatch Official POSO Email (No Download Button — Clean Official LGU Credentials Notice)
    if (driver.email) {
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
                    <p style="color: #475569; font-size: 15px; line-height: 1.6;">Your documents have been audited and verified by the Calasiao Public Order and Safety Office (POSO). Your tricycle unit (<b>Body No. ${driver.bodyNo || 'N/A'}</b>) is now officially cleared for dispatch.</p>
                    
                    <div style="background-color: #ecfdf5; border-left: 4px solid #10b981; padding: 20px; margin: 25px 0;">
                        <p style="color: #065f46; margin: 0 0 10px 0; font-size: 12px; font-weight: bold;">YOUR APP LOGIN CREDENTIALS</p>
                        <p style="margin: 0 0 5px 0; color: #1e293b; font-size: 14px;"><b>Username / Phone:</b> <span style="font-family: monospace; font-size: 16px;">${driver.phone}</span></p>
                        <p style="margin: 0; color: #1e293b; font-size: 14px;"><b>Temp Password:</b> <span style="font-family: monospace; font-size: 16px; color: #059669;">${tempPassword}</span></p>
                    </div>
                    
                    <p style="color: #475569; font-size: 14px; line-height: 1.6; margin-bottom: 15px;">Open your installed <b>TricyCheck</b> mobile application and sign in using your mobile number and temporary password above.</p>
                    <p style="color: #ef4444; font-size: 13px; font-weight: bold; margin-bottom: 10px;">⚠️ SECURITY ALERT: You must change this temporary password immediately upon your first login.</p>
                </div>
                <div style="background-color: #1e293b; padding: 20px; text-align: center;">
                    <p style="color: #475569; font-size: 10px; margin: 0; text-transform: uppercase;">© ${new Date().getFullYear()} Municipality of Calasiao • Public Order and Safety Office</p>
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
// 3. EDIT EXISTING DRIVER (WITH FULL UNIQUENESS VALIDATION)
router.put('/drivers/:id', verifyToken, requireRole('superadmin', 'secretary'), driverUploads, async (req, res) => {
  try {
    const updateData = { ...req.body };
    const adminId = updateData.adminId; 
    const targetId = req.params.id;

    // === THE FIX: THE MONGODB NULLIFIER ===
    if (updateData.email === "" || updateData.email?.trim() === "") {
        updateData.email = undefined; 
    } else {
        updateData.email = updateData.email.trim().toLowerCase();
    }

    if (updateData.phone) updateData.phone = updateData.phone.trim();
    if (updateData.bodyNo) updateData.bodyNo = updateData.bodyNo.trim().toUpperCase();
    if (updateData.plateNo) updateData.plateNo = updateData.plateNo.trim().toUpperCase();
    if (updateData.licenseNo) updateData.licenseNo = updateData.licenseNo.trim().toUpperCase();

    // 1. Check Duplicate Phone
    if (updateData.phone) {
      const dupPhone = await User.findOne({ _id: { $ne: targetId }, phone: updateData.phone });
      if (dupPhone) {
        return res.status(409).json({ error: `Mobile number "${updateData.phone}" is already registered to ${dupPhone.firstName} ${dupPhone.lastName}.` });
      }
    }

    // 2. Check Duplicate Email
    if (updateData.email) {
      const cleanEmail = updateData.email.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const dupEmail = await User.findOne({ _id: { $ne: targetId }, email: {$regex: new RegExp(`^${cleanEmail}$`, 'i') } });
      if (dupEmail) {
        return res.status(409).json({ error: `Email "${updateData.email}" is already registered to ${dupEmail.firstName} ${dupEmail.lastName}.` });
      }
    }

    // 3. Check Duplicate Body No.
    if (updateData.bodyNo) {
      const cleanBody = updateData.bodyNo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const dupBody = await User.findOne({ _id: { $ne: targetId }, bodyNo: {$regex: new RegExp(`^${cleanBody}$`, 'i') } });
      if (dupBody) {
        return res.status(409).json({ error: `Franchise Body No. "${updateData.bodyNo}" is already assigned to ${dupBody.firstName} ${dupBody.lastName}.` });
      }
    }

    // 4. Check Duplicate Plate / MV No.
    if (updateData.plateNo) {
      const cleanPlate = updateData.plateNo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const dupPlate = await User.findOne({ _id: { $ne: targetId }, plateNo: {$regex: new RegExp(`^${cleanPlate}$`, 'i') } });
      if (dupPlate) {
        return res.status(409).json({ error: `Plate / MV File No. "${updateData.plateNo}" is already registered to ${dupPlate.firstName} ${dupPlate.lastName} (Body #${dupPlate.bodyNo || 'N/A'}).` });
      }
    }

    // 5. Check Duplicate License No.
    if (updateData.licenseNo) {
      const cleanLic = updateData.licenseNo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const dupLic = await User.findOne({ _id: { $ne: targetId }, licenseNo: {$regex: new RegExp(`^${cleanLic}$`, 'i') } });
      if (dupLic) {
        return res.status(409).json({ error: `LTO License No. "${updateData.licenseNo}" is already registered to ${dupLic.firstName} ${dupLic.lastName}.` });
      }
    }

    // === THE FIX: CLOUDINARY NETWORK IMAGE PATHING (ADMIN DIRECT RE-UPLOAD) ===
    let adminUploadedNewDocs = false;
    if (req.files && req.files['profilePic']) { updateData.profilePic = req.files['profilePic'][0].path; adminUploadedNewDocs = true; }
    if (req.files && req.files['licensePic']) { updateData.licensePic = req.files['licensePic'][0].path; adminUploadedNewDocs = true; }
    if (req.files && req.files['orPic']) { updateData.orPic = req.files['orPic'][0].path; adminUploadedNewDocs = true; }
    if (req.files && req.files['crPic']) { updateData.crPic = req.files['crPic'][0].path; adminUploadedNewDocs = true; }
    if (req.files && req.files['orcrPic']) { updateData.orcrPic = req.files['orcrPic'][0].path; adminUploadedNewDocs = true; }
    if (req.files && req.files['franchisePic']) { updateData.franchisePic = req.files['franchisePic'][0].path; adminUploadedNewDocs = true; }

    // Track which Admin Officer updated/renewed the driver's credentials
    if (adminId) {
      const adminDoc = await User.findById(adminId);
      if (adminDoc) {
        updateData.lastRenewedBy = adminDoc._id;
        updateData.lastRenewedByName = `${adminDoc.firstName} ${adminDoc.lastName}`;
        updateData.lastRenewedByRole = adminDoc.role;
        updateData.lastRenewedAt = new Date();
        if (adminUploadedNewDocs) {
          updateData.renewalStatus = 'Approved';
        }
      }
    }

    const updatedDriver = await User.findByIdAndUpdate(targetId, updateData, { new: true });

    if (adminId) {
      await logActivity(adminId, 'fleet', adminUploadedNewDocs ? 'Renewed & Re-uploaded Driver Docs' : 'Updated Driver Profile', `Body No: ${updateData.bodyNo} | Driver: ${updateData.firstName} ${updateData.lastName}`);
    }

    const io = req.app.get('io');
    if (io) {
      io.emit('driver_renewal_updated', { userId: String(targetId), driver: updatedDriver });
      io.emit('fleet_updated');
    }

    res.json({ message: "Driver updated successfully", driver: updatedDriver });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Failed to update driver" });
  }
});

// 3B. DRIVER SELF-SERVICE DOCUMENT RENEWAL SUBMISSION (GOES TO PENDING RENEWAL AUDIT)
router.post('/drivers/:id/submit-renewal', verifyToken, driverUploads, async (req, res) => {
  try {
    const driver = await User.findById(req.params.id);
    if (!driver || driver.role !== 'driver') {
      return res.status(404).json({ error: "Driver account not found." });
    }

    const currentPending = driver.pendingRenewal ? driver.pendingRenewal.toObject?.() || driver.pendingRenewal : {};
    const updatedPending = {
      licenseNo: req.body.licenseNo ? req.body.licenseNo.trim().toUpperCase() : (currentPending.licenseNo || driver.licenseNo || ""),
      licenseExpiry: req.body.licenseExpiry ? new Date(req.body.licenseExpiry) : (currentPending.licenseExpiry || driver.licenseExpiry || null),
      licensePic: (req.files && req.files['licensePic']) ? req.files['licensePic'][0].path : (currentPending.licensePic || ""),
      plateNo: req.body.plateNo ? req.body.plateNo.trim().toUpperCase() : (currentPending.plateNo || driver.plateNo || ""),
      orCrExpiry: req.body.orCrExpiry ? new Date(req.body.orCrExpiry) : (currentPending.orCrExpiry || driver.orCrExpiry || null),
      orPic: (req.files && req.files['orPic']) ? req.files['orPic'][0].path : (currentPending.orPic || ""),
      crPic: (req.files && req.files['crPic']) ? req.files['crPic'][0].path : (currentPending.crPic || ""),
      bodyNo: req.body.bodyNo ? req.body.bodyNo.trim().toUpperCase() : (currentPending.bodyNo || driver.bodyNo || ""),
      franchisePermitExpiry: req.body.franchisePermitExpiry ? new Date(req.body.franchisePermitExpiry) : (currentPending.franchisePermitExpiry || driver.franchisePermitExpiry || null),
      franchisePic: (req.files && req.files['franchisePic']) ? req.files['franchisePic'][0].path : (currentPending.franchisePic || ""),
      submittedAt: new Date()
    };

    driver.pendingRenewal = updatedPending;
    driver.renewalStatus = 'Pending';
    driver.renewalRejectionReason = "";

    driver.notifications.push({
      title: "Renewal Submitted for POSO Audit",
      message: "Your renewed document photo(s) and expiration date(s) have been transmitted to the POSO Command Center for verification.",
      type: "info",
      targetChannel: 'driver'
    });

    await driver.save();

    const io = req.app.get('io');
    if (io) {
      io.emit('fleet_updated');
    }

    res.json({
      message: "Renewal submitted! POSO will audit and approve your updated credentials shortly.",
      driver
    });
  } catch (error) {
    console.error("Renewal Upload Error:", error);
    res.status(500).json({ error: "Failed to submit renewal documents." });
  }
});

// 3C. POSO ADMIN APPROVE PENDING DRIVER RENEWAL (RECORDS STAFF / SUPERADMIN AUDITOR)
router.put('/drivers/:id/approve-renewal', verifyToken, requireRole('superadmin', 'secretary'), async (req, res) => {
  try {
    const { adminId } = req.body;
    const driver = await User.findById(req.params.id);
    if (!driver || driver.role !== 'driver') return res.status(404).json({ error: "Driver not found." });

    const pending = driver.pendingRenewal || {};
    if (pending.licenseNo) driver.licenseNo = pending.licenseNo;
    if (pending.licenseExpiry) driver.licenseExpiry = pending.licenseExpiry;
    if (pending.licensePic) driver.licensePic = pending.licensePic;

    if (pending.plateNo) driver.plateNo = pending.plateNo;
    if (pending.orCrExpiry) driver.orCrExpiry = pending.orCrExpiry;
    if (pending.orPic) driver.orPic = pending.orPic;
    if (pending.crPic) driver.crPic = pending.crPic;

    if (pending.bodyNo) driver.bodyNo = pending.bodyNo;
    if (pending.franchisePermitExpiry) driver.franchisePermitExpiry = pending.franchisePermitExpiry;
    if (pending.franchisePic) driver.franchisePic = pending.franchisePic;

    const adminUser = await User.findById(adminId || req.user?.id);
    driver.renewalStatus = 'Approved';
    driver.renewalRejectionReason = "";
    if (adminUser) {
      driver.lastRenewedBy = adminUser._id;
      driver.lastRenewedByName = `${adminUser.firstName} ${adminUser.lastName}`;
      driver.lastRenewedByRole = adminUser.role;
      driver.lastRenewedAt = new Date();
    }

    driver.notifications.push({
      title: "Document Renewal Approved • Radar Unlocked",
      message: `POSO Officer ${driver.lastRenewedByName || 'Admin'} verified and approved your renewed credentials. Your updated expiration dates are now active.`,
      type: "success",
      targetChannel: 'driver'
    });

    await driver.save();

    await logActivity(
      adminId || req.user?.id,
      'compliance',
      'Approved Credential Renewal',
      `Body No: ${driver.bodyNo || 'N/A'} | Driver: ${driver.firstName} ${driver.lastName}`
    );

    if (driver.email) {
      try {
        await transporter.sendMail({
          to: driver.email,
          subject: "Official POSO Notice: Document Renewal Approved",
          html: `
            <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 8px; overflow: hidden; border: 1px solid #a7f3d0;">
              <div style="background-color: #064e3b; padding: 25px 20px; text-align: center; border-bottom: 4px solid #10b981;">
                <h1 style="color: #ffffff; margin: 0; font-size: 22px; font-weight: 900;">POSO COMMAND CENTER</h1>
                <p style="color: #34d399; margin: 5px 0 0 0; font-size: 11px; text-transform: uppercase; letter-spacing: 2px;">Credential Renewal Approved</p>
              </div>
              <div style="padding: 30px; background-color: #f8fafc;">
                <p style="color: #0f172a; font-size: 15px;">Dear <b>${driver.firstName} ${driver.lastName} (Body #${driver.bodyNo || 'N/A'})</b>,</p>
                <p style="color: #475569; font-size: 14px; line-height: 1.6;">Your renewed regulatory documents have been audited and approved by <b>${driver.lastRenewedByName || 'POSO Compliance Division'}</b>. Your Booking Radar is unlocked and cleared for dispatch.</p>
              </div>
            </div>
          `
        });
      } catch (e) {}
    }

    const io = req.app.get('io');
    if (io) {
      io.emit('driver_renewal_updated', { userId: String(driver._id), driver });
      io.emit('driver_notification', { userId: String(driver._id) });
      io.emit('fleet_updated');
    }

    res.json({ message: "Driver credential renewal approved and synced!", driver });
  } catch (error) {
    console.error("Approve Renewal Error:", error);
    res.status(500).json({ error: "Failed to approve renewal." });
  }
});

// 3D. POSO ADMIN REJECT PENDING DRIVER RENEWAL
router.put('/drivers/:id/reject-renewal', verifyToken, requireRole('superadmin', 'secretary'), async (req, res) => {
  try {
    const { adminId, reason } = req.body;
    const driver = await User.findById(req.params.id);
    if (!driver || driver.role !== 'driver') return res.status(404).json({ error: "Driver not found." });

    driver.renewalStatus = 'Rejected';
    driver.renewalRejectionReason = (reason || "Uploaded renewal photo was blurry or mismatched.").trim();

    driver.notifications.push({
      title: "Renewal Returned for Correction",
      message: `POSO returned your document renewal.\nReason: "${driver.renewalRejectionReason}"\nPlease re-upload a clear photo in your Driver Profile.`,
      type: "warning",
      targetChannel: 'driver'
    });

    await driver.save();

    await logActivity(
      adminId || req.user?.id,
      'compliance',
      'Returned Credential Renewal',
      `Body No: ${driver.bodyNo || 'N/A'} | Reason: ${driver.renewalRejectionReason}`
    );

    const io = req.app.get('io');
    if (io) {
      io.emit('driver_renewal_updated', { userId: String(driver._id), driver });
      io.emit('driver_notification', { userId: String(driver._id) });
      io.emit('fleet_updated');
    }

    res.json({ message: "Renewal returned to driver for correction.", driver });
  } catch (error) {
    res.status(500).json({ error: "Failed to reject renewal." });
  }
});
// PASSENGER MANAGEMENT (PROGRESSIVE 1ST, 2ND, 3RD OFFENSE ENGINE + GMAIL + IN-APP INBOX + LIVE SOCKET)
router.put('/users/:id/status', verifyToken, requireRole('superadmin', 'secretary'), async (req, res) => {
  try {
    const { status, offenseTier, reason, adminId } = req.body;
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ error: "Passenger not found." });

    const io = req.app.get('io');

    // BRANCH 1: LIFT SUSPENSION / RESTORE ACTIVE ACCESS
    if (status === 'Active') {
      user.status = 'Active';
      user.suspensionLiftDate = null;
      user.suspensionReason = "";

      user.notifications.push({
        title: "Account Restriction Lifted • Access Restored",
        message: "POSO has lifted the disciplinary restriction on your commuter account. You may now book tricycle rides normally.",
        type: "success",
        targetChannel: 'passenger'
      });

      await user.save();
      await logActivity(adminId, 'passengers', 'Restored Passenger Account', `Lifted restriction for ${user.firstName} ${user.lastName} (${user.phone})`);

      if (user.email) {
        try {
          await transporter.sendMail({
            to: user.email,
            subject: "Official POSO Notice: Commuter Account Restored",
            html: `
              <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 8px; overflow: hidden; border: 1px solid #a7f3d0;">
                  <div style="background-color: #064e3b; padding: 30px 20px; text-align: center; border-bottom: 4px solid #10b981;">
                      <h1 style="color: #ffffff; margin: 0; font-size: 24px; font-weight: 900;">POSO COMMAND CENTER</h1>
                      <p style="color: #34d399; margin: 5px 0 0 0; font-size: 12px; text-transform: uppercase; letter-spacing: 2px;">Commuter Clearance Restored</p>
                  </div>
                  <div style="padding: 35px 30px; background-color: #f8fafc;">
                      <h2 style="color: #0f172a; font-size: 18px; margin-top: 0;">Ride Booking Access Restored</h2>
                      <p style="color: #475569; font-size: 15px; line-height: 1.6;">Dear <b>${user.firstName} ${user.lastName}</b>,</p>
                      <p style="color: #475569; font-size: 15px; line-height: 1.6;">The disciplinary restriction on your TricyCheck commuter account has been officially lifted by the Calasiao Public Order and Safety Office (POSO). You may now resume booking verified tricycles through the mobile app.</p>
                  </div>
              </div>
            `
          });
        } catch (mailErr) {
          console.error("📧 Passenger unban email failed:", mailErr.message);
        }
      }

      if (io) {
        io.emit('passenger_status_updated', {
          userId: user._id.toString(),
          status: 'Active',
          offenseTier: user.offenseTier || '',
          offenseCount: user.offenseCount || 0,
          suspensionReason: '',
          suspensionLiftDate: null
        });
        io.emit('passenger_notification', { userId: user._id.toString() });
        io.emit('users_updated');
      }

      return res.json({ message: "Passenger account restored and notified via Gmail & App Inbox.", user });
    }

    // BRANCH 2: DEPLOY PROGRESSIVE OFFENSE PENALTY (1ST, 2ND, OR 3RD OFFENSE)
    const selectedTier = offenseTier || '1st Offense';
    const violationReason = (reason || 'Violation of POSO Commuter Safety Guidelines').trim();

    let finalStatus = 'Suspended';
    let liftDate = null;
    let durationLabel = '24 Hours';

    if (selectedTier === '1st Offense') {
      finalStatus = 'Suspended';
      liftDate = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 Hours
      durationLabel = '24-Hour Suspension (1st Offense)';
      user.offenseCount = Math.max(1, (user.offenseCount || 0) + 1);
    } else if (selectedTier === '2nd Offense') {
      finalStatus = 'Suspended';
      liftDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 Days
      durationLabel = '7-Day Suspension (2nd Offense)';
      user.offenseCount = Math.max(2, (user.offenseCount || 0) + 1);
    } else {
      // 3rd Offense -> Permanent Ban
      finalStatus = 'Banned';
      liftDate = new Date('2099-12-31');
      durationLabel = 'Permanent Account Ban (3rd Offense)';
      user.offenseCount = Math.max(3, (user.offenseCount || 0) + 1);
    }

    const formattedLift = finalStatus === 'Banned'
      ? 'Indefinite (Permanent Revocation)'
      : liftDate.toLocaleString('en-PH', { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' });

    user.status = finalStatus;
    user.offenseTier = selectedTier;
    user.suspensionReason = violationReason;
    user.suspensionLiftDate = liftDate;

    // 1. Push Official Notice to Passenger's In-App Inbox
    user.notifications.push({
      title: finalStatus === 'Banned' ? `🚫 ${selectedTier}: Permanent Account Ban` : `⚠️ ${selectedTier}: Account Suspended`,
      message: `Penalty: ${durationLabel}\nReason: "${violationReason}"\nUnlock Schedule: ${formattedLift}\n\nWhile restricted, ride booking is disabled. If you believe this is an error, you may contact the POSO Support Desk.`,
      type: "warning",
      targetChannel: 'passenger'
    });

    await user.save();

    // 2. Record Audit Trail
    await logActivity(adminId, 'passengers', `Deployed ${selectedTier}`, `Passenger: ${user.firstName} ${user.lastName} (${user.phone}) | Status: ${finalStatus} | Reason: ${violationReason}`);

    // 3. Dispatch Official POSO Disciplinary Notice to Passenger's Gmail
    if (user.email) {
      try {
        await transporter.sendMail({
          to: user.email,
          subject: `Official POSO Notice: ${selectedTier} — Commuter Account ${finalStatus}`,
          html: `
            <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 4px 15px rgba(0,0,0,0.1); border: 1px solid #fca5a5;">
                <div style="background-color: #7f1d1d; padding: 30px 20px; text-align: center; border-bottom: 4px solid #ef4444;">
                    <h1 style="color: #ffffff; margin: 0; font-size: 24px; font-weight: 900; letter-spacing: 1px;">POSO DISCIPLINARY NOTICE</h1>
                    <p style="color: #fca5a5; margin: 5px 0 0 0; font-size: 12px; text-transform: uppercase; letter-spacing: 2px;">${selectedTier.toUpperCase()} • ${finalStatus.toUpperCase()}</p>
                </div>
                <div style="padding: 35px 30px; background-color: #fef2f2;">
                    <h2 style="color: #991b1b; font-size: 18px; margin-top: 0;">Notice of Commuter Account Restriction</h2>
                    <p style="color: #7f1d1d; font-size: 15px; line-height: 1.6;">Dear <b>${user.firstName} ${user.lastName}</b>,</p>
                    <p style="color: #7f1d1d; font-size: 15px; line-height: 1.6;">Your TricyCheck Commuter account has been placed under disciplinary restriction by the Calasiao Public Order and Safety Office (POSO).</p>
                    
                    <div style="background-color: #fee2e2; border-left: 4px solid #dc2626; padding: 20px; margin: 25px 0;">
                        <p style="color: #991b1b; margin: 0 0 8px 0; font-size: 13px; font-weight: bold;">OFFICIAL PENALTY RECORD</p>
                        <p style="color: #7f1d1d; margin: 0 0 5px 0; font-size: 14px;"><b>Offense Level:</b> ${durationLabel}</p>
                        <p style="color: #7f1d1d; margin: 0 0 5px 0; font-size: 14px;"><b>Recorded Reason:</b> "${violationReason}"</p>
                        <p style="color: #7f1d1d; margin: 0; font-size: 14px;"><b>Unlock Schedule:</b> ${formattedLift}</p>
                    </div>

                    <p style="color: #7f1d1d; font-size: 14px; line-height: 1.6;">You may still log into your TricyCheck mobile app to view your restriction status and official POSO Inbox, but ride booking privileges are locked until the restriction is lifted.</p>
                </div>
            </div>
          `
        });
      } catch (mailErr) {
        console.error("📧 Passenger disciplinary email failed:", mailErr.message);
      }
    }

    // 4. Emit Real-Time Lockout Popup to Passenger's Screen (No Refresh Needed!)
    if (io) {
      io.emit('passenger_status_updated', {
        userId: user._id.toString(),
        status: finalStatus,
        offenseTier: selectedTier,
        offenseCount: user.offenseCount,
        suspensionReason: violationReason,
        suspensionLiftDate: liftDate
      });
      io.emit('passenger_notification', { userId: user._id.toString() });
      io.emit('users_updated');
    }

    res.json({ message: `${selectedTier} deployed. Passenger notified via Gmail, App Inbox, and Live Screen Popup.`, user });
  } catch (error) {
    console.error("Passenger Status Error:", error);
    res.status(500).json({ error: "Failed to update passenger status." });
  }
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

// COMPLIANCE HUB ENGINE (STRICTLY APPROVED FLEET + PENDING RENEWALS + OFFICER TRACKING)
router.get('/compliance', verifyToken, requireRole('superadmin', 'secretary', 'dispatcher'), async (req, res) => {
  try {
    const today = new Date();
    const thirtyDaysFromNow = new Date();
    thirtyDaysFromNow.setDate(today.getDate() + 30);

    const atRiskDrivers = await User.find({
      role: 'driver',
      driverStatus: { $in: ['Active', 'Offline', 'Suspended'] },
      $or: [
        { renewalStatus: 'Pending' },
        { licenseExpiry: { $lte: thirtyDaysFromNow } },
        { orCrExpiry: { $lte: thirtyDaysFromNow } },
        { franchisePermitExpiry: { $lte: thirtyDaysFromNow } },
        { licenseExpiry: null },
        { orCrExpiry: null },
        { franchisePermitExpiry: null }
      ]
    })
    .populate('lastRenewedBy', 'firstName lastName role')
    .select('firstName lastName bodyNo plateNo licenseNo phone email address status driverStatus licenseExpiry orCrExpiry franchisePermitExpiry profilePic renewalStatus pendingRenewal lastRenewedBy lastRenewedByName lastRenewedByRole lastRenewedAt');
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
    const todaysBookings = await Booking.find({
        createdAt: { $gte: startOfDay, $lte: endOfDay },
        status: 'completed'
    });
    const todayRevenue = todaysBookings.reduce((sum, booking) => sum + (Number(booking.fare) || 0), 0);

    // 3. Count Drivers (Strictly Approved Fleet vs. Pending KYC Queue)
    const activeDrivers = await User.countDocuments({ 
        role: 'driver', 
        status: 'Active', 
        driverStatus: { $in: ['Active', 'Offline'] } 
    });
    const pendingDrivers = await User.countDocuments({ 
        role: 'driver', 
        driverStatus: 'Pending' 
    });

    // 4. Count Active Rides (Any booking that isn't completed or cancelled)
    const activeRides = await Booking.countDocuments({
        status: { $in: ['pending', 'accepted', 'On Trip', 'in_progress'] }
    });

    // 5. Fetch Expiring/Missing Compliance Data (Approved Drivers Only)
    const thirtyDaysFromNow = new Date();
    thirtyDaysFromNow.setDate(new Date().getDate() + 30);
    const expiringDrivers = await User.find({
      role: 'driver',
      driverStatus: { $in: ['Active', 'Offline'] },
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

    if (!email || !email.trim()) return res.status(400).json({ error: "Email is required for staff accounts." });
    const cleanEmail = email.trim().toLowerCase();
    
    const existingEmail = await User.findOne({ 
      email: { $regex: new RegExp(`^${cleanEmail.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') } 
    });
    if (existingEmail) return res.status(409).json({ error: "This email address already exists in the system." });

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
    
    const placeholderPassword = await bcrypt.hash(crypto.randomBytes(16).toString('hex'), salt);

    const newStaff = new User({ 
      firstName: firstName.trim(), 
      lastName: lastName.trim(), 
      username: generatedUsername, 
      email: cleanEmail, 
      role, 
      password: placeholderPassword,
      resetPasswordToken: hashedToken, 
      resetPasswordExpires: Date.now() + 86400000,
      requiresPasswordChange: true 
    });
    
    await newStaff.save();

    await logActivity(req.body.adminId || req.user?.id, 'staff', 'Provisioned Staff Account', `User: ${generatedUsername} | Role: ${role} | Email: ${cleanEmail}`);

    const io = req.app.get('io');
    if (io) io.emit('staff_updated');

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

// === NEW: "INFORM" DRIVER WARNING (EMAIL + IN-APP INBOX) ===
router.post('/drivers/:id/inform', verifyToken, requireRole('superadmin', 'secretary'), async (req, res) => {
  try {
    const driver = await User.findById(req.params.id);
    if (!driver) return res.status(404).json({ error: "Driver not found." });

    // 1. Push Official Citation to Driver's In-App Inbox
    driver.notifications.push({
      title: "Document Compliance Warning",
      message: `POSO Compliance Division detected expiring or missing regulatory documents on your profile (Body No: ${driver.bodyNo || 'N/A'}). Please visit the POSO office to update your records and avoid suspension.`,
      type: "warning"
    });
    await driver.save();

    // 2. Dispatch Official Email if present
    if (driver.email) {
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
    }

    // 3. Ping Driver's App Inbox Live
    const io = req.app.get('io');
    if (io) {
      io.emit('driver_notification', { userId: driver._id.toString() });
    }

    await logActivity(req.body.adminId, 'compliance', 'Dispatched Compliance Warning', `Sent warning to Body No: ${driver.bodyNo}`);
    res.json({ message: "Official Warning Dispatched to Email & In-App Inbox." });
  } catch (error) {
    res.status(500).json({ error: "Failed to dispatch warning." });
  }
});

// === THE FIX: PHASE 2 - TRIBUNAL SUSPENSION ENGINE (DUAL INBOX + EMAIL + RADAR LOCK) ===
router.post('/drivers/:id/suspend', verifyToken, requireRole('superadmin', 'secretary', 'dispatcher'), async (req, res) => {
  try {
    const { duration, reason, adminId } = req.body;
    const driver = await User.findById(req.params.id);
    if (!driver) return res.status(404).json({ error: "Driver not found." });

    let liftDate = null;
    let globalStatus = 'Suspended';
    let durationLabel = '24 Hours';

    if (duration === '24h') {
        liftDate = new Date(Date.now() + 24 * 60 * 60 * 1000);
        durationLabel = '24 Hours';
    } else if (duration === '3d') {
        liftDate = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
        durationLabel = '3 Days';
    } else if (duration === '7d') {
        liftDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
        durationLabel = '7 Days';
    } else if (duration === 'permanent') {
        globalStatus = 'Banned';
        liftDate = new Date('2099-12-31');
        durationLabel = 'Permanent Ban';
    }

    const formattedLift = duration === 'permanent' 
        ? 'Indefinite (Permanent Revocation)' 
        : liftDate.toLocaleString('en-PH', { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' });

    driver.status = globalStatus;
    driver.driverStatus = 'Suspended';
    driver.suspensionLiftDate = liftDate;
    driver.suspensionReason = reason;

    // 1. Push Official Tribunal Notice to Driver's In-App Inbox
    driver.notifications.push({
      title: duration === 'permanent' ? "Permanent Dispatch Ban Issued" : `Dispatch Suspended (${durationLabel})`,
      message: `Reason: "${reason}"\n\nYour Booking Radar has been locked by POSO. Unlock Schedule: ${formattedLift}.`,
      type: "warning"
    });

    await driver.save();

    // 2. Inject Audit Log
    await logActivity(adminId, 'fleet', `Deployed Penalty`, `Suspended Body No: ${driver.bodyNo || 'N/A'} for ${durationLabel}. Reason: ${reason}`);

    // 3. Dispatch Official Email Notification (Non-blocking)
    if (driver.email) {
      try {
        await transporter.sendMail({
          to: driver.email,
          subject: `POSO Disciplinary Notice: Dispatch ${duration === 'permanent' ? 'Banned' : 'Suspended'}`,
          html: `
            <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 4px 15px rgba(0,0,0,0.1); border: 1px solid #fca5a5;">
                <div style="background-color: #7f1d1d; padding: 30px 20px; text-align: center; border-bottom: 4px solid #ef4444;">
                    <h1 style="color: #ffffff; margin: 0; font-size: 24px; font-weight: 900; letter-spacing: 1px;">POSO TRIBUNAL NOTICE</h1>
                    <p style="color: #fca5a5; margin: 5px 0 0 0; font-size: 12px; text-transform: uppercase; letter-spacing: 2px;">Disciplinary Action Deployed</p>
                </div>
                <div style="padding: 40px 30px; background-color: #fef2f2;">
                    <h2 style="color: #991b1b; font-size: 18px; margin-top: 0;">Notice of Dispatch Suspension</h2>
                    <p style="color: #7f1d1d; font-size: 15px; line-height: 1.6;">Dear <b>${driver.firstName} ${driver.lastName} (Body No: ${driver.bodyNo || 'N/A'})</b>,</p>
                    <p style="color: #7f1d1d; font-size: 15px; line-height: 1.6;">Your TricyCheck Driver account has been placed under disciplinary suspension by the Calasiao Public Order and Safety Office.</p>
                    
                    <div style="background-color: #fee2e2; border-left: 4px solid #dc2626; padding: 20px; margin: 25px 0;">
                        <p style="color: #991b1b; margin: 0 0 8px 0; font-size: 13px; font-weight: bold;">PENALTY DETAILS</p>
                        <p style="color: #7f1d1d; margin: 0 0 5px 0; font-size: 14px;"><b>Duration:</b> ${durationLabel}</p>
                        <p style="color: #7f1d1d; margin: 0 0 5px 0; font-size: 14px;"><b>Recorded Violation:</b> "${reason}"</p>
                        <p style="color: #7f1d1d; margin: 0; font-size: 14px;"><b>Lift Schedule:</b> ${formattedLift}</p>
                    </div>

                    <p style="color: #7f1d1d; font-size: 14px; line-height: 1.6;">You may still log into your driver app to view your trip history and official POSO inbox, but your Booking Radar will remain locked until the suspension is lifted.</p>
                </div>
            </div>
          `
        });
      } catch (mailErr) {
        console.error("📧 Suspension email failed:", mailErr.message);
      }
    }

    // 4. Emit Live WebSocket Lock to Driver's Radar
    const io = req.app.get('io');
    if (io) {
        io.emit('driver_suspended', {
            userId: driver._id.toString(),
            status: globalStatus,
            driverStatus: 'Suspended',
            suspensionReason: reason,
            suspensionLiftDate: liftDate
        });
    }

    res.json({ message: "Penalty deployed. Driver radar locked and notice sent to App Inbox & Email." });
  } catch (error) {
    console.error("Penalty Error:", error);
    res.status(500).json({ error: "Failed to deploy penalty." });
  }
});

// === THE FIX: PHASE 3 - ADMINISTRATIVE UNBAN ENGINE (DUAL INBOX + EMAIL + RADAR UNLOCK) ===
router.post('/drivers/:id/unban', verifyToken, requireRole('superadmin', 'secretary', 'dispatcher'), async (req, res) => {
  try {
    const { adminId } = req.body;
    const driver = await User.findById(req.params.id);
    if (!driver) return res.status(404).json({ error: "Driver not found." });

    driver.status = 'Active';
    driver.driverStatus = 'Offline';
    driver.suspensionLiftDate = null;
    driver.suspensionReason = "";

    // 1. Push Official Clearance Notice to Driver's In-App Inbox
    driver.notifications.push({
      title: "Suspension Lifted • Access Restored",
      message: "POSO has officially lifted your disciplinary suspension. Your Booking Radar is now unlocked and you may resume accepting rides.",
      type: "success"
    });

    await driver.save();

    // 2. Inject Audit Log
    await logActivity(adminId, 'fleet', `Lifted Suspension`, `Restored access for Body No: ${driver.bodyNo || 'N/A'}`);

    // 3. Dispatch Official Email Notification
    if (driver.email) {
      try {
        await transporter.sendMail({
          to: driver.email,
          subject: "POSO Notice: Suspension Lifted & Dispatch Restored",
          html: `
            <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 4px 15px rgba(0,0,0,0.1); border: 1px solid #a7f3d0;">
                <div style="background-color: #064e3b; padding: 30px 20px; text-align: center; border-bottom: 4px solid #10b981;">
                    <h1 style="color: #ffffff; margin: 0; font-size: 24px; font-weight: 900; letter-spacing: 1px;">POSO COMMAND CENTER</h1>
                    <p style="color: #34d399; margin: 5px 0 0 0; font-size: 12px; text-transform: uppercase; letter-spacing: 2px;">Clearance Restored</p>
                </div>
                <div style="padding: 40px 30px; background-color: #f8fafc;">
                    <h2 style="color: #0f172a; font-size: 18px; margin-top: 0;">Dispatch Access Restored</h2>
                    <p style="color: #475569; font-size: 15px; line-height: 1.6;">Dear <b>${driver.firstName} ${driver.lastName} (Body No: ${driver.bodyNo || 'N/A'})</b>,</p>
                    <p style="color: #475569; font-size: 15px; line-height: 1.6;">Your disciplinary suspension has been officially lifted by POSO. You may now tap <b>"Start Finding Rides"</b> in your TricyCheck Driver App.</p>
                </div>
            </div>
          `
        });
      } catch (mailErr) {
        console.error("📧 Unban email failed:", mailErr.message);
      }
    }

    // 4. Emit Live WebSocket Unlock to Driver's App
    const io = req.app.get('io');
    if (io) {
        io.emit('driver_unbanned', {
            userId: driver._id.toString()
        });
    }

    res.json({ message: "Suspension lifted. Driver radar unlocked and notified via Email & Inbox." });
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