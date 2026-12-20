import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  TransactWriteCommand,
} from "@aws-sdk/lib-dynamodb";
import type { Show } from "../packages/domain/model";
import type { Snapshot } from "./importer/academy";

const client = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
  marshallOptions: { removeUndefinedValues: true },
});
const TableName = process.env.TABLE!;

export async function readSource(pk: string): Promise<Snapshot> {
  const r = await client.send(
    new GetCommand({ TableName, Key: { pk }, ConsistentRead: true }),
  );
  return r.Item?.snapshot || { events: [] };
}

export async function read(): Promise<Snapshot> {
  return readSource("academy");
}

export async function readAll(): Promise<Snapshot> {
  const [academySnap, mfacSnap, orgSnap] = await Promise.all([
    readSource("academy"),
    readSource("mfac").catch(() => ({ events: [] }) as Snapshot),
    readSource("organizer").catch(() => ({ events: [] }) as Snapshot),
  ]);
  const map = new Map<string, Show>();
  for (const e of [...academySnap.events, ...mfacSnap.events, ...orgSnap.events]) {
    map.set(e.id, e);
  }
  return {
    events: [...map.values()],
    checked: academySnap.checked || mfacSnap.checked || orgSnap.checked,
    stale: !!academySnap.stale,
    run: academySnap.run,
    version: academySnap.version,
  };
}

export function writerFor(pk: string, previous: Snapshot) {
  return async (snapshot: Snapshot) => {
    const { run, checked, stale, version } = snapshot;
    await client.send(
      new TransactWriteCommand({
        TransactItems: [
          {
            Put: {
              TableName,
              Item: { pk, snapshot },
              ConditionExpression: previous.run
                ? "#s.#r = :prev"
                : "attribute_not_exists(pk)",
              ExpressionAttributeNames: previous.run
                ? { "#s": "snapshot", "#r": "run" }
                : undefined,
              ExpressionAttributeValues: previous.run
                ? { ":prev": previous.run }
                : undefined,
            },
          },
          {
            Put: {
              TableName,
              Item: {
                pk: `run#${pk}#${run}`,
                source: pk,
                run,
                checked,
                version,
                stale: !!stale,
                count: snapshot.events.length,
                attemptedAt: new Date().toISOString(),
              },
            },
          },
        ],
      }),
    );
  };
}

export function writer(previous: Snapshot) {
  return writerFor("academy", previous);
}

export async function writeOrganizerSnapshot(events: Show[]) {
  if (!TableName) return;
  const checked = new Date().toISOString();
  await client.send(
    new PutCommand({
      TableName,
      Item: {
        pk: "organizer",
        snapshot: {
          events,
          checked,
          stale: false,
          run: "org-sync-" + Date.now(),
        },
      },
    }),
  );
}
