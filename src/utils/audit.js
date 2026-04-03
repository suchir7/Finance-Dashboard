const db = require('../config/db');

/**
 * Writes an entry to the audit_log table.
 * Non-blocking — errors are swallowed so they never affect the main response.
 *
 * @param {number} userId   - Who performed the action
 * @param {string} action   - e.g. 'CREATE', 'UPDATE', 'DELETE', 'LOGIN'
 * @param {string} entity   - e.g. 'financial_record', 'user'
 * @param {number|null} entityId
 * @param {string|null} detail - any extra context
 */
async function audit(userId, action, entity, entityId = null, detail = null) {
  try {
    await db.execute(
      `INSERT INTO audit_log (user_id, action, entity, entity_id, detail) VALUES (?, ?, ?, ?, ?)`,
      [userId, action, entity, entityId, detail]
    );
  } catch (_) {
    // Silently ignore — audit failures must never break business logic
  }
}

module.exports = audit;
