import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  FiActivity,
  FiAlertCircle,
  FiAlertTriangle,
  FiBatteryCharging,
  FiBox,
  FiCheck,
  FiCheckCircle,
  FiChevronDown,
  FiClock,
  FiCompass,
  FiDownload,
  FiDroplet,
  FiHeart,
  FiHome,
  FiInfo,
  FiLayers,
  FiMapPin,
  FiMonitor,
  FiMoon,
  FiPackage,
  FiPause,
  FiPlay,
  FiPower,
  FiRefreshCw,
  FiRotateCcw,
  FiSearch,
  FiSliders,
  FiThermometer,
  FiTool,
  FiTrash2,
  FiUsers,
  FiZap,
} from "react-icons/fi";
import {
  GiAnvil,
  GiBarn,
  GiBed,
  GiCampfire,
  GiCardboardBox,
  GiCompass,
  GiCrossedSwords,
  GiCrown,
  GiEggClutch,
  GiElectric,
  GiHotSurface,
  GiMeal,
  GiMedicines,
  GiOre,
  GiRoundBottomFlask,
  GiSnowflake1,
  GiSprout,
  GiWaterDrop,
  GiWheat,
  GiWoodAxe,
} from "react-icons/gi";
import {
  MONITOR_WORK_HARD_TYPES,
  MONITOR_WORK_SUITABILITIES,
  type MonitorAlert,
  type MonitorBaseCamp,
  type MonitorFacility,
  type MonitorFacilityCategory,
  type MonitorItemStack,
  type MonitorPalActionCategory,
  type MonitorSnapshot,
  type MonitorWorkerPal,
  type MonitorWorkHardType,
  type WorkSuitabilityType,
} from "@palserver/shared";
import type { AgentClient } from "./api";
import {
  displayName,
  findCharacter,
  itemIconUrl,
  useGameData,
  type GameData,
  type GameEntity,
} from "./gameData";
import { localizeBaseName, t, useI18n } from "./i18n";
import { EmptyState, Select, btn, btnDanger, btnGhost, card, errorCls, inputCls } from "./ui";

/* ── 12 項工作適性視覺與語意對照（對應 EPalWorkSuitability） ── */

interface SuitabilityMeta {
  label: string;
  short: string;
  icon: (cls?: string) => ReactNode;
  activeCls: string;
}

const SUITABILITY_META: Record<WorkSuitabilityType, SuitabilityMeta> = {
  EmitFlame: {
    label: "生火",
    short: "火",
    icon: (c = "size-3.5") => <GiCampfire className={c} />,
    activeCls: "border-orange-500/45 bg-orange-500/15 text-orange-500",
  },
  Watering: {
    label: "澆水",
    short: "水",
    icon: (c = "size-3.5") => <GiWaterDrop className={c} />,
    activeCls: "border-sky-500/45 bg-sky-500/15 text-sky-500",
  },
  Seeding: {
    label: "播種",
    short: "種",
    icon: (c = "size-3.5") => <GiSprout className={c} />,
    activeCls: "border-grass/50 bg-grass/15 text-grass",
  },
  GenerateElectricity: {
    label: "發電",
    short: "電",
    icon: (c = "size-3.5") => <GiElectric className={c} />,
    activeCls: "border-sun/55 bg-sun/15 text-sun",
  },
  Handcraft: {
    label: "手工",
    short: "手",
    icon: (c = "size-3.5") => <GiAnvil className={c} />,
    activeCls: "border-pal/50 bg-pal/15 text-pal",
  },
  Collection: {
    label: "採集",
    short: "採",
    icon: (c = "size-3.5") => <GiWheat className={c} />,
    activeCls: "border-lime-500/50 bg-lime-500/15 text-lime-500",
  },
  Deforest: {
    label: "伐木",
    short: "木",
    icon: (c = "size-3.5") => <GiWoodAxe className={c} />,
    activeCls: "border-emerald-500/50 bg-emerald-500/15 text-emerald-500",
  },
  Mining: {
    label: "挖礦",
    short: "礦",
    icon: (c = "size-3.5") => <GiOre className={c} />,
    activeCls: "border-ink-muted/40 bg-card-soft text-ink",
  },
  ProductMedicine: {
    label: "製藥",
    short: "藥",
    icon: (c = "size-3.5") => <GiMedicines className={c} />,
    activeCls: "border-teal-500/50 bg-teal-500/15 text-teal-500",
  },
  Cool: {
    label: "冷卻",
    short: "冷",
    icon: (c = "size-3.5") => <GiSnowflake1 className={c} />,
    activeCls: "border-cyan-500/50 bg-cyan-500/15 text-cyan-500",
  },
  Transport: {
    label: "搬運",
    short: "搬",
    icon: (c = "size-3.5") => <GiCardboardBox className={c} />,
    activeCls: "border-amber-500/50 bg-amber-500/15 text-amber-500",
  },
  MonsterFarm: {
    label: "牧場",
    short: "牧",
    icon: (c = "size-3.5") => <GiBarn className={c} />,
    activeCls: "border-rose-500/45 bg-rose-500/15 text-rose-500",
  },
};

/* ── 即時動作膠囊樣式 ── */

interface ActionMeta {
  label: string;
  icon: ReactNode;
  cls: string;
  dotColor: string;
}

const ACTION_META: Record<MonitorPalActionCategory, ActionMeta> = {
  mining: {
    label: "挖礦",
    icon: <GiOre className="size-3.5" />,
    cls: "border-ink-muted/40 bg-card-soft text-ink",
    dotColor: "#94a3b8",
  },
  transporting: {
    label: "搬運",
    icon: <GiCardboardBox className="size-3.5" />,
    cls: "border-amber-500/45 bg-amber-500/15 text-amber-500",
    dotColor: "#f59e0b",
  },
  watering: {
    label: "澆水",
    icon: <GiWaterDrop className="size-3.5" />,
    cls: "border-sky-500/45 bg-sky-500/15 text-sky-500",
    dotColor: "#0ea5e9",
  },
  seeding: {
    label: "播種",
    icon: <GiSprout className="size-3.5" />,
    cls: "border-grass/45 bg-grass/15 text-grass",
    dotColor: "#58ba64",
  },
  gathering: {
    label: "採集",
    icon: <GiWheat className="size-3.5" />,
    cls: "border-lime-500/45 bg-lime-500/15 text-lime-500",
    dotColor: "#84cc16",
  },
  lumbering: {
    label: "伐木",
    icon: <GiWoodAxe className="size-3.5" />,
    cls: "border-emerald-500/45 bg-emerald-500/15 text-emerald-500",
    dotColor: "#10b981",
  },
  kindling: {
    label: "生火",
    icon: <GiCampfire className="size-3.5" />,
    cls: "border-orange-500/45 bg-orange-500/15 text-orange-500",
    dotColor: "#f97316",
  },
  handcraft: {
    label: "手工",
    icon: <GiAnvil className="size-3.5" />,
    cls: "border-pal/45 bg-pal/15 text-pal",
    dotColor: "#3fa7e0",
  },
  cooling: {
    label: "冷卻",
    icon: <GiSnowflake1 className="size-3.5" />,
    cls: "border-cyan-500/45 bg-cyan-500/15 text-cyan-500",
    dotColor: "#06b6d4",
  },
  electricity: {
    label: "發電",
    icon: <GiElectric className="size-3.5" />,
    cls: "border-sun/50 bg-sun/15 text-sun",
    dotColor: "#eab308",
  },
  medicine: {
    label: "製藥",
    icon: <GiMedicines className="size-3.5" />,
    cls: "border-teal-500/45 bg-teal-500/15 text-teal-500",
    dotColor: "#14b8a6",
  },
  farming: {
    label: "牧場",
    icon: <GiBarn className="size-3.5" />,
    cls: "border-rose-500/45 bg-rose-500/15 text-rose-500",
    dotColor: "#f43f5e",
  },
  spa: {
    label: "泡溫泉",
    icon: <GiHotSurface className="size-3.5" />,
    cls: "border-cyan-500/45 bg-cyan-500/15 text-cyan-500",
    dotColor: "#22d3ee",
  },
  sleeping: {
    label: "睡覺",
    icon: <FiMoon className="size-3.5" />,
    cls: "border-indigo-400/45 bg-indigo-500/15 text-indigo-400",
    dotColor: "#818cf8",
  },
  eating: {
    label: "吃飯",
    icon: <GiMeal className="size-3.5" />,
    cls: "border-sun/45 bg-sun/15 text-sun",
    dotColor: "#f2b64f",
  },
  resting: {
    label: "休息",
    icon: <FiClock className="size-3.5" />,
    cls: "border-pal/35 bg-pal/10 text-pal",
    dotColor: "#60a5fa",
  },
  moving: {
    label: "移動中",
    icon: <FiCompass className="size-3.5" />,
    cls: "border-line bg-card-soft text-ink-muted",
    dotColor: "#94a3b8",
  },
  combat: {
    label: "戰鬥中",
    icon: <GiCrossedSwords className="size-3.5" />,
    cls: "border-berry/45 bg-berry/15 text-berry",
    dotColor: "#ef6a6a",
  },
  idle: {
    label: "發呆",
    icon: <FiPause className="size-3.5" />,
    cls: "border-dashed border-sun/45 bg-sun/10 text-sun",
    dotColor: "#f59e0b",
  },
  unknown: {
    label: "待機",
    icon: <FiActivity className="size-3.5" />,
    cls: "border-line bg-card-soft text-ink-muted",
    dotColor: "#94a3b8",
  },
};

/* ── 工作強度（普通 / 努力 / 超殘酷） ── */

const WORK_HARD_META: Record<
  MonitorWorkHardType,
  { label: string; desc: string; activeCls: string }
> = {
  Normal: {
    label: "普通",
    desc: "標準作業節奏，SAN 消耗平穩",
    activeCls: "border-grass bg-grass text-white shadow-sm",
  },
  Hard: {
    label: "努力",
    desc: "提高作業速度，SAN 與飽食度消耗加快",
    activeCls: "border-sun bg-sun text-white shadow-sm",
  },
  SuperHard: {
    label: "超殘酷",
    desc: "極限作業速度，極易生病與掉 SAN",
    activeCls: "border-berry bg-berry text-white shadow-sm",
  },
};

/* ── 常見疾病與飢餓名稱對照 ── */

const SICKNESS_LABELS: Record<string, string> = {
  Cold: "感冒",
  Sprain: "扭傷",
  Depression: "抑鬱",
  DepressionSprain: "抑鬱症",
  DisturbingElement: "不安分子",
  Fracture: "骨折",
  Weakness: "虛弱",
  Overfull: "吃太撐",
  Bulimia: "暴食症",
  GastricUlcer: "胃潰瘍",
  Ulcer: "胃潰瘍",
  Insomnia: "失眠",
  Injured: "受傷",
  Sick: "生病",
};

const HUNGER_LABELS: Record<string, string> = {
  Hunger: "飢餓",
  Starvation: "饑荒",
};

const TEMPERATURE_LABELS: Record<string, string> = {
  Comfortable: "舒適",
  SlightlyHot: "略熱",
  Hot: "過熱",
  VeryHot: "極熱",
  SlightlyCold: "略冷",
  Cold: "過冷",
  VeryCold: "極冷",
};

function localizeSickness(raw: string): string {
  const clean = raw.replace(/^EPalBaseCampWorkerSickType::/i, "").trim();
  const hit = Object.entries(SICKNESS_LABELS).find(([k]) => k.toLowerCase() === clean.toLowerCase());
  return t(hit ? hit[1] : clean);
}

function localizeTemperatureStatus(raw: string): string {
  const clean = raw.replace(/^EPal[A-Za-z0-9_]*::/i, "").trim();
  const hit = Object.entries(TEMPERATURE_LABELS).find(([k]) => k.toLowerCase() === clean.toLowerCase());
  return t(hit ? hit[1] : clean);
}

/* ── 建築 / 設施 ID 在地化 ── */

const FACILITY_PATTERNS: [RegExp, string][] = [
  [/StonePit/i, "採石場"],
  [/StationDeforest.*3/i, "伐木場 III"],
  [/StationDeforest.*2/i, "伐木場 II"],
  [/StationDeforest|WoodStorage|WoodBench|LoggingSite|LumberSite|TreeFarm/i, "伐木場"],
  [/CopperPit_?2|OreMiningSite2|CopperMine2/i, "金屬礦場 II"],
  [/CopperPit|OreMiningSite|CopperMine/i, "金屬礦場"],
  [/CoalPit|CoalMine/i, "石炭礦場"],
  [/SulfurPit|SulfurMine/i, "硫磺礦場"],
  [/QuartzPit|PureQuartzMine|QuartzMine/i, "純水晶礦場"],
  [/CrystalPit|HexoliteQuartzMine|ChromiteMine/i, "六稜晶礦場"],
  [/SkyIslandOrePit/i, "烈陽金屬採礦場"],
  [/OilPump.*0?2/i, "高壓原油開採機"],
  [/OilPump|OilExtractor|CrudeOil/i, "原油開採機"],
  [/Farm_?SkillFruits/i, "技能果實農園"],
  [/AncientFarmBlock/i, "古代文明栽培器"],
  [/FarmBlockV2_Berries|BerryFarm/i, "野莓農園"],
  [/FarmBlockV2_Wheat|WheatFarm/i, "小麥農園"],
  [/FarmBlockV2_Tomato|TomatoFarm/i, "番茄農園"],
  [/FarmBlockV2_Lettuce|LettuceFarm/i, "生菜農園"],
  [/FarmBlockV2_Carrot/i, "胡蘿蔔農園"],
  [/FarmBlockV2_Onion/i, "洋蔥農園"],
  [/FarmBlockV2_Potato/i, "馬鈴薯農園"],
  [/FarmBlock/i, "農園"],
  [/MonsterFarm|Ranch/i, "家畜牧場"],
  [/HugeKitchen/i, "大型廚房"],
  [/AncientCookingStove/i, "古代文明廚房"],
  [/ElectricKitchen/i, "電氣廚房"],
  [/CookingStove|Campfire/i, "料理鍋"],
  [/AncientBlastFurnace/i, "古代文明熔爐"],
  [/BlastFurnace.*4/i, "巨大熔爐"],
  [/BlastFurnace.*3|ElectricFurnace/i, "電氣爐"],
  [/BlastFurnace.*2|ImprovedFurnace/i, "改善後的爐"],
  [/BlastFurnace|Furnace/i, "原始的爐"],
  [/WeaponFactory.*0?4/i, "高等文明武器工廠"],
  [/WeaponFactory.*0?3/i, "武器生產線 II"],
  [/WeaponFactory.*0?2/i, "武器生產線"],
  [/WeaponFactory/i, "武器製作台"],
  [/SphereFactory.*0?4/i, "高等文明帕魯球工廠"],
  [/SphereFactory.*0?3/i, "帕魯球流水線工廠 II"],
  [/SphereFactory.*0?2/i, "帕魯球流水線工廠"],
  [/SphereFactory|SphereWorkbench/i, "帕魯球製作台"],
  [/Factory_Money/i, "金幣製造工廠"],
  [/Factory_Hard.*0?4/i, "高等文明作業工廠"],
  [/Factory_Hard_0?3|Factory.*3/i, "生產線工廠 II"],
  [/Factory_Hard_0?2|Factory.*2/i, "生產線工廠"],
  [/Factory/i, "流水線工廠"],
  [/AncientMultiProduct/i, "古代文明物質生成器"],
  [/AncientRelicRecycler/i, "古代文明遺物轉換器"],
  [/AncientWorkBench/i, "古代文明工作台"],
  [/MedicineFacility.*0?3/i, "高等文明製藥台"],
  [/MedicineFacility.*0?2|MedicineBench.*0?3|ElectricMedicine/i, "電氣製藥台"],
  [/MedicineFacility.*0?1|MedicineBench.*0?2/i, "中世紀製藥台"],
  [/MedicineFacility|MedicineBench/i, "製藥台"],
  [/IceCrusher|Crusher.*0?2|RefrigeratedCrusher/i, "冷卻粉碎機"],
  [/Crusher/i, "粉碎機"],
  [/FlourMill/i, "磨粉機"],
  [/WorkBench_02|HighQualityWorkBench/i, "優質作業台"],
  [/WorkBench/i, "原始作業台"],
  [/AncientElectricGenerator/i, "古代文明發電機"],
  [/ManualElectricGenerator/i, "人力發電機"],
  [/ElectricGenerator.*Large|LargeElectricGenerator|PowerGenerator.*0?2|LargePowerGenerator/i, "大型發電機"],
  [/ElectricGenerator|PowerGenerator/i, "發電機"],
  [/MultiElectricHatchingPalEggWithBreed/i, "古代文明配種器"],
  [/MultiElectricHatchingPalEgg/i, "大型電能帕魯蛋孵化器"],
  [/MultiHatchingPalEgg/i, "大型帕魯蛋孵化器"],
  [/ElectricHatchingPalEgg|EggIncubator.*0?2|ElectricIncubator/i, "電氣孵化器"],
  [/HatchingPalEgg|EggIncubator/i, "帕魯蛋孵化器"],
  [/BreedingFarm|BreedFarm/i, "配種牧場"],
  [/Expedition|PalDispatch/i, "帕魯遠征所"],
  [/(?:^|_)Lab(?:$|_)|ResearchLab|PalLab|LaborResearch/i, "帕魯工作研究所"],
  [/CoolerPalFoodBox/i, "低溫保鮮飼料箱"],
  [/PalFoodBox|FoodBox|FeedBox/i, "飼料箱"],
  [/CoolerBox|Refrigerator/i, "冰箱 / 保冷箱"],
  [/PalMedicineBox|MedicineRack|MedicineBox|MedicalBox/i, "醫藥箱"],
  [/Ancient_?Spa/i, "古代文明溫泉"],
  [/Spa3/i, "和風溫泉"],
  [/Spa2|HighGradeSpa/i, "高級溫泉"],
  [/(?:^|_)Spa(?:$|_|\d)|HotSpring/i, "溫泉"],
  [/Ancient_?MedicalPalBed/i, "古代文明帕魯床"],
  [/MedicalPalBed.*0?5/i, "高等文明帕魯膠囊"],
  [/MedicalPalBed.*0?4|PalBed.*3|LargePalBed/i, "大型帕魯床"],
  [/MedicalPalBed.*0?2|PalBed.*2|FluffyPalBed/i, "鬆軟帕魯床"],
  [/MedicalPalBed|PalBed/i, "草編帕魯床"],
  [/PalBox/i, "帕魯終端"],
  [/BaseCampWorkHard.*0?3/i, "古代文明監控台"],
  [/BaseCampWorkHard.*0?2/i, "優質監控台"],
  [/BaseCampWorkHard|MonitoringStand|WorkSuitability/i, "監控台"],
  [/BaseCampItemDispenser/i, "道具存取機"],
  [/GuildChest/i, "公會儲物箱"],
  [/ItemChest/i, "儲物箱"],
];

function localizeFacilityName(mapObjectId: string): string {
  const clean = mapObjectId
    .replace(/^PalBaseCamp_Work_/i, "")
    .replace(/^BP_BuildObject_/i, "")
    .replace(/_C$/i, "")
    .trim();
  for (const [re, label] of FACILITY_PATTERNS) {
    if (re.test(clean) || re.test(mapObjectId)) return t(label);
  }
  return clean.replace(/_/g, " ") || mapObjectId;
}

const FACILITY_CATEGORY_COLOR: Record<MonitorFacilityCategory, string> = {
  palbox: "#3fa7e0",
  monitoring_stand: "#8b5cf6",
  feed_box: "#f2b64f",
  medicine_box: "#ef6a6a",
  bed: "#6366f1",
  hot_spring: "#06b6d4",
  chest: "#a16207",
  production: "#64748b",
  crafting: "#f97316",
  power: "#eab308",
  incubator: "#ec4899",
  breeding: "#f472b6",
  expedition: "#14b8a6",
  lab: "#2563eb",
  farm: "#58ba64",
  ranch: "#e11d48",
  other: "#94a3b8",
};

const FACILITY_CATEGORY_LABEL: Record<MonitorFacilityCategory, string> = {
  palbox: "帕魯終端",
  monitoring_stand: "監控台",
  feed_box: "飼料箱",
  medicine_box: "醫藥箱",
  bed: "床位",
  hot_spring: "溫泉",
  chest: "儲物箱",
  production: "採集設施",
  crafting: "製造設施",
  power: "電力設施",
  incubator: "孵化器",
  breeding: "配種牧場",
  expedition: "遠征所",
  lab: "研究所",
  farm: "農園",
  ranch: "牧場",
  other: "設施",
};

/* ── 道具與研究查詢 helper（大小寫寬鬆） ── */

function buildItemLowerMap(gameData: GameData | null): Map<string, GameEntity> {
  const m = new Map<string, GameEntity>();
  if (!gameData) return m;
  for (const it of gameData.items) m.set(it.id.toLowerCase(), it);
  return m;
}

function findItem(
  gameData: GameData | null,
  lowerMap: Map<string, GameEntity>,
  itemId: string,
): GameEntity | undefined {
  if (!gameData || !itemId) return undefined;
  return gameData.itemById.get(itemId) ?? lowerMap.get(itemId.toLowerCase());
}

function fmtSeconds(sec: number | null): string {
  if (sec === null || !Number.isFinite(sec)) return "—";
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(ss)}` : `${m}:${pad(ss)}`;
}

function fmtTimeShort(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

type WorkerFilter = "all" | "attention" | "stuck" | "idle";
type WarehouseSort = "count" | "name" | "chests";

/**
 * 據點監控台（Monitoring Stand）原生分頁。
 * 整合 PalMonitorBridge 即時狀態 + PalDefender + Level.sav 唯讀快照，
 * 提供純原版監控台操作（工作強度 / 12 項適性開關 / 固定指派 / 卡點召回），
 * 以及即時 2D 據點地圖、後勤與產線監控、儲物箱物品檢索。
 */
export function MonitorTab({
  client,
  instanceId,
  running,
}: {
  client: AgentClient;
  instanceId: string;
  running: boolean;
}) {
  useI18n();
  const gameData = useGameData();
  const itemLowerMap = useMemo(() => buildItemLowerMap(gameData), [gameData]);

  const [snapshot, setSnapshot] = useState<MonitorSnapshot | null>(null);
  const [selectedCampId, setSelectedCampId] = useState<string>("");
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [bridgeBusy, setBridgeBusy] = useState(false);
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [cardError, setCardError] = useState<{ palId: string; message: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // 工作帕魯過濾與搜尋
  const [workerFilter, setWorkerFilter] = useState<WorkerFilter>("all");
  const [workerSearch, setWorkerSearch] = useState("");
  const [showAllSuitabilities, setShowAllSuitabilities] = useState(false);

  // 2D 地圖狀態
  const [mapShowFacilities, setMapShowFacilities] = useState(true);
  const [mapOnlyAlertPals, setMapOnlyAlertPals] = useState(false);
  const [selectedMapPalId, setSelectedMapPalId] = useState<string | null>(null);

  // 倉庫搜尋
  const [warehouseSearch, setWarehouseSearch] = useState("");
  const [warehouseSort, setWarehouseSort] = useState<WarehouseSort>("count");
  const [warehouseScope, setWarehouseScope] = useState<"chests" | "guild">("chests");

  const workersRef = useRef<HTMLDivElement>(null);
  const logisticsRef = useRef<HTMLDivElement>(null);
  const productionRef = useRef<HTMLDivElement>(null);
  const inFlightActionRef = useRef(false);

  const flashNotice = useCallback((msg: string) => {
    setNotice(msg);
    setTimeout(() => {
      setNotice((cur) => (cur === msg ? null : cur));
    }, 4500);
  }, []);

  const fetchSnapshot = useCallback(
    async (forceSaveRefresh = false, silent = false) => {
      if (!silent) setRefreshing(true);
      try {
        const next = await client.monitor(instanceId, forceSaveRefresh);
        setSnapshot(next);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setLoading(false);
        if (!silent) setRefreshing(false);
      }
    },
    [client, instanceId],
  );

  // 首次載入
  useEffect(() => {
    setLoading(true);
    void fetchSnapshot(false, false);
  }, [fetchSnapshot]);

  // 自動更新（每 5 秒，執行寫入操作期間跳過以免畫面跳動）
  useEffect(() => {
    if (!autoRefresh) return;
    const timer = setInterval(() => {
      if (!inFlightActionRef.current) void fetchSnapshot(false, true);
    }, 5000);
    return () => clearInterval(timer);
  }, [autoRefresh, fetchSnapshot]);

  // 維持選中的據點 ID 有效
  const camps = snapshot?.camps ?? [];
  const camp: MonitorBaseCamp | null = useMemo(() => {
    if (camps.length === 0) return null;
    return camps.find((c) => c.id === selectedCampId) ?? camps[0];
  }, [camps, selectedCampId]);

  useEffect(() => {
    if (camp && camp.id !== selectedCampId) setSelectedCampId(camp.id);
  }, [camp, selectedCampId]);

  const bridge = snapshot?.bridge ?? null;
  const canWrite = !!bridge?.running && !snapshot?.readOnly;
  const campHibernated =
    canWrite &&
    !!camp?.workerDirectorState &&
    camp.workerDirectorState.toLowerCase() !== "active";

  const palDisplayLabel = useCallback(
    (pal: MonitorWorkerPal) => {
      const hit = findCharacter(gameData, pal.characterId);
      const species = hit ? displayName(hit.entity) : pal.characterId;
      return pal.nickname && pal.nickname !== species ? pal.nickname : species;
    },
    [gameData],
  );

  const localizeWriteError = (err: unknown): string => {
    const raw = err instanceof Error ? err.message : String(err);
    if (/ACTOR_HIBERNATED|休眠狀態|休眠状态|hibernat/i.test(raw)) {
      return t(
        "據點帕魯目前處於休眠狀態（尚無玩家在據點附近載入區塊），固定指派需要活躍據點；請有玩家靠近據點後再操作。",
      );
    }
    if (/PALBOX_FULL|帕魯箱已滿|帕鲁箱已满/i.test(raw)) {
      return t("公會會長的帕魯箱已滿，無法將帕魯召回至帕魯箱。");
    }
    if (/ASSIGN_REJECTED|工作適性不符|工作适应性不符/i.test(raw)) {
      return t("此帕魯無法固定指派至該設施（工作適性不符、等級不足或工位已滿）。");
    }
    return raw;
  };

  /* ── 橋接器生命週期操作 ── */

  const installBridge = async () => {
    setBridgeBusy(true);
    setError(null);
    try {
      const res = await client.installMonitorBridge(instanceId);
      flashNotice(
        res.applied === "active"
          ? t("PalMonitorBridge {v} 已安裝並啟用即時控制。", { v: res.version })
          : t("PalMonitorBridge {v} 已安裝，重啟伺服器後即啟用即時監控與控制。", { v: res.version }),
      );
      await fetchSnapshot(false, true);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBridgeBusy(false);
    }
  };

  const toggleBridgeEnabled = async () => {
    if (!bridge) return;
    setBridgeBusy(true);
    setError(null);
    try {
      const next = await client.setMonitorBridgeEnabled(instanceId, !bridge.enabled);
      flashNotice(
        next.enabled
          ? t("已啟用 PalMonitorBridge（若伺服器運行中，重啟後生效）。")
          : t("已停用 PalMonitorBridge（監控台將切換為唯讀模式）。"),
      );
      await fetchSnapshot(false, true);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBridgeBusy(false);
    }
  };

  const uninstallBridge = async () => {
    if (!confirm(t("確定要移除 PalMonitorBridge 嗎？移除後監控台將恢復為唯讀模式。"))) return;
    setBridgeBusy(true);
    setError(null);
    try {
      await client.uninstallMonitorBridge(instanceId);
      flashNotice(t("已移除 PalMonitorBridge。"));
      await fetchSnapshot(false, true);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBridgeBusy(false);
    }
  };

  /* ── 原版監控台寫入操作（嚴格限定原版 4 項能力） ── */

  const runWrite = async (
    key: string,
    fn: () => Promise<unknown>,
    localizedOk: string,
    palId?: string,
  ) => {
    inFlightActionRef.current = true;
    setActionBusy(key);
    setError(null);
    setNotice(null);
    setCardError(null);
    try {
      await fn();
      flashNotice(localizedOk);
      await fetchSnapshot(false, true);
    } catch (err) {
      const msg = localizeWriteError(err);
      setError(msg);
      if (palId) setCardError({ palId, message: msg });
    } finally {
      inFlightActionRef.current = false;
      setActionBusy(null);
    }
  };

  const onSetWorkHard = (mode: MonitorWorkHardType) => {
    if (!camp || !canWrite || camp.workHardType === mode) return;
    void runWrite(
      `workhard:${mode}`,
      () => client.monitorSetWorkHard(instanceId, { baseCampId: camp.id, mode }),
      t("已切換據點工作強度為「{mode}」。", { mode: t(WORK_HARD_META[mode].label) }),
    );
  };

  const onToggleSuitability = (pal: MonitorWorkerPal, type: WorkSuitabilityType, nextEnabled: boolean) => {
    if (!camp || !canWrite) return;
    const palName = palDisplayLabel(pal);
    const suitName = t(SUITABILITY_META[type].label);
    void runWrite(
      `suit:${pal.instanceId}:${type}`,
      () =>
        client.monitorSetSuitability(instanceId, {
          baseCampId: camp.id,
          palInstanceId: pal.instanceId,
          suitability: type,
          enabled: nextEnabled,
        }),
      nextEnabled
        ? t("已啟用「{pal}」的{suit}工作適性。", { pal: palName, suit: suitName })
        : t("已關閉「{pal}」的{suit}工作適性。", { pal: palName, suit: suitName }),
      pal.instanceId,
    );
  };

  const onAssignFacility = (pal: MonitorWorkerPal, facilityId: string | null) => {
    if (!camp || !canWrite) return;
    const fac = facilityId ? camp.facilities.find((f) => f.id === facilityId) : null;
    const palName = palDisplayLabel(pal);
    const facName = fac ? localizeFacilityName(fac.mapObjectId) : "";
    void runWrite(
      `assign:${pal.instanceId}`,
      () =>
        client.monitorAssignWorker(instanceId, {
          baseCampId: camp.id,
          palInstanceId: pal.instanceId,
          facilityId,
          workId: fac?.workIds[0] ?? null,
        }),
      facilityId
        ? t("已將「{pal}」固定指派至「{fac}」。", { pal: palName, fac: facName })
        : t("已取消「{pal}」的固定指派，恢復自由工作。", { pal: palName }),
      pal.instanceId,
    );
  };

  const onRecallPal = (pal: MonitorWorkerPal) => {
    if (!camp || !canWrite) return;
    const palName = palDisplayLabel(pal);
    void runWrite(
      `recall:${pal.instanceId}`,
      () =>
        client.monitorRecallWorker(instanceId, {
          baseCampId: camp.id,
          palInstanceId: pal.instanceId,
        }),
      t("已將「{pal}」召回終端。", { pal: palName }),
      pal.instanceId,
    );
  };

  /* ── 過濾工作帕魯與倉庫物品 ── */

  const assignableFacilities = useMemo(
    () => (camp?.facilities ?? []).filter((f) => f.assignable),
    [camp],
  );

  const workerCounts = useMemo(() => {
    const list = camp?.workers ?? [];
    let attention = 0;
    let stuck = 0;
    let idle = 0;
    for (const w of list) {
      if (w.sickness || (w.san !== null && w.san < 50) || (w.stomachPct !== null && w.stomachPct < 25)) {
        attention++;
      }
      if (w.position?.stuckSuspected || w.position?.outOfBounds) stuck++;
      if (w.action.category === "idle") idle++;
    }
    return { total: list.length, attention, stuck, idle };
  }, [camp]);

  const filteredWorkers = useMemo(() => {
    const list = camp?.workers ?? [];
    const q = workerSearch.trim().toLowerCase();
    return list.filter((w) => {
      if (workerFilter === "attention") {
        const flagged =
          !!w.sickness ||
          (w.san !== null && w.san < 50) ||
          (w.stomachPct !== null && w.stomachPct < 25);
        if (!flagged) return false;
      } else if (workerFilter === "stuck") {
        if (!w.position?.stuckSuspected && !w.position?.outOfBounds) return false;
      } else if (workerFilter === "idle") {
        if (w.action.category !== "idle") return false;
      }
      if (!q) return true;
      const hit = findCharacter(gameData, w.characterId);
      const name = hit ? displayName(hit.entity).toLowerCase() : "";
      const actionLabel = t(ACTION_META[w.action.category].label).toLowerCase();
      const passiveText = w.passives
        .map((id) => {
          const p = gameData?.passiveById.get(id);
          return p ? `${displayName(p)} ${id}` : id;
        })
        .join(" ")
        .toLowerCase();
      return (
        name.includes(q) ||
        w.characterId.toLowerCase().includes(q) ||
        (w.nickname ?? "").toLowerCase().includes(q) ||
        actionLabel.includes(q) ||
        passiveText.includes(q)
      );
    });
  }, [camp, workerFilter, workerSearch, gameData]);

  const warehouseItems = useMemo(() => {
    if (!camp) return [];
    const raw =
      warehouseScope === "guild" && camp.warehouse.guildChest
        ? camp.warehouse.guildChest.items.map((it) => ({
            itemId: it.itemId,
            totalCount: it.count,
            chestCount: 1,
          }))
        : camp.warehouse.items;
    const q = warehouseSearch.trim().toLowerCase();
    const filtered = raw.filter((it) => {
      if (!q) return true;
      const ent = findItem(gameData, itemLowerMap, it.itemId);
      const localized = ent ? displayName(ent).toLowerCase() : "";
      return (
        it.itemId.toLowerCase().includes(q) ||
        localized.includes(q) ||
        (ent?.name.toLowerCase().includes(q) ?? false)
      );
    });
    return [...filtered].sort((a, b) => {
      if (warehouseSort === "count") return b.totalCount - a.totalCount;
      if (warehouseSort === "chests") {
        const diff = b.chestCount - a.chestCount;
        return diff !== 0 ? diff : b.totalCount - a.totalCount;
      }
      const na = findItem(gameData, itemLowerMap, a.itemId);
      const nb = findItem(gameData, itemLowerMap, b.itemId);
      return (na ? displayName(na) : a.itemId).localeCompare(nb ? displayName(nb) : b.itemId);
    });
  }, [camp, warehouseScope, warehouseSearch, warehouseSort, gameData, itemLowerMap]);

  const handleAlertClick = (alert: MonitorAlert) => {
    if (alert.code === "sick_pals" || alert.code === "low_san" || alert.code === "starving_pals") {
      setWorkerFilter("attention");
      workersRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    } else if (alert.code === "stuck_pals") {
      setWorkerFilter("stuck");
      workersRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    } else if (
      alert.code === "medicine_box_empty" ||
      alert.code === "medicine_box_missing" ||
      alert.code === "feed_box_empty" ||
      alert.code === "feed_box_low" ||
      alert.code === "bed_deficit"
    ) {
      logisticsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    } else if (
      alert.code === "storage_full_9999" ||
      alert.code === "lab_ready" ||
      alert.code === "power_low"
    ) {
      productionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  if (loading && !snapshot) {
    return (
      <div className={`${card} flex items-center gap-3 text-sm font-bold text-ink-muted`}>
        <FiRefreshCw className="size-4 animate-spin text-pal" />
        {t("載入監控台資料中…")}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {error && (
        <div role="alert" className={`${errorCls} flex items-start gap-2 border border-berry/30`}>
          <FiAlertTriangle className="mt-0.5 size-4 shrink-0" />
          <span className="min-w-0 flex-1 whitespace-pre-wrap break-words">{error}</span>
        </div>
      )}
      {notice && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-xl border border-grass/30 bg-grass/10 px-3 py-2 text-[13px] font-bold text-grass"
        >
          <FiCheckCircle className="mt-0.5 size-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* ════════════════════════════════════════════════════════════════
          Section A: Header & Status Bar (Camp Selector + Bridge + WorkHard + Alerts)
         ════════════════════════════════════════════════════════════════ */}
      <section className={`${card} flex flex-col gap-4`}>
        {/* Row 1: Title, Camp Selector & Refresh Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-wrap items-center gap-2.5">
            <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-pal/15 text-pal">
              <FiMonitor className="size-5" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-extrabold">{t("監控台")}</h2>
                {camp && (
                  <span className="rounded-full bg-card-soft px-2.5 py-0.5 text-xs font-bold text-ink-muted">
                    {camp.guildName}
                    {camp.level !== null ? ` · Lv.${camp.level}` : ""}
                  </span>
                )}
                {camp && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-card-soft px-2.5 py-0.5 font-mono text-xs font-bold text-ink-muted">
                    <FiMapPin className="size-3 text-pal" />
                    ({Math.round(camp.mapCoord.x)}, {Math.round(camp.mapCoord.y)})
                  </span>
                )}
                {campHibernated && (
                  <span
                    className="inline-flex items-center gap-1 rounded-full border border-sun/45 bg-sun/15 px-2.5 py-0.5 text-xs font-extrabold text-sun"
                    title={camp?.workerDirectorState ?? undefined}
                  >
                    <FiMoon className="size-3" /> {t("據點休眠中")}
                  </span>
                )}
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-ink-muted">
                <span>
                  {t("快照更新於 {time}", { time: fmtTimeShort(snapshot?.generatedAt ?? null) })}
                </span>
                {snapshot?.sources.save.available && (
                  <span>
                    Level.sav {fmtTimeShort(snapshot.sources.save.levelSavMtime)}
                    {snapshot.sources.save.cached ? ` (${t("快取")})` : ""}
                  </span>
                )}
                {snapshot?.sources.paldefender.active && (
                  <span className="text-grass font-bold">PalDefender REST</span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {camps.length > 1 && (
              <div className="w-52">
                <Select
                  value={camp?.id ?? ""}
                  onChange={(e) => {
                    setSelectedCampId(e.target.value);
                    setSelectedMapPalId(null);
                  }}
                >
                  {camps.map((c, idx) => (
                    <option key={c.id} value={c.id}>
                      {localizeBaseName(c.name, idx)} · {c.guildName} ({c.workerCount})
                    </option>
                  ))}
                </Select>
              </div>
            )}
            <button
              type="button"
              className={`${btnGhost} inline-flex items-center gap-1.5 !px-3.5 !py-1.5 text-xs ${
                autoRefresh ? "border-pal/60 text-pal" : "text-ink-muted"
              }`}
              onClick={() => setAutoRefresh((v) => !v)}
              title={t("每 5 秒自動重新整理監控台資料")}
            >
              {autoRefresh ? <FiPlay className="size-3.5" /> : <FiPause className="size-3.5" />}
              {autoRefresh ? t("自動更新 5s") : t("自動更新已暫停")}
            </button>
            <button
              type="button"
              className={`${btnGhost} inline-flex items-center gap-1.5 !px-3.5 !py-1.5 text-xs`}
              onClick={() => void fetchSnapshot(false, false)}
              disabled={refreshing}
            >
              <FiRefreshCw className={`size-3.5 ${refreshing ? "animate-spin" : ""}`} />
              {t("重新整理")}
            </button>
            <button
              type="button"
              className={`${btnGhost} inline-flex items-center gap-1.5 !px-3.5 !py-1.5 text-xs`}
              onClick={() => void fetchSnapshot(true, false)}
              disabled={refreshing}
              title={t("強制重新解析 Level.sav 存檔以更新儲物箱與設施資料")}
            >
              <FiLayers className="size-3.5" />
              {t("重讀存檔")}
            </button>
          </div>
        </div>

        {/* Row 2: Live UE4SS Bridge Control Bar */}
        {bridge && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-line bg-card-soft/75 px-3.5 py-2.5">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <BridgeStatusBadge bridge={bridge} />
              <span className="text-xs text-ink-muted">
                {bridge.running && !bridge.stale
                  ? t("UE4SS 橋接連線正常（心跳 {time}），支援即時狀態與原版監控台操作。", {
                      time: fmtTimeShort(bridge.lastHeartbeatAt),
                    })
                  : !bridge.supported
                    ? bridge.reason ?? t("目前環境不支援 UE4SS 橋接，以唯讀模式顯示存檔與 PalDefender 資料。")
                    : !bridge.installed
                      ? t("尚未安裝 PalMonitorBridge，目前為唯讀模式（PalDefender + Level.sav）。安裝後即可即時控制監控台。")
                      : !bridge.enabled
                        ? t("PalMonitorBridge 已停用，目前為唯讀模式。")
                        : !running
                          ? t("伺服器未運行，啟動伺服器後橋接將自動連線。")
                          : t("等待遊戲端橋接心跳中（目前顯示唯讀資料；剛安裝請重啟伺服器）。")}
              </span>
              {bridge.lastError && (
                <span className="text-xs font-bold text-berry">{bridge.lastError}</span>
              )}
            </div>

            {bridge.supported && (
              <div className="flex flex-wrap items-center gap-1.5">
                {!bridge.installed ? (
                  <button
                    type="button"
                    className={`${btn} inline-flex items-center gap-1.5 !px-3.5 !py-1.5 text-xs`}
                    onClick={() => void installBridge()}
                    disabled={bridgeBusy}
                  >
                    <FiDownload className="size-3.5" />
                    {bridgeBusy ? t("安裝中…") : t("一鍵安裝橋接")}
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      className={`${btnGhost} inline-flex items-center gap-1.5 !px-3 !py-1.5 text-xs ${
                        bridge.enabled ? "" : "border-grass/50 text-grass"
                      }`}
                      onClick={() => void toggleBridgeEnabled()}
                      disabled={bridgeBusy}
                    >
                      <FiPower className="size-3.5" />
                      {bridge.enabled ? t("停用") : t("啟用")}
                    </button>
                    <button
                      type="button"
                      className={`${btnGhost} inline-flex items-center gap-1.5 !px-3 !py-1.5 text-xs`}
                      onClick={() => void installBridge()}
                      disabled={bridgeBusy}
                      title={t("重新寫入最新版 PalMonitorBridge Lua 腳本")}
                    >
                      <FiDownload className="size-3.5" />
                      {bridgeBusy ? t("處理中…") : t("更新")}
                    </button>
                    <button
                      type="button"
                      className={`${btnDanger} inline-flex items-center gap-1 !px-3 !py-1.5 text-xs`}
                      onClick={() => void uninstallBridge()}
                      disabled={bridgeBusy}
                      title={t("移除 PalMonitorBridge 模組")}
                    >
                      <FiTrash2 className="size-3.5" />
                      {t("移除")}
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        )}

        {/* Row 3: Monitoring Stand Work Intensity Switcher + Summary KPIs */}
        {camp && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-ink-muted">
                <FiSliders className="size-3.5 text-pal" />
                {t("工作強度")}
              </span>
              <div className="inline-flex rounded-full border-2 border-line bg-card-soft p-0.5">
                {MONITOR_WORK_HARD_TYPES.map((mode) => {
                  const meta = WORK_HARD_META[mode];
                  const active = camp.workHardType === mode;
                  const busy = actionBusy === `workhard:${mode}`;
                  return (
                    <button
                      key={mode}
                      type="button"
                      disabled={!canWrite || !!actionBusy}
                      title={
                        canWrite
                          ? t(meta.desc)
                          : t("需啟用並連線 PalMonitorBridge 才能切換工作強度")
                      }
                      onClick={() => onSetWorkHard(mode)}
                      className={`rounded-full border-2 px-3.5 py-1 text-xs font-extrabold transition ${
                        active
                          ? meta.activeCls
                          : "border-transparent text-ink-muted hover:text-ink disabled:hover:text-ink-muted"
                      } ${!canWrite && !active ? "opacity-55" : ""}`}
                    >
                      {busy ? "…" : t(meta.label)}
                    </button>
                  );
                })}
              </div>
              {!canWrite && (
                <span className="inline-flex items-center gap-1 rounded-full bg-card-soft px-2.5 py-0.5 text-[11px] font-bold text-ink-muted">
                  <FiInfo className="size-3" /> {t("唯讀檢視")}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-card-soft px-3 py-1">
                <FiUsers className="size-3.5 text-pal" />
                {t("工作帕魯")} {camp.workerCount}
                {camp.maxWorkers !== null ? ` / ${camp.maxWorkers}` : ""}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-card-soft px-3 py-1">
                <GiBed className="size-3.5 text-pal" />
                {t("床位")} {camp.logistics.beds.total} / {camp.logistics.beds.workers}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-card-soft px-3 py-1">
                <GiHotSurface className="size-3.5 text-cyan-500" />
                {t("溫泉")} {camp.logistics.hotSprings.total}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-card-soft px-3 py-1">
                <FiPackage className="size-3.5 text-pal" />
                {t("儲物箱")} {camp.warehouse.chestCount}
              </span>
            </div>
          </div>
        )}

        {/* Row 3b: Hibernated Camp Hint (WorkerDirector != Active) */}
        {campHibernated && (
          <div className="flex items-start gap-2 rounded-2xl border-2 border-sun/40 bg-sun/10 px-3.5 py-2 text-xs font-bold text-sun">
            <FiMoon className="mt-0.5 size-4 shrink-0" />
            <span>
              {t(
                "據點目前處於休眠狀態（尚無玩家在附近載入區塊）：工作強度、工作適性開關、取消指派與召回皆可正常操作；「固定指派至設施」需等有玩家靠近據點後才能生效。",
              )}
            </span>
          </div>
        )}

        {/* Row 4: Alert Banner Strip */}
        {camp && camp.alerts.length > 0 && (
          <AlertStrip
            alerts={camp.alerts.filter((a) => a.code !== "bridge_inactive")}
            onAlertClick={handleAlertClick}
          />
        )}
      </section>

      {/* 空據點狀態 */}
      {!camp && (
        <EmptyState icon={<FiMonitor />} title={t("目前找不到據點資料")}>
          {snapshot?.sources.save.error
            ? snapshot.sources.save.error
            : t("請確認世界已有建造帕魯終端，或點擊上方「重讀存檔」重新掃描 Level.sav。")}
        </EmptyState>
      )}

      {camp && (
        <>
          {/* ════════════════════════════════════════════════════════════════
              Section B: Worker Pals Monitor & Pure Vanilla Controls
             ════════════════════════════════════════════════════════════════ */}
          <section ref={workersRef} className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="inline-flex items-center gap-2 text-[15px] font-extrabold">
                  <FiUsers className="size-4 text-pal" />
                  {t("據點工作帕魯")}
                  <span className="rounded-full bg-card-soft px-2 py-0.5 text-xs font-bold text-ink-muted">
                    {filteredWorkers.length} / {workerCounts.total}
                  </span>
                </h3>
                <div className="flex flex-wrap items-center gap-1">
                  {(
                    [
                      { id: "all", label: "全部", count: workerCounts.total },
                      { id: "attention", label: "生病 / 低 SAN", count: workerCounts.attention },
                      { id: "stuck", label: "疑似卡點", count: workerCounts.stuck },
                      { id: "idle", label: "發呆中", count: workerCounts.idle },
                    ] as const
                  ).map((f) => {
                    const active = workerFilter === f.id;
                    const warnCount = (f.id === "attention" || f.id === "stuck") && f.count > 0;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setWorkerFilter(f.id)}
                        className={`inline-flex items-center gap-1 rounded-full border-2 px-3 py-1 text-xs font-extrabold transition ${
                          active
                            ? "border-pal bg-pal text-white"
                            : "border-line bg-card text-ink-muted hover:border-pal/60 hover:text-ink"
                        }`}
                      >
                        {t(f.label)}
                        {f.count > 0 && (
                          <span
                            className={`rounded-full px-1.5 text-[10px] ${
                              active
                                ? "bg-white/25 text-white"
                                : warnCount
                                  ? "bg-berry/15 text-berry"
                                  : "bg-card-soft text-ink-muted"
                            }`}
                          >
                            {f.count}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-bold text-ink-muted">
                  <input
                    type="checkbox"
                    className="size-3.5 accent-pal"
                    checked={showAllSuitabilities}
                    onChange={(e) => setShowAllSuitabilities(e.target.checked)}
                  />
                  {t("展開全部 12 項適性")}
                </label>
                <div className="relative w-52 max-w-full">
                  <FiSearch className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-ink-muted" />
                  <input
                    className={`${inputCls} w-full py-1.5 pl-8 text-xs`}
                    value={workerSearch}
                    onChange={(e) => setWorkerSearch(e.target.value)}
                    placeholder={t("搜尋帕魯、動作、詞條…")}
                  />
                </div>
              </div>
            </div>

            {filteredWorkers.length === 0 ? (
              <EmptyState compact icon={<FiUsers />}>
                {workerCounts.total === 0
                  ? t("這個據點目前沒有派駐工作帕魯。")
                  : t("沒有符合篩選條件的工作帕魯。")}
              </EmptyState>
            ) : (
              <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
                {filteredWorkers.map((pal) => (
                  <WorkerPalCard
                    key={pal.instanceId}
                    pal={pal}
                    gameData={gameData}
                    assignableFacilities={assignableFacilities}
                    canWrite={canWrite}
                    campHibernated={campHibernated}
                    actionBusy={actionBusy}
                    inlineError={cardError?.palId === pal.instanceId ? cardError.message : null}
                    showAllSuitabilities={showAllSuitabilities}
                    highlighted={selectedMapPalId === pal.instanceId}
                    onToggleSuitability={onToggleSuitability}
                    onAssignFacility={onAssignFacility}
                    onRecall={onRecallPal}
                    onLocateOnMap={() => setSelectedMapPalId(pal.instanceId)}
                  />
                ))}
              </div>
            )}
          </section>

          {/* ════════════════════════════════════════════════════════════════
              Section C & D Top: 2D Base Camp Live Map + Logistics Overview
             ════════════════════════════════════════════════════════════════ */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
            {/* Section C: 2D Base Camp Live Map */}
            <BaseCampMapCard
              camp={camp}
              gameData={gameData}
              showFacilities={mapShowFacilities}
              onToggleFacilities={() => setMapShowFacilities((v) => !v)}
              onlyAlertPals={mapOnlyAlertPals}
              onToggleOnlyAlertPals={() => setMapOnlyAlertPals((v) => !v)}
              selectedPalId={selectedMapPalId}
              onSelectPal={setSelectedMapPalId}
              canWrite={canWrite}
              actionBusy={actionBusy}
              onRecallPal={onRecallPal}
            />

            {/* Section D (Part 1): Logistics Overview */}
            <div ref={logisticsRef} className="flex flex-col gap-4">
              <LogisticsOverviewCards
                camp={camp}
                gameData={gameData}
                itemLowerMap={itemLowerMap}
              />
            </div>
          </div>

          {/* ════════════════════════════════════════════════════════════════
              Section D (Part 2): Facilities & Production Lines
             ════════════════════════════════════════════════════════════════ */}
          <section ref={productionRef} className="flex flex-col gap-3">
            <h3 className="inline-flex items-center gap-2 text-[15px] font-extrabold">
              <FiTool className="size-4 text-pal" />
              {t("產線與特殊設施")}
            </h3>
            <ProductionOverviewGrid
              camp={camp}
              gameData={gameData}
              itemLowerMap={itemLowerMap}
            />
          </section>

          {/* ════════════════════════════════════════════════════════════════
              Section E: Warehouse Chest Search
             ════════════════════════════════════════════════════════════════ */}
          <section className={`${card} flex flex-col gap-3`}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="inline-flex items-center gap-2 text-[15px] font-extrabold">
                  <FiBox className="size-4 text-pal" />
                  {t("據點倉庫檢索")}
                </h3>
                <p className="mt-0.5 text-xs text-ink-muted">
                  {t("{chests} 個儲物箱 · {kinds} 種物品 · 共 {items} 件 · 格位 {used}/{total}", {
                    chests: camp.warehouse.chestCount,
                    kinds: camp.warehouse.uniqueItemKinds,
                    items: camp.warehouse.totalItems.toLocaleString(),
                    used: camp.warehouse.usedSlots,
                    total: camp.warehouse.totalSlots,
                  })}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {camp.warehouse.guildChest && (
                  <div className="inline-flex rounded-full border-2 border-line bg-card-soft p-0.5 text-xs font-extrabold">
                    <button
                      type="button"
                      onClick={() => setWarehouseScope("chests")}
                      className={`rounded-full px-3 py-1 transition ${
                        warehouseScope === "chests" ? "bg-pal text-white" : "text-ink-muted hover:text-ink"
                      }`}
                    >
                      {t("據點儲物箱")}
                    </button>
                    <button
                      type="button"
                      onClick={() => setWarehouseScope("guild")}
                      className={`rounded-full px-3 py-1 transition ${
                        warehouseScope === "guild" ? "bg-pal text-white" : "text-ink-muted hover:text-ink"
                      }`}
                    >
                      {t("公會箱")} ({camp.warehouse.guildChest.totalItems.toLocaleString()})
                    </button>
                  </div>
                )}

                <div className="relative w-52 max-w-full">
                  <FiSearch className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-ink-muted" />
                  <input
                    className={`${inputCls} w-full py-1.5 pl-8 text-xs`}
                    value={warehouseSearch}
                    onChange={(e) => setWarehouseSearch(e.target.value)}
                    placeholder={t("搜尋倉庫物品名稱或 ID…")}
                  />
                </div>

                <div className="w-36">
                  <Select
                    className="py-1.5 text-xs"
                    value={warehouseSort}
                    onChange={(e) => setWarehouseSort(e.target.value as WarehouseSort)}
                  >
                    <option value="count">{t("數量由多到少")}</option>
                    <option value="chests">{t("箱數由多到少")}</option>
                    <option value="name">{t("名稱排序")}</option>
                  </Select>
                </div>
              </div>
            </div>

            {warehouseItems.length === 0 ? (
              <EmptyState compact icon={<FiBox />}>
                {warehouseSearch.trim()
                  ? t("倉庫裡找不到符合「{q}」的物品。", { q: warehouseSearch.trim() })
                  : t("目前儲物箱內沒有物品資料。")}
              </EmptyState>
            ) : (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                {warehouseItems.map((it) => {
                  const ent = findItem(gameData, itemLowerMap, it.itemId);
                  const label = ent ? displayName(ent) : it.itemId;
                  return (
                    <div
                      key={it.itemId}
                      title={`${label} (${it.itemId})`}
                      className="flex items-center gap-2.5 rounded-2xl border-2 border-line bg-card-soft/65 p-2.5 transition hover:border-pal/50"
                    >
                      <ItemThumb ent={ent} size="size-9" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-extrabold">{label}</p>
                        <div className="mt-0.5 flex items-center justify-between gap-1">
                          <span className="font-mono text-xs font-extrabold text-pal tabular-nums">
                            ×{it.totalCount.toLocaleString()}
                          </span>
                          {warehouseScope === "chests" && (
                            <span className="rounded-full bg-card px-1.5 py-0.2 text-[10px] font-bold text-ink-muted">
                              {t("{n} 箱", { n: it.chestCount })}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   Sub-components
   ═══════════════════════════════════════════════════════════════════════════ */

function BridgeStatusBadge({ bridge }: { bridge: MonitorSnapshot["bridge"] }) {
  if (bridge.running && !bridge.stale) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border-[1.5px] border-grass/45 bg-grass/15 px-3 py-1 text-xs font-extrabold text-grass">
        <span className="size-2 animate-pulse rounded-full bg-current" />
        {t("即時橋接已連線")}
        {bridge.version ? <span className="font-mono font-bold opacity-85">v{bridge.version}</span> : null}
      </span>
    );
  }
  if (bridge.installed && bridge.enabled) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border-[1.5px] border-sun/45 bg-sun/15 px-3 py-1 text-xs font-extrabold text-sun">
        <span className="size-2 rounded-full bg-current" />
        {t("橋接未連線 · 唯讀模式")}
      </span>
    );
  }
  if (bridge.installed && !bridge.enabled) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border-[1.5px] border-line bg-card px-3 py-1 text-xs font-extrabold text-ink-muted">
        <span className="size-2 rounded-full bg-current" />
        {t("橋接已停用 · 唯讀模式")}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border-[1.5px] border-sun/40 bg-sun/10 px-3 py-1 text-xs font-extrabold text-sun">
      <span className="size-2 rounded-full bg-current" />
      {t("未安裝橋接 · 唯讀模式")}
    </span>
  );
}

function alertText(a: MonitorAlert): string {
  switch (a.code) {
    case "sick_pals":
      return t("{n} 隻帕魯生病或異常", { n: a.count ?? 1 });
    case "low_san":
      return t("{n} 隻帕魯 SAN 偏低", { n: a.count ?? 1 });
    case "starving_pals":
      return t("{n} 隻帕魯飢餓/饑荒", { n: a.count ?? 1 });
    case "medicine_box_empty":
      return t("醫藥箱已空！請補充藥品");
    case "medicine_box_missing":
      return t("據點尚未建造醫藥箱");
    case "feed_box_empty":
      return t("飼料箱已空！帕魯無法進食");
    case "feed_box_low":
      return t("飼料箱存糧偏低（剩 {n} 份）", { n: a.count ?? 0 });
    case "storage_full_9999":
      return t("{n} 座採集設施已達 9999 滿倉", { n: a.count ?? 1 });
    case "lab_ready":
      return t("研究所進度已達 100%，可前往領取！");
    case "bed_deficit":
      return t("帕魯床位不足（缺 {n} 張）", { n: a.count ?? 1 });
    case "power_low":
      return t("發電機電量偏低（{n}%）", { n: a.count ?? 0 });
    case "stuck_pals":
      return t("{n} 隻帕魯疑似卡點或超出據點範圍", { n: a.count ?? 1 });
    case "bridge_inactive":
      return t("PalMonitorBridge 未連線（唯讀模式）");
    default:
      return a.detail || a.code;
  }
}

function AlertStrip({
  alerts,
  onAlertClick,
}: {
  alerts: MonitorAlert[];
  onAlertClick: (a: MonitorAlert) => void;
}) {
  if (alerts.length === 0) return null;
  const order = { critical: 0, warning: 1, info: 2 };
  const sorted = [...alerts].sort((a, b) => order[a.severity] - order[b.severity]);
  return (
    <div className="flex flex-wrap gap-2">
      {sorted.map((a) => {
        const cls =
          a.severity === "critical"
            ? "border-berry/50 bg-berry/12 text-berry hover:bg-berry/18"
            : a.severity === "warning"
              ? "border-sun/50 bg-sun/12 text-sun hover:bg-sun/18"
              : "border-grass/45 bg-grass/12 text-grass hover:bg-grass/18";
        const Icon =
          a.severity === "critical"
            ? FiAlertCircle
            : a.severity === "warning"
              ? FiAlertTriangle
              : FiCheckCircle;
        const detailText =
          a.detail && a.code === "storage_full_9999"
            ? a.detail
                .split(/\s*[,、]\s*/)
                .filter(Boolean)
                .map((id) => localizeFacilityName(id))
                .join("、")
            : a.detail;
        return (
          <button
            key={a.id}
            type="button"
            onClick={() => onAlertClick(a)}
            className={`inline-flex items-center gap-1.5 rounded-full border-[1.5px] px-3 py-1 text-xs font-extrabold transition ${cls}`}
            title={detailText || undefined}
          >
            <Icon className="size-3.5 shrink-0" />
            <span>{alertText(a)}</span>
            {detailText && a.code === "storage_full_9999" && (
              <span className="opacity-80">({detailText})</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/* ── 單隻工作帕魯監控卡片 ── */

function WorkerPalCard({
  pal,
  gameData,
  assignableFacilities,
  canWrite,
  campHibernated,
  actionBusy,
  inlineError,
  showAllSuitabilities,
  highlighted,
  onToggleSuitability,
  onAssignFacility,
  onRecall,
  onLocateOnMap,
}: {
  pal: MonitorWorkerPal;
  gameData: GameData | null;
  assignableFacilities: MonitorFacility[];
  canWrite: boolean;
  campHibernated: boolean;
  actionBusy: string | null;
  inlineError: string | null;
  showAllSuitabilities: boolean;
  highlighted: boolean;
  onToggleSuitability: (pal: MonitorWorkerPal, type: WorkSuitabilityType, next: boolean) => void;
  onAssignFacility: (pal: MonitorWorkerPal, facilityId: string | null) => void;
  onRecall: (pal: MonitorWorkerPal) => void;
  onLocateOnMap: () => void;
}) {
  const hit = findCharacter(gameData, pal.characterId);
  const speciesName = hit ? displayName(hit.entity) : pal.characterId;
  const title =
    pal.nickname && pal.nickname !== speciesName ? `${pal.nickname} (${speciesName})` : speciesName;

  const actionMeta = ACTION_META[pal.action.category] ?? ACTION_META.unknown;
  const isStuck = !!(pal.position?.stuckSuspected || pal.position?.outOfBounds);
  const isLowSan = pal.san !== null && pal.san < 50;
  const isCriticalSan = pal.san !== null && pal.san < 30;
  const stomachPct =
    pal.stomachPct !== null
      ? Math.round(pal.stomachPct)
      : pal.stomach !== null && pal.maxStomach
        ? Math.round((pal.stomach / pal.maxStomach) * 100)
        : null;
  const sanPct = pal.san !== null ? Math.round((pal.san / (pal.maxSan || 100)) * 100) : null;

  const normalizedSuits = useMemo(() => {
    const byType = new Map(pal.suitabilities.map((s) => [s.type, s]));
    return MONITOR_WORK_SUITABILITIES.map(
      (type) => byType.get(type) ?? { type, level: 0, enabled: false },
    );
  }, [pal.suitabilities]);

  const ownedSuitSet = useMemo(
    () => new Set(normalizedSuits.filter((s) => s.level > 0).map((s) => s.type)),
    [normalizedSuits],
  );

  // 設施選單排序：先列符合此帕魯適性的設施，再列其他可指派設施
  const sortedFacilities = useMemo(() => {
    return [...assignableFacilities].sort((a, b) => {
      const aMatch = a.requiredSuitability && ownedSuitSet.has(a.requiredSuitability) ? 0 : 1;
      const bMatch = b.requiredSuitability && ownedSuitSet.has(b.requiredSuitability) ? 0 : 1;
      if (aMatch !== bMatch) return aMatch - bMatch;
      return localizeFacilityName(a.mapObjectId).localeCompare(localizeFacilityName(b.mapObjectId));
    });
  }, [assignableFacilities, ownedSuitSet]);

  const borderCls = highlighted
    ? "border-pal ring-2 ring-pal/25"
    : pal.sickness || isStuck || isCriticalSan
      ? "border-berry/60"
      : isLowSan
        ? "border-sun/60"
        : "border-line";

  const avatarRingCls =
    pal.sickness || isStuck
      ? "border-berry"
      : isLowSan
        ? "border-sun"
        : "border-line";

  const visibleSuits = showAllSuitabilities
    ? normalizedSuits
    : normalizedSuits.filter((s) => s.level > 0);

  return (
    <div className={`${card} flex flex-col gap-3 !p-4 transition ${borderCls}`}>
      {/* Identity & Live Action Header */}
      <div className="flex items-start gap-3">
        <button
          type="button"
          onClick={onLocateOnMap}
          title={t("在 2D 據點地圖中標示此帕魯")}
          className={`relative grid size-13 shrink-0 place-items-center overflow-hidden rounded-2xl border-2 bg-card-soft transition hover:scale-105 ${avatarRingCls}`}
        >
          {hit?.iconUrl ? (
            <img src={hit.iconUrl} alt={speciesName} className="size-full object-cover" />
          ) : (
            <GiEggClutch className="size-6 text-ink-muted" />
          )}
          {pal.isBoss && (
            <span
              className="absolute bottom-0.5 right-0.5 rounded bg-berry px-1 text-[9px] font-black leading-tight text-white shadow"
              title="BOSS"
            >
              BOSS
            </span>
          )}
        </button>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
              <span className="truncate text-sm font-extrabold">{title}</span>
              <span className="rounded-md bg-card-soft px-1.5 py-0.5 font-mono text-[11px] font-extrabold text-ink-muted">
                Lv.{pal.level}
              </span>
              {pal.gender === "male" && (
                <span className="text-xs font-extrabold text-sky-500" title={t("公")}>
                  ♂
                </span>
              )}
              {pal.gender === "female" && (
                <span className="text-xs font-extrabold text-rose-400" title={t("母")}>
                  ♀
                </span>
              )}
              {pal.rank > 1 && (
                <span className="rounded-md bg-sun/15 px-1.5 py-0.5 text-[11px] font-extrabold text-sun">
                  ★{pal.rank - 1}
                </span>
              )}
              {pal.isLucky && (
                <span className="rounded-md bg-sun/15 px-1.5 py-0.5 text-[10px] font-extrabold text-sun">
                  {t("幸運")}
                </span>
              )}
              {pal.friendshipRank !== null && (
                <span
                  className="inline-flex items-center gap-0.5 rounded-md bg-rose-500/12 px-1.5 py-0.5 text-[11px] font-bold text-rose-500"
                  title={t("親密度等級")}
                >
                  <FiHeart className="size-2.5" /> {pal.friendshipRank}
                </span>
              )}
            </div>

            {/* Live Action Pill */}
            <span
              className={`inline-flex shrink-0 items-center gap-1 rounded-full border-[1.5px] px-2.5 py-0.5 text-xs font-extrabold ${actionMeta.cls}`}
              title={pal.action.raw ?? undefined}
            >
              {actionMeta.icon}
              {t(actionMeta.label)}
              {pal.action.targetFacilityType && (
                <span className="max-w-24 truncate font-bold opacity-80">
                  · {localizeFacilityName(pal.action.targetFacilityType)}
                </span>
              )}
            </span>
          </div>

          {/* Alert Pills: Sickness / Hunger / Stuck */}
          {(pal.sickness || isStuck || (pal.hungerType && HUNGER_LABELS[pal.hungerType])) && (
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              {pal.sickness && (
                <span className="inline-flex items-center gap-1 rounded-full border border-berry/45 bg-berry/15 px-2 py-0.5 text-[11px] font-extrabold text-berry">
                  <GiMedicines className="size-3" />
                  {localizeSickness(pal.sickness)}
                </span>
              )}
              {pal.hungerType && HUNGER_LABELS[pal.hungerType] && (
                <span className="inline-flex items-center gap-1 rounded-full border border-sun/45 bg-sun/15 px-2 py-0.5 text-[11px] font-extrabold text-sun">
                  <GiMeal className="size-3" />
                  {t(HUNGER_LABELS[pal.hungerType])}
                </span>
              )}
              {isStuck && (
                <span className="inline-flex items-center gap-1 rounded-full border border-berry/45 bg-berry/15 px-2 py-0.5 text-[11px] font-extrabold text-berry">
                  <FiAlertTriangle className="size-3" />
                  {pal.position?.outOfBounds ? t("跑出據點範圍") : t("疑似卡點")}
                </span>
              )}
            </div>
          )}

          {/* Vitals: Real-time SAN & Stomach Bars */}
          <div className="mt-2 grid grid-cols-2 gap-2.5">
            <VitalBar
              label="SAN"
              valueText={pal.san !== null ? `${Math.round(pal.san)} / ${pal.maxSan}` : "—"}
              pct={sanPct}
              tone={
                sanPct === null
                  ? "muted"
                  : sanPct >= 70
                    ? "grass"
                    : sanPct >= 40
                      ? "sun"
                      : "berry"
              }
            />
            <VitalBar
              label={t("飽食度")}
              valueText={stomachPct !== null ? `${stomachPct}%` : "—"}
              pct={stomachPct}
              tone={
                stomachPct === null
                  ? "muted"
                  : stomachPct >= 50
                    ? "pal"
                    : stomachPct >= 25
                      ? "sun"
                      : "berry"
              }
            />
          </div>
        </div>
      </div>

      {/* Passives Row */}
      {pal.passives.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {pal.passives.map((pid) => {
            const p = gameData?.passiveById.get(pid);
            const rank = p?.rank ?? 1;
            const cls =
              rank < 0
                ? "border-berry/35 bg-berry/12 text-berry"
                : rank >= 5
                  ? "border-violet-400/50 bg-gradient-to-r from-sky-500/15 via-violet-500/15 to-amber-500/15 text-violet-500"
                  : rank >= 3
                    ? "border-sun/45 bg-sun/15 text-sun"
                    : "border-line bg-card-soft text-ink";
            return (
              <span
                key={pid}
                className={`rounded-full border px-2 py-0.5 text-[11px] font-bold ${cls}`}
                title={pid}
              >
                {p ? displayName(p) : pid}
              </span>
            );
          })}
        </div>
      )}

      {/* Interactive 12-Work-Suitability Toggle Pills */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between text-[11px] font-bold text-ink-muted">
          <span>{t("工作適性開關（點擊切換）")}</span>
          {pal.disabledSuitabilities.length > 0 && (
            <span className="text-sun">
              {t("已關閉 {n} 項", { n: pal.disabledSuitabilities.length })}
            </span>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {visibleSuits.map((entry) => {
            const meta = SUITABILITY_META[entry.type];
            const busy = actionBusy === `suit:${pal.instanceId}:${entry.type}`;
            if (entry.level <= 0) {
              return (
                <span
                  key={entry.type}
                  title={`${t(meta.label)} — ${t("無此適性")}`}
                  className="inline-flex items-center gap-1 rounded-full border border-line/70 bg-card-soft/50 px-2 py-0.5 text-[11px] font-bold text-ink-muted opacity-35"
                >
                  {meta.icon("size-3")}
                  <span>{t(meta.label)}</span>
                </span>
              );
            }
            return (
              <button
                key={entry.type}
                type="button"
                disabled={!canWrite || !!actionBusy}
                onClick={() => onToggleSuitability(pal, entry.type, !entry.enabled)}
                title={
                  canWrite
                    ? entry.enabled
                      ? t("{name} Lv.{lv}（運作中，點擊關閉）", {
                          name: t(meta.label),
                          lv: entry.level,
                        })
                      : t("{name} Lv.{lv}（已關閉，點擊啟用）", {
                          name: t(meta.label),
                          lv: entry.level,
                        })
                    : t("{name} Lv.{lv}（啟用即時橋接後可切換）", {
                        name: t(meta.label),
                        lv: entry.level,
                      })
                }
                className={`inline-flex items-center gap-1 rounded-full border-[1.5px] px-2.5 py-0.5 text-xs font-extrabold transition ${
                  entry.enabled
                    ? `${meta.activeCls} hover:brightness-95`
                    : "border-dashed border-line bg-card-soft text-ink-muted line-through opacity-65 hover:border-pal/50 hover:opacity-90"
                } ${!canWrite ? "cursor-default" : "cursor-pointer active:scale-95"}`}
              >
                {meta.icon("size-3.5")}
                <span>{t(meta.label)}</span>
                <span className="font-mono text-[11px]">
                  {busy ? "…" : entry.level}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Inline Write Error (e.g. HTTP 409 ACTOR_HIBERNATED on fixed-assign) */}
      {inlineError && (
        <div
          role="alert"
          className="flex items-start gap-1.5 rounded-xl border border-berry/35 bg-berry/10 px-2.5 py-1.5 text-xs font-bold text-berry"
        >
          <FiAlertTriangle className="mt-0.5 size-3.5 shrink-0" />
          <span>{inlineError}</span>
        </div>
      )}

      {/* Pure Vanilla Controls Footer: Fixed Facility Assignment + Recall Stuck Pal */}
      <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-line pt-2.5">
        <div className="min-w-0 flex-1">
          <div className="relative flex items-center">
            <select
              aria-label={t("固定指派設施")}
              disabled={!canWrite || !!actionBusy}
              value={pal.fixedAssignment?.facilityId ?? ""}
              onChange={(e) => onAssignFacility(pal, e.target.value || null)}
              title={
                !canWrite
                  ? t("啟用即時橋接後可進行固定指派")
                  : campHibernated
                    ? t("據點休眠中：可選「自由工作」取消指派；新增固定指派需有玩家靠近據點")
                    : t("原版監控台固定指派（選「自由工作」取消指派）")
              }
              className={`${inputCls} w-full cursor-pointer appearance-none py-1.5 pr-8 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-60`}
            >
              <option value="">{t("自由工作（無固定指派）")}</option>
              {pal.fixedAssignment &&
                !sortedFacilities.some((f) => f.id === pal.fixedAssignment?.facilityId) && (
                  <option value={pal.fixedAssignment.facilityId}>
                    {localizeFacilityName(pal.fixedAssignment.facilityMapObjectId)}
                  </option>
                )}
              {sortedFacilities.map((f) => {
                const suited =
                  f.requiredSuitability && ownedSuitSet.has(f.requiredSuitability);
                return (
                  <option key={f.id} value={f.id}>
                    {suited ? "★ " : ""}
                    {localizeFacilityName(f.mapObjectId)}
                    {f.badge ? ` (${f.badge})` : ""}
                    {f.assignedWorkerIds.length > 0
                      ? ` · ${t("{n} 隻", { n: f.assignedWorkerIds.length })}`
                      : ""}
                  </option>
                );
              })}
            </select>
            <FiChevronDown className="pointer-events-none absolute top-1/2 right-2.5 size-3.5 -translate-y-1/2 text-ink-muted" />
          </div>
        </div>

        <button
          type="button"
          disabled={!canWrite || !!actionBusy}
          onClick={() => onRecall(pal)}
          title={
            canWrite
              ? t("原版召回：將卡點帕魯重置回終端（不恢復血量或 SAN）")
              : t("啟用即時橋接後可使用召回終端")
          }
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border-2 px-3 py-1.5 text-xs font-extrabold transition active:scale-95 disabled:pointer-events-none disabled:opacity-50 ${
            isStuck
              ? "border-berry bg-berry text-white hover:brightness-95"
              : "border-line bg-card-soft text-ink hover:border-pal hover:text-pal"
          }`}
        >
          <FiRotateCcw
            className={`size-3.5 ${actionBusy === `recall:${pal.instanceId}` ? "animate-spin" : ""}`}
          />
          {actionBusy === `recall:${pal.instanceId}` ? t("召回中…") : t("召回終端")}
        </button>
      </div>
    </div>
  );
}

function VitalBar({
  label,
  valueText,
  pct,
  tone,
}: {
  label: string;
  valueText: string;
  pct: number | null;
  tone: "grass" | "pal" | "sun" | "berry" | "muted";
}) {
  const fillCls =
    tone === "grass"
      ? "bg-grass"
      : tone === "pal"
        ? "bg-pal"
        : tone === "sun"
          ? "bg-sun"
          : tone === "berry"
            ? "bg-berry"
            : "bg-ink-muted/30";
  const textCls =
    tone === "berry" ? "text-berry" : tone === "sun" ? "text-sun" : "text-ink-muted";
  const clamped = pct === null ? 0 : Math.max(0, Math.min(100, pct));

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between text-[11px] font-bold">
        <span className="text-ink-muted">{label}</span>
        <span className={`font-mono tabular-nums ${textCls}`}>{valueText}</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-line">
        <div
          className={`h-full rounded-full transition-[width] duration-300 ${fillCls}`}
          style={{ width: `${clamped}%` }}
        />
      </div>
    </div>
  );
}

/* ── Section C: 2D Base Camp Live Map (SVG Top-Down View) ── */

function BaseCampMapCard({
  camp,
  gameData,
  showFacilities,
  onToggleFacilities,
  onlyAlertPals,
  onToggleOnlyAlertPals,
  selectedPalId,
  onSelectPal,
  canWrite,
  actionBusy,
  onRecallPal,
}: {
  camp: MonitorBaseCamp;
  gameData: GameData | null;
  showFacilities: boolean;
  onToggleFacilities: () => void;
  onlyAlertPals: boolean;
  onToggleOnlyAlertPals: () => void;
  selectedPalId: string | null;
  onSelectPal: (id: string | null) => void;
  canWrite: boolean;
  actionBusy: string | null;
  onRecallPal: (pal: MonitorWorkerPal) => void;
}) {
  const [hoveredPalId, setHoveredPalId] = useState<string | null>(null);
  const [hoveredFacId, setHoveredFacId] = useState<string | null>(null);

  const activePalId = hoveredPalId ?? selectedPalId;
  const activePal = camp.workers.find((w) => w.instanceId === activePalId) ?? null;
  const hoveredFac = camp.facilities.find((f) => f.id === hoveredFacId) ?? null;

  const positionedPals = useMemo(() => {
    return camp.workers.filter((w) => {
      if (!w.position) return false;
      if (!onlyAlertPals) return true;
      return (
        !!w.sickness ||
        w.position.stuckSuspected ||
        w.position.outOfBounds ||
        (w.san !== null && w.san < 50)
      );
    });
  }, [camp.workers, onlyAlertPals]);

  // 將 normX / normY (-1..1, 東=+x, 北=+y) 投影到 SVG 座標（中心 0,0，邊界半徑 100）
  const toSvg = (normX: number, normY: number) => {
    const dist = Math.hypot(normX, normY);
    const clampedDist = dist > 1.14 ? 1.14 : dist;
    const scale = dist > 0 ? clampedDist / dist : 0;
    return {
      cx: normX * scale * 100,
      cy: -normY * scale * 100,
      edgeX: dist > 0 ? (normX / dist) * 100 : 0,
      edgeY: dist > 0 ? (-normY / dist) * 100 : 0,
      outside: dist > 1.0,
    };
  };

  return (
    <section className={`${card} flex flex-col gap-3`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="inline-flex items-center gap-2 text-[15px] font-extrabold">
            <FiCompass className="size-4 text-pal" />
            {t("2D 據點即時平面圖")}
          </h3>
          <p className="mt-0.5 text-xs text-ink-muted">
            {t("即時定位帕魯與設施位置，快速發現卡在邊界外或卡點的帕魯。")}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleFacilities}
            className={`rounded-full border-2 px-2.5 py-1 text-[11px] font-extrabold transition ${
              showFacilities ? "border-pal bg-pal/10 text-pal" : "border-line text-ink-muted"
            }`}
          >
            {t("設施")} ({camp.facilities.length})
          </button>
          <button
            type="button"
            onClick={onToggleOnlyAlertPals}
            className={`rounded-full border-2 px-2.5 py-1 text-[11px] font-extrabold transition ${
              onlyAlertPals ? "border-berry bg-berry/10 text-berry" : "border-line text-ink-muted"
            }`}
          >
            {t("只看異常")}
          </button>
        </div>
      </div>

      {/* SVG Canvas */}
      <div className="relative mx-auto aspect-square w-full max-w-[430px] overflow-hidden rounded-2xl border-2 border-line bg-card-soft/75">
        <svg
          viewBox="-132 -132 264 264"
          className="size-full select-none"
          onClick={() => onSelectPal(null)}
        >
          <defs>
            <radialGradient id="monitor-camp-bg" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="var(--color-pal)" stopOpacity="0.11" />
              <stop offset="82%" stopColor="var(--color-pal)" stopOpacity="0.04" />
              <stop offset="100%" stopColor="var(--color-pal)" stopOpacity="0" />
            </radialGradient>
            {positionedPals.map((w) => (
              <clipPath key={`clip-${w.instanceId}`} id={`pal-clip-${w.instanceId.replace(/[^a-zA-Z0-9_-]/g, "")}`}>
                <circle cx="0" cy="0" r="8.5" />
              </clipPath>
            ))}
          </defs>

          {/* Subtle axes */}
          <line x1="-116" y1="0" x2="116" y2="0" stroke="var(--color-line)" strokeWidth="0.7" strokeDasharray="3 3" />
          <line x1="0" y1="-116" x2="0" y2="116" stroke="var(--color-line)" strokeWidth="0.7" strokeDasharray="3 3" />

          {/* Camp boundary fill + concentric guide rings */}
          <circle cx="0" cy="0" r="100" fill="url(#monitor-camp-bg)" />
          <circle cx="0" cy="0" r="50" fill="none" stroke="var(--color-line)" strokeWidth="0.8" strokeDasharray="2 3" />
          <circle
            cx="0"
            cy="0"
            r="100"
            fill="none"
            stroke="var(--color-pal)"
            strokeWidth="1.6"
            strokeDasharray="5 4"
            strokeOpacity="0.75"
          />

          {/* Cardinal labels */}
          <text x="0" y="-119" textAnchor="middle" fontSize="8" fontWeight="800" fill="var(--color-ink-muted)">
            N
          </text>
          <text x="0" y="126" textAnchor="middle" fontSize="8" fontWeight="800" fill="var(--color-ink-muted)">
            S
          </text>
          <text x="122" y="3" textAnchor="middle" fontSize="8" fontWeight="800" fill="var(--color-ink-muted)">
            E
          </text>
          <text x="-122" y="3" textAnchor="middle" fontSize="8" fontWeight="800" fill="var(--color-ink-muted)">
            W
          </text>

          {/* Facilities layer */}
          {showFacilities &&
            camp.facilities.map((fac) => {
              const { cx, cy } = toSvg(fac.position.normX, fac.position.normY);
              const color = FACILITY_CATEGORY_COLOR[fac.category] ?? "#94a3b8";
              const isPalbox = fac.category === "palbox";
              return (
                <g
                  key={fac.id}
                  transform={`translate(${cx}, ${cy})`}
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredFacId(fac.id)}
                  onMouseLeave={() => setHoveredFacId((cur) => (cur === fac.id ? null : cur))}
                >
                  {isPalbox ? (
                    <rect
                      x="-5.5"
                      y="-5.5"
                      width="11"
                      height="11"
                      rx="3"
                      fill={color}
                      stroke="var(--color-card)"
                      strokeWidth="1.5"
                    />
                  ) : (
                    <rect
                      x="-3.6"
                      y="-3.6"
                      width="7.2"
                      height="7.2"
                      rx="1.8"
                      fill={color}
                      fillOpacity="0.78"
                      stroke="var(--color-card)"
                      strokeWidth="1"
                    />
                  )}
                </g>
              );
            })}

          {/* Center Palbox cross mark */}
          <circle cx="0" cy="0" r="3" fill="var(--color-pal)" stroke="var(--color-card)" strokeWidth="1.2" />

          {/* Worker Pal dots */}
          {positionedPals.map((pal) => {
            const pos = pal.position!;
            const { cx, cy, edgeX, edgeY, outside } = toSvg(pos.normX, pos.normY);
            const isAlert = !!pal.sickness || pos.stuckSuspected || pos.outOfBounds;
            const isSelected = activePalId === pal.instanceId;
            const hit = findCharacter(gameData, pal.characterId);
            const dotColor = isAlert
              ? "#ef6a6a"
              : pal.san !== null && pal.san < 50
                ? "#f2b64f"
                : ACTION_META[pal.action.category].dotColor;
            const clipId = `pal-clip-${pal.instanceId.replace(/[^a-zA-Z0-9_-]/g, "")}`;

            return (
              <g
                key={pal.instanceId}
                className="cursor-pointer"
                onMouseEnter={() => setHoveredPalId(pal.instanceId)}
                onMouseLeave={() => setHoveredPalId((cur) => (cur === pal.instanceId ? null : cur))}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectPal(selectedPalId === pal.instanceId ? null : pal.instanceId);
                }}
              >
                {/* Tether line when Pal is outside boundary */}
                {(outside || pos.outOfBounds) && (
                  <line
                    x1={edgeX}
                    y1={edgeY}
                    x2={cx}
                    y2={cy}
                    stroke="#ef6a6a"
                    strokeWidth="1.2"
                    strokeDasharray="2 2"
                  />
                )}
                <g transform={`translate(${cx}, ${cy})`}>
                  {isAlert && (
                    <circle r="13" fill="#ef6a6a" fillOpacity="0.22">
                      <animate attributeName="r" values="10;15;10" dur="1.8s" repeatCount="indefinite" />
                      <animate attributeName="fill-opacity" values="0.32;0.08;0.32" dur="1.8s" repeatCount="indefinite" />
                    </circle>
                  )}
                  <circle
                    r={isSelected ? "11" : "9.5"}
                    fill="var(--color-card)"
                    stroke={isSelected ? "var(--color-pal)" : dotColor}
                    strokeWidth={isSelected ? "2.4" : "2"}
                  />
                  {hit?.iconUrl ? (
                    <image
                      href={hit.iconUrl}
                      x="-8.5"
                      y="-8.5"
                      width="17"
                      height="17"
                      clipPath={`url(#${clipId})`}
                      preserveAspectRatio="xMidYMid slice"
                    />
                  ) : (
                    <circle r="5" fill={dotColor} />
                  )}
                </g>
              </g>
            );
          })}
        </svg>

        {positionedPals.length === 0 && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6 text-center">
            <span className="rounded-xl bg-card/90 px-3 py-1.5 text-xs font-bold text-ink-muted shadow">
              {onlyAlertPals
                ? t("目前沒有異常或卡點的帕魯")
                : t("尚無帕魯即時座標（需橋接連線或存檔座標）")}
            </span>
          </div>
        )}
      </div>

      {/* Hover / Selected Inspector Bar */}
      <div className="min-h-14 rounded-2xl border-2 border-line bg-card-soft/65 px-3 py-2">
        {activePal ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              {(() => {
                const hit = findCharacter(gameData, activePal.characterId);
                return (
                  <span className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-xl border border-line bg-card">
                    {hit?.iconUrl ? (
                      <img src={hit.iconUrl} alt="" className="size-full object-cover" />
                    ) : (
                      <GiEggClutch className="size-4 text-ink-muted" />
                    )}
                  </span>
                );
              })()}
              <div className="min-w-0 text-xs">
                <p className="truncate font-extrabold">
                  {(() => {
                    const hit = findCharacter(gameData, activePal.characterId);
                    return activePal.nickname || (hit ? displayName(hit.entity) : activePal.characterId);
                  })()}{" "}
                  <span className="font-mono font-bold text-ink-muted">Lv.{activePal.level}</span>
                </p>
                <p className="text-ink-muted">
                  {t(ACTION_META[activePal.action.category].label)}
                  {activePal.san !== null ? ` · SAN ${Math.round(activePal.san)}` : ""}
                  {activePal.position
                    ? ` · (${Math.round(activePal.position.relX)}, ${Math.round(activePal.position.relY)})`
                    : ""}
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={!canWrite || !!actionBusy}
              onClick={() => onRecallPal(activePal)}
              className={`${btnGhost} inline-flex items-center gap-1 !px-3 !py-1 text-xs`}
            >
              <FiRotateCcw className="size-3" /> {t("召回終端")}
            </button>
          </div>
        ) : hoveredFac ? (
          <div className="flex items-center justify-between gap-2 text-xs">
            <div>
              <p className="font-extrabold">{localizeFacilityName(hoveredFac.mapObjectId)}</p>
              <p className="text-ink-muted">
                {t(FACILITY_CATEGORY_LABEL[hoveredFac.category])}
                {hoveredFac.badge ? ` · ${hoveredFac.badge}` : ""}
                {hoveredFac.assignedWorkerIds.length > 0
                  ? ` · ${t("已指派 {n} 隻", { n: hoveredFac.assignedWorkerIds.length })}`
                  : ""}
              </p>
            </div>
            <span className="font-mono text-ink-muted">
              ({Math.round(hoveredFac.position.relX)}, {Math.round(hoveredFac.position.relY)})
            </span>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1 text-[11px] font-bold text-ink-muted">
            <span className="inline-flex items-center gap-1">
              <span className="size-2.5 rounded-full bg-grass" /> {t("工作中")}
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="size-2.5 rounded-full bg-cyan-400" /> {t("溫泉 / 休息")}
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="size-2.5 rounded-full bg-sun" /> {t("低 SAN / 發呆")}
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="size-2.5 rounded-full bg-berry" /> {t("生病 / 卡點")}
            </span>
            <span className="ml-auto text-[11px] opacity-80">{t("滑鼠移到圖示可檢視詳情")}</span>
          </div>
        )}
      </div>
    </section>
  );
}

/* ── Section D (Part 1): Logistics Cards (Feed / Medicine / Beds & Hot Springs) ── */

function LogisticsOverviewCards({
  camp,
  gameData,
  itemLowerMap,
}: {
  camp: MonitorBaseCamp;
  gameData: GameData | null;
  itemLowerMap: Map<string, GameEntity>;
}) {
  const { logistics } = camp;
  const medEmpty = !logistics.hasMedicineBox || logistics.medicineTotalCount === 0;
  const feedEmpty = logistics.totalFoodCount === 0;
  const feedLow = !feedEmpty && logistics.totalFoodCount < 100;

  return (
    <>
      {/* Feed Box Card */}
      <div className={`${card} flex flex-col gap-2.5 ${feedEmpty ? "border-berry/60" : feedLow ? "border-sun/60" : ""}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="inline-flex items-center gap-2 text-sm font-extrabold">
            <GiMeal className="size-4 text-sun" />
            {t("飼料箱")}
          </h3>
          <div className="flex items-center gap-2">
            <span className="text-xs text-ink-muted">
              {t("{n} 座", { n: logistics.feedBoxes.length })}
            </span>
            <span
              className={`rounded-full px-2.5 py-0.5 font-mono text-xs font-extrabold ${
                feedEmpty
                  ? "bg-berry/15 text-berry"
                  : feedLow
                    ? "bg-sun/15 text-sun"
                    : "bg-grass/15 text-grass"
              }`}
            >
              {t("共 {n} 份", { n: logistics.totalFoodCount.toLocaleString() })}
            </span>
          </div>
        </div>
        {logistics.foodBreakdown.length > 0 ? (
          <ItemChipList items={logistics.foodBreakdown} gameData={gameData} itemLowerMap={itemLowerMap} max={10} />
        ) : (
          <p className="rounded-xl bg-berry/10 px-3 py-2 text-xs font-bold text-berry">
            {t("飼料箱目前沒有食物！請儘快補充以免帕魯飢餓掉 SAN。")}
          </p>
        )}
      </div>

      {/* Medicine Box Card */}
      <div className={`${card} flex flex-col gap-2.5 ${medEmpty ? "border-berry/65" : ""}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="inline-flex items-center gap-2 text-sm font-extrabold">
            <GiMedicines className={`size-4 ${medEmpty ? "text-berry" : "text-teal-500"}`} />
            {t("醫藥箱")}
          </h3>
          {medEmpty ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-berry/45 bg-berry/15 px-2.5 py-0.5 text-xs font-extrabold text-berry">
              <FiAlertCircle className="size-3.5" />
              {logistics.hasMedicineBox ? t("已空 · 請補藥") : t("未建造")}
            </span>
          ) : (
            <span className="rounded-full bg-grass/15 px-2.5 py-0.5 font-mono text-xs font-extrabold text-grass">
              {t("共 {n} 份", { n: logistics.medicineTotalCount.toLocaleString() })}
            </span>
          )}
        </div>
        {logistics.medicineItems.length > 0 ? (
          <ItemChipList items={logistics.medicineItems} gameData={gameData} itemLowerMap={itemLowerMap} max={8} />
        ) : (
          <p className="rounded-xl bg-berry/10 px-3 py-2 text-xs font-bold text-berry">
            {logistics.hasMedicineBox
              ? t("醫藥箱庫存為 0，生病帕魯將無法自行服藥康復！")
              : t("尚未偵測到醫藥箱設施，建議建造並備妥各類藥品。")}
          </p>
        )}
      </div>

      {/* Beds & Hot Springs Card */}
      <div className={`${card} flex flex-col gap-3`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="inline-flex items-center gap-2 text-sm font-extrabold">
            <FiHome className="size-4 text-pal" />
            {t("生活與恢復設施")}
          </h3>
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
              logistics.monitoringStandPresent
                ? "bg-grass/15 text-grass"
                : "bg-card-soft text-ink-muted"
            }`}
          >
            {logistics.monitoringStandPresent ? (
              <>
                <FiCheck className="size-3" /> {t("已建造監控台")}
              </>
            ) : (
              t("未偵測到監控台建築")
            )}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          {/* Beds */}
          <div
            className={`rounded-2xl border-2 p-3 ${
              logistics.beds.deficit > 0
                ? "border-berry/50 bg-berry/5"
                : "border-line bg-card-soft/65"
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-ink-muted">
                <GiBed className="size-4 text-pal" /> {t("床位 / 帕魯")}
              </span>
              {logistics.beds.deficit > 0 && (
                <span className="rounded-full bg-berry/15 px-1.5 py-0.5 text-[10px] font-extrabold text-berry">
                  -{logistics.beds.deficit}
                </span>
              )}
            </div>
            <p className="mt-1 font-mono text-lg font-extrabold">
              {logistics.beds.total}{" "}
              <span className="text-xs font-bold text-ink-muted">/ {logistics.beds.workers}</span>
            </p>
            {Object.keys(logistics.beds.byType).length > 0 && (
              <div className="mt-1.5 flex flex-wrap gap-1">
                {Object.entries(logistics.beds.byType).map(([k, count]) => (
                  <span key={k} className="rounded-full bg-card px-2 py-0.5 text-[10px] font-bold text-ink-muted">
                    {localizeFacilityName(k)} ×{count}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Hot Springs */}
          <div className="rounded-2xl border-2 border-line bg-card-soft/65 p-3">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-ink-muted">
                <GiHotSurface className="size-4 text-cyan-500" /> {t("溫泉配置")}
              </span>
              {logistics.hotSprings.workersPerSpring !== null && (
                <span className="rounded-full bg-card px-1.5 py-0.5 font-mono text-[10px] font-bold text-ink-muted">
                  1:{logistics.hotSprings.workersPerSpring.toFixed(1)}
                </span>
              )}
            </div>
            <p className="mt-1 font-mono text-lg font-extrabold">
              {logistics.hotSprings.total}{" "}
              <span className="text-xs font-bold text-ink-muted">{t("座")}</span>
            </p>
            <div className="mt-1.5 flex flex-wrap gap-1">
              {logistics.hotSprings.highGrade > 0 && (
                <span className="rounded-full bg-cyan-500/15 px-2 py-0.5 text-[10px] font-bold text-cyan-500">
                  {t("高級溫泉")} ×{logistics.hotSprings.highGrade}
                </span>
              )}
              {logistics.hotSprings.regular > 0 && (
                <span className="rounded-full bg-card px-2 py-0.5 text-[10px] font-bold text-ink-muted">
                  {t("溫泉")} ×{logistics.hotSprings.regular}
                </span>
              )}
              {logistics.hotSprings.total === 0 && (
                <span className="text-[11px] font-bold text-sun">{t("尚未建造溫泉")}</span>
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

/* ── Section D (Part 2): Production Lines & Special Facilities ── */

function ProductionOverviewGrid({
  camp,
  gameData,
  itemLowerMap,
}: {
  camp: MonitorBaseCamp;
  gameData: GameData | null;
  itemLowerMap: Map<string, GameEntity>;
}) {
  const { production } = camp;
  const fullSitesCount = production.gatheringSites.filter((s) => s.isFull9999).length;

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {/* 1. Resource Gathering Sites (with 9999 Full Storage Badges) */}
      <div className={`${card} flex flex-col gap-3`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="inline-flex items-center gap-2 text-sm font-extrabold">
            <GiOre className="size-4 text-pal" />
            {t("資源採集與農牧設施")}
            <span className="rounded-full bg-card-soft px-2 py-0.5 text-xs font-bold text-ink-muted">
              {production.gatheringSites.length}
            </span>
          </h4>
          {fullSitesCount > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full border border-sun/50 bg-sun/15 px-2.5 py-0.5 text-xs font-extrabold text-sun">
              <FiAlertTriangle className="size-3.5" />
              {t("{n} 座達 9999 滿倉", { n: fullSitesCount })}
            </span>
          )}
        </div>

        {production.gatheringSites.length === 0 ? (
          <EmptyState compact>{t("尚未偵測到採礦、伐木或農牧設施。")}</EmptyState>
        ) : (
          <div className="flex flex-col gap-2">
            {production.gatheringSites.map((site) => (
              <div
                key={site.facilityId}
                className={`rounded-2xl border-2 p-2.5 ${
                  site.isFull9999
                    ? "border-sun/65 bg-sun/8"
                    : "border-line bg-card-soft/60"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-extrabold">
                    {localizeFacilityName(site.mapObjectId)}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {site.isFull9999 && (
                      <span className="rounded-full bg-sun px-2 py-0.5 font-mono text-[10px] font-black text-white">
                        9999 {t("滿倉")}
                      </span>
                    )}
                    <span className="font-mono text-xs font-bold text-ink-muted">
                      {site.totalCount.toLocaleString()}
                    </span>
                  </div>
                </div>
                {site.items.length > 0 && (
                  <div className="mt-1.5">
                    <ItemChipList
                      items={site.items}
                      gameData={gameData}
                      itemLowerMap={itemLowerMap}
                      highlightMax={9999}
                    />
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 2. Crafting, Smelting & Cooking Stations */}
      <div className={`${card} flex flex-col gap-3`}>
        <h4 className="inline-flex items-center gap-2 text-sm font-extrabold">
          <GiAnvil className="size-4 text-pal" />
          {t("烹飪、冶煉與製造產線")}
          <span className="rounded-full bg-card-soft px-2 py-0.5 text-xs font-bold text-ink-muted">
            {production.craftingStations.length}
          </span>
        </h4>

        {production.craftingStations.length === 0 ? (
          <EmptyState compact>{t("尚未偵測到烹飪、熔爐或流水線設施。")}</EmptyState>
        ) : (
          <div className="flex flex-col gap-2">
            {production.craftingStations.map((st) => {
              const recipeEnt = st.activeRecipeId
                ? findItem(gameData, itemLowerMap, st.activeRecipeId)
                : undefined;
              const recipeLabel = st.activeRecipeId
                ? recipeEnt
                  ? displayName(recipeEnt)
                  : st.activeRecipeId
                : null;
              return (
                <div
                  key={st.facilityId}
                  className="rounded-2xl border-2 border-line bg-card-soft/60 p-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-extrabold">
                      {localizeFacilityName(st.mapObjectId)}
                    </span>
                    {recipeLabel ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-pal/12 px-2 py-0.5 text-[11px] font-extrabold text-pal">
                        {recipeEnt?.icon && (
                          <img src={itemIconUrl(recipeEnt.icon)} alt="" className="size-3.5" />
                        )}
                        {recipeLabel}
                        {st.targetCount !== null && (
                          <span className="font-mono">
                            ({st.completedCount ?? 0}/{st.targetCount})
                          </span>
                        )}
                      </span>
                    ) : (
                      <span className="text-[11px] font-bold text-ink-muted">{t("空閒")}</span>
                    )}
                  </div>
                  {st.progressPct !== null && (
                    <div className="mt-1.5 flex items-center gap-2">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-line">
                        <div
                          className="h-full rounded-full bg-pal transition-[width]"
                          style={{ width: `${Math.max(0, Math.min(100, st.progressPct))}%` }}
                        />
                      </div>
                      <span className="font-mono text-[11px] font-bold text-ink-muted">
                        {Math.round(st.progressPct)}%
                      </span>
                    </div>
                  )}
                  {st.outputItems.length > 0 && (
                    <div className="mt-1.5">
                      <ItemChipList items={st.outputItems} gameData={gameData} itemLowerMap={itemLowerMap} max={4} />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 3. Power, Lab Research & Expedition */}
      <div className={`${card} flex flex-col gap-3`}>
        <h4 className="inline-flex items-center gap-2 text-sm font-extrabold">
          <FiZap className="size-4 text-sun" />
          {t("電力、研究所與遠征")}
        </h4>

        {/* Power Generator */}
        <div className="rounded-2xl border-2 border-line bg-card-soft/60 p-3">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-extrabold">
              <FiBatteryCharging className="size-4 text-sun" />
              {t("電力系統")}
              {production.power.generators.length > 0 && (
                <span className="text-ink-muted">({production.power.generators.length})</span>
              )}
            </span>
            <span
              className={`font-mono font-extrabold ${
                production.power.chargePct !== null && production.power.chargePct < 20
                  ? "text-berry"
                  : "text-grass"
              }`}
            >
              {production.power.hasGenerator && production.power.chargePct !== null
                ? `${Math.round(production.power.chargePct)}%`
                : t("無發電機")}
            </span>
          </div>
          {production.power.hasGenerator && production.power.chargePct !== null && (
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-line">
              <div
                className={`h-full rounded-full transition-[width] ${
                  production.power.chargePct < 20
                    ? "bg-berry"
                    : production.power.chargePct < 50
                      ? "bg-sun"
                      : "bg-grass"
                }`}
                style={{ width: `${Math.max(0, Math.min(100, production.power.chargePct))}%` }}
              />
            </div>
          )}
        </div>

        {/* Lab Research */}
        <div
          className={`rounded-2xl border-2 p-3 ${
            production.labResearch?.readyToClaim
              ? "border-grass/60 bg-grass/8"
              : "border-line bg-card-soft/60"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-extrabold">
              <GiRoundBottomFlask className="size-4 text-pal" />
              {t("帕魯工作研究所")}
            </span>
            {production.labResearch?.readyToClaim ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-grass px-2 py-0.5 text-[11px] font-extrabold text-white">
                <FiCheckCircle className="size-3" /> {t("100% 可領取！")}
              </span>
            ) : production.labResearch?.hasLab ? (
              <span className="text-ink-muted font-bold">
                {t("已完成 {n} 項", { n: production.labResearch.completedCount })}
              </span>
            ) : (
              <span className="text-ink-muted">{t("未建造")}</span>
            )}
          </div>
          {production.labResearch?.hasLab && (
            <div className="mt-1.5">
              {production.labResearch.currentResearchId ? (
                <>
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold">
                      {(() => {
                        const r =
                          gameData?.researchById.get(production.labResearch.currentResearchId!) ??
                          gameData?.researchById.get(
                            production.labResearch.currentResearchId!.toLowerCase(),
                          );
                        return r ? displayName(r) : production.labResearch.currentResearchId;
                      })()}
                    </span>
                    <span className="font-mono font-extrabold text-pal">
                      {production.labResearch.progressPct !== null
                        ? `${Math.round(production.labResearch.progressPct)}%`
                        : "—"}
                    </span>
                  </div>
                  {production.labResearch.progressPct !== null && (
                    <div className="mt-1 h-2 overflow-hidden rounded-full bg-line">
                      <div
                        className={`h-full rounded-full ${
                          production.labResearch.readyToClaim ? "bg-grass" : "bg-pal"
                        }`}
                        style={{
                          width: `${Math.max(0, Math.min(100, production.labResearch.progressPct))}%`,
                        }}
                      />
                    </div>
                  )}
                </>
              ) : (
                <p className="text-xs text-ink-muted">{t("目前沒有進行中的研究項目。")}</p>
              )}
            </div>
          )}
        </div>

        {/* Expeditions */}
        {production.expeditions.length > 0 && (
          <div className="flex flex-col gap-1.5">
            {production.expeditions.map((exp) => (
              <div
                key={exp.facilityId}
                className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border-2 border-line bg-card-soft/60 px-3 py-2 text-xs"
              >
                <span className="inline-flex items-center gap-1.5 font-extrabold">
                  <GiCompass className="size-4 text-teal-500" />
                  {t("帕魯遠征所")}
                  {exp.expeditionId && (
                    <span className="font-normal text-ink-muted">· {exp.expeditionId}</span>
                  )}
                </span>
                {exp.status === "completed" ? (
                  <span className="rounded-full bg-grass/15 px-2 py-0.5 font-extrabold text-grass">
                    {t("已完成 · 可領取")}
                  </span>
                ) : exp.status === "running" ? (
                  <span className="font-mono font-bold text-pal">
                    {exp.progressPct !== null ? `${Math.round(exp.progressPct)}% · ` : ""}
                    {fmtSeconds(exp.remainingSeconds)}
                  </span>
                ) : (
                  <span className="text-ink-muted">{t("待命中")}</span>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 4. Incubators & Breeding Farms */}
      <div className={`${card} flex flex-col gap-3`}>
        <h4 className="inline-flex items-center gap-2 text-sm font-extrabold">
          <GiEggClutch className="size-4 text-pink-500" />
          {t("孵化器與配種牧場")}
        </h4>

        {/* Incubators */}
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-bold text-ink-muted">
            {t("帕魯蛋孵化器")} ({production.incubators.length})
          </span>
          {production.incubators.length === 0 ? (
            <p className="text-xs text-ink-muted">{t("尚未建造孵化器。")}</p>
          ) : (
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {production.incubators.map((inc) => {
                const eggEnt = inc.eggItemId
                  ? findItem(gameData, itemLowerMap, inc.eggItemId)
                  : undefined;
                return (
                  <div
                    key={inc.facilityId}
                    className={`flex items-center gap-2 rounded-2xl border-2 px-2.5 py-2 text-xs ${
                      inc.ready
                        ? "border-grass/55 bg-grass/10"
                        : "border-line bg-card-soft/60"
                    }`}
                  >
                    <ItemThumb ent={eggEnt} size="size-8" fallback={<GiEggClutch className="size-4 text-pink-400" />} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-extrabold">
                        {inc.eggItemId ? (eggEnt ? displayName(eggEnt) : inc.eggItemId) : t("空孵化器")}
                      </p>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-ink-muted">
                        {inc.ready ? (
                          <span className="font-extrabold text-grass">{t("可孵化！")}</span>
                        ) : inc.eggItemId ? (
                          <>
                            <span className="font-mono font-bold text-pal">
                              {inc.progressPct !== null ? `${Math.round(inc.progressPct)}%` : fmtSeconds(inc.remainingSeconds)}
                            </span>
                            {inc.temperatureStatus && (
                              <span className="inline-flex items-center gap-0.5">
                                <FiThermometer className="size-3" />{" "}
                                {localizeTemperatureStatus(inc.temperatureStatus)}
                              </span>
                            )}
                          </>
                        ) : (
                          <span>{t("未放置帕魯蛋")}</span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Breeding Farms */}
        <div className="flex flex-col gap-1.5 border-t border-line pt-2.5">
          <span className="text-xs font-bold text-ink-muted">
            {t("配種牧場")} ({production.breedingFarms.length})
          </span>
          {production.breedingFarms.length === 0 ? (
            <p className="text-xs text-ink-muted">{t("尚未建造配種牧場。")}</p>
          ) : (
            <div className="flex flex-col gap-1.5">
              {production.breedingFarms.map((bf, idx) => (
                <div
                  key={bf.facilityId}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border-2 border-line bg-card-soft/60 px-3 py-2 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <GiCrown className="size-4 text-pink-400" />
                    <span className="font-extrabold">
                      {t("配種牧場 #{n}", { n: idx + 1 })}
                    </span>
                    <span className="text-ink-muted">
                      {t("親代 {n}/2", { n: bf.parentInstanceIds.length })}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-extrabold ${
                        bf.cakeCount === 0 ? "bg-sun/15 text-sun" : "bg-card text-ink"
                      }`}
                    >
                      {t("蛋糕 ×{n}", { n: bf.cakeCount })}
                    </span>
                    {bf.eggCount > 0 && (
                      <span className="rounded-full bg-pink-500/15 px-2 py-0.5 font-mono text-[11px] font-extrabold text-pink-500">
                        {t("蛋 ×{n}", { n: bf.eggCount })}
                      </span>
                    )}
                    {bf.progressPct !== null && (
                      <span className="font-mono font-bold text-pal">
                        {Math.round(bf.progressPct)}%
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ── Shared Item Thumbnail & Chips ── */

function ItemThumb({
  ent,
  size = "size-8",
  fallback,
}: {
  ent?: GameEntity;
  size?: string;
  fallback?: ReactNode;
}) {
  return (
    <span
      className={`grid ${size} shrink-0 place-items-center overflow-hidden rounded-xl border border-line bg-card p-0.5`}
    >
      {ent?.icon ? (
        <img src={itemIconUrl(ent.icon)} alt={displayName(ent)} className="size-full object-contain" />
      ) : (
        fallback ?? <FiPackage className="size-4 text-ink-muted" />
      )}
    </span>
  );
}

function ItemChipList({
  items,
  gameData,
  itemLowerMap,
  max = 8,
  highlightMax,
}: {
  items: MonitorItemStack[];
  gameData: GameData | null;
  itemLowerMap: Map<string, GameEntity>;
  max?: number;
  highlightMax?: number;
}) {
  const shown = items.slice(0, max);
  const rest = items.length - shown.length;
  return (
    <div className="flex flex-wrap gap-1.5">
      {shown.map((st, idx) => {
        const ent = findItem(gameData, itemLowerMap, st.itemId);
        const full = highlightMax !== undefined && st.count >= highlightMax;
        return (
          <span
            key={`${st.itemId}-${idx}`}
            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-bold ${
              full
                ? "border-sun/60 bg-sun/15 text-sun"
                : "border-line bg-card text-ink"
            }`}
            title={st.itemId}
          >
            {ent?.icon ? (
              <img src={itemIconUrl(ent.icon)} alt="" className="size-4 object-contain" />
            ) : (
              <FiDroplet className="size-3 text-ink-muted" />
            )}
            <span className="max-w-28 truncate">{ent ? displayName(ent) : st.itemId}</span>
            <span className="font-mono text-[11px] font-extrabold text-pal tabular-nums">
              ×{st.count.toLocaleString()}
            </span>
          </span>
        );
      })}
      {rest > 0 && (
        <span className="rounded-full bg-card-soft px-2 py-0.5 text-xs font-bold text-ink-muted">
          +{rest}
        </span>
      )}
    </div>
  );
}
