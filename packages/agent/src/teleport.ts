import type { InstanceRecord } from "./store.js";
import { rconExec } from "./rcon.js";

/**
 * PalDefender v1.10.1 RCON 傳送玩家（`tp <來源> <目標玩家|mapX mapY [worldZ]>`）：
 *  - 實測反編譯 PalDefender.dll v1.10.1 確認：
 *      1. `tp` 接收遊戲地圖座標（`worldX = mapY*459 - 123888`, `worldY = mapX*459 + 158000`, `worldZ = inputZ`）。
 *      2. 2-arg `tp <player> <mapX> <mapY>` 會呼叫 `GetFloorHitResultByLocation`（Z=500000 往下射線）；
 *         當目標位於未載入的遠距 World Partition 區塊或海面時，射線失敗並在 `K2_TeleportTo` 前中止，
 *         回覆 `"Failed to find floor for coordinates <x> <y>"`。
 *      3. 3-arg `tp <player> <mapX> <mapY> <worldZ>` 會跳過前置地面射線，直接呼叫 `K2_TeleportTo` +
 *         `AdjustActorToFloor` 並回覆 `"Teleported to <mapX> <mapY> <worldZ>"`。
 *  - 修正重點：
 *      - 嚴格以 PalDefender 真實成功回覆（`/^Teleported\b/i` / `/\bteleported\s+to\b/i`）為準，
 *        絕不吞掉錯誤或硬編碼 `{ output: "OK" }`。
 *      - 2-arg 遇到 `Failed to find floor` 時，先以安全高空 `Z=55000`（550m 高於所有山峰，防穿地）
 *        預傳觸發區塊串流，再於 `800ms / 1500ms / 2500ms` 最多重試 3 次 2-arg 落地。
 */

const TP_EXPLICIT_ERROR_RE =
  /^failed\b|failed to|invalid|unknown command|you need to specify|has no character|not in a guild|does not own|not found|unable to|cannot|no such|not a valid|does not exist|not online|offline|out of bounds|usage:|\berror\b/i;

const TP_SUCCESS_RE = /^(?:successfully\s+)?teleported\b|\bteleported\s+to\b/i;

const TP_FLOOR_ERROR_RE = /failed to find floor|find floor|no floor|ground not found|terrain not loaded/i;

export const DEFAULT_PRELOAD_Z = 55000;
export const DEFAULT_FLOOR_RETRY_DELAYS_MS = [800, 1500, 2500] as const;

export type ParsedTeleportTarget =
  | { kind: "coord2d"; x: number; y: number }
  | { kind: "coord3d"; x: number; y: number; z: number }
  | { kind: "player"; target: string };

export function parseTeleportTarget(raw: string): ParsedTeleportTarget {
  const target = raw.trim();
  const c3 = target.match(/^(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)$/);
  if (c3) {
    return { kind: "coord3d", x: Number(c3[1]), y: Number(c3[2]), z: Number(c3[3]) };
  }
  const c2 = target.match(/^(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)$/);
  if (c2) {
    return { kind: "coord2d", x: Number(c2[1]), y: Number(c2[2]) };
  }
  return { kind: "player", target };
}

export function isTeleportSuccessOutput(output: string): boolean {
  const trimmed = output.trim();
  if (!trimmed) return false;
  if (TP_EXPLICIT_ERROR_RE.test(trimmed)) return false;
  return TP_SUCCESS_RE.test(trimmed);
}

export function isTeleportErrorOutput(output: string): boolean {
  return !isTeleportSuccessOutput(output);
}

export function isFloorNotFoundOutput(output: string): boolean {
  return TP_FLOOR_ERROR_RE.test(output);
}

export class TeleportError extends Error {
  constructor(
    message: string,
    readonly statusCode: number,
    readonly rawOutput: string,
  ) {
    super(message);
    this.name = "TeleportError";
  }
}

export function assertTeleportSucceeded(output: string): string {
  const trimmed = output.trim();
  if (!trimmed) {
    throw new TeleportError("傳送失敗：PalDefender 未回傳任何回應（請確認玩家在線且 RCON 正常）", 502, "");
  }
  if (!isTeleportSuccessOutput(trimmed)) {
    const status = /unknown command/i.test(trimmed) ? 502 : 422;
    throw new TeleportError(`傳送失敗：${trimmed}`, status, trimmed);
  }
  return trimmed;
}

export interface TeleportDeps {
  exec: (rec: InstanceRecord, command: string) => Promise<string>;
  sleep: (ms: number) => Promise<void>;
  /** 2D 傳送遇遠距未載入區塊找無地面時，先預傳到此安全高空 Z（預設 55000 = 550m）觸發 World Partition 載入。 */
  preloadZ?: number;
  /** 高空預傳後的落地重試退避毫秒表（預設 [800, 1500, 2500]）。 */
  retryDelaysMs?: readonly number[];
}

const defaultDeps: Required<TeleportDeps> = {
  exec: (rec, command) => rconExec(rec, command),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  preloadZ: DEFAULT_PRELOAD_Z,
  retryDelaysMs: DEFAULT_FLOOR_RETRY_DELAYS_MS,
};

export interface TeleportResult {
  output: string;
  attempts: number;
  usedPreload?: boolean;
  landedOnFloor?: boolean;
}

export async function executeTeleport(
  rec: InstanceRecord,
  input: { source: string; target: string },
  deps: Partial<TeleportDeps> = {},
): Promise<TeleportResult> {
  const { exec, sleep, preloadZ, retryDelaysMs } = { ...defaultDeps, ...deps };
  const parsed = parseTeleportTarget(input.target);

  if (parsed.kind === "player") {
    const out = await exec(rec, `tp ${input.source} ${parsed.target}`);
    return { output: assertTeleportSucceeded(out), attempts: 1 };
  }

  if (parsed.kind === "coord3d") {
    const out = await exec(rec, `tp ${input.source} ${parsed.x} ${parsed.y} ${parsed.z}`);
    return { output: assertTeleportSucceeded(out), attempts: 1 };
  }

  // 2-arg map coordinate teleport: `tp <source> <mapX> <mapY>`
  const { x, y } = parsed;
  const cmd2d = `tp ${input.source} ${x} ${y}`;

  let attempts = 1;
  const firstOut = await exec(rec, cmd2d);
  if (isTeleportSuccessOutput(firstOut)) {
    return { output: firstOut.trim(), attempts, usedPreload: false, landedOnFloor: true };
  }

  // Unloaded distant World Partition chunk or open water: preload at sky-safe altitude Z=55000,
  // then retry 2-arg ground-snap up to 3 times with backoff.
  if (isFloorNotFoundOutput(firstOut)) {
    attempts += 1;
    const preOut = assertTeleportSucceeded(await exec(rec, `tp ${input.source} ${x} ${y} ${preloadZ}`));

    for (const delayMs of retryDelaysMs) {
      await sleep(delayMs);
      attempts += 1;
      const settleOut = await exec(rec, cmd2d);
      if (isTeleportSuccessOutput(settleOut)) {
        return { output: settleOut.trim(), attempts, usedPreload: true, landedOnFloor: true };
      }
      if (!isFloorNotFoundOutput(settleOut)) {
        // Non-floor failure (e.g. player disconnected mid-teleport) -> surface real error
        assertTeleportSucceeded(settleOut);
      }
    }

    // All floor retries still missed (e.g. open water) — player was safely placed at sky preload altitude
    return {
      output: `${preOut}（已傳送至高空安全點 Z=${preloadZ}，目的地未偵測到地面碰撞）`,
      attempts,
      usedPreload: true,
      landedOnFloor: false,
    };
  }

  // Any other PalDefender failure (offline player, invalid coords, unknown command, etc.)
  assertTeleportSucceeded(firstOut);
  return { output: firstOut.trim(), attempts };
}
