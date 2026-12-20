import { SSMClient, GetParametersCommand } from "@aws-sdk/client-ssm";

export type RuntimeConfig = {
  databaseUrl: string;
  ticketSigningKey: string;
  rzpKeyId: string;
  rzpKeySecret: string;
  rzpWebhookSecret: string;
  rzpMode: "test" | "live";
};

let cached: RuntimeConfig | null = null;
let loadedAt = 0;

export async function loadRuntimeConfig(): Promise<RuntimeConfig> {
  if (cached && Date.now() - loadedAt < 300_000) return cached;
  const prefix = process.env.SSM_PREFIX || "";
  const map: Record<string, string> = {};

  if (prefix) {
    const ssm = new SSMClient({ region: process.env.AWS_REGION || "ap-south-1" });
    const names = [
      `${prefix}/database-url`,
      `${prefix}/ticket-signing-key`,
      `${prefix}/rzp-key-id`,
      `${prefix}/rzp-key-secret`,
      `${prefix}/rzp-webhook-secret`,
      `${prefix}/rzp-mode`,
    ];
    try {
      const res = await ssm.send(
        new GetParametersCommand({ Names: names, WithDecryption: true }),
      );
      for (const p of res.Parameters || []) {
        if (p.Name && p.Value) map[p.Name] = p.Value;
      }
    } catch (e) {
      console.error("SSM parameter load warning:", (e as Error).name);
    }
  }

  const rzpModeRaw =
    process.env.RZP_MODE || map[`${prefix}/rzp-mode`] || "test";
  cached = {
    databaseUrl:
      process.env.DATABASE_URL || map[`${prefix}/database-url`] || "",
    ticketSigningKey:
      process.env.TICKET_SIGNING_KEY ||
      map[`${prefix}/ticket-signing-key`] ||
      "",
    rzpKeyId:
      process.env.RZP_KEY_ID ||
      process.env.RZP_TEST_ID ||
      map[`${prefix}/rzp-key-id`] ||
      "",
    rzpKeySecret:
      process.env.RZP_KEY_SECRET ||
      process.env.RZP_TEST_SECRET ||
      map[`${prefix}/rzp-key-secret`] ||
      "",
    rzpWebhookSecret:
      process.env.RZP_WEBHOOK_SECRET ||
      map[`${prefix}/rzp-webhook-secret`] ||
      "",
    rzpMode: rzpModeRaw === "live" ? "live" : "test",
  };
  loadedAt = Date.now();
  return cached;
}
