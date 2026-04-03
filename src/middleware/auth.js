const jwt = require('jsonwebtoken');
const db  = require('../config/db');
const res = require('../utils/response');

/**
 * authenticate
 * Verifies the Bearer JWT and attaches the user object to req.user.
 */
async function authenticate(req, resp, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.unauthorized(resp, 'No token provided. Please log in.');
  }

  const token = authHeader.split(' ')[1];

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    // Fetch fresh user row so we always have latest role / is_active
    const [rows] = await db.execute(
      `SELECT id, name, email, role, is_active FROM users WHERE id = ?`,
      [decoded.id]
    );

    if (!rows.length)         return res.unauthorized(resp, 'User no longer exists.');
    if (!rows[0].is_active)   return res.unauthorized(resp, 'Account is deactivated.');

    req.user = rows[0];
    next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') return res.unauthorized(resp, 'Token expired. Please log in again.');
    return res.unauthorized(resp, 'Invalid token.');
  }
}

/**
 * authorize(...roles)
 * Factory that returns a middleware allowing only the specified roles.
 *
 * Usage:
 *   router.post('/records', authenticate, authorize('admin', 'analyst'), controller)
 */
function authorize(...roles) {
  return (req, resp, next) => {
    if (!req.user) return res.unauthorized(resp);
    if (!roles.includes(req.user.role)) {
      return res.forbidden(resp, `This action requires one of: ${roles.join(', ')}.`);
    }
    next();
  };
}

// Convenience shorthand guards
const adminOnly    = authorize('admin');
const analystPlus  = authorize('admin', 'analyst');  // analyst + admin
const allRoles     = authorize('admin', 'analyst', 'viewer');

module.exports = { authenticate, authorize, adminOnly, analystPlus, allRoles };
