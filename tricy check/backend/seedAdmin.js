const mongoose = require('mongoose');
const dotenv = require('dotenv');
const User = require('./models/User'); 

dotenv.config();

const seedAdmin = async () => {
  try {
    // 1. Connect to MongoDB
    await mongoose.connect(process.env.MONGO_URI);
    console.log('✅ Connected to Database for Seeding...');

    // === THE FIX: Force MongoDB to update its outdated rules ===
    console.log('🔄 Syncing Database Indexes...');
    await User.syncIndexes(); 

    // 2. Check if the admin already exists
    const adminExists = await User.findOne({ username: 'admin' });
    
    if (adminExists) {
      console.log('⚠️ Super Admin already exists in the database. Aborting.');
      process.exit(); 
    }

    // 3. Create the Super Admin payload
    const superAdmin = new User({
      firstName: 'POSO',
      lastName: 'Director',
      username: 'admin',
      password: 'admin123',
      role: 'superadmin'
    });

    // 4. Save to Database
    await superAdmin.save();
    console.log('🎉 SUCCESS: Super Admin account securely injected into MongoDB!');
    console.log('👉 Username: admin');
    console.log('👉 Password: admin123');

    process.exit();
  } catch (error) {
    console.error('❌ Error Seeding Admin:', error.message);
    process.exit(1);
  }
};

seedAdmin();