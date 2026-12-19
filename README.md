# SabhaHop

A Margazhi concert planner for Chennai. Build a two-show day, protect a favourite and see what changes when a concert runs late.

**Live AWS deployment (Winter Hacks):** [SabhaHop on AWS Amplify](https://main.d1fek6hh19s2qr.amplifyapp.com) · [Public API (`GET /events`)](https://98c5qzkx5c.execute-api.ap-south-1.amazonaws.com/events?limit=5) · [Submission write-up & AWS proof](docs/SUBMISSION.md)

## Run locally

Use Node 24 and npm. From the repository root run these commands.

```powershell
npm ci
npm run dev
```

Open [SabhaHop](http://127.0.0.1:5198). The local app starts in **Demo programme** with fictional venues, artists and one shared test identity. It creates an embedded PostgreSQL database and a random ticket signing key in the ignored `.local` directory. Keep this development server on loopback. The sandbox deliberately gives the same visitor buyer and organizer privileges. Use synthetic data only.

* **Plan** — Select December 19 and save the 1.30 pm concert. In My Plan protect the 4 pm concert, build the itinerary and simulate a delay. The 11.45 am show fits instead. Set From to 1.30 pm and repeat to see an open slot.
* **Seats** — Try Seat preview. Choose a seat, compare the 3D view and return to the map. The list offers keyboard selection without WebGL. Confirm a hold, test a failure and retry. My Tickets shows the QR after server confirmation.
* **Door** — Copy the manual entry code under the QR. Open For Organizers and select the exact date and artist. Scan or paste the code twice. Try cancellation on a separate unused pass, then confirm the sandbox refund in the organizer dashboard.
* **Publish** — Save a new RSVP draft, submit for review and publish as the sandbox owner. Its date must match the Explore ribbon. Only sandbox events can be booked locally.
* **Published schedules** — Use the Demo programme switch beside Filters. This catalogue starts empty. Follow [the deployment guide](docs/SETUP.md) for permission, import, hosting and proof. The public build omits the local operations routes. It keeps an explicitly illustrative seat preview.

## Verification

```powershell
npm run check
npm run lint
npm test
npm run build
sam validate --lint -t infra/template.yaml --region ap-south-1
```

With the dev server running, Google Chrome installed and a fresh sandbox, run the following in another terminal. Browser tests create fictional orders and one test event. The walkthrough also requires an FFmpeg executable with libx264 on PATH or in the FFMPEG environment variable.

```powershell
$env:URL='http://127.0.0.1:5198'
node tests/visual.mjs
node tests/discovery.mjs
node tests/browser.mjs
node tests/fallback.mjs
node tests/review.mjs
node tests/walkthrough.mjs
```

The review script writes screenshots to `.local/review/` and the walkthrough records a silent `SabhaHop.mp4` in the same directory. Set `FFMPEG` to the absolute executable path if the encoder on PATH lacks libx264. The default port for journey tests is 5198. Set `SANDBOX_PORT` when running a separate local test instance. The discovery test expects an empty published catalogue and intercepts later feed responses in Chrome.

The browser checks cover 390, 768 and 1440 px, reduced motion, keyboard selection, both themes, optional 3D, RSVP and duplicate scans. The PostgreSQL suite defaults to PGlite. CI passes TEST_DATABASE_URL for an independent PostgreSQL service with pooled connections. Use a new disposable database for each run. The tests create schemas and insert test organizations.

## Architecture

| Area | Responsibility |
| --- | --- |
| apps/web | React, typed booking and planning views, lazy Three.js, locally bundled fonts and PWA manifest |
| packages/domain | Time and seat contracts, deterministic itinerary ranking and repair |
| services/importer | Fixed Academy URL, bounded conditional fetch, HTML validation and version diff |
| services/api | Public API, local runtime, transactional holds, staff scope, QR verification and cancellation |
| services/worker | Test provider order creation, signed event inbox, replay-safe capture and report comparison |
| db | PostgreSQL schema for the isolated sandbox and CI |
| infra | SAM resources, guarded proof script and hosting configuration at the repository root |
| art | Reproducible Blender 5.2 studio for the stage, instruments and hall |

Read [decisions and operating limits](docs/OPERATIONS.md) and [the demo script](docs/DEMO.md) before presenting the project.

## Credits

The design and engineering briefs came from the project owner. OpenAI Codex and Google Antigravity assisted with implementation, verification, AWS deployment checks, tests and Blender scripting. The posters use original Blender Cycles artwork. The stage and gallery load compressed versions of the same instrument models on demand. See the [asset sources, rendering notes and regeneration steps](art/README.md).

The website bundles DM Sans, Instrument Serif and Noto Sans Tamil via Fontsource under the SIL Open Font License. Lucide supplies interface icons. See [third-party notices](apps/web/public/licenses.txt). The [Music Academy programme](https://musicacademymadras.in/100th-annual-concerts-2026/) remains the publisher's source. No publisher HTML, artist photos, recordings or sales inventory ship with this repository.
