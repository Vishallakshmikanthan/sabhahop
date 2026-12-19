import { read } from "../catalogue-store";
import { catalogue } from "./catalogue";
import { ZodError } from "zod";
export async function handler(e: {
  requestContext: { http: { method: string } };
  rawPath: string;
  rawQueryString: string;
  body?: string;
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
    if ((e.body?.length || 0) > 16000)
      return reply(413, { error: "Payload too large" });
    const result = catalogue(
      e.requestContext.http.method,
      e.rawPath,
      new URLSearchParams(e.rawQueryString),
      JSON.parse(e.body || "{}"),
      await read(),
    );
    return result ? reply(200, result) : reply(404, { error: "Unavailable" });
  } catch (err) {
    return err instanceof SyntaxError || err instanceof ZodError
      ? reply(400, { error: "Invalid request" })
      : reply(503, { error: "Programme temporarily unavailable" });
  }
}
