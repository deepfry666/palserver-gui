import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { spawn } from "node:child_process";
import type { Readable } from "node:stream";
import { parserStream } from "stream-json";
import type { Token } from "stream-json/parser.js";
import {
  MONITOR_WORK_SUITABILITIES,
  estimatePalCraftSpeed,
  savToMap,
  type MonitorAlert,
  type MonitorBaseCamp,
  type MonitorBreedingFarm,
  type MonitorBridgeStatus,
  type MonitorCraftingStation,
  type MonitorExpedition,
  type MonitorFacility,
  type MonitorFacilityCategory,
  type MonitorFeedBox,
  type MonitorIncubator,
  type MonitorItemStack,
  type MonitorLabResearch,
  type MonitorLocalPos,
  type MonitorLogistics,
  type MonitorMedicineBox,
  type MonitorOnlinePlayer,
  type MonitorPalAction,
  type MonitorPalActionCategory,
  type MonitorPowerGenerator,
  type MonitorProduction,
  type MonitorProductionSite,
  type MonitorSnapshot,
  type MonitorWarehouse,
  type MonitorWarehouseItem,
  type MonitorWorkHardType,
  type MonitorWorkSuitabilityEntry,
  type MonitorWorkerPal,
  type PdGuildDetail,
  type PdGuildList,
  type WorkSuitabilityType,
} from "@palserver/shared";
import type { DriverContext } from "./driver.js";
import type { InstanceRecord } from "./store.js";
import { activeWorldGuidAsync, worldDirOf } from "./saves.js";
import { ensurePalsav, saveHealthSupport } from "./save-tools.js";
import { ContainerHealthRunner } from "./runtime-health.js";

/**
 * 據點監控台 Level.sav 唯讀聚合與三源合併引擎：
 *  - 永遠先複製 Level.sav 至暫存目錄（不鎖定、不改寫原檔），用 palsav（PYTHONHASHSEED=0）轉 JSON。
 *  - 以 stream-json 兩趟串流解析（防大存檔 OOM）：
 *      Pass 1: BaseCampSaveData / GroupSaveDataMap / GuildExtraSaveDataMap / MapObjectSaveData / WorkSaveData / CharacterSaveParameterMap
 *      Pass 2: 僅讀取屬於據點設施（飼料箱、醫藥箱、產線槽、ItemChest* 倉庫、公會箱）的 ItemContainerSaveData（以及若順序錯位時補讀工作帕魯）。
 *  - 依 Level.sav mtimeMs + size 記憶體快取，並合併並發轉換；finally 永遠清掉暫存目錄。
 *  - 與 PalDefender REST（線上據點座標/等級/狀態）及 PalMonitorBridge 即時資料無縫合併；
 *    UE4SS/Bridge 未啟用時自動降級為唯讀（PalDefender + Level.sav）。
 */

const ZERO_GUID_HEX = "00000000000000000000000000000000";
const DEFAULT_BASE_RADIUS = 1500;
const CONVERT_TIMEOUT_MS = 10 * 60_000;
const MAX_WORKERS_PER_CAMP = 128;

export const normGuid = (s: string | null | undefined): string =>
  (s ?? "").replace(/[^0-9a-f]/gi, "").toLowerCase();

export function isZeroGuid(s: string | null | undefined): boolean {
  const hex = normGuid(s);
  return hex.length === 0 || hex === ZERO_GUID_HEX;
}

/** 格式化為標準 8-4-4-4-12 小寫 UUID（非 32 hex 原樣回傳）。 */
export function formatGuid(s: string): string {
  const hex = normGuid(s);
  if (hex.length !== 32) return s;
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

const SUITABILITY_ALIAS_MAP = new Map<string, WorkSuitabilityType>([
  ["emitflame", "EmitFlame"],
  ["kindling", "EmitFlame"],
  ["watering", "Watering"],
  ["seeding", "Seeding"],
  ["planting", "Seeding"],
  ["generateelectricity", "GenerateElectricity"],
  ["generatingelectricity", "GenerateElectricity"],
  ["electricity", "GenerateElectricity"],
  ["handcraft", "Handcraft"],
  ["handiwork", "Handcraft"],
  ["collection", "Collection"],
  ["gathering", "Collection"],
  ["deforest", "Deforest"],
  ["lumbering", "Deforest"],
  ["mining", "Mining"],
  ["productmedicine", "ProductMedicine"],
  ["producemedicine", "ProductMedicine"],
  ["medicine", "ProductMedicine"],
  ["cool", "Cool"],
  ["cooling", "Cool"],
  ["transport", "Transport"],
  ["transporting", "Transport"],
  ["monsterfarm", "MonsterFarm"],
  ["farming", "MonsterFarm"],
  ["ranch", "MonsterFarm"],
]);

/** 把各種格式的工作適性名稱（如 EPalWorkSuitability::Mining / WorkSuitability_ProduceMedicine）正規化為標準 enum key。 */
export function normalizeWorkSuitability(raw: string | null | undefined): WorkSuitabilityType | null {
  if (!raw) return null;
  const stripped = raw
    .replace(/^EPalWorkSuitability::/i, "")
    .replace(/^WorkSuitability_/i, "")
    .replace(/[^a-z]/gi, "")
    .toLowerCase();
  return SUITABILITY_ALIAS_MAP.get(stripped) ?? null;
}

/** 正規化工作強度（對應 Palworld v1.1 EPalBaseCampPassiveEffectWorkHardType: 0=Easy, 1=Normal, 2=Hard, 3=VeryHard）。 */
export function normalizeWorkHardType(raw: unknown): MonitorWorkHardType | null {
  if (typeof raw === "number") {
    if (raw === 0 || raw === 1) return "Normal";
    if (raw === 2) return "Hard";
    if (raw === 3) return "SuperHard";
    return null;
  }
  if (typeof raw === "string") {
    const clean = raw.replace(/^.*::/, "").trim().toLowerCase();
    if (clean === "easy" || clean === "0" || clean === "normal" || clean === "1") return "Normal";
    if (clean === "hard" || clean === "2") return "Hard";
    if (clean === "superhard" || clean === "veryhard" || clean === "brutal" || clean === "3") return "SuperHard";
  }
  return null;
}

/** 正規化帕魯疾病 enum（健康/None 回傳 null）。 */
export function normalizeSickness(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const clean = raw.replace(/^.*::/, "").trim();
  if (!clean || /^(none|healthy|normal|default|0)$/i.test(clean)) return null;
  return clean;
}

/** 正規化飢餓類型（Default/None 回傳 "Default" 或原名）。 */
export function normalizeHungerType(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const clean = raw.replace(/^.*::/, "").trim();
  return clean || null;
}

/** 將 UE 動作名稱或工作類型字串映射為前端動作分類。 */
export function classifyPalAction(raw: string | null | undefined): MonitorPalActionCategory {
  if (!raw) return "unknown";
  const s = raw.replace(/^.*::/, "").toLowerCase();
  if (!s || s === "none") return "idle";
  if (/hibernat/.test(s)) return "hibernated";
  if (/spa|hotspring|onsen/.test(s)) return "spa";
  if (/sleep|bed|nap/.test(s)) return "sleeping";
  if (/eat|food|feed|hungry/.test(s)) return "eating";
  if (/rest|recover|relax|sanity/.test(s)) return "resting";
  if (/attack|combat|battle|fight|defend|defense/.test(s)) return "combat";
  if (/transport|carry|haul/.test(s)) return "transporting";
  if (/mine|mining|quarry|ore|stone/.test(s)) return "mining";
  if (/water|watering|crush|mill/.test(s)) return "watering";
  if (/seed|plant|sow/.test(s)) return "seeding";
  if (/harvest|collect|gather/.test(s)) return "gathering";
  if (/deforest|lumber|wood|log|chop/.test(s)) return "lumbering";
  if (/flame|kindl|cook|smelt|furnace|fire|bake/.test(s)) return "kindling";
  if (/handcraft|craft|build|repair|work_build|workbench|factory|sphere|research/.test(s)) return "handcraft";
  if (/cool|freez|ice|fridge/.test(s)) return "cooling";
  if (/electric|energy|power|generat/.test(s)) return "electricity";
  if (/medicine|drug|pharma/.test(s)) return "medicine";
  if (/ranch|monsterfarm|graze|breed/.test(s)) return "farming";
  if (/move|walk|run|approach|navigate|goto/.test(s)) return "moving";
  if (/idle|wait|stand|wander|free/.test(s)) return "idle";
  return "unknown";
}

/** 計算點位相對據點中心的 2D 地圖座標（normX 朝東、normY 朝北，對應 Palworld Unreal Y=東、X=北）。 */
export function computeLocalPosition(
  center: { x: number; y: number; z: number },
  radius: number,
  world: { x: number; y: number; z: number },
  stuckHint = false,
): MonitorLocalPos {
  const safeRadius = radius > 0 ? radius : DEFAULT_BASE_RADIUS;
  const relX = world.x - center.x; // north (+) / south (-)
  const relY = world.y - center.y; // east (+) / west (-)
  const dist = Math.hypot(relX, relY);
  const clampNorm = (v: number) => Math.round(Math.max(-2, Math.min(2, v)) * 1000) / 1000;
  const outOfBounds = dist > safeRadius * 1.05;
  return {
    worldX: Math.round(world.x * 10) / 10,
    worldY: Math.round(world.y * 10) / 10,
    worldZ: Math.round(world.z * 10) / 10,
    relX: Math.round(relX * 10) / 10,
    relY: Math.round(relY * 10) / 10,
    normX: clampNorm(relY / safeRadius),
    normY: clampNorm(relX / safeRadius),
    outOfBounds,
    stuckSuspected: stuckHint || outOfBounds,
  };
}

interface FacilityClassification {
  category: MonitorFacilityCategory;
  assignable: boolean;
  requiredSuitability: WorkSuitabilityType | null;
  siteCategory?: MonitorProductionSite["category"];
  craftCategory?: MonitorCraftingStation["category"];
  isWarehouseChest?: boolean;
  isHighGradeSpa?: boolean;
}

export function classifyMapObject(mapObjectId: string, concreteType?: string | null): FacilityClassification {
  const id = mapObjectId || "";
  const ct = concreteType || "";

  if (/^PalBox/i.test(id)) {
    return { category: "palbox", assignable: false, requiredSuitability: null };
  }
  if (/^(BaseCampWorkHard|WorkHard|MonitoringStand)/i.test(id) || /WorkHard/i.test(ct)) {
    return { category: "monitoring_stand", assignable: false, requiredSuitability: null };
  }
  if (/FoodBox/i.test(id) || /FoodBox/i.test(ct)) {
    return { category: "feed_box", assignable: false, requiredSuitability: null };
  }
  if (/^(MedicineBox|PalMedicineBox|MedicalBox)/i.test(id) || /MedicineBox/i.test(ct)) {
    return { category: "medicine_box", assignable: false, requiredSuitability: null };
  }
  if (/PalBed/i.test(id) || /PalBed/i.test(ct)) {
    return { category: "bed", assignable: false, requiredSuitability: null };
  }
  if (/^(HotSpring|Spa|Ancient_Spa)/i.test(id) || /Spa|HotSpring/i.test(ct)) {
    return {
      category: "hot_spring",
      assignable: false,
      requiredSuitability: null,
      isHighGradeSpa: /[23]|High|Large|Luxury|Japanese|Ancient/i.test(id),
    };
  }
  if (/^GuildChest/i.test(id) || /GuildItemStorage/i.test(ct)) {
    return { category: "chest", assignable: false, requiredSuitability: null, isWarehouseChest: false };
  }
  if (/^ItemChest/i.test(id) || (/ItemChest/i.test(ct) && !/Food|Medicine|Guild/i.test(id))) {
    return { category: "chest", assignable: false, requiredSuitability: null, isWarehouseChest: true };
  }
  if (/^(CoolerBox|Refrigerator|IceBox)/i.test(id)) {
    return { category: "other", assignable: true, requiredSuitability: "Cool" };
  }
  if (
    /(StonePit|CopperPit|CoalPit|SulfurPit|QuartzPit|CrystalPit|SkyIslandOrePit|OreMining|CopperMining|CoalMining|SulfurMining|QuartzMining|PureQuartzMining|HexoliteMining|ChromiteMining|MiningSite|Quarry)/i.test(
      id,
    )
  ) {
    return { category: "production", assignable: true, requiredSuitability: "Mining", siteCategory: "mining" };
  }
  if (/(StationDeforest|WoodBench|LoggingSite|LumberSite|TreeFarm)/i.test(id)) {
    return { category: "production", assignable: true, requiredSuitability: "Deforest", siteCategory: "logging" };
  }
  if (/(OilPump|OilExtractor|CrudeOil)/i.test(id)) {
    return { category: "production", assignable: false, requiredSuitability: null, siteCategory: "oil" };
  }
  if (/^(FarmBlock|AncientFarmBlock|Farm_SkillFruits)/i.test(id) || /FarmBlock/i.test(ct)) {
    return { category: "farm", assignable: true, requiredSuitability: "Seeding", siteCategory: "farming" };
  }
  if (/^(MonsterFarm|Ranch)/i.test(id) || /MonsterFarm/i.test(ct)) {
    return { category: "ranch", assignable: true, requiredSuitability: "MonsterFarm", siteCategory: "ranch" };
  }
  if (/(ElectricGenerator|PowerGenerator|LargeElectricGenerator|Generator)/i.test(id) || /GenerateEnergy/i.test(ct)) {
    return { category: "power", assignable: true, requiredSuitability: "GenerateElectricity" };
  }
  if (/(HatchingPalEgg|Incubator|EggIncubator)/i.test(id) || /HatchingEgg/i.test(ct)) {
    return { category: "incubator", assignable: false, requiredSuitability: null };
  }
  if (/(BreedingFarm|BreedFarm)/i.test(id) || /BreedFarm/i.test(ct)) {
    return { category: "breeding", assignable: true, requiredSuitability: null };
  }
  if (/(Expedition|PalDispatch|CharacterTeamMission)/i.test(id) || /CharacterTeamMission/i.test(ct)) {
    return { category: "expedition", assignable: false, requiredSuitability: null };
  }
  if (/(^Lab$|ResearchLab|PalLab|LaborResearch)/i.test(id) || /LabModel/i.test(ct)) {
    return { category: "lab", assignable: true, requiredSuitability: null };
  }
  if (/(Campfire|CookingStove|Kitchen|ElectricKitchen|LargeCookingStove|HugeKitchen)/i.test(id)) {
    return { category: "crafting", assignable: true, requiredSuitability: "EmitFlame", craftCategory: "cooking" };
  }
  if (/(Furnace|BlastFurnace)/i.test(id)) {
    return { category: "crafting", assignable: true, requiredSuitability: "EmitFlame", craftCategory: "smelting" };
  }
  if (/^MedicineFacility/i.test(id)) {
    return { category: "crafting", assignable: true, requiredSuitability: "ProductMedicine", craftCategory: "medicine" };
  }
  if (/(SphereFactory|SphereWorkbench|PalSphere)/i.test(id)) {
    return { category: "crafting", assignable: true, requiredSuitability: "Handcraft", craftCategory: "sphere" };
  }
  if (/IceCrusher/i.test(id)) {
    return { category: "crafting", assignable: true, requiredSuitability: "Cool", craftCategory: "milling" };
  }
  if (/(Crusher|FlourMill|Mill)/i.test(id)) {
    return { category: "crafting", assignable: true, requiredSuitability: "Watering", craftCategory: "milling" };
  }
  if (
    /(WorkBench|Workbench|Factory|AssemblyLine|WeaponFactory|ProductionAssembly|RepairBench|Anvil|PalGear|CoinAssembly|Disassembly|AncientMultiProduct|AncientRelicRecycler)/i.test(
      id,
    ) ||
    /ConvertItem|ProductItem/i.test(ct)
  ) {
    return { category: "crafting", assignable: true, requiredSuitability: "Handcraft", craftCategory: "crafting" };
  }
  return { category: "other", assignable: false, requiredSuitability: null };
}

/* ── Raw structures collected by streaming parser ── */

interface RawBaseCamp {
  id: string;
  name: string;
  groupId: string;
  state: string;
  x: number;
  y: number;
  z: number;
  areaRange: number;
  level: number | null;
  workerContainerId: string;
  workHardType: MonitorWorkHardType | null;
  workIds: string[];
}

interface RawGuild {
  groupId: string;
  name: string;
  baseCampLevel: number | null;
  baseIds: string[];
}

interface RawGuildExtra {
  guildId: string;
  storageContainerId: string | null;
  currentResearchId: string | null;
  researchEntries: { id: string; workAmount: number }[];
  completedResearchIds: string[];
}

interface RawMapObject {
  instanceId: string;
  concreteInstanceId: string;
  mapObjectId: string;
  concreteType: string;
  baseCampId: string;
  x: number | null;
  y: number | null;
  z: number | null;
  containerIds: string[];
  workIds: string[];
  currentRecipeId: string | null;
  remainProductNum: number | null;
  requestedProductNum: number | null;
  productNum: number | null;
  workAmount: number | null;
  requiredWorkAmount: number | null;
  storedEnergy: number | null;
  maxEnergy: number | null;
  eggItemId: string | null;
  eggTempDiff: number | null;
  remainTime: number | null;
  requiredTime: number | null;
  missionId: string | null;
  missionState: string | null;
  breedProgress: number | null;
  breedEggCount: number;
  assignedCharacterIds: string[];
}

interface RawWorkAssign {
  instanceId: string;
  fixed: boolean;
  state: string | null;
}

interface RawWork {
  workId: string;
  baseCampId: string;
  ownerMapObjectId: string;
  ownerConcreteId: string;
  workType: string | null;
  workAmount: number | null;
  requiredWorkAmount: number | null;
  assigns: RawWorkAssign[];
}

interface RawWorkerPal {
  instanceId: string;
  containerId: string;
  slotIndex: number | null;
  characterId: string;
  nickname: string | null;
  level: number;
  gender: "male" | "female" | null;
  rank: number;
  isLucky: boolean;
  friendshipPoint: number | null;
  passives: string[];
  craftSpeedBase: number | null;
  craftSpeedSoulRank: number | null;
  hp: number | null;
  maxHp: number | null;
  san: number | null;
  stomach: number | null;
  maxStomach: number | null;
  hungerType: string | null;
  sickness: string | null;
  condition: string | null;
  craftSpeeds: Map<WorkSuitabilityType, number>;
  disabledSuitabilities: Set<WorkSuitabilityType>;
  lastPos: { x: number; y: number; z: number } | null;
}

export interface RawContainerData {
  containerId: string;
  slotCount: number;
  usedSlots: number;
  items: MonitorItemStack[];
}

export interface ParsedLevelMonitorRaw {
  baseCamps: RawBaseCamp[];
  guilds: RawGuild[];
  guildExtras: Map<string, RawGuildExtra>;
  mapObjects: RawMapObject[];
  works: RawWork[];
  workersByContainer: Map<string, RawWorkerPal[]>;
  containers: Map<string, RawContainerData>;
  hadItemContainersBeforeMapObjects: boolean;
  hadCharsBeforeBaseCamps: boolean;
}

type MonitorSection =
  | "BaseCampSaveData"
  | "GroupSaveDataMap"
  | "GuildExtraSaveDataMap"
  | "MapObjectSaveData"
  | "WorkSaveData"
  | "CharacterSaveParameterMap"
  | "ItemContainerSaveData";

const MONITOR_SECTIONS = new Set<string>([
  "BaseCampSaveData",
  "GroupSaveDataMap",
  "GuildExtraSaveDataMap",
  "MapObjectSaveData",
  "WorkSaveData",
  "CharacterSaveParameterMap",
  "ItemContainerSaveData",
]);

interface ElemState {
  section: MonitorSection;
  depth: number;
  // BaseCampSaveData
  baseId?: string;
  baseName?: string;
  groupId?: string;
  baseState?: string;
  baseX?: number;
  baseY?: number;
  baseZ?: number;
  areaRange?: number;
  baseLevel?: number;
  workerContainerId?: string;
  workHardType?: MonitorWorkHardType;
  baseWorkIds?: string[];
  // GroupSaveDataMap
  groupType?: string;
  guildName?: string;
  guildBaseCampLevel?: number;
  guildBaseIds?: string[];
  // GuildExtraSaveDataMap
  extraGuildId?: string;
  storageContainerId?: string;
  currentResearchId?: string;
  pendingResearchId?: string;
  researchEntries?: { id: string; workAmount: number }[];
  completedResearchIds?: string[];
  // MapObjectSaveData
  moInstanceId?: string;
  moConcreteId?: string;
  moMapObjectId?: string;
  moConcreteType?: string;
  moBaseCampId?: string;
  moX?: number;
  moY?: number;
  moZ?: number;
  moContainerIds?: string[];
  moWorkIds?: string[];
  moRecipeId?: string;
  moRemainProduct?: number;
  moRequestedProduct?: number;
  moProductNum?: number;
  moWorkAmount?: number;
  moRequiredWorkAmount?: number;
  moStoredEnergy?: number;
  moMaxEnergy?: number;
  moEggItemId?: string;
  moEggTempDiff?: number;
  moRemainTime?: number;
  moRequiredTime?: number;
  moMissionId?: string;
  moMissionState?: string;
  moBreedProgress?: number;
  moBreedEggCount?: number;
  moAssignedCharIds?: string[];
  // WorkSaveData
  workId?: string;
  workBaseCampId?: string;
  workOwnerModelId?: string;
  workOwnerConcreteId?: string;
  workType?: string;
  workAmount?: number;
  workRequiredAmount?: number;
  workAssigns?: Map<number, { instanceId?: string; fixed?: boolean; state?: string }>;
  // CharacterSaveParameterMap
  isPlayer?: boolean;
  charInstanceId?: string;
  charContainerId?: string;
  charSlotIndex?: number;
  characterId?: string;
  nickName?: string;
  levelNum?: number;
  gender?: string;
  rank?: number;
  isLucky?: boolean;
  friendshipPoint?: number;
  passives?: string[];
  craftSpeedBase?: number;
  craftSpeedSoulRank?: number;
  hpRaw?: number;
  maxHpRaw?: number;
  sanity?: number;
  stomach?: number;
  maxStomach?: number;
  hungerType?: string;
  workerSick?: string;
  physicalHealth?: string;
  pendingSuitability?: WorkSuitabilityType | null;
  craftSpeeds?: Map<WorkSuitabilityType, number>;
  pendingAddSuitability?: WorkSuitabilityType | null;
  suitabilityAddRanks?: Map<WorkSuitabilityType, number>;
  disabledSuitabilities?: Set<WorkSuitabilityType>;
  charPosX?: number;
  charPosY?: number;
  charPosZ?: number;
  // ItemContainerSaveData
  keyContainerId?: string;
  slotNum?: number;
  slotsMap?: Map<number, { count?: number; staticId?: string }>;
}

/**
 * 單趟串流解析 Level.sav JSON。
 * 若 targetContainers 有提供，ItemContainerSaveData 只收集目標容器（Pass 2）；
 * 若 targetContainers 未提供，Pass 1 會跳過 ItemContainerSaveData 內容（等 Pass 1 收集到所有據點容器 ID 後，再走 Pass 2 精準收內容）。
 */
class MonitorStreamAnalyzer {
  private readonly path: (string | number)[] = [];
  private readonly stack: ("obj" | "arr")[] = [];
  private readonly arrIndex: number[] = [];
  private pendingKey: string | null = null;
  private elem: ElemState | null = null;

  private seenBaseCamps = false;
  private seenMapObjects = false;
  hadItemContainersBeforeMapObjects = false;
  hadCharsBeforeBaseCamps = false;

  readonly baseCamps: RawBaseCamp[] = [];
  readonly workerContainerIds = new Set<string>();
  readonly guilds: RawGuild[] = [];
  readonly guildExtras = new Map<string, RawGuildExtra>();
  readonly mapObjects: RawMapObject[] = [];
  readonly works: RawWork[] = [];
  readonly workersByContainer = new Map<string, RawWorkerPal[]>();
  readonly containers = new Map<string, RawContainerData>();

  constructor(
    private readonly opts: {
      collectOnlyContainers?: Set<string>;
      collectOnlyWorkerContainers?: Set<string>;
      inlineContainers?: boolean;
    } = {},
  ) {}

  private beginValue(): void {
    const top = this.stack[this.stack.length - 1];
    if (top === "obj") {
      this.path.push(this.pendingKey ?? "");
      this.pendingKey = null;
    } else if (top === "arr") {
      this.path.push(this.arrIndex[this.arrIndex.length - 1]++);
    }
  }

  private endValue(): void {
    if (this.stack.length > 0 || this.path.length > 0) this.path.pop();
  }

  token(t: Token): void {
    switch (t.name) {
      case "keyValue":
        this.pendingKey = t.value;
        break;
      case "startObject":
        this.beginValue();
        this.maybeStartElement();
        this.stack.push("obj");
        break;
      case "endObject":
        this.stack.pop();
        this.maybeEndElement();
        this.endValue();
        break;
      case "startArray":
        this.beginValue();
        this.stack.push("arr");
        this.arrIndex.push(0);
        break;
      case "endArray":
        this.stack.pop();
        this.arrIndex.pop();
        this.endValue();
        break;
      case "stringValue":
      case "numberValue":
      case "trueValue":
      case "falseValue":
      case "nullValue":
        this.beginValue();
        this.scalar(t);
        this.endValue();
        break;
      default:
        break;
    }
  }

  private maybeStartElement(): void {
    const p = this.path;
    const isWorldPrefix =
      p[0] === "properties" && p[1] === "worldSaveData" && p[2] === "value" && p[4] === "value";
    if (!isWorldPrefix || typeof p[3] !== "string" || !MONITOR_SECTIONS.has(p[3])) return;
    const mapShape = p.length === 6 && typeof p[5] === "number";
    const arrShape = p.length === 7 && p[5] === "values" && typeof p[6] === "number";
    if (!mapShape && !arrShape) return;

    const section = p[3] as MonitorSection;

    if (this.opts.collectOnlyContainers || this.opts.collectOnlyWorkerContainers) {
      const wantContainer = section === "ItemContainerSaveData" && (this.opts.collectOnlyContainers?.size ?? 0) > 0;
      const wantChar = section === "CharacterSaveParameterMap" && (this.opts.collectOnlyWorkerContainers?.size ?? 0) > 0;
      if (!wantContainer && !wantChar) return;
    } else {
      if (section === "BaseCampSaveData") this.seenBaseCamps = true;
      if (section === "MapObjectSaveData") this.seenMapObjects = true;
      if (section === "ItemContainerSaveData") {
        if (!this.seenMapObjects) this.hadItemContainersBeforeMapObjects = true;
        if (!this.opts.inlineContainers) return; // Pass 2 collects targeted containers cleanly
      }
      if (section === "CharacterSaveParameterMap" && !this.seenBaseCamps) {
        this.hadCharsBeforeBaseCamps = true;
      }
    }

    this.elem = { section, depth: p.length };
  }

  private maybeEndElement(): void {
    const e = this.elem;
    if (!e || this.path.length !== e.depth) return;
    this.elem = null;

    switch (e.section) {
      case "BaseCampSaveData": {
        if (!e.baseId) break;
        const wcNorm = normGuid(e.workerContainerId);
        if (wcNorm) this.workerContainerIds.add(wcNorm);
        this.baseCamps.push({
          id: formatGuid(e.baseId),
          name: e.baseName ?? "",
          groupId: e.groupId ? formatGuid(e.groupId) : "",
          state: e.baseState ?? "Normal",
          x: e.baseX ?? 0,
          y: e.baseY ?? 0,
          z: e.baseZ ?? 0,
          areaRange: e.areaRange && e.areaRange > 0 ? e.areaRange : DEFAULT_BASE_RADIUS,
          level: e.baseLevel ?? null,
          workerContainerId: e.workerContainerId ? formatGuid(e.workerContainerId) : "",
          workHardType: e.workHardType ?? null,
          workIds: e.baseWorkIds ?? [],
        });
        break;
      }
      case "GroupSaveDataMap": {
        if (e.groupType !== "EPalGroupType::Guild") break;
        this.guilds.push({
          groupId: e.groupId ? formatGuid(e.groupId) : "",
          name: e.guildName || "(未命名公会)",
          baseCampLevel: e.guildBaseCampLevel ?? null,
          baseIds: (e.guildBaseIds ?? []).map(formatGuid),
        });
        break;
      }
      case "GuildExtraSaveDataMap": {
        if (!e.extraGuildId) break;
        this.guildExtras.set(normGuid(e.extraGuildId), {
          guildId: formatGuid(e.extraGuildId),
          storageContainerId: e.storageContainerId && !isZeroGuid(e.storageContainerId) ? formatGuid(e.storageContainerId) : null,
          currentResearchId: e.currentResearchId && e.currentResearchId !== "None" ? e.currentResearchId : null,
          researchEntries: e.researchEntries ?? [],
          completedResearchIds: e.completedResearchIds ?? [],
        });
        break;
      }
      case "MapObjectSaveData": {
        if (!e.moMapObjectId) break;
        // Skip dropped items & generic decorative terrain props without baseCampId
        if (/dropitem/i.test(e.moMapObjectId)) break;
        const cls = classifyMapObject(e.moMapObjectId, e.moConcreteType);
        const hasBaseCamp = !isZeroGuid(e.moBaseCampId);
        // Keep objects tied to a base camp or classified as meaningful base facilities
        if (!hasBaseCamp && cls.category === "other") break;
        const id = e.moInstanceId || e.moConcreteId || "";
        if (!id) break;
        this.mapObjects.push({
          instanceId: formatGuid(id),
          concreteInstanceId: e.moConcreteId ? formatGuid(e.moConcreteId) : formatGuid(id),
          mapObjectId: e.moMapObjectId,
          concreteType: e.moConcreteType ?? "",
          baseCampId: hasBaseCamp ? formatGuid(e.moBaseCampId!) : "",
          x: e.moX ?? null,
          y: e.moY ?? null,
          z: e.moZ ?? null,
          containerIds: [...new Set((e.moContainerIds ?? []).filter((c) => !isZeroGuid(c)).map(formatGuid))],
          workIds: [...new Set((e.moWorkIds ?? []).filter((w) => !isZeroGuid(w)).map(formatGuid))],
          currentRecipeId: e.moRecipeId && e.moRecipeId !== "None" ? e.moRecipeId : null,
          remainProductNum: e.moRemainProduct ?? null,
          requestedProductNum: e.moRequestedProduct ?? null,
          productNum: e.moProductNum ?? null,
          workAmount: e.moWorkAmount ?? null,
          requiredWorkAmount: e.moRequiredWorkAmount ?? null,
          storedEnergy: e.moStoredEnergy ?? null,
          maxEnergy: e.moMaxEnergy ?? null,
          eggItemId: e.moEggItemId && e.moEggItemId !== "None" ? e.moEggItemId : null,
          eggTempDiff: e.moEggTempDiff ?? null,
          remainTime: e.moRemainTime ?? null,
          requiredTime: e.moRequiredTime ?? null,
          missionId: e.moMissionId && e.moMissionId !== "None" ? e.moMissionId : null,
          missionState: e.moMissionState ?? null,
          breedProgress: e.moBreedProgress ?? null,
          breedEggCount: e.moBreedEggCount ?? 0,
          assignedCharacterIds: [...new Set((e.moAssignedCharIds ?? []).filter((c) => !isZeroGuid(c)).map(formatGuid))],
        });
        break;
      }
      case "WorkSaveData": {
        if (!e.workId) break;
        const assigns: RawWorkAssign[] = [];
        for (const a of (e.workAssigns ?? new Map()).values()) {
          if (a.instanceId && !isZeroGuid(a.instanceId)) {
            assigns.push({
              instanceId: formatGuid(a.instanceId),
              fixed: Boolean(a.fixed),
              state: a.state ?? null,
            });
          }
        }
        this.works.push({
          workId: formatGuid(e.workId),
          baseCampId: !isZeroGuid(e.workBaseCampId) ? formatGuid(e.workBaseCampId!) : "",
          ownerMapObjectId: !isZeroGuid(e.workOwnerModelId) ? formatGuid(e.workOwnerModelId!) : "",
          ownerConcreteId: !isZeroGuid(e.workOwnerConcreteId) ? formatGuid(e.workOwnerConcreteId!) : "",
          workType: e.workType ?? null,
          workAmount: e.workAmount ?? null,
          requiredWorkAmount: e.workRequiredAmount ?? null,
          assigns,
        });
        break;
      }
      case "CharacterSaveParameterMap": {
        if (e.isPlayer || !e.characterId || !e.charContainerId) break;
        const cidNorm = normGuid(e.charContainerId);
        if (!cidNorm || cidNorm === ZERO_GUID_HEX) break;
        // Filter to worker containers if known (either from Pass 2 filter or BaseCamps seen earlier in Pass 1)
        const filterSet = this.opts.collectOnlyWorkerContainers ?? (this.seenBaseCamps ? this.workerContainerIds : null);
        if (filterSet && !filterSet.has(cidNorm)) break;

        const list = this.workersByContainer.get(cidNorm) ?? [];
        if (list.length >= MAX_WORKERS_PER_CAMP) break;
        const hp = e.hpRaw != null ? Math.round(e.hpRaw / 1000) : null;
        const maxHp = e.maxHpRaw != null && e.maxHpRaw > 0 ? Math.round(e.maxHpRaw / 1000) : null;
        const combinedSuitabilities = new Map<WorkSuitabilityType, number>(e.craftSpeeds ?? []);
        if (e.suitabilityAddRanks) {
          for (const [suit, add] of e.suitabilityAddRanks) {
            if (add > 0) {
              const base = combinedSuitabilities.get(suit) ?? 0;
              if (base > 0) combinedSuitabilities.set(suit, Math.min(10, base + add));
            }
          }
        }
        list.push({
          instanceId: formatGuid(e.charInstanceId ?? ""),
          containerId: formatGuid(e.charContainerId),
          slotIndex: e.charSlotIndex ?? null,
          characterId: e.characterId,
          nickname: e.nickName || null,
          level: e.levelNum ?? 1,
          gender: e.gender === "EPalGenderType::Female" ? "female" : e.gender === "EPalGenderType::Male" ? "male" : null,
          rank: e.rank ?? 1,
          isLucky: e.isLucky ?? false,
          friendshipPoint: e.friendshipPoint ?? null,
          passives: e.passives ?? [],
          craftSpeedBase: e.craftSpeedBase ?? null,
          craftSpeedSoulRank: e.craftSpeedSoulRank ?? null,
          hp,
          maxHp,
          san: e.sanity != null ? Math.round(e.sanity * 10) / 10 : 100,
          stomach: e.stomach != null ? Math.round(e.stomach * 10) / 10 : null,
          maxStomach: e.maxStomach != null && e.maxStomach > 0 ? Math.round(e.maxStomach * 10) / 10 : null,
          hungerType: normalizeHungerType(e.hungerType),
          sickness: normalizeSickness(e.workerSick) ?? normalizeSickness(e.physicalHealth),
          condition: e.physicalHealth ? e.physicalHealth.replace(/^.*::/, "") : null,
          craftSpeeds: combinedSuitabilities,
          disabledSuitabilities: e.disabledSuitabilities ?? new Set(),
          lastPos:
            e.charPosX != null && e.charPosY != null
              ? { x: e.charPosX, y: e.charPosY, z: e.charPosZ ?? 0 }
              : null,
        });
        this.workersByContainer.set(cidNorm, list);
        break;
      }
      case "ItemContainerSaveData": {
        if (!e.keyContainerId) break;
        const cidNorm = normGuid(e.keyContainerId);
        if (this.opts.collectOnlyContainers && !this.opts.collectOnlyContainers.has(cidNorm)) break;
        const items: MonitorItemStack[] = [];
        let usedSlots = 0;
        for (const slot of (e.slotsMap ?? new Map()).values()) {
          if (slot.staticId && slot.staticId !== "None" && (slot.count ?? 0) > 0) {
            usedSlots += 1;
            items.push({ itemId: slot.staticId, count: slot.count ?? 0 });
          }
        }
        this.containers.set(cidNorm, {
          containerId: formatGuid(e.keyContainerId),
          slotCount: e.slotNum ?? 0,
          usedSlots,
          items,
        });
        break;
      }
    }
  }

  private scalar(t: Token & { value?: unknown }): void {
    const e = this.elem;
    if (!e) return;
    const rel = this.path.slice(e.depth);
    const last = rel[rel.length - 1];
    const prev = rel[rel.length - 2];
    const prev2 = rel[rel.length - 3];

    switch (e.section) {
      case "BaseCampSaveData": {
        if ((rel.length === 1 && last === "key") || (rel[0] === "key" && last === "value")) {
          if (t.name === "stringValue") e.baseId ??= t.value as string;
          break;
        }
        if (last === "id" && t.name === "stringValue" && !rel.includes("WorkerDirector") && !rel.includes("WorkCollection") && !rel.includes("ModuleMap")) {
          e.baseId ??= t.value as string;
        } else if (last === "name" && t.name === "stringValue" && !rel.includes("ModuleMap")) {
          e.baseName ??= t.value as string;
        } else if (last === "group_id_belong_to" && t.name === "stringValue") {
          e.groupId ??= t.value as string;
        } else if (last === "state" && !rel.includes("ModuleMap")) {
          if (t.name === "stringValue") e.baseState ??= (t.value as string).replace(/^.*::/, "");
          else if (t.name === "numberValue") e.baseState ??= Number(t.value) === 0 ? "Normal" : String(t.value);
        } else if (last === "area_range" && t.name === "numberValue") {
          e.areaRange ??= Number(t.value);
        } else if (last === "level" && t.name === "numberValue" && !rel.includes("ModuleMap")) {
          e.baseLevel ??= Number(t.value);
        } else if (
          prev === "translation" &&
          (last === "x" || last === "y" || last === "z") &&
          t.name === "numberValue" &&
          !rel.includes("fast_travel_local_transform") &&
          !rel.includes("WorkerDirector")
        ) {
          if (last === "x") e.baseX ??= Number(t.value);
          else if (last === "y") e.baseY ??= Number(t.value);
          else e.baseZ ??= Number(t.value);
        } else if (last === "container_id" && t.name === "stringValue" && rel.includes("WorkerDirector")) {
          e.workerContainerId ??= t.value as string;
        } else if (typeof last === "number" && prev === "work_ids" && t.name === "stringValue") {
          (e.baseWorkIds ??= []).push(t.value as string);
        } else if (last === "work_hard_type" || (prev === "WorkHardType" && last === "value")) {
          const wh = normalizeWorkHardType(t.value);
          if (wh) e.workHardType = wh;
        }
        break;
      }

      case "GroupSaveDataMap": {
        if (last === "group_type" && t.name === "stringValue") e.groupType = t.value as string;
        else if (last === "guild_name" && t.name === "stringValue") e.guildName = t.value as string;
        else if (last === "group_id" && t.name === "stringValue") e.groupId = t.value as string;
        else if (last === "base_camp_level" && t.name === "numberValue") e.guildBaseCampLevel = Number(t.value);
        else if (typeof last === "number" && prev === "base_ids" && t.name === "stringValue") {
          (e.guildBaseIds ??= []).push(t.value as string);
        }
        break;
      }

      case "GuildExtraSaveDataMap": {
        if ((rel.length === 1 && last === "key") || (rel[0] === "key" && last === "value")) {
          if (t.name === "stringValue") e.extraGuildId ??= t.value as string;
          break;
        }
        if (last === "container_id" && t.name === "stringValue" && rel.includes("GuildItemStorage")) {
          e.storageContainerId ??= t.value as string;
        } else if (rel.includes("Lab")) {
          if (last === "research_id" && t.name === "stringValue") {
            e.pendingResearchId = t.value as string;
          } else if (last === "work_amount" && t.name === "numberValue" && e.pendingResearchId) {
            (e.researchEntries ??= []).push({ id: e.pendingResearchId, workAmount: Number(t.value) });
            e.pendingResearchId = undefined;
          } else if (last === "current_research_id" && t.name === "stringValue") {
            e.currentResearchId = t.value as string;
          } else if (typeof last === "number" && (prev === "complete_research_ids" || prev === "completed_research_ids") && t.name === "stringValue") {
            (e.completedResearchIds ??= []).push(t.value as string);
          }
        }
        break;
      }

      case "MapObjectSaveData": {
        if (prev === "MapObjectId" && last === "value" && t.name === "stringValue") {
          e.moMapObjectId ??= t.value as string;
          break;
        }
        if (prev === "MapObjectInstanceId" && last === "value" && t.name === "stringValue") {
          e.moInstanceId ??= t.value as string;
          break;
        }
        if (prev === "MapObjectConcreteInstanceId" && last === "value" && t.name === "stringValue") {
          e.moConcreteId ??= t.value as string;
          break;
        }
        if (last === "instance_id" && t.name === "stringValue" && rel.includes("Model") && !rel.includes("ConcreteModel")) {
          e.moInstanceId ??= t.value as string;
        } else if (last === "concrete_model_instance_id" && t.name === "stringValue") {
          e.moConcreteId ??= t.value as string;
        } else if (last === "concrete_model_type" && t.name === "stringValue") {
          e.moConcreteType ??= t.value as string;
        } else if (last === "base_camp_id_belong_to" && t.name === "stringValue") {
          e.moBaseCampId ??= t.value as string;
        } else if (
          prev === "translation" &&
          (last === "x" || last === "y" || last === "z") &&
          t.name === "numberValue" &&
          (rel.includes("initial_transform") || rel.includes("transform")) &&
          !rel.includes("ConcreteModel")
        ) {
          if (last === "x") e.moX ??= Number(t.value);
          else if (last === "y") e.moY ??= Number(t.value);
          else e.moZ ??= Number(t.value);
        } else if (
          (last === "target_container_id" || last === "item_container_id" || last === "product_item_container_id") &&
          t.name === "stringValue"
        ) {
          (e.moContainerIds ??= []).push(t.value as string);
        } else if (last === "target_work_id" && t.name === "stringValue") {
          (e.moWorkIds ??= []).push(t.value as string);
        } else if (last === "current_recipe_id" && t.name === "stringValue") {
          e.moRecipeId = t.value as string;
        } else if (last === "remain_product_num" && t.name === "numberValue") {
          e.moRemainProduct = Number(t.value);
        } else if ((last === "requested_product_num" || last === "request_product_num") && t.name === "numberValue") {
          e.moRequestedProduct = Number(t.value);
        } else if (last === "product_num" && t.name === "numberValue") {
          e.moProductNum = Number(t.value);
        } else if ((last === "work_amount" || last === "current_work_amount") && t.name === "numberValue") {
          e.moWorkAmount ??= Number(t.value);
        } else if ((last === "required_work_amount" || last === "max_work_amount") && t.name === "numberValue") {
          e.moRequiredWorkAmount ??= Number(t.value);
        } else if ((last === "stored_energy_amount" || last === "current_energy_amount") && t.name === "numberValue") {
          e.moStoredEnergy = Number(t.value);
        } else if ((last === "max_energy_storage" || last === "max_energy_amount") && t.name === "numberValue") {
          e.moMaxEnergy = Number(t.value);
        } else if ((last === "hatched_egg_item_id" || last === "egg_item_id" || (last === "static_id" && rel.includes("HatchedPalEgg"))) && t.name === "stringValue") {
          e.moEggItemId ??= t.value as string;
        } else if (last === "current_pal_egg_temp_diff" && t.name === "numberValue") {
          e.moEggTempDiff = Number(t.value);
        } else if ((last === "remain_time" || last === "remaining_time") && t.name === "numberValue") {
          e.moRemainTime = Number(t.value);
        } else if ((last === "required_time" || last === "breed_required_real_time") && t.name === "numberValue") {
          e.moRequiredTime = Number(t.value);
        } else if (last === "mission_id" && t.name === "stringValue") {
          e.moMissionId = t.value as string;
        } else if (last === "state" && rel.includes("ConcreteModel")) {
          if (t.name === "stringValue") e.moMissionState = (t.value as string).replace(/^.*::/, "");
          else if (t.name === "numberValue") e.moMissionState = String(t.value);
        } else if (last === "breed_progress" && t.name === "numberValue") {
          e.moBreedProgress = Number(t.value);
        } else if (typeof last === "number" && prev === "spawned_egg_instance_ids" && t.name === "stringValue") {
          e.moBreedEggCount = (e.moBreedEggCount ?? 0) + 1;
        } else if (last === "instance_id" && t.name === "stringValue" && (rel.includes("assigned_character") || rel.includes("spawned_character"))) {
          (e.moAssignedCharIds ??= []).push(t.value as string);
        }
        break;
      }

      case "WorkSaveData": {
        if (last === "id" && t.name === "stringValue" && !rel.includes("WorkAssignMap") && !rel.includes("assigned_individual_id")) {
          e.workId ??= t.value as string;
        } else if (last === "base_camp_id_belong_to" && t.name === "stringValue") {
          e.workBaseCampId ??= t.value as string;
        } else if (last === "owner_map_object_model_id" && t.name === "stringValue") {
          e.workOwnerModelId ??= t.value as string;
        } else if (last === "owner_map_object_concrete_model_id" && t.name === "stringValue") {
          e.workOwnerConcreteId ??= t.value as string;
        } else if ((last === "work_type" || last === "assign_define_data_id") && t.name === "stringValue") {
          e.workType ??= (t.value as string).replace(/^.*::/, "");
        } else if ((last === "work_amount" || last === "current_work_amount") && t.name === "numberValue") {
          e.workAmount ??= Number(t.value);
        } else if ((last === "required_work_amount" || last === "max_work_amount") && t.name === "numberValue") {
          e.workRequiredAmount ??= Number(t.value);
        } else {
          const idxPos = rel.indexOf("WorkAssignMap");
          if (idxPos >= 0) {
            // Find the numeric index inside WorkAssignMap.value[i]
            let entryIdx: number | null = null;
            for (let k = idxPos + 1; k < rel.length; k++) {
              if (typeof rel[k] === "number") {
                entryIdx = rel[k] as number;
                break;
              }
            }
            if (entryIdx !== null) {
              e.workAssigns ??= new Map();
              const slot = e.workAssigns.get(entryIdx) ?? {};
              if (last === "instance_id" && t.name === "stringValue") {
                slot.instanceId = t.value as string;
              } else if (last === "fixed" && (t.name === "trueValue" || t.name === "falseValue")) {
                slot.fixed = t.name === "trueValue";
              } else if (last === "state" && (t.name === "stringValue" || t.name === "numberValue")) {
                slot.state = String(t.value).replace(/^.*::/, "");
              }
              e.workAssigns.set(entryIdx, slot);
            }
          }
        }
        break;
      }

      case "CharacterSaveParameterMap": {
        if (prev === "IsPlayer" && last === "value" && t.name === "trueValue") {
          e.isPlayer = true;
          break;
        }
        if (rel[0] === "key" && prev === "InstanceId" && last === "value" && t.name === "stringValue") {
          e.charInstanceId = t.value as string;
          break;
        }
        if (prev === "ID" && last === "value" && t.name === "stringValue" && rel.includes("SlotId")) {
          e.charContainerId ??= t.value as string;
          break;
        }
        if (prev === "SlotIndex" && last === "value" && t.name === "numberValue" && rel.includes("SlotId")) {
          e.charSlotIndex = Number(t.value);
          break;
        }
        // CraftSpeeds: [{ WorkSuitability: { value: { value: "EPalWorkSuitability::Mining" } }, Rank: { value: 3 } }]
        if (rel.includes("CraftSpeeds")) {
          if (last === "value" && t.name === "stringValue") {
            const s = normalizeWorkSuitability(t.value as string);
            if (s) e.pendingSuitability = s;
          } else if (prev === "Rank" && last === "value" && t.name === "numberValue" && e.pendingSuitability) {
            (e.craftSpeeds ??= new Map()).set(e.pendingSuitability, Number(t.value));
            e.pendingSuitability = null;
          } else if (prev2 === "Rank" && prev === "value" && last === "value" && t.name === "numberValue" && e.pendingSuitability) {
            (e.craftSpeeds ??= new Map()).set(e.pendingSuitability, Number(t.value));
            e.pendingSuitability = null;
          }
          break;
        }
        // GotWorkSuitabilityAddRankList (Applied Technique Books): [{ WorkSuitability: ..., Rank: { value: 1 } }]
        if (rel.includes("GotWorkSuitabilityAddRankList")) {
          if (last === "value" && t.name === "stringValue") {
            const s = normalizeWorkSuitability(t.value as string);
            if (s) e.pendingAddSuitability = s;
          } else if (
            (prev === "Rank" || (prev2 === "Rank" && prev === "value")) &&
            last === "value" &&
            t.name === "numberValue" &&
            e.pendingAddSuitability
          ) {
            const map = (e.suitabilityAddRanks ??= new Map());
            map.set(e.pendingAddSuitability, (map.get(e.pendingAddSuitability) ?? 0) + Number(t.value));
            e.pendingAddSuitability = null;
          }
          break;
        }
        // Disabled work suitabilities if serialized in SaveParameter
        if (
          rel.some(
            (seg) =>
              typeof seg === "string" &&
              /Disable.*WorkSuitability|BaseCampWorkSuitabilityOption|WorkSuitabilityOption/i.test(seg),
          ) &&
          t.name === "stringValue"
        ) {
          const s = normalizeWorkSuitability(t.value as string);
          if (s) (e.disabledSuitabilities ??= new Set()).add(s);
          break;
        }
        // HP FixedPoint64: Hp.value.Value.value (or Hp.value.Value)
        if (((prev === "Value" && last === "value") || last === "Value") && t.name === "numberValue") {
          if (rel.includes("MaxHP") || rel.includes("MaxHp")) {
            e.maxHpRaw = Number(t.value);
            break;
          }
          if (rel.includes("Hp") || rel.includes("HP")) {
            e.hpRaw = Number(t.value);
            break;
          }
        }
        // PassiveSkillList
        if (typeof last === "number" && t.name === "stringValue" && rel.includes("PassiveSkillList")) {
          (e.passives ??= []).push(t.value as string);
          break;
        }
        // LastJumpedLocation / WorldLocation fallback position
        if (
          (rel.includes("LastJumpedLocation") || rel.includes("WorldLocation")) &&
          (last === "x" || last === "y" || last === "z") &&
          t.name === "numberValue"
        ) {
          if (last === "x") e.charPosX ??= Number(t.value);
          else if (last === "y") e.charPosY ??= Number(t.value);
          else e.charPosZ ??= Number(t.value);
          break;
        }

        if (last === "value" && typeof prev === "string") {
          const field = prev === "value" && typeof prev2 === "string" ? prev2 : prev;
          if (t.name === "stringValue") {
            const v = t.value as string;
            if (field === "NickName") e.nickName = v;
            else if (field === "CharacterID") e.characterId = v;
            else if (v.startsWith("EPalGenderType::")) e.gender = v;
            else if (field === "HungerType") e.hungerType = v;
            else if (field === "WorkerSick") e.workerSick = v;
            else if (field === "PhysicalHealth") e.physicalHealth = v;
          } else if (t.name === "numberValue") {
            const n = Number(t.value);
            if (field === "Level") e.levelNum = n;
            else if (field === "Rank" && !rel.includes("GotStatusPointList") && !rel.includes("GotExStatusPointList")) e.rank = n;
            else if (field === "CraftSpeed") e.craftSpeedBase = n;
            else if (field === "Rank_CraftSpeed") e.craftSpeedSoulRank = n;
            else if (field === "SanityValue") e.sanity = n;
            else if (field === "FullStomach") e.stomach = n;
            else if (field === "MaxFullStomach") e.maxStomach = n;
            else if (field === "FriendshipPoint") e.friendshipPoint = n;
          } else if (t.name === "trueValue" && field === "IsRarePal") {
            e.isLucky = true;
          }
        }
        break;
      }

      case "ItemContainerSaveData": {
        if (rel[0] === "key" && prev === "ID" && last === "value" && t.name === "stringValue") {
          e.keyContainerId = t.value as string;
          break;
        }
        if (prev === "SlotNum" && last === "value" && t.name === "numberValue") {
          e.slotNum = Number(t.value);
          break;
        }
        const slotsIdx = rel.indexOf("Slots");
        if (slotsIdx >= 0) {
          let idx: number | null = null;
          for (let k = slotsIdx + 1; k < rel.length; k++) {
            if (typeof rel[k] === "number") {
              idx = rel[k] as number;
              break;
            }
          }
          if (idx !== null) {
            e.slotsMap ??= new Map();
            const entry = e.slotsMap.get(idx) ?? {};
            if (last === "count" && t.name === "numberValue") entry.count = Number(t.value);
            else if (last === "static_id" && t.name === "stringValue") entry.staticId = t.value as string;
            e.slotsMap.set(idx, entry);
          }
        }
        break;
      }
    }
  }

  result(): ParsedLevelMonitorRaw {
    return {
      baseCamps: this.baseCamps,
      guilds: this.guilds,
      guildExtras: this.guildExtras,
      mapObjects: this.mapObjects,
      works: this.works,
      workersByContainer: this.workersByContainer,
      containers: this.containers,
      hadItemContainersBeforeMapObjects: this.hadItemContainersBeforeMapObjects,
      hadCharsBeforeBaseCamps: this.hadCharsBeforeBaseCamps,
    };
  }
}

async function runStreamPass(
  source: Readable,
  opts: ConstructorParameters<typeof MonitorStreamAnalyzer>[0] = {},
): Promise<ParsedLevelMonitorRaw> {
  return new Promise((resolve, reject) => {
    const analyzer = new MonitorStreamAnalyzer(opts);
    const parser = parserStream({ packValues: true, streamValues: false });
    parser.on("data", (t: Token) => analyzer.token(t));
    parser.on("end", () => resolve(analyzer.result()));
    parser.on("error", (err: Error) => reject(new Error(`Level.sav JSON 解析失败: ${err.message}`)));
    source.on("error", (err: Error) => reject(err));
    source.pipe(parser);
  });
}

/** 串流解析 Level.sav JSON（單一串流入口，單元測試直接呼叫；會 inline 收集所有容器）。 */
export async function parseMonitorLevelJsonStream(source: Readable): Promise<LevelMonitorSaveData> {
  const raw = await runStreamPass(source, { inlineContainers: true });
  return assembleSaveData(raw);
}

/** 檔案入口（兩趟串流：Pass 1 建據點/設施/帕魯索引，Pass 2 僅抽目標容器，大檔省記憶體）。 */
export async function parseMonitorLevelJsonFile(jsonPath: string): Promise<LevelMonitorSaveData> {
  const pass1 = await runStreamPass(fs.createReadStream(jsonPath), { inlineContainers: false });

  // Collect all container IDs referenced by base camp facilities + guild chests
  const targetContainers = new Set<string>();
  for (const mo of pass1.mapObjects) {
    for (const cid of mo.containerIds) targetContainers.add(normGuid(cid));
  }
  for (const extra of pass1.guildExtras.values()) {
    if (extra.storageContainerId) targetContainers.add(normGuid(extra.storageContainerId));
  }

  // If CharacterSaveParameterMap appeared before BaseCampSaveData, re-filter worker containers in Pass 2
  const targetWorkers = new Set<string>();
  if (pass1.hadCharsBeforeBaseCamps) {
    for (const bc of pass1.baseCamps) {
      const wc = normGuid(bc.workerContainerId);
      if (wc && !pass1.workersByContainer.has(wc)) targetWorkers.add(wc);
    }
  }

  if (targetContainers.size > 0 || targetWorkers.size > 0) {
    const pass2 = await runStreamPass(fs.createReadStream(jsonPath), {
      collectOnlyContainers: targetContainers,
      collectOnlyWorkerContainers: targetWorkers,
    });
    for (const [k, v] of pass2.containers) pass1.containers.set(k, v);
    for (const [k, v] of pass2.workersByContainer) pass1.workersByContainer.set(k, v);
  }

  return assembleSaveData(pass1);
}

/* ── Assemble parsed Level.sav raw sections into LevelMonitorSaveData ── */

export interface LevelMonitorSaveData {
  camps: MonitorBaseCamp[];
}

function aggregateItems(lists: MonitorItemStack[][]): MonitorItemStack[] {
  const totals = new Map<string, number>();
  for (const list of lists) {
    for (const it of list) {
      if (!it.itemId || it.count <= 0) continue;
      totals.set(it.itemId, (totals.get(it.itemId) ?? 0) + it.count);
    }
  }
  return [...totals.entries()]
    .map(([itemId, count]) => ({ itemId, count }))
    .sort((a, b) => b.count - a.count || a.itemId.localeCompare(b.itemId));
}

function buildSuitabilitiesList(
  levels: ReadonlyMap<WorkSuitabilityType, number>,
  disabled: ReadonlySet<WorkSuitabilityType>,
): { suitabilities: MonitorWorkSuitabilityEntry[]; disabledSuitabilities: WorkSuitabilityType[] } {
  const disabledOut: WorkSuitabilityType[] = [];
  const suitabilities: MonitorWorkSuitabilityEntry[] = MONITOR_WORK_SUITABILITIES.map((type) => {
    const level = levels.get(type) ?? 0;
    const isDisabled = disabled.has(type);
    if (isDisabled) disabledOut.push(type);
    return {
      type,
      level,
      enabled: level > 0 && !isDisabled,
    };
  });
  return { suitabilities, disabledSuitabilities: disabledOut };
}

/** 依照帕魯實例的 Trust/FriendshipPoint 粗估信賴度等級（0–10）。 */
function estimateFriendshipRank(point: number | null): number | null {
  if (point == null || !Number.isFinite(point)) return null;
  if (point <= 0) return 0;
  // Palworld trust ranks roughly scale 0..10
  return Math.min(10, Math.floor(point / 100));
}

function assembleSaveData(raw: ParsedLevelMonitorRaw): LevelMonitorSaveData {
  const guildById = new Map<string, RawGuild>();
  const guildByBaseId = new Map<string, RawGuild>();
  for (const g of raw.guilds) {
    guildById.set(normGuid(g.groupId), g);
    for (const bid of g.baseIds) guildByBaseId.set(normGuid(bid), g);
  }

  // Index works by workId, ownerMapObjectId, and assigned Pal instanceId
  const workById = new Map<string, RawWork>();
  const worksByOwnerMo = new Map<string, RawWork[]>();
  const fixedWorkByPal = new Map<string, RawWork>();
  const activeWorkByPal = new Map<string, RawWork>();

  for (const w of raw.works) {
    workById.set(normGuid(w.workId), w);
    if (w.ownerMapObjectId) {
      const k = normGuid(w.ownerMapObjectId);
      const arr = worksByOwnerMo.get(k) ?? [];
      arr.push(w);
      worksByOwnerMo.set(k, arr);
    }
    if (w.ownerConcreteId && normGuid(w.ownerConcreteId) !== normGuid(w.ownerMapObjectId)) {
      const k = normGuid(w.ownerConcreteId);
      const arr = worksByOwnerMo.get(k) ?? [];
      arr.push(w);
      worksByOwnerMo.set(k, arr);
    }
    for (const a of w.assigns) {
      const pk = normGuid(a.instanceId);
      if (a.fixed) fixedWorkByPal.set(pk, w);
      else if (!activeWorkByPal.has(pk)) activeWorkByPal.set(pk, w);
    }
  }

  // Group mapObjects by baseCampId (with spatial fallback if baseCampId is missing)
  const mosByCamp = new Map<string, RawMapObject[]>();
  for (const bc of raw.baseCamps) mosByCamp.set(normGuid(bc.id), []);

  for (const mo of raw.mapObjects) {
    const campNorm = normGuid(mo.baseCampId);
    if (campNorm && mosByCamp.has(campNorm)) {
      mosByCamp.get(campNorm)!.push(mo);
      continue;
    }
    if (mo.x != null && mo.y != null) {
      // Spatial fallback: attach to closest camp whose radius covers this object
      let bestCamp: string | null = null;
      let bestDist = Infinity;
      for (const bc of raw.baseCamps) {
        const d = Math.hypot(mo.x - bc.x, mo.y - bc.y);
        if (d <= bc.areaRange * 1.15 && d < bestDist) {
          bestDist = d;
          bestCamp = normGuid(bc.id);
        }
      }
      if (bestCamp) mosByCamp.get(bestCamp)!.push(mo);
    }
  }

  const camps: MonitorBaseCamp[] = raw.baseCamps.map((bc) => {
    const campNorm = normGuid(bc.id);
    const guild = guildById.get(normGuid(bc.groupId)) ?? guildByBaseId.get(campNorm);
    const guildId = bc.groupId || guild?.groupId || "";
    const guildExtra = guildId ? raw.guildExtras.get(normGuid(guildId)) : undefined;
    const campMos = mosByCamp.get(campNorm) ?? [];
    const center = { x: bc.x, y: bc.y, z: bc.z };
    const radius = bc.areaRange || DEFAULT_BASE_RADIUS;

    // MapObject lookup for fixed assignments
    const moById = new Map<string, RawMapObject>();
    for (const mo of campMos) {
      moById.set(normGuid(mo.instanceId), mo);
      moById.set(normGuid(mo.concreteInstanceId), mo);
    }

    // Build facilities, logistics, production, and warehouse
    const facilities: MonitorFacility[] = [];
    const feedBoxes: MonitorFeedBox[] = [];
    const medicineBoxes: MonitorMedicineBox[] = [];
    const bedsByType: Record<string, number> = {};
    let totalBeds = 0;
    let totalHotSprings = 0;
    let highGradeHotSprings = 0;
    let regularHotSprings = 0;
    let monitoringStandPresent = false;
    let palBoxId: string | null = null;

    const gatheringSites: MonitorProductionSite[] = [];
    const craftingStations: MonitorCraftingStation[] = [];
    const generators: MonitorPowerGenerator[] = [];
    const incubators: MonitorIncubator[] = [];
    const breedingFarms: MonitorBreedingFarm[] = [];
    const expeditions: MonitorExpedition[] = [];
    let hasLab = false;
    let labWorkAmount: number | null = null;
    let labRequiredAmount: number | null = null;

    // Warehouse aggregation across all base ItemChest* containers
    let warehouseChestCount = 0;
    let warehouseTotalSlots = 0;
    let warehouseUsedSlots = 0;
    const warehouseItemAgg = new Map<string, { totalCount: number; chestCount: number }>();

    const getContainer = (mo: RawMapObject): RawContainerData | null => {
      for (const cid of mo.containerIds) {
        const hit = raw.containers.get(normGuid(cid));
        if (hit) return hit;
      }
      return null;
    };

    const getLinkedWorks = (mo: RawMapObject): RawWork[] => {
      const seen = new Set<string>();
      const out: RawWork[] = [];
      const add = (w: RawWork | undefined) => {
        if (!w) return;
        const k = normGuid(w.workId);
        if (seen.has(k)) return;
        seen.add(k);
        out.push(w);
      };
      for (const wid of mo.workIds) add(workById.get(normGuid(wid)));
      for (const w of worksByOwnerMo.get(normGuid(mo.instanceId)) ?? []) add(w);
      for (const w of worksByOwnerMo.get(normGuid(mo.concreteInstanceId)) ?? []) add(w);
      return out;
    };

    for (const mo of campMos) {
      const cls = classifyMapObject(mo.mapObjectId, mo.concreteType);
      const linkedWorks = getLinkedWorks(mo);
      const assignedWorkerIds = [
        ...new Set([
          ...mo.assignedCharacterIds,
          ...linkedWorks.flatMap((w) => w.assigns.filter((a) => a.fixed).map((a) => a.instanceId)),
        ]),
      ];
      const allWorkIds = [...new Set([...mo.workIds, ...linkedWorks.map((w) => w.workId)])];
      const cont = getContainer(mo);
      const contItems = cont ? aggregateItems([cont.items]) : [];
      let badge: string | null = null;

      if (cls.category === "palbox") {
        palBoxId ??= mo.instanceId;
      } else if (cls.category === "monitoring_stand") {
        monitoringStandPresent = true;
      } else if (cls.category === "feed_box") {
        const totalFoodCount = contItems.reduce((s, it) => s + it.count, 0);
        feedBoxes.push({
          facilityId: mo.instanceId,
          mapObjectId: mo.mapObjectId,
          containerId: cont?.containerId ?? mo.containerIds[0] ?? null,
          slotCount: cont?.slotCount ?? 0,
          usedSlots: cont?.usedSlots ?? 0,
          totalFoodCount,
          items: contItems,
        });
        if (totalFoodCount === 0) badge = "EMPTY";
      } else if (cls.category === "medicine_box") {
        const totalCount = contItems.reduce((s, it) => s + it.count, 0);
        medicineBoxes.push({
          facilityId: mo.instanceId,
          mapObjectId: mo.mapObjectId,
          containerId: cont?.containerId ?? mo.containerIds[0] ?? null,
          slotCount: cont?.slotCount ?? 0,
          usedSlots: cont?.usedSlots ?? 0,
          totalCount,
          items: contItems,
        });
        if (totalCount === 0) badge = "EMPTY";
      } else if (cls.category === "bed") {
        totalBeds += 1;
        bedsByType[mo.mapObjectId] = (bedsByType[mo.mapObjectId] ?? 0) + 1;
      } else if (cls.category === "hot_spring") {
        totalHotSprings += 1;
        if (cls.isHighGradeSpa) highGradeHotSprings += 1;
        else regularHotSprings += 1;
      } else if (cls.isWarehouseChest) {
        warehouseChestCount += 1;
        if (cont) {
          warehouseTotalSlots += cont.slotCount;
          warehouseUsedSlots += cont.usedSlots;
          const seenInThisChest = new Set<string>();
          for (const it of cont.items) {
            if (!it.itemId || it.count <= 0) continue;
            const cur = warehouseItemAgg.get(it.itemId) ?? { totalCount: 0, chestCount: 0 };
            cur.totalCount += it.count;
            if (!seenInThisChest.has(it.itemId)) {
              cur.chestCount += 1;
              seenInThisChest.add(it.itemId);
            }
            warehouseItemAgg.set(it.itemId, cur);
          }
        }
      } else if (cls.siteCategory) {
        const totalCount = contItems.reduce((s, it) => s + it.count, 0);
        const maxStackCount = cont
          ? cont.items.reduce((m, it) => Math.max(m, it.count), 0)
          : contItems.reduce((m, it) => Math.max(m, it.count), 0);
        const isFull9999 = maxStackCount >= 9999 || (cls.siteCategory !== "ranch" && cls.siteCategory !== "farming" && totalCount >= 9999);
        gatheringSites.push({
          facilityId: mo.instanceId,
          mapObjectId: mo.mapObjectId,
          category: cls.siteCategory,
          containerId: cont?.containerId ?? mo.containerIds[0] ?? null,
          items: contItems,
          totalCount,
          isFull9999,
          maxStackCount,
          assignedWorkers: assignedWorkerIds,
        });
        if (isFull9999) badge = "9999";
      } else if (cls.craftCategory) {
        const target = mo.requestedProductNum ?? mo.productNum;
        const remain = mo.remainProductNum;
        const completed = target != null && remain != null ? Math.max(0, target - remain) : null;
        const workAmt = mo.workAmount ?? linkedWorks[0]?.workAmount ?? null;
        const reqAmt = mo.requiredWorkAmount ?? linkedWorks[0]?.requiredWorkAmount ?? null;
        const isLoopTarget = target != null && target >= 9000;
        let progressPct: number | null = null;
        if (isLoopTarget) {
          // Huge/loop queue (e.g. 9813/9999): completed/target is misleadingly 0%;
          // report single-item work progress if available, otherwise null.
          if (reqAmt != null && reqAmt > 0 && workAmt != null && workAmt > 0) {
            progressPct = Math.min(100, Math.round((workAmt / reqAmt) * 100));
          }
        } else if (target != null && target > 0 && completed != null) {
          progressPct = Math.min(100, Math.round((completed / target) * 100));
        } else if (reqAmt != null && reqAmt > 0 && workAmt != null) {
          progressPct = Math.min(100, Math.round((workAmt / reqAmt) * 100));
        }
        craftingStations.push({
          facilityId: mo.instanceId,
          mapObjectId: mo.mapObjectId,
          category: cls.craftCategory,
          activeRecipeId: mo.currentRecipeId,
          targetCount: target,
          remainingCount: remain,
          completedCount: completed,
          progressPct,
          outputItems: contItems,
          assignedWorkers: assignedWorkerIds,
        });
        if (mo.currentRecipeId) badge = mo.currentRecipeId;
      } else if (cls.category === "power") {
        const maxEnergy = mo.maxEnergy ?? 100;
        const currentEnergy = mo.storedEnergy ?? 0;
        const pct = maxEnergy > 0 ? Math.min(100, Math.round((currentEnergy / maxEnergy) * 100)) : 0;
        generators.push({
          facilityId: mo.instanceId,
          mapObjectId: mo.mapObjectId,
          currentEnergy: Math.round(currentEnergy * 10) / 10,
          maxEnergy: Math.round(maxEnergy * 10) / 10,
          pct,
        });
        badge = `${pct}%`;
      } else if (cls.category === "incubator") {
        const eggItemId = mo.eggItemId ?? contItems[0]?.itemId ?? null;
        const workAmt = mo.workAmount ?? linkedWorks[0]?.workAmount ?? null;
        const reqAmt = mo.requiredWorkAmount ?? linkedWorks[0]?.requiredWorkAmount ?? null;
        const progressPct =
          reqAmt != null && reqAmt > 0 && workAmt != null
            ? Math.min(100, Math.round((workAmt / reqAmt) * 100))
            : mo.remainTime === 0 && eggItemId
              ? 100
              : null;
        const ready = Boolean(eggItemId && ((progressPct != null && progressPct >= 100) || mo.remainTime === 0));
        const tempStatus =
          mo.eggTempDiff == null
            ? null
            : mo.eggTempDiff === 0
              ? "Comfortable"
              : mo.eggTempDiff > 0
                ? "Hot"
                : "Cold";
        incubators.push({
          facilityId: mo.instanceId,
          mapObjectId: mo.mapObjectId,
          eggItemId,
          remainingSeconds: mo.remainTime,
          progressPct,
          temperatureStatus: tempStatus,
          ready,
        });
        if (ready) badge = "READY";
      } else if (cls.category === "breeding") {
        const cakeCount = contItems
          .filter((it) => /cake/i.test(it.itemId))
          .reduce((s, it) => s + it.count, 0);
        const progressPct =
          mo.breedProgress != null
            ? Math.min(100, Math.round(mo.breedProgress * (mo.breedProgress <= 1 ? 100 : 1)))
            : null;
        breedingFarms.push({
          facilityId: mo.instanceId,
          mapObjectId: mo.mapObjectId,
          containerId: cont?.containerId ?? mo.containerIds[0] ?? null,
          parentInstanceIds: assignedWorkerIds,
          cakeCount,
          progressPct,
          eggCount: mo.breedEggCount,
        });
      } else if (cls.category === "expedition") {
        const rewardCount = contItems.reduce((s, it) => s + it.count, 0);
        let status: MonitorExpedition["status"] = "idle";
        if (mo.missionState && /complete|finish|reward/i.test(mo.missionState)) status = "completed";
        else if (mo.missionId && (mo.remainTime == null || mo.remainTime > 0)) status = "running";
        else if (mo.missionId && mo.remainTime === 0) status = "completed";
        const progressPct =
          mo.requiredTime && mo.requiredTime > 0 && mo.remainTime != null
            ? Math.min(100, Math.max(0, Math.round(((mo.requiredTime - mo.remainTime) / mo.requiredTime) * 100)))
            : status === "completed"
              ? 100
              : null;
        expeditions.push({
          facilityId: mo.instanceId,
          mapObjectId: mo.mapObjectId,
          expeditionId: mo.missionId,
          status,
          remainingSeconds: mo.remainTime,
          progressPct,
          rewardCount,
        });
        if (status === "completed") badge = "100%";
      } else if (cls.category === "lab") {
        hasLab = true;
        labWorkAmount = mo.workAmount ?? linkedWorks[0]?.workAmount ?? labWorkAmount;
        labRequiredAmount = mo.requiredWorkAmount ?? linkedWorks[0]?.requiredWorkAmount ?? labRequiredAmount;
      }

      if (mo.x != null && mo.y != null) {
        const pos = computeLocalPosition(center, radius, { x: mo.x, y: mo.y, z: mo.z ?? center.z });
        facilities.push({
          id: mo.instanceId,
          mapObjectId: mo.mapObjectId,
          category: cls.category,
          position: {
            worldX: pos.worldX,
            worldY: pos.worldY,
            worldZ: pos.worldZ,
            relX: pos.relX,
            relY: pos.relY,
            normX: pos.normX,
            normY: pos.normY,
          },
          assignable: cls.assignable,
          workIds: allWorkIds,
          assignedWorkerIds,
          requiredSuitability: cls.requiredSuitability,
          badge,
        });
      }
    }

    // Build worker Pals from Level.sav
    const rawWorkers = raw.workersByContainer.get(normGuid(bc.workerContainerId)) ?? [];
    const workers: MonitorWorkerPal[] = rawWorkers.map((w) => {
      const pk = normGuid(w.instanceId);
      const fixedW = fixedWorkByPal.get(pk) ?? null;
      const activeW = activeWorkByPal.get(pk) ?? fixedW;

      const fixedMo = fixedW
        ? moById.get(normGuid(fixedW.ownerMapObjectId)) ?? moById.get(normGuid(fixedW.ownerConcreteId)) ?? null
        : null;
      const activeMo = activeW
        ? moById.get(normGuid(activeW.ownerMapObjectId)) ?? moById.get(normGuid(activeW.ownerConcreteId)) ?? null
        : null;

      const actionRaw = activeW?.workType ?? activeMo?.mapObjectId ?? null;
      const action: MonitorPalAction = {
        category: actionRaw ? classifyPalAction(actionRaw) : "idle",
        raw: actionRaw,
        workId: activeW?.workId ?? null,
        targetFacilityId: activeMo?.instanceId ?? null,
        targetFacilityType: activeMo?.mapObjectId ?? null,
      };

      const { suitabilities, disabledSuitabilities } = buildSuitabilitiesList(w.craftSpeeds, w.disabledSuitabilities);
      const stomachPct =
        w.stomach != null && w.maxStomach != null && w.maxStomach > 0
          ? Math.min(100, Math.max(0, Math.round((w.stomach / w.maxStomach) * 100)))
          : null;

      return {
        instanceId: w.instanceId,
        characterId: w.characterId,
        nickname: w.nickname,
        level: w.level,
        gender: w.gender,
        isBoss: w.characterId.toUpperCase().startsWith("BOSS_"),
        isLucky: w.isLucky,
        rank: w.rank,
        friendshipRank: estimateFriendshipRank(w.friendshipPoint),
        friendshipPoint: w.friendshipPoint,
        passives: w.passives,
        craftSpeed: estimatePalCraftSpeed({
          baseCraftSpeed: w.craftSpeedBase,
          soulRank: w.craftSpeedSoulRank,
          passives: w.passives,
        }),
        craftSpeedSoulRank: w.craftSpeedSoulRank,
        hp: w.hp,
        maxHp: w.maxHp,
        san: w.san,
        maxSan: 100,
        stomach: w.stomach,
        maxStomach: w.maxStomach,
        stomachPct,
        hungerType: w.hungerType,
        sickness: w.sickness,
        condition: w.condition,
        action,
        position: w.lastPos ? computeLocalPosition(center, radius, w.lastPos) : null,
        suitabilities,
        disabledSuitabilities,
        fixedAssignment:
          fixedW && fixedMo
            ? {
                workId: fixedW.workId,
                facilityId: fixedMo.instanceId,
                facilityMapObjectId: fixedMo.mapObjectId,
              }
            : null,
        slotIndex: w.slotIndex,
        source: "save",
      };
    });

    // Logistics summary
    const foodBreakdown = aggregateItems(feedBoxes.map((f) => f.items));
    const totalFoodCount = foodBreakdown.reduce((s, it) => s + it.count, 0);
    const medicineItems = aggregateItems(medicineBoxes.map((m) => m.items));
    const medicineTotalCount = medicineItems.reduce((s, it) => s + it.count, 0);

    const logistics: MonitorLogistics = {
      feedBoxes,
      totalFoodCount,
      foodBreakdown,
      medicineBoxes,
      hasMedicineBox: medicineBoxes.length > 0,
      medicineTotalCount,
      medicineItems,
      beds: {
        total: totalBeds,
        workers: workers.length,
        deficit: Math.max(0, workers.length - totalBeds),
        byType: bedsByType,
      },
      hotSprings: {
        total: totalHotSprings,
        highGrade: highGradeHotSprings,
        regular: regularHotSprings,
        workersPerSpring: totalHotSprings > 0 ? Math.round((workers.length / totalHotSprings) * 10) / 10 : null,
      },
      monitoringStandPresent,
      palBoxId,
    };

    // Power summary
    const totalCurrentEnergy = Math.round(generators.reduce((s, g) => s + g.currentEnergy, 0) * 10) / 10;
    const totalMaxEnergy = Math.round(generators.reduce((s, g) => s + g.maxEnergy, 0) * 10) / 10;

    // Lab research summary
    let labResearch: MonitorLabResearch | null = null;
    if (hasLab || guildExtra?.currentResearchId || (guildExtra?.researchEntries.length ?? 0) > 0) {
      const completedSet = new Set(guildExtra?.completedResearchIds ?? []);
      const curId = guildExtra?.currentResearchId ?? null;
      const entries = (guildExtra?.researchEntries ?? []).map((en) => {
        const isCur = curId !== null && en.id === curId;
        const req = isCur ? labRequiredAmount : null;
        const pct = req && req > 0 ? Math.min(100, Math.round((en.workAmount / req) * 100)) : completedSet.has(en.id) ? 100 : null;
        return {
          id: en.id,
          workAmount: Math.round(en.workAmount * 10) / 10,
          requiredWorkAmount: req,
          progressPct: pct,
          completed: completedSet.has(en.id) || (pct != null && pct >= 100),
        };
      });
      const curEntry = curId ? entries.find((e) => e.id === curId) : null;
      const currentWorkAmount = curEntry?.workAmount ?? labWorkAmount;
      const progressPct =
        labRequiredAmount && labRequiredAmount > 0 && currentWorkAmount != null
          ? Math.min(100, Math.round((currentWorkAmount / labRequiredAmount) * 100))
          : curEntry?.progressPct ?? null;
      const readyToClaim = Boolean(curId && progressPct != null && progressPct >= 100);
      labResearch = {
        hasLab,
        currentResearchId: curId,
        currentWorkAmount,
        requiredWorkAmount: labRequiredAmount,
        progressPct,
        readyToClaim,
        completedCount: Math.max(completedSet.size, entries.filter((e) => e.completed).length),
        entries,
      };
    }

    const production: MonitorProduction = {
      gatheringSites,
      craftingStations,
      power: {
        hasGenerator: generators.length > 0,
        generators,
        totalCurrentEnergy,
        totalMaxEnergy,
        chargePct: totalMaxEnergy > 0 ? Math.min(100, Math.round((totalCurrentEnergy / totalMaxEnergy) * 100)) : null,
      },
      incubators,
      breedingFarms,
      expeditions,
      labResearch,
    };

    // Warehouse summary
    const warehouseItems: MonitorWarehouseItem[] = [...warehouseItemAgg.entries()]
      .map(([itemId, info]) => ({ itemId, totalCount: info.totalCount, chestCount: info.chestCount }))
      .sort((a, b) => b.totalCount - a.totalCount || a.itemId.localeCompare(b.itemId));

    const guildChestCont = guildExtra?.storageContainerId
      ? raw.containers.get(normGuid(guildExtra.storageContainerId)) ?? null
      : null;
    const guildChestItems = guildChestCont ? aggregateItems([guildChestCont.items]) : [];

    const warehouse: MonitorWarehouse = {
      chestCount: warehouseChestCount,
      totalSlots: warehouseTotalSlots,
      usedSlots: warehouseUsedSlots,
      totalItems: warehouseItems.reduce((s, it) => s + it.totalCount, 0),
      uniqueItemKinds: warehouseItems.length,
      items: warehouseItems,
      guildChest: guildChestCont
        ? {
            containerId: guildChestCont.containerId,
            items: guildChestItems,
            totalItems: guildChestItems.reduce((s, it) => s + it.count, 0),
          }
        : null,
    };

    const camp: MonitorBaseCamp = {
      id: bc.id,
      name: bc.name,
      guildId,
      guildName: guild?.name ?? "?",
      level: bc.level ?? guild?.baseCampLevel ?? null,
      state: bc.state || "Normal",
      center,
      mapCoord: savToMap(center.x, center.y),
      radius,
      workHardType: bc.workHardType ?? "Normal",
      workHardSource: bc.workHardType ? "save" : "default",
      workerCount: workers.length,
      maxWorkers: null,
      workers,
      logistics,
      production,
      facilities,
      warehouse,
      alerts: [],
    };
    camp.alerts = computeCampAlerts(camp, false);
    return camp;
  });

  return { camps };
}

/* ── Alerts computation ── */

export function computeCampAlerts(camp: MonitorBaseCamp, bridgeRunning: boolean): MonitorAlert[] {
  const alerts: MonitorAlert[] = [];

  const sickWorkers = camp.workers.filter((w) => w.sickness != null);
  if (sickWorkers.length > 0) {
    alerts.push({
      id: `sick-${camp.id}`,
      severity: "critical",
      code: "sick_pals",
      count: sickWorkers.length,
      detail: sickWorkers.map((w) => `${w.nickname || w.characterId}(${w.sickness})`).slice(0, 5).join(", "),
      targetIds: sickWorkers.map((w) => w.instanceId),
    });
  }

  const starvingWorkers = camp.workers.filter(
    (w) => (w.hungerType && /starv/i.test(w.hungerType)) || (w.stomachPct != null && w.stomachPct <= 10),
  );
  if (starvingWorkers.length > 0) {
    alerts.push({
      id: `starving-${camp.id}`,
      severity: "critical",
      code: "starving_pals",
      count: starvingWorkers.length,
      targetIds: starvingWorkers.map((w) => w.instanceId),
    });
  }

  const lowSanWorkers = camp.workers.filter((w) => w.san != null && w.san < 50);
  if (lowSanWorkers.length > 0) {
    const anyVeryLow = lowSanWorkers.some((w) => (w.san ?? 100) < 30);
    alerts.push({
      id: `low-san-${camp.id}`,
      severity: anyVeryLow ? "critical" : "warning",
      code: "low_san",
      count: lowSanWorkers.length,
      targetIds: lowSanWorkers.map((w) => w.instanceId),
    });
  }

  if (camp.logistics.hasMedicineBox && camp.logistics.medicineTotalCount === 0) {
    alerts.push({
      id: `med-empty-${camp.id}`,
      severity: "critical",
      code: "medicine_box_empty",
      targetIds: camp.logistics.medicineBoxes.map((m) => m.facilityId),
    });
  } else if (!camp.logistics.hasMedicineBox && camp.workers.length > 0) {
    alerts.push({
      id: `med-missing-${camp.id}`,
      severity: "warning",
      code: "medicine_box_missing",
    });
  }

  if (camp.logistics.feedBoxes.length > 0) {
    const lowThreshold = Math.max(20, camp.workers.length * 5);
    if (camp.logistics.totalFoodCount === 0) {
      alerts.push({
        id: `feed-empty-${camp.id}`,
        severity: "critical",
        code: "feed_box_empty",
        targetIds: camp.logistics.feedBoxes.map((f) => f.facilityId),
      });
    } else if (camp.logistics.totalFoodCount < lowThreshold) {
      alerts.push({
        id: `feed-low-${camp.id}`,
        severity: "warning",
        code: "feed_box_low",
        count: camp.logistics.totalFoodCount,
        targetIds: camp.logistics.feedBoxes.map((f) => f.facilityId),
      });
    }
  }

  const fullSites = camp.production.gatheringSites.filter((s) => s.isFull9999);
  if (fullSites.length > 0) {
    alerts.push({
      id: `full-9999-${camp.id}`,
      severity: "warning",
      code: "storage_full_9999",
      count: fullSites.length,
      detail: fullSites.map((s) => s.mapObjectId).join(", "),
      targetIds: fullSites.map((s) => s.facilityId),
    });
  }

  if (camp.production.labResearch?.hasLab && camp.production.labResearch.readyToClaim) {
    alerts.push({
      id: `lab-ready-${camp.id}`,
      severity: "info",
      code: "lab_ready",
      detail: camp.production.labResearch.currentResearchId ?? undefined,
    });
  }

  if (camp.logistics.beds.deficit > 0) {
    alerts.push({
      id: `beds-${camp.id}`,
      severity: "warning",
      code: "bed_deficit",
      count: camp.logistics.beds.deficit,
    });
  }

  if (camp.production.power.hasGenerator && camp.production.power.chargePct != null && camp.production.power.chargePct < 20) {
    alerts.push({
      id: `power-${camp.id}`,
      severity: "warning",
      code: "power_low",
      count: camp.production.power.chargePct,
    });
  }

  const stuckWorkers = camp.workers.filter((w) => w.position?.stuckSuspected);
  if (stuckWorkers.length > 0) {
    alerts.push({
      id: `stuck-${camp.id}`,
      severity: "warning",
      code: "stuck_pals",
      count: stuckWorkers.length,
      targetIds: stuckWorkers.map((w) => w.instanceId),
    });
  }

  if (!bridgeRunning) {
    alerts.push({
      id: `bridge-inactive-${camp.id}`,
      severity: "info",
      code: "bridge_inactive",
    });
  }

  return alerts;
}

/* ── Live bridge payload schema (normalized by monitor-bridge.ts) ── */

export interface LiveMonitorWorker {
  instanceId: string;
  characterId?: string;
  nickname?: string | null;
  level?: number;
  gender?: "male" | "female" | null;
  rank?: number;
  isBoss?: boolean;
  isLucky?: boolean;
  friendshipRank?: number | null;
  friendshipPoint?: number | null;
  passives?: string[];
  craftSpeed?: number | null;
  baseCraftSpeed?: number | null;
  craftSpeedSoulRank?: number | null;
  hp?: number | null;
  maxHp?: number | null;
  san?: number | null;
  stomach?: number | null;
  maxStomach?: number | null;
  hungerType?: string | null;
  sickness?: string | null;
  condition?: string | null;
  actorSpawned?: boolean;
  actionRaw?: string | null;
  actionCategory?: MonitorPalActionCategory | null;
  workId?: string | null;
  targetFacilityId?: string | null;
  targetFacilityType?: string | null;
  worldPos?: { x: number; y: number; z: number } | null;
  outOfBounds?: boolean;
  stuckSuspected?: boolean;
  suitabilities?: Partial<Record<WorkSuitabilityType, { level: number; enabled: boolean }>>;
  disabledSuitabilities?: WorkSuitabilityType[];
  fixedFacilityId?: string | null;
  fixedFacilityMapObjectId?: string | null;
  fixedWorkId?: string | null;
  slotIndex?: number | null;
}

export interface LiveMonitorFacility {
  facilityId: string;
  concreteModelId?: string | null;
  workId?: string | null;
  mapObjectId: string;
  assignable: boolean;
  assignedWorkerIds: string[];
  worldPos?: { x: number; y: number; z: number } | null;
}

export interface LiveMonitorCamp {
  id: string;
  name?: string;
  guildId?: string;
  guildName?: string;
  level?: number | null;
  state?: string;
  workerDirectorState?: string | null;
  hasMonitoringStand?: boolean;
  center?: { x: number; y: number; z: number };
  radius?: number;
  workHardType?: MonitorWorkHardType | null;
  workers: LiveMonitorWorker[];
  facilities?: LiveMonitorFacility[];
}

export interface LiveMonitorState {
  updatedAt: string;
  protocolVersion?: number;
  onlinePlayers?: MonitorOnlinePlayer[];
  camps: LiveMonitorCamp[];
}

/* ── Three-source merge: Live UE4SS Bridge + PalDefender REST + Level.sav ── */

export interface MergeMonitorParams {
  worldGuid: string | null;
  saveData: LevelMonitorSaveData | null;
  saveMeta: {
    available: boolean;
    levelSavMtime: string | null;
    parsedAt: string | null;
    cached: boolean;
    error: string | null;
  };
  pdGuilds: PdGuildList | null;
  pdGuildDetails: Map<string, PdGuildDetail>;
  liveState: LiveMonitorState | null;
  bridgeStatus: MonitorBridgeStatus;
  maxWorkersSetting?: number | null;
}

function emptyLogistics(workerCount: number): MonitorLogistics {
  return {
    feedBoxes: [],
    totalFoodCount: 0,
    foodBreakdown: [],
    medicineBoxes: [],
    hasMedicineBox: false,
    medicineTotalCount: 0,
    medicineItems: [],
    beds: { total: 0, workers: workerCount, deficit: 0, byType: {} },
    hotSprings: { total: 0, highGrade: 0, regular: 0, workersPerSpring: null },
    monitoringStandPresent: false,
    palBoxId: null,
  };
}

function emptyProduction(): MonitorProduction {
  return {
    gatheringSites: [],
    craftingStations: [],
    power: { hasGenerator: false, generators: [], totalCurrentEnergy: 0, totalMaxEnergy: 0, chargePct: null },
    incubators: [],
    breedingFarms: [],
    expeditions: [],
    labResearch: null,
  };
}

function emptyWarehouse(): MonitorWarehouse {
  return {
    chestCount: 0,
    totalSlots: 0,
    usedSlots: 0,
    totalItems: 0,
    uniqueItemKinds: 0,
    items: [],
    guildChest: null,
  };
}

export function buildMonitorSnapshot(params: MergeMonitorParams): MonitorSnapshot {
  const { worldGuid, saveData, saveMeta, pdGuilds, pdGuildDetails, liveState, bridgeStatus, maxWorkersSetting } = params;
  const nowIso = new Date().toISOString();

  // Map all camps by normalized 32-hex GUID
  const campMap = new Map<string, MonitorBaseCamp>();

  // 1) Seed from Level.sav (richest logistics/production/warehouse/facilities/worker metadata)
  for (const sc of saveData?.camps ?? []) {
    campMap.set(normGuid(sc.id), structuredClone(sc));
  }

  // 2) Overlay / add camps from PalDefender REST (/guilds & /guild/:id)
  if (pdGuilds?.available) {
    for (const g of pdGuilds.guilds) {
      const detail = pdGuildDetails.get(normGuid(g.id));
      const detailCamps = new Map((detail?.camps ?? []).map((c) => [normGuid(c.id), c]));
      for (const b of g.bases) {
        const key = normGuid(b.id);
        const dc = detailCamps.get(key);
        const existing = campMap.get(key);
        if (existing) {
          if (g.name && existing.guildName === "?") existing.guildName = g.name;
          if (dc?.level && existing.level == null) existing.level = dc.level;
          if (dc?.state) existing.state = dc.state;
        } else {
          const center = { x: b.worldX, y: b.worldY, z: 0 };
          campMap.set(key, {
            id: formatGuid(b.id),
            name: "",
            guildId: formatGuid(g.id),
            guildName: g.name || "?",
            level: dc?.level ?? (g.level || null),
            state: dc?.state || "Normal",
            center,
            mapCoord: savToMap(center.x, center.y),
            radius: DEFAULT_BASE_RADIUS,
            workHardType: "Normal",
            workHardSource: "default",
            workerCount: 0,
            maxWorkers: maxWorkersSetting ?? null,
            workers: [],
            logistics: emptyLogistics(0),
            production: emptyProduction(),
            facilities: [],
            warehouse: emptyWarehouse(),
            alerts: [],
          });
        }
      }
    }
  }

  // 3) Overlay live UE4SS bridge state (live actions, positions, SAN, stomach, sickness, suitabilities, workHardType)
  if (liveState && bridgeStatus.running) {
    for (const lc of liveState.camps) {
      const key = normGuid(lc.id);
      let camp = campMap.get(key);
      if (!camp) {
        const center = lc.center ?? { x: 0, y: 0, z: 0 };
        camp = {
          id: formatGuid(lc.id),
          name: lc.name ?? "",
          guildId: lc.guildId ? formatGuid(lc.guildId) : "",
          guildName: lc.guildName ?? "?",
          level: lc.level ?? null,
          state: lc.state ?? "Normal",
          workerDirectorState: lc.workerDirectorState ?? null,
          center,
          mapCoord: savToMap(center.x, center.y),
          radius: lc.radius ?? DEFAULT_BASE_RADIUS,
          workHardType: lc.workHardType ?? "Normal",
          workHardSource: lc.workHardType ? "live" : "default",
          workerCount: 0,
          maxWorkers: maxWorkersSetting ?? null,
          workers: [],
          logistics: {
            ...emptyLogistics(0),
            monitoringStandPresent: Boolean(lc.hasMonitoringStand),
          },
          production: emptyProduction(),
          facilities: [],
          warehouse: emptyWarehouse(),
          alerts: [],
        };
        campMap.set(key, camp);
      } else {
        if (lc.name) camp.name = lc.name;
        if (lc.level != null) camp.level = lc.level;
        if (lc.state) camp.state = lc.state;
        if (lc.workerDirectorState !== undefined) camp.workerDirectorState = lc.workerDirectorState;
        if (lc.hasMonitoringStand !== undefined) camp.logistics.monitoringStandPresent = lc.hasMonitoringStand;
        if (lc.radius && lc.radius > 0) camp.radius = lc.radius;
        if (lc.center) {
          camp.center = lc.center;
          camp.mapCoord = savToMap(lc.center.x, lc.center.y);
        }
        if (lc.workHardType) {
          camp.workHardType = lc.workHardType;
          camp.workHardSource = "live";
        }
      }

      // Merge live facilities (authoritative workId/facilityId/assignable/assignedWorkerIds from UE4SS).
      // Multiple PalWorkBase entries can share one facilityId (e.g. multi-slot works), so OR `assignable`
      // and union `assignedWorkerIds` across all live entries belonging to the same facility.
      if (lc.facilities && lc.facilities.length > 0) {
        const existingByKey = new Map<string, MonitorFacility>();
        for (const f of camp.facilities) existingByKey.set(normGuid(f.id), f);
        const touchedLive = new Set<MonitorFacility>();
        for (const lf of lc.facilities) {
          const fk = normGuid(lf.facilityId);
          const ck = lf.concreteModelId ? normGuid(lf.concreteModelId) : "";
          const existing = existingByKey.get(fk) ?? (ck ? existingByKey.get(ck) : undefined);
          const liveAssigned = lf.assignedWorkerIds.map(formatGuid);
          if (existing) {
            const firstLiveTouch = !touchedLive.has(existing);
            touchedLive.add(existing);
            existing.assignable = firstLiveTouch ? lf.assignable : existing.assignable || lf.assignable;
            if (lf.workId && !existing.workIds.some((w) => normGuid(w) === normGuid(lf.workId))) {
              existing.workIds.unshift(formatGuid(lf.workId));
            }
            if (firstLiveTouch) {
              existing.assignedWorkerIds = liveAssigned;
            } else if (liveAssigned.length > 0) {
              const seenAssigned = new Set(existing.assignedWorkerIds.map(normGuid));
              for (const wid of liveAssigned) {
                if (!seenAssigned.has(normGuid(wid))) {
                  seenAssigned.add(normGuid(wid));
                  existing.assignedWorkerIds.push(wid);
                }
              }
            }
            if (lf.worldPos) {
              const p = computeLocalPosition(camp.center, camp.radius, lf.worldPos);
              existing.position = {
                worldX: p.worldX,
                worldY: p.worldY,
                worldZ: p.worldZ,
                relX: p.relX,
                relY: p.relY,
                normX: p.normX,
                normY: p.normY,
              };
            }
            if (ck && !existingByKey.has(ck)) existingByKey.set(ck, existing);
          } else {
            const cls = classifyMapObject(lf.mapObjectId);
            const pos = computeLocalPosition(camp.center, camp.radius, lf.worldPos ?? camp.center);
            const added: MonitorFacility = {
              id: formatGuid(lf.facilityId),
              mapObjectId: lf.mapObjectId,
              category: cls.category,
              position: {
                worldX: pos.worldX,
                worldY: pos.worldY,
                worldZ: pos.worldZ,
                relX: pos.relX,
                relY: pos.relY,
                normX: pos.normX,
                normY: pos.normY,
              },
              assignable: lf.assignable,
              workIds: lf.workId ? [formatGuid(lf.workId)] : [],
              assignedWorkerIds: liveAssigned,
              requiredSuitability: cls.requiredSuitability,
              badge: null,
            };
            camp.facilities.push(added);
            touchedLive.add(added);
            existingByKey.set(fk, added);
            if (ck) existingByKey.set(ck, added);
          }
        }
      }

      const facilityById = new Map(camp.facilities.map((f) => [normGuid(f.id), f]));
      const saveWorkerById = new Map(camp.workers.map((w) => [normGuid(w.instanceId), w]));
      const mergedWorkers: MonitorWorkerPal[] = [];
      const seenLive = new Set<string>();

      for (const lw of lc.workers) {
        const wk = normGuid(lw.instanceId);
        seenLive.add(wk);
        const sw = saveWorkerById.get(wk);

        // Merge suitabilities: live takes precedence when provided, preserving save levels where live omits level
        const levelsMap = new Map<WorkSuitabilityType, number>();
        const disabledSet = new Set<WorkSuitabilityType>();
        if (sw) {
          for (const s of sw.suitabilities) {
            if (s.level > 0) levelsMap.set(s.type, s.level);
          }
          for (const d of sw.disabledSuitabilities) disabledSet.add(d);
        }
        if (lw.suitabilities) {
          // Live explicitly carries enabled/disabled state for every reported suitability
          for (const [k, v] of Object.entries(lw.suitabilities)) {
            const st = normalizeWorkSuitability(k);
            if (!st || !v) continue;
            if (v.level > 0) levelsMap.set(st, v.level);
            if (v.enabled) disabledSet.delete(st);
            else disabledSet.add(st);
          }
        }
        if (lw.disabledSuitabilities) {
          disabledSet.clear();
          for (const d of lw.disabledSuitabilities) {
            const st = normalizeWorkSuitability(d);
            if (st) disabledSet.add(st);
          }
        }
        const { suitabilities, disabledSuitabilities } = buildSuitabilitiesList(levelsMap, disabledSet);

        const passives = lw.passives && lw.passives.length > 0 ? lw.passives : (sw?.passives ?? []);
        const craftSpeedSoulRank =
          lw.craftSpeedSoulRank !== undefined ? lw.craftSpeedSoulRank : (sw?.craftSpeedSoulRank ?? null);
        const craftSpeed =
          lw.craftSpeed != null && lw.craftSpeed > 0
            ? Math.round(lw.craftSpeed)
            : lw.baseCraftSpeed != null && lw.baseCraftSpeed > 0
              ? estimatePalCraftSpeed({
                  baseCraftSpeed: lw.baseCraftSpeed,
                  soulRank: craftSpeedSoulRank,
                  passives,
                })
              : sw?.craftSpeed != null && sw.craftSpeed > 0
                ? sw.craftSpeed
                : estimatePalCraftSpeed({ soulRank: craftSpeedSoulRank, passives });
        const hp = lw.hp != null ? Math.round(lw.hp) : (sw?.hp ?? null);
        const maxHp =
          lw.maxHp != null && lw.maxHp > 0
            ? Math.round(lw.maxHp)
            : (sw?.maxHp != null && sw.maxHp > 0 ? sw.maxHp : null);

        const san = lw.san !== undefined ? lw.san : (sw?.san ?? null);
        const stomach = lw.stomach !== undefined ? lw.stomach : (sw?.stomach ?? null);
        const maxStomach =
          lw.maxStomach != null && lw.maxStomach > 0
            ? lw.maxStomach
            : (sw?.maxStomach != null && sw.maxStomach > 0 ? sw.maxStomach : null);
        const stomachPct =
          stomach != null && maxStomach != null && maxStomach > 0
            ? Math.min(100, Math.max(0, Math.round((stomach / maxStomach) * 100)))
            : sw?.stomachPct ?? null;
        const sickness = lw.sickness !== undefined ? normalizeSickness(lw.sickness) : (sw?.sickness ?? null);

        const campHibernated = Boolean(lc.workerDirectorState && lc.workerDirectorState !== "Active");
        const targetFac = lw.targetFacilityId ? facilityById.get(normGuid(lw.targetFacilityId)) : undefined;
        const actionRaw = lw.actionRaw ?? sw?.action.raw ?? null;
        let actionCategory: MonitorPalActionCategory =
          lw.actionCategory ?? (actionRaw ? classifyPalAction(actionRaw) : sw?.action.category ?? "idle");
        // When camp is hibernated (WorkerDirector != Active) or the Pal's 3D actor isn't spawned,
        // classify as "hibernated" rather than falsely flagging healthy workers as slacking ("idle").
        if (
          lw.actorSpawned === false ||
          (campHibernated && (actionCategory === "idle" || actionCategory === "unknown"))
        ) {
          actionCategory = "hibernated";
        }
        const actionWorkId = lw.workId !== undefined ? lw.workId : (sw?.action.workId ?? null);
        const actionTargetFacilityId =
          lw.targetFacilityId !== undefined
            ? (lw.targetFacilityId ? formatGuid(lw.targetFacilityId) : null)
            : (sw?.action.targetFacilityId ?? null);
        const actionTargetFacilityType =
          lw.targetFacilityType !== undefined
            ? (lw.targetFacilityType ?? targetFac?.mapObjectId ?? null)
            : (targetFac?.mapObjectId ?? sw?.action.targetFacilityType ?? null);
        const action: MonitorPalAction = {
          category: actionCategory,
          raw: actionRaw ?? (actionCategory === "hibernated" ? "Hibernated" : null),
          workId: actionWorkId,
          targetFacilityId: actionTargetFacilityId,
          targetFacilityType: actionTargetFacilityType,
        };

        let fixedAssignment = sw?.fixedAssignment ?? null;
        if (lw.fixedFacilityId !== undefined) {
          if (lw.fixedFacilityId === null || isZeroGuid(lw.fixedFacilityId)) {
            fixedAssignment = null;
          } else {
            const fm = facilityById.get(normGuid(lw.fixedFacilityId));
            fixedAssignment = {
              workId: lw.fixedWorkId ?? null,
              facilityId: formatGuid(lw.fixedFacilityId),
              facilityMapObjectId: lw.fixedFacilityMapObjectId ?? fm?.mapObjectId ?? "Facility",
            };
          }
        }

        const characterId = lw.characterId || sw?.characterId || "Unknown";
        let pos: MonitorLocalPos | null = sw?.position ?? null;
        if (lw.worldPos) {
          pos = computeLocalPosition(camp.center, camp.radius, lw.worldPos, Boolean(lw.stuckSuspected));
          // Respect explicit live bridge outOfBounds (e.g., hibernated Pals placed at spawn/facility are not out of bounds)
          if (lw.outOfBounds !== undefined) {
            pos.outOfBounds = lw.outOfBounds;
            pos.stuckSuspected = Boolean(lw.stuckSuspected) || lw.outOfBounds;
          }
        }

        mergedWorkers.push({
          instanceId: formatGuid(lw.instanceId),
          characterId,
          nickname: lw.nickname !== undefined ? lw.nickname : (sw?.nickname ?? null),
          level: lw.level ?? sw?.level ?? 1,
          gender: lw.gender !== undefined ? lw.gender : (sw?.gender ?? null),
          isBoss: lw.isBoss ?? sw?.isBoss ?? characterId.toUpperCase().startsWith("BOSS_"),
          isLucky: lw.isLucky ?? sw?.isLucky ?? false,
          rank: lw.rank ?? sw?.rank ?? 1,
          friendshipRank: lw.friendshipRank !== undefined ? lw.friendshipRank : (sw?.friendshipRank ?? estimateFriendshipRank(lw.friendshipPoint ?? null)),
          friendshipPoint: lw.friendshipPoint !== undefined ? lw.friendshipPoint : (sw?.friendshipPoint ?? null),
          passives,
          craftSpeed,
          craftSpeedSoulRank,
          hp,
          maxHp,
          san,
          maxSan: 100,
          stomach,
          maxStomach,
          stomachPct,
          hungerType: lw.hungerType !== undefined ? normalizeHungerType(lw.hungerType) : (sw?.hungerType ?? null),
          sickness,
          condition: lw.condition !== undefined ? lw.condition : (sw?.condition ?? null),
          action,
          position: pos,
          suitabilities,
          disabledSuitabilities,
          fixedAssignment,
          slotIndex: lw.slotIndex !== undefined ? lw.slotIndex : (sw?.slotIndex ?? null),
          source: sw ? "merged" : "live",
        });
      }

      // Live bridge is authoritative whenever WorkerDirector is past Init (including empty workers: []
      // when the last worker Pal was recalled to PalBox). Only fall back to Level.sav during Init.
      if (mergedWorkers.length > 0 || lc.workerDirectorState !== "Init") {
        camp.workers = mergedWorkers;
      }
      camp.workerCount = camp.workers.length;
      camp.logistics.beds.workers = camp.workers.length;
      camp.logistics.beds.deficit = Math.max(0, camp.workers.length - camp.logistics.beds.total);
      camp.logistics.hotSprings.workersPerSpring =
        camp.logistics.hotSprings.total > 0
          ? Math.round((camp.workers.length / camp.logistics.hotSprings.total) * 10) / 10
          : null;
    }
  }

  // Finalize camp metadata, sort workers & recompute alerts
  const camps = [...campMap.values()].map((camp) => {
    if (maxWorkersSetting != null && camp.maxWorkers == null) {
      camp.maxWorkers = maxWorkersSetting;
    }
    camp.workers.sort((a, b) => (a.slotIndex ?? 999) - (b.slotIndex ?? 999) || b.level - a.level);
    camp.workerCount = camp.workers.length;
    camp.alerts = computeCampAlerts(camp, bridgeStatus.running);
    return camp;
  });

  camps.sort((a, b) => b.workerCount - a.workerCount || a.guildName.localeCompare(b.guildName));

  return {
    generatedAt: nowIso,
    worldGuid,
    readOnly: !bridgeStatus.running,
    bridge: bridgeStatus,
    onlinePlayers: liveState?.onlinePlayers ?? [],
    sources: {
      bridge: {
        active: bridgeStatus.running,
        updatedAt: liveState?.updatedAt ?? bridgeStatus.lastHeartbeatAt,
        stale: bridgeStatus.stale,
        error: bridgeStatus.lastError,
      },
      paldefender: {
        active: Boolean(pdGuilds?.available),
        updatedAt: pdGuilds?.available ? nowIso : null,
        error: pdGuilds && !pdGuilds.available ? (pdGuilds.reason ?? null) : null,
      },
      save: {
        available: saveMeta.available,
        levelSavMtime: saveMeta.levelSavMtime,
        parsedAt: saveMeta.parsedAt,
        cached: saveMeta.cached,
        error: saveMeta.error,
      },
    },
    camps,
  };
}

/* ── Level.sav conversion & mtime+size cache (always read-only copy, always cleans temp) ── */

export interface LevelMonitorCacheEntry {
  cacheKey: string;
  worldGuid: string;
  levelSavMtime: string;
  parsedAt: string;
  data: LevelMonitorSaveData;
}

export interface LevelMonitorLoadResult {
  worldGuid: string | null;
  available: boolean;
  data: LevelMonitorSaveData | null;
  levelSavMtime: string | null;
  parsedAt: string | null;
  cached: boolean;
  error: string | null;
}

export type LevelConvertFn = (savCopyPath: string, jsonOutPath: string) => Promise<void>;

/** 子行程跑 palsav --to-json（固定 PYTHONHASHSEED=0，唯讀暫存檔）。 */
function runPalsavConvert(bin: string, savPath: string, jsonPath: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, ["--to-json", "-o", jsonPath, "--minify-json", "-f", savPath], {
      env: { ...process.env, PYTHONHASHSEED: "0" },
      windowsHide: true,
      stdio: ["ignore", "ignore", "pipe"],
    });
    const stderrTail: string[] = [];
    child.stderr.on("data", (chunk: Buffer) => {
      stderrTail.push(chunk.toString());
      while (stderrTail.length > 30) stderrTail.shift();
    });
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`Level.sav 转换超时（超过 ${CONVERT_TIMEOUT_MS / 60_000} 分钟）`));
    }, CONVERT_TIMEOUT_MS);
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(new Error(`无法执行 palsav 工具: ${err.message}`));
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0 && fs.existsSync(jsonPath)) return resolve();
      const tail = stderrTail.join("").slice(-400).trim();
      reject(new Error(`Level.sav 转换失败 (exit ${code})${tail ? `: ${tail}` : ""}`));
    });
  });
}

/** 建立帶 mtime+size 快取與並發去重的 Level.sav 監控台解析器（方便單元測試注入 convertFn）。 */
export function createLevelMonitorLoader(deps?: { convertFn?: LevelConvertFn }) {
  const cache = new Map<string, LevelMonitorCacheEntry>();
  const inflight = new Map<string, Promise<LevelMonitorCacheEntry>>();

  async function loadFromFile(
    levelSavPath: string,
    worldGuid: string,
    tmpParentDir: string,
    convertFn: LevelConvertFn,
    forceRefresh = false,
  ): Promise<LevelMonitorLoadResult> {
    if (!fs.existsSync(levelSavPath)) {
      return {
        worldGuid,
        available: false,
        data: null,
        levelSavMtime: null,
        parsedAt: null,
        cached: false,
        error: `找不到 Level.sav (${worldGuid})`,
      };
    }

    const stat = fs.statSync(levelSavPath);
    const cacheKey = `${levelSavPath}|${stat.mtimeMs}|${stat.size}`;
    const prev = cache.get(levelSavPath);

    if (!forceRefresh && prev && prev.cacheKey === cacheKey) {
      return {
        worldGuid,
        available: true,
        data: prev.data,
        levelSavMtime: prev.levelSavMtime,
        parsedAt: prev.parsedAt,
        cached: true,
        error: null,
      };
    }

    let pending = inflight.get(cacheKey);
    if (!pending) {
      pending = (async (): Promise<LevelMonitorCacheEntry> => {
        const tmpDir = path.join(
          tmpParentDir,
          `monitor-tmp-${Date.now().toString(36)}-${crypto.randomBytes(4).toString("hex")}`,
        );
        fs.mkdirSync(tmpDir, { recursive: true });
        try {
          const savCopy = path.join(tmpDir, "Level.sav");
          const jsonPath = path.join(tmpDir, "Level.sav.json");
          // Read-only copy: never lock or mutate live Level.sav
          await fs.promises.copyFile(levelSavPath, savCopy);
          await convertFn(savCopy, jsonPath);
          const data = await parseMonitorLevelJsonFile(jsonPath);
          const entry: LevelMonitorCacheEntry = {
            cacheKey,
            worldGuid,
            levelSavMtime: stat.mtime.toISOString(),
            parsedAt: new Date().toISOString(),
            data,
          };
          cache.set(levelSavPath, entry);
          return entry;
        } finally {
          fs.rmSync(tmpDir, { recursive: true, force: true });
        }
      })().finally(() => {
        inflight.delete(cacheKey);
      });
      inflight.set(cacheKey, pending);
    }

    try {
      const entry = await pending;
      return {
        worldGuid,
        available: true,
        data: entry.data,
        levelSavMtime: entry.levelSavMtime,
        parsedAt: entry.parsedAt,
        cached: false,
        error: null,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      // Degrade gracefully to previous cached snapshot if available
      if (prev) {
        return {
          worldGuid,
          available: true,
          data: prev.data,
          levelSavMtime: prev.levelSavMtime,
          parsedAt: prev.parsedAt,
          cached: true,
          error: msg,
        };
      }
      return {
        worldGuid,
        available: false,
        data: null,
        levelSavMtime: stat.mtime.toISOString(),
        parsedAt: null,
        cached: false,
        error: msg,
      };
    }
  }

  async function loadForInstance(
    rec: InstanceRecord,
    ctx: DriverContext,
    opts: { forceRefresh?: boolean; worldGuid?: string | null } = {},
  ): Promise<LevelMonitorLoadResult> {
    if (rec.backend === "k8s") {
      return {
        worldGuid: opts.worldGuid ?? null,
        available: false,
        data: null,
        levelSavMtime: null,
        parsedAt: null,
        cached: false,
        error: "k8s 后端暂不支持直接读取 Level.sav 监控台快照",
      };
    }
    const worldGuid = opts.worldGuid ?? (await activeWorldGuidAsync(rec, ctx));
    if (!worldGuid) {
      return {
        worldGuid: null,
        available: false,
        data: null,
        levelSavMtime: null,
        parsedAt: null,
        cached: false,
        error: "尚未检测到启用中的世界存档",
      };
    }

    const levelSavPath = path.join(worldDirOf(rec, ctx, worldGuid), "Level.sav");
    if (!fs.existsSync(levelSavPath)) {
      return {
        worldGuid,
        available: false,
        data: null,
        levelSavMtime: null,
        parsedAt: null,
        cached: false,
        error: `找不到世界 ${worldGuid} 的 Level.sav`,
      };
    }

    const support = saveHealthSupport(rec);
    if (!deps?.convertFn && !support.supported) {
      return {
        worldGuid,
        available: false,
        data: null,
        levelSavMtime: fs.statSync(levelSavPath).mtime.toISOString(),
        parsedAt: null,
        cached: false,
        error: support.reason ?? "此平台不支持 palsav 解析",
      };
    }

    // Fast path: check mtime+size cache before touching ensurePalsav
    const stat = fs.statSync(levelSavPath);
    const cacheKey = `${levelSavPath}|${stat.mtimeMs}|${stat.size}`;
    const prev = cache.get(levelSavPath);
    if (!opts.forceRefresh && prev && prev.cacheKey === cacheKey) {
      return {
        worldGuid,
        available: true,
        data: prev.data,
        levelSavMtime: prev.levelSavMtime,
        parsedAt: prev.parsedAt,
        cached: true,
        error: null,
      };
    }

    let containerRunner: ContainerHealthRunner | null = null;
    try {
      let convertFn: LevelConvertFn;
      if (deps?.convertFn) {
        convertFn = deps.convertFn;
      } else {
        const bin = process.env.PALSERVER_PALSAV_BIN || (await ensurePalsav(rec));
        if (rec.backend === "docker") {
          containerRunner = new ContainerHealthRunner(rec, bin, `monitor-${rec.id}-${Date.now().toString(36)}`);
          convertFn = (savCopy, jsonOut) => containerRunner!.convert(savCopy, jsonOut);
        } else {
          convertFn = (savCopy, jsonOut) => runPalsavConvert(bin, savCopy, jsonOut);
        }
      }
      fs.mkdirSync(ctx.instanceDir, { recursive: true });
      return await loadFromFile(levelSavPath, worldGuid, ctx.instanceDir, convertFn, opts.forceRefresh);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return {
        worldGuid,
        available: Boolean(prev),
        data: prev?.data ?? null,
        levelSavMtime: prev?.levelSavMtime ?? stat.mtime.toISOString(),
        parsedAt: prev?.parsedAt ?? null,
        cached: Boolean(prev),
        error: msg,
      };
    } finally {
      await containerRunner?.cleanup().catch(() => {});
    }
  }

  return {
    loadFromFile,
    loadForInstance,
    clearCache: () => cache.clear(),
  };
}

export const levelMonitorLoader = createLevelMonitorLoader();
