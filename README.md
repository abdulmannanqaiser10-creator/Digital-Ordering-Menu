# Café Foodizo — Restaurant Ordering

Premium navy/gold digital menu + kitchen dashboard. We Cook With Passion.

## Project structure

```
restaurantorder/
├── frontend/     # Next.js app (UI + `/api/*` route handlers)
├── backend/      # Prisma schema, seed, and server libraries
├── package.json  # Root scripts — `npm run dev` starts the app
└── .env          # Shared environment config
```

Production is a **single Vercel project** with one public URL. The API is served from the same Next.js deployment at `/api/*`.

## Quick start

```bash
npm install
cp .env.example .env   # if you don't already have .env at the repo root
npm run db:push
npm run db:seed
npm run dev
```

This starts the full app at http://localhost:3000 (customer menu, admin UI, and API).

## Demo

| Role | URL / credentials |
|------|-------------------|
| Customer menu (Table 1) | http://localhost:3000/lex/t/1 |
| Legacy slug route | http://localhost:3000/r/4am/t/1 (also `foodizo` / `lex`) |
| Staff login | http://localhost:3000/admin/login |
| Admin | `admin@4am.com` / `password123` |

## Brand

- Restaurant: **Café Foodizo** (public short URL `/lex/t/[table]`; legacy slugs `4am` / `foodizo` / `lex`)
- Theme: warm cream backgrounds, navy `#0B1D36` and luxury gold `#D6B45A`, Plus Jakarta Sans + Cormorant Garamond
- Currency: Rs.
