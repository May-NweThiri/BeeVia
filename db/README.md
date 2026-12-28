# Database

PostgreSQL schema and migrations live here, using Drizzle ORM.

Start PostgreSQL with Docker Compose from the repository root, then copy `.env.example` to `.env`.

```bash
npm run db:migrate
npm run db:seed
npm run test:db
```

Migrations use `DATABASE_OWNER_URL`. The app uses `DATABASE_URL`, which is a user that does not own the tables and cannot bypass row-level security.

Every table with school data has a `school_id`. Set `app.current_school_id` inside each transaction. With no school set, those tables return no rows.

Seed is for local use only and refuses to run when `NODE_ENV` is `production`.

Holiday draft files live in `db/holiday-drafts`. To rebuild them:

```bash
python3 db/scripts/make_holiday_drafts.py
```
