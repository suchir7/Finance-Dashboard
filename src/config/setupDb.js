const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');
require('dotenv').config();

async function setupDatabase() {
  console.log('🔧 Connecting to MySQL...');
  console.log('Host:', process.env.DB_HOST);
  console.log('Port:', process.env.DB_PORT);
  console.log('User:', process.env.DB_USER);
  console.log('DB:', process.env.DB_NAME);

  let conn;
  try {
    conn = await mysql.createConnection({
      host: process.env.DB_HOST || 'localhost',
      port: parseInt(process.env.DB_PORT) || 3306,
      user: process.env.DB_USER || 'root',
      password: process.env.DB_PASSWORD || '',
      multipleStatements: false,
      ssl: process.env.DB_HOST && process.env.DB_HOST !== 'localhost'
        ? { rejectUnauthorized: false }
        : false,
    });
    console.log('✅ Connected to MySQL!');
  } catch (connErr) {
    console.error('❌ Connection error:', connErr.message);
    console.error('❌ Code:', connErr.code);
    throw connErr;
  }

  const DB_NAME = process.env.DB_NAME || 'finance_dashboard';
  console.log(`🔧 Setting up database: ${DB_NAME}`);

  await conn.query(`CREATE DATABASE IF NOT EXISTS \`${DB_NAME}\``);
  await conn.query(`USE \`${DB_NAME}\``);

  await conn.query(`
    CREATE TABLE IF NOT EXISTS users (
      id          INT AUTO_INCREMENT PRIMARY KEY,
      name        VARCHAR(100)  NOT NULL,
      email       VARCHAR(150)  NOT NULL UNIQUE,
      password    VARCHAR(255)  NOT NULL,
      role        ENUM('viewer','analyst','admin') NOT NULL DEFAULT 'viewer',
      is_active   TINYINT(1)    NOT NULL DEFAULT 1,
      created_at  DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at  DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    )
  `);

  await conn.query(`
    CREATE TABLE IF NOT EXISTS financial_records (
      id          INT AUTO_INCREMENT PRIMARY KEY,
      user_id     INT           NOT NULL,
      amount      DECIMAL(15,2) NOT NULL,
      type        ENUM('income','expense') NOT NULL,
      category    VARCHAR(100)  NOT NULL,
      record_date DATE          NOT NULL,
      notes       TEXT,
      is_deleted  TINYINT(1)    NOT NULL DEFAULT 0,
      created_at  DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at  DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      INDEX idx_type        (type),
      INDEX idx_category    (category),
      INDEX idx_record_date (record_date),
      INDEX idx_is_deleted  (is_deleted)
    )
  `);

  await conn.query(`
    CREATE TABLE IF NOT EXISTS audit_log (
      id          INT AUTO_INCREMENT PRIMARY KEY,
      user_id     INT          NOT NULL,
      action      VARCHAR(100) NOT NULL,
      entity      VARCHAR(50)  NOT NULL,
      entity_id   INT,
      detail      TEXT,
      created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  const [rows] = await conn.query(
    `SELECT id FROM users WHERE email = 'admin@finance.com'`
  );
  if (rows.length === 0) {
    const hash = await bcrypt.hash('Admin@123', 10);
    await conn.query(
      `INSERT INTO users (name, email, password, role) VALUES (?, ?, ?, ?)`,
      ['Super Admin', 'admin@finance.com', hash, 'admin']
    );
    console.log('👤 Default admin created  →  admin@finance.com  /  Admin@123');
  }

  const [adminRows] = await conn.query(
    `SELECT id FROM users WHERE email = 'admin@finance.com'`
  );
  const adminId = adminRows[0].id;

  const [recRows] = await conn.query(`SELECT COUNT(*) AS cnt FROM financial_records`);
  if (recRows[0].cnt === 0) {
    const samples = [
      [adminId, 50000, 'income',  'Salary',    '2025-01-01', 'Monthly salary'],
      [adminId,  1500, 'expense', 'Utilities', '2025-01-05', 'Electricity bill'],
      [adminId,  3000, 'expense', 'Food',      '2025-01-10', 'Groceries'],
      [adminId, 50000, 'income',  'Salary',    '2025-02-01', 'Monthly salary'],
      [adminId,  2000, 'expense', 'Transport', '2025-02-08', 'Fuel'],
      [adminId, 10000, 'income',  'Freelance', '2025-02-15', 'Side project'],
      [adminId,  5000, 'expense', 'Rent',      '2025-03-01', 'Office rent'],
      [adminId, 50000, 'income',  'Salary',    '2025-03-01', 'Monthly salary'],
    ];
    for (const row of samples) {
      await conn.query(
        `INSERT INTO financial_records (user_id, amount, type, category, record_date, notes) VALUES (?,?,?,?,?,?)`,
        row
      );
    }
    console.log('📊 Sample financial records inserted');
  }

  await conn.end();
  console.log('✅ Database setup complete!');
}

setupDatabase().catch(err => {
  console.error('❌ Setup failed:', err.message || '(no message)');
  console.error('❌ Code:', err.code);
  console.error('❌ Stack:', err.stack);
  process.exit(1);
});