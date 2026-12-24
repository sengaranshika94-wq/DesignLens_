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

Capture requires Playwright Chromium or an installed browser selected with `CAPTURE_BROWSER=chrome` or `CAPTURE_BROWSER=msedge`. On Linux, run `npx playwright install --with-deps chromium` from Backend during image setup. Make the browser available to the non-root runtime user with Chromium sandboxing enabled. Isolate capture from private networks and restrict outbound traffic at the network layer. The API checks public destinations and pins resolved addresses for each redirect and resource. Pages that depend on cookies, non-GET requests or extensive resources may render incompletely.

By default the API runs the browser queue in a local thread. With a separate renderer, the queue runs on the worker instead. It reuses sandboxed Chromium with a new context per render, recycles after 12 uses and retires after 90 idle seconds. Up to five captures can wait in arrival order. Background jobs can wait 120 seconds and synchronous calls can wait 25 seconds before a 429 response. The 100-second render budget starts at dispatch. Image uploads and AI analysis can overlap subsequent renders.

### Current Vercel and Render deployment

- The Vite project in `Frontend` proxies `/api/*` to the separate Express project in `Backend`. Use Node 22 with Fluid Compute and a 300-second function duration. Keep the database, JWT, Gemini, ImageKit and worker settings in production secrets. The API never launches Chromium on Vercel.
- The existing Render hostname starts only the renderer via `npm start`. New hosts can select `SERVICE_ROLE=renderer` or use `npm run worker`. The renderer accepts authenticated POSTs at `/internal/renderer/capture`. The Vercel worker URL includes the `/internal/renderer` prefix. The Render service can use an explicit matching worker token or derive one from its existing session secret during migration. Rotate to an independent random token on both hosts before removing the legacy host settings. No API credentials are needed by a standalone worker.
- Check `/api/health` on each host for its runtime. Check `/api/ready` on Vercel for database connectivity. Captures use a signed-in owner's temporary MongoDB progress record and Vercel waitUntil. An interrupted capture returns an error and is never replayed automatically. Capture jobs are not persisted for re-execution.
- Screenshots over 4 MiB use ordered 3 MiB parts. MongoDB expires abandoned parts after ten minutes. The final request consumes the parts and runs the normal file validation. The combined limit remains 10 MiB.
- History polls while work remains. On Vercel, History and Dashboard requests also claim due analysis retries for their owner. Retries can be delayed until the next visit when the browser is closed.

### Optional separate capture service

1. Run a second Node service from `Backend` using `npm ci` and `npm run worker`. Give this service its own memory allocation. Install Chromium and its Linux dependencies as above. Render installs Chromium during the build. The worker reads process environment variables directly and does not load the API's .env file.
2. Generate a random secret with `node -p "require('node:crypto').randomBytes(32).toString('hex')"`. Set it as `CAPTURE_WORKER_TOKEN` on both services through their secret settings. Do not copy database, authentication, storage or Gemini credentials to the worker.
3. The worker listens on `127.0.0.1:4010` by default. Set `HOST=0.0.0.0` in a hosted container and use the assigned `PORT`. Check `GET /health` for liveness. Route traffic through HTTPS with response streaming enabled and allow 245 seconds for queued requests. Restrict inbound access to the API where possible. Lighthouse is disabled by default on the worker to avoid launching a second browser.
4. Set `CAPTURE_WORKER_URL` **only on the API** to the worker's HTTPS origin, or `http://127.0.0.1:4010` for local testing. Run `npm run test:worker` from Backend with the URL and token in the shell environment to check four public sites and mobile verification without creating accounts or using Gemini or ImageKit. Restart the API with the same settings to switch over.
5. The API streams the validated original to storage while the worker finishes previews and browser audits. Worker outages fail the request without starting Chromium on the API. To return to local rendering, remove the URL and rebuild the API with Chromium installed.

Capture progress includes `position` while queued and `waitMs` once dispatched. Outside Vercel, capture jobs are held in memory until saved, so a restart can interrupt them. Use one API instance for this setup. Scaling to multiple instances requires shared capture state or sticky routing for polling. Saved reports and the MongoDB analysis retry queue survive restarts.

To test three concurrent submissions, run `npm run test:live -- --concurrent` in Backend with both local servers running. Adding `--hosted` targets the production site and requires the matching database connection for fixture cleanup. This creates a disposable account and consumes real ImageKit and Gemini quota.

## CSS evidence and confidence

New URL captures measure visible text and controls. For opaque sRGB text on solid backgrounds, DesignLens checks the screenshot for matching pixels before calculating contrast. The [WCAG contrast targets](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html) are 4.5:1 for normal text and 3:1 for large text. Complex or unconfirmed backgrounds are skipped. This sampled check cannot establish site-wide compliance.

Confidence describes the supporting evidence. Level 3 is a calculated contrast finding corroborated by the screenshot. Level 2 is a design suggestion based on measured geometry or a visual recommendation matched to a captured element. Level 1 is visual feedback without an element match. These levels are not probabilities. Small text (under 12 px), tight horizontal gaps (under 8 px between compact flex controls), and vertical center offsets (at least 4 px for similar row controls) are design heuristics. One example per rule is shown. CSS declarations are suggestions to test. The overall and category scores are still model assessments.

Original uploads and earlier snapshots lack CSS measurements. Submit the URL again to collect them. Only the selected findings and evidence appear in shared reports.

## Browser audits and private redesign previews

Fresh URL captures include an axe-core scan of the main document, viewport and overflow measurements, and a Lighthouse lab run. Lighthouse uses a separate sandboxed Chrome instance with only captured resources available. The network is replayed, so timings exclude live network latency. Service workers, blocked requests and dynamic content can affect results. Neither accessibility score guarantees compliance. An unavailable engine is marked separately. Uploads and older captures retain visual analysis without new browser checks.

Owners can choose a design direction in a saved report. Generation uses the original image's top section, recommendations and a palette. Set GEMINI_IMAGE_MODEL for the image model. When image quota or availability prevents generation, the text model can return a structured layout concept. The viewer renders only bounded text and predefined styles. Palette, type and CSS are starter suggestions. The last successful preview stays private on the report and is removed with the design. New generations can incur Gemini charges.

## Compare reports

Select two completed reports in History, including across pages. Compare reports opens the older one first. Swap order reverses the comparison. The comparison includes design scores, issue counts, category deltas and Lighthouse scores available on both reports. Each screenshot scrolls independently. Run a fresh capture after updating a website. Re-analyzing a saved screenshot only repeats the assessment.

Findings are matched one-to-one by normalized category, rule or title, and target tag and label. When several targets have the same label the closest positions are paired first. A missing match can reflect changed wording, layout or coverage. The comparison is private and reads each report through the existing owner check. Sharing one report does not share the comparison.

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
| POST | `/auth/register` | Register with account name (username) and password |
| POST | `/auth/login`, `/auth/logout` | Sign in with account name or a previously saved email and password, or revoke the current session and clear its cookie |
| GET | `/auth/getUser` | Current user |
| PATCH | `/auth/profile` | Update account name |
| POST | `/designs/capture` | JSON `{"url":"https://example.com","title":"Home"}` with optional title, device (desktop or mobile), and captureGroup (UUID shared by two device requests) |
| POST | `/designs` | Multipart fields `title` and `screenshot` |
| GET | `/designs`, `/designs/:id` | List owned designs or fetch one |
| DELETE | `/designs/:id` | Delete a design, its asset and all reports |
| POST | `/analysis/:id/preview` | Owner only, accepts style balanced, bold or editorial. Returns the cached preview for the same direction. |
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

### Authentication and comparison check

With both servers running, run `node Backend/scripts/live-compare.js --live` from the root with Backend environment variables loaded, or run `node scripts/live-compare.js --live` from Backend to load its .env file. This uses disposable accounts, synthetic reports, Chrome and the configured MongoDB. It checks session return routes, comparison, isolation between users, logout and independent sessions. It does not call Gemini or ImageKit.

Private requests verify the signed token, expiry, account and session ID. Logout stores the session ID and expiration on the account and prunes expired entries. Other sessions on the same account stay active. Older tokens without a session ID require a new login.

### Design system and interactive fixes

Open a new URL report to explore computed colors, font stacks, weights, line heights, sizes, spacing, top-left radii, shadows and button styles. The sample covers up to 1,500 visible elements among the first 8,000 nodes. Counts represent observed uses in the captured region. Similar sizes and style variations are prompts for review. Export CSS variables, a Tailwind theme extension (.cjs), or JSON design tokens. Composite button styles appear in CSS and JSON.

Choose **Preview this fix** on a supported marker or select changes in **Interactive fix preview**. Switch between original and preview, zoom to actual size, combine changes or reset. The capture browser tests one representative target per measured rule (contrast, small type, flex row spacing and alignment). A site without measured issues may offer an optional text enlargement experiment. Preview generation has a 12-second scheduling budget and 6 MB storage limit per design, so some combinations may be unavailable. The images are private, saved with the design, and deleted with it. Previews do not modify the website or score. Existing URL reports need a new capture. Uploaded screenshots keep their existing visual analysis and AI redesign options.

With local servers running, use `npm.cmd --prefix Backend run test:live -- --studio` to test the browser workflow on Hacker News desktop and mobile and Wikipedia desktop. This uses configured services and removes test records on completion.

### Account names

Registration only stores the account name and password hash. Existing accounts keep their saved email as an alternate login. Before starting the new backend against a database that used the required email field, run `node scripts/optional-email.js` from Backend once (MongoDB 5.0+). It creates a unique sparse email index before removing the old non-sparse email_1 index. It does not rewrite user records.

### Fix tracking and verification

In a private report, use **Fix tracker** to move a finding between Open, In progress, Ready for verification, Resolved manually and Ignored. Only a successful measurement sets Verified fixed. Status is saved per finding on the original report. History summarizes progress. The score and screenshot remain unchanged. Public links do not include tracking.

New URL captures store private fingerprints of the submitted and final addresses plus measured target identities. The full URL is not saved. Capturing the same address again under the same account and device automatically checks ready and previously verified rules. **Verify now** runs just the capture and measurements, without an image upload or Gemini. Enter the exact original address, including any query and path. Verification uses the same capture rate limit as a regular URL scan. No background monitoring runs between captures.

A passing result requires the original measured target (or adjacent pair) to match uniquely, the rule to pass on that target and no remaining failures of that rule in the sample. The supported checks cover contrast, text size, horizontal gaps and control alignment. Missing evidence, a cropped new capture or ambiguous targets require review. Detected failures return to In progress. Screenshot uploads, older captures without fingerprints and AI-only suggestions support manual review. Verification is limited to sampled visible content.

Run `npm.cmd --prefix Backend run test:live -- --tracking` with both servers running. This uses temporary records and live website captures without Gemini. It tests Hacker News on desktop and mobile, plus a controlled previous font-size finding against Wikipedia's live measurements. It also checks conflict handling, privacy and cleanup.

### Code generator and improvement simulator

In a private report, choose changes in the interactive preview or select additional findings under **Improvement simulator**. Each positive gain is the estimate for that fix alone. The combined score is rounded after recalculating all six categories, so the displayed gains may not add up. Measured reports assume each selected check passes across the whole page. The original viewport and axe deductions stay in place. Visual reports remove selected severity deductions before applying the category floor. Older reports with incompatible scores require a fresh analysis for projection. No report or live website is changed.

Preview CSS is available immediately. Choose **Generate AI code** to send up to 12 selected finding descriptions, recommendations and fixed CSS values to Gemini for placement guidance and suggested styles. Returned declarations are validated and cannot override the preview CSS. Copy or download HTML with CSS, React style objects, Tailwind classes or typed Next.js styles. Apply the snippets to existing elements and check the result in your project. Some fixes need manual changes. Changing the selection clears the previous generated output.

Use `npm.cmd --prefix Backend run test:live -- --studio --code` to include generation, projected score, downloads, isolated clipboard and reset checks in the live browser workflow. Use `npm.cmd --prefix Backend run test:live -- --code` for the screenshot workflow including recovery from an injected generation error.

### Repeatable scoring

New reports use the rounded average of six category scores. Each category starts at 100. For URL captures with text metrics, each CSS rule applies once regardless of how many elements repeat. Contrast deducts 25 or 40 accessibility points and 12 or 20 visual design points. Small text deducts 35 typography and 15 UX points. Tight controls deduct 25 UX and 15 layout points. Misalignment deducts 25 consistency and 15 layout points. Available audits deduct 35 layout points for overflow over one pixel, 25 UX points for a missing mobile viewport, and 7 accessibility points per distinct serious or critical non-contrast axe violation up to 35. Performance timing and Gemini suggestions do not affect these scores. A 100 means no deductions on available checks. This is a limited design rubric, not a certification.

For screenshots without text metrics, each visual issue deducts 30, 18 or 9 points for high, medium or low severity in its category, floored at zero. Earlier reports retain their original scores.

Feedback is reused from retained reports for identical image bytes, measured targets, account, device, domain, cropping and feedback version. Each run creates its own report and recalculates scores. Different captures can produce different AI suggestions and examples. Comparisons between measured reports show measured changes by default.

Run `npm.cmd --prefix Backend run test:live -- --consistency` for three fresh captures each of Hacker News and Wikipedia plus an identical-input recheck per capture. Add `--mobile` for mobile. This uses the same services and temporary records as the comparison check below.

### Real website comparisons

With both servers running, use `npm.cmd --prefix Backend run test:live -- --compare` to capture Hacker News and Wikipedia on desktop and mobile, then compare across devices and sites in Chrome. Append `--repeat` to instead check two consecutive Hacker News desktop captures. These checks use the configured database, Gemini and ImageKit. They verify both report orders, screenshot identity and dimensions, score changes, finding totals and mobile layout. Temporary reports and the test account are removed during cleanup.

### Optional live check

With both local servers running, use `npm.cmd --prefix Backend run test:live` from the repository root. This sends a synthetic design through the API on localhost port 5173, creates temporary records in the configured database, uploads to ImageKit, uses Gemini quota and creates and revokes a test link. Use a test database and credentials. The script attempts cleanup in a finally block. Check the cleanup output if interrupted.

Run `npm.cmd --prefix Backend run test:live -- --url` to exercise the same workflow with a live capture of example.com. Run `npm.cmd --prefix Backend run test:live -- --hacker-news` for a denser page and a check that stored marker rectangles correspond to captured elements. Add `--preview` to the single-device live check to exercise image generation, cache reuse and private preview isolation. This consumes additional Gemini quota. Run `npm.cmd --prefix Backend run test:live -- --devices` for a paired Hacker News audit using the local browser, with report switching and share isolation checks. This checks geometry. Review the screenshot to confirm each finding describes its target.

## Deployment and monitoring

1. Deploy Backend first with `npm ci` and `npm start`. Set `NODE_ENV=production`, the four required settings and `CORS_ORIGINS` to comma-separated exact HTTPS frontend origins without trailing slashes. Set `PORT` if your host requires it. The default allowlist retains the original local and Vercel origins for compatibility.
2. Keep `TRUST_PROXY_HOPS=0` for direct connections. On Vercel, signup and login limits use the visitor IP from the platform's overwritten forwarding headers, including IPv6 subnet grouping. Other proxy deployments must verify the number of trusted hops before changing `TRUST_PROXY_HOPS`. The 15-minute limits are 20 logins and 10 registrations per IP, 30 uploads, 6 captures, 6 preview requests and 15 analyses per account. Counters are local to each process and reset on restart. Multiple instances need a shared rate-limit store for a global quota.
3. Leave `DNS_SERVERS` unset for system DNS. To override Gemini fallback order, set `GEMINI_MODELS` to comma-separated model IDs available to the account. The screenshot fetch times out after 30 seconds. Gemini calls share a 150-second budget with a 45-second per-call limit. Temporary failures try healthy fallback models before waiting, honor provider retry delays and use randomized backoff, up to six attempts. SDK retries are disabled to avoid multiplying those attempts. When temporary failures persist, the API returns 202 with Retry-After. The standalone Node server polls MongoDB every 15 seconds while running. It schedules retries after 1, 5 and 15 minutes or longer if the provider requests it. Background runs use at most three model calls each. New work during a provider cooldown is queued immediately. Once retries run out, History offers manual retry with the saved image. Check proxy upload and request-duration limits.
4. Deploy Frontend with `npm ci`, `npm run build` and the `dist` directory. Production defaults to the same-origin `/api` rewrite in [vercel.json](Frontend/vercel.json). Update the destination for a different host or set `VITE_PRODUCTION_API_URL` at build time. Preserve SPA fallback routing for shared URLs. Cross-site cookies can be restricted by browsers.
5. Use `/api/health` for liveness and `/api/ready` for readiness. Readiness returns 503 during shutdown or database unavailability. It does not probe paid providers. Collect JSON logs from stdout and stderr. `LOG_LEVEL` accepts `info` (default), `error` or `silent`. Track request durations, 5xx rates, 429s and provider failures. Configure hosting alerts for sustained failures. Redact shared URLs in upstream access logs.
6. Verify the compound indexes on designs by user and analyses by design, both followed by descending creation time and ID. Mongoose declares these indexes and a sparse unique share-token index. Ensure the deployment allows creation or provision them separately. Check query plans with representative account sizes before scaling.
7. Smoke-test registration, login, upload, retry, history filters, dashboard totals, sharing in a signed-out browser, revocation, deletion and logout with disposable test data. Real analysis uses provider quota.
