import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import {
  MONITOR_BRIDGE_MOD_NAME,
  type MonitorActionResult,
  type MonitorAssignRequest,
  type MonitorBatchSuitabilityRequest,
  type MonitorBridgeInstallResult,
  type MonitorBridgeStatus,
  type MonitorBridgeUninstallResult,
  type MonitorCollectProductionRequest,
  type MonitorOnlinePlayer,
  type MonitorPalActionCategory,
  type MonitorPlayerInventory,
  type MonitorPlayerInventorySlot,
  type MonitorPlayerToWarehouseRequest,
  type MonitorRecallRequest,
  type MonitorSnapshot,
  type MonitorSuitabilityRequest,
  type MonitorTransferContainerRequest,
  type MonitorWarehouseToPlayerRequest,
  type MonitorWorkHardRequest,
  type PdGuildDetail,
} from "@palserver/shared";
import type { DriverContext } from "./driver.js";
import type { InstanceRecord } from "./store.js";
import { serverPlatform } from "./platform.js";
import { serverRoot } from "./native.js";
import { getModsStatus, installComponent } from "./mods.js";
import { enableModsTxt, patchIniKeys } from "./palschema.js";
import { getPdGuild, getPdGuilds } from "./paldefender-rest.js";
import { MONITOR_BRIDGE_LUA, MONITOR_BRIDGE_LUA_SHA256 } from "./monitor-bridge-lua.js";
import {
  buildMonitorSnapshot,
  classifyPalAction,
  levelMonitorLoader,
  normalizeHungerType,
  normalizeSickness,
  normalizeWorkHardType,
  normalizeWorkSuitability,
  normGuid,
  type LiveMonitorCamp,
  type LiveMonitorFacility,
  type LiveMonitorState,
  type LiveMonitorWorker,
} from "./monitor-save.js";
import {
  runtimeExists,
  runtimeMkdir,
  runtimeReadText,
  runtimeRemove,
  runtimeWriteText,
} from "./runtime-files.js";

export { MONITOR_BRIDGE_LUA, MONITOR_BRIDGE_LUA_SHA256 };

/**
 * 內建 PalMonitorBridge UE4SS Lua 模組管理與即時 IPC 客戶端（設計比照 palschema.ts / boss-reporter.ts）：
 *  - 安裝 / 移除 / 啟用停用純伺服器端 PalMonitorBridge v1.0.0 Lua 模組（實測驗證於 Palworld v1.1.0.106683 + UE4SS v4.0.0）；
 *    必要時自動安裝 Okaetsu/RE-UE4SS@palworld-4.0.0 並套用無頭專用伺服器 UE4SS-settings.ini 設定。
 *  - 透過 <UE4SS>/Mods/PalMonitorBridge/ipc/ 目錄進行原子檔案 IPC：
 *      - state.json：橋接器每 2000ms 及每次指令後以暫存檔 rename 原子寫出（15 秒內視為新鮮線上）
 *      - cmd.json：agent 以實例互斥鎖序列化、cmd.json.tmp -> rename 原子送出平展指令 `{ id, op, baseCampId, ... }`
 *      - res_<id>.json：橋接器以 GameThread LoopInGameThreadWithDelay 執行並原子回覆，agent 讀取後立即刪除
 *  - 嚴格僅提供 4 項原版監控台寫入（工作強度、單隻工作適性開關、固定設施指派/解除、召回卡住帕魯），
 *    絕不含作弊回血或恢復 SAN 端點。
 */

export const MONITOR_BRIDGE_VERSION = "1.1.0";
export const MONITOR_STATE_STALE_MS = 15_000;
const COMMAND_TIMEOUT_MS = 6_000;
const COMMAND_POLL_MS = 100;

const WIN64_REL = "Pal/Binaries/Win64";
const BRIDGE_MARKER_REL = `${WIN64_REL}/.palserver-monitor-bridge.json`;

/** 無頭伺服器 UE4SS 必備設定：避免 GUI 主控台視窗或 UObjectArray 快取 / 熱重載在 Palworld v1.1 崩潰。 */
export const HEADLESS_UE4SS_INI_PATCH: Record<string, string> = {
  ConsoleEnabled: "0",
  GuiConsoleEnabled: "0",
  GuiConsoleVisible: "0",
  bUseUObjectArrayCache: "false",
  EnableHotReloadSystem: "0",
};

interface BridgeMarker {
  version?: string;
  ue4ssVersion?: string | null;
  luaSha256?: string;
  installedAt?: string;
}

async function ue4ssDirRel(rec: InstanceRecord, ctx: DriverContext): Promise<string> {
  for (const cand of [`${WIN64_REL}/UE4SS`, `${WIN64_REL}/ue4ss`]) {
    if (await runtimeExists(rec, ctx, cand, "d")) return cand;
  }
  return `${WIN64_REL}/ue4ss`;
}

async function ue4ssModsRel(rec: InstanceRecord, ctx: DriverContext): Promise<string> {
  for (const cand of [`${WIN64_REL}/UE4SS/Mods`, `${WIN64_REL}/ue4ss/Mods`, `${WIN64_REL}/Mods`]) {
    if (await runtimeExists(rec, ctx, cand, "d")) return cand;
  }
  return `${WIN64_REL}/ue4ss/Mods`;
}

async function bridgeModRel(rec: InstanceRecord, ctx: DriverContext): Promise<string> {
  const modsRel = await ue4ssModsRel(rec, ctx);
  return `${modsRel}/${MONITOR_BRIDGE_MOD_NAME}`;
}

export async function bridgeIpcDirRel(rec: InstanceRecord, ctx: DriverContext): Promise<string> {
  return `${await bridgeModRel(rec, ctx)}/ipc`;
}

async function ue4ssPresent(rec: InstanceRecord, ctx: DriverContext): Promise<boolean> {
  for (const f of [`${WIN64_REL}/UE4SS/UE4SS.dll`, `${WIN64_REL}/ue4ss/UE4SS.dll`, `${WIN64_REL}/UE4SS.dll`]) {
    if (await runtimeExists(rec, ctx, f, "f")) return true;
  }
  return false;
}

async function readBridgeMarker(rec: InstanceRecord, ctx: DriverContext): Promise<BridgeMarker> {
  try {
    return JSON.parse(await runtimeReadText(rec, ctx, BRIDGE_MARKER_REL)) as BridgeMarker;
  } catch {
    return {};
  }
}

export function setModTxtFlag(text: string, modName: string, enabled: boolean): string {
  const lines = text.length ? text.split(/\r?\n/) : [];
  const flag = `${modName} : ${enabled ? 1 : 0}`;
  const re = new RegExp(`^${modName}\\s*:`);
  const idx = lines.findIndex((l) => re.test(l.trim()));
  if (idx >= 0) lines[idx] = flag;
  else lines.push(flag);
  return lines.join("\n");
}

export function removeModTxtEntry(text: string, modName: string): string {
  const re = new RegExp(`^${modName}\\s*:`);
  return text
    .split(/\r?\n/)
    .filter((l) => !re.test(l.trim()))
    .join("\n");
}

function parseModTxtEnabled(text: string, modName: string): boolean | null {
  const re = new RegExp(`^${modName}\\s*:\\s*([01])$`);
  for (const line of text.split(/\r?\n/)) {
    const m = line.trim().match(re);
    if (m) return m[1] === "1";
  }
  return null;
}

/** 判斷即時狀態檔的時間戳是否新鮮（預設 15 秒內）。 */
export function isMonitorStateFresh(updatedAtIso: string | null | undefined, nowMs = Date.now()): boolean {
  if (!updatedAtIso) return false;
  const ts = Date.parse(updatedAtIso);
  if (!Number.isFinite(ts)) return false;
  return nowMs - ts <= MONITOR_STATE_STALE_MS && ts - nowMs <= 60_000;
}

/** 將 Lua 橋接器的 liveAction.category 映射到前端統一的 MonitorPalActionCategory。 */
export function mapLuaActionCategory(
  luaCategory: string | null | undefined,
  workSuitability?: string | null,
): MonitorPalActionCategory {
  const cat = (luaCategory ?? "").trim().toLowerCase();
  switch (cat) {
    case "mining":
    case "transporting":
    case "watering":
    case "seeding":
    case "gathering":
    case "lumbering":
    case "kindling":
    case "handcraft":
    case "cooling":
    case "electricity":
    case "medicine":
    case "farming":
    case "spa":
    case "sleeping":
    case "eating":
    case "resting":
    case "moving":
    case "combat":
    case "idle":
      return cat;
    case "hot_spring":
      return "spa";
    case "deforest":
      return "lumbering";
    case "returning":
      return "moving";
    case "slacking":
    case "tantrum":
    case "reviving":
      return "resting";
    case "hibernated":
      return "hibernated";
    case "working":
      return workSuitability ? classifyPalAction(workSuitability) : "handcraft";
    default:
      return workSuitability ? classifyPalAction(workSuitability) : classifyPalAction(cat);
  }
}

/** 將 PalMonitorBridge 輸出的 state.json 正規化為標準 LiveMonitorState。 */
export function parseLiveMonitorPayload(rawText: string): LiveMonitorState | null {
  let obj: Record<string, unknown>;
  try {
    const parsed = JSON.parse(rawText) as unknown;
    if (!parsed || typeof parsed !== "object") return null;
    obj = parsed as Record<string, unknown>;
  } catch {
    return null;
  }

  let updatedAt: string | null = null;
  const tsRaw = obj.updatedAt ?? obj.updated_at ?? obj.timestamp ?? obj.ts;
  if (typeof tsRaw === "number" && Number.isFinite(tsRaw)) {
    const ms = tsRaw > 1e12 ? tsRaw : tsRaw * 1000;
    updatedAt = new Date(ms).toISOString();
  } else if (typeof tsRaw === "string" && Number.isFinite(Date.parse(tsRaw))) {
    updatedAt = new Date(Date.parse(tsRaw)).toISOString();
  }
  if (!updatedAt) return null;

  const rawCamps = Array.isArray(obj.camps)
    ? obj.camps
    : Array.isArray(obj.baseCamps)
      ? obj.baseCamps
      : Array.isArray(obj.base_camps)
        ? obj.base_camps
        : [];

  const numOrUndef = (v: unknown): number | undefined =>
    v !== undefined && v !== null && Number.isFinite(Number(v)) ? Number(v) : undefined;
  const strOrNull = (v: unknown): string | null | undefined =>
    v === undefined ? undefined : v === null ? null : String(v);
  const nonEmptyStrOrNull = (v: unknown): string | null | undefined => {
    if (v === undefined) return undefined;
    if (v === null) return null;
    const s = String(v).trim();
    return s.length > 0 ? s : null;
  };

  const camps: LiveMonitorCamp[] = [];
  for (const rc of rawCamps) {
    if (!rc || typeof rc !== "object") continue;
    const c = rc as Record<string, unknown>;
    const id = String(c.id ?? c.baseCampId ?? c.base_camp_id ?? "").trim();
    if (!id) continue;

    const rawCenter = (c.center ?? c.location ?? c.position) as Record<string, unknown> | undefined;
    const center =
      rawCenter && Number.isFinite(Number(rawCenter.x)) && Number.isFinite(Number(rawCenter.y))
        ? { x: Number(rawCenter.x), y: Number(rawCenter.y), z: Number(rawCenter.z ?? 0) }
        : undefined;

    const rawWorkers = Array.isArray(c.workers) ? c.workers : Array.isArray(c.pals) ? c.pals : [];
    const workers: LiveMonitorWorker[] = [];
    for (const rw of rawWorkers) {
      if (!rw || typeof rw !== "object") continue;
      const w = rw as Record<string, unknown>;
      const instanceId = String(w.instanceId ?? w.instance_id ?? w.id ?? "").trim();
      if (!instanceId) continue;

      const posObj = (w.worldPos ?? w.position ?? w.pos ?? w.location) as Record<string, unknown> | undefined;
      const worldPos =
        posObj && Number.isFinite(Number(posObj.x)) && Number.isFinite(Number(posObj.y))
          ? { x: Number(posObj.x), y: Number(posObj.y), z: Number(posObj.z ?? 0) }
          : null;
      const posOutOfBounds = typeof posObj?.outOfBounds === "boolean" ? posObj.outOfBounds : undefined;

      // Suitabilities map (verified Lua format: { EmitFlame: { level, enabled }, ... })
      let suitabilities: LiveMonitorWorker["suitabilities"];
      if (w.suitabilities && typeof w.suitabilities === "object" && !Array.isArray(w.suitabilities)) {
        suitabilities = {};
        for (const [k, v] of Object.entries(w.suitabilities as Record<string, unknown>)) {
          const st = normalizeWorkSuitability(k);
          if (!st) continue;
          if (typeof v === "boolean") {
            suitabilities[st] = { level: 0, enabled: v };
          } else if (typeof v === "number") {
            suitabilities[st] = { level: v, enabled: v > 0 };
          } else if (v && typeof v === "object") {
            const vo = v as Record<string, unknown>;
            suitabilities[st] = {
              level: Number(vo.level ?? vo.rank ?? 0),
              enabled: vo.enabled !== false && vo.disabled !== true,
            };
          }
        }
      } else if (Array.isArray(w.suitabilities)) {
        suitabilities = {};
        for (const item of w.suitabilities) {
          if (!item || typeof item !== "object") continue;
          const io = item as Record<string, unknown>;
          const st = normalizeWorkSuitability(String(io.type ?? io.suitability ?? io.name ?? ""));
          if (!st) continue;
          suitabilities[st] = {
            level: Number(io.level ?? io.rank ?? 0),
            enabled: io.enabled !== false && io.disabled !== true,
          };
        }
      }

      const disabledSuitabilities = Array.isArray(w.disabledSuitabilities ?? w.disabled_suitabilities)
        ? ((w.disabledSuitabilities ?? w.disabled_suitabilities) as unknown[])
            .map((x) => normalizeWorkSuitability(String(x)))
            .filter((x): x is NonNullable<typeof x> => x !== null)
        : undefined;

      // Live action (verified Lua object: { category, aiActionClass, topActionClass, workSuitability, workingState })
      const liveAction = (w.liveAction && typeof w.liveAction === "object"
        ? (w.liveAction as Record<string, unknown>)
        : null);
      let actionCategory: MonitorPalActionCategory | null = null;
      let actionRaw: string | null | undefined;
      if (liveAction) {
        const luaCat = typeof liveAction.category === "string" ? liveAction.category : null;
        const suitStr = typeof liveAction.workSuitability === "string" && liveAction.workSuitability !== "None"
          ? liveAction.workSuitability
          : null;
        actionCategory = mapLuaActionCategory(luaCat, suitStr);
        if (typeof liveAction.aiActionClass === "string" && liveAction.aiActionClass) {
          actionRaw = liveAction.aiActionClass;
        } else if (luaCat === "hibernated") {
          actionRaw = suitStr ? `Hibernated (${suitStr})` : "Hibernated";
        } else {
          actionRaw = suitStr ?? luaCat;
        }
      } else {
        actionRaw = strOrNull(w.actionRaw ?? w.action_raw ?? w.action ?? w.currentAction ?? w.current_action);
      }

      // Assignment (verified Lua object: { workId, facilityId, concreteModelId, mapObjectId, isFixed, ... } | null)
      const assignObj =
        w.assignment && typeof w.assignment === "object"
          ? (w.assignment as Record<string, unknown>)
          : null;
      let workId = strOrNull(w.workId ?? w.work_id);
      let targetFacilityId = strOrNull(w.targetFacilityId ?? w.target_facility_id);
      let targetFacilityType = strOrNull(w.targetFacilityType ?? w.target_facility_type);
      let fixedFacilityId = strOrNull(w.fixedFacilityId ?? w.fixed_facility_id);
      let fixedFacilityMapObjectId = strOrNull(w.fixedFacilityMapObjectId ?? w.fixed_facility_map_object_id);
      let fixedWorkId = strOrNull(w.fixedWorkId ?? w.fixed_work_id);

      if (w.assignment !== undefined) {
        if (assignObj) {
          workId = nonEmptyStrOrNull(assignObj.workId) ?? null;
          targetFacilityId = nonEmptyStrOrNull(assignObj.facilityId) ?? null;
          targetFacilityType = nonEmptyStrOrNull(assignObj.mapObjectId) ?? nonEmptyStrOrNull(assignObj.assignDefineId) ?? null;
          if (assignObj.isFixed === true) {
            fixedFacilityId = nonEmptyStrOrNull(assignObj.facilityId) ?? null;
            fixedFacilityMapObjectId = nonEmptyStrOrNull(assignObj.mapObjectId) ?? nonEmptyStrOrNull(assignObj.assignDefineId) ?? null;
            fixedWorkId = nonEmptyStrOrNull(assignObj.workId) ?? null;
          } else {
            fixedFacilityId = null;
            fixedFacilityMapObjectId = null;
            fixedWorkId = null;
          }
        } else {
          workId = null;
          targetFacilityId = null;
          targetFacilityType = null;
          fixedFacilityId = null;
          fixedFacilityMapObjectId = null;
          fixedWorkId = null;
        }
      }

      const rawNickname = w.nickName !== undefined ? w.nickName : w.nickname;
      const rawFriendshipPoint = w.friendshipPoint ?? w.friendship_point ?? w.friendship;
      const rawIsLucky = w.isRare ?? w.isLucky ?? w.is_lucky;
      const rawHunger = w.hunger ?? w.hungerType ?? w.hunger_type;
      const rawSick = w.workerSick ?? w.worker_sick ?? w.sickness;
      const rawCond = w.physicalHealth ?? w.physical_health ?? w.condition;
      const rawMaxHp = numOrUndef(w.maxHp ?? w.max_hp);
      const rawMaxStomach = numOrUndef(w.maxStomach ?? w.max_stomach ?? w.maxFullStomach ?? w.max_full_stomach);
      const rawCraftSpeed = numOrUndef(w.craftSpeed ?? w.craft_speed ?? w.workSpeed ?? w.work_speed);
      const rawBaseCraftSpeed = numOrUndef(w.baseCraftSpeed ?? w.base_craft_speed);
      const rawCraftSpeedSoulRank = numOrUndef(w.craftSpeedSoulRank ?? w.craft_speed_soul_rank ?? w.rankCraftSpeed);

      workers.push({
        instanceId,
        characterId: typeof (w.characterId ?? w.character_id) === "string" ? String(w.characterId ?? w.character_id) : undefined,
        nickname: nonEmptyStrOrNull(rawNickname),
        level: numOrUndef(w.level),
        gender:
          w.gender === "male" || w.gender === "female"
            ? w.gender
            : typeof w.gender === "string"
              ? /female/i.test(w.gender)
                ? "female"
                : /male/i.test(w.gender)
                  ? "male"
                  : null
              : undefined,
        rank: numOrUndef(w.rank),
        isBoss: typeof w.isBoss === "boolean" ? w.isBoss : typeof w.is_boss === "boolean" ? w.is_boss : undefined,
        isLucky: typeof rawIsLucky === "boolean" ? rawIsLucky : undefined,
        friendshipRank: numOrUndef(w.friendshipRank ?? w.friendship_rank) ?? undefined,
        friendshipPoint: numOrUndef(rawFriendshipPoint) ?? undefined,
        passives: Array.isArray(w.passives) ? w.passives.map(String) : undefined,
        craftSpeed: rawCraftSpeed != null && rawCraftSpeed > 0 ? rawCraftSpeed : undefined,
        baseCraftSpeed: rawBaseCraftSpeed != null && rawBaseCraftSpeed > 0 ? rawBaseCraftSpeed : undefined,
        craftSpeedSoulRank: rawCraftSpeedSoulRank != null && rawCraftSpeedSoulRank >= 0 ? rawCraftSpeedSoulRank : undefined,
        hp: numOrUndef(w.hp),
        maxHp: rawMaxHp != null && rawMaxHp > 0 ? rawMaxHp : undefined,
        san: numOrUndef(w.sanity ?? w.san),
        stomach: numOrUndef(w.stomach ?? w.fullStomach ?? w.full_stomach),
        maxStomach: rawMaxStomach != null && rawMaxStomach > 0 ? rawMaxStomach : undefined,
        hungerType: rawHunger !== undefined ? normalizeHungerType(String(rawHunger ?? "")) : undefined,
        sickness: rawSick !== undefined ? normalizeSickness(String(rawSick ?? "")) : undefined,
        condition: strOrNull(rawCond),
        actorSpawned: typeof w.actorSpawned === "boolean" ? w.actorSpawned : typeof w.actor_spawned === "boolean" ? w.actor_spawned : undefined,
        actionRaw,
        actionCategory,
        workId,
        targetFacilityId,
        targetFacilityType,
        worldPos,
        outOfBounds: posOutOfBounds,
        stuckSuspected: Boolean(w.stuckSuspected ?? w.stuck_suspected) || Boolean(posOutOfBounds),
        suitabilities,
        disabledSuitabilities,
        fixedFacilityId,
        fixedFacilityMapObjectId,
        fixedWorkId,
        slotIndex: numOrUndef(w.slotIndex ?? w.slot_index),
      });
    }

    // Live facilities (verified Lua format: [{ workId, facilityId, concreteModelId, mapObjectId, assignable, assignedPalIds, position }])
    const facilities: LiveMonitorFacility[] = [];
    if (Array.isArray(c.facilities)) {
      for (const rf of c.facilities) {
        if (!rf || typeof rf !== "object") continue;
        const f = rf as Record<string, unknown>;
        const fid = String(f.facilityId ?? f.id ?? "").trim();
        const mid = String(f.mapObjectId ?? "").trim();
        if (!fid || !mid) continue;
        const fPos = (f.position ?? f.worldPos) as Record<string, unknown> | undefined;
        facilities.push({
          facilityId: fid,
          concreteModelId: nonEmptyStrOrNull(f.concreteModelId) ?? null,
          workId: nonEmptyStrOrNull(f.workId) ?? null,
          mapObjectId: mid,
          assignable: Boolean(f.assignable),
          assignedWorkerIds: Array.isArray(f.assignedPalIds) ? f.assignedPalIds.map(String) : [],
          worldPos:
            fPos && Number.isFinite(Number(fPos.x)) && Number.isFinite(Number(fPos.y))
              ? { x: Number(fPos.x), y: Number(fPos.y), z: Number(fPos.z ?? 0) }
              : null,
        });
      }
    }

    camps.push({
      id,
      name: typeof c.name === "string" ? c.name : undefined,
      guildId: typeof (c.guildId ?? c.guild_id) === "string" ? String(c.guildId ?? c.guild_id) : undefined,
      guildName: typeof (c.guildName ?? c.guild_name) === "string" ? String(c.guildName ?? c.guild_name) : undefined,
      level: c.level != null && Number.isFinite(Number(c.level)) ? Number(c.level) : undefined,
      state: typeof c.state === "string" ? c.state : undefined,
      workerDirectorState: typeof c.workerDirectorState === "string" ? c.workerDirectorState : undefined,
      hasMonitoringStand: typeof c.hasMonitoringStand === "boolean" ? c.hasMonitoringStand : undefined,
      center,
      radius: numOrUndef(c.areaRange ?? c.radius),
      workHardType: normalizeWorkHardType(c.workHardType ?? c.work_hard_type),
      workers,
      facilities: facilities.length > 0 ? facilities : undefined,
    });
  }

  const onlinePlayers: MonitorOnlinePlayer[] = [];
  const rawPlayers = Array.isArray(obj.onlinePlayersList)
    ? obj.onlinePlayersList
    : Array.isArray(obj.online_players)
      ? obj.online_players
      : [];
  for (const rp of rawPlayers) {
    if (!rp || typeof rp !== "object") continue;
    const p = rp as Record<string, unknown>;
    const playerUId = String(p.playerUId ?? p.player_uid ?? p.uid ?? "").trim();
    if (!playerUId) continue;
    onlinePlayers.push({
      playerUId,
      playerId: numOrUndef(p.playerId ?? p.player_id) ?? null,
      playerName: nonEmptyStrOrNull(p.playerName ?? p.player_name ?? p.name) ?? playerUId.slice(0, 8),
      guildId: nonEmptyStrOrNull(p.guildId ?? p.guild_id) ?? null,
    });
  }

  return {
    updatedAt,
    protocolVersion:
      typeof obj.schemaVersion === "number"
        ? obj.schemaVersion
        : typeof obj.protocolVersion === "number"
          ? obj.protocolVersion
          : 1,
    onlinePlayers,
    camps,
  };
}

export async function readLiveMonitorState(
  rec: InstanceRecord,
  ctx: DriverContext,
): Promise<{ state: LiveMonitorState | null; error: string | null }> {
  try {
    const ipcRel = await bridgeIpcDirRel(rec, ctx);
    const stateRel = `${ipcRel}/state.json`;
    if (!(await runtimeExists(rec, ctx, stateRel, "f"))) {
      return { state: null, error: null };
    }
    const raw = await runtimeReadText(rec, ctx, stateRel);
    const parsed = parseLiveMonitorPayload(raw);
    if (!parsed) return { state: null, error: "无法解析 PalMonitorBridge 状态文件" };
    return { state: parsed, error: null };
  } catch (err) {
    return { state: null, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function getMonitorBridgeStatus(
  rec: InstanceRecord,
  ctx: DriverContext,
): Promise<MonitorBridgeStatus> {
  if (serverPlatform(rec) !== "windows") {
    return {
      supported: false,
      reason: "PalMonitorBridge 仅支持 Windows 服务器（需 UE4SS）",
      ue4ssInstalled: false,
      ue4ssVersion: null,
      installed: false,
      enabled: false,
      running: false,
      version: null,
      stale: true,
      lastHeartbeatAt: null,
      lastError: null,
    };
  }
  if (!(await runtimeExists(rec, ctx, WIN64_REL, "d"))) {
    return {
      supported: false,
      reason: "服务器尚未安装完成 — 先启动一次让 agent 下载服务器",
      ue4ssInstalled: false,
      ue4ssVersion: null,
      installed: false,
      enabled: false,
      running: false,
      version: null,
      stale: true,
      lastHeartbeatAt: null,
      lastError: null,
    };
  }

  const modsStatus = await getModsStatus(rec, ctx).catch(() => null);
  const ue4ssInstalled = modsStatus?.ue4ss.installed ?? (await ue4ssPresent(rec, ctx));
  const ue4ssEnabled = modsStatus?.ue4ss.enabled !== false;
  const modsRel = await ue4ssModsRel(rec, ctx);
  const modRel = `${modsRel}/${MONITOR_BRIDGE_MOD_NAME}`;
  const installed = await runtimeExists(rec, ctx, `${modRel}/Scripts/main.lua`, "f");

  let enabled = false;
  if (installed) {
    const hasEnabledTxt = await runtimeExists(rec, ctx, `${modRel}/enabled.txt`, "f");
    const modsTxtRel = `${modsRel}/mods.txt`;
    const txtFlag = (await runtimeExists(rec, ctx, modsTxtRel, "f"))
      ? parseModTxtEnabled(await runtimeReadText(rec, ctx, modsTxtRel), MONITOR_BRIDGE_MOD_NAME)
      : null;
    enabled = (hasEnabledTxt || txtFlag === true) && ue4ssEnabled;
  }

  const marker = installed ? await readBridgeMarker(rec, ctx) : {};
  const { state, error } = await readLiveMonitorState(rec, ctx);
  const fresh = Boolean(state && isMonitorStateFresh(state.updatedAt));

  return {
    supported: true,
    ue4ssInstalled,
    ue4ssVersion: modsStatus?.ue4ss.version ?? marker.ue4ssVersion ?? null,
    installed,
    enabled,
    running: ue4ssInstalled && installed && enabled && fresh,
    version: installed ? marker.version ?? MONITOR_BRIDGE_VERSION : null,
    protocolVersion: state?.protocolVersion,
    stale: !fresh,
    lastHeartbeatAt: state?.updatedAt ?? null,
    lastError: error,
  };
}

/** 安裝（或更新）內建 PalMonitorBridge；缺 UE4SS 時自動安裝 Okaetsu palworld-4.0.0 並套用無頭伺服器設定。 */
export async function installMonitorBridge(
  rec: InstanceRecord,
  ctx: DriverContext,
  opts: { isServerRunning?: boolean } = {},
): Promise<MonitorBridgeInstallResult> {
  const statusBefore = await getMonitorBridgeStatus(rec, ctx);
  if (!statusBefore.supported) {
    throw Object.assign(new Error(statusBefore.reason ?? "不支持安装 PalMonitorBridge"), { statusCode: 409 });
  }

  let ue4ssInstalledNow = false;
  if (!statusBefore.ue4ssInstalled) {
    if (opts.isServerRunning) {
      throw Object.assign(
        new Error("尚未安装 UE4SS；请先停止服务器再安装（运行中时 DLL 文件会被锁定）"),
        { statusCode: 409 },
      );
    }
    await installComponent(rec, ctx, "ue4ss");
    ue4ssInstalledNow = true;
  }

  // Ensure headless server UE4SS-settings.ini flags
  const ue4ssRel = await ue4ssDirRel(rec, ctx);
  const iniRel = `${ue4ssRel}/UE4SS-settings.ini`;
  if (await runtimeExists(rec, ctx, iniRel, "f")) {
    const curIni = await runtimeReadText(rec, ctx, iniRel);
    await runtimeWriteText(rec, ctx, iniRel, patchIniKeys(curIni, HEADLESS_UE4SS_INI_PATCH));
  }

  const modsRel = await ue4ssModsRel(rec, ctx);
  const modRel = `${modsRel}/${MONITOR_BRIDGE_MOD_NAME}`;
  await runtimeMkdir(rec, ctx, `${modRel}/Scripts`);
  await runtimeMkdir(rec, ctx, `${modRel}/ipc`);
  await runtimeWriteText(rec, ctx, `${modRel}/Scripts/main.lua`, MONITOR_BRIDGE_LUA);
  await runtimeWriteText(rec, ctx, `${modRel}/enabled.txt`, "");

  const modsTxtRel = `${modsRel}/mods.txt`;
  const curModsTxt = (await runtimeExists(rec, ctx, modsTxtRel, "f"))
    ? await runtimeReadText(rec, ctx, modsTxtRel)
    : "";
  await runtimeWriteText(rec, ctx, modsTxtRel, enableModsTxt(curModsTxt, [MONITOR_BRIDGE_MOD_NAME]));

  const modsAfter = await getModsStatus(rec, ctx).catch(() => null);
  await runtimeWriteText(
    rec,
    ctx,
    BRIDGE_MARKER_REL,
    JSON.stringify(
      {
        version: MONITOR_BRIDGE_VERSION,
        ue4ssVersion: modsAfter?.ue4ss.version ?? null,
        luaSha256: MONITOR_BRIDGE_LUA_SHA256,
        installedAt: new Date().toISOString(),
      } satisfies BridgeMarker,
      null,
      2,
    ),
  );

  const status = await getMonitorBridgeStatus(rec, ctx);
  return {
    installed: "pal-monitor-bridge",
    version: MONITOR_BRIDGE_VERSION,
    ue4ssInstalled: ue4ssInstalledNow || status.ue4ssInstalled,
    applied: status.running ? "active" : "on-next-restart",
    status,
  };
}

/** 移除 PalMonitorBridge（保留 UE4SS 以免影響其他 Lua 模組）。 */
export async function uninstallMonitorBridge(
  rec: InstanceRecord,
  ctx: DriverContext,
): Promise<MonitorBridgeUninstallResult> {
  const modsRel = await ue4ssModsRel(rec, ctx);
  await runtimeRemove(rec, ctx, `${modsRel}/${MONITOR_BRIDGE_MOD_NAME}`).catch(() => {});
  const modsTxtRel = `${modsRel}/mods.txt`;
  if (await runtimeExists(rec, ctx, modsTxtRel, "f")) {
    const cur = await runtimeReadText(rec, ctx, modsTxtRel);
    await runtimeWriteText(rec, ctx, modsTxtRel, removeModTxtEntry(cur, MONITOR_BRIDGE_MOD_NAME));
  }
  await runtimeRemove(rec, ctx, BRIDGE_MARKER_REL).catch(() => {});
  return {
    removed: "pal-monitor-bridge",
    status: await getMonitorBridgeStatus(rec, ctx),
  };
}

/** 啟用或停用 PalMonitorBridge（不刪檔；修改 enabled.txt 與 mods.txt）。 */
export async function setMonitorBridgeEnabled(
  rec: InstanceRecord,
  ctx: DriverContext,
  enabled: boolean,
): Promise<MonitorBridgeStatus> {
  const status = await getMonitorBridgeStatus(rec, ctx);
  if (!status.supported) {
    throw Object.assign(new Error(status.reason ?? "不支持 PalMonitorBridge"), { statusCode: 409 });
  }
  if (!status.installed) {
    throw Object.assign(new Error("尚未安装 PalMonitorBridge"), { statusCode: 404 });
  }
  const modsRel = await ue4ssModsRel(rec, ctx);
  const modRel = `${modsRel}/${MONITOR_BRIDGE_MOD_NAME}`;
  if (enabled) {
    await runtimeWriteText(rec, ctx, `${modRel}/enabled.txt`, "");
  } else {
    await runtimeRemove(rec, ctx, `${modRel}/enabled.txt`).catch(() => {});
  }
  const modsTxtRel = `${modsRel}/mods.txt`;
  const cur = (await runtimeExists(rec, ctx, modsTxtRel, "f"))
    ? await runtimeReadText(rec, ctx, modsTxtRel)
    : "";
  await runtimeWriteText(rec, ctx, modsTxtRel, setModTxtFlag(cur, MONITOR_BRIDGE_MOD_NAME, enabled));
  return getMonitorBridgeStatus(rec, ctx);
}

/* ── IPC Command Dispatcher (pure vanilla Monitoring Stand writes only) ── */

export type MonitorBridgeCommand =
  | ({ action: "work-hard" } & MonitorWorkHardRequest)
  | ({ action: "suitability" } & MonitorSuitabilityRequest)
  | ({ action: "batch-suitability" } & MonitorBatchSuitabilityRequest)
  | ({ action: "assign" } & MonitorAssignRequest)
  | ({ action: "recall" } & MonitorRecallRequest)
  | ({ action: "warehouse-to-player" } & MonitorWarehouseToPlayerRequest)
  | { action: "player-inventory"; playerUId: string }
  | ({ action: "player-to-warehouse" } & MonitorPlayerToWarehouseRequest)
  | ({ action: "collect-production" } & MonitorCollectProductionRequest)
  | ({ action: "transfer-container" } & MonitorTransferContainerRequest);

interface BridgeResponseEnvelope {
  id?: string;
  ok?: boolean;
  op?: string;
  message?: string;
  code?: string;
  error?: string;
  data?: Record<string, unknown>;
}

export interface BridgeIpcDeps {
  writeCmdAtomic: (content: string) => Promise<void>;
  readRes: (reqId: string) => Promise<string | null>;
  deleteRes: (reqId: string) => Promise<void>;
  sleep: (ms: number) => Promise<void>;
  timeoutMs?: number;
  pollMs?: number;
}

/** 將 API 指令轉成 PalMonitorBridge_main.lua 驗證過的平展 JSON 請求格式。 */
export function buildBridgeCommandPayload(reqId: string, cmd: MonitorBridgeCommand): Record<string, unknown> {
  switch (cmd.action) {
    case "work-hard":
      return {
        id: reqId,
        op: "set_work_hard",
        baseCampId: cmd.baseCampId,
        mode: cmd.mode,
      };
    case "suitability":
      return {
        id: reqId,
        op: "set_suitability",
        baseCampId: cmd.baseCampId,
        palInstanceId: cmd.palInstanceId,
        suitability: cmd.suitability,
        enabled: cmd.enabled,
      };
    case "batch-suitability":
      return {
        id: reqId,
        op: "batch_suitability",
        baseCampId: cmd.baseCampId,
        updates: cmd.updates,
      };
    case "assign": {
      const wantUnassign = !cmd.facilityId && !cmd.workId;
      if (wantUnassign) {
        return {
          id: reqId,
          op: "unassign",
          baseCampId: cmd.baseCampId,
          palInstanceId: cmd.palInstanceId,
        };
      }
      return {
        id: reqId,
        op: "fixed_assign",
        baseCampId: cmd.baseCampId,
        palInstanceId: cmd.palInstanceId,
        ...(cmd.facilityId ? { facilityId: cmd.facilityId } : {}),
        ...(cmd.workId ? { workId: cmd.workId } : {}),
      };
    }
    case "recall":
      return {
        id: reqId,
        op: "recall",
        baseCampId: cmd.baseCampId,
        palInstanceId: cmd.palInstanceId,
        recallMode: cmd.recallMode ?? "respawn",
      };
    case "warehouse-to-player":
      return {
        id: reqId,
        op: "warehouse_to_player",
        baseCampId: cmd.baseCampId,
        playerUId: cmd.playerUId,
        itemId: cmd.itemId,
        count: cmd.count,
        ...(cmd.containerId ? { containerId: cmd.containerId } : {}),
        ...(cmd.includeGuildChest ? { includeGuildChest: true } : {}),
      };
    case "player-inventory":
      return {
        id: reqId,
        op: "player_inventory",
        playerUId: cmd.playerUId,
      };
    case "player-to-warehouse":
      return {
        id: reqId,
        op: "player_to_warehouse",
        baseCampId: cmd.baseCampId,
        playerUId: cmd.playerUId,
        mode: cmd.mode ?? "single",
        ...(cmd.slotIndex !== undefined ? { slotIndex: cmd.slotIndex } : {}),
        ...(cmd.itemId ? { itemId: cmd.itemId } : {}),
        ...(cmd.count !== undefined ? { count: cmd.count } : {}),
        ...(cmd.targetContainerId ? { targetContainerId: cmd.targetContainerId } : {}),
        ...(cmd.depositUnmatched ? { depositUnmatched: true } : {}),
      };
    case "collect-production":
      return {
        id: reqId,
        op: "collect_production",
        baseCampId: cmd.baseCampId,
        facilityId: cmd.facilityId,
        ...(cmd.containerId ? { containerId: cmd.containerId } : {}),
        destination: cmd.destination ?? "warehouse",
        ...(cmd.playerUId ? { playerUId: cmd.playerUId } : {}),
      };
    case "transfer-container":
      return {
        id: reqId,
        op: "transfer_container",
        baseCampId: cmd.baseCampId,
        targetType: cmd.targetType,
        ...(cmd.targetFacilityId ? { targetFacilityId: cmd.targetFacilityId } : {}),
        ...(cmd.targetContainerId ? { targetContainerId: cmd.targetContainerId } : {}),
        itemId: cmd.itemId,
        count: cmd.count,
        ...(cmd.sourceContainerId ? { sourceContainerId: cmd.sourceContainerId } : {}),
      };
  }
}

function mapBridgeError(res: BridgeResponseEnvelope, action: MonitorBridgeCommand["action"]): Error & { statusCode: number; code?: string } {
  const code = (res.code ?? "").toUpperCase();
  const withCode = (msg: string, statusCode: number) =>
    Object.assign(new Error(msg), { statusCode, code: code || undefined });

  if (code === "PLAYER_OFFLINE") {
    return withCode("目标玩家目前不在线，无法操作其背包（PLAYER_OFFLINE）", 409);
  }
  if (code === "INVENTORY_FULL") {
    return withCode("目标背包或容器空间已满，未能移入物品，源容器未扣减（INVENTORY_FULL）", 409);
  }
  if (code === "INSUFFICIENT_ITEMS") {
    return withCode("源容器中可用物品数量不足或为空（INSUFFICIENT_ITEMS）", 409);
  }
  if (code === "CONTAINER_UNAVAILABLE") {
    return withCode("目标容器目前不可操作（可能因据点休眠或容器尚未加载，CONTAINER_UNAVAILABLE）", 409);
  }
  if (code === "NO_WAREHOUSE_CHEST") {
    return withCode("目前据点内没有可用的储物箱（NO_WAREHOUSE_CHEST）", 404);
  }
  if (code === "ACTOR_HIBERNATED") {
    return withCode(
      "据点帕鲁目前处于休眠状态（尚无玩家在据点附近加载区块），固定指派需要活跃据点；请有玩家靠近据点后再操作",
      409,
    );
  }
  if (code === "PALBOX_FULL") {
    return withCode("公会会长的帕鲁箱已满，无法将帕鲁召回至帕鲁箱", 409);
  }
  if (code === "CAMP_NOT_FOUND" || code === "PAL_NOT_FOUND" || code === "FACILITY_NOT_FOUND") {
    return withCode(res.error || res.message || `找不到目标对象 (${code})`, 404);
  }
  if (code === "INVALID_COUNT" || code === "INVALID_ITEM" || code === "INVALID_UPDATES") {
    return withCode(res.error || res.message || `请求参数无效 (${code})`, 400);
  }
  if (code === "ASSIGN_REJECTED") {
    return withCode(
      "此帕鲁无法固定指派至该设施（工作适性不符、等级不足或工位已满）",
      422,
    );
  }
  return withCode(
    res.error || res.message || `监控台操作失败 (${action}${code ? `: ${code}` : ""})`,
    422,
  );
}

/**
 * 透過原子檔案 IPC 傳送單筆原版監控台操作，輪詢 res_<id>.json 並在讀取後立即刪除。
 * 單元測試可直接注入 deps 驗證請求/回應/錯誤碼/逾時路徑。
 */
export async function dispatchMonitorCommand(
  cmd: MonitorBridgeCommand,
  deps: BridgeIpcDeps,
): Promise<MonitorActionResult> {
  const id = crypto.randomBytes(8).toString("hex");
  const payload = buildBridgeCommandPayload(id, cmd);
  await deps.writeCmdAtomic(JSON.stringify(payload));

  const timeoutMs = deps.timeoutMs ?? COMMAND_TIMEOUT_MS;
  const pollMs = deps.pollMs ?? COMMAND_POLL_MS;
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const raw = await deps.readRes(id);
    if (raw) {
      let res: BridgeResponseEnvelope;
      try {
        res = JSON.parse(raw) as BridgeResponseEnvelope;
      } catch {
        // Should not happen with atomic rename, but wait one tick defensively
        await deps.sleep(pollMs);
        continue;
      }
      if (res.id === id) {
        await deps.deleteRes(id).catch(() => {});
        if (res.ok === false) {
          throw mapBridgeError(res, cmd.action);
        }
        return {
          ok: true,
          action: cmd.action,
          message: res.message || "OK",
          updatedAt: new Date().toISOString(),
          applied: res.data,
        };
      }
    }
    await deps.sleep(pollMs);
  }

  throw Object.assign(
    new Error(`PalMonitorBridge 未在 ${Math.round(timeoutMs / 1000)} 秒内响应操作“${cmd.action}” — 请确认服务器与 UE4SS 正常运行`),
    { statusCode: 504 },
  );
}

/** 每個實例的指令序列化互斥鎖：確保同一時間只有一筆指令寫入 cmd.json，不互相覆寫。 */
const instanceMutexes = new Map<string, Promise<unknown>>();

function withInstanceMutex<T>(instanceId: string, fn: () => Promise<T>): Promise<T> {
  const prev = instanceMutexes.get(instanceId) ?? Promise.resolve();
  const next = prev.catch(() => {}).then(fn);
  instanceMutexes.set(
    instanceId,
    next.finally(() => {
      if (instanceMutexes.get(instanceId) === next) instanceMutexes.delete(instanceId);
    }),
  );
  return next;
}

/** 執行 4 項純原版監控台寫入之一（先確認 Bridge 正在運行，並透過互斥鎖與原子 rename 送出指令）。 */
export async function executeMonitorCommand(
  rec: InstanceRecord,
  ctx: DriverContext,
  cmd: MonitorBridgeCommand,
): Promise<MonitorActionResult> {
  const status = await getMonitorBridgeStatus(rec, ctx);
  if (!status.running) {
    throw Object.assign(
      new Error(
        !status.supported
          ? (status.reason ?? "此实例不支持 PalMonitorBridge")
          : !status.installed
            ? "尚未安装 PalMonitorBridge — 当前为只读模式，请先安装并重启服务器以启用实时监控台操作"
            : !status.enabled
              ? "PalMonitorBridge 已停用 — 请启用并重启服务器"
              : "PalMonitorBridge 当前未连接（服务器可能已停止或尚未重启加载模组）— 当前为只读模式",
      ),
      { statusCode: 409 },
    );
  }

  const ipcRel = await bridgeIpcDirRel(rec, ctx);
  await runtimeMkdir(rec, ctx, ipcRel);

  return withInstanceMutex(rec.id, () =>
    dispatchMonitorCommand(cmd, {
      writeCmdAtomic: async (content) => {
        if (rec.backend === "native") {
          const ipcAbs = path.join(serverRoot(rec, ctx), ipcRel);
          fs.mkdirSync(ipcAbs, { recursive: true });
          const tmpAbs = path.join(ipcAbs, "cmd.json.tmp");
          const cmdAbs = path.join(ipcAbs, "cmd.json");
          fs.writeFileSync(tmpAbs, content, "utf8");
          fs.renameSync(tmpAbs, cmdAbs);
        } else {
          await runtimeWriteText(rec, ctx, `${ipcRel}/cmd.json`, content);
        }
      },
      readRes: async (reqId) => {
        const resRel = `${ipcRel}/res_${reqId}.json`;
        if (!(await runtimeExists(rec, ctx, resRel, "f"))) return null;
        return runtimeReadText(rec, ctx, resRel).catch(() => null);
      },
      deleteRes: async (reqId) => {
        await runtimeRemove(rec, ctx, `${ipcRel}/res_${reqId}.json`).catch(() => {});
      },
      sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    }),
  );
}

/** 讀取指定線上玩家的 Common 背包格位（需玩家目前在線且 PalMonitorBridge v1.1.0+ 運行中）。 */
export async function getMonitorPlayerInventory(
  rec: InstanceRecord,
  ctx: DriverContext,
  playerUId: string,
): Promise<MonitorPlayerInventory> {
  const res = await executeMonitorCommand(rec, ctx, { action: "player-inventory", playerUId });
  const d = (res.applied ?? {}) as Record<string, unknown>;
  const rawSlots = Array.isArray(d.slots) ? d.slots : [];
  const slots: MonitorPlayerInventorySlot[] = [];
  for (const rs of rawSlots) {
    if (!rs || typeof rs !== "object") continue;
    const s = rs as Record<string, unknown>;
    const itemId = String(s.itemId ?? "").trim();
    const count = Number(s.count ?? 0);
    if (!itemId || !Number.isFinite(count) || count <= 0) continue;
    slots.push({
      slotIndex: Number.isFinite(Number(s.slotIndex)) ? Number(s.slotIndex) : slots.length,
      itemId,
      count: Math.floor(count),
      maxStackCount: Number.isFinite(Number(s.maxStackCount)) ? Number(s.maxStackCount) : null,
    });
  }
  return {
    playerUId: String(d.playerUId ?? playerUId),
    playerName: String(d.playerName ?? playerUId.slice(0, 8)),
    guildId: typeof d.guildId === "string" && d.guildId ? d.guildId : null,
    containerId: typeof d.containerId === "string" && d.containerId ? d.containerId : null,
    slotCount: Number.isFinite(Number(d.slotCount)) ? Number(d.slotCount) : slots.length,
    usedSlots: Number.isFinite(Number(d.usedSlots)) ? Number(d.usedSlots) : slots.length,
    slots,
    updatedAt: res.updatedAt,
  };
}

/** 組合完整監控台快照（並行抓取 PalMonitorBridge + PalDefender REST + Level.sav 快取）。 */
export async function getMonitorSnapshot(
  rec: InstanceRecord,
  ctx: DriverContext,
  opts: { forceRefresh?: boolean } = {},
): Promise<MonitorSnapshot> {
  const [bridgeStatus, liveRes, pdGuilds, saveRes] = await Promise.all([
    getMonitorBridgeStatus(rec, ctx),
    readLiveMonitorState(rec, ctx),
    getPdGuilds(rec, ctx, true).catch(() => null),
    levelMonitorLoader.loadForInstance(rec, ctx, { forceRefresh: opts.forceRefresh }),
  ]);

  const pdDetails = new Map<string, PdGuildDetail>();
  if (pdGuilds?.available && pdGuilds.guilds.length > 0) {
    // Limit parallel guild detail calls to guilds that actually own bases
    const baseGuilds = pdGuilds.guilds.filter((g) => g.bases.length > 0).slice(0, 12);
    const details = await Promise.all(
      baseGuilds.map((g) => getPdGuild(rec, ctx, g.id).catch(() => null)),
    );
    for (const d of details) {
      if (d?.available) pdDetails.set(normGuid(d.id), d);
    }
  }

  const maxWorkersSetting =
    typeof rec.settings.BaseCampWorkerMaxNum === "number" ? rec.settings.BaseCampWorkerMaxNum : null;

  return buildMonitorSnapshot({
    worldGuid: saveRes.worldGuid,
    saveData: saveRes.data,
    saveMeta: {
      available: saveRes.available,
      levelSavMtime: saveRes.levelSavMtime,
      parsedAt: saveRes.parsedAt,
      cached: saveRes.cached,
      error: saveRes.error,
    },
    pdGuilds,
    pdGuildDetails: pdDetails,
    liveState: bridgeStatus.running ? liveRes.state : null,
    bridgeStatus,
    maxWorkersSetting,
  });
}
