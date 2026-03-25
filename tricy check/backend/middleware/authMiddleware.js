const jwt = require('jsonwebtoken');

// TIER 1: The Authenticator
// Verifies the incoming JWT and attaches the decrypted user data to the request.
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
    // Decode the token using your environment secret
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    
    // Attach the user's ID and Role to the request for the next phase
    req.user = decoded;
    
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