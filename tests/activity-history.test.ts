import { expect, it } from "vitest";
import { createIntentClient } from "../src/api/client";
import type { LocalDeposit } from "../src/execution/local-history";
import { activityEntries, createHistoryFeed } from "../src/flows/activity-history";

it("keeps successful history pages and local deposits while retrying only the failed source and offset", async () => {
  let externalReady = false;
  const calls: string[] = [];
  const client = createIntentClient({
    clientId: "test",
    fetch: async (input) => {
      const url = new URL(String(input));
      const source = url.pathname.split("/").at(-1);
      const offset = Number(url.searchParams.get("offset"));
      calls.push(`${source}/${offset}`);
      if (source === "rffs-external" && offset === 1 && !externalReady) {
        return Response.json({}, { status: 503 });
      }
      const hashes = source === "rffs" ? ["0xAA", "0xbb"] : ["0xaa", "0xcc"];
      return Response.json({
        rffs: [{ request_hash: hashes[offset], status: "fulfilled", created_at: 10 + offset }],
        total: 2,
      });
    },
  });
  const local: LocalDeposit[] = [
    { id: "local", kind: "direct", status: "confirmed", chainId: "1", timestamp: 20000 },
  ];
  const nexus = createHistoryFeed(client, "account", "nexus");
  const external = createHistoryFeed(client, "account", "external");
  const entries = () =>
    activityEntries(
      [...nexus.state.getSnapshot().rows, ...external.state.getSnapshot().rows],
      local,
    );

  await Promise.all([nexus.load(), external.load()]);
  expect(entries().map((entry) => entry.id.toLowerCase())).toEqual(["local", "0xaa"]);
  await Promise.all([nexus.load(), external.load()]);
  expect(nexus.state.getSnapshot()).toMatchObject({ nextOffset: null });
  expect(external.state.getSnapshot()).toMatchObject({ nextOffset: 1, error: expect.any(String) });
  expect(entries().map((entry) => entry.id.toLowerCase())).toEqual(["local", "0xbb", "0xaa"]);

  externalReady = true;
  await Promise.all([external.load(), external.load()]);
  expect(external.state.getSnapshot()).toMatchObject({ nextOffset: null, loading: false });
  expect(external.state.getSnapshot().error).toBeUndefined();
  expect(entries().map((entry) => entry.id.toLowerCase())).toEqual([
    "local",
    "0xbb",
    "0xcc",
    "0xaa",
  ]);
  expect(calls).toEqual([
    "rffs/0",
    "rffs-external/0",
    "rffs/1",
    "rffs-external/1",
    "rffs-external/1",
  ]);
});
