const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const Settings = require('../models/Settings'); 
const axios = require('axios'); 
const { upload } = require('../config/cloudinary'); // THE FIX: MULTI-FILE CLOUD ENGINE 

// === THE NEW GATEKEEPER: RESEND HTTP API BYPASS ===
const transporter = {
    sendMail: async (mailOptions) => {
        const resendApiKey = process.env.RESEND_API_KEY;
        if (!resendApiKey) throw new Error("Missing RESEND_API_KEY in environment variables.");

        try {
            const response = await axios.post('https://api.resend.com/emails', {
                from: "TricyCheck Security <no-reply@tricycheck.online>",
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

const JWT_SECRET = process.env.JWT_SECRET || "super_secret_key_123"; 

// === THE FIX: EMAIL RECOVERY VAULT ===
// We restored this map exclusively for Email recovery. SMS relies 100% on UniSMS.
const otpVault = new Map();

// === THE FIX: UNISMS OTP SPAM SHIELD ===
const rateLimit = require('express-rate-limit');
const otpLimiter = rateLimit({
    windowMs: 60 * 1000, // 60 seconds cooldown
    max: 1, // 1 SMS per IP per minute
    message: { error: "Security Alert: Please wait 60 seconds before requesting another SMS." }
});

// 1. REGISTER
router.post('/register', async (req, res) => {
  const { firstName, lastName, email, phone, password, role } = req.body;
  try {
    const existingUser = await User.findOne({ phone });
    if (existingUser) return res.status(400).json({ error: "Phone number already exists" });

    if (email && email.trim() !== "") {
      const cleanEmail = email.trim().toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const existingEmail = await User.findOne({ email: { $regex: new RegExp(`^${cleanEmail}$`, 'i') } });
      if (existingEmail) return res.status(400).json({ error: "Email address is already registered." });
    }

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    const user = new User({ firstName, lastName, email: email?.trim().toLowerCase(), phone, password: hashedPassword, role });
    await user.save();

    const io = req.app.get('io');
    if (io) io.emit('users_updated');

    res.status(201).json({ message: "User created successfully" });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// === HELPER: AUTO-UNLOCK EXPIRED DRIVER & PASSENGER SUSPENSIONS ===
const checkAndClearExpiredSuspension = async (user) => {
  if (
    (user.driverStatus === 'Suspended' || user.status === 'Suspended') &&
    user.status !== 'Banned' &&
    user.suspensionLiftDate &&
    new Date() >= new Date(user.suspensionLiftDate)
  ) {
    user.status = 'Active';
    if (user.role === 'driver') {
      user.driverStatus = 'Offline';
    }
    user.suspensionLiftDate = null;
    user.suspensionReason = "";
    user.notifications.push({
      title: "Suspension Timer Completed",
      message: user.role === 'driver'
        ? "Your temporary suspension period has ended. Your Booking Radar is now unlocked."
        : "Your temporary suspension period has ended. Your ride booking access is now restored.",
      type: "success"
    });
    await user.save();
  }
};

// 2. LOGIN (Allows Suspended/Banned Passengers & Drivers Inside to View Lockout Modal & POSO Inbox)
router.post('/login', async (req, res) => {
  const { phone, password } = req.body;
  try {
    const user = await User.findOne({ phone });
    if (!user) return res.status(400).json({ error: "User not found" });

    // Auto-clear expired temporary suspensions before checking status
    await checkAndClearExpiredSuspension(user);

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) return res.status(400).json({ error: "Invalid password" });
    
    const token = jwt.sign({ id: user._id, role: user.role }, JWT_SECRET, { expiresIn: '12h' });

    res.json({ 
      token, 
      user: { 
        id: user._id, 
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        phone: user.phone,
        role: user.role,
        status: user.status || 'Active',
        offenseCount: user.offenseCount || 0,
        offenseTier: user.offenseTier || '',
        savedPlaces: user.savedPlaces || [],
        bodyNo: user.bodyNo || '',
        plateNo: user.plateNo || '',
        licenseNo: user.licenseNo || '',
        rejectionReason: user.rejectionReason || '',
        suspensionReason: user.suspensionReason || '',
        suspensionLiftDate: user.suspensionLiftDate || null,
        driverStatus: user.driverStatus || 'Pending',
        homeToda: user.homeToda || 'Unassigned',
        profilePic: user.profilePic || '',
        licensePic: user.licensePic || '',
        orPic: user.orPic || user.orcrPic || '',
        crPic: user.crPic || user.orcrPic || '',
        orcrPic: user.orcrPic || '',
        franchisePic: user.franchisePic || '',
        licenseExpiry: user.licenseExpiry,
        orCrExpiry: user.orCrExpiry,
        franchisePermitExpiry: user.franchisePermitExpiry,
        renewalStatus: user.renewalStatus || 'None',
        renewalRejectionReason: user.renewalRejectionReason || '',
        pendingRenewal: user.pendingRenewal || null,
        lastRenewedByName: user.lastRenewedByName || '',
        lastRenewedByRole: user.lastRenewedByRole || '',
        lastRenewedAt: user.lastRenewedAt || null,
        requiresPasswordChange: user.requiresPasswordChange || false 
      } 
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 3. ADD A SAVED PLACE
router.post('/:id/places', async (req, res) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ error: "User not found" });
    const { type, name, lat, lng } = req.body;
    user.savedPlaces.push({ type, name, lat, lng });
    await user.save();
    res.json({ message: "Place saved successfully", savedPlaces: user.savedPlaces });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 4. UPDATE USER PROFILE
router.put('/update/:id', async (req, res) => {
  try {
    const { firstName, lastName, email } = req.body;
    const updatedUser = await User.findByIdAndUpdate(
      req.params.id,
      { firstName, lastName, email },
      { new: true, runValidators: true }
    );
    if (!updatedUser) return res.status(404).json({ error: "User not found" });

    res.json({
      message: "Profile updated successfully",
      user: {
        id: updatedUser._id,
        firstName: updatedUser.firstName,
        lastName: updatedUser.lastName,
        email: updatedUser.email,
        phone: updatedUser.phone,
        role: updatedUser.role,
        savedPlaces: updatedUser.savedPlaces,
        profilePic: updatedUser.profilePic || '' 
      }
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 5. ADMIN / STAFF LOGIN
router.post('/admin-login', async (req, res) => {
  const { username, password } = req.body;
  try {
    const user = await User.findOne({ username });
    if (!user) return res.status(400).json({ error: "Invalid Admin ID: This username does not exist." });

    if (user.status === 'Suspended') {
        return res.status(403).json({ error: "Access Denied: Your staff account has been suspended by POSO." });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) return res.status(400).json({ error: "Incorrect Password. Please try again." });

    if (!['superadmin', 'secretary', 'dispatcher'].includes(user.role)) {
        return res.status(403).json({ error: "Access Denied. Official POSO Staff Only." });
    }

    const token = jwt.sign({ id: user._id, role: user.role }, process.env.JWT_SECRET || "super_secret_key_123", { expiresIn: '12h' });

    res.json({ 
      token, 
      user: { 
          id: user._id, 
          username: user.username, 
          email: user.email || '',
          role: user.role, 
          firstName: user.firstName, 
          lastName: user.lastName,
          requiresPasswordChange: user.requiresPasswordChange || false
      } 
    });
  } catch (error) {
    res.status(500).json({ error: "Server error during login" });
  }
});

// 6. DELETE A SAVED PLACE
router.delete('/:id/places/:placeId', async (req, res) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ error: "User not found" });
    user.savedPlaces.pull(req.params.placeId);
    await user.save();
    res.json({ message: "Place deleted successfully", savedPlaces: user.savedPlaces });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 7. UPDATE A SAVED PLACE
router.put('/:id/places/:placeId', async (req, res) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ error: "User not found" });
    const place = user.savedPlaces.id(req.params.placeId);
    if (!place) return res.status(404).json({ error: "Place not found" });

    const { name, lat, lng } = req.body;
    place.name = name; place.lat = lat; place.lng = lng;
    await user.save();
    res.json({ message: "Place updated successfully", savedPlaces: user.savedPlaces });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 8. VERIFY STREET-HAIL DRIVER (STRICTLY APPROVED & ACTIVE FLEET ONLY)
router.get('/verify-driver', async (req, res) => {
  const { query } = req.query;
  try {
    if (!query || !query.trim()) {
      return res.status(400).json({ error: "Please enter a Body Number or Plate Number." });
    }

    const cleanQuery = query.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    
    const drivers = await User.find({
      role: 'driver',
      status: 'Active',
      driverStatus: { $in: ['Active', 'Offline'] },$or: [
        { bodyNo: { $regex: new RegExp(`^${cleanQuery}$`, 'i') } },
        { plateNo: { $regex: new RegExp(`^${cleanQuery}$`, 'i') } }
      ]
    });

    if (!drivers || drivers.length === 0) {
        return res.status(404).json({ error: "This tricycle is NOT an approved or active unit in the POSO database." });
    }

    const publicProfiles = drivers.map(driver => ({
      _id: driver._id, 
      firstName: driver.firstName,
      lastNameInitial: driver.lastName.charAt(0), 
      lastName: driver.lastName,
      bodyNo: driver.bodyNo,
      plateNo: driver.plateNo,
      status: driver.driverStatus, 
      profilePic: driver.profilePic || '',
      homeToda: driver.homeToda || 'Unassigned'
    }));

    res.json({ drivers: publicProfiles });
  } catch (error) {
    console.error("Verification Error:", error);
    res.status(500).json({ error: "Server error while verifying driver." });
  }
});

// 9. GET FRESH USER DATA
router.get('/me', async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: "No token provided" });
    }
    const token = authHeader.split(' ')[1];
    const decoded = jwt.verify(token, JWT_SECRET); 
    const user = await User.findById(decoded.id).select('-password');
    if (!user) return res.status(404).json({ error: "User not found" });

    // Auto-clear expired temporary driver or passenger suspensions on refresh
    await checkAndClearExpiredSuspension(user);

    res.json({
      id: user._id, firstName: user.firstName, lastName: user.lastName, email: user.email, phone: user.phone,
      role: user.role, status: user.status || 'Active',
      offenseCount: user.offenseCount || 0,
      offenseTier: user.offenseTier || '',
      savedPlaces: user.savedPlaces || [], bodyNo: user.bodyNo || '', plateNo: user.plateNo || '',
      licenseNo: user.licenseNo || '',
      rejectionReason: user.rejectionReason || '',
      suspensionReason: user.suspensionReason || '',
      suspensionLiftDate: user.suspensionLiftDate || null,
      driverStatus: user.driverStatus || 'Pending', homeToda: user.homeToda || 'Unassigned', profilePic: user.profilePic || '',
      licensePic: user.licensePic || '',
      orPic: user.orPic || user.orcrPic || '',
      crPic: user.crPic || user.orcrPic || '',
      orcrPic: user.orcrPic || '',
      franchisePic: user.franchisePic || '',
      licenseExpiry: user.licenseExpiry, orCrExpiry: user.orCrExpiry, franchisePermitExpiry: user.franchisePermitExpiry,
      renewalStatus: user.renewalStatus || 'None',
      renewalRejectionReason: user.renewalRejectionReason || '',
      pendingRenewal: user.pendingRenewal || null,
      lastRenewedByName: user.lastRenewedByName || '',
      lastRenewedByRole: user.lastRenewedByRole || '',
      lastRenewedAt: user.lastRenewedAt || null,
      requiresPasswordChange: user.requiresPasswordChange || false
    });
  } catch (error) {
    res.status(401).json({ error: "Invalid token" });
  }
});

// 10. UNIVERSAL PASSWORD CHANGER
router.put('/change-password', async (req, res) => {
    const { userId, currentPassword, newPassword } = req.body;
    try {
      const user = await User.findById(userId);
      if (!user) return res.status(404).json({ error: "User not found" });
  
      const isMatch = await bcrypt.compare(currentPassword, user.password);
      if (!isMatch) return res.status(400).json({ error: "Incorrect current password" });
  
      const salt = await bcrypt.genSalt(10);
      user.password = await bcrypt.hash(newPassword, salt);
      user.requiresPasswordChange = false; 
      
      await user.save();
      res.json({ message: "Password updated successfully" });
    } catch (error) {
      res.status(500).json({ error: "Server error while changing password" });
    }
});

// === 11. THE ACADEMIC MOCK ENGINE: REQUEST OTP ===
router.post('/request-otp', otpLimiter, async (req, res) => {
  const { phone } = req.body;
  if (!phone) return res.status(400).json({ error: "Phone number is required" });

  try {
    const existingUser = await User.findOne({ phone });
    if (existingUser) {
        // === THE FIX: ALLOW PENDING & REJECTED DRIVERS TO REQUEST OTP TO ACCESS VAULT / RESUBMIT ===
        const isUnapprovedDriver = existingUser.role === 'driver' && 
            (existingUser.driverStatus === 'Pending' || existingUser.driverStatus === 'Rejected');
            
        if (!isUnapprovedDriver) {
            return res.status(400).json({ error: "Phone number already registered. Please go back and Login." });
        }
    }

    // 1. Generate a real, random 6-digit OTP
    const dynamicOtp = Math.floor(100000 + Math.random() * 900000).toString();
    
    // 2. Store in the local server vault for 5 minutes
    otpVault.set(phone, { otp: dynamicOtp, expiresAt: Date.now() + 5 * 60 * 1000 });

    console.log(`\n🎓 --- ACADEMIC MOCK SMS TRIGGERED FOR: ${phone} | OTP: ${dynamicOtp} ---`);
    
    // 3. Send the OTP back to the frontend so it can trigger the UI Popup
    res.json({ 
        message: "Academic Mock SMS generated.", 
        referenceId: phone, // We use the phone as the vault reference
        mockOtp: dynamicOtp 
    });
  } catch (error) {
    res.status(500).json({ error: "Failed to generate Mock SMS." });
  }
});

// === 12. THE ACADEMIC MOCK ENGINE: VERIFY OTP ===
router.post('/verify-otp', async (req, res) => {
  const { otp, referenceId } = req.body;
  if (!otp || !referenceId) return res.status(400).json({ error: "PIN and Reference ID are required" });

  try {
    // Retrieve the dynamic OTP from the server vault
    const storedData = otpVault.get(referenceId);
    
    if (!storedData) return res.status(400).json({ error: "OTP expired or not requested." });
    if (Date.now() > storedData.expiresAt) {
        otpVault.delete(referenceId);
        return res.status(400).json({ error: "OTP has expired." });
    }
    if (storedData.otp !== otp) return res.status(406).json({ error: "Invalid PIN. Please try again." });

    // If successful, unlock the gate and clear the vault
    otpVault.delete(referenceId);
    console.log(`\n🎓 --- ACADEMIC UAT VERIFIED FOR: ${referenceId} ---`);
    
    // === THE FIX: THE REINSTALL & REJECTION TRAP (OTP-ONLY VAULT ACCESS) ===
    const existingDriver = await User.findOne({ phone: referenceId || req.body.phone, role: 'driver' });
    
    if (existingDriver && (existingDriver.driverStatus === 'Pending' || existingDriver.driverStatus === 'Rejected')) {
        console.log(`🔒 REINSTALL/REJECTED TRAP ENGAGED: Routing ${existingDriver.phone} back to Vault/Wizard.`);
        
        const token = jwt.sign({ id: existingDriver._id, role: existingDriver.role }, JWT_SECRET, { expiresIn: '24h' });
        
        return res.json({ 
            message: "Identity Verified.",
            action: 'RESTORE_VAULT',
            token,
            user: {
                id: existingDriver._id,
                firstName: existingDriver.firstName,
                lastName: existingDriver.lastName,
                email: existingDriver.email,
                phone: existingDriver.phone,
                role: existingDriver.role,
                driverStatus: existingDriver.driverStatus,
                rejectionReason: existingDriver.rejectionReason,
                bodyNo: existingDriver.bodyNo,
                plateNo: existingDriver.plateNo,
                licenseNo: existingDriver.licenseNo,
                address: existingDriver.address,
                tricycleColor: existingDriver.tricycleColor,
                profilePic: existingDriver.profilePic
            }
        });
    }
    // ============================================================

    res.json({ message: "Phone number verified successfully!", action: 'PROCEED_TO_REGISTER' });
  } catch (error) {
    res.status(500).json({ error: "Verification server error." });
  }
});

// === 12.5 THE GCASH-STYLE DRIVER ONBOARDING WIZARD (DUAL OR + CR UPLOADS) ===
const driverUploads = upload.fields([
    { name: 'profilePic', maxCount: 1 }, 
    { name: 'licensePic', maxCount: 1 },
    { name: 'orPic', maxCount: 1 }, 
    { name: 'crPic', maxCount: 1 },
    { name: 'orcrPic', maxCount: 1 }, 
    { name: 'franchisePic', maxCount: 1 }
]);

router.post('/driver-onboard', driverUploads, async (req, res) => {
  try {
    const { 
      firstName, lastName, phone, bodyNo, plateNo, licenseNo,
      licenseExpiry, orCrExpiry, franchisePermitExpiry,
      email, address, emergencyContactName, emergencyContactPhone, tricycleColor, bloodType
    } = req.body;

    // 1. Strict Phone Identity Validation
    const existingUser = await User.findOne({ phone });
    if (existingUser) {
        if (existingUser.driverStatus !== 'Rejected' && existingUser.driverStatus !== 'Pending') {
            return res.status(409).json({ error: "This mobile number is already registered to an active account." });
        }
    }

    // 2. Format & Check Unique Email
    const finalEmail = (email && email.trim() !== "") ? email.trim().toLowerCase() : undefined;
    if (finalEmail) {
       const existingEmail = await User.findOne({ 
         email: { $regex: new RegExp(`^${finalEmail.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') }, 
         _id: { $ne: existingUser?._id } 
       });
       if (existingEmail) return res.status(409).json({ error: "This email address is already registered to another user." });
    }

    // 2.5. STRICT UNIQUENESS GATE FOR LICENSE NO., PLATE NO., AND BODY NO.
    const cleanLicense = (licenseNo || "").trim().toUpperCase();
    const cleanPlate = (plateNo || "").trim().toUpperCase();
    const cleanBody = (bodyNo || "").trim().toUpperCase();

    if (cleanLicense) {
      const dupLicense = await User.findOne({
        _id: { $ne: existingUser?._id },
        licenseNo: { $regex: new RegExp(`^${cleanLicense.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') }
      });
      if (dupLicense) {
        return res.status(409).json({ error: `LTO Driver's License No. "${cleanLicense}" is already registered in the POSO database.` });
      }
    }

    if (cleanPlate) {
      const dupPlate = await User.findOne({
        _id: { $ne: existingUser?._id },
        plateNo: { $regex: new RegExp(`^${cleanPlate.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') }
      });
      if (dupPlate) {
        return res.status(409).json({ error: `Tricycle Plate / MV File No. "${cleanPlate}" is already registered to another unit.` });
      }
    }

    if (cleanBody) {
      const dupBody = await User.findOne({
        _id: { $ne: existingUser?._id },
        bodyNo: { $regex: new RegExp(`^${cleanBody.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') }
      });
      if (dupBody) {
        return res.status(409).json({ error: `Franchise Body No. "${cleanBody}" is already assigned to another registered driver.` });
      }
    }

    // 3. Extract Cloudinary URLs (Separate OR and CR + legacy fallback)
    let profilePic = '', licensePic = '', orPic = '', crPic = '', orcrPic = '', franchisePic = '';
    if (req.files) {
      if (req.files['profilePic']) profilePic = req.files['profilePic'][0].path;
      if (req.files['licensePic']) licensePic = req.files['licensePic'][0].path;
      if (req.files['orPic']) orPic = req.files['orPic'][0].path;
      if (req.files['crPic']) crPic = req.files['crPic'][0].path;
      if (req.files['orcrPic']) orcrPic = req.files['orcrPic'][0].path;
      if (req.files['franchisePic']) franchisePic = req.files['franchisePic'][0].path;
    }

    // 4. Create Impossible Placeholder Password (Since POSO hasn't approved them yet)
    const crypto = require('crypto');
    const impossiblePassword = await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 10);

    // 5. Update if Rejected or Pending resubmission, otherwise Create New
    if (existingUser && (existingUser.driverStatus === 'Rejected' || existingUser.driverStatus === 'Pending')) {
        existingUser.firstName = firstName;
        existingUser.lastName = lastName;
        existingUser.email = finalEmail;
        existingUser.bodyNo = bodyNo;
        existingUser.plateNo = plateNo;
        existingUser.licenseNo = licenseNo || existingUser.licenseNo;
        existingUser.licenseExpiry = licenseExpiry;
        existingUser.orCrExpiry = orCrExpiry;
        existingUser.franchisePermitExpiry = franchisePermitExpiry;
        existingUser.address = address;
        existingUser.emergencyContactName = emergencyContactName;
        existingUser.emergencyContactPhone = emergencyContactPhone;
        existingUser.tricycleColor = tricycleColor;
        existingUser.bloodType = bloodType;
        existingUser.driverStatus = 'Pending';
        existingUser.rejectionReason = ""; // Clear the rejection!
        
        if (profilePic) existingUser.profilePic = profilePic;
        if (licensePic) existingUser.licensePic = licensePic;
        if (orPic) existingUser.orPic = orPic;
        if (crPic) existingUser.crPic = crPic;
        if (orcrPic || orPic) existingUser.orcrPic = orcrPic || orPic;
        if (franchisePic) existingUser.franchisePic = franchisePic;

        await existingUser.save();
        
        const token = jwt.sign({ id: existingUser._id, role: 'driver' }, JWT_SECRET, { expiresIn: '24h' });
        return res.status(200).json({ message: "Application resubmitted to POSO.", token, user: existingUser });
    } else {
        const newDriver = new User({
          role: 'driver',
          firstName, lastName, phone, username: phone, email: finalEmail, password: impossiblePassword,
          bodyNo, plateNo, licenseNo, driverStatus: 'Pending', status: 'Active',
          licenseExpiry, orCrExpiry, franchisePermitExpiry,
          address, emergencyContactName, emergencyContactPhone, tricycleColor, bloodType,
          profilePic, licensePic, orPic, crPic, orcrPic: orcrPic || orPic, franchisePic
        });

        await newDriver.save();
        
        // Return a temporary token so the app can hold them in the Vault
        const token = jwt.sign({ id: newDriver._id, role: 'driver' }, JWT_SECRET, { expiresIn: '24h' });
        return res.status(201).json({ message: "Application submitted to POSO.", token, user: newDriver });
    }

  } catch (error) {
    console.error("🚨 Onboarding Payload Error:", error);
    if (error.name === 'ValidationError') {
        return res.status(400).json({ error: Object.values(error.errors).map(val => val.message).join(', ') });
    }
    res.status(500).json({ error: "Failed to submit application. Check connection." });
  }
});

// === 13. OMNI-CHANNEL FORGOT PASSWORD OTP ===
router.post('/forgot-password/request-otp', async (req, res) => {
  const { phone, method } = req.body; 
  if (!phone) return res.status(400).json({ error: "Phone number is required" });

  try {
    const existingUser = await User.findOne({ phone });
    if (!existingUser) return res.status(404).json({ error: "No account found with this phone number." });

    // === ROUTE 1: ENTERPRISE CLOUD MAILER (Uses local Vault) ===
    if (method === 'email') {
        if (!existingUser.email) return res.status(400).json({ error: "No email address linked to this account for recovery." });
        
        const otp = Math.floor(100000 + Math.random() * 900000).toString();
        otpVault.set(phone, { otp, expiresAt: Date.now() + 5 * 60 * 1000 });
        
        const maskedEmail = existingUser.email.replace(/(.{2})(.*)(?=@)/, "$1***");

        await transporter.sendMail({
            to: existingUser.email,
            subject: "Official LGU Notice: Password Reset PIN",
            html: `
                <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 4px 15px rgba(0,0,0,0.1); border: 1px solid #e2e8f0;">
                    <div style="background-color: #064e3b; padding: 30px 20px; text-align: center; border-bottom: 4px solid #fbbf24;">
                        <h1 style="color: #ffffff; margin: 0; font-size: 24px; font-weight: 900; letter-spacing: 1px;">POSO COMMAND CENTER</h1>
                        <p style="color: #34d399; margin: 5px 0 0 0; font-size: 12px; text-transform: uppercase; letter-spacing: 2px;">Calasiao Local Government Unit</p>
                    </div>
                    <div style="padding: 40px 30px; background-color: #f8fafc; text-align: center;">
                        <h2 style="color: #0f172a; font-size: 20px; margin-top: 0;">Account Recovery PIN</h2>
                        <p style="color: #475569; font-size: 15px; line-height: 1.6;">You requested a password reset for your TricyCheck Mobile account. Here is your secure One-Time Password (OTP):</p>
                        
                        <div style="background-color: #ffffff; padding: 25px; border-radius: 10px; margin: 30px auto; width: max-content; border: 2px dashed #059669; box-shadow: 0 4px 6px rgba(0,0,0,0.05);">
                            <h1 style="font-size: 44px; letter-spacing: 12px; color: #064e3b; margin: 0; font-family: monospace;">${otp}</h1>
                        </div>
                        
                        <p style="color: #ef4444; font-size: 13px; font-weight: bold; margin-bottom: 10px;">⚠️ This code expires in 5 minutes. Do not share this PIN with anyone.</p>
                    </div>
                    <div style="background-color: #1e293b; padding: 20px; text-align: center;">
                        <p style="color: #475569; font-size: 10px; margin: 0; text-transform: uppercase;">© ${new Date().getFullYear()} Municipality of Calasiao • Authorized Personnel Only</p>
                    </div>
                </div>
            `
        });
        console.log(`\n📧 --- ENTERPRISE MAIL DISPATCHED TO: ${existingUser.email} ---\n`);
        return res.json({ message: `Secure OTP dispatched to your registered email (${maskedEmail}).` });
    }

    // === ROUTE 2: LIVE UNISMS GATEWAY (FORGOT PASSWORD) ===
    else if (method === 'sms') {
        const dynamicOtp = Math.floor(100000 + Math.random() * 900000).toString();
        otpVault.set(phone, { otp: dynamicOtp, expiresAt: Date.now() + 5 * 60 * 1000 });
        
        try {
            // 🚨 PASTE YOUR UNISMS SECRET KEY HERE 🚨
            const UNISMS_SECRET_KEY = process.env.UNISMS_SECRET_KEY || "sk_17bbe314-c066-42e9-a8af-1e26ccca8ec7";
            
            // The official UniSMS HTTP API Call
            const response = await axios.post('https://unismsapi.com/api/sms', {
                recipient: phone, // The 11-digit 09XXXXXXXXX from the frontend
                content: `Your TricyCheck account recovery PIN is ${dynamicOtp}. This code expires in 5 mins. Do not share this with anyone.`,
                sender_id: 'UnisoftDEV' // Mandatory sandbox sender ID
            }, {
                auth: { username: UNISMS_SECRET_KEY, password: '' },
                headers: { 'Content-Type': 'application/json' }
            });

            console.log(`\n📱 --- LIVE SMS FIRED TO: ${phone} | UniSMS MSG ID: ${response.data?.message_id} ---`);
            return res.json({ 
                message: "Secure OTP dispatched via SMS.", 
                referenceId: phone // Keeping the vault reference intact
            });

        } catch (smsError) {
            console.error("🚨 UniSMS Dispatch Error:", smsError.response?.data || smsError.message);
            
            // === THE FIX: GRACEFUL FALLBACK (ANTI-CRASH) ===
            // If the UniSMS 6-credit limit is hit, or the panelist uses a Smart number,
            // we catch the crash here and fall back to the academic mock mode so the defense continues seamlessly.
            console.log(`\n🎓 --- FALLBACK TO MOCK SMS FOR: ${phone} | OTP: ${dynamicOtp} ---`);
            return res.json({ 
                message: "SMS Gateway Limited (Check Server Console).", 
                referenceId: phone,
                mockOtp: dynamicOtp 
            });
        }
    }

  } catch (error) {
    console.error("❌ OTP Generation Error:", error.response?.data || error.message);
    res.status(500).json({ error: "Failed to generate OTP. Check connection." });
  }
});

// === 14. OMNI-CHANNEL RESET PASSWORD VERIFICATION ===
router.post('/forgot-password/reset', async (req, res) => {
  const { phone, otp, newPassword, referenceId } = req.body;
  
  if (!phone || !otp || !newPassword) return res.status(400).json({ error: "Missing required fields." });

  try {
    // === BRANCH A: ACADEMIC MOCK SMS VERIFICATION ===
    if (referenceId) {
        const storedData = otpVault.get(referenceId);
        if (!storedData) return res.status(400).json({ error: "No OTP requested, or it expired." });
        if (Date.now() > storedData.expiresAt) {
            otpVault.delete(referenceId); 
            return res.status(400).json({ error: "OTP has expired. Please request a new one." });
        }
        if (storedData.otp !== otp) return res.status(406).json({ error: "Invalid SMS OTP code." });
        
        otpVault.delete(referenceId);
    } 
    // === BRANCH B: Email Verification (Local Vault handles it) ===
    else {
        const storedData = otpVault.get(phone);
        if (!storedData) return res.status(400).json({ error: "No Email OTP requested, or it expired." });
        
        if (Date.now() > storedData.expiresAt) {
          otpVault.delete(phone); 
          return res.status(400).json({ error: "Email OTP has expired. Please request a new one." });
        }
        if (storedData.otp !== otp) return res.status(400).json({ error: "Invalid Email OTP code." });
        
        otpVault.delete(phone);
    }

    // If verification passes (either branch), update the password securely
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(newPassword, salt);
    
    await User.findOneAndUpdate({ phone }, { password: hashedPassword, requiresPasswordChange: false });
    
    res.json({ message: "Password reset successfully!" });
  } catch (error) {
    console.error("❌ Reset Error:", error);
    res.status(500).json({ error: "Failed to reset password." });
  }
});

// === 15. THE GLOBAL OFFLINE VAULT (APPROVED DRIVERS ONLY) ===
router.get('/global-offline-vault', async (req, res) => {
  try {
    const activeDrivers = await User.find({ 
      role: 'driver', 
      status: 'Active',
      driverStatus: { $in: ['Active', 'Offline'] }
    }).select('firstName lastName bodyNo plateNo driverStatus profilePic homeToda');
    res.json(activeDrivers);
  } catch (error) {
    res.status(500).json({ error: "Failed to fetch global vault." });
  }
});

// === 16. PUBLIC FARE MATRIX FOR PASSENGER APP ===
router.get('/fare-matrix', async (req, res) => {
  try {
    let settings = await Settings.findOne();
    if (!settings) settings = { baseFare: 12, perKmRate: 1 };
    res.json({ baseFare: settings.baseFare, perKmRate: settings.perKmRate });
  } catch (error) {
    res.status(500).json({ error: "Failed to fetch public fare matrix." });
  }
});

// Helper: Returns true ONLY starting the day AFTER the expiration date (00:00:00 next day)
const isExpiredNextDay = (dateVal) => {
  if (!dateVal) return false;
  const d = new Date(dateVal);
  const endOfExpDay = new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 23, 59, 59, 999);
  return new Date() > endOfExpDay;
};

// === 17. THE IGNITION SWITCH (WITH NEXT-DAY EXPIRATION LOCKOUT) ===
router.put('/status', async (req, res) => {
  try {
    const { driverId, driverStatus } = req.body;
    if (!driverId || !driverStatus) return res.status(400).json({ error: "Missing required fields" });

    if (driverStatus === 'Active') {
        const currentDriver = await User.findById(driverId);
        if (!currentDriver) return res.status(404).json({ error: "Driver not found" });

        // Auto-unlock if temporary suspension timer has expired
        await checkAndClearExpiredSuspension(currentDriver);

        // === NEXT-DAY DOCUMENT EXPIRATION LOCKOUT ===
        const expiredDocs = [];
        if (isExpiredNextDay(currentDriver.licenseExpiry)) expiredDocs.push("Driver's License");
        if (isExpiredNextDay(currentDriver.orCrExpiry)) expiredDocs.push("Tricycle OR/CR");
        if (isExpiredNextDay(currentDriver.franchisePermitExpiry)) expiredDocs.push("MTOP Franchise Permit");

        if (expiredDocs.length > 0) {
            return res.status(403).json({
                error: `DISPATCH LOCKED: Your ${expiredDocs.join(', ')} expired. Please upload your renewed document in your Driver Profile for POSO verification.`
            });
        }

        // === THE FIX: TRIBUNAL SUSPENSION & BAN IGNITION LOCK ===
        if (currentDriver.driverStatus === 'Suspended' || currentDriver.status === 'Suspended' || currentDriver.status === 'Banned') {
            const isPerm = currentDriver.status === 'Banned';
            const liftText = (!isPerm && currentDriver.suspensionLiftDate)
                ? new Date(currentDriver.suspensionLiftDate).toLocaleString('en-PH', { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' })
                : 'Indefinite (Permanent Ban)';
            return res.status(403).json({ 
                error: `DISPATCH SUSPENDED: Your account is locked by POSO.\n\nReason: "${currentDriver.suspensionReason || 'Administrative Violation'}"\nUnlock Schedule: ${liftText}` 
            });
        }

        // === THE FIX: HACKER IGNITION BYPASS SHIELD ===
        if (currentDriver.driverStatus === 'Pending' || currentDriver.driverStatus === 'Rejected') {
            console.warn(`🛑 HACKER SHIELD: Driver ${currentDriver.firstName} attempted to force-ignite radar without POSO approval.`);
            return res.status(403).json({ error: "SECURITY LOCK: You cannot go online until POSO has officially approved your application." });
        }
        // ==============================================

        if (currentDriver.bodyNo && currentDriver.bodyNo.trim() !== "") {
            const activePartner = await User.findOne({
                _id: { $ne: driverId }, 
                bodyNo: currentDriver.bodyNo,
                driverStatus: 'Active'
            });

            if (activePartner) {
                console.warn(`🛑 BOUNCER DENIED IGNITION: Driver ${currentDriver.firstName} attempted to hijack Body #${currentDriver.bodyNo} from ${activePartner.firstName}.`);
                return res.status(409).json({ 
                    error: `ACCESS DENIED: Body No. ${currentDriver.bodyNo} is currently online with ${activePartner.firstName}. They must go offline before you can start your shift.` 
                });
            }
        }
    }

    const updatedUser = await User.findByIdAndUpdate(
        driverId,
        { driverStatus: driverStatus },
        { new: true }
    );

    if (!updatedUser) return res.status(404).json({ error: "Driver not found" });

    console.log(`🟢 RADAR IGNITION: Driver ${updatedUser.firstName} is now ${driverStatus}`);
    res.json({ message: `Status updated to ${driverStatus}`, user: updatedUser });
  } catch (error) {
    console.error("Status Update Error:", error);
    res.status(500).json({ error: "Failed to update driver status" });
  }
});

// === 18. THE FCM HANDSHAKE ENDPOINT ===
router.put('/update-fcm-token', async (req, res) => {
  try {
    const { userId, fcmToken } = req.body;
    
    if (!userId || !fcmToken) {
      return res.status(400).json({ error: "Missing ID or Token" });
    }

    await User.findByIdAndUpdate(userId, { fcmToken });
    
    console.log(`🛡️ Handshake Complete: Device registered for User [${userId}]`);
    res.status(200).json({ success: true, message: "Handshake Saved" });
  } catch (err) {
    console.error("Token Save Error:", err);
    res.status(500).json({ error: err.message });
  }
});

// === 19. LIVE MID-SIGNUP CREDENTIAL AVAILABILITY CHECKER (STEP-BY-STEP WIZARD GUARD) ===
router.post('/check-availability', async (req, res) => {
  try {
    const { field, value, phone } = req.body;
    if (!field || !value || !String(value).trim()) {
      return res.json({ available: true });
    }

    const allowedFields = ['email', 'licenseNo', 'plateNo', 'bodyNo'];
    if (!allowedFields.includes(field)) {
      return res.status(400).json({ error: "Invalid validation field." });
    }

    // If a rejected/pending applicant is resubmitting with their own phone, exclude their own draft record
    let excludeId = null;
    if (phone) {
      const existingDraft = await User.findOne({ phone: String(phone).trim() });
      if (existingDraft && (existingDraft.driverStatus === 'Pending' || existingDraft.driverStatus === 'Rejected')) {
        excludeId = existingDraft._id;
      }
    }

    const cleanVal = String(value).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const query = {
      [field]: { $regex: new RegExp(`^${cleanVal}$`, 'i') }
    };
    if (excludeId) {
      query._id = { $ne: excludeId };
    }

    const duplicate = await User.findOne(query).select('role firstName lastName bodyNo');
    if (duplicate) {
      const labels = {
        email: `Email address "${value.trim()}" is already registered to an existing ${duplicate.role} account.`,
        licenseNo: `LTO Driver's License No. "${value.trim().toUpperCase()}" is already registered in the POSO database.`,
        plateNo: `Tricycle Plate / MV File No. "${value.trim().toUpperCase()}" is already registered to another unit.`,
        bodyNo: `Franchise Body No. "${value.trim().toUpperCase()}" is already assigned to another registered driver.`
      };
      return res.status(409).json({ available: false, error: labels[field] });
    }

    return res.json({ available: true });
  } catch (error) {
    console.error("Availability Check Error:", error);
    return res.status(500).json({ error: "Could not verify credential availability." });
  }
});

module.exports = router;