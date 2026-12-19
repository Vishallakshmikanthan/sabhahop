# SabhaHop — Winter Hacks Submission

**WeMakeDevs × AWS Builder Center · Winter Hacks (December 17–20, 2026)**

## Links

- **Live Web App (AWS Amplify Hosting):** https://main.d1fek6hh19s2qr.amplifyapp.com
- **Public API (AWS API Gateway + Lambda + DynamoDB, `ap-south-1`):** https://98c5qzkx5c.execute-api.ap-south-1.amazonaws.com
- **Public Repository:** https://github.com/Vishallakshmikanthan/sabhahop
- **Demo Video (< 3 min):** *(Record using the cue sheet below and paste the public/unlisted YouTube URL into the submission form.)*

## Problem & Solution

During Chennai's December Margazhi music season, concertgoers juggle separate printed schedules and web tables across sabhas. Planning a two-concert day is brittle: a 30-minute delay on an afternoon concert can silently erase the seating or travel buffer before a favourite performance.

**SabhaHop** imports published Margazhi concert schedules into AWS DynamoDB via an AWS Lambda connector (no manually seeded public catalogue) and pairs editorial concert discovery with a deterministic itinerary planner:

1. **Discover** published concerts by date, sabha, neighbourhood, musical form, and admission, with source attribution, last-checked IST timestamp, and direct organizer website links.
2. **Plan & pin** a two-concert day within a time window with explicit venue transfer estimates and a 15-minute arrival buffer; concerts without confirmed end times stay visible for browsing and are excluded from automatic plans.
3. **Simulate & repair** a 30-minute delay on the first concert: SabhaHop keeps the pinned performance protected, surfaces a feasible replacement when one exists, or shows an honest **Open slot** when nothing fits.
4. **Illustrative 3D hall preview** (clearly labelled *Demo only*, with live payments disabled) lets visitors compare sightlines from an accessible 2D map, keyboard seat list, and lazy-loaded Three.js stage camera.

## AWS Architecture

Infrastructure is defined in [infra/template.yaml](../infra/template.yaml) and deployed to `ap-south-1` (Mumbai) via AWS SAM:

- **AWS Amplify Hosting** (`d1fek6hh19s2qr`) — serves the responsive React + TypeScript PWA (`apps/web`).
- **Amazon API Gateway (HTTP API)** — rate-limited public endpoints (`GET /events`, `GET /events/{id}`, `POST /plans`, `POST /plans/replan`) with strict single-origin CORS.
- **AWS Lambda (`ReadApi`, Node.js 22)** — serves filtered/paginated concerts and runs deterministic planning and delay repair.
- **AWS Lambda (`Importer`, Node.js 22)** — bounded conditional HTTP fetch (`ETag`/`Last-Modified`, redirects disabled, retry/backoff), HTML validation, stable deterministic IDs, and stale-snapshot preservation on failure.
- **Amazon DynamoDB (`Catalogue`, PAY_PER_REQUEST + PITR)** — stores validated season snapshots and per-run metadata (`run#<awsRequestId>`) atomically via `TransactWriteItems` with optimistic concurrency.
- **Amazon EventBridge Scheduler + Amazon CloudWatch Alarm (`ImportErrors`)** — scheduled refresh support (off during manual proof) and Lambda error alerting.

## Verified AWS Proof (`ap-south-1`, stack `sabhahop-staging`)

| Check | Verified Result |
| --- | --- |
| Fresh empty stack read-back (`GET /events`) | `total: 0` (`Before import 0`) |
| Lambda Import Run #1 (`awsRequestId`) | `efca1f47-4b13-4a17-b3f9-879fd7eb6a5f` → `86` real concerts written to DynamoDB |
| Lambda Import Run #2 (`awsRequestId`) | `cdce438b-ca28-4a03-954e-0141fd2300a8` → `86` concerts, zero duplicates, identical IDs |
| Dec 26 initial plan (11:00–18:30, pin Jayanthi Kumaresh) | `Anahita & Apoorva` (1:30–3:30 PM) → `Dr. Jayanthi Kumaresh` (4:00–6:30 PM) |
| Dec 26 +30 min delay repair (`POST /plans/replan`) | `R.Sai Vignesh` (11:45 AM–1:15 PM) → `Dr. Jayanthi Kumaresh` (4:00–6:30 PM, pinned) |
| Dec 26 no-fit variant (13:30–18:30, +30 min delay) | `Open slot` + `Dr. Jayanthi Kumaresh` (4:00–6:30 PM, pinned) |
| Signed-out live browser E2E (`https://main.d1fek6hh19s2qr.amplifyapp.com`) | Verified live run ID badge, Dec 26 repair, no-fit state, disabled payments, zero overflow at 1440 / 768 / 390 px |

## 2:30 Demo Video Cue Sheet

Use [DEMO.md](DEMO.md) alongside the live AWS links above:

- **0:00–0:20 — Problem:** Open `https://main.d1fek6hh19s2qr.amplifyapp.com` (signed out) on Explore; explain juggling Margazhi schedules and delays.
- **0:20–0:55 — AWS Proof:** Show `Before import 0` → `efca1f47-4b13-4a17-b3f9-879fd7eb6a5f` (86 events) → `cdce438b-ca28-4a03-954e-0141fd2300a8` (idempotent 86 events) and the matching `AWS Lambda sync run` badge on the live site.
- **0:55–1:25 — Plan & Pin:** Pick **Sat, 26 Dec**, save **Anahita & Apoorva**, click **Plan this day**, pin **Dr. Jayanthi Kumaresh**, build the 11:00–18:30 itinerary.
- **1:25–2:05 — Delay & Repair + No-Fit:** Click **Simulate 30-minute delay** to show **R.Sai Vignesh** replacing the delayed slot while **Dr. Jayanthi Kumaresh** stays pinned; then reset, set **From** to `13:30`, and simulate again to show the honest **Open slot**.
- **2:05–2:30 — CloudWatch & Close:** Show the matching `RequestId` in CloudWatch Logs (`/aws/lambda/sabhahop-staging-Importer-d1YGJe1Plf3n`), optionally flash the clearly labelled illustrative 3D Seat preview, and close.

## Credits & Disclosure

- **AI coding tools used:** OpenAI Codex and Google Antigravity (implementation, testing, AWS deployment checks, and Blender scripting).
- **Artwork & fonts:** Original Blender Cycles instrument renders (see [art/README.md](../art/README.md)), Lucide icons, and SIL OFL fonts via Fontsource (`DM Sans`, `Instrument Serif`, `Noto Sans Tamil`; see [licenses.txt](../apps/web/public/licenses.txt)).
- **Source data:** Public factual programme schedule attributed and linked directly to [The Music Academy](https://musicacademymadras.in/100th-annual-concerts-2026/). No publisher HTML, artist photos, or live payments ship in this build.

## Final Pre-Submit Checklist

- [x] Public GitHub repository pushed and tagged (`winter-hacks-2026`)
- [x] Clean repo check (no secrets, credentials, or `.local/` files committed)
- [x] Live AWS SAM backend + Amplify Hosting verified signed out
- [x] AI coding tools and third-party licenses credited
- [ ] Record and upload <3 min public/unlisted YouTube demo video
- [ ] Verify student eligibility and submit on the Winter Hacks form before **midnight IST, Sunday Dec 20, 2026**
