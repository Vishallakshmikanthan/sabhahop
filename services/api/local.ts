import { PGlite } from "@electric-sql/pglite";
import { Pool } from "pg";
import { createServer } from "vite";
import { mkdirSync, existsSync, writeFileSync, readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { embedded, postgres, migrate } from "./store";
import { commerce, expire, Fault } from "./commerce";
import { demo } from "../../apps/web/demo";
import { read } from "../importer/local";
import { catalogue } from "./catalogue";
import { ZodError } from "zod";
import { testGateway, accept, drain } from "../worker/razorpay";
mkdirSync(".local", { recursive: true });
if (!existsSync(".local/signing"))
  writeFileSync(".local/signing", randomBytes(32).toString("hex"), {
    flag: "wx",
  });
const pool = process.env.SANDBOX_DATABASE_URL
  ? new Pool({ connectionString: process.env.SANDBOX_DATABASE_URL, max: 4 })
  : null;
if (pool) await migrate(pool);
const db = pool
  ? postgres(pool)
  : await embedded(new PGlite(".local/postgres"));
const gateway = process.env.RZP_TEST_ID
  ? testGateway(db, process.env.RZP_TEST_ID, process.env.RZP_TEST_SECRET || "")
  : null;
const { dispatch, capture } = commerce(
  db,
  readFileSync(".local/signing", "utf8"),
  true,
);
await db(async (q) => {
  await q(
    "insert into organization values('lotus','Lotus Sabha · Sandbox',true,true) on conflict do nothing",
  );
  await q(
    "insert into membership values('visitor','lotus','owner') on conflict do nothing",
  );
  for (const e of demo)
    await q(
      "insert into performance(id,org,data,capacity,state) values($1,'lotus',$2,96,'PUBLISHED') on conflict do nothing",
      [
        e.id,
        JSON.stringify({
          ...e,
          layout: e.mode === "Reserved" ? "lotus-1" : null,
        }),
      ],
    );
  await expire(q);
});
if (gateway)
  setInterval(
    () =>
      drain(db, capture).catch(() => console.error("Webhook review required")),
    5000,
  ).unref();
setInterval(
  () => db(expire).catch(() => console.error("Expiry job failed")),
  60000,
).unref();
const server = await createServer({
  root: "apps/web",
  server: {
    host: "127.0.0.1",
    port: 5198,
    strictPort: true,
    fs: { allow: ["apps/web", "packages", "node_modules"] },
    cors: false,
  },
  plugins: [
    {
      name: "local-sandbox",
      configureServer(server) {
        server.middlewares.use("/api", async (req, res) => {
          res.setHeader("Content-Type", "application/json");
          res.setHeader("Cache-Control", "no-store");
          try {
            if (
              req.headers.host !== "127.0.0.1:5198" ||
              (req.headers.origin &&
                req.headers.origin !== "http://127.0.0.1:5198")
            )
              throw new Fault("Local only", 403);
            const { pathname: path, searchParams } = new URL(
              req.url!,
              "http://localhost",
            );
            const method = req.method!;
            const chunks: Buffer[] = [];
            let size = 0;
            for await (const chunk of req) {
              chunks.push(chunk);
              size += chunk.length;
              if (size > 32768) throw new Fault("Body too large", 413);
            }
            const raw = Buffer.concat(chunks).toString();
            const body = JSON.parse(raw || "{}");
            let value;
            if (path === "/config" && method === "GET") {
              value = {
                auth: false,
                booking: true,
                razorpay: !!gateway,
                razorpayMode: "test",
              };
            } else if (
              gateway &&
              path === "/payments/razorpay/webhook" &&
              method === "POST"
            ) {
              await accept(
                db,
                Buffer.concat(chunks),
                String(req.headers["x-razorpay-signature"] || ""),
                String(req.headers["x-razorpay-event-id"] || ""),
                process.env.RZP_WEBHOOK_SECRET || "",
              );
              value = { accepted: true };
            } else if (
              gateway &&
              path === "/payments/session" &&
              method === "POST"
            ) {
              value = await gateway(body.id, "visitor");
            } else if (
              gateway &&
              (path.endsWith("/simulate") || path.endsWith("/confirm-refund"))
            )
              throw new Fault("Simulation disabled");
            else if (
              path === "/events" ||
              path.startsWith("/plans") ||
              /^\/events\/[^/]+$/.test(path)
            ) {
              const data = await read();
              const published = await dispatch("GET", "/published", {}, "");
              data.events.push(
                ...published.filter(
                  (e: (typeof demo)[number]) =>
                    (e.id.startsWith("org-") && !path.startsWith("/plans")) ||
                    body.sandbox,
                ),
              );
              if (body.sandbox)
                data.events = data.events.filter((e) => !e.source);
              value = catalogue(method, path, searchParams, body, data);
            } else {
              const orgHeader =
                searchParams.get("org") ||
                String(req.headers["x-sabhahop-org"] || "") ||
                "lotus";
              value = await dispatch(method, path, body, "visitor", orgHeader, {
                email: "visitor@local.test",
                name: "Sandbox Visitor",
                admin: true,
                query: searchParams,
              });
            }
            if (!value) throw new Fault("Unavailable", 404);
            if (path === "/orders" && method === "POST")
              value = { ...value, gateway: !!gateway };
            res.end(JSON.stringify(value));
          } catch (e) {
            const bad = e instanceof ZodError || e instanceof SyntaxError;
            res.statusCode = e instanceof Fault ? e.code : bad ? 400 : 500;
            if (res.statusCode === 500)
              console.error(e instanceof Error ? e.name : "Request failed");
            res.end(
              JSON.stringify({
                error:
                  e instanceof Fault
                    ? e.message
                    : bad
                      ? "Check all fields and times."
                      : "Request failed. Please retry.",
              }),
            );
          }
        });
      },
    },
  ],
});
await server.listen();
server.printUrls();
