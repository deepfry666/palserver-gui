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
  | "hibernated"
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
  /** 適性等級（0 = 此帕魯不具備此適性；1–10 = 具備，Palworld 1.0+ 上限為 Lv10，可在監控台切換開關）。 */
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
  /** 工作速度（工速；已含詞條與帕魯之魂加成，優先取 UE4SS 即時值，缺省時由存檔推算）。 */
  craftSpeed: number | null;
  /** 帕魯之魂工作速度強化等級（Rank_CraftSpeed，0–20，每級 +3%）。 */
  craftSpeedSoulRank?: number | null;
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
  containerId?: string | null;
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

export interface MonitorOnlinePlayer {
  playerUId: string;
  playerId?: number | null;
  playerName: string;
  guildId: string | null;
}

export interface MonitorPlayerInventorySlot {
  slotIndex: number;
  itemId: string;
  count: number;
  maxStackCount?: number | null;
}

export interface MonitorPlayerInventory {
  playerUId: string;
  playerName: string;
  guildId: string | null;
  containerId: string | null;
  slotCount: number;
  usedSlots: number;
  slots: MonitorPlayerInventorySlot[];
  updatedAt: string;
}

export interface MonitorSnapshot {
  generatedAt: string;
  worldGuid: string | null;
  /** true = UE4SS / PalMonitorBridge 未啟用，目前為 PalDefender + Level.sav 唯讀降級模式。 */
  readOnly: boolean;
  bridge: MonitorBridgeStatus;
  /** 即時線上玩家清單（由 PalMonitorBridge v1.1.0 提供；唯讀/未連線時為空陣列）。 */
  onlinePlayers?: MonitorOnlinePlayer[];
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

export const MonitorWarehouseToPlayerSchema = z
  .object({
    baseCampId: z.string().trim().min(1).max(64),
    playerUId: z.string().trim().min(1).max(64),
    itemId: z.string().trim().min(1).max(128),
    count: z.number().int().min(1).max(999_999),
    /** 可選：指定單一儲物箱 containerId；不傳則在該據點儲物箱中自動跨箱彙整提取。 */
    containerId: z.string().trim().min(1).max(64).optional(),
    /** 是否從公會箱提取（預設 false，僅據點儲物箱）。 */
    includeGuildChest: z.boolean().optional(),
  })
  .strict();
export type MonitorWarehouseToPlayerRequest = z.infer<typeof MonitorWarehouseToPlayerSchema>;

export const MonitorPlayerInventoryQuerySchema = z
  .object({
    playerUId: z.string().trim().min(1).max(64),
  })
  .strict();
export type MonitorPlayerInventoryQuery = z.infer<typeof MonitorPlayerInventoryQuerySchema>;

export const MonitorPlayerToWarehouseSchema = z
  .object({
    baseCampId: z.string().trim().min(1).max(64),
    playerUId: z.string().trim().min(1).max(64),
    /** quick_stack：優先堆疊到據點內已有同類物品的箱子；single：將單格或指定物品存入儲物箱。 */
    mode: z.enum(["quick_stack", "single"]).default("single"),
    slotIndex: z.number().int().min(0).max(512).optional(),
    itemId: z.string().trim().min(1).max(128).optional(),
    count: z.number().int().min(1).max(999_999).optional(),
    targetContainerId: z.string().trim().min(1).max(64).optional(),
    /** quick_stack 模式下，是否也把倉庫尚無同類物品的格位存入有空位的箱子（預設 false）。 */
    depositUnmatched: z.boolean().optional(),
  })
  .strict();
export type MonitorPlayerToWarehouseRequest = z.infer<typeof MonitorPlayerToWarehouseSchema>;

export const MonitorCollectProductionSchema = z
  .object({
    baseCampId: z.string().trim().min(1).max(64),
    facilityId: z.string().trim().min(1).max(64),
    containerId: z.string().trim().min(1).max(64).optional(),
    destination: z.enum(["warehouse", "player"]).default("warehouse"),
    playerUId: z.string().trim().min(1).max(64).optional(),
  })
  .strict();
export type MonitorCollectProductionRequest = z.infer<typeof MonitorCollectProductionSchema>;

export const MonitorTransferContainerSchema = z
  .object({
    baseCampId: z.string().trim().min(1).max(64),
    targetType: z.enum(["breeding", "feed_box", "medicine_box", "container"]),
    targetFacilityId: z.string().trim().min(1).max(64).optional(),
    targetContainerId: z.string().trim().min(1).max(64).optional(),
    itemId: z.string().trim().min(1).max(128),
    count: z.number().int().min(1).max(999_999),
    sourceContainerId: z.string().trim().min(1).max(64).optional(),
  })
  .strict();
export type MonitorTransferContainerRequest = z.infer<typeof MonitorTransferContainerSchema>;

export const MonitorBatchSuitabilityEntrySchema = z
  .object({
    palInstanceId: z.string().trim().min(1).max(64),
    suitability: z.enum(MONITOR_WORK_SUITABILITIES),
    enabled: z.boolean(),
  })
  .strict();
export type MonitorBatchSuitabilityEntry = z.infer<typeof MonitorBatchSuitabilityEntrySchema>;

export const MonitorBatchSuitabilitySchema = z
  .object({
    baseCampId: z.string().trim().min(1).max(64),
    updates: z.array(MonitorBatchSuitabilityEntrySchema).min(1).max(600),
  })
  .strict();
export type MonitorBatchSuitabilityRequest = z.infer<typeof MonitorBatchSuitabilitySchema>;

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

export type MonitorActionKind =
  | "work-hard"
  | "suitability"
  | "batch-suitability"
  | "assign"
  | "recall"
  | "warehouse-to-player"
  | "player-inventory"
  | "player-to-warehouse"
  | "collect-production"
  | "transfer-container";

export interface MonitorActionResult {
  ok: boolean;
  action: MonitorActionKind;
  message: string;
  updatedAt: string;
  applied?: Record<string, unknown>;
}

/* ── Passive work-speed modifiers & concise tooltip metadata ── */

/** 帕魯工作速度基礎預設值（Palworld 遊戲內帕魯無詞條/靈魂時為 70）。 */
export const DEFAULT_PAL_BASE_CRAFT_SPEED = 70;

/** 影響帕魯工作速度（CraftSpeed）的詞條加成倍率（小數，例如 0.5 = +50%）。 */
export const PASSIVE_WORK_SPEED_MODIFIERS: Readonly<Record<string, number>> = {
  WorldTree_CraftSpeed: 0.9,
  CraftSpeed_up3: 0.75,
  CraftSpeed_up2: 0.5,
  PAL_CorporateSlave: 0.3,
  CraftSpeed_up1: 0.2,
  Rare: 0.15,
  PAL_conceited: 0.1,
  CraftSpeed_down1: -0.1,
  PAL_rude: -0.1,
  CraftSpeed_down2: -0.3,
  Noukin: -0.5,
};

/** 依基礎工速、帕魯之魂等級（每級 +3%）與詞條清單估算帕魯工作速度。 */
export function estimatePalCraftSpeed(opts: {
  baseCraftSpeed?: number | null;
  soulRank?: number | null;
  passives?: readonly string[];
}): number {
  const base =
    opts.baseCraftSpeed != null && Number.isFinite(opts.baseCraftSpeed) && opts.baseCraftSpeed > 0
      ? opts.baseCraftSpeed
      : DEFAULT_PAL_BASE_CRAFT_SPEED;
  const soulRank =
    opts.soulRank != null && Number.isFinite(opts.soulRank) && opts.soulRank > 0
      ? Math.min(20, Math.floor(opts.soulRank))
      : 0;
  let passiveBonus = 0;
  if (opts.passives) {
    for (const p of opts.passives) {
      const mod = PASSIVE_WORK_SPEED_MODIFIERS[p];
      if (mod) passiveBonus += mod;
    }
  }
  const mult = Math.max(0.1, 1 + soulRank * 0.03 + passiveBonus);
  return Math.max(1, Math.round(base * mult));
}

export interface MonitorPassiveEffect {
  zhTW: string;
  zhCN: string;
  en: string;
  ja: string;
}

/** 常見工作 / 據點 / 戰鬥 / 移動詞條精簡效果說明（供監控台詞條 hover 提示）。 */
export const MONITOR_PASSIVE_EFFECTS: Readonly<Record<string, MonitorPassiveEffect>> = {
  // Work speed
  WorldTree_CraftSpeed: { zhTW: "工速 +90%，SAN 消耗 +15%", zhCN: "工速 +90%，SAN 消耗 +15%", en: "Work Speed +90%, SAN drain +15%", ja: "作業速度 +90%、SAN 減少 +15%" },
  CraftSpeed_up3: { zhTW: "工速 +75%", zhCN: "工速 +75%", en: "Work Speed +75%", ja: "作業速度 +75%" },
  CraftSpeed_up2: { zhTW: "工速 +50%", zhCN: "工速 +50%", en: "Work Speed +50%", ja: "作業速度 +50%" },
  PAL_CorporateSlave: { zhTW: "工速 +30%，攻擊 -30%", zhCN: "工速 +30%，攻击 -30%", en: "Work Speed +30%, Attack -30%", ja: "作業速度 +30%、攻撃 -30%" },
  CraftSpeed_up1: { zhTW: "工速 +20%", zhCN: "工速 +20%", en: "Work Speed +20%", ja: "作業速度 +20%" },
  Rare: { zhTW: "工速 +15%，攻擊 +15%", zhCN: "工速 +15%，攻击 +15%", en: "Work Speed +15%, Attack +15%", ja: "作業速度 +15%、攻撃 +15%" },
  PAL_conceited: { zhTW: "工速 +10%，防禦 -10%", zhCN: "工速 +10%，防御 -10%", en: "Work Speed +10%, Defense -10%", ja: "作業速度 +10%、防御 -10%" },
  CraftSpeed_down1: { zhTW: "工速 -10%", zhCN: "工速 -10%", en: "Work Speed -10%", ja: "作業速度 -10%" },
  CraftSpeed_down2: { zhTW: "工速 -30%", zhCN: "工速 -30%", en: "Work Speed -30%", ja: "作業速度 -30%" },
  Noukin: { zhTW: "攻擊 +30%，工速 -50%", zhCN: "攻击 +30%，工速 -50%", en: "Attack +30%, Work Speed -50%", ja: "攻撃 +30%、作業速度 -50%" },
  PAL_rude: { zhTW: "攻擊 +15%，工速 -10%", zhCN: "攻击 +15%，工速 -10%", en: "Attack +15%, Work Speed -10%", ja: "攻撃 +15%、作業速度 -10%" },
  // SAN
  PAL_Sanity_Down_3: { zhTW: "SAN 下降 -20%", zhCN: "SAN 下降 -20%", en: "SAN drops 20% slower", ja: "SAN 減少 -20%" },
  PAL_Sanity_Down_2: { zhTW: "SAN 下降 -15%", zhCN: "SAN 下降 -15%", en: "SAN drops 15% slower", ja: "SAN 減少 -15%" },
  PAL_Sanity_Down_1: { zhTW: "SAN 下降 -10%", zhCN: "SAN 下降 -10%", en: "SAN drops 10% slower", ja: "SAN 減少 -10%" },
  PAL_Sanity_Up_1: { zhTW: "SAN 下降 +10%", zhCN: "SAN 下降 +10%", en: "SAN drops 10% faster", ja: "SAN 減少 +10%" },
  PAL_Sanity_Up_2: { zhTW: "SAN 下降 +15%", zhCN: "SAN 下降 +15%", en: "SAN drops 15% faster", ja: "SAN 減少 +15%" },
  // Hunger
  PAL_FullStomach_Down_3: { zhTW: "飽食度下降 -20%", zhCN: "饱食度下降 -20%", en: "Hunger drops 20% slower", ja: "満腹度減少 -20%" },
  PAL_FullStomach_Down_2: { zhTW: "飽食度下降 -15%", zhCN: "饱食度下降 -15%", en: "Hunger drops 15% slower", ja: "満腹度減少 -15%" },
  PAL_FullStomach_Down_1: { zhTW: "飽食度下降 -10%", zhCN: "饱食度下降 -10%", en: "Hunger drops 10% slower", ja: "満腹度減少 -10%" },
  PAL_FullStomach_Up_1: { zhTW: "飽食度下降 +10%", zhCN: "饱食度下降 +10%", en: "Hunger drops 10% faster", ja: "満腹度減少 +10%" },
  PAL_FullStomach_Up_2: { zhTW: "飽食度下降 +15%", zhCN: "饱食度下降 +15%", en: "Hunger drops 15% faster", ja: "満腹度減少 +15%" },
  // Schedule & Base utility
  Nocturnal: { zhTW: "夜間不睡持續工作", zhCN: "夜间不睡持续工作", en: "Works through the night without sleeping", ja: "夜も眠らず作業を続ける" },
  Vampire: { zhTW: "吸血回復；夜間不睡持續工作", zhCN: "吸血回复；夜间不睡持续工作", en: "Lifesteal; works through the night", ja: "HP吸収・夜も眠らず作業" },
  NightOwl: { zhTW: "白天易打盹、夜間活動", zhCN: "白天易打盹、夜间活动", en: "Sleeps during the day, active at night", ja: "昼に眠り夜に活動する" },
  Test_PalEgg_HatchingSpeed_Up: { zhTW: "配種產蛋速度 +100%", zhCN: "配种产蛋速度 +100%", en: "Breeding speed +100%", ja: "配合の産卵速度 +100%" },
  WorkSuitabilityAddRank_MonsterFarm_1: { zhTW: "牧場適性 +1", zhCN: "牧场适性 +1", en: "Farming suitability +1", ja: "牧場適性 +1" },
  WorkSuitabilityAddRank_MonsterFarm_2: { zhTW: "牧場適性 +2", zhCN: "牧场适性 +2", en: "Farming suitability +2", ja: "牧場適性 +2" },
  TrainerWorkSpeed_UP_1: { zhTW: "玩家工速 +25%", zhCN: "玩家工速 +25%", en: "Player Work Speed +25%", ja: "プレイヤー作業速度 +25%" },
  TrainerLogging_up1: { zhTW: "玩家伐木效率 +25%", zhCN: "玩家伐木效率 +25%", en: "Player Logging +25%", ja: "プレイヤー伐採効率 +25%" },
  TrainerMining_up1: { zhTW: "玩家採礦效率 +25%", zhCN: "玩家采矿效率 +25%", en: "Player Mining +25%", ja: "プレイヤー採掘効率 +25%" },
  // Movement
  MoveSpeed_up_3: { zhTW: "移動速度 +30%", zhCN: "移动速度 +30%", en: "Movement Speed +30%", ja: "移動速度 +30%" },
  MoveSpeed_up_2: { zhTW: "移動速度 +20%", zhCN: "移动速度 +20%", en: "Movement Speed +20%", ja: "移動速度 +20%" },
  MoveSpeed_up_1: { zhTW: "移動速度 +10%", zhCN: "移动速度 +10%", en: "Movement Speed +10%", ja: "移動速度 +10%" },
  Legend: { zhTW: "攻擊 +20%，防禦 +20%，移速 +15%", zhCN: "攻击 +20%，防御 +20%，移速 +15%", en: "Attack +20%, Defense +20%, Move Speed +15%", ja: "攻撃 +20%、防御 +20%、移動速度 +15%" },
  // Combat & Defense
  PAL_ALLAttack_up3: { zhTW: "攻擊 +30%，防禦 +5%", zhCN: "攻击 +30%，防御 +5%", en: "Attack +30%, Defense +5%", ja: "攻撃 +30%、防御 +5%" },
  PAL_ALLAttack_up2: { zhTW: "攻擊 +20%", zhCN: "攻击 +20%", en: "Attack +20%", ja: "攻撃 +20%" },
  PAL_ALLAttack_up1: { zhTW: "攻擊 +10%", zhCN: "攻击 +10%", en: "Attack +10%", ja: "攻撃 +10%" },
  PAL_ALLAttack_down1: { zhTW: "攻擊 -10%", zhCN: "攻击 -10%", en: "Attack -10%", ja: "攻撃 -10%" },
  PAL_ALLAttack_down2: { zhTW: "攻擊 -20%", zhCN: "攻击 -20%", en: "Attack -20%", ja: "攻撃 -20%" },
  PAL_oraora: { zhTW: "攻擊 +10%，防禦 -10%", zhCN: "攻击 +10%，防御 -10%", en: "Attack +10%, Defense -10%", ja: "攻撃 +10%、防御 -10%" },
  PAL_sadist: { zhTW: "攻擊 +15%，防禦 -15%", zhCN: "攻击 +15%，防御 -15%", en: "Attack +15%, Defense -15%", ja: "攻撃 +15%、防御 -15%" },
  PAL_masochist: { zhTW: "防禦 +15%，攻擊 -15%", zhCN: "防御 +15%，攻击 -15%", en: "Defense +15%, Attack -15%", ja: "防御 +15%、攻撃 -15%" },
  Deffence_up3: { zhTW: "防禦 +30%", zhCN: "防御 +30%", en: "Defense +30%", ja: "防御 +30%" },
  Deffence_up2: { zhTW: "防禦 +20%", zhCN: "防御 +20%", en: "Defense +20%", ja: "防御 +20%" },
  Deffence_up1: { zhTW: "防禦 +10%", zhCN: "防御 +10%", en: "Defense +10%", ja: "防御 +10%" },
  Deffence_down1: { zhTW: "防禦 -10%", zhCN: "防御 -10%", en: "Defense -10%", ja: "防御 -10%" },
  Deffence_down2: { zhTW: "防禦 -20%", zhCN: "防御 -20%", en: "Defense -20%", ja: "防御 -20%" },
  CoolTimeReduction_Up_1: { zhTW: "主動技冷卻 -30%，攻擊 +10%", zhCN: "主动技冷却 -30%，攻击 +10%", en: "Skill Cooldown -30%, Attack +10%", ja: "CT短縮 +30%、攻撃 +10%" },
  CoolTimeReduction_Up_2: { zhTW: "主動技冷卻 -15%", zhCN: "主动技冷却 -15%", en: "Skill Cooldown -15%", ja: "CT短縮 +15%" },
  CoolTimeReduction_Down_1: { zhTW: "主動技冷卻 +15%", zhCN: "主动技冷却 +15%", en: "Skill Cooldown +15%", ja: "CT延長 +15%" },
  Stamina_Up_3: { zhTW: "最大體力 +75%", zhCN: "最大体力 +75%", en: "Max Stamina +75%", ja: "最大スタミナ +75%" },
  Stamina_Up_1: { zhTW: "最大體力 +50%", zhCN: "最大体力 +50%", en: "Max Stamina +50%", ja: "最大スタミナ +50%" },
  Stamina_Up_2: { zhTW: "最大體力 +25%", zhCN: "最大体力 +25%", en: "Max Stamina +25%", ja: "最大スタミナ +25%" },
  Stamina_Down_1: { zhTW: "最大體力 -25%", zhCN: "最大体力 -25%", en: "Max Stamina -25%", ja: "最大スタミナ -25%" },
  // Elemental attack boosts (+20% / +10% / +30%)
  ElementBoost_Earth_2_PAL: { zhTW: "地屬性攻擊 +20%", zhCN: "地属性攻击 +20%", en: "Earth Attack +20%", ja: "地属性攻撃 +20%" },
  ElementBoost_Fire_2_PAL: { zhTW: "火屬性攻擊 +20%", zhCN: "火属性攻击 +20%", en: "Fire Attack +20%", ja: "炎属性攻撃 +20%" },
  ElementBoost_Aqua_2_PAL: { zhTW: "水屬性攻擊 +20%", zhCN: "水属性攻击 +20%", en: "Water Attack +20%", ja: "水属性攻撃 +20%" },
  ElementBoost_Leaf_2_PAL: { zhTW: "草屬性攻擊 +20%", zhCN: "草属性攻击 +20%", en: "Grass Attack +20%", ja: "草属性攻撃 +20%" },
  ElementBoost_Thunder_2_PAL: { zhTW: "雷屬性攻擊 +20%", zhCN: "雷属性攻击 +20%", en: "Electric Attack +20%", ja: "雷属性攻撃 +20%" },
  ElementBoost_Ice_2_PAL: { zhTW: "冰屬性攻擊 +20%", zhCN: "冰属性攻击 +20%", en: "Ice Attack +20%", ja: "氷属性攻撃 +20%" },
  ElementBoost_Dark_2_PAL: { zhTW: "暗屬性攻擊 +20%", zhCN: "暗属性攻击 +20%", en: "Dark Attack +20%", ja: "闇属性攻撃 +20%" },
  ElementBoost_Dragon_2_PAL: { zhTW: "龍屬性攻擊 +20%", zhCN: "龙属性攻击 +20%", en: "Dragon Attack +20%", ja: "竜属性攻撃 +20%" },
  ElementBoost_Normal_2_PAL: { zhTW: "無屬性攻擊 +20%", zhCN: "无属性攻击 +20%", en: "Neutral Attack +20%", ja: "無属性攻撃 +20%" },
  ElementBoost_Earth_1_PAL: { zhTW: "地屬性攻擊 +10%", zhCN: "地属性攻击 +10%", en: "Earth Attack +10%", ja: "地属性攻撃 +10%" },
  ElementBoost_Fire_1_PAL: { zhTW: "火屬性攻擊 +10%", zhCN: "火属性攻击 +10%", en: "Fire Attack +10%", ja: "炎属性攻撃 +10%" },
  ElementBoost_Aqua_1_PAL: { zhTW: "水屬性攻擊 +10%", zhCN: "水属性攻击 +10%", en: "Water Attack +10%", ja: "水属性攻撃 +10%" },
  ElementBoost_Leaf_1_PAL: { zhTW: "草屬性攻擊 +10%", zhCN: "草属性攻击 +10%", en: "Grass Attack +10%", ja: "草属性攻撃 +10%" },
  ElementBoost_Thunder_1_PAL: { zhTW: "雷屬性攻擊 +10%", zhCN: "雷属性攻击 +10%", en: "Electric Attack +10%", ja: "雷属性攻撃 +10%" },
  ElementBoost_Ice_1_PAL: { zhTW: "冰屬性攻擊 +10%", zhCN: "冰属性攻击 +10%", en: "Ice Attack +10%", ja: "氷属性攻撃 +10%" },
  ElementBoost_Dark_1_PAL: { zhTW: "暗屬性攻擊 +10%", zhCN: "暗属性攻击 +10%", en: "Dark Attack +10%", ja: "闇属性攻撃 +10%" },
  ElementBoost_Dragon_1_PAL: { zhTW: "龍屬性攻擊 +10%", zhCN: "龙属性攻击 +10%", en: "Dragon Attack +10%", ja: "竜属性攻撃 +10%" },
  ElementBoost_Normal_1_PAL: { zhTW: "無屬性攻擊 +10%", zhCN: "无属性攻击 +10%", en: "Neutral Attack +10%", ja: "無属性攻撃 +10%" },
  EternalFlame: { zhTW: "火、雷屬性攻擊 +30%", zhCN: "火、雷属性攻击 +30%", en: "Fire & Electric Attack +30%", ja: "炎・雷属性攻撃 +30%" },
  Invader: { zhTW: "暗、龍屬性攻擊 +30%", zhCN: "暗、龙属性攻击 +30%", en: "Dark & Dragon Attack +30%", ja: "闇・竜属性攻撃 +30%" },
  Witch: { zhTW: "暗、冰屬性攻擊 +30%", zhCN: "暗、冰属性攻击 +30%", en: "Dark & Ice Attack +30%", ja: "闇・氷属性攻撃 +30%" },
  // Elemental resistances (-10% incoming damage)
  ElementResist_Normal_1_PAL: { zhTW: "無屬性減傷 10%", zhCN: "无属性减伤 10%", en: "Neutral damage taken -10%", ja: "無属性被ダメ -10%" },
  ElementResist_Fire_1_PAL: { zhTW: "火屬性減傷 10%", zhCN: "火属性减伤 10%", en: "Fire damage taken -10%", ja: "炎属性被ダメ -10%" },
  ElementResist_Aqua_1_PAL: { zhTW: "水屬性減傷 10%", zhCN: "水属性减伤 10%", en: "Water damage taken -10%", ja: "水属性被ダメ -10%" },
  ElementResist_Leaf_1_PAL: { zhTW: "草屬性減傷 10%", zhCN: "草属性减伤 10%", en: "Grass damage taken -10%", ja: "草属性被ダメ -10%" },
  ElementResist_Thunder_1_PAL: { zhTW: "雷屬性減傷 10%", zhCN: "雷属性减伤 10%", en: "Electric damage taken -10%", ja: "雷属性被ダメ -10%" },
  ElementResist_Ice_1_PAL: { zhTW: "冰屬性減傷 10%", zhCN: "冰属性减伤 10%", en: "Ice damage taken -10%", ja: "氷属性被ダメ -10%" },
  ElementResist_Earth_1_PAL: { zhTW: "地屬性減傷 10%", zhCN: "地属性减伤 10%", en: "Earth damage taken -10%", ja: "地属性被ダメ -10%" },
  ElementResist_Dark_1_PAL: { zhTW: "暗屬性減傷 10%", zhCN: "暗属性减伤 10%", en: "Dark damage taken -10%", ja: "闇属性被ダメ -10%" },
  ElementResist_Dragon_1_PAL: { zhTW: "龍屬性減傷 10%", zhCN: "龙属性减伤 10%", en: "Dragon damage taken -10%", ja: "竜属性被ダメ -10%" },
  NonKilling: { zhTW: "攻擊敵人必定留下 1 HP", zhCN: "攻击敌人必定留下 1 HP", en: "Leaves targets at 1 HP", ja: "敵のHPを必ず1残す" },
  SalePrice_Up_1: { zhTW: "交易價格 +5%", zhCN: "交易价格 +5%", en: "Trade price +5%", ja: "売買価格 +5%" },
  SalePrice_Up_2: { zhTW: "交易價格 +3%", zhCN: "交易价格 +3%", en: "Trade price +3%", ja: "売買価格 +3%" },
  SalePrice_Down_1: { zhTW: "交易價格 -10%", zhCN: "交易价格 -10%", en: "Trade price -10%", ja: "売買価格 -10%" },
};
