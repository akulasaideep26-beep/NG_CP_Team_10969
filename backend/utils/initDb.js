const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const { hashPassword } = require('./crypto');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

async function initDatabase() {
  const host = process.env.DB_HOST || 'localhost';
  const port = Number(process.env.DB_PORT || 3306);
  const user = process.env.DB_USER || 'root';
  const password = process.env.DB_PASSWORD || '';

  const schemaSql = fs.readFileSync(path.join(__dirname, '..', '..', 'database', 'schema.sql'), 'utf8');
  const seedSql = fs.readFileSync(path.join(__dirname, '..', '..', 'database', 'seed.sql'), 'utf8');

  const conn = await mysql.createConnection({
    host,
    port,
    user,
    password,
    multipleStatements: true,
    allowPublicKeyRetrieval: process.env.DB_ALLOW_PUBLIC_KEY_RETRIEVAL !== 'false'
  });

  try {
    console.log('Applying database schema...');
    await conn.query(schemaSql);
    console.log('Applying sample seed data...');
    await conn.query(seedSql);

    // Ensure seeded demo accounts have a verified bcrypt hash generated locally
    const demoHash = await hashPassword('Demo@1234');
    await conn.query(
      "UPDATE users SET password_hash = ? WHERE email IN ('lakshmi.patient@meditrack.demo', 'ananya.caregiver@meditrack.demo', 'ramesh.patient@meditrack.demo')",
      [demoHash]
    );
    console.log('Database initialized successfully (meditrack_care).');
  } finally {
    await conn.end();
  }
}

if (require.main === module) {
  initDatabase()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Database initialization failed:', err.message);
      process.exit(1);
    });
}

module.exports = { initDatabase };
