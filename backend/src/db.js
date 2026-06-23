// src/db.js
// Single shared connection pool. Every query in the app goes through this.
require('dotenv').config();
const { Pool } = require('pg');

// SSL is required on hosted Postgres (Neon, Render, Supabase) but not on
// local Postgres. Auto-detect: if DATABASE_URL points to localhost we skip
// SSL, otherwise enable it for the hosted case.
const isLocal =
  process.env.DATABASE_URL?.includes('localhost') ||
  process.env.DATABASE_URL?.includes('127.0.0.1');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: isLocal ? false : { rejectUnauthorized: false },
});

module.exports = pool;