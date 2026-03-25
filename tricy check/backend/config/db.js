const mongoose = require('mongoose');

const connectDB = async () => {
  try {
    // Attempt to connect to MongoDB using the hidden URI
    const conn = await mongoose.connect(process.env.MONGO_URI);
    
    console.log(`\n======================================`);
    console.log(`✅ MongoDB Connected: ${conn.connection.host}`);
    console.log(`======================================\n`);
  } catch (error) {
    console.error(`❌ Error connecting to MongoDB: ${error.message}`);
    process.exit(1); // Stop the server if the database fails
  }
};

module.exports = connectDB;