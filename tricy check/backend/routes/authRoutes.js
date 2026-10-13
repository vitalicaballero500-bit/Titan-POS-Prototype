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

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    const user = new User({ firstName, lastName, email, phone, password: hashedPassword, role });
    await user.save();
    res.status(201).json({ message: "User created successfully" });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 2. LOGIN (The Bouncer)
router.post('/login', async (req, res) => {
  const { phone, password } = req.body;
  try {
    const user = await User.findOne({ phone });
    if (!user) return res.status(400).json({ error: "User not found" });

    if (user.status === 'Banned') {
        return res.status(403).json({ error: "Account Banned: Access restricted by POSO Admin." });
    }
    if (user.status === 'Suspended') {
        return res.status(403).json({ error: "Account Suspended: Contact POSO for investigation." });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) return res.status(400).json({ error: "Invalid password" });
    
    const token = jwt.sign({ id: user._id, role: user.role }, JWT_SECRET, { expiresIn: '1h' });

    res.json({ 
      token, 
      user: { 
        id: user._id, 
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        phone: user.phone,
        role: user.role,
        savedPlaces: user.savedPlaces || [],
        bodyNo: user.bodyNo || '',
        plateNo: user.plateNo || '',
        driverStatus: user.driverStatus || 'Pending',
        homeToda: user.homeToda || 'Unassigned',
        profilePic: user.profilePic || '',
        licenseExpiry: user.licenseExpiry,
        orCrExpiry: user.orCrExpiry,
        franchisePermitExpiry: user.franchisePermitExpiry,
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

// 8. VERIFY MULTI-FACE STREET-HAIL DRIVER
router.get('/verify-driver', async (req, res) => {
  const { query } = req.query;
  try {
    if (!query) return res.status(400).json({ error: "Please enter a Body Number or Plate Number." });
    
    const drivers = await User.find({
      role: 'driver',
      $or: [ { bodyNo: query }, { plateNo: { $regex: new RegExp(`^${query}$`, 'i') } } ]
    });

    if (!drivers || drivers.length === 0) {
        return res.status(404).json({ error: "This tricycle is NOT registered in the POSO database." });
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

    res.json({
      id: user._id, firstName: user.firstName, lastName: user.lastName, email: user.email, phone: user.phone,
      role: user.role, savedPlaces: user.savedPlaces || [], bodyNo: user.bodyNo || '', plateNo: user.plateNo || '',
      driverStatus: user.driverStatus || 'Pending', homeToda: user.homeToda || 'Unassigned', profilePic: user.profilePic || '',
      licenseExpiry: user.licenseExpiry, orCrExpiry: user.orCrExpiry, franchisePermitExpiry: user.franchisePermitExpiry,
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
        // THE FIX: "Sneaky Re-Registration" Identity Conflict Patch
        if (existingUser.role === 'driver' && existingUser.driverStatus === 'Pending') {
            return res.status(409).json({ error: "Identity Conflict ⚠️: This mobile number is legally bound to a pending POSO Driver application. Please use a different number to register as a passenger, or wait for POSO clearance." });
        }
        return res.status(400).json({ error: "Phone number already registered. Please go back and Login." });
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
    
    // === THE FIX: THE REINSTALL TRAP (OTP-ONLY VAULT ACCESS) ===
    // Look up if this phone number belongs to a pending or rejected driver
    const existingDriver = await User.findOne({ phone: referenceId || req.body.phone, role: 'driver' });
    
    if (existingDriver && (existingDriver.driverStatus === 'Pending' || existingDriver.driverStatus === 'Rejected')) {
        console.log(`🔒 REINSTALL TRAP ENGAGED: Routing ${existingDriver.phone} back to Vault/Wizard.`);
        
        // Generate a fresh JWT so the mobile app can access the read-only vault or fetch rejection reason
        const token = jwt.sign({ id: existingDriver._id, role: existingDriver.role }, JWT_SECRET, { expiresIn: '24h' });
        
        return res.json({ 
            message: "Identity Verified.",
            action: 'RESTORE_VAULT',
            token,
            user: {
                id: existingDriver._id,
                firstName: existingDriver.firstName,
                lastName: existingDriver.lastName,
                phone: existingDriver.phone,
                role: existingDriver.role,
                driverStatus: existingDriver.driverStatus,
                rejectionReason: existingDriver.rejectionReason,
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

// === 12.5 THE GCASH-STYLE DRIVER ONBOARDING WIZARD ===
const driverUploads = upload.fields([
    { name: 'profilePic', maxCount: 1 }, { name: 'licensePic', maxCount: 1 },
    { name: 'orcrPic', maxCount: 1 }, { name: 'franchisePic', maxCount: 1 }
]);

router.post('/driver-onboard', driverUploads, async (req, res) => {
  try {
    const { 
      firstName, lastName, phone, bodyNo, plateNo, 
      licenseExpiry, orCrExpiry, franchisePermitExpiry,
      email, address, emergencyContactName, emergencyContactPhone, tricycleColor, bloodType
    } = req.body;

    // 1. Strict Phone Identity Validation
    const existingUser = await User.findOne({ phone });
    if (existingUser) {
        // If they were rejected previously, we will UPDATE their existing record instead of crashing
        if (existingUser.driverStatus !== 'Rejected' && existingUser.driverStatus !== 'Pending') {
            return res.status(409).json({ error: "This mobile number is already registered to an active account." });
        }
    }

    // 2. Format Email
    const finalEmail = (email && email.trim() !== "") ? email.trim() : undefined;
    if (finalEmail) {
       const existingEmail = await User.findOne({ email: finalEmail, _id: { $ne: existingUser?._id } });
       if (existingEmail) return res.status(400).json({ error: "This email is already registered to another user." });
    }

    // 3. Extract Cloudinary URLs
    let profilePic = '', licensePic = '', orcrPic = '', franchisePic = '';
    if (req.files) {
      if (req.files['profilePic']) profilePic = req.files['profilePic'][0].path;
      if (req.files['licensePic']) licensePic = req.files['licensePic'][0].path;
      if (req.files['orcrPic']) orcrPic = req.files['orcrPic'][0].path;
      if (req.files['franchisePic']) franchisePic = req.files['franchisePic'][0].path;
    }

    // 4. Create Impossible Placeholder Password (Since POSO hasn't approved them yet)
    const crypto = require('crypto');
    const impossiblePassword = await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 10);

    // 5. Update if Rejected, otherwise Create New
    if (existingUser && existingUser.driverStatus === 'Rejected') {
        existingUser.firstName = firstName;
        existingUser.lastName = lastName;
        existingUser.email = finalEmail;
        existingUser.bodyNo = bodyNo;
        existingUser.plateNo = plateNo;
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
        if (orcrPic) existingUser.orcrPic = orcrPic;
        if (franchisePic) existingUser.franchisePic = franchisePic;

        await existingUser.save();
        
        const token = jwt.sign({ id: existingUser._id, role: 'driver' }, JWT_SECRET, { expiresIn: '24h' });
        return res.status(200).json({ message: "Application resubmitted to POSO.", token, user: existingUser });
    } else {
        const newDriver = new User({
          role: 'driver',
          firstName, lastName, phone, username: phone, email: finalEmail, password: impossiblePassword,
          bodyNo, plateNo, driverStatus: 'Pending', status: 'Active',
          licenseExpiry, orCrExpiry, franchisePermitExpiry,
          address, emergencyContactName, emergencyContactPhone, tricycleColor, bloodType,
          profilePic, licensePic, orcrPic, franchisePic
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

// === 15. THE GLOBAL OFFLINE VAULT ===
router.get('/global-offline-vault', async (req, res) => {
  try {
    const activeDrivers = await User.find({ role: 'driver', status: 'Active' })
      .select('firstName lastName bodyNo plateNo driverStatus profilePic homeToda');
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

// === 17. THE IGNITION SWITCH ===
router.put('/status', async (req, res) => {
  try {
    const { driverId, driverStatus } = req.body;
    if (!driverId || !driverStatus) return res.status(400).json({ error: "Missing required fields" });

    if (driverStatus === 'Active') {
        const currentDriver = await User.findById(driverId);
        if (!currentDriver) return res.status(404).json({ error: "Driver not found" });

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

module.exports = router;