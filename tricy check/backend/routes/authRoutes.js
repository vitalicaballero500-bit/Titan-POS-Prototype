const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const Settings = require('../models/Settings'); // === THE FIX: INJECTED SETTINGS MODEL ===

const axios = require('axios'); // <-- INJECTED HTTP CLIENT FOR BYPASS

// === THE NEW GATEKEEPER: RESEND HTTP API BYPASS ===
const transporter = {
    sendMail: async (mailOptions) => {
        const resendApiKey = process.env.RESEND_API_KEY;
        if (!resendApiKey) throw new Error("Missing RESEND_API_KEY in environment variables.");

        try {
            const response = await axios.post('https://api.resend.com/emails', {
                // THE FIX: Officially using your verified Hostinger domain!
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

// === THE MOCK-SMS VAULT (In-Memory for Pilot Test) ===
// Stores OTPs temporarily. Key = phone number, Value = { otp, expiresAt }
const otpVault = new Map();

// 1. REGISTER
router.post('/register', async (req, res) => {
  const { firstName, lastName, email, phone, password, role } = req.body;
  try {
    const existingUser = await User.findOne({ phone });
    if (existingUser) return res.status(400).json({ error: "Phone number already exists" });

    // Generate a secure hash before saving to the database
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
        
        // 🛡️ THE MISSING LINK: Tell the frontend if they need to change their password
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
    // === THE FIX: SPECIFIC USERNAME ERROR ===
    if (!user) return res.status(400).json({ error: "Invalid Admin ID: This username does not exist." });

    // === 🚨 THE NEW GATEKEEPER CHECK ===
    if (user.status === 'Suspended') {
        return res.status(403).json({ error: "Access Denied: Your staff account has been suspended by POSO." });
    }
    // ====================================

    const isMatch = await bcrypt.compare(password, user.password);
    // === THE FIX: SPECIFIC PASSWORD ERROR ===
    if (!isMatch) return res.status(400).json({ error: "Incorrect Password. Please try again." });

    if (!['superadmin', 'secretary', 'dispatcher'].includes(user.role)) {
        return res.status(403).json({ error: "Access Denied. Official POSO Staff Only." });
    }

    const token = jwt.sign({ id: user._id, role: user.role }, process.env.JWT_SECRET || "super_secret_key_123", { expiresIn: '12h' });

    // === THE FIX: Transmit the security flag to React ===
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

// === THE FIX: 8. VERIFY MULTI-FACE STREET-HAIL DRIVER ===
router.get('/verify-driver', async (req, res) => {
  const { query } = req.query;
  try {
    if (!query) return res.status(400).json({ error: "Please enter a Body Number or Plate Number." });
    
    // 1. Use .find() instead of .findOne() to pull ALL drivers sharing this metal
    const drivers = await User.find({
      role: 'driver',
      $or: [ { bodyNo: query }, { plateNo: { $regex: new RegExp(`^${query}$`, 'i') } } ]
    });

    if (!drivers || drivers.length === 0) {
        return res.status(404).json({ error: "This tricycle is NOT registered in the POSO database." });
    }

    // 2. Map the array into safe Public Profiles for the passenger app
    const publicProfiles = drivers.map(driver => ({
      _id: driver._id, // Critical for the frontend cache engine you just built
      firstName: driver.firstName,
      lastNameInitial: driver.lastName.charAt(0), 
      lastName: driver.lastName,
      bodyNo: driver.bodyNo,
      plateNo: driver.plateNo,
      status: driver.driverStatus, // Will show 'Active', 'Offline', or 'Suspended' per driver
      profilePic: driver.profilePic || '',
      homeToda: driver.homeToda || 'Unassigned'
    }));

    // 3. Return an array of drivers instead of a single object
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
      
      // 🛡️ THE MISSING LINK: Tell the frontend if they need to change their password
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

// === 11. THE MOCK SMS ENGINE: REQUEST OTP ===
router.post('/request-otp', async (req, res) => {
  const { phone } = req.body;
  if (!phone) return res.status(400).json({ error: "Phone number is required" });

  try {
    const existingUser = await User.findOne({ phone });
    if (existingUser) {
      return res.status(400).json({ error: "Phone number already registered. Please go back and Login." });
    }

    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    otpVault.set(phone, { otp, expiresAt: Date.now() + 5 * 60 * 1000 });

    console.log(`\n📱 --- MOCK SMS GATEWAY ---`);
    console.log(`To: ${phone}`);
    console.log(`Message: Your TricyCheck OTP is ${otp}. Do not share this with anyone.`);
    console.log(`---------------------------\n`);

    res.json({ message: "OTP sent successfully", mockOtp: otp });
  } catch (error) {
    console.error("❌ OTP Generation Error:", error);
    res.status(500).json({ error: "Failed to generate OTP" });
  }
});

// === 12. THE MOCK SMS ENGINE: VERIFY OTP ===
router.post('/verify-otp', async (req, res) => {
  const { phone, otp } = req.body;
  if (!phone || !otp) return res.status(400).json({ error: "Phone and OTP are required" });

  const storedData = otpVault.get(phone);

  if (!storedData) {
    return res.status(400).json({ error: "No OTP requested for this number, or it expired." });
  }

  if (Date.now() > storedData.expiresAt) {
    otpVault.delete(phone); 
    return res.status(400).json({ error: "OTP has expired. Please request a new one." });
  }

  if (storedData.otp !== otp) {
    return res.status(400).json({ error: "Invalid OTP code." });
  }

  otpVault.delete(phone);
  res.json({ message: "Phone number verified successfully!" });
});
// === THE FIX: 13. OMNI-CHANNEL FORGOT PASSWORD OTP ===
router.post('/forgot-password/request-otp', async (req, res) => {
  const { phone, method } = req.body; // method is 'sms' or 'email'
  if (!phone) return res.status(400).json({ error: "Phone number is required" });

  try {
    const existingUser = await User.findOne({ phone });
    if (!existingUser) return res.status(404).json({ error: "No account found with this phone number." });

    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    otpVault.set(phone, { otp, expiresAt: Date.now() + 5 * 60 * 1000 });

    // === ROUTE 1: ENTERPRISE CLOUD MAILER ===
    if (method === 'email') {
        if (!existingUser.email) return res.status(400).json({ error: "No email address linked to this account for recovery." });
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

    // === THE FIX: ROUTE 2 - MOCK SMS GATEWAY (The Black Hole is patched!) ===
    else if (method === 'sms') {
        console.log(`\n📱 --- MOCK SMS GATEWAY ---`);
        console.log(`To: ${phone}`);
        console.log(`Message: Your TricyCheck Password Reset OTP is ${otp}. Do not share this with anyone.`);
        console.log(`---------------------------\n`);
        
        // Return the mock OTP to the frontend so it can display the simulated SMS alert
        return res.json({ 
            message: "Secure OTP dispatched via SMS.", 
            mockOtp: otp 
        });
    }

  } catch (error) {
    console.error("❌ OTP Generation Error:", error);
    res.status(500).json({ error: "Failed to generate OTP. Check connection." });
  }
});

// === 14. MOCK SMS: RESET PASSWORD WITH OTP ===
router.post('/forgot-password/reset', async (req, res) => {
  const { phone, otp, newPassword } = req.body;
  if (!phone || !otp || !newPassword) return res.status(400).json({ error: "Missing required fields." });

  const storedData = otpVault.get(phone);
  if (!storedData) return res.status(400).json({ error: "No OTP requested, or it expired." });
  
  if (Date.now() > storedData.expiresAt) {
    otpVault.delete(phone); 
    return res.status(400).json({ error: "OTP has expired. Please request a new one." });
  }
  if (storedData.otp !== otp) return res.status(400).json({ error: "Invalid OTP code." });

  try {
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(newPassword, salt);
    
    // Update the password and clear the mandatory change flag if they had one
    await User.findOneAndUpdate({ phone }, { password: hashedPassword, requiresPasswordChange: false });
    otpVault.delete(phone);
    
    res.json({ message: "Password reset successfully!" });
  } catch (error) {
    console.error("❌ Reset Error:", error);
    res.status(500).json({ error: "Failed to reset password." });
  }
});
// === 15. THE GLOBAL OFFLINE VAULT (GHOST SYNC) ===
router.get('/global-offline-vault', async (req, res) => {
  try {
    // === THE FIX: Fetch ALL legally compliant POSO drivers, even if they are asleep (Offline) ===
    const activeDrivers = await User.find({ role: 'driver', status: 'Active' })
      .select('firstName lastName bodyNo plateNo driverStatus profilePic homeToda');
    res.json(activeDrivers);
  } catch (error) {
    res.status(500).json({ error: "Failed to fetch global vault." });
  }
});

// === THE FIX: 16. PUBLIC FARE MATRIX FOR PASSENGER APP ===
router.get('/fare-matrix', async (req, res) => {
  try {
    let settings = await Settings.findOne();
    if (!settings) settings = { baseFare: 12, perKmRate: 1 }; // Fail-safe default
    res.json({ baseFare: settings.baseFare, perKmRate: settings.perKmRate });
  } catch (error) {
    res.status(500).json({ error: "Failed to fetch public fare matrix." });
  }
});

// === THE FIX: 17. THE IGNITION SWITCH (RADAR SYNC API WITH BOUNCER) ===
router.put('/status', async (req, res) => {
  try {
    const { driverId, driverStatus } = req.body;
    if (!driverId || !driverStatus) return res.status(400).json({ error: "Missing required fields" });

    // === THE BOUNCER CHECK: Prevent Double Ignition on Shared Metal ===
    if (driverStatus === 'Active') {
        // First, fetch the current driver to identify their Body Number
        const currentDriver = await User.findById(driverId);
        if (!currentDriver) return res.status(404).json({ error: "Driver not found" });

        // === THE FIX: Ignore drivers who do not have a physical tricycle assigned yet ===
        if (currentDriver.bodyNo && currentDriver.bodyNo.trim() !== "") {
            // Check if ANY OTHER driver with this exact Body Number is already Active
            const activePartner = await User.findOne({
                _id: { $ne: driverId }, // Exclude the current driver making the request
                bodyNo: currentDriver.bodyNo,
                driverStatus: 'Active'
            });

            if (activePartner) {
                // 409 Conflict: Deny the ignition and send a clear, human-readable error
                console.warn(`🛑 BOUNCER DENIED IGNITION: Driver ${currentDriver.firstName} attempted to hijack Body #${currentDriver.bodyNo} from ${activePartner.firstName}.`);
                return res.status(409).json({ 
                    error: `ACCESS DENIED: Body No. ${currentDriver.bodyNo} is currently online with ${activePartner.firstName}. They must go offline before you can start your shift.` 
                });
            }
        }
    }

    // If the Bouncer passes (or if they are going 'Offline'), execute the status update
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
module.exports = router;