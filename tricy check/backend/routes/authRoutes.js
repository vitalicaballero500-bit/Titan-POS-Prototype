const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');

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
    if (!user) return res.status(400).json({ error: "Invalid Admin ID" });

    // === 🚨 THE NEW GATEKEEPER CHECK ===
    if (user.status === 'Suspended') {
        return res.status(403).json({ error: "Access Denied: Your staff account has been suspended by POSO." });
    }
    // ====================================

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) return res.status(400).json({ error: "Invalid credentials" });

    if (!['superadmin', 'secretary', 'dispatcher'].includes(user.role)) {
        return res.status(403).json({ error: "Access Denied. Official POSO Staff Only." });
    }

    const token = jwt.sign({ id: user._id, role: user.role }, process.env.JWT_SECRET || "super_secret_key_123", { expiresIn: '12h' });

    res.json({ 
      token, 
      user: { id: user._id, username: user.username, role: user.role, firstName: user.firstName, lastName: user.lastName } 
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

// 8. VERIFY STREET-HAIL DRIVER
router.get('/verify-driver', async (req, res) => {
  const { query } = req.query;
  try {
    if (!query) return res.status(400).json({ error: "Please enter a Body Number or Plate Number." });
    const driver = await User.findOne({
      role: 'driver',
      $or: [ { bodyNo: query }, { plateNo: { $regex: new RegExp(`^${query}$`, 'i') } } ]
    });

    if (!driver) return res.status(404).json({ error: "This tricycle is NOT registered in the POSO database." });
    if (driver.driverStatus === 'Suspended') return res.status(403).json({ error: "This driver is currently SUSPENDED by POSO." });

    const publicProfile = {
      firstName: driver.firstName,
      lastNameInitial: driver.lastName.charAt(0), 
      bodyNo: driver.bodyNo,
      plateNo: driver.plateNo,
      status: driver.driverStatus,
      profilePic: driver.profilePic || '',
      homeToda: driver.homeToda || 'Unassigned'
    };
    res.json({ driver: publicProfile });
  } catch (error) {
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
// === 13. MOCK SMS: FORGOT PASSWORD OTP REQUEST ===
router.post('/forgot-password/request-otp', async (req, res) => {
  const { phone } = req.body;
  if (!phone) return res.status(400).json({ error: "Phone number is required" });

  try {
    const existingUser = await User.findOne({ phone });
    if (!existingUser) return res.status(404).json({ error: "No account found with this phone number." });

    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    otpVault.set(phone, { otp, expiresAt: Date.now() + 5 * 60 * 1000 });

    console.log(`\n📱 --- MOCK SMS GATEWAY (PASSWORD RESET) ---`);
    console.log(`To: ${phone}`);
    console.log(`Message: Your TricyCheck Password Reset OTP is ${otp}. Do not share this.`);
    console.log(`---------------------------\n`);

    res.json({ message: "OTP sent successfully", mockOtp: otp });
  } catch (error) {
    console.error("❌ OTP Generation Error:", error);
    res.status(500).json({ error: "Failed to generate OTP" });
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
    // Only fetch active drivers and ONLY the fields necessary for safety verification (Lightweight)
    const activeDrivers = await User.find({ role: 'driver', driverStatus: 'Active' })
      .select('firstName lastName bodyNo plateNo driverStatus profilePic homeToda');
    res.json(activeDrivers);
  } catch (error) {
    res.status(500).json({ error: "Failed to fetch global vault." });
  }
});
module.exports = router;