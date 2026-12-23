# DesignLens

DesignLens analyzes a public webpage or uploaded screenshot and saves a report with scores, strengths and annotated issues. Reports require the owner’s session until they create a public link.

## Run locally

Use Node.js 22.12 or newer, npm, MongoDB with aggregation and index permissions, an ImageKit private key and a Gemini API key. Run these PowerShell commands from the repository root. Each app has its own lockfile.

```powershell
npm.cmd --prefix Backend ci
npm.cmd --prefix Backend run install:browser
npm.cmd --prefix Frontend ci
if (!(Test-Path Backend/.env)) { Copy-Item Backend/.env.example Backend/.env }
if (!(Test-Path Frontend/.env)) { Copy-Item Frontend/.env.example Frontend/.env }
```

Set the required values in [Backend/.env.example](Backend/.env.example) in your local `Backend/.env`. Supply a unique random `JWT_SECRET`, a working `MONGO_URI`, `IMAGEKIT_PVT_KEY` and `GEMINI_API_KEY`. The example URI assumes a local MongoDB server. Keep real environment files out of Git. The browser can read every Vite variable.

Start the API with `npm.cmd --prefix Backend run dev` and the UI in a second terminal with `npm.cmd --prefix Frontend run dev`. Open [DesignLens locally](http://localhost:5173). The Vite proxy sends `/api` to port 3000. Set `VITE_API_URL` to a full API base including `/api` for another development server.

## Website capture and interactive reports

In Analyze, enter a public domain or HTTP(S) URL. Bare domains use HTTPS. Choose Desktop (1440 × 900), Mobile (390 × 844 with touch and a mobile user agent), or Both. Each device runs in its own Chromium session. The API scrolls to load content and captures up to 7,200 CSS pixels of height. Longer captures are marked as cropped. For a page behind a login, a blocked capture or another device size, use Upload screenshot. Retry analyzes the saved image. Submit the URL again to capture changes.

Both runs desktop first, then mobile. It uses two capture and analysis requests and saves two separate entries in History. If mobile fails, retry it or open the saved desktop report. The owner can switch to the latest report on the paired device. Sharing and deletion apply to one device at a time. Older URL reports default to desktop.

Select a numbered marker or use the findings list to inspect an issue. Zoom, hide pins or step through findings on owner and shared reports. The API stores the source hostname and up to 180 element labels and rectangles alongside the capture. Gemini receives that context with the screenshot. Matched findings highlight the measured element. Other localized findings use estimated positions. Page-wide feedback stays in the findings list without a pin. Public reports can reveal the hostname, screenshot and matched labels.

Capture requires Playwright Chromium or an installed browser selected with `CAPTURE_BROWSER=chrome` or `CAPTURE_BROWSER=msedge`. On Linux, run `npx playwright install --with-deps chromium` from Backend during image setup. Make the browser available to the non-root runtime user with Chromium sandboxing enabled. Isolate capture from private networks and restrict outbound traffic at the network layer. The API checks public destinations and pins resolved addresses for each redirect and resource. It limits capture to one job per process with a 42-second timeout. Pages that depend on cookies, non-GET requests or extensive resources may render incompletely.

## Architecture

- **Frontend** uses React, React Router, Axios, Tailwind and Vite. AuthContext checks the session cookie. History cancels stale queries and displays 12 entries per page.
- **Backend** uses Express and Mongoose. Uploads are authenticated, limited to 10 MiB and decoded with Sharp before storing the image in ImageKit. Supported screenshots are static PNG, JPEG and WebP up to 40 megapixels.
- **Analysis** claims the design in MongoDB, fetches its screenshot and sends it to Gemini. An active job blocks repeated analysis and deletion for up to ten minutes. Retry uses the saved design. Completed reports remain in history. Closing the page does not cancel accepted work. Keep at least one API process running to process the queue. A worker can reclaim an interrupted run after ten minutes and reconcile its report by ID.
- **Sharing** issues one public URL per report. Anyone with the URL can read its contents and screenshot. Revocation stops future report requests. Direct ImageKit URLs and saved copies may still work.
- **Deletion** removes the ImageKit asset, associated reports and design. A failed deletion stays retryable. Legacy records without a file ID need an exact URL match in ImageKit.

## API reference

All paths below start with `/api`. Send JSON except for screenshot upload. Private routes use the HTTP-only `token` cookie. Browser clients must include credentials. Errors normally include a `message` field. Keep the response’s `X-Request-Id` when investigating failures.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/health`, `/ready` | Public process and database probes |
| POST | `/auth/register` | Register with username, email and password |
| POST | `/auth/login`, `/auth/logout` | Sign in with identifier and password or clear the session cookie |
| GET | `/auth/getUser` | Current user |
| PATCH | `/auth/profile` | Update username and email |
| POST | `/designs/capture` | JSON `{"url":"https://example.com","title":"Home"}` with optional title, device (desktop or mobile), and captureGroup (UUID shared by two device requests) |
| POST | `/designs` | Multipart fields `title` and `screenshot` |
| GET | `/designs`, `/designs/:id` | List owned designs or fetch one |
| DELETE | `/designs/:id` | Delete a design, its asset and all reports |
| POST | `/analysis/:designId` | Start or retry analysis. Returns 201 with a report or 202 with `queued` and `retryAt` |
| DELETE | `/analysis/:designId/retry` | Cancel a queued retry and keep the design |
| GET | `/analysis/history` | Paged report summaries and unfinished designs |
| GET | `/analysis/dashboard` | Seven latest reports plus account-wide total, average score and total issues |
| GET | `/analysis/design/:designId` | Paged reports for a design |
| GET | `/analysis/:id` | Full owner report |
| POST, DELETE | `/analysis/:id/share` | Generate a new link or revoke it |
| GET | `/analysis/shared/:token` | Public read-only report |

List endpoints accept `page` starting at 1 and `limit` from 1 to 50, default 12. History accepts a literal title substring `q` up to 80 characters and an issue `category` matching the UI filters. For example, `GET /api/analysis/history?page=2&limit=12&q=home&category=UX`. History returns `analyses`, `unfinished`, `page`, `limit` and a combined filtered `total`. Category filters exclude unfinished entries. Fetch a report by ID for full issue text.

## Quality checks

Run `npm run lint`, `npm test` and optionally `npm run format` in each app directory. Formatting writes changes. Run `npm run build` in Frontend for production assets. [GitHub Actions](.github/workflows/checks.yml) runs lint and tests on both apps and builds the frontend on pushes and pull requests.

Backend tests run on loopback with mocked providers and Mingo for in-memory aggregation tests. Frontend tests render public and owner views using React’s server renderer. These checks do not use live credentials, exercise installed database indexes or simulate browser clicks.

### Optional live check

With both local servers running, use `npm.cmd --prefix Backend run test:live` from the repository root. This sends a synthetic design through the API on localhost port 5173, creates temporary records in the configured database, uploads to ImageKit, uses Gemini quota and creates and revokes a test link. Use a test database and credentials. The script attempts cleanup in a finally block. Check the cleanup output if interrupted.

Run `npm.cmd --prefix Backend run test:live -- --url` to exercise the same workflow with a live capture of example.com. Run `npm.cmd --prefix Backend run test:live -- --hacker-news` for a denser page and a check that stored marker rectangles correspond to captured elements. Run `npm.cmd --prefix Backend run test:live -- --devices` for a paired Hacker News audit using the local browser, with report switching and share isolation checks. This checks geometry. Review the screenshot to confirm each finding describes its target.

## Deployment and monitoring

1. Deploy Backend first with `npm ci` and `npm start`. Set `NODE_ENV=production`, the four required settings and `CORS_ORIGINS` to comma-separated exact HTTPS frontend origins without trailing slashes. Set `PORT` if your host requires it. The default allowlist retains the original local and Vercel origins for compatibility.
2. Keep `TRUST_PROXY_HOPS=0` for direct connections. For a proxy deployment, verify the number of trusted hops before changing it. The 15-minute limits are 20 logins and 10 registrations per IP, 30 uploads, 6 captures and 15 analyses per account. Counters are local to each process and reset on restart. Multiple instances need a shared rate-limit store for a global quota.
3. Leave `DNS_SERVERS` unset for system DNS. To override Gemini fallback order, set `GEMINI_MODELS` to comma-separated model IDs available to the account. The screenshot fetch times out after 30 seconds. Gemini calls share a 150-second budget with a 45-second per-call limit. Temporary failures rotate through models with increasing randomized delays, up to six attempts. When temporary failures persist, the API returns 202 with Retry-After. A MongoDB-backed worker polls every 15 seconds while the API is running. It schedules retries after 1, 5 and 15 minutes or longer if the provider requests it. Background runs use at most two model calls each. New work during a provider cooldown is queued immediately. Once retries run out, History offers manual retry with the saved image. Check proxy upload and request-duration limits.
4. Deploy Frontend with `npm ci`, `npm run build` and the `dist` directory. Production defaults to the same-origin `/api` rewrite in [vercel.json](Frontend/vercel.json). Update the destination for a different host or set `VITE_PRODUCTION_API_URL` at build time. Preserve SPA fallback routing for shared URLs. Cross-site cookies can be restricted by browsers.
5. Use `/api/health` for liveness and `/api/ready` for readiness. Readiness returns 503 during shutdown or database unavailability. It does not probe paid providers. Collect JSON logs from stdout and stderr. `LOG_LEVEL` accepts `info` (default), `error` or `silent`. Track request durations, 5xx rates, 429s and provider failures. Configure hosting alerts for sustained failures. Redact shared URLs in upstream access logs.
6. Verify the compound indexes on designs by user and analyses by design, both followed by descending creation time and ID. Mongoose declares these indexes and a sparse unique share-token index. Ensure the deployment allows creation or provision them separately. Check query plans with representative account sizes before scaling.
7. Smoke-test registration, login, upload, retry, history filters, dashboard totals, sharing in a signed-out browser, revocation, deletion and logout with disposable test data. Real analysis uses provider quota.
