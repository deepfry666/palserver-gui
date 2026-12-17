import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  MonitorBatchSuitabilitySchema,
  MonitorCollectProductionSchema,
  MonitorPlayerToWarehouseSchema,
  MonitorTransferContainerSchema,
  MonitorWarehouseToPlayerSchema,
} from "@palserver/shared";
import {
  HEADLESS_UE4SS_INI_PATCH,
  MONITOR_BRIDGE_LUA,
  MONITOR_BRIDGE_LUA_SHA256,
  MONITOR_BRIDGE_VERSION,
  buildBridgeCommandPayload,
  dispatchMonitorCommand,
  executeMonitorCommand,
  getMonitorBridgeStatus,
  installMonitorBridge,
  isMonitorStateFresh,
  mapLuaActionCategory,
  parseLiveMonitorPayload,
  removeModTxtEntry,
  setModTxtFlag,
  setMonitorBridgeEnabled,
  uninstallMonitorBridge,
} from "./monitor-bridge.js";
import { buildMonitorSnapshot } from "./monitor-save.js";
import { GITHUB_REPO, UPSTREAM_TOOLS_REPO } from "./env.js";
import type { InstanceRecord } from "./store.js";
import type { DriverContext } from "./driver.js";

function makeFakeWinInstance(serverDir: string, instanceDir: string): { rec: InstanceRecord; ctx: DriverContext } {
  const rec = {
    id: "inst-mon",
    name: "WinTest",
    backend: "native",
    runtime: "wine", // ensures serverPlatform(rec) === "windows" on macOS/Linux test hosts
    flavor: "modded",
    gamePort: 8211,
    serverDir,
    settings: {},
    createdAt: new Date().toISOString(),
  } as unknown as InstanceRecord;
  return { rec, ctx: { instanceDir } };
}

test("env: default GITHUB_REPO points to deepfry666/palserver-gui with upstream tools fallback", () => {
  if (!process.env.PALSERVER_GITHUB_REPO) {
    assert.equal(GITHUB_REPO, "deepfry666/palserver-gui");
  }
  if (!process.env.PALSERVER_TOOLS_REPO) {
    assert.equal(UPSTREAM_TOOLS_REPO, "palserver-gui/palserver-gui");
  }
});

test("monitor-bridge: embedded Lua matches verified v1.1.0 SHA-256 and obeys UE4SS v4.0.0 + pure-vanilla rules", () => {
  const actualHash = crypto.createHash("sha256").update(MONITOR_BRIDGE_LUA, "utf8").digest("hex");
  assert.equal(MONITOR_BRIDGE_VERSION, "1.1.0");
  assert.equal(actualHash, "b7d7a6f92ee4b2bdd314c46f2bd9a57f4da3276c217a24aea68955f5f85991bc");
  assert.equal(actualHash, MONITOR_BRIDGE_LUA_SHA256);
  assert.ok(MONITOR_BRIDGE_LUA.includes('local BRIDGE_VERSION = "1.1.0"'));
  // UE4SS v4.0.0 rule: GameThread loops only
  assert.ok(MONITOR_BRIDGE_LUA.includes("LoopInGameThreadWithDelay"));
  assert.equal(/\b(LoopAsync|ExecuteAsync|ExecuteWithDelay)\s*\(/.test(MONITOR_BRIDGE_LUA), false);
  // v1.0.1 telemetry enrichment: pcall-guarded HP/MaxHP/CraftSpeed reads
  assert.ok(MONITOR_BRIDGE_LUA.includes("param:GetCraftSpeed()"));
  assert.ok(MONITOR_BRIDGE_LUA.includes("param:GetHP()"));
  assert.ok(MONITOR_BRIDGE_LUA.includes("param:GetMaxHP()"));
  // v1.1.0 pure-vanilla logistics & batch suitability handlers
  assert.ok(MONITOR_BRIDGE_LUA.includes("atomic_transfer_between_containers"));
  assert.ok(MONITOR_BRIDGE_LUA.includes("handle_warehouse_to_player"));
  assert.ok(MONITOR_BRIDGE_LUA.includes("handle_player_inventory"));
  assert.ok(MONITOR_BRIDGE_LUA.includes("handle_player_to_warehouse"));
  assert.ok(MONITOR_BRIDGE_LUA.includes("handle_collect_production"));
  assert.ok(MONITOR_BRIDGE_LUA.includes("handle_transfer_container"));
  assert.ok(MONITOR_BRIDGE_LUA.includes("handle_batch_suitability"));
  assert.ok(MONITOR_BRIDGE_LUA.includes("PLAYER_OFFLINE"));
  assert.ok(MONITOR_BRIDGE_LUA.includes("INVENTORY_FULL"));
  assert.ok(MONITOR_BRIDGE_LUA.includes("INSUFFICIENT_ITEMS"));
  // Pure vanilla rule: no cheat heal/SAN restore ops
  assert.equal(/heal_pal|restore_san|cheat_heal/i.test(MONITOR_BRIDGE_LUA), false);
});

test("monitor-bridge: mods.txt helpers toggle and remove PalMonitorBridge cleanly", () => {
  const initial = "CheatManagerEnablerMod : 1\nConsoleCommandsMod : 1\n";
  const enabled = setModTxtFlag(initial, "PalMonitorBridge", true);
  assert.match(enabled, /^PalMonitorBridge : 1$/m);

  const disabled = setModTxtFlag(enabled, "PalMonitorBridge", false);
  assert.match(disabled, /^PalMonitorBridge : 0$/m);

  const removed = removeModTxtEntry(disabled, "PalMonitorBridge");
  assert.ok(!removed.includes("PalMonitorBridge"));
  assert.ok(removed.includes("CheatManagerEnablerMod : 1"));
});

test("monitor-bridge: parseLiveMonitorPayload parses exact verified v1.1 state.json shape", () => {
  const nowSec = Math.floor(Date.now() / 1000);
  const liveSample = JSON.stringify({
    schemaVersion: 1,
    bridgeVersion: "1.0.0",
    ready: true,
    updatedAt: nowSec,
    onlinePlayers: 0,
    camps: [
      {
        id: "3C4461B1-4A405A6E-B05CAAB4-E7420DA7",
        name: "主据点",
        guildId: "B08500AC-44D12A32-B7EA0297-1D158A37",
        level: 13,
        areaRange: 3500,
        state: "Normal",
        workerDirectorState: "WaitForLoadingAround",
        hasMonitoringStand: true,
        workHardType: "Normal",
        workHardRaw: 1,
        center: { mapX: 132.2143, mapY: -446.8608, x: -328997.1159, y: 218686.3676, z: -1895.5716 },
        workers: [
          {
            actorSpawned: false,
            allowBaseCampBattle: true,
            assignment: {
              assignDefineId: "CopperPit_0",
              concreteModelId: "74CF8F7F-47D14BE3-41C6968A-066352A8",
              facilityId: "4AB6D080-4C8959DF-C20AA08C-B012A53A",
              isFixed: true,
              locationIndex: 0,
              mapObjectId: "CopperPit",
              state: "Leave",
              suitability: "Mining",
              workId: "041552E4-4AE76688-8D335EAB-D91B92D4",
              workingState: "Wait",
            },
            characterId: "BOSS_Anubis",
            nickName: "",
            friendship: 530,
            gender: "Male",
            hunger: "Default",
            instanceId: "4392C19D-4D3100F5-2856C084-36571433",
            isRare: false,
            level: 55,
            liveAction: { category: "hibernated", workSuitability: "Mining", workingState: "Wait" },
            maxSanity: 100,
            maxStomach: 540,
            passives: ["ElementBoost_Earth_2_PAL", "CraftSpeed_down1"],
            physicalHealth: "Healthful",
            position: {
              distFromCenter: 3306.1045,
              outOfBounds: false,
              relX: 2592.8495,
              relY: -2051.209,
              x: -326404.2663,
              y: 216635.1586,
              z: -1895.5716,
            },
            rank: 1,
            sanity: 2.65,
            slotIndex: 0,
            stomach: 534.9377,
            suitabilities: {
              Handcraft: { enabled: false, level: 6 },
              Mining: { enabled: true, level: 6 },
              Transport: { enabled: true, level: 4 },
            },
            workerEvent: "None",
            workerSick: "Fracture",
          },
        ],
        facilities: [
          {
            workId: "041552E4-4AE76688-8D335EAB-D91B92D4",
            facilityId: "4AB6D080-4C8959DF-C20AA08C-B012A53A",
            concreteModelId: "74CF8F7F-47D14BE3-41C6968A-066352A8",
            mapObjectId: "CopperPit",
            assignable: true,
            assignedPalIds: ["4392C19D-4D3100F5-2856C084-36571433"],
            position: { x: -326404, y: 216635, z: -1895 },
          },
        ],
      },
    ],
  });

  const parsed = parseLiveMonitorPayload(liveSample);
  assert.ok(parsed);
  assert.equal(parsed.protocolVersion, 1);
  assert.equal(isMonitorStateFresh(parsed.updatedAt), true);
  assert.equal(isMonitorStateFresh("2020-01-01T00:00:00.000Z"), false);

  const camp = parsed.camps[0];
  assert.equal(camp.radius, 3500);
  assert.equal(camp.workerDirectorState, "WaitForLoadingAround");
  assert.equal(camp.hasMonitoringStand, true);
  assert.equal(camp.facilities?.length, 1);
  assert.equal(camp.facilities?.[0].mapObjectId, "CopperPit");

  const w = camp.workers[0];
  assert.equal(w.characterId, "BOSS_Anubis");
  assert.equal(w.nickname, null);
  assert.equal(w.friendshipPoint, 530);
  assert.equal(w.san, 2.65);
  assert.equal(w.stomach, 534.9377);
  assert.equal(w.maxStomach, 540);
  assert.equal(w.sickness, "Fracture");
  assert.equal(w.outOfBounds, false);
  assert.equal(w.suitabilities?.Handcraft?.enabled, false);
  assert.equal(w.suitabilities?.Mining?.level, 6);
  assert.equal(w.fixedFacilityMapObjectId, "CopperPit");
  assert.equal(w.fixedWorkId, "041552E4-4AE76688-8D335EAB-D91B92D4");
  assert.equal(w.actorSpawned, false);
  assert.equal(w.actionCategory, "hibernated");

  // Verify snapshot merge preserves live facilities, hibernated category, and computes fallback craftSpeed even when v1.0.0 bridge omits craftSpeed
  const snap = buildMonitorSnapshot({
    worldGuid: "W1",
    saveData: null,
    saveMeta: { available: false, levelSavMtime: null, parsedAt: null, cached: false, error: null },
    pdGuilds: null,
    pdGuildDetails: new Map(),
    liveState: parsed,
    bridgeStatus: {
      supported: true,
      ue4ssInstalled: true,
      ue4ssVersion: "palworld-4.0.0",
      installed: true,
      enabled: true,
      running: true,
      version: "1.0.1",
      stale: false,
      lastHeartbeatAt: parsed.updatedAt,
      lastError: null,
    },
  });
  assert.equal(snap.readOnly, false);
  assert.equal(snap.camps[0].facilities.length, 1);
  assert.equal(snap.camps[0].facilities[0].assignable, true);
  assert.equal(snap.camps[0].workers[0].isBoss, true);
  assert.equal(snap.camps[0].workers[0].sickness, "Fracture");
  assert.equal(snap.camps[0].workers[0].position?.stuckSuspected, false);
  assert.equal(snap.camps[0].workers[0].action.category, "hibernated");
  assert.equal(snap.camps[0].workers[0].action.targetFacilityType, "CopperPit");
  // CraftSpeed_down1 (-10%) on base 70 -> 63
  assert.equal(snap.camps[0].workers[0].craftSpeed, 63);

  assert.equal(mapLuaActionCategory("hot_spring"), "spa");
  assert.equal(mapLuaActionCategory("deforest"), "lumbering");
  assert.equal(mapLuaActionCategory("returning"), "moving");
  assert.equal(mapLuaActionCategory("hibernated"), "hibernated");
  assert.equal(parseLiveMonitorPayload("{bad"), null);

  // Verify v1.0.1 live fields (hp, maxHp, craftSpeed, craftSpeedSoulRank) and explicit assignment: null
  const v101Sample = JSON.stringify({
    schemaVersion: 1,
    bridgeVersion: "1.0.1",
    ready: true,
    updatedAt: nowSec,
    camps: [
      {
        id: "3C4461B1-4A405A6E-B05CAAB4-E7420DA7",
        workerDirectorState: "Active",
        workers: [
          {
            instanceId: "4392C19D-4D3100F5-2856C084-36571433",
            characterId: "Anubis",
            level: 55,
            hp: 2450,
            maxHp: 3100,
            craftSpeed: 161,
            baseCraftSpeed: 70,
            craftSpeedSoulRank: 10,
            sanity: 98,
            stomach: 480,
            maxStomach: 540,
            actorSpawned: true,
            liveAction: { category: "idle", workSuitability: "None", workingState: "Wait" },
            assignment: null,
          },
        ],
      },
    ],
  });
  const parsedV101 = parseLiveMonitorPayload(v101Sample)!;
  const w101 = parsedV101.camps[0].workers[0];
  assert.equal(w101.hp, 2450);
  assert.equal(w101.maxHp, 3100);
  assert.equal(w101.craftSpeed, 161);
  assert.equal(w101.craftSpeedSoulRank, 10);
  assert.equal(w101.actorSpawned, true);
  assert.equal(w101.actionCategory, "idle");
  assert.equal(w101.targetFacilityId, null);
  assert.equal(w101.targetFacilityType, null);
});

test("monitor-bridge: buildBridgeCommandPayload maps all 4 Monitoring Stand endpoints to verified flat ops", () => {
  assert.deepEqual(buildBridgeCommandPayload("r1", { action: "work-hard", baseCampId: "c1", mode: "SuperHard" }), {
    id: "r1",
    op: "set_work_hard",
    baseCampId: "c1",
    mode: "SuperHard",
  });
  assert.deepEqual(
    buildBridgeCommandPayload("r2", {
      action: "suitability",
      baseCampId: "c1",
      palInstanceId: "p1",
      suitability: "EmitFlame",
      enabled: false,
    }),
    {
      id: "r2",
      op: "set_suitability",
      baseCampId: "c1",
      palInstanceId: "p1",
      suitability: "EmitFlame",
      enabled: false,
    },
  );
  assert.deepEqual(
    buildBridgeCommandPayload("r3", {
      action: "assign",
      baseCampId: "c1",
      palInstanceId: "p1",
      facilityId: "f1",
      workId: "w1",
    }),
    {
      id: "r3",
      op: "fixed_assign",
      baseCampId: "c1",
      palInstanceId: "p1",
      facilityId: "f1",
      workId: "w1",
    },
  );
  assert.deepEqual(
    buildBridgeCommandPayload("r4", {
      action: "assign",
      baseCampId: "c1",
      palInstanceId: "p1",
      facilityId: null,
    }),
    {
      id: "r4",
      op: "unassign",
      baseCampId: "c1",
      palInstanceId: "p1",
    },
  );
  assert.deepEqual(
    buildBridgeCommandPayload("r5", {
      action: "recall",
      baseCampId: "c1",
      palInstanceId: "p1",
    }),
    {
      id: "r5",
      op: "recall",
      baseCampId: "c1",
      palInstanceId: "p1",
      recallMode: "respawn",
    },
  );
});

test("monitor-bridge: install, enable/disable, live IPC execution, and uninstall lifecycle", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "monitor-bridge-test-"));
  const serverDir = path.join(tmp, "PalServer");
  const instanceDir = path.join(tmp, "instance");
  const win64 = path.join(serverDir, "Pal", "Binaries", "Win64");
  const ue4ssDir = path.join(win64, "ue4ss");
  const modsDir = path.join(ue4ssDir, "Mods");
  fs.mkdirSync(modsDir, { recursive: true });
  fs.mkdirSync(instanceDir, { recursive: true });
  fs.writeFileSync(path.join(ue4ssDir, "UE4SS.dll"), "fake-dll");
  fs.writeFileSync(
    path.join(ue4ssDir, "UE4SS-settings.ini"),
    "[Debug]\nConsoleEnabled = 1\nGuiConsoleEnabled = 1\nGuiConsoleVisible = 1\nbUseUObjectArrayCache = true\nEnableHotReloadSystem = 1\n",
  );
  fs.writeFileSync(path.join(modsDir, "mods.txt"), "Keybinds : 1\n");

  const { rec, ctx } = makeFakeWinInstance(serverDir, instanceDir);

  try {
    const installRes = await installMonitorBridge(rec, ctx);
    assert.equal(installRes.installed, "pal-monitor-bridge");
    assert.equal(installRes.status.installed, true);
    assert.equal(installRes.status.enabled, true);
    assert.equal(installRes.status.running, false);

    // Headless UE4SS-settings.ini patched cleanly (including EnableHotReloadSystem = 0)
    const patchedIni = fs.readFileSync(path.join(ue4ssDir, "UE4SS-settings.ini"), "utf8");
    for (const [k, v] of Object.entries(HEADLESS_UE4SS_INI_PATCH)) {
      assert.match(patchedIni, new RegExp(`${k}\\s*=\\s*${v}`));
    }
    const ipcDir = path.join(modsDir, "PalMonitorBridge", "ipc");
    assert.ok(fs.existsSync(ipcDir));
    assert.equal(
      fs.readFileSync(path.join(modsDir, "PalMonitorBridge", "Scripts", "main.lua"), "utf8"),
      MONITOR_BRIDGE_LUA,
    );

    // Simulate live state.json in <ModDir>/ipc/state.json
    fs.writeFileSync(
      path.join(ipcDir, "state.json"),
      JSON.stringify({ schemaVersion: 1, bridgeVersion: "1.0.0", ready: true, updatedAt: Math.floor(Date.now() / 1000), camps: [] }),
    );
    const liveStatus = await getMonitorBridgeStatus(rec, ctx);
    assert.equal(liveStatus.running, true);
    assert.equal(liveStatus.stale, false);

    // Simulate live Lua bridge processing cmd.json -> res_<id>.json
    const poller = setInterval(() => {
      const cmdPath = path.join(ipcDir, "cmd.json");
      if (!fs.existsSync(cmdPath)) return;
      const req = JSON.parse(fs.readFileSync(cmdPath, "utf8")) as { id: string; op: string; mode?: string };
      fs.rmSync(cmdPath, { force: true });
      fs.writeFileSync(
        path.join(ipcDir, `res_${req.id}.json`),
        JSON.stringify({
          id: req.id,
          ok: true,
          op: req.op,
          message: `Applied ${req.op}`,
          data: { workHardType: req.mode },
        }),
      );
    }, 20);

    try {
      const res = await executeMonitorCommand(rec, ctx, { action: "work-hard", baseCampId: "camp-1", mode: "Hard" });
      assert.equal(res.ok, true);
      assert.equal(res.message, "Applied set_work_hard");
      assert.deepEqual(res.applied, { workHardType: "Hard" });
      // Verify res_<id>.json was cleaned up after reading
      assert.equal(
        fs.readdirSync(ipcDir).filter((f) => f.startsWith("res_")).length,
        0,
        "res_<id>.json should be deleted after read",
      );
    } finally {
      clearInterval(poller);
    }

    // Disable -> running becomes false; re-enable -> true; uninstall keeps UE4SS intact
    const dis = await setMonitorBridgeEnabled(rec, ctx, false);
    assert.equal(dis.enabled, false);
    assert.equal(dis.running, false);

    const en = await setMonitorBridgeEnabled(rec, ctx, true);
    assert.equal(en.enabled, true);
    assert.equal(en.running, true);

    const uninst = await uninstallMonitorBridge(rec, ctx);
    assert.equal(uninst.status.installed, false);
    assert.equal(uninst.status.ue4ssInstalled, true);
    assert.equal(fs.existsSync(path.join(ue4ssDir, "UE4SS.dll")), true);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("monitor-bridge: dispatchMonitorCommand maps ACTOR_HIBERNATED (409), PAL_NOT_FOUND (404), ASSIGN_REJECTED (422), and timeout (504)", async () => {
  const sendWithResponse = async (
    cmd: Parameters<typeof dispatchMonitorCommand>[0],
    reply: Record<string, unknown>,
  ) => {
    let written = "";
    let deleted = false;
    try {
      return await dispatchMonitorCommand(cmd, {
        writeCmdAtomic: async (c) => {
          written = c;
        },
        readRes: async (reqId) => {
          const req = JSON.parse(written) as { id: string; op: string };
          assert.equal(req.id, reqId);
          return JSON.stringify({ id: reqId, op: req.op, ...reply });
        },
        deleteRes: async () => {
          deleted = true;
        },
        sleep: async () => {},
      });
    } finally {
      assert.equal(deleted, true, "res_<id>.json should always be deleted when matched");
    }
  };

  await assert.rejects(
    () =>
      sendWithResponse(
        { action: "assign", baseCampId: "c1", palInstanceId: "p1", facilityId: "f1" },
        { ok: false, code: "ACTOR_HIBERNATED", error: "Worker Pal actor is hibernated" },
      ),
    (err: unknown) => (err as { statusCode?: number }).statusCode === 409 && /休眠/.test((err as Error).message),
  );

  await assert.rejects(
    () =>
      sendWithResponse(
        { action: "recall", baseCampId: "c1", palInstanceId: "p1" },
        { ok: false, code: "PALBOX_FULL", error: "No empty slot" },
      ),
    (err: unknown) => (err as { statusCode?: number }).statusCode === 409,
  );

  await assert.rejects(
    () =>
      sendWithResponse(
        { action: "suitability", baseCampId: "c1", palInstanceId: "missing", suitability: "Mining", enabled: false },
        { ok: false, code: "PAL_NOT_FOUND", error: "Worker Pal not found in base camp" },
      ),
    (err: unknown) => (err as { statusCode?: number }).statusCode === 404,
  );

  await assert.rejects(
    () =>
      sendWithResponse(
        { action: "assign", baseCampId: "c1", palInstanceId: "p1", facilityId: "f1" },
        { ok: false, code: "ASSIGN_REJECTED", error: "Unsuitable" },
      ),
    (err: unknown) => (err as { statusCode?: number }).statusCode === 422,
  );

  await assert.rejects(
    () =>
      dispatchMonitorCommand(
        { action: "recall", baseCampId: "c1", palInstanceId: "p1" },
        {
          writeCmdAtomic: async () => {},
          readRes: async () => null,
          deleteRes: async () => {},
          sleep: async () => new Promise((r) => setTimeout(r, 10)),
          timeoutMs: 35,
          pollMs: 10,
        },
      ),
    (err: unknown) => (err as { statusCode?: number }).statusCode === 504,
  );
});

test("monitor-bridge v1.1.0: shared schemas, IPC payloads, onlinePlayersList parsing, and logistics error codes", async () => {
  // 1. Zod schema validation
  assert.equal(
    MonitorWarehouseToPlayerSchema.parse({
      baseCampId: "camp-1",
      playerUId: "11111111-22222222-33333333-44444444",
      itemId: "Ore",
      count: 100,
    }).count,
    100,
  );
  assert.throws(() =>
    MonitorWarehouseToPlayerSchema.parse({
      baseCampId: "camp-1",
      playerUId: "p1",
      itemId: "Ore",
      count: 0,
    }),
  );
  assert.equal(
    MonitorPlayerToWarehouseSchema.parse({
      baseCampId: "camp-1",
      playerUId: "p1",
      mode: "quick_stack",
    }).mode,
    "quick_stack",
  );
  assert.equal(
    MonitorCollectProductionSchema.parse({
      baseCampId: "camp-1",
      facilityId: "fac-1",
      destination: "warehouse",
    }).destination,
    "warehouse",
  );
  assert.equal(
    MonitorTransferContainerSchema.parse({
      baseCampId: "camp-1",
      targetType: "breeding",
      itemId: "Cake",
      count: 10,
    }).targetType,
    "breeding",
  );
  assert.equal(
    MonitorBatchSuitabilitySchema.parse({
      baseCampId: "camp-1",
      updates: [{ palInstanceId: "pal-1", suitability: "Mining", enabled: true }],
    }).updates.length,
    1,
  );

  // 2. IPC payload builders
  assert.deepEqual(
    buildBridgeCommandPayload("v1", {
      action: "warehouse-to-player",
      baseCampId: "c1",
      playerUId: "u1",
      itemId: "CopperOre",
      count: 50,
    }),
    {
      id: "v1",
      op: "warehouse_to_player",
      baseCampId: "c1",
      playerUId: "u1",
      itemId: "CopperOre",
      count: 50,
    },
  );
  assert.deepEqual(
    buildBridgeCommandPayload("v2", { action: "player-inventory", playerUId: "u1" }),
    { id: "v2", op: "player_inventory", playerUId: "u1" },
  );
  assert.deepEqual(
    buildBridgeCommandPayload("v3", {
      action: "player-to-warehouse",
      baseCampId: "c1",
      playerUId: "u1",
      mode: "quick_stack",
      depositUnmatched: true,
    }),
    {
      id: "v3",
      op: "player_to_warehouse",
      baseCampId: "c1",
      playerUId: "u1",
      mode: "quick_stack",
      depositUnmatched: true,
    },
  );
  assert.deepEqual(
    buildBridgeCommandPayload("v4", {
      action: "collect-production",
      baseCampId: "c1",
      facilityId: "f1",
      destination: "player",
      playerUId: "u1",
    }),
    {
      id: "v4",
      op: "collect_production",
      baseCampId: "c1",
      facilityId: "f1",
      destination: "player",
      playerUId: "u1",
    },
  );
  assert.deepEqual(
    buildBridgeCommandPayload("v5", {
      action: "transfer-container",
      baseCampId: "c1",
      targetType: "feed_box",
      itemId: "Salad",
      count: 200,
    }),
    {
      id: "v5",
      op: "transfer_container",
      baseCampId: "c1",
      targetType: "feed_box",
      itemId: "Salad",
      count: 200,
    },
  );
  assert.deepEqual(
    buildBridgeCommandPayload("v6", {
      action: "batch-suitability",
      baseCampId: "c1",
      updates: [
        { palInstanceId: "p1", suitability: "Mining", enabled: false },
        { palInstanceId: "p2", suitability: "Mining", enabled: false },
      ],
    }),
    {
      id: "v6",
      op: "batch_suitability",
      baseCampId: "c1",
      updates: [
        { palInstanceId: "p1", suitability: "Mining", enabled: false },
        { palInstanceId: "p2", suitability: "Mining", enabled: false },
      ],
    },
  );

  // 3. onlinePlayersList parsing in state.json
  const nowSec = Math.floor(Date.now() / 1000);
  const parsed = parseLiveMonitorPayload(
    JSON.stringify({
      schemaVersion: 1,
      bridgeVersion: "1.1.0",
      ready: true,
      updatedAt: nowSec,
      onlinePlayers: 1,
      onlinePlayersList: [
        {
          playerUId: "AAAAAAAA-BBBBBBBB-CCCCCCCC-DDDDDDDD",
          playerId: 257,
          playerName: "Alice",
          guildId: "11111111-22222222-33333333-44444444",
        },
      ],
      camps: [],
    }),
  );
  assert.ok(parsed);
  assert.equal(parsed.onlinePlayers?.length, 1);
  assert.equal(parsed.onlinePlayers?.[0].playerName, "Alice");

  // 4. Structured error code mappings
  const sendErr = async (code: string) => {
    let written = "";
    return dispatchMonitorCommand(
      { action: "warehouse-to-player", baseCampId: "c1", playerUId: "u1", itemId: "Ore", count: 10 },
      {
        writeCmdAtomic: async (c) => {
          written = c;
        },
        readRes: async (reqId) => {
          const req = JSON.parse(written) as { id: string; op: string };
          return JSON.stringify({ id: reqId, op: req.op, ok: false, code, error: code });
        },
        deleteRes: async () => {},
        sleep: async () => {},
      },
    );
  };

  await assert.rejects(
    () => sendErr("PLAYER_OFFLINE"),
    (err: unknown) => (err as { statusCode?: number }).statusCode === 409 && /PLAYER_OFFLINE/.test((err as Error).message),
  );
  await assert.rejects(
    () => sendErr("INVENTORY_FULL"),
    (err: unknown) => (err as { statusCode?: number }).statusCode === 409 && /INVENTORY_FULL/.test((err as Error).message),
  );
  await assert.rejects(
    () => sendErr("INSUFFICIENT_ITEMS"),
    (err: unknown) => (err as { statusCode?: number }).statusCode === 409 && /INSUFFICIENT_ITEMS/.test((err as Error).message),
  );
  await assert.rejects(
    () => sendErr("CONTAINER_UNAVAILABLE"),
    (err: unknown) => (err as { statusCode?: number }).statusCode === 409 && /CONTAINER_UNAVAILABLE/.test((err as Error).message),
  );
  await assert.rejects(
    () => sendErr("NO_WAREHOUSE_CHEST"),
    (err: unknown) => (err as { statusCode?: number }).statusCode === 404 && /NO_WAREHOUSE_CHEST/.test((err as Error).message),
  );
});
