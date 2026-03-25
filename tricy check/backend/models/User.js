const mongoose = require('mongoose');

const SavedPlaceSchema = new mongoose.Schema({
  type: { type: String, required: true }, 
  name: { type: String, required: true }, 
  lat: { type: Number },
  lng: { type: Number }
});

const NotificationSchema = new mongoose.Schema({
  title: { type: String, required: true },
  message: { type: String, required: true },
  type: { type: String, default: 'info' }, 
  isRead: { type: Boolean, default: false },
  createdAt: { type: Date, default: Date.now }
});

const UserSchema = new mongoose.Schema({
  // === 🏛️ THE NEW EXPANDED LGU IDENTITY FIELDS 🏛️ ===
  firstName: { type: String, required: true },
  middleName: { type: String, default: "" },
  lastName: { type: String, required: true },
  suffix: { type: String, default: "" }, 
  gender: { type: String, enum: ['Male', 'Female', 'Other', ''], default: "" },
  birthdate: { type: Date },
  address: { type: String, default: "" },
  emergencyContactName: { type: String, default: "" },
  emergencyContactPhone: { type: String, default: "" },
  
  profilePic: { type: String, default: "" },      
  licensePic: { type: String, default: "" },      
  orcrPic: { type: String, default: "" },         
  franchisePic: { type: String, default: "" },    
  
  phone: { type: String, unique: true, sparse: true },     
  username: { type: String, unique: true, sparse: true },  
  email: { type: String, unique: true, sparse: true },     
  password: { type: String, required: true },
  
  role: { 
    type: String, 
    enum: ['passenger', 'driver', 'superadmin', 'secretary', 'dispatcher'], 
    default: 'passenger' 
  },

  status: { 
    type: String, 
    enum: ['Active', 'Suspended', 'Banned'], 
    default: 'Active' 
  },

  bodyNo: { type: String, unique: true, sparse: true }, 
  plateNo: { type: String }, 
  driverStatus: { type: String, enum: ['Pending', 'Active', 'Suspended'], default: 'Pending' },
  
  homeToda: { type: String, default: 'Unassigned' }, 
  currentTerminal: { type: String, default: null }, 
  queueJoinedAt: { type: Date, default: null },     
  
  licenseExpiry: { type: Date },
  orCrExpiry: { type: Date },
  franchisePermitExpiry: { type: Date },
  
  requiresPasswordChange: { type: Boolean, default: false }, 
  registeredBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, 

  savedPlaces: [SavedPlaceSchema],
  notifications: [NotificationSchema],
  createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('User', UserSchema);