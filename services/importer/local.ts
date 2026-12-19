import { mkdir, readFile, writeFile, rename } from "node:fs/promises";
import { sync, type Snapshot } from "./academy";
const file = ".local/catalogue.json";
export async function read(): Promise<Snapshot> {
  try {
    return JSON.parse(await readFile(file, "utf8"));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return { events: [] };
    throw e;
  }
}
if (
  process.argv[1]?.endsWith("local.ts") &&
  process.argv[1].includes("importer")
) {
  await mkdir(".local", { recursive: true });
  console.log(
    await sync(await read(), async (data) => {
      await writeFile(file + ".tmp", JSON.stringify(data));
      await rename(file + ".tmp", file);
    }),
  );
}
