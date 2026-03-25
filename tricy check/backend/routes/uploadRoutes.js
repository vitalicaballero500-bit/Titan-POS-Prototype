const express = require('express');
const router = express.Router();
const User = require('../models/User');

// === IMPORT YOUR NEW CLOUD ENGINE ===
const { upload } = require('../config/cloudinary'); 

// The Route to receive the photo from the Frontend
router.post('/profile-pic', upload.single('image'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: "No file uploaded" });
    
    const userId = req.body.userId;
    
    // === THE CLOUD FIX: Cloudinary gives us the live URL directly! ===
    const imageUrl = req.file.path; 

    // Stamp the URL into the User's Database profile
    const updatedUser = await User.findByIdAndUpdate(
      userId,
      { profilePic: imageUrl },
      { new: true }
    ).select('-password');

    res.json({ message: "Profile picture updated successfully!", user: updatedUser, imageUrl });
  } catch (error) {
    console.error("Upload error:", error);
    res.status(500).json({ error: "Failed to upload image" });
  }
});

module.exports = router;