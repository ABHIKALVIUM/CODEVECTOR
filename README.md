# CodeVector Take-Home — Product Browser API

Browse ~200,000 products, newest first, filterable by category, with fast and
correct pagination even while data is being inserted/updated.

## What's inside

```
backend/    Node.js + Express + PostgreSQL API
frontend/   React (Vite) UI — bonus, not graded as code, just for browsing
```

---

## The core design decision (read this first)

The task has two requirements that are actually the same problem:

1. **Pagination must be fast** on 200k rows.
2. **Pagination must stay correct** while products are being added/updated —
   no duplicates, no missed rows.

**Why `OFFSET`/`LIMIT` page numbers don't work well here:**
`OFFSET 50000 LIMIT 20` forces Postgres to walk through and discard 50,000
rows every time you ask for a deep page — it gets slower the further in you
go. It also breaks under concurrent writes: if 5 new rows get inserted while
you're on page 3, everything after them shifts down by 5, and you'll either
see a row twice or skip one entirely.

**What I used instead: keyset (cursor) pagination.**

- Products are always sorted by `(created_at DESC, id DESC)`.
- Instead of "give me page 3", the client says "give me what comes after the
  last product I saw" — a cursor encoding `(created_at, id)` of the last row.
- An index on `(category, created_at DESC, id DESC)` lets Postgres jump
  straight to that position. No scanning, no discarding. Page 1 and page
  10,000 cost roughly the same.
- **Why this also fixes correctness under concurrent writes:**
  - New inserts get `created_at = now()`, which puts them at the very *top*
    of a newest-first feed. They can never land in the middle of pages a
    user has already paged past — so no duplicates, no skips from inserts.
  - Updates to an existing row (e.g. a price change) touch `updated_at`,
    not `created_at`. Since the feed is sorted by `created_at`, an update
    never moves a row's position. The user never re-sees or loses a row
    because of an edit.

I verified this with a standalone simulation (same algorithm, in-memory
array) that does 50 inserts + 2 updates mid-pagination and confirms zero
duplicates and zero missed rows across a full re-paginate. See the AI chat
log for that test if you want to see it run.

---

## Seed script — generating 200,000 products

`backend/src/seed.js` does **not** loop and insert one row at a time (that's
200,000 round-trips to the DB — slow). Instead it runs a single SQL statement
using Postgres's `generate_series(0, 199999)` to generate all rows *inside*
the database in one `INSERT ... SELECT`. This takes a few seconds instead of
minutes.

---

## Setup — running locally

### 1. Database (Neon, free tier)
1. Go to https://neon.tech, sign up free (no card required), create a project.
2. Copy the connection string it gives you (starts with `postgresql://...`).

### 2. Backend
```bash
cd backend
cp .env.example .env
# paste your Neon connection string into .env as DATABASE_URL
npm install
npm run seed       # creates the table, index, and 200,000 products
npm start          # starts the API on http://localhost:4000
```

### 3. Frontend (optional, bonus UI)
```bash
cd frontend
npm install
# create a .env file with: VITE_API_URL=http://localhost:4000
npm run dev        # opens on http://localhost:5173
```

---

## API

### `GET /products`
Query params:
- `category` (optional) — filter by exact category name
- `limit` (optional, default 20, max 100)
- `cursor` (optional) — opaque string from the previous response's `nextCursor`

Response:
```json
{
  "products": [ { "id": 1, "name": "...", "category": "...", "price": "...", "created_at": "...", "updated_at": "..." } ],
  "nextCursor": "base64string-or-null",
  "hasMore": true
}
```

To get the next page, call again with `cursor=<nextCursor from previous response>`.

### `GET /categories`
Returns the distinct list of categories (used by the UI filter dropdown).

---

## Deployment

- **Backend**: Render (free web service). Set `DATABASE_URL` as an
  environment variable in the Render dashboard. Build command: `npm install`.
  Start command: `npm start`.
- **Database**: Neon (free Postgres, no card needed).
- **Frontend**: Render static site or Vercel free tier. Set `VITE_API_URL`
  to your deployed backend URL.

---

## What I'd improve with more time

- Add a composite covering index variant tuned after checking real
  `EXPLAIN ANALYZE` output against the live hosted DB (index plan should be
  verified on the actual hosted Postgres, not just assumed).
- Rate limiting / basic auth on the API since it's public.
- A small integration test hitting a real test database instead of just the
  in-memory simulation I used to validate the cursor logic.
- Debounce/loading skeletons in the UI rather than a single "Load more" state.
- Could add `(category, updated_at)` based change-detection if the spec ever
  needed "show me what changed" rather than just "browse newest first."

## How I used AI

I used Claude to help scaffold the boilerplate (Express setup, React
component shell) and to think through the cursor-pagination approach with
me. I made sure I could explain *why* OFFSET pagination breaks under
concurrent writes and *why* sorting by `created_at` (not `updated_at`) keeps
already-seen rows stable — that reasoning is what I'll be defending live, not
just the code. One thing I double-checked myself rather than taking on faith:
that updates genuinely don't shift row position in a `created_at`-sorted
feed — I confirmed this by tracing through the simulation output line by
line rather than just trusting the explanation.
