<div align="center">

<img src="docs/assets/banner.svg" alt="SabhaHop — Live Margazhi Concert Discovery, Delay Repair & 3D Auditorium Ticketing" width="100%" />

<br/>

[![Live on AWS Amplify](https://img.shields.io/badge/LIVE_APP-AWS_Amplify-FF7037?style=for-the-badge&logo=awsamplify&logoColor=white)](https://main.d1fek6hh19s2qr.amplifyapp.com)
[![Watch Demo on YouTube](https://img.shields.io/badge/DEMO_VIDEO-YouTube_(2:38)-E62117?style=for-the-badge&logo=youtube&logoColor=white)](https://youtu.be/zGsDOgcXptE)
[![Live AWS API](https://img.shields.io/badge/LIVE_API-ap--south--1-FF9900?style=for-the-badge&logo=amazonapigateway&logoColor=white)](https://98c5qzkx5c.execute-api.ap-south-1.amazonaws.com/events?limit=5)
[![AWS Proof](https://img.shields.io/badge/AWS_PROOF-Verified_Runs-232F3E?style=for-the-badge&logo=amazonaws&logoColor=FF9900)](docs/SUBMISSION.md)

<br/>

![React 19](https://img.shields.io/badge/React_19-149ECA?style=flat-square&logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript_5-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Vite 8](https://img.shields.io/badge/Vite_8_PWA-646CFF?style=flat-square&logo=vite&logoColor=white)
![Three.js](https://img.shields.io/badge/Three.js_WebGL-000000?style=flat-square&logo=threedotjs&logoColor=white)
![AWS SAM](https://img.shields.io/badge/AWS_SAM_IaC-FF9900?style=flat-square&logo=amazonaws&logoColor=white)
![AWS Lambda](https://img.shields.io/badge/Lambda_Node_22-FF9900?style=flat-square&logo=awslambda&logoColor=white)
![DynamoDB](https://img.shields.io/badge/DynamoDB_PITR-4053D6?style=flat-square&logo=amazondynamodb&logoColor=white)
![Neon Postgres](https://img.shields.io/badge/Neon_PostgreSQL-00E599?style=flat-square&logo=postgresql&logoColor=black)
![Playwright](https://img.shields.io/badge/Playwright_E2E-2EAD33?style=flat-square&logo=playwright&logoColor=white)
![Tests](https://img.shields.io/badge/Unit_Tests-22%2F22_Passing-5BE3A8?style=flat-square)

<br/>

**Chennai's December Margazhi music season, engineered for live schedules, real-time delay repair, 3D eye-level auditorium sightlines, and organizer ticketing.**

[Watch 2:38 Demo](#-watch-the-238-live-demo) · [Animated Showcase](#-live-animated-walkthroughs) · [Screenshots](#-product-gallery) · [Architecture](#-tech-stack--architecture) · [AWS Infrastructure](#-how-we-used-aws-ap-south-1) · [Run Locally](#-run-locally)

</div>

<p align="center"><img src="docs/assets/divider.svg" width="100%" alt="" /></p>

## Why SabhaHop?

Every December, Chennai's **Margazhi season** brings hundreds of Carnatic kutcheris across historic sabhas — yet concertgoers (rasikas) still juggle scattered web tables, printed booklets, and PDF schedules. Planning a two-concert afternoon is brittle: a single 30-minute delay on an early recital can silently wipe out the travel or seating buffer before a must-see evening performance.

**SabhaHop** unifies **live multi-sabha concert discovery**, **deterministic itinerary delay-repair**, and **end-to-end auditorium ticketing** in one fast, accessible Progressive Web App:

| Pillar | What SabhaHop Delivers |
| --- | --- |
| **Scroll-Synced Theatrical Entry** | Full-viewport crimson velvet curtains part in sync with user scroll to unveil an interactive **Three.js 3D Saraswati Veena** before opening **184 live concerts**. |
| **Multi-Sabha Live Ingestion** | Conditional-fetch AWS Lambda connectors parse **The Music Academy** (HTML) and **Mylapore Fine Arts Club** (PDF) schedules directly into DynamoDB — zero manual seeding, full source attribution & IST timestamps. |
| **Deterministic Delay Repair** | Pin your favourite recital, budget venue transfer time + a **15-minute arrival buffer**, simulate a 30-minute delay, and receive a valid replacement — or an honest **`Open slot`** when no second show fits. |
| **Custom Organizer Seating & 3D Sightlines** | Sabhas configure custom floor, orchestra, and balcony layouts in a live builder; buyers pick seats on an accessible **2D hall map / keyboard list**, preview **3D eye-level stage sightlines side by side**, and book with atomic PostgreSQL locks + HMAC-signed **QR door passes**. |

<p align="center"><img src="docs/assets/divider.svg" width="100%" alt="" /></p>

## 🎬 Watch the 2:38 Live Demo

<div align="center">

<a href="https://youtu.be/zGsDOgcXptE" target="_blank">
  <img src="docs/assets/demo-video-poster.jpg" alt="Watch the 2:38 SabhaHop Live Demo on YouTube" width="92%" />
</a>

**Click above to watch on YouTube:** [`https://youtu.be/zGsDOgcXptE`](https://youtu.be/zGsDOgcXptE)

</div>

| Timestamp | Chapter | Highlights |
| :---: | --- | --- |
| [`0:00`](https://youtu.be/zGsDOgcXptE?t=0) | **About SabhaHop & Scroll-Synced Hero** | Live AWS Amplify site, curtains parting to reveal the 3D Saraswati Veena & 184 live concerts |
| [`0:22`](https://youtu.be/zGsDOgcXptE?t=22) | **Live Discovery & Delay Repair** | Sat Dec 26 across Music Academy & MFAC → pin Dr. Jayanthi Kumaresh → +30 min delay repair → honest Open slot |
| [`0:54`](https://youtu.be/zGsDOgcXptE?t=54) | **Seating Builder, 3D Sightlines & QR** | Organizer seating plan presets, accessible 2D map, 3D eye-level Veena stage compare (`B6` vs `H12`) & QR pass |
| [`1:16`](https://youtu.be/zGsDOgcXptE?t=76) | **Tech Stack & Architecture** | React 19 + Three.js PWA, shared TypeScript domain engine, DynamoDB + 20-table Neon PostgreSQL |
| [`1:44`](https://youtu.be/zGsDOgcXptE?t=104) | **How We Used AWS (`ap-south-1`)** | AWS SAM IaC, Amplify, HTTP API Gateway, 3× Node 22 Lambdas, Cognito, SQS/DLQ, SSM, CloudWatch & verified Run IDs |
| [`2:18`](https://youtu.be/zGsDOgcXptE?t=138) | **Learning, Growth & Closing** | Real cloud & concurrency lessons (CORS preflight, `SELECT FOR UPDATE`, Playwright CSS catches) |

<p align="center"><img src="docs/assets/divider.svg" width="100%" alt="" /></p>

## ✨ Live Animated Walkthroughs

> Every animation below is captured directly from the live SabhaHop web application — no mockups or AI-generated footage.

<div align="center">

### 1 · Scroll-Synced Curtain & 3D Saraswati Veena Reveal
<img src="docs/assets/hero-curtain-demo.gif" alt="Scroll-synced velvet curtains parting to reveal the 3D Saraswati Veena and SabhaHop brand" width="88%" />

<br/>

<table>
  <tr>
    <td align="center" width="50%">
      <strong>2 · Live AWS Delay Repair (Dec 26)</strong><br/><br/>
      <img src="docs/assets/delay-repair-demo.gif" alt="Simulating a 30-minute delay on Dec 26 swaps in R.Sai Vignesh while keeping Dr. Jayanthi Kumaresh pinned" width="100%" /><br/>
      <sub>Pin protected · 15-min arrival buffer · instant replacement or honest Open slot</sub>
    </td>
    <td align="center" width="50%">
      <strong>3 · 3D Eye-Level Stage Sightlines & Compare</strong><br/><br/>
      <img src="docs/assets/sightlines-3d-demo.gif" alt="Interactive Three.js 3D eye-level auditorium stage view comparing seats B6 and H12 side by side" width="100%" /><br/>
      <sub>Real Three.js WebGL camera positioned at exact seat geometry (distance, angle &amp; elevation)</sub>
    </td>
  </tr>
</table>

</div>

<p align="center"><img src="docs/assets/divider.svg" width="100%" alt="" /></p>

## 🖼️ Product Gallery

<table>
  <tr>
    <td align="center" width="50%">
      <img src="docs/assets/hero-curtain.jpg" alt="Closed crimson-gold velvet curtains with Scroll to proceed cue" width="100%" /><br/>
      <strong>Theatrical Entrance</strong> — Closed crimson velvet curtains with Tamil sub-branding &amp; scroll prompt
    </td>
    <td align="center" width="50%">
      <img src="docs/assets/explore-live.jpg" alt="Live Amplify catalogue showing 184 concerts and AWS Lambda sync run badge" width="100%" /><br/>
      <strong>184 Live Margazhi Concerts</strong> — Music Academy &amp; MFAC with live AWS Lambda sync run badge
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/assets/delay-repair.jpg" alt="Repaired Dec 26 itinerary replacing delayed slot with R.Sai Vignesh while keeping Dr. Jayanthi Kumaresh pinned" width="100%" /><br/>
      <strong>Deterministic Delay Repair</strong> — <code>R.Sai Vignesh</code> replaces delayed slot; pin stays protected
    </td>
    <td align="center" width="50%">
      <img src="docs/assets/open-slot.jpg" alt="Narrow window delay simulation showing honest Open slot" width="100%" /><br/>
      <strong>Honest "Open Slot" Invariant</strong> — Never fabricates an impossible transfer window
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/assets/seating-builder.jpg" alt="Organizer Auditorium Seating Plan Builder with Chamber, Classic, and Grand + Balcony presets" width="100%" /><br/>
      <strong>Organizer Seating Plan Builder</strong> — Visual &amp; JSON tiers, aisles, wheelchair rows &amp; elevations
    </td>
    <td align="center" width="50%">
      <img src="docs/assets/sightlines-3d.jpg" alt="Side-by-side 3D eye-level auditorium sightline comparison between B6 and H12" width="100%" /><br/>
      <strong>Side-by-Side 3D Sightlines</strong> — Compare front-row <code>B6</code> vs rear <code>H12</code> before holding seats
    </td>
  </tr>
</table>

<p align="center"><img src="docs/assets/divider.svg" width="100%" alt="" /></p>

## 🏗️ Tech Stack & Architecture

<div align="center">
  <img src="docs/assets/architecture.jpg" alt="SabhaHop 3-Layer Tech Stack and Hybrid Serverless Architecture" width="96%" />
</div>

### End-to-End Cloud & Data Architecture

```mermaid
flowchart TB
    subgraph Client["Client PWA · AWS Amplify Hosting"]
        UI["React 19 + TypeScript + Vite 8\nLuxury Typography · WCAG AA"]
        WebGL["Lazy Three.js WebGL\n3D Veena Hero & Eye-Level Sightlines"]
        DomainC["Shared Domain Core\npackages/domain (planner · seating)"]
    end

    subgraph AWS["AWS Serverless Production Stack · ap-south-1 (AWS SAM)"]
        APIGW["Amazon API Gateway\nHTTP API · Explicit GET/POST/PATCH · Single-Origin CORS"]
        Cognito["Amazon Cognito\nUser Pool JWT Auth & Organizer Roles"]
        ReadApi["AWS Lambda · ReadApi (Node 22)\nCatalogue · /plans · /plans/replan · Commerce · Webhooks"]
        Importer["AWS Lambda · Importer (Node 22)\nConditional ETag Fetch · Academy HTML & MFAC PDF"]
        Worker["AWS Lambda · Worker (Node 22)\nOutbox Dispatch · Hold Expiry · Reconciliation"]
        SQS["Amazon SQS + DLQ\n5-Retry Dead-Letter Policy"]
        EB["Amazon EventBridge\n5-Min Maintenance & Schedule"]
        SSM["AWS SSM Parameter Store\nSecureString Secrets"]
        CW["Amazon CloudWatch\nStructured Logs & ImportErrors Alarm"]
        DDB[("Amazon DynamoDB\nPAY_PER_REQUEST + PITR\nAtomic TransactWriteItems Snapshots")]
    end

    subgraph Commerce["Transactional Commerce & Payments"]
        Neon[("Neon Serverless PostgreSQL\n20 Normalized Tables\nSELECT FOR UPDATE Seat Locks")]
        RZP["Razorpay Hosted Checkout\nSigned Webhooks & Capture"]
    end

    UI --> APIGW
    UI -.-> WebGL
    UI -.-> DomainC
    UI <--> Cognito
    APIGW --> ReadApi
    ReadApi --> DDB
    ReadApi --> Neon
    ReadApi --> SQS
    ReadApi <--> RZP
    ReadApi -.-> SSM
    SQS --> Worker
    EB --> Worker
    EB -.-> Importer
    Importer --> DDB
    Worker --> Neon
    ReadApi -.-> CW
    Importer -.-> CW
    Worker -.-> CW
```

### Deterministic Delay-Repair Engine (`packages/domain/planner.ts`)

```mermaid
flowchart LR
    A["Saved & Pinned Shows\n+ Time Window (From..Until)"] --> B["Build 2-Concert Plan\nExplicit Transfer + 15m Buffer"]
    B --> C{"Simulate +30m\nDelay on Leg 1"}
    C --> D["Re-evaluate Gap\nBefore Pinned Concert"]
    D -->|Buffer >= 15 min| E["Keep Original Pair"]
    D -->|Buffer Broken| F["Scan Same-Day Confirmed Shows\nRespecting Pin & Window"]
    F -->|Feasible Match Found| G["Swap In Optimal Replacement\ne.g. R.Sai Vignesh -> Dr. Jayanthi Kumaresh"]
    F -->|No Feasible Match| H["Honest Open Slot\nPin Protected · Zero Hallucinated Fits"]
```

<p align="center"><img src="docs/assets/divider.svg" width="100%" alt="" /></p>

## ☁️ How We Used AWS (`ap-south-1`)

<div align="center">
  <img src="docs/assets/aws-proof.jpg" alt="AWS SAM ap-south-1 Topology and Verified Live Lambda RequestId Telemetry" width="96%" />
</div>

All AWS infrastructure is version-controlled as code in [`infra/template.yaml`](infra/template.yaml) using **AWS SAM** and **AWS SDK for JavaScript v3**:

| AWS Service | Role in SabhaHop |
| --- | --- |
| **AWS Amplify Hosting** | Global HTTPS CDN & SPA routing for [`main.d1fek6hh19s2qr.amplifyapp.com`](https://main.d1fek6hh19s2qr.amplifyapp.com) |
| **Amazon API Gateway (HTTP API)** | Rate-limited `GET` / `POST` / `PATCH` endpoints (`25 rps`, burst `50`) with strict single-origin CORS & native `OPTIONS` preflight |
| **AWS Lambda (`ReadApi`, `Importer`, `Worker`)** | Three Node.js 22 functions separating public read/planning/commerce, conditional schedule ingestion, and async background jobs |
| **Amazon DynamoDB** | `PAY_PER_REQUEST` + **Point-in-Time Recovery (PITR)** storing atomic season snapshots (`TransactWriteItems`) keyed by `run#<awsRequestId>` |
| **Amazon Cognito** | Managed User Pool (`ap-south-1_mL1mcc08P`) for buyer & organizer sign-up, email verification, and JWT session validation |
| **Amazon SQS + DLQ** | Durable outbox queue with 5-retry redrive into a 14-day Dead-Letter Queue |
| **Amazon EventBridge Scheduler** | 5-minute recurring maintenance trigger for hold expiration & payment reconciliation |
| **AWS SSM Parameter Store** | Encrypted `SecureString` storage for Neon PostgreSQL connection URL, HMAC QR signing key, and Razorpay secrets |
| **Amazon CloudWatch** | Structured execution telemetry, verifiable Lambda `RequestId` audit trails, and `ImportErrors` alarm |
| **Amazon Polly** | Generative neural narration powering our 2:38 demo video |

### Verified Live AWS Proof (`sabhahop-staging`)

| Verification Check | Verified Live Result |
| --- | --- |
| Fresh empty stack read-back (`GET /events`) | `total: 0` *(zero manually seeded rows)* |
| Lambda `Importer` Run #1 (`awsRequestId`) | `efca1f47-4b13-4a17-b3f9-879fd7eb6a5f` → **86** Music Academy concerts written |
| Lambda `Importer` Run #2 (Idempotency) | `cdce438b-ca28-4a03-954e-0141fd2300a8` → **86** concerts · **0 duplicates** · identical deterministic IDs |
| Multi-Source Ingestion Run | `ffe1fe11-ae4b-4dcb-9af8-aa5862a69ca5` → **184** live concerts (`86` Academy + `96` MFAC + verified organizer shows) |
| Dec 26 Plan + `+30 min` Delay Repair | `Anahita & Apoorva` → replaced by **`R.Sai Vignesh`** (`11:45–13:15`) while **`Dr. Jayanthi Kumaresh`** stays pinned |
| Dec 26 Narrow Window (`13:30–18:30`) | Honest **`Open slot`** with **`Dr. Jayanthi Kumaresh`** preserved |

> Full proof notes and compliance checklist live in [`docs/SUBMISSION.md`](docs/SUBMISSION.md).

<p align="center"><img src="docs/assets/divider.svg" width="100%" alt="" /></p>

## 🏛️ Built for Sabhas & Organizers

SabhaHop is architected to onboard real Chennai sabhas directly into online reserved ticketing:
- **Zero-Code Auditorium Seating Builder:** Create custom floor, orchestra, and balcony sections with aisles, accessible wheelchair rows, tier pricing, and elevation geometry — or paste JSON/text layouts directly.
- **3D Sightline Conversion:** Rasikas preview the exact stage view from their seat before booking, reducing seat hesitation and lifting front/balcony tier bookings.
- **Concurrency-Safe Inventory:** Row-level PostgreSQL `SELECT FOR UPDATE` holds prevent double-booked seats during peak Margazhi opening rushes.
- **Instant QR Door Check-In:** HMAC-SHA256 signed QR passes with camera scanner, duplicate-scan rejection, and manual code fallback for offline gates.

<p align="center"><img src="docs/assets/divider.svg" width="100%" alt="" /></p>

## 📂 Repository Map

| Directory | Responsibility |
| --- | --- |
| [`apps/web`](apps/web) | React 19 PWA, scroll-synced 3D Veena hero, Explore, Planner, 2D/3D Hall & Sightlines, Organizer Seating Plan Builder, Fontsource typography |
| [`packages/domain`](packages/domain) | Shared TypeScript data contracts, deterministic planner/repair engine (`planner.ts`), and custom auditorium seating compiler (`seating.ts`) |
| [`services/importer`](services/importer) | Conditional-fetch HTML & PDF connectors (The Music Academy & Mylapore Fine Arts Club), schema validation & stale-snapshot protection |
| [`services/api`](services/api) | AWS Lambda `ReadApi` + local dev server, Cognito JWT auth, transactional Neon/PGlite seat holds, Razorpay checkout/webhooks & QR door scanner |
| [`services/worker`](services/worker) | SQS/EventBridge background worker, replay-safe payment reconciliation & hold expiry |
| [`db`](db) | 20-table PostgreSQL schema (`schema.sql`) supporting both Neon serverless Postgres and embedded PGlite |
| [`infra`](infra) | AWS SAM IaC template (`template.yaml`), guarded deployment script (`deploy.ps1`), and SSM secret helper (`set-razorpay.ps1`) |
| [`art`](art) | Reproducible Blender 5.2 studio assets for the stage, Saraswati Veena, mridangam, ghatam, tambura, violin, and 3D auditorium |
| [`tests`](tests) | 22 Vitest unit tests + 5 multi-viewport Playwright E2E suites (`1440` / `768` / `390 px`, fallback, visual & walkthrough) |

<p align="center"><img src="docs/assets/divider.svg" width="100%" alt="" /></p>

## 🚀 Run Locally

Requires **Node.js 22/24** and **npm**. From the repository root:

```powershell
npm ci
npm run dev
```

Open **`http://127.0.0.1:5198`**. The local server boots both Vite and an isolated embedded PostgreSQL (PGlite) sandbox with a fresh ticket signing key inside the gitignored `.local/` directory:

- **Plan & Repair:** Pick Dec 19 (or switch to live published schedules), save an afternoon recital, protect a 4 PM concert in **My Plan**, and click **Simulate 30-minute delay** to inspect deterministic repair and **Open slot** behaviour.
- **Seats & 3D Sightlines:** Open **Seat preview**, toggle between **Map**, keyboard **Seat list**, and **3D view**, click **Compare seats**, and complete a sandbox hold to generate a signed **QR pass**.
- **Organizer Portal & Door Scanner:** Open **For Organizers**, switch Admission to **Reserved** to test the **Auditorium seating plan** builder, publish a sandbox show, and test duplicate QR check-in rejection.

> See [`docs/SETUP.md`](docs/SETUP.md), [`docs/OPERATIONS.md`](docs/OPERATIONS.md), and [`docs/DEMO.md`](docs/DEMO.md) for AWS deployment and operational guidelines.

<p align="center"><img src="docs/assets/divider.svg" width="100%" alt="" /></p>

## ✅ Verification & Quality Gates

```powershell
npm run check                                                   # TypeScript strict check
npm run lint                                                    # ESLint across apps, services, packages, tests
npm test                                                        # 22/22 unit, domain, commerce & payment tests
npm run build                                                   # Production web + Lambda esbuild bundles
sam validate --lint -t infra/template.yaml --region ap-south-1  # AWS SAM template lint
```

With `npm run dev` running in another terminal (Google Chrome installed):

```powershell
$env:URL='http://127.0.0.1:5198'
node tests/visual.mjs
node tests/discovery.mjs
node tests/browser.mjs
node tests/fallback.mjs
node tests/review.mjs
```

Browser suites verify zero horizontal overflow at `1440 / 768 / 390 px`, reduced-motion fallbacks, keyboard seat selection without WebGL, dark/light themes, RSVP/General/Reserved checkout, and duplicate door scan protection.

<p align="center"><img src="docs/assets/divider.svg" width="100%" alt="" /></p>

## 🙏 Credits & Attribution

- **Project Ownership & Engineering:** Designed, architected, and shipped by **Vishal Lakshmikanthan** with assistance from **Google Antigravity** and **OpenAI Codex** for implementation, automated verification, AWS deployment checks, and Blender scripting.
- **3D Artwork & Typography:** Original Blender Cycles stage & instrument renders ([`art/README.md`](art/README.md)); Lucide UI icons; SIL OFL Fontsource web fonts (`Cinzel`, `Cormorant Garamond`, `Playfair Display`, `Instrument Serif`, `DM Sans`, `Noto Sans Tamil` — see [`apps/web/public/licenses.txt`](apps/web/public/licenses.txt)).
- **Schedule Attribution:** Public factual concert schedules remain attributed and linked directly to [The Music Academy](https://musicacademymadras.in/100th-annual-concerts-2026/) and **Mylapore Fine Arts Club**. No publisher HTML, artist photos, or audio recordings ship inside this repository.

<div align="center">
  <br/>
  <sub>Built for <strong>WeMakeDevs × AWS Builder Center · Winter Hacks</strong> · Chennai Margazhi Season</sub>
</div>
