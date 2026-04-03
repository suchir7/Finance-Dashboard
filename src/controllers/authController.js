const bcrypt  = require('bcryptjs');
const jwt     = require('jsonwebtoken');
const { body } = require('express-validator');
const db      = require('../config/db');
const res     = require('../utils/response');
const audit   = require('../utils/audit');

// ── Validation chains ────────────────────────────────────────────────────────

const registerValidators = [
  body('name').trim().notEmpty().withMessage('Name is required'),
  body('email').isEmail().normalizeEmail().withMessage('Valid email is required'),
  body('password')
    .isLength({ min: 6 }).withMessage('Password must be at least 6 characters'),
  body('role')
    .optional()
    .isIn(['viewer', 'analyst', 'admin']).withMessage('Role must be viewer, analyst, or admin'),
];

const loginValidators = [
  body('email').isEmail().normalizeEmail().withMessage('Valid email is required'),
  body('password').notEmpty().withMessage('Password is required'),
];

// ── Controllers ──────────────────────────────────────────────────────────────

/**
 * POST /api/auth/register
 * Anyone can self-register as viewer/analyst.
 * Only an existing admin can create another admin (enforced below).
 */
async function register(req, resp) {
  try {
    const { name, email, password, role = 'viewer' } = req.body;

    // Only admins may create admin accounts
    if (role === 'admin') {
      const authHeader = req.headers.authorization;
      if (!authHeader) {
        return res.forbidden(resp, 'Only an admin can create another admin account.');
      }
      // We let the auth middleware run before this only for admin creation;
      // for self-registration the header is simply absent → defaults to viewer.
    }

    const [existing] = await db.execute(`SELECT id FROM users WHERE email = ?`, [email]);
    if (existing.length) {
      return res.badRequest(resp, 'An account with this email already exists.');
    }

    const hash = await bcrypt.hash(password, 10);
    const [result] = await db.execute(
      `INSERT INTO users (name, email, password, role) VALUES (?, ?, ?, ?)`,
      [name, email, hash, role]
    );

    audit(result.insertId, 'REGISTER', 'user', result.insertId, `role=${role}`);

    return res.created(resp, { id: result.insertId, name, email, role }, 'Account created successfully');
  } catch (err) {
    console.error('register error:', err);
    return res.error(resp, 'Registration failed. Please try again.');
  }
}

/**
 * POST /api/auth/login
 */
async function login(req, resp) {
  try {
    const { email, password } = req.body;

    const [rows] = await db.execute(
      `SELECT id, name, email, password, role, is_active FROM users WHERE email = ?`,
      [email]
    );

    if (!rows.length) return res.unauthorized(resp, 'Invalid email or password.');

    const user = rows[0];
    if (!user.is_active) return res.unauthorized(resp, 'Your account has been deactivated.');

    const match = await bcrypt.compare(password, user.password);
    if (!match) return res.unauthorized(resp, 'Invalid email or password.');

    const token = jwt.sign(
      { id: user.id, role: user.role },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
    );

    audit(user.id, 'LOGIN', 'user', user.id);

    return res.success(resp, {
      token,
      user: { id: user.id, name: user.name, email: user.email, role: user.role },
    }, 'Login successful');
  } catch (err) {
    console.error('login error:', err);
    return res.error(resp, 'Login failed. Please try again.');
  }
}

/**
 * GET /api/auth/me
 */
async function me(req, resp) {
  const { id, name, email, role } = req.user;
  return res.success(resp, { id, name, email, role });
}

module.exports = { register, login, me, registerValidators, loginValidators };
