import { sync } from "./academy";
import { read, writer } from "../catalogue-store";
export async function handler(
  _event: unknown,
  context: { awsRequestId: string },
) {
  const previous = await read();
  const result = await sync(previous, writer(previous), context.awsRequestId);
  console.info(result);
  return result;
}
