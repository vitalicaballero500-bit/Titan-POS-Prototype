const jwt = require('jsonwebtoken');
const User = require('../models/User');

const JWT_SECRET = process.env.JWT_SECRET || "super_secret_key_123";

// TIER 1: The Authenticator (Zombie JWT Killer)
const verifyToken = async (req, res, next) => {
  let token;

  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
    token = req.headers.authorization.split(' ')[1];
  }

  if (!token || token === 'null' || token === 'undefined') {
    return res.status(401).json({ error: 'Access denied. Security token missing.' });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    const liveUser = await User.findById(decoded.id || decoded._id).select('-password');
    
    if (!liveUser) {
      return res.status(404).json({ error: 'Account no longer exists in the system.' });
    }

    // Strictly block any non-Active Admin or Passenger; allow drivers to read inbox unless Banned on admin routes
    if (liveUser.role !== 'driver' && liveUser.status !== 'Active') {
      return res.status(403).json({ error: `SECURITY LOCKDOWN: Your account is currently ${liveUser.status}. System access revoked.` });
    }

    req.user = { id: liveUser._id, role: liveUser.role, status: liveUser.status };
    next();
  } catch (error) {
    return res.status(401).json({ error: 'Security token is invalid or has expired. Please log in again.' });
  }
};

// TIER 2: The RBAC Gatekeeper
const requireRole = (...allowedRoles) => {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ 
        error: `Action blocked. Requires clearance level: ${allowedRoles.join(', ')}.` 
      });
    }
    next();
  };
};

module.exports = { verifyToken, requireRole };