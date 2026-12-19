import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  GetCommand,
  TransactWriteCommand,
} from "@aws-sdk/lib-dynamodb";
import type { Snapshot } from "./importer/academy";
const client = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
  marshallOptions: { removeUndefinedValues: true },
});
const TableName = process.env.TABLE!;
export async function read(): Promise<Snapshot> {
  const r = await client.send(
    new GetCommand({ TableName, Key: { pk: "academy" }, ConsistentRead: true }),
  );
  return r.Item?.snapshot || { events: [] };
}
export function writer(previous: Snapshot) {
  return async (snapshot: Snapshot) => {
    const { run, checked, stale, version } = snapshot;
    await client.send(
      new TransactWriteCommand({
        TransactItems: [
          {
            Put: {
              TableName,
              Item: { pk: "academy", snapshot },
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
                pk: "run#" + run,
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
