const bcrypt   = require('bcryptjs');
const { body } = require('express-validator');
const db       = require('../config/db');
const res      = require('../utils/response');
const audit    = require('../utils/audit');

// ── Validation chains ────────────────────────────────────────────────────────

const updateUserValidators = [
  body('name').optional().trim().notEmpty().withMessage('Name cannot be empty'),
  body('role')
    .optional()
    .isIn(['viewer', 'analyst', 'admin']).withMessage('Role must be viewer, analyst, or admin'),
  body('is_active')
    .optional()
    .isBoolean().withMessage('is_active must be true or false'),
];

// ── Helpers ───────────────────────────────────────────────────────────────────

function safeUser(u) {
  const { password, ...safe } = u;
  return safe;
}

// ── Controllers ──────────────────────────────────────────────────────────────

/**
 * GET /api/users
 * Admin only. Supports ?role=&is_active=&page=&limit=
 */
async function listUsers(req, resp) {
  try {
    const { role, is_active, page = 1, limit = 20 } = req.query;
    const offset = (Math.max(1, parseInt(page)) - 1) * Math.max(1, parseInt(limit));

    let where = [];
    let params = [];

    if (role)       { where.push('role = ?');       params.push(role); }
    if (is_active !== undefined) {
      where.push('is_active = ?');
      params.push(is_active === 'true' || is_active === '1' ? 1 : 0);
    }

    const whereClause = where.length ? `WHERE ${where.join(' AND ')}` : '';

    const safeLimit  = parseInt(limit);
    const safeOffset = offset;

    const [rows]  = await db.execute(
      `SELECT id, name, email, role, is_active, created_at FROM users ${whereClause}
       ORDER BY created_at DESC LIMIT ${safeLimit} OFFSET ${safeOffset}`,
      params
    );
    const [[{ total }]] = await db.execute(
      `SELECT COUNT(*) AS total FROM users ${whereClause}`, params
    );

    return res.success(resp, {
      users: rows,
      pagination: { page: parseInt(page), limit: parseInt(limit), total },
    });
  } catch (err) {
    console.error('listUsers error:', err);
    return res.error(resp);
  }
}

/**
 * GET /api/users/:id
 * Admin only.
 */
async function getUser(req, resp) {
  try {
    const [rows] = await db.execute(
      `SELECT id, name, email, role, is_active, created_at FROM users WHERE id = ?`,
      [req.params.id]
    );
    if (!rows.length) return res.notFound(resp, 'User not found.');
    return res.success(resp, rows[0]);
  } catch (err) {
    console.error('getUser error:', err);
    return res.error(resp);
  }
}

/**
 * PATCH /api/users/:id
 * Admin only. Can update name, role, is_active.
 */
async function updateUser(req, resp) {
  try {
    const { id } = req.params;
    const { name, role, is_active } = req.body;

    const [rows] = await db.execute(`SELECT id FROM users WHERE id = ?`, [id]);
    if (!rows.length) return res.notFound(resp, 'User not found.');

    // Prevent admin from deactivating themselves
    if (parseInt(id) === req.user.id && is_active === false) {
      return res.badRequest(resp, 'You cannot deactivate your own account.');
    }

    const fields = [];
    const params = [];

    if (name      !== undefined) { fields.push('name = ?');      params.push(name); }
    if (role      !== undefined) { fields.push('role = ?');      params.push(role); }
    if (is_active !== undefined) { fields.push('is_active = ?'); params.push(is_active ? 1 : 0); }

    if (!fields.length) return res.badRequest(resp, 'No fields to update.');

    params.push(id);
    await db.execute(`UPDATE users SET ${fields.join(', ')} WHERE id = ?`, params);

    audit(req.user.id, 'UPDATE_USER', 'user', parseInt(id), JSON.stringify({ name, role, is_active }));

    const [updated] = await db.execute(
      `SELECT id, name, email, role, is_active, created_at FROM users WHERE id = ?`, [id]
    );
    return res.success(resp, updated[0], 'User updated successfully');
  } catch (err) {
    console.error('updateUser error:', err);
    return res.error(resp);
  }
}

/**
 * DELETE /api/users/:id  (soft-delete → deactivate)
 * Admin only.
 */
async function deleteUser(req, resp) {
  try {
    const { id } = req.params;
    if (parseInt(id) === req.user.id) {
      return res.badRequest(resp, 'You cannot delete your own account.');
    }

    const [rows] = await db.execute(`SELECT id FROM users WHERE id = ?`, [id]);
    if (!rows.length) return res.notFound(resp, 'User not found.');

    await db.execute(`UPDATE users SET is_active = 0 WHERE id = ?`, [id]);
    audit(req.user.id, 'DEACTIVATE_USER', 'user', parseInt(id));

    return res.success(resp, null, 'User deactivated successfully.');
  } catch (err) {
    console.error('deleteUser error:', err);
    return res.error(resp);
  }
}

module.exports = { listUsers, getUser, updateUser, deleteUser, updateUserValidators };
