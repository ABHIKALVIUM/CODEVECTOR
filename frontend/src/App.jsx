import { useState, useEffect, useCallback } from 'react';

// Set this to your deployed backend URL, or leave as localhost for local dev.
const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:4000';

export default function App() {
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [selectedCategory, setSelectedCategory] = useState('');
  const [cursor, setCursor] = useState(null); // current page's "start after" pointer
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  // Load category list once, for the filter dropdown.
  useEffect(() => {
    fetch(`${API_BASE}/categories`)
      .then((res) => res.json())
      .then(setCategories)
      .catch(() => {}); // dropdown is non-critical, fail silently
  }, []);

  const fetchProducts = useCallback(
    async (cursorToUse, category, replace) => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({ limit: '20' });
        if (cursorToUse) params.set('cursor', cursorToUse);
        if (category) params.set('category', category);

        const res = await fetch(`${API_BASE}/products?${params}`);
        if (!res.ok) throw new Error('Request failed');
        const data = await res.json();

        setProducts((prev) => (replace ? data.products : [...prev, ...data.products]));
        setCursor(data.nextCursor);
        setHasMore(data.hasMore);
      } catch (err) {
        setError('Could not load products. Is the backend running?');
      } finally {
        setLoading(false);
      }
    },
    []
  );

  // Initial load, and reload from scratch whenever the category filter changes.
  useEffect(() => {
    fetchProducts(null, selectedCategory, true);
  }, [selectedCategory, fetchProducts]);

  return (
    <div style={styles.page}>
      <h1 style={styles.title}>Product Browser</h1>
      <p style={styles.subtitle}>~200,000 products · newest first · cursor-paginated</p>

      <select
        value={selectedCategory}
        onChange={(e) => setSelectedCategory(e.target.value)}
        style={styles.select}
      >
        <option value="">All categories</option>
        {categories.map((c) => (
          <option key={c} value={c}>
            {c}
          </option>
        ))}
      </select>

      {error && <p style={styles.error}>{error}</p>}

      <div style={styles.grid}>
        {products.map((p) => (
          <div key={p.id} style={styles.card}>
            <div style={styles.cardName}>{p.name}</div>
            <div style={styles.cardCategory}>{p.category}</div>
            <div style={styles.cardPrice}>₹{Number(p.price).toFixed(2)}</div>
            <div style={styles.cardDate}>
              {new Date(p.created_at).toLocaleDateString()}
            </div>
          </div>
        ))}
      </div>

      {hasMore ? (
        <button
          onClick={() => fetchProducts(cursor, selectedCategory, false)}
          disabled={loading}
          style={styles.button}
        >
          {loading ? 'Loading...' : 'Load more'}
        </button>
      ) : (
        <p style={styles.endMessage}>No more products.</p>
      )}
    </div>
  );
}

const styles = {
  page: { maxWidth: 960, margin: '0 auto', padding: '32px 16px', fontFamily: 'system-ui, sans-serif' },
  title: { marginBottom: 4 },
  subtitle: { color: '#666', marginBottom: 24 },
  select: { padding: 8, marginBottom: 24, fontSize: 14 },
  grid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 12 },
  card: { border: '1px solid #e0e0e0', borderRadius: 8, padding: 12 },
  cardName: { fontWeight: 600, fontSize: 14 },
  cardCategory: { color: '#888', fontSize: 12, marginTop: 4 },
  cardPrice: { marginTop: 8, fontWeight: 600 },
  cardDate: { color: '#aaa', fontSize: 11, marginTop: 4 },
  button: {
    display: 'block', margin: '24px auto 0', padding: '10px 24px',
    fontSize: 14, cursor: 'pointer', borderRadius: 6, border: '1px solid #ccc',
  },
  error: { color: 'crimson' },
  endMessage: { textAlign: 'center', color: '#888', marginTop: 24 },
};
