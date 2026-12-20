import { sync } from "./academy";
import { syncMfac } from "./mfac";
import { readSource, writerFor } from "../catalogue-store";

export async function handler(
  _event: unknown,
  context: { awsRequestId: string },
) {
  const prevAcademy = await readSource("academy");
  const result = await sync(
    prevAcademy,
    writerFor("academy", prevAcademy),
    context.awsRequestId,
  );
  let mfacResult: { count: number; version?: string } | null = null;
  if (process.env.MFAC_ALLOWED === "yes") {
    try {
      const prevMfac = await readSource("mfac");
      mfacResult = await syncMfac(
        prevMfac,
        writerFor("mfac", prevMfac),
        context.awsRequestId,
      );
    } catch (err) {
      console.error("MFAC optional sync warning:", (err as Error).message);
    }
  }
  const summary = {
    ...result,
    mfacCount: mfacResult?.count ?? 0,
  };
  console.info(summary);
  return summary;
}
