# AcadeHive

One Hive. Connected Education.

This repository has three folders:

- `web` — the Next.js app
- `db` — PostgreSQL schema and Drizzle migrations
- `engine` — the timetable engine, built last

## Start on a new computer

You need Node.js 22, npm, and Docker.

1. Clone this repository and open the folder.

2. Copy the example environment file:

```bash
cp .env.example .env
```

3. Start PostgreSQL:

```bash
docker compose up -d
```

4. Install packages:

```bash
npm install
```

5. Create the tables and local sample data:

```bash
npm run db:migrate
npm run db:seed
```

Local sample accounts use the password `Hive-local-2027`:

- `nilar@example.test` — New Vision admin
- `hnin@example.test` — New Vision teacher
- `mya@example.test` — New Vision student
- `owner@example.test` — platform owner

To create a platform owner on a new database:

```bash
npm run create-owner
```

6. Start the app:

```bash
npm run dev
```

7. Open [http://localhost:3000](http://localhost:3000). You should see the AcadeHive front page. Sign in to open your own area.

The shared look is on [http://localhost:3000/style](http://localhost:3000/style).

## Checks

```bash
npm run typecheck
npm run lint
npm test
npm run test:db
npx playwright install chromium
npm run test:e2e
```

Playwright starts the app if it is not already running.
