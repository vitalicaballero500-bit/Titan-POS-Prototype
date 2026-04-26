const jwt = require('jsonwebtoken');
// === THE FIX: INJECT DB MODEL FOR LIVE VERIFICATION ===
const User = require('../models/User'); 

// TIER 1: The Authenticator (Zombie JWT Killer)
// Verifies the incoming JWT AND checks the live database for account status.
const verifyToken = async (req, res, next) => {
  let token;

  // Extract the token from the Bearer header
  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
    token = req.headers.authorization.split(' ')[1];
  }

  if (!token) {
    return res.status(401).json({ error: 'Access denied. Security token missing.' });
  }

  try {
    // 1. Decode the token using your environment secret
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    
    // === THE FIX: THE ZOMBIE JWT KILLER ===
    // Cryptography is not enough. We must check the live database.
    const liveUser = await User.findById(decoded.id || decoded._id);
    
    if (!liveUser) {
        return res.status(404).json({ error: 'Account no longer exists in the system.' });
    }

    if (liveUser.status !== 'Active') {
        return res.status(403).json({ error: `SECURITY LOCKDOWN: Your account is currently ${liveUser.status}. System access revoked.` });
    }

    // 2. Attach the user's LIVE ID and LIVE Role to the request
    // This prevents RBAC Bleed if their role was changed while they were logged in.
    req.user = { id: liveUser._id, role: liveUser.role };
    
    next();
  } catch (error) {
    return res.status(403).json({ error: 'Security token is invalid or has expired. Please log in again.' });
  }
};

// TIER 2: The RBAC Gatekeeper
// Dynamically checks if the authenticated user's role matches the required permission level.
const requireRole = (...allowedRoles) => {
  return (req, res, next) => {
    // If the user's role is not in the list of allowed roles, kick them out
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ 
        error: `Action blocked. Requires clearance level: ${allowedRoles.join(', ')}.` 
      });
    }
    next();
  };
};

module.exports = { verifyToken, requireRole };