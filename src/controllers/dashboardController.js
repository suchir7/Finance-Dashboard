const db  = require('../config/db');
const res = require('../utils/response');

/**
 * GET /api/dashboard/summary
 * Returns: total_income, total_expenses, net_balance, record_count
 * Optional query: ?start_date=&end_date=
 */
async function summary(req, resp) {
  try {
    const { start_date, end_date } = req.query;

    let where  = ['is_deleted = 0'];
    let params = [];
    if (start_date) { where.push('record_date >= ?'); params.push(start_date); }
    if (end_date)   { where.push('record_date <= ?'); params.push(end_date); }

    const whereClause = `WHERE ${where.join(' AND ')}`;

    const [[row]] = await db.execute(
      `SELECT
         COALESCE(SUM(CASE WHEN type = 'income'  THEN amount ELSE 0 END), 0) AS total_income,
         COALESCE(SUM(CASE WHEN type = 'expense' THEN amount ELSE 0 END), 0) AS total_expenses,
         COUNT(*) AS record_count
       FROM financial_records ${whereClause}`,
      params
    );

    return res.success(resp, {
      total_income:   parseFloat(row.total_income),
      total_expenses: parseFloat(row.total_expenses),
      net_balance:    parseFloat(row.total_income) - parseFloat(row.total_expenses),
      record_count:   row.record_count,
    });
  } catch (err) {
    console.error('summary error:', err);
    return res.error(resp);
  }
}

/**
 * GET /api/dashboard/category-breakdown
 * Returns total income and expense per category.
 */
async function categoryBreakdown(req, resp) {
  try {
    const { start_date, end_date } = req.query;

    let where  = ['is_deleted = 0'];
    let params = [];
    if (start_date) { where.push('record_date >= ?'); params.push(start_date); }
    if (end_date)   { where.push('record_date <= ?'); params.push(end_date); }

    const whereClause = `WHERE ${where.join(' AND ')}`;

    const [rows] = await db.execute(
      `SELECT
         category,
         type,
         SUM(amount)   AS total,
         COUNT(*)      AS count
       FROM financial_records ${whereClause}
       GROUP BY category, type
       ORDER BY total DESC`,
      params
    );

    // Reshape into { category → { income, expense } }
    const map = {};
    for (const r of rows) {
      if (!map[r.category]) map[r.category] = { category: r.category, income: 0, expense: 0, count: 0 };
      map[r.category][r.type]  = parseFloat(r.total);
      map[r.category].count   += r.count;
    }

    return res.success(resp, { breakdown: Object.values(map) });
  } catch (err) {
    console.error('categoryBreakdown error:', err);
    return res.error(resp);
  }
}

/**
 * GET /api/dashboard/monthly-trend
 * Returns income and expense totals grouped by year-month.
 * Optional: ?year=2025  (defaults to current year)
 */
async function monthlyTrend(req, resp) {
  try {
    const year = parseInt(req.query.year) || new Date().getFullYear();

    const [rows] = await db.execute(
      `SELECT
         DATE_FORMAT(record_date, '%Y-%m') AS month,
         COALESCE(SUM(CASE WHEN type = 'income'  THEN amount ELSE 0 END), 0) AS income,
         COALESCE(SUM(CASE WHEN type = 'expense' THEN amount ELSE 0 END), 0) AS expenses
       FROM financial_records
       WHERE is_deleted = 0 AND YEAR(record_date) = ?
       GROUP BY month
       ORDER BY month ASC`,
      [year]
    );

    const formatted = rows.map(r => ({
      month:    r.month,
      income:   parseFloat(r.income),
      expenses: parseFloat(r.expenses),
      net:      parseFloat(r.income) - parseFloat(r.expenses),
    }));

    return res.success(resp, { year, trend: formatted });
  } catch (err) {
    console.error('monthlyTrend error:', err);
    return res.error(resp);
  }
}

/**
 * GET /api/dashboard/recent-activity
 * Returns last N records. Default N=10, max=50.
 */
async function recentActivity(req, resp) {
  try {
    const limit = Math.min(parseInt(req.query.limit) || 10, 50);

    const [rows] = await db.execute(
      `SELECT r.id, r.amount, r.type, r.category, r.record_date, r.notes,
              u.name AS created_by
       FROM financial_records r
       JOIN users u ON r.user_id = u.id
       WHERE r.is_deleted = 0
       ORDER BY r.created_at DESC
       LIMIT ?`,
      [limit]
    );

    return res.success(resp, { recent: rows });
  } catch (err) {
    console.error('recentActivity error:', err);
    return res.error(resp);
  }
}

/**
 * GET /api/dashboard/type-split
 * Quick pie-chart data: income vs expense counts and totals.
 */
async function typeSplit(req, resp) {
  try {
    const [rows] = await db.execute(
      `SELECT
         type,
         COUNT(*)    AS count,
         SUM(amount) AS total
       FROM financial_records
       WHERE is_deleted = 0
       GROUP BY type`
    );

    const result = { income: { count: 0, total: 0 }, expense: { count: 0, total: 0 } };
    for (const r of rows) {
      result[r.type] = { count: r.count, total: parseFloat(r.total) };
    }

    return res.success(resp, result);
  } catch (err) {
    console.error('typeSplit error:', err);
    return res.error(resp);
  }
}


/**
 * GET /api/dashboard/weekly-trend
 * Returns income and expense totals grouped by ISO week for the last N weeks.
 * Optional: ?weeks=8  (default 8, max 52)
 */
async function weeklyTrend(req, resp) {
  try {
    const weeks = Math.min(parseInt(req.query.weeks) || 8, 52);

    const [rows] = await db.execute(
      `SELECT
         YEARWEEK(record_date, 1)              AS week_key,
         MIN(record_date)                      AS week_start,
         COALESCE(SUM(CASE WHEN type = 'income'  THEN amount ELSE 0 END), 0) AS income,
         COALESCE(SUM(CASE WHEN type = 'expense' THEN amount ELSE 0 END), 0) AS expenses
       FROM financial_records
       WHERE is_deleted = 0
         AND record_date >= DATE_SUB(CURDATE(), INTERVAL ? WEEK)
       GROUP BY week_key
       ORDER BY week_key ASC`,
      [weeks]
    );

    const formatted = rows.map(r => ({
      week:       r.week_key.toString(),
      week_start: r.week_start,
      income:     parseFloat(r.income),
      expenses:   parseFloat(r.expenses),
      net:        parseFloat(r.income) - parseFloat(r.expenses),
    }));

    return res.success(resp, { weeks, trend: formatted });
  } catch (err) {
    console.error('weeklyTrend error:', err);
    return res.error(resp);
  }
}

module.exports = { summary, categoryBreakdown, monthlyTrend, recentActivity, typeSplit, weeklyTrend };
