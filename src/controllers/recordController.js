const { body } = require('express-validator');
const db    = require('../config/db');
const res   = require('../utils/response');
const audit = require('../utils/audit');

// ── Validation chains ────────────────────────────────────────────────────────

const recordValidators = [
  body('amount')
    .isFloat({ gt: 0 }).withMessage('Amount must be a positive number'),
  body('type')
    .isIn(['income', 'expense']).withMessage('Type must be income or expense'),
  body('category')
    .trim().notEmpty().withMessage('Category is required'),
  body('record_date')
    .isISO8601().toDate().withMessage('record_date must be a valid date (YYYY-MM-DD)'),
  body('notes')
    .optional().trim(),
];

const updateRecordValidators = [
  body('amount').optional().isFloat({ gt: 0 }).withMessage('Amount must be a positive number'),
  body('type').optional().isIn(['income', 'expense']).withMessage('Type must be income or expense'),
  body('category').optional().trim().notEmpty().withMessage('Category cannot be empty'),
  body('record_date').optional().isISO8601().toDate().withMessage('record_date must be a valid date'),
  body('notes').optional().trim(),
];

// ── Controllers ──────────────────────────────────────────────────────────────

/**
 * GET /api/records
 * All authenticated users. Supports filtering & pagination.
 */
async function listRecords(req, resp) {
  try {
    const {
      type, category, start_date, end_date,
      page = 1, limit = 20, sort = 'record_date', order = 'DESC',
    } = req.query;

    const ALLOWED_SORT  = ['record_date', 'amount', 'category', 'type', 'created_at'];
    const ALLOWED_ORDER = ['ASC', 'DESC'];

    const safeSort  = ALLOWED_SORT.includes(sort)          ? sort          : 'record_date';
    const safeOrder = ALLOWED_ORDER.includes(order.toUpperCase()) ? order.toUpperCase() : 'DESC';

    const offset = (Math.max(1, parseInt(page)) - 1) * Math.max(1, parseInt(limit));

    let where  = ['r.is_deleted = 0'];
    let params = [];

    if (type)       { where.push('r.type = ?');        params.push(type); }
    if (category)   { where.push('r.category LIKE ?'); params.push(`%${category}%`); }
    if (start_date) { where.push('r.record_date >= ?'); params.push(start_date); }
    if (end_date)   { where.push('r.record_date <= ?'); params.push(end_date); }

    const whereClause = `WHERE ${where.join(' AND ')}`;

    const safeLimit  = parseInt(limit);
    const safeOffset = offset;

    const [rows] = await db.execute(
      `SELECT r.id, r.amount, r.type, r.category, r.record_date, r.notes,
              r.created_at, u.name AS created_by
       FROM financial_records r
       JOIN users u ON r.user_id = u.id
       ${whereClause}
       ORDER BY r.${safeSort} ${safeOrder}
       LIMIT ${safeLimit} OFFSET ${safeOffset}`,
      params
    );

    const [[{ total }]] = await db.execute(
      `SELECT COUNT(*) AS total FROM financial_records r ${whereClause}`, params
    );

    return res.success(resp, {
      records: rows,
      pagination: { page: parseInt(page), limit: parseInt(limit), total },
    });
  } catch (err) {
    console.error('listRecords error:', err);
    return res.error(resp);
  }
}

/**
 * GET /api/records/:id
 */
async function getRecord(req, resp) {
  try {
    const [rows] = await db.execute(
      `SELECT r.*, u.name AS created_by
       FROM financial_records r
       JOIN users u ON r.user_id = u.id
       WHERE r.id = ? AND r.is_deleted = 0`,
      [req.params.id]
    );
    if (!rows.length) return res.notFound(resp, 'Record not found.');
    return res.success(resp, rows[0]);
  } catch (err) {
    console.error('getRecord error:', err);
    return res.error(resp);
  }
}

/**
 * POST /api/records
 * Admin + Analyst only.
 */
async function createRecord(req, resp) {
  try {
    const { amount, type, category, record_date, notes = null } = req.body;

    const [result] = await db.execute(
      `INSERT INTO financial_records (user_id, amount, type, category, record_date, notes)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [req.user.id, amount, type, category, record_date, notes]
    );

    audit(req.user.id, 'CREATE', 'financial_record', result.insertId,
      `type=${type}, amount=${amount}, category=${category}`);

    const [created] = await db.execute(
      `SELECT * FROM financial_records WHERE id = ?`, [result.insertId]
    );

    return res.created(resp, created[0], 'Financial record created successfully');
  } catch (err) {
    console.error('createRecord error:', err);
    return res.error(resp);
  }
}

/**
 * PATCH /api/records/:id
 * Admin + Analyst only. Partial update.
 */
async function updateRecord(req, resp) {
  try {
    const { id } = req.params;

    const [rows] = await db.execute(
      `SELECT id FROM financial_records WHERE id = ? AND is_deleted = 0`, [id]
    );
    if (!rows.length) return res.notFound(resp, 'Record not found.');

    const { amount, type, category, record_date, notes } = req.body;

    const fields = [];
    const params = [];

    if (amount      !== undefined) { fields.push('amount = ?');      params.push(amount); }
    if (type        !== undefined) { fields.push('type = ?');        params.push(type); }
    if (category    !== undefined) { fields.push('category = ?');    params.push(category); }
    if (record_date !== undefined) { fields.push('record_date = ?'); params.push(record_date); }
    if (notes       !== undefined) { fields.push('notes = ?');       params.push(notes); }

    if (!fields.length) return res.badRequest(resp, 'No fields to update.');

    params.push(id);
    await db.execute(`UPDATE financial_records SET ${fields.join(', ')} WHERE id = ?`, params);

    audit(req.user.id, 'UPDATE', 'financial_record', parseInt(id), JSON.stringify(req.body));

    const [updated] = await db.execute(`SELECT * FROM financial_records WHERE id = ?`, [id]);
    return res.success(resp, updated[0], 'Record updated successfully');
  } catch (err) {
    console.error('updateRecord error:', err);
    return res.error(resp);
  }
}

/**
 * DELETE /api/records/:id
 * Admin only. Soft delete.
 */
async function deleteRecord(req, resp) {
  try {
    const { id } = req.params;

    const [rows] = await db.execute(
      `SELECT id FROM financial_records WHERE id = ? AND is_deleted = 0`, [id]
    );
    if (!rows.length) return res.notFound(resp, 'Record not found.');

    await db.execute(`UPDATE financial_records SET is_deleted = 1 WHERE id = ?`, [id]);
    audit(req.user.id, 'DELETE', 'financial_record', parseInt(id));

    return res.success(resp, null, 'Record deleted successfully.');
  } catch (err) {
    console.error('deleteRecord error:', err);
    return res.error(resp);
  }
}

module.exports = {
  listRecords, getRecord, createRecord, updateRecord, deleteRecord,
  recordValidators, updateRecordValidators,
};
