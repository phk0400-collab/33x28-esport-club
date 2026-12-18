# 33X28 E-Sport Club API

TypeScript/Express API backed by SQLite. The database is created locally and seeded from `data/mock-data.json`. The website fetches table and menu data from the API and retains its original HTML content if the API is unreachable.

## Requirements

- Node.js 22.18 or newer
- npm

## First run

1. Copy `.env.example` to `.env`.
2. Set a unique `JWT_SECRET` with at least 32 characters and a unique `ADMIN_PASSWORD`. Production and test configurations require at least 12 password characters. Development accepts passwords with at least 4 characters and binds the API to `127.0.0.1`; never use development credentials in production.
3. Install the locked dependencies with `npm ci`.
4. Start locally with `npm run dev`. The server applies migrations and seeds missing table/menu rows on startup.

For a compiled run, use `npm run build` followed by `npm start`. The API listens on port 3000 by default.

The seed JSON intentionally does not create login accounts: its sample users have no usable password hashes. The first admin is provisioned from `ADMIN_USERNAME`, `ADMIN_PASSWORD`, and `ADMIN_DISPLAY_NAME`; subsequent starts do not reset that account's password.

Serve `index.html` from a local web server such as Live Server on port 5500 or 8080; opening it as a `file://` URL will not pass the API's CORS allowlist. Local development uses `api-config.js` to connect to `http://localhost:3000/api`.

## Database commands

- `npm run db:migrate` applies pending schema migrations.
- `npm run db:rollback` rolls back the latest schema migration.
- `npm run db:seed` inserts mock tables and menu items that do not already exist.

The SQLite file defaults to `data/club.sqlite`; set `DB_FILE` to change it. The rollback removes application tables and data but leaves the migration tracking table.

## GitHub Pages deployment

The site is plain HTML, CSS, and JavaScript, so no frontend build tool or repository-name-specific base path is needed. The Pages workflow stages only the public site files, runs the API tests, generates `api-config.js` from a GitHub Actions variable, and deploys on pushes to `main`.

1. Push the project to a GitHub repository on the `main` branch.
2. Deploy the backend separately. Configure `NODE_ENV=production`, a unique `JWT_SECRET` (at least 32 characters), a strong `ADMIN_PASSWORD` (at least 12 characters), and `CORS_ORIGINS` set to the exact HTTPS frontend origin, with no trailing slash or path. For this project site, the origin is `https://phk0400-collab.github.io`.
3. In the repository, open **Settings → Secrets and variables → Actions → Variables** and add `API_BASE_URL` with the full HTTPS API base URL ending in `/api`, for example `https://api.example.com/api`. This URL is public frontend configuration, not a secret. Until it is set, the Pages workflow still deploys the static site with an offline notice.
4. Open **Settings → Pages** and select **GitHub Actions** as the build and deployment source.
5. Push to `main` or run the `Deploy static website to GitHub Pages` workflow manually. When `API_BASE_URL` is set, the workflow validates it is HTTPS and ends in `/api`.

### Render backend

The root `render.yaml` is a Render Blueprint for a free demo API. In the Render Dashboard, choose **New → Blueprint**, connect this repository, and apply the Blueprint. It configures the API health check, production CORS origin, and generated JWT secret. Render prompts for `ADMIN_PASSWORD`; set a unique password with at least 12 characters and do not reuse the local development password. The build compiles `sqlite3` from source so its native module matches Render's Linux `glibc` version.

The free service has no persistent disk: it spins down after 15 minutes without traffic, and Render discards local filesystem changes when it spins down or redeploys. The SQLite database and admin changes can therefore reset; the API reseeds the sample data at startup. This is suitable for a class demo, not for real business data or a production service. After the service is live, set GitHub's `API_BASE_URL` variable to the Render URL ending in `/api`, then rerun the Pages workflow.

## Presenting from another computer

For the simplest presentation, open the deployed GitHub Pages URL rather than opening `index.html` from Google Drive. Before the demo, visit the backend health URL (`<API_BASE_URL>/health`) and wait for HTTP 200; a free Render service can take about a minute to wake after inactivity. Then open or reload the Pages site.

If you copy the source project to Drive, do not include `.env`, `data/*.sqlite`, `node_modules/`, or `dist/`. `.gitignore` prevents the first items from Git commits but does not stop Google Drive from syncing them. On the other computer, install Node.js 22.18 or newer, run `npm ci`, create a local `.env` from `.env.example` with fresh secrets, start the API with `npm run dev`, and serve the frontend with Live Server. Do not double-click `index.html`; `file://` pages cannot use the configured API CORS origin.

Example Git commands after creating the GitHub repository and adding its remote:

```sh
git add .
git commit -m "Prepare GitHub Pages deployment"
git push -u origin main
```

### Production verification

- Open the Pages URL on desktop and mobile; confirm `index.html`, `style.css`, `script.js`, and `api-config.js` load without 404s.
- In DevTools → Network, confirm `GET /api/tables` and `GET /api/menus` return 200. If they fail, check the API's HTTPS certificate, `API_BASE_URL`, and backend `CORS_ORIGINS`.
- Check the browser console for CORS or mixed-content errors. The backend must allow the exact Pages origin and `GET, POST, PATCH, DELETE, OPTIONS` methods with `Content-Type, Authorization` headers.
- Check the backend independently with `curl -i https://<api-host>/api/health`; browser testing is still required to verify CORS.
- Confirm admin login and management actions against the production backend, then verify table/menu changes persist after a reload.
- Run `npm test` before deployment; the Pages workflow runs it automatically.

## API

OpenAPI contract: [`openapi.yaml`](./openapi.yaml).

- `GET /api/health` — database health check
- `POST /api/auth/login` — exchange `{ "username": "...", "password": "..." }` for a one-hour bearer token
- `GET /api/tables` — active stations and their status
- `GET /api/menus` — non-deleted menu items, including temporarily unavailable ones (`/api/menu` remains an alias)
- `GET /api/admin/tables` — all stations (admin)
- `POST /api/admin/tables` — create a station (admin)
- `PATCH /api/admin/tables/{id}` — change a station's status (admin)
- `DELETE /api/admin/tables/{id}` — soft-delete a station unless it is occupied (admin)
- `GET /api/admin/menus` — all menu items (admin)
- `POST /api/admin/menus` — create a menu item (admin)
- `PATCH /api/admin/menus/{id}` — edit a menu item or mark it temporarily unavailable (admin)
- `DELETE /api/admin/menus/{id}` — soft-delete a menu item (admin)
- `GET /api/admin/audit-logs` — latest 100 audit records (admin)

Send the login token as `Authorization: Bearer <access_token>`. The first admin is provisioned from the `.env` values; the mock usernames in the source dataset have no usable passwords. Admin mutations and their audit records are committed in the same transaction. Login attempts are rate-limited; Helmet security headers and a uniform JSON error response are enabled. `CORS_ORIGINS` allowlists the default Live Server ports (5500 and 8080); set it to the exact production frontend origins before deployment.

## Validation

Run `npm test` to compile the TypeScript and run API integration tests against an in-memory SQLite database.
