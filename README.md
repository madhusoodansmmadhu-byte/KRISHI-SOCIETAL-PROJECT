# KrishiConnect

KrishiConnect is a planned AI-powered smart agricultural marketplace with
collective selling, competitive bidding, and profit optimization.

## Structure

- `frontend/small-farmer`: Small Farmer portal
- `frontend/farmer`: Farmer portal
- `frontend/buyer`: Buyer portal
- `frontend/shared`: shared frontend CSS, JavaScript, and assets
- `backend`: Express REST API
- `database`: future Supabase PostgreSQL schema, migrations, and seed files
- `documentation`: project documentation

## Backend setup

1. Copy `.env.example` to `.env`.
2. Add only your own Supabase project values.
3. Run `npm install` in `backend`.
4. Run `npm run dev` in `backend`.
5. Verify `http://localhost:3000/api/health`.

The backend currently exposes only a health endpoint. Authentication,
marketplace features, and database operations are intentionally not
implemented in this setup phase.
