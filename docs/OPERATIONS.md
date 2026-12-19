# Engineering decisions and pilot checklist

## Catalogue

The public SAM deployment serves a single season. The importer accepts only the fixed Academy HTTPS URL with redirects disabled. It supports conditional requests, bounded retries and response size, rejects malformed or partial programmes, and stores one complete validated snapshot plus one run record in a DynamoDB transaction. A conditional write rejects overlapping imports against an obsolete version. The snapshot for the locally tested season is around 53 KB as JSON. A 350 KB application limit leaves room under the item limit. Read the complete small season and filter by local date, venue and admission in Lambda. Split into versioned pages with an active pointer and date/venue index before adding feeds or exceeding this bound.

The identity combines publisher, date and normalized lead artist. A changed start preserves the ID. Missing old IDs, renamed artists and ambiguous same-day duplicates require manual review. Check the dated source, compare the last good run, confirm with the organizer and implement an explicit identity mapping before accepting a correction. The old snapshot remains visible with a stale indicator on parser failure. Never treat a missing row as a cancellation. The optional PDF source, cross-source review queue and automatic identity remapping are outside this build.

## Planner

Times in the domain are integer minutes on the venue date. Imported events also retain UTC timestamps. A complete plan has at most two events. Buffer is 15 minutes even at the same hall. Estimates are 15 minutes between different halls in a supported area and 25 between supported areas. Unsupported pairs cannot auto-connect. These values need a local review before public reliance. No live routing is claimed. A delay changes the current request only. For a past-date proof use the explicitly simulated API mode in the deployment script. For real planning the API accounts for the current time in India.

## Commerce boundaries

The local sandbox uses a fixed test buyer and owner. The local server and its PostgreSQL database are separate from the SAM public stack. Running it as an internet server would grant strangers owner permissions. Never publish a tunnel to it. The public build exposes discovery and planning with a fictional hall illustration. The booking database never uses a publisher record as stock.

A transaction takes a lock on the event before calculating inventory. Each active sale has an immutable order snapshot with the layout version, named seats or quantity, integer paise, zero demo fees and policy. Booked and unexpired held orders consume capacity. Replays with the same buyer and key return the existing order. A changed amount or occupied seat requires a fresh choice. Only confirmed captures or a zero-price RSVP issue tickets. Duplicate provider references cannot issue more tickets. Late captures enter manual review. Check-in locks a ticket, compares its event and state, then writes a unique admission record. QR values are opaque, derived using a private local signing key and checked against a stored digest. Back up the signing key alongside the private database or prior QR values will be unrecoverable.

Cancel an event in For Organizers to freeze sale, mark unused passes void and queue refund and notification records. Simulated refunds are whole-order only. Scanned passes require separate review. A sandbox owner can mark a simulated refund confirmed. No emails, settlements or transfers are sent. Review the outbox, audit, refund and ledger tables before a rehearsal. Reconciliation compares signed integer amounts to provider references and flags missing matches. It does not calculate fee, tax or transfer liability.

## Test gateway

Default checkout runs entirely locally. There is optional server support for Razorpay test orders, hosted checkout, signed raw webhook ingestion and an inbox consumer. The integration was tested with synthetic signed events only. An actual test account, an isolated HTTPS receiver and provider reconciliation are still required.

1. Create **test mode** credentials in the merchant dashboard. Configure RZP_TEST_ID, RZP_TEST_SECRET and RZP_WEBHOOK_SECRET only in the server process. Restart the sandbox. It rejects non-test key prefixes. Do not put secrets into VITE variables.
2. For an integration rehearsal build a separate restricted staging receiver for POST /payments/razorpay/webhook using the accept function in services/worker/razorpay.ts and the same private test database. Configure payment.captured and refund.processed in the test dashboard. Preserve the original request bytes, event ID and signature. Never point the provider at Vite. See [hosted checkout](https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps/) and [signature validation](https://razorpay.com/docs/webhooks/validate-test/).
3. Check the test account and INR amount before confirming. Browser callbacks only show pending. Refresh My Tickets after server confirmation. For ambiguous creation, stop and reconcile the receipt against the provider before attempting another order. Pending or mismatched events require staff review. Initiate actual test refunds in the merchant dashboard only after confirming the local refund request and balance. Verify the provider event before closing it.
4. Do not mix local simulation and test-provider orders in one database. A fresh local database or a dedicated SANDBOX_DATABASE_URL is required for each environment. Never point this variable at production. There is no supported live-mode switch.

## Before any public pilot

| Owner | Gate |
| --- | --- |
| Organizer | Confirm authority through a known channel, venue rights, advertised assignments, access notes, ticket terms and approval of the first programme. Obtain a measured, approved layout before enabling reserved sales. |
| Product and design | Have a musician review all five instruments. Get Tamil copy reviewed and test both themes on actual phones with screen readers. |
| Engineering | Deploy and test Cognito identity, server-scoped staff invitations, MFA, isolated managed PostgreSQL, secret rotation, TLS, new migrations and restore. Implement durable outbox delivery, retry and dead-letter handling, paid sales windows, rescheduling, provider refund dispatch, settlement reconciliation, support cases and pause controls. |
| Operations | Name the seller and support owner. Prepare cancellation notices, staffed online entry fallback, payment exception queue, data retention policy and a restore drill. Rehearse a free event first. |
| Merchant and advisers | Obtain gateway approval, contracts, refund and dispute responsibility, approved settlement flow, privacy and buyer disclosures, tax and invoice review. Keep marketplace payouts off until separately approved. |

For a database rollback stop the sandbox, preserve the database directory and key together, and restore a consistent matching backup to an isolated environment. For an external PostgreSQL run, use a dedicated empty database and take a snapshot before applying db/001.sql. Restore that snapshot into a new instance, check order and check-in counts and ledger balances, then switch connections. Never drop populated tables to reverse an upgrade.
