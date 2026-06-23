// src/server.js
//
// One main endpoint: GET /products
//
// WHY CURSOR PAGINATION INSTEAD OF page=1,2,3 / OFFSET?
// -------------------------------------------------------
// OFFSET-based pagination (e.g. "skip 50000 rows, give me the next 20") gets
// slower the deeper you go, because Postgres still has to walk through and
// discard all 50,000 skipped rows every single time. With 200k rows that's
// noticeable.
//
// Cursor pagination instead says: "give me the rows that come after the last
// one I saw". Combined with an index on (category, created_at, id), Postgres
// can jump straight to that position using the index - no scanning, no
// discarding. This stays fast on page 1 or page 10,000.
//
// WHY THIS ALSO SOLVES THE "DATA IS CHANGING WHILE BROWSING" PROBLEM
// -------------------------------------------------------------------
// The feed is sorted newest-first by (created_at, id). The cursor we hand
// back to the client IS a position in that exact order ("last product had
// created_at=X, id=Y - give me everything older than that").
//
// - New products inserted while someone is browsing get a created_at of
//   "now", which puts them at the very TOP of the feed (newest first).
//   They never insert themselves into the middle of pages the user has
//   already moved past, so the user can't see a duplicate or skip a row
//   because of a new insert.
// - Updates to an existing product (e.g. price change) touch updated_at,
//   not created_at. Since we sort by created_at (not updated_at), an
//   update never moves a row's position in the feed. No duplicates, no
//   skips, no need to re-fetch already-seen pages.
//
// This is the same trick used by Twitter/Slack-style infinite-scroll feeds.

require('dotenv').config();
const express = require('express');
const cors = require('cors');
const pool = require('./db');

const app = express();
app.use(cors());
app.use(express.json());

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

// Cursor is a base64-encoded string of "<created_at_iso>_<id>".
// We encode it so the client treats it as an opaque token, not something
// to construct or guess - it's just "hand me back what I gave you".
function encodeCursor(createdAt, id) {
  return Buffer.from(`${new Date(createdAt).toISOString()}_${id}`).toString('base64');
}

function decodeCursor(cursor) {
  const decoded = Buffer.from(cursor, 'base64').toString('utf8');
  const [createdAt, id] = decoded.split('_');
  if (!createdAt || !id) throw new Error('Invalid cursor');
  return { createdAt, id: Number(id) };
}

app.get('/products', async (req, res) => {
  try {
    const { category, cursor } = req.query;
    let limit = parseInt(req.query.limit, 10) || DEFAULT_LIMIT;
    limit = Math.min(Math.max(limit, 1), MAX_LIMIT);

    if (category && (typeof category !== 'string' || category.length > 100)) {
      return res.status(400).json({ error: 'Invalid category parameter.' });
    }

    const conditions = [];
    const params = [];

    if (category) {
      params.push(category);
      conditions.push(`category = $${params.length}`);
    }

    if (cursor) {
      try {
        const { createdAt, id } = decodeCursor(cursor);
        // Keyset condition for ORDER BY created_at DESC, id DESC:
        // Using explicit OR form instead of tuple comparison for unambiguous
        // index usage and correct behaviour with mixed DESC ordering.
        params.push(createdAt, id);
        conditions.push(
          `(created_at < $${params.length - 1} OR (created_at = $${params.length - 1} AND id < $${params.length}))`
        );
      } catch (e) {
        return res.status(400).json({ error: 'Invalid cursor.' });
      }
    }

    const whereClause = conditions.length
      ? `WHERE ${conditions.join(' AND ')}`
      : '';

    // Fetch one extra row (limit + 1) purely to know whether a next page
    // exists, without a separate COUNT(*) query.
    params.push(limit + 1);
    const query = `
      SELECT id, name, category, price, created_at, updated_at
      FROM products
      ${whereClause}
      ORDER BY created_at DESC, id DESC
      LIMIT $${params.length};
    `;

    const { rows } = await pool.query(query, params);

    const hasMore = rows.length > limit;
    const pageRows = hasMore ? rows.slice(0, limit) : rows;

    const nextCursor = hasMore
      ? encodeCursor(
          pageRows[pageRows.length - 1].created_at,
          pageRows[pageRows.length - 1].id
        )
      : null;

    res.json({
      products: pageRows,
      nextCursor,
      hasMore,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Something went wrong fetching products.' });
  }
});

// Helper endpoint just for the bonus UI dropdown - not part of the core ask.
app.get('/categories', async (req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT DISTINCT category FROM products ORDER BY category;'
    );
    res.json(rows.map((r) => r.category));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch categories.' });
  }
});

app.get('/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ ok: true, db: 'connected' });
  } catch {
    res.status(503).json({ ok: false, db: 'unreachable' });
  }
});

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));