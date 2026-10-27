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
  ticketId: { type: mongoose.Schema.Types.ObjectId, ref: 'Ticket', default: null },
  targetChannel: { type: String, enum: ['driver', 'passenger', 'system'], default: 'system' },
  createdAt: { type: Date, default: Date.now }
});

const UserSchema = new mongoose.Schema({
  // === 🏛️ THE NEW EXPANDED LGU IDENTITY FIELDS 🏛️ ===
  // === THE FIX: IRONCLAD REGEX VALIDATION MATRIX ===
  firstName: { type: String, required: true, match: [/^[A-Za-z\s\-ñÑ]+$/, 'First name can only contain letters.'] },
  middleName: { type: String, default: "", match: [/^[A-Za-z\s\-ñÑ]*$/, 'Middle name can only contain letters.'] },
  lastName: { type: String, required: true, match: [/^[A-Za-z\s\-ñÑ]+$/, 'Last name can only contain letters.'] },
  suffix: { type: String, default: "" }, 
  gender: { type: String, enum: ['Male', 'Female', 'Other', ''], default: "" },
  birthdate: { type: Date },
  address: { type: String, default: "" },
  emergencyContactName: { type: String, default: "", match: [/^[A-Za-z\s\-ñÑ]*$/, 'Name can only contain letters.'] },
  emergencyContactPhone: { type: String, default: "" },
  
  // === NEW LGU IDENTITY FIELDS ===
  tricycleColor: { type: String, default: "" },
  bloodType: { type: String, enum: ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'Unknown', ''], default: 'Unknown' },

  profilePic: { type: String, default: "" },      
  licensePic: { type: String, default: "" },      
  orPic: { type: String, default: "" },           
  crPic: { type: String, default: "" },           
  orcrPic: { type: String, default: "" },         
  franchisePic: { type: String, default: "" },    
  
  // === THE FIX: IRONCLAD PHONE VALIDATION ===
  phone: { type: String, unique: true, sparse: true, match: [/^09\d{9}$/, 'Phone must be exactly 11 digits starting with 09 (e.g., 09123456789).'] },  
  username: { type: String, unique: true, sparse: true },  
  email: { type: String, unique: true, sparse: true },     
  password: { type: String, required: true },
  
  role: { 
    type: String, 
    enum: ['passenger', 'driver', 'superadmin', 'secretary', 'dispatcher'], 
    default: 'passenger' 
  },

  // === NEW PUSH NOTIFICATION VAULT ===
  fcmToken: { 
    type: String, 
    default: null 
  },

  status: { 
    type: String, 
    enum: ['Active', 'Suspended', 'Banned'], 
    default: 'Active' 
  },

  // === THE FIX: IRONCLAD REGEX FOR STRICT COMPLIANCE (NO COLORUM) ===
  // === THE FIX: REMOVED 'unique: true' TO ALLOW THE SHARED KEY (BOUNDARY) ARCHITECTURE ===
  bodyNo: { type: String, sparse: true, match: [/^[A-Za-z0-9\-\s]{1,10}$/, 'Body Number can contain letters, numbers, and dashes (e.g., ABC-123).'] }, 
  plateNo: { type: String, match: [/^[A-Z0-9\s\-]+$/, 'Plate Number must be uppercase alphanumeric only.'] },
  
  // === THE FIX: EXPANDED DICTIONARY TO ALLOW 'OFFLINE' STATE ===
  // === THE FIX: INJECTED 'Rejected' TO PREVENT ZOMBIE CRASH ===
  driverStatus: { type: String, enum: ['Pending', 'Active', 'Offline', 'Suspended', 'Rejected'], default: 'Pending' },
  
  // === THE FIX: TRIBUNAL SUSPENSION & PROGRESSIVE OFFENSE ENGINE FIELDS ===
  offenseCount: { type: Number, default: 0 },
  offenseTier: { type: String, default: "" },
  suspensionLiftDate: { type: Date, default: null },
  suspensionReason: { type: String, default: "" },
  
  // === THE FIX: PURGED RENTER/TODA FIELDS & ADDED REJECTION REASON ===
  rejectionReason: { type: String, default: "" },     
  
  // === THE FIX: ADDED MISSING LICENSE NUMBER FIELD ===
  licenseNo: { type: String, default: "" },
  licenseExpiry: { type: Date },
  orCrExpiry: { type: Date },
  franchisePermitExpiry: { type: Date },

  // === DOCUMENT RENEWAL VAULT & OFFICER AUDIT TRACKING ===
  renewalStatus: { type: String, enum: ['None', 'Pending', 'Approved', 'Rejected'], default: 'None' },
  renewalRejectionReason: { type: String, default: "" },
  pendingRenewal: {
    licenseNo: { type: String, default: "" },
    licenseExpiry: { type: Date, default: null },
    licensePic: { type: String, default: "" },
    plateNo: { type: String, default: "" },
    orCrExpiry: { type: Date, default: null },
    orPic: { type: String, default: "" },
    crPic: { type: String, default: "" },
    bodyNo: { type: String, default: "" },
    franchisePermitExpiry: { type: Date, default: null },
    franchisePic: { type: String, default: "" },
    submittedAt: { type: Date, default: null }
  },
  lastRenewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  lastRenewedByName: { type: String, default: "" },
  lastRenewedByRole: { type: String, default: "" },
  lastRenewedAt: { type: Date, default: null },
  
  requiresPasswordChange: { type: Boolean, default: false }, 
  // === THE FIX: MAGIC LINK CRYPTO VAULT ===
  resetPasswordToken: { type: String },
  resetPasswordExpires: { type: Date },
  registeredBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, 

  savedPlaces: [SavedPlaceSchema],
  notifications: [NotificationSchema],
  createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('User', UserSchema);