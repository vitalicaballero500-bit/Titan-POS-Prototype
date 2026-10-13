const cloudinary = require('cloudinary').v2;
const { CloudinaryStorage } = require('multer-storage-cloudinary');
const multer = require('multer');

// 1. Tell Cloudinary your secret keys from the .env file
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET
});

// 2. Create the Cloud Storage engine (No more local 'uploads' folder!)
const storage = new CloudinaryStorage({
  cloudinary: cloudinary,
  params: {
    folder: 'tricycheck_drivers', // It will create this folder in your Cloudinary account!
    allowedFormats: ['jpg', 'png', 'jpeg', 'webp', 'pdf'] // THE FIX: PREVENT PDF SERVER CRASH
  }
});

const upload = multer({ storage: storage });

module.exports = { upload, cloudinary };