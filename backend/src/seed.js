require('dotenv').config();
const pool = require('./db');

const TOTAL_PRODUCTS = 200000;

const CATEGORIES = [
  'Electronics', 'Clothing', 'Home & Kitchen', 'Books',
  'Sports', 'Toys', 'Beauty', 'Automotive', 'Grocery', 'Furniture',
];

async function seed() {
  const client = await pool.connect();
  try {
    console.log('Creating table (if not exists)...');
    await client.query(`
      CREATE TABLE IF NOT EXISTS products (
        id BIGSERIAL PRIMARY KEY,
        name TEXT NOT NULL,
        category TEXT NOT NULL,
        price NUMERIC(10, 2) NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
    `);

    console.log('Creating index...');
    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_products_category_created_id
      ON products (category, created_at DESC, id DESC);
    `);

    console.log('Clearing existing rows...');
    await client.query('TRUNCATE TABLE products RESTART IDENTITY;');

    console.log('Inserting 200000 products...');
    const start = Date.now();

    const categoryPlaceholders = CATEGORIES.map((_, i) => `$${i + 1}`).join(', ');
    const numCats = CATEGORIES.length;

    await client.query(
      `
      INSERT INTO products (name, category, price, created_at, updated_at)
      SELECT
        'Product #' || i AS name,
        (ARRAY[${categoryPlaceholders}])[1 + (i % ${numCats})] AS category,
        ROUND((random() * 990 + 10)::numeric, 2) AS price,
        now() - (random() * 60 * interval '1 day') AS created_at,
        now() - (random() * 60 * interval '1 day') AS updated_at
      FROM generate_series(0, $${numCats + 1} - 1) AS i;
      `,
      [...CATEGORIES, TOTAL_PRODUCTS]
    );

    const seconds = ((Date.now() - start) / 1000).toFixed(2);
    console.log(`Done in ${seconds}s.`);

    const { rows } = await client.query('SELECT COUNT(*) FROM products;');
    console.log(`Row count: ${rows[0].count}`);
  } finally {
    client.release();
    await pool.end();
  }
}

seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
