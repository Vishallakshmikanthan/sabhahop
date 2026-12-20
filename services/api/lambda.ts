import { Pool } from "pg";
import { SQSClient, SendMessageCommand } from "@aws-sdk/client-sqs";
import { ZodError } from "zod";
import { readAll, writeOrganizerSnapshot } from "../catalogue-store";
import { catalogue } from "./catalogue";
import { postgres, type Store } from "./store";
import { commerce, Fault } from "./commerce";
import {
  handleAuthRoute,
  isCognitoConfigured,
  verifyCognitoToken,
} from "./auth";
import { loadRuntimeConfig } from "./secrets";
import { accept, drain, razorpayClient } from "../worker/razorpay";
import type { Show } from "../../packages/domain/model";

let pool: Pool | null = null;
let store: Store | null = null;
let sqs: SQSClient | null = null;

async function getCommerceRuntime() {
  const cfg = await loadRuntimeConfig();
  if (!cfg.databaseUrl || !cfg.ticketSigningKey) {
    throw new Fault("Booking service is not configured yet.", 503);
  }
  if (!pool) {
    pool = new Pool({
      connectionString: cfg.databaseUrl,
      max: 3,
      idleTimeoutMillis: 10000,
      ssl: { rejectUnauthorized: true },
    });
    store = postgres(pool);
  }
  const rzp =
    cfg.rzpKeyId && cfg.rzpKeySecret
      ? razorpayClient(store!, cfg.rzpKeyId, cfg.rzpKeySecret, cfg.rzpMode)
      : null;

  const engine = commerce(store!, cfg.ticketSigningKey, false, {
    dispatchRefund: rzp
      ? (paymentId, amount, reason, saleId) =>
          rzp.createRefund(paymentId, amount, reason, saleId)
      : undefined,
    onCatalogueDirty: async () => {
      const published = (await engine.dispatch(
        "GET",
        "/published",
        {},
        "",
      )) as Show[];
      await writeOrganizerSnapshot(published);
    },
  });

  return { db: store!, cfg, rzp, engine };
}

async function triggerWorker(kind: string, ref: string) {
  const queueUrl = process.env.WORKER_QUEUE_URL;
  if (!queueUrl) return;
  if (!sqs) sqs = new SQSClient({ region: process.env.AWS_REGION || "ap-south-1" });
  await sqs
    .send(
      new SendMessageCommand({
        QueueUrl: queueUrl,
        MessageBody: JSON.stringify({ kind, ref }),
      }),
    )
    .catch((e) => console.error("SQS enqueue warning:", (e as Error).message));
}

export async function handler(e: {
  requestContext: { http: { method: string } };
  rawPath: string;
  rawQueryString: string;
  headers?: Record<string, string | undefined>;
  body?: string;
  isBase64Encoded?: boolean;
}) {
  const reply = (statusCode: number, value: unknown) => ({
    statusCode,
    headers: {
      "content-type": "application/json",
      "cache-control": "no-store",
    },
    body: JSON.stringify(value),
  });

  try {
    const method = e.requestContext.http.method;
    if (method === "OPTIONS") return reply(204, "");
    const path = e.rawPath;
    const params = new URLSearchParams(e.rawQueryString || "");
    const headers: Record<string, string> = {};
    for (const [k, v] of Object.entries(e.headers || {})) {
      if (v !== undefined) headers[k.toLowerCase()] = v;
    }

    const rawBytes = e.body
      ? Buffer.from(e.body, e.isBase64Encoded ? "base64" : "utf8")
      : Buffer.alloc(0);

    if (rawBytes.length > 64000)
      return reply(413, { error: "Payload too large" });

    // Public runtime capabilities
    if (method === "GET" && path === "/config") {
      const cfg = await loadRuntimeConfig().catch(() => null);
      return reply(200, {
        auth: isCognitoConfigured(),
        booking: !!(cfg?.databaseUrl && cfg?.ticketSigningKey),
        razorpay: !!(cfg?.rzpKeyId && cfg?.rzpKeySecret),
        razorpayMode: cfg?.rzpMode || "test",
      });
    }

    // Public Cognito authentication routes
    if (method === "POST" && path.startsWith("/auth/")) {
      const body = JSON.parse(rawBytes.toString("utf8") || "{}");
      return reply(200, await handleAuthRoute(path, body));
    }
    if (method === "GET" && path === "/auth/me") {
      const user = await verifyCognitoToken(headers["authorization"]);
      if (!user) return reply(401, { error: "Sign in required" });
      return reply(200, { user });
    }

    // Public catalogue & planner (reads DynamoDB snapshots across all sources + organizer events)
    if (
      (method === "GET" &&
        (path === "/events" || /^\/events\/[^/]+$/.test(path))) ||
      (method === "POST" && ["/plans", "/plans/replan"].includes(path))
    ) {
      const body = JSON.parse(rawBytes.toString("utf8") || "{}");
      const result = catalogue(method, path, params, body, await readAll());
      return result ? reply(200, result) : reply(404, { error: "Unavailable" });
    }

    // Real-time inventory lookup (authoritative Neon PostgreSQL, no sign-in needed to view availability)
    if (method === "GET" && /^\/events\/[^/]+\/inventory$/.test(path)) {
      const { engine } = await getCommerceRuntime();
      return reply(200, await engine.dispatch("GET", path, {}, ""));
    }

    // Razorpay signed webhook receiver (verifies raw body HMAC-SHA256, stores durably, drains)
    if (method === "POST" && path === "/payments/razorpay/webhook") {
      const { db, cfg, engine } = await getCommerceRuntime();
      await accept(
        db,
        rawBytes,
        headers["x-razorpay-signature"] || "",
        headers["x-razorpay-event-id"] || "",
        cfg.rzpWebhookSecret,
      );
      await drain(db, engine.capture).catch(() =>
        triggerWorker("WEBHOOK", headers["x-razorpay-event-id"] || ""),
      );
      return reply(200, { accepted: true });
    }

    // All remaining commerce, organizer, door, finance & admin routes require Cognito JWT
    const user = await verifyCognitoToken(headers["authorization"]);
    if (!user) return reply(401, { error: "Sign in required" });

    const body = JSON.parse(rawBytes.toString("utf8") || "{}");
    const { cfg, rzp, engine } = await getCommerceRuntime();
    const org = params.get("org") || headers["x-sabhahop-org"] || "lotus";

    // Create Razorpay Checkout session for a reserved paid order
    if (method === "POST" && path === "/payments/session") {
      if (!rzp) {
        throw new Fault(
          "Razorpay keys are not configured on the server yet. Free RSVP events can be booked now; configure Razorpay keys to enable paid checkout.",
          503,
        );
      }
      return reply(200, await rzp.createSession(String(body.id || ""), user.actor));
    }

    const result = await engine.dispatch(method, path, body, user.actor, org, {
      email: user.email,
      name: user.name,
      admin: user.admin,
      query: params,
    });

    if (path === "/orders" && method === "POST" && result && !Array.isArray(result)) {
      return reply(200, {
        ...result,
        gateway: !!rzp,
        razorpayMode: cfg.rzpMode,
      });
    }

    return result ? reply(200, result) : reply(404, { error: "Unavailable" });
  } catch (err) {
    if (err instanceof Fault) return reply(err.code, { error: err.message });
    if (err instanceof SyntaxError || err instanceof ZodError)
      return reply(400, { error: "Check all fields and times." });
    console.error("API error:", err instanceof Error ? err.message : err);
    return reply(500, { error: "Service temporarily unavailable." });
  }
}
