import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_FLOOR_RETRY_DELAYS_MS,
  DEFAULT_PRELOAD_Z,
  TeleportError,
  assertTeleportSucceeded,
  executeTeleport,
  isFloorNotFoundOutput,
  isTeleportErrorOutput,
  isTeleportSuccessOutput,
  parseTeleportTarget,
} from "./teleport.js";
import type { InstanceRecord } from "./store.js";

const fakeRec = { id: "inst-1", name: "Test" } as InstanceRecord;
const noopSleep = async () => {};

test("parseTeleportTarget: distinguishes player, 2D map coords, and 3D coords", () => {
  assert.deepEqual(parseTeleportTarget("steam_76561198000000001"), {
    kind: "player",
    target: "steam_76561198000000001",
  });
  assert.deepEqual(parseTeleportTarget("125 -340"), { kind: "coord2d", x: 125, y: -340 });
  assert.deepEqual(parseTeleportTarget("125.5 -340.25 1200"), { kind: "coord3d", x: 125.5, y: -340.25, z: 1200 });
});

test("assertTeleportSucceeded: accepts only real PalDefender success replies and surfaces all failure strings", () => {
  assert.equal(isTeleportSuccessOutput("Teleported to 125 -340 55000"), true);
  assert.equal(isTeleportSuccessOutput("Teleported to 125 -340"), true);
  assert.equal(isTeleportSuccessOutput("Teleported Alice to Bob"), true);

  const failures = [
    "Failed to find floor for coordinates 125 -340",
    "You need to specify a player that will be teleported!",
    "That player has no character loaded",
    "You are not in a guild",
    "Player does not own a base",
    "Invalid coordinates",
    "Player not found",
    "Unknown command",
    "",
  ];
  for (const msg of failures) {
    assert.equal(isTeleportSuccessOutput(msg), false, `should reject: ${msg}`);
    assert.equal(isTeleportErrorOutput(msg), true, `should flag error: ${msg}`);
  }
  assert.equal(isFloorNotFoundOutput("Failed to find floor for coordinates 125 -340"), true);

  assert.throws(
    () => assertTeleportSucceeded("You need to specify a player that will be teleported!"),
    (err: unknown) =>
      err instanceof TeleportError &&
      err.statusCode === 422 &&
      err.message.includes("You need to specify a player"),
  );
  assert.throws(
    () => assertTeleportSucceeded("Unknown command: tp"),
    (err: unknown) => err instanceof TeleportError && err.statusCode === 502,
  );
  assert.throws(
    () => assertTeleportSucceeded(""),
    (err: unknown) => err instanceof TeleportError && err.statusCode === 502,
  );
});

test("executeTeleport: surfaces real PalDefender error instead of hardcoding OK", async () => {
  await assert.rejects(
    () =>
      executeTeleport(
        fakeRec,
        { source: "steam_111", target: "100 200" },
        {
          exec: async () => "You need to specify a player that will be teleported!",
          sleep: noopSleep,
        },
      ),
    (err: unknown) =>
      err instanceof TeleportError &&
      err.statusCode === 422 &&
      err.message.includes("You need to specify a player"),
  );
});

test("executeTeleport: 2D loaded chunk succeeds in 1 call and returns exact PalDefender output", async () => {
  const calls: string[] = [];
  const result = await executeTeleport(
    fakeRec,
    { source: "steam_111", target: "120 130" },
    {
      exec: async (_rec, cmd) => {
        calls.push(cmd);
        return "Teleported to 120 130";
      },
      sleep: noopSleep,
    },
  );

  assert.equal(result.attempts, 1);
  assert.equal(result.usedPreload, false);
  assert.equal(result.landedOnFloor, true);
  assert.equal(result.output, "Teleported to 120 130");
  assert.deepEqual(calls, ["tp steam_111 120 130"]);
});

test("executeTeleport: 2D unloaded chunk preloads Z=55000 then retries 2-arg ground-snap with backoff", async () => {
  const calls: string[] = [];
  const sleeps: number[] = [];
  let tp2dCalls = 0;

  const result = await executeTeleport(
    fakeRec,
    { source: "steam_111", target: "-350 420" },
    {
      exec: async (_rec, cmd) => {
        calls.push(cmd);
        if (cmd === `tp steam_111 -350 420 ${DEFAULT_PRELOAD_Z}`) {
          return `Teleported to -350 420 ${DEFAULT_PRELOAD_Z}`;
        }
        tp2dCalls += 1;
        if (tp2dCalls <= 2) return "Failed to find floor for coordinates -350 420";
        return "Teleported to -350 420";
      },
      sleep: async (ms) => {
        sleeps.push(ms);
      },
    },
  );

  assert.equal(result.usedPreload, true);
  assert.equal(result.landedOnFloor, true);
  assert.equal(result.output, "Teleported to -350 420");
  assert.deepEqual(sleeps, [DEFAULT_FLOOR_RETRY_DELAYS_MS[0], DEFAULT_FLOOR_RETRY_DELAYS_MS[1]]);
  assert.deepEqual(calls, [
    "tp steam_111 -350 420",
    `tp steam_111 -350 420 ${DEFAULT_PRELOAD_Z}`,
    "tp steam_111 -350 420",
    "tp steam_111 -350 420",
  ]);
});

test("executeTeleport: 2D open water falls back safely to Z=55000 preload result after 3 floor misses", async () => {
  const sleeps: number[] = [];
  const result = await executeTeleport(
    fakeRec,
    { source: "steam_111", target: "900 900" },
    {
      exec: async (_rec, cmd) => {
        if (cmd.endsWith(` ${DEFAULT_PRELOAD_Z}`)) return `Teleported to 900 900 ${DEFAULT_PRELOAD_Z}`;
        return "Failed to find floor for coordinates 900 900";
      },
      sleep: async (ms) => {
        sleeps.push(ms);
      },
    },
  );

  assert.equal(result.usedPreload, true);
  assert.equal(result.landedOnFloor, false);
  assert.deepEqual(sleeps, [...DEFAULT_FLOOR_RETRY_DELAYS_MS]);
  assert.match(result.output, /Teleported to 900 900 55000/);
  assert.match(result.output, /Z=55000/);
});

test("executeTeleport: 3D coord and player target pass directly and surface failures", async () => {
  const ok3d = await executeTeleport(
    fakeRec,
    { source: "steam_111", target: "10 20 300" },
    { exec: async () => "Teleported to 10 20 300", sleep: noopSleep },
  );
  assert.equal(ok3d.output, "Teleported to 10 20 300");

  await assert.rejects(
    () =>
      executeTeleport(
        fakeRec,
        { source: "steam_111", target: "steam_999" },
        { exec: async () => "Player steam_999 not found", sleep: noopSleep },
      ),
    (err: unknown) =>
      err instanceof TeleportError && err.statusCode === 422 && err.message.includes("not found"),
  );
});
