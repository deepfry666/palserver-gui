import { z } from "zod";

/**
 * 據點監控台（Monitoring Stand）共用型別與驗證 schema。
 *
 * 資料來源採三層合併：
 *  1. PalMonitorBridge（UE4SS Lua 模組）：即時帕魯動作/座標/SAN/飽食度/工作適性開關/固定指派/工作強度，並執行 4 項原版監控台寫入。
 *  2. PalDefender REST（/v1/pdapi/guilds, /guild/{id}）：線上據點座標、等級與狀態。
 *  3. Level.sav 唯讀快照（palsav）：飼料箱、醫藥箱、床位/溫泉、產線配方與 9999 滿倉偵測、發電機、孵化器、配種牧場、遠征、研究所、以及據點所有 ItemChest* 倉庫彙整。
 *
 * 當 UE4SS / PalMonitorBridge 未啟用時自動降級為唯讀模式（PalDefender + Level.sav）。
 * 所有寫入操作嚴格限定為遊戲原版監控台能力（禁止作弊回血 / 回 SAN）。
 */

export const MONITOR_BRIDGE_MOD_NAME = "PalMonitorBridge";

/** 監控台支援的 12 項原版工作適性（對應 EPalWorkSuitability）。 */
export const MONITOR_WORK_SUITABILITIES = [
  "EmitFlame",
  "Watering",
  "Seeding",
  "GenerateElectricity",
  "Handcraft",
  "Collection",
  "Deforest",
  "Mining",
  "ProductMedicine",
  "Cool",
  "Transport",
  "MonsterFarm",
] as const;

export type WorkSuitabilityType = (typeof MONITOR_WORK_SUITABILITIES)[number];

/** 監控台工作強度（對應 EPalBaseCampPassiveEffectWorkHardType）。 */
export const MONITOR_WORK_HARD_TYPES = ["Normal", "Hard", "SuperHard"] as const;
export type MonitorWorkHardType = (typeof MONITOR_WORK_HARD_TYPES)[number];

/** 帕魯即時動作分類（供前端狀態膠囊上色與圖示顯示）。 */
export type MonitorPalActionCategory =
  | "mining"
  | "transporting"
  | "watering"
  | "seeding"
  | "gathering"
  | "lumbering"
  | "kindling"
  | "handcraft"
  | "cooling"
  | "electricity"
  | "medicine"
  | "farming"
  | "spa"
  | "sleeping"
  | "eating"
  | "resting"
  | "moving"
  | "combat"
  | "idle"
  | "unknown";

export type MonitorFacilityCategory =
  | "palbox"
  | "monitoring_stand"
  | "feed_box"
  | "medicine_box"
  | "bed"
  | "hot_spring"
  | "chest"
  | "production"
  | "crafting"
  | "power"
  | "incubator"
  | "breeding"
  | "expedition"
  | "lab"
  | "farm"
  | "ranch"
  | "other";

export interface MonitorItemStack {
  itemId: string;
  count: number;
}

export interface MonitorWorkSuitabilityEntry {
  type: WorkSuitabilityType;
  /** 適性等級（0 = 此帕魯不具備此適性；1–5 = 具備，可在監控台切換開關）。 */
  level: number;
  /** 是否允許執行此工作（level === 0 時為 false）。 */
  enabled: boolean;
}

export interface MonitorPalAction {
  category: MonitorPalActionCategory;
  /** 原始 UE/存檔動作或工作類型名稱（如 Work_Mining / Action_Spa）。 */
  raw: string | null;
  workId: string | null;
  targetFacilityId: string | null;
  targetFacilityType: string | null;
}

export interface MonitorLocalPos {
  worldX: number;
  worldY: number;
  worldZ: number;
  /** 相對據點中心的世界座標偏移（Unreal 單位）。 */
  relX: number;
  relY: number;
  /** 歸一化至據點圓圈的 2D 座標（-1..1，x 朝東、y 朝北，對齊遊戲地圖方向）。 */
  normX: number;
  normY: number;
  /** 是否超出據點邊界圓（卡點 / 跑出據點警示）。 */
  outOfBounds: boolean;
  /** 疑似卡住（超出邊界、或長時間空轉/異常座標）。 */
  stuckSuspected: boolean;
}

export interface MonitorFixedAssignment {
  workId: string | null;
  facilityId: string;
  facilityMapObjectId: string;
}

export interface MonitorWorkerPal {
  instanceId: string;
  characterId: string;
  nickname: string | null;
  level: number;
  gender: "male" | "female" | null;
  isBoss: boolean;
  isLucky: boolean;
  /** 濃縮星級（0/1 = 0 星，5 = 4 星）。 */
  rank: number;
  friendshipRank: number | null;
  friendshipPoint: number | null;
  passives: string[];
  hp: number | null;
  maxHp: number | null;
  /** 即時 SAN 值（0–100）。 */
  san: number | null;
  maxSan: number;
  /** 即時飽食度數值。 */
  stomach: number | null;
  maxStomach: number | null;
  /** 飽食度百分比（0–100）。 */
  stomachPct: number | null;
  /** 飢餓狀態（如 Default / Hunger / Starvation）。 */
  hungerType: string | null;
  /** 異常疾病名稱（健康為 null，如 Cold / Sprain / Depression / Fracture / Weakness / Overfull / Bulimia / GastricUlcer）。 */
  sickness: string | null;
  condition: string | null;
  action: MonitorPalAction;
  position: MonitorLocalPos | null;
  /** 固定照 MONITOR_WORK_SUITABILITIES 順序排列的 12 項適性開關。 */
  suitabilities: MonitorWorkSuitabilityEntry[];
  disabledSuitabilities: WorkSuitabilityType[];
  fixedAssignment: MonitorFixedAssignment | null;
  slotIndex: number | null;
  source: "live" | "merged" | "save";
}

export interface MonitorFeedBox {
  facilityId: string;
  mapObjectId: string;
  containerId: string | null;
  slotCount: number;
  usedSlots: number;
  totalFoodCount: number;
  items: MonitorItemStack[];
}

export interface MonitorMedicineBox {
  facilityId: string;
  mapObjectId: string;
  containerId: string | null;
  slotCount: number;
  usedSlots: number;
  totalCount: number;
  items: MonitorItemStack[];
}

export interface MonitorLogistics {
  feedBoxes: MonitorFeedBox[];
  totalFoodCount: number;
  foodBreakdown: MonitorItemStack[];
  medicineBoxes: MonitorMedicineBox[];
  hasMedicineBox: boolean;
  medicineTotalCount: number;
  medicineItems: MonitorItemStack[];
  beds: {
    total: number;
    workers: number;
    deficit: number;
    byType: Record<string, number>;
  };
  hotSprings: {
    total: number;
    highGrade: number;
    regular: number;
    workersPerSpring: number | null;
  };
  monitoringStandPresent: boolean;
  palBoxId: string | null;
}

export interface MonitorProductionSite {
  facilityId: string;
  mapObjectId: string;
  category: "mining" | "logging" | "farming" | "ranch" | "oil" | "other";
  containerId: string | null;
  items: MonitorItemStack[];
  totalCount: number;
  /** 是否有任一格達 9999（滿倉停止採集警示）。 */
  isFull9999: boolean;
  maxStackCount: number;
  assignedWorkers: string[];
}

export interface MonitorCraftingStation {
  facilityId: string;
  mapObjectId: string;
  category: "cooking" | "smelting" | "crafting" | "medicine" | "milling" | "sphere" | "other";
  activeRecipeId: string | null;
  targetCount: number | null;
  remainingCount: number | null;
  completedCount: number | null;
  progressPct: number | null;
  outputItems: MonitorItemStack[];
  assignedWorkers: string[];
}

export interface MonitorPowerGenerator {
  facilityId: string;
  mapObjectId: string;
  currentEnergy: number;
  maxEnergy: number;
  pct: number;
}

export interface MonitorPowerStatus {
  hasGenerator: boolean;
  generators: MonitorPowerGenerator[];
  totalCurrentEnergy: number;
  totalMaxEnergy: number;
  chargePct: number | null;
}

export interface MonitorIncubator {
  facilityId: string;
  mapObjectId: string;
  eggItemId: string | null;
  remainingSeconds: number | null;
  progressPct: number | null;
  temperatureStatus: string | null;
  ready: boolean;
}

export interface MonitorBreedingFarm {
  facilityId: string;
  mapObjectId: string;
  parentInstanceIds: string[];
  cakeCount: number;
  progressPct: number | null;
  eggCount: number;
}

export interface MonitorExpedition {
  facilityId: string;
  mapObjectId: string;
  expeditionId: string | null;
  status: "idle" | "running" | "completed";
  remainingSeconds: number | null;
  progressPct: number | null;
  rewardCount: number;
}

export interface MonitorLabResearchEntry {
  id: string;
  workAmount: number;
  requiredWorkAmount: number | null;
  progressPct: number | null;
  completed: boolean;
}

export interface MonitorLabResearch {
  hasLab: boolean;
  currentResearchId: string | null;
  currentWorkAmount: number | null;
  requiredWorkAmount: number | null;
  progressPct: number | null;
  /** 目前研究已達 100% 等待領取，或沒有進行中的研究。 */
  readyToClaim: boolean;
  completedCount: number;
  entries: MonitorLabResearchEntry[];
}

export interface MonitorProduction {
  gatheringSites: MonitorProductionSite[];
  craftingStations: MonitorCraftingStation[];
  power: MonitorPowerStatus;
  incubators: MonitorIncubator[];
  breedingFarms: MonitorBreedingFarm[];
  expeditions: MonitorExpedition[];
  labResearch: MonitorLabResearch | null;
}

export interface MonitorFacility {
  id: string;
  mapObjectId: string;
  category: MonitorFacilityCategory;
  position: {
    worldX: number;
    worldY: number;
    worldZ: number;
    relX: number;
    relY: number;
    normX: number;
    normY: number;
  };
  /** 是否可在監控台進行帕魯固定指派。 */
  assignable: boolean;
  workIds: string[];
  assignedWorkerIds: string[];
  requiredSuitability: WorkSuitabilityType | null;
  badge?: string | null;
}

export interface MonitorWarehouseItem {
  itemId: string;
  totalCount: number;
  chestCount: number;
}

export interface MonitorWarehouse {
  chestCount: number;
  totalSlots: number;
  usedSlots: number;
  totalItems: number;
  uniqueItemKinds: number;
  items: MonitorWarehouseItem[];
  guildChest: {
    containerId: string;
    items: MonitorItemStack[];
    totalItems: number;
  } | null;
}

export type MonitorAlertCode =
  | "sick_pals"
  | "low_san"
  | "starving_pals"
  | "medicine_box_empty"
  | "medicine_box_missing"
  | "feed_box_low"
  | "feed_box_empty"
  | "storage_full_9999"
  | "lab_ready"
  | "bed_deficit"
  | "power_low"
  | "stuck_pals"
  | "bridge_inactive";

export interface MonitorAlert {
  id: string;
  severity: "critical" | "warning" | "info";
  code: MonitorAlertCode;
  count?: number;
  detail?: string;
  targetIds?: string[];
}

export interface MonitorBaseCamp {
  id: string;
  name: string;
  guildId: string;
  guildName: string;
  level: number | null;
  state: string;
  /** UE WorkerDirector 狀態（Init / WaitForLoadingAround / Active；即時橋接器提供）。 */
  workerDirectorState?: string | null;
  center: { x: number; y: number; z: number };
  mapCoord: { x: number; y: number };
  radius: number;
  workHardType: MonitorWorkHardType;
  workHardSource: "live" | "save" | "default";
  workerCount: number;
  maxWorkers: number | null;
  workers: MonitorWorkerPal[];
  logistics: MonitorLogistics;
  production: MonitorProduction;
  facilities: MonitorFacility[];
  warehouse: MonitorWarehouse;
  alerts: MonitorAlert[];
}

export interface MonitorBridgeStatus {
  supported: boolean;
  reason?: string;
  ue4ssInstalled: boolean;
  ue4ssVersion: string | null;
  installed: boolean;
  enabled: boolean;
  /** true = 橋接器正在運行且即時資料新鮮，可執行原版監控台寫入。 */
  running: boolean;
  version: string | null;
  protocolVersion?: number;
  stale: boolean;
  lastHeartbeatAt: string | null;
  lastError: string | null;
}

export interface MonitorSnapshot {
  generatedAt: string;
  worldGuid: string | null;
  /** true = UE4SS / PalMonitorBridge 未啟用，目前為 PalDefender + Level.sav 唯讀降級模式。 */
  readOnly: boolean;
  bridge: MonitorBridgeStatus;
  sources: {
    bridge: { active: boolean; updatedAt: string | null; stale: boolean; error: string | null };
    paldefender: { active: boolean; updatedAt: string | null; error: string | null };
    save: { available: boolean; levelSavMtime: string | null; parsedAt: string | null; cached: boolean; error: string | null };
  };
  camps: MonitorBaseCamp[];
}

/* ── Write endpoint schemas & responses (pure vanilla Monitoring Stand only) ── */

export const MonitorBridgeEnabledSchema = z
  .object({
    enabled: z.boolean(),
  })
  .strict();
export type MonitorBridgeEnabledRequest = z.infer<typeof MonitorBridgeEnabledSchema>;

export const MonitorWorkHardSchema = z
  .object({
    baseCampId: z.string().trim().min(1).max(64),
    mode: z.enum(MONITOR_WORK_HARD_TYPES),
  })
  .strict();
export type MonitorWorkHardRequest = z.infer<typeof MonitorWorkHardSchema>;

export const MonitorSuitabilitySchema = z
  .object({
    baseCampId: z.string().trim().min(1).max(64),
    palInstanceId: z.string().trim().min(1).max(64),
    suitability: z.enum(MONITOR_WORK_SUITABILITIES),
    enabled: z.boolean(),
  })
  .strict();
export type MonitorSuitabilityRequest = z.infer<typeof MonitorSuitabilitySchema>;

export const MonitorAssignSchema = z
  .object({
    baseCampId: z.string().trim().min(1).max(64),
    palInstanceId: z.string().trim().min(1).max(64),
    /** 目標設施 InstanceId；傳 null 表示取消固定指派，恢復自由工作。 */
    facilityId: z.string().trim().min(1).max(64).nullable(),
    workId: z.string().trim().min(1).max(64).nullable().optional(),
  })
  .strict();
export type MonitorAssignRequest = z.infer<typeof MonitorAssignSchema>;

export const MonitorRecallSchema = z
  .object({
    baseCampId: z.string().trim().min(1).max(64),
    palInstanceId: z.string().trim().min(1).max(64),
    /** respawn（預設）：先收回帕魯箱再立刻放回工作槽重置卡點；to_palbox：僅收回帕魯箱。 */
    recallMode: z.enum(["respawn", "to_palbox"]).optional(),
  })
  .strict();
export type MonitorRecallRequest = z.infer<typeof MonitorRecallSchema>;

export interface MonitorBridgeInstallResult {
  installed: "pal-monitor-bridge";
  version: string;
  ue4ssInstalled: boolean;
  applied: "on-next-restart" | "active";
  status: MonitorBridgeStatus;
}

export interface MonitorBridgeUninstallResult {
  removed: "pal-monitor-bridge";
  status: MonitorBridgeStatus;
}

export interface MonitorActionResult {
  ok: boolean;
  action: "work-hard" | "suitability" | "assign" | "recall";
  message: string;
  updatedAt: string;
  applied?: Record<string, unknown>;
}
