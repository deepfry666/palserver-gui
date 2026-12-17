import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  FiActivity,
  FiAlertCircle,
  FiAlertTriangle,
  FiArrowDown,
  FiArrowUp,
  FiBatteryCharging,
  FiBox,
  FiCheck,
  FiCheckCircle,
  FiChevronDown,
  FiClock,
  FiCompass,
  FiDownload,
  FiDroplet,
  FiGrid,
  FiHeart,
  FiHome,
  FiLayers,
  FiLayout,
  FiList,
  FiMapPin,
  FiMonitor,
  FiMoon,
  FiPackage,
  FiPause,
  FiPlay,
  FiPower,
  FiRefreshCw,
  FiRotateCcw,
  FiSave,
  FiSearch,
  FiSliders,
  FiThermometer,
  FiTool,
  FiTrash2,
  FiUsers,
  FiX,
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
  MONITOR_PASSIVE_EFFECTS,
  MONITOR_WORK_HARD_TYPES,
  MONITOR_WORK_SUITABILITIES,
  type MonitorAlert,
  type MonitorBaseCamp,
  type MonitorBatchSuitabilityEntry,
  type MonitorCraftingStation,
  type MonitorFacility,
  type MonitorFacilityCategory,
  type MonitorItemStack,
  type MonitorPalActionCategory,
  type MonitorProductionSite,
  type MonitorSnapshot,
  type MonitorWarehouseItem,
  type MonitorWorkerPal,
  type MonitorWorkHardType,
  type WorkSuitabilityType,
} from "@palserver/shared";
import type { AgentClient } from "./api";
import {
  CollectToPlayerModal,
  PlayerInventoryDrawer,
  RestockContainerModal,
  WarehouseTakeModal,
  loadSchedulePresets,
  saveSchedulePresets,
  type MonitorSchedulePreset,
  type RestockTarget,
} from "./MonitorLogisticsModals";
import {
  displayName,
  findCharacter,
  itemIconUrl,
  useGameData,
  type GameData,
  type GameEntity,
} from "./gameData";
import { getLang, localizeBaseName, t, useI18n } from "./i18n";
import { EmptyState, Select, btn, btnDanger, btnGhost, errorCls, inputCls } from "./ui";

/* ── 12 項工作適性視覺與語意對照（對應 EPalWorkSuitability） ── */

interface SuitabilityMeta {
  label: string;
  short: string;
  enShort: string;
  icon: (cls?: string) => ReactNode;
  iconCls: string;
  activeCls: string;
  cellCls: string;
}

const SUITABILITY_META: Record<WorkSuitabilityType, SuitabilityMeta> = {
  EmitFlame: {
    label: "生火",
    short: "火",
    enShort: "Knd",
    icon: (c = "size-3.5") => <GiCampfire className={c} />,
    iconCls: "text-orange-500",
    activeCls: "border-orange-500/45 bg-orange-500/12 text-orange-500",
    cellCls: "border-orange-500/50 bg-orange-500/15 text-orange-500",
  },
  Watering: {
    label: "澆水",
    short: "水",
    enShort: "Wtr",
    icon: (c = "size-3.5") => <GiWaterDrop className={c} />,
    iconCls: "text-sky-500",
    activeCls: "border-sky-500/45 bg-sky-500/12 text-sky-500",
    cellCls: "border-sky-500/50 bg-sky-500/15 text-sky-500",
  },
  Seeding: {
    label: "播種",
    short: "種",
    enShort: "Plt",
    icon: (c = "size-3.5") => <GiSprout className={c} />,
    iconCls: "text-grass",
    activeCls: "border-grass/50 bg-grass/12 text-grass",
    cellCls: "border-grass/55 bg-grass/15 text-grass",
  },
  GenerateElectricity: {
    label: "發電",
    short: "電",
    enShort: "Elc",
    icon: (c = "size-3.5") => <GiElectric className={c} />,
    iconCls: "text-sun-text",
    activeCls: "border-sun/55 bg-sun/15 text-sun-text",
    cellCls: "border-sun/60 bg-sun/18 text-sun-text",
  },
  Handcraft: {
    label: "手工",
    short: "手",
    enShort: "Hnd",
    icon: (c = "size-3.5") => <GiAnvil className={c} />,
    iconCls: "text-pal",
    activeCls: "border-pal/50 bg-pal/12 text-pal",
    cellCls: "border-pal/55 bg-pal/15 text-pal",
  },
  Collection: {
    label: "採集",
    short: "採",
    enShort: "Gth",
    icon: (c = "size-3.5") => <GiWheat className={c} />,
    iconCls: "text-lime-600",
    activeCls: "border-lime-600/45 bg-lime-500/14 text-lime-600",
    cellCls: "border-lime-600/50 bg-lime-500/16 text-lime-600",
  },
  Deforest: {
    label: "伐木",
    short: "木",
    enShort: "Lmb",
    icon: (c = "size-3.5") => <GiWoodAxe className={c} />,
    iconCls: "text-emerald-600",
    activeCls: "border-emerald-500/50 bg-emerald-500/12 text-emerald-600",
    cellCls: "border-emerald-500/55 bg-emerald-500/15 text-emerald-600",
  },
  Mining: {
    label: "挖礦",
    short: "礦",
    enShort: "Mne",
    icon: (c = "size-3.5") => <GiOre className={c} />,
    iconCls: "text-ink-muted",
    activeCls: "border-ink-muted/45 bg-card-soft text-ink",
    cellCls: "border-ink-muted/50 bg-card-soft text-ink",
  },
  ProductMedicine: {
    label: "製藥",
    short: "藥",
    enShort: "Med",
    icon: (c = "size-3.5") => <GiMedicines className={c} />,
    iconCls: "text-teal-600",
    activeCls: "border-teal-500/50 bg-teal-500/12 text-teal-600",
    cellCls: "border-teal-500/55 bg-teal-500/15 text-teal-600",
  },
  Cool: {
    label: "冷卻",
    short: "冷",
    enShort: "Clg",
    icon: (c = "size-3.5") => <GiSnowflake1 className={c} />,
    iconCls: "text-cyan-600",
    activeCls: "border-cyan-500/50 bg-cyan-500/12 text-cyan-600",
    cellCls: "border-cyan-500/55 bg-cyan-500/15 text-cyan-600",
  },
  Transport: {
    label: "搬運",
    short: "搬",
    enShort: "Trn",
    icon: (c = "size-3.5") => <GiCardboardBox className={c} />,
    iconCls: "text-sun-text",
    activeCls: "border-sun/55 bg-sun/15 text-sun-text",
    cellCls: "border-sun/60 bg-sun/18 text-sun-text",
  },
  MonsterFarm: {
    label: "牧場",
    short: "牧",
    enShort: "Frm",
    icon: (c = "size-3.5") => <GiBarn className={c} />,
    iconCls: "text-rose-500",
    activeCls: "border-rose-500/45 bg-rose-500/12 text-rose-500",
    cellCls: "border-rose-500/50 bg-rose-500/15 text-rose-500",
  },
};

function suitPillLabel(type: WorkSuitabilityType): string {
  const lang = getLang();
  const meta = SUITABILITY_META[type];
  if (lang === "en") return meta.enShort;
  return t(meta.label);
}

function suitMatrixHeader(type: WorkSuitabilityType): string {
  const lang = getLang();
  const meta = SUITABILITY_META[type];
  if (lang === "en") return meta.enShort;
  return t(meta.short);
}

/* ── 即時動作膠囊樣式（含 hibernated 休眠/掛機語意） ── */

interface ActionMeta {
  label: string;
  icon: ReactNode;
  cls: string;
  dotColor: string;
}

const ACTION_META: Record<MonitorPalActionCategory, ActionMeta> = {
  mining: {
    label: "挖礦",
    icon: <GiOre className="size-3" />,
    cls: "border-ink-muted/35 bg-card-soft text-ink",
    dotColor: "#94a3b8",
  },
  transporting: {
    label: "搬運",
    icon: <GiCardboardBox className="size-3" />,
    cls: "border-amber-500/40 bg-amber-500/12 text-amber-500",
    dotColor: "#f59e0b",
  },
  watering: {
    label: "澆水",
    icon: <GiWaterDrop className="size-3" />,
    cls: "border-sky-500/40 bg-sky-500/12 text-sky-500",
    dotColor: "#0ea5e9",
  },
  seeding: {
    label: "播種",
    icon: <GiSprout className="size-3" />,
    cls: "border-grass/45 bg-grass/12 text-grass",
    dotColor: "#58ba64",
  },
  gathering: {
    label: "採集",
    icon: <GiWheat className="size-3" />,
    cls: "border-lime-500/45 bg-lime-500/12 text-lime-500",
    dotColor: "#84cc16",
  },
  lumbering: {
    label: "伐木",
    icon: <GiWoodAxe className="size-3" />,
    cls: "border-emerald-500/45 bg-emerald-500/12 text-emerald-500",
    dotColor: "#10b981",
  },
  kindling: {
    label: "生火",
    icon: <GiCampfire className="size-3" />,
    cls: "border-orange-500/45 bg-orange-500/12 text-orange-500",
    dotColor: "#f97316",
  },
  handcraft: {
    label: "手工",
    icon: <GiAnvil className="size-3" />,
    cls: "border-pal/45 bg-pal/12 text-pal",
    dotColor: "#3fa7e0",
  },
  cooling: {
    label: "冷卻",
    icon: <GiSnowflake1 className="size-3" />,
    cls: "border-cyan-500/45 bg-cyan-500/12 text-cyan-500",
    dotColor: "#06b6d4",
  },
  electricity: {
    label: "發電",
    icon: <GiElectric className="size-3" />,
    cls: "border-sun/45 bg-sun/12 text-sun",
    dotColor: "#eab308",
  },
  medicine: {
    label: "製藥",
    icon: <GiMedicines className="size-3" />,
    cls: "border-teal-500/45 bg-teal-500/12 text-teal-500",
    dotColor: "#14b8a6",
  },
  farming: {
    label: "牧場",
    icon: <GiBarn className="size-3" />,
    cls: "border-rose-500/45 bg-rose-500/12 text-rose-500",
    dotColor: "#f43f5e",
  },
  spa: {
    label: "泡溫泉",
    icon: <GiHotSurface className="size-3" />,
    cls: "border-cyan-500/45 bg-cyan-500/12 text-cyan-500",
    dotColor: "#22d3ee",
  },
  sleeping: {
    label: "睡覺",
    icon: <FiMoon className="size-3" />,
    cls: "border-indigo-400/45 bg-indigo-500/12 text-indigo-400",
    dotColor: "#818cf8",
  },
  eating: {
    label: "吃飯",
    icon: <GiMeal className="size-3" />,
    cls: "border-sun/45 bg-sun/12 text-sun",
    dotColor: "#f2b64f",
  },
  resting: {
    label: "休息",
    icon: <FiClock className="size-3" />,
    cls: "border-pal/35 bg-pal/10 text-pal",
    dotColor: "#60a5fa",
  },
  moving: {
    label: "移動中",
    icon: <FiCompass className="size-3" />,
    cls: "border-line bg-card-soft text-ink-muted",
    dotColor: "#94a3b8",
  },
  combat: {
    label: "戰鬥中",
    icon: <GiCrossedSwords className="size-3" />,
    cls: "border-berry/45 bg-berry/12 text-berry",
    dotColor: "#ef6a6a",
  },
  hibernated: {
    label: "掛機",
    icon: <FiMoon className="size-3" />,
    cls: "border-hibernated/35 bg-hibernated/10 text-hibernated",
    dotColor: "#14b8a6",
  },
  idle: {
    label: "發呆",
    icon: <FiPause className="size-3" />,
    cls: "border-dashed border-sun/60 bg-sun/15 text-sun-text",
    dotColor: "#f59e0b",
  },
  unknown: {
    label: "待機",
    icon: <FiActivity className="size-3" />,
    cls: "border-line bg-card-soft text-ink-muted",
    dotColor: "#94a3b8",
  },
};

function resolveEffectiveAction(
  pal: MonitorWorkerPal,
  campHibernated: boolean,
): { category: MonitorPalActionCategory; targetFacilityType: string | null } {
  const rawCat = pal.action.category;
  const isHib =
    rawCat === "hibernated" ||
    (campHibernated && (rawCat === "idle" || rawCat === "unknown"));
  if (isHib) {
    return {
      category: "hibernated",
      targetFacilityType:
        pal.action.targetFacilityType ?? pal.fixedAssignment?.facilityMapObjectId ?? null,
    };
  }
  return {
    category: rawCat,
    targetFacilityType: pal.action.targetFacilityType,
  };
}

function formatActionLabel(
  category: MonitorPalActionCategory,
  targetFacilityType: string | null,
): { primary: string; facility: string | null } {
  if (category === "hibernated") {
    if (targetFacilityType) {
      return { primary: t("掛機"), facility: localizeFacilityName(targetFacilityType) };
    }
    return { primary: t("休眠待命"), facility: null };
  }
  const meta = ACTION_META[category] ?? ACTION_META.unknown;
  return {
    primary: t(meta.label),
    facility: targetFacilityType ? localizeFacilityName(targetFacilityType) : null,
  };
}

/* ── 詞條效果提示（直接引用 @palserver/shared 的 MONITOR_PASSIVE_EFFECTS） ── */

function passiveTooltip(pid: string, entity?: GameEntity): string {
  const name = entity ? displayName(entity) : pid;
  const eff = MONITOR_PASSIVE_EFFECTS[pid];
  if (eff) {
    const lang = getLang();
    const desc =
      lang === "zh"
        ? eff.zhTW
        : lang === "zh-CN"
          ? eff.zhCN
          : lang === "ja"
            ? eff.ja
            : eff.en;
    return `${name}：${desc}`;
  }
  if (entity?.name && entity.name !== name) return `${name} (${entity.name})`;
  return name;
}

function passiveChipClass(rank: number): string {
  if (rank < 0) return "border-berry/35 bg-berry/10 text-berry";
  if (rank >= 5) return "border-violet-400/50 bg-violet-500/12 text-violet-500";
  if (rank >= 3) return "border-sun/50 bg-sun/14 text-sun-text";
  return "border-line bg-card-soft text-ink-muted";
}

/* ── 工作強度（普通 / 努力 / 超殘酷） ── */

const WORK_HARD_META: Record<
  MonitorWorkHardType,
  { label: string; desc: string; activeCls: string }
> = {
  Normal: {
    label: "普通",
    desc: "標準作業節奏，SAN 消耗平穩",
    activeCls: "bg-grass text-white shadow-xs",
  },
  Hard: {
    label: "努力",
    desc: "提高作業速度，SAN 與飽食度消耗加快",
    activeCls: "bg-sun text-white shadow-xs",
  },
  SuperHard: {
    label: "超殘酷",
    desc: "極限作業速度，極易生病與掉 SAN",
    activeCls: "bg-berry text-white shadow-xs",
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

function facilityPatternKey(mapObjectId: string): string {
  const clean = mapObjectId
    .replace(/^PalBaseCamp_Work_/i, "")
    .replace(/^BP_BuildObject_/i, "")
    .replace(/_C$/i, "")
    .trim();
  for (const [re, label] of FACILITY_PATTERNS) {
    if (re.test(clean) || re.test(mapObjectId)) return label;
  }
  return clean.replace(/_/g, " ") || mapObjectId;
}

const FACILITY_ICON_PATTERNS: [RegExp, string][] = [
  [/StonePit/i, "technologies/T_icon_buildObject_StonePit.webp"],
  [/StationDeforest.*3/i, "technologies/T_icon_buildObject_StationDeforest3.webp"],
  [/StationDeforest|WoodStorage|WoodBench|LoggingSite|LumberSite|TreeFarm/i, "technologies/T_icon_buildObject_StationDeforest2.webp"],
  [/CopperPit_?2|OreMiningSite2|CopperMine2/i, "technologies/T_icon_buildObject_CopperPit_2.webp"],
  [/CopperPit|OreMiningSite|CopperMine/i, "technologies/T_icon_buildObject_CopperPit.webp"],
  [/CoalPit|CoalMine/i, "technologies/T_icon_buildObject_CoalPit.webp"],
  [/SulfurPit|SulfurMine/i, "technologies/T_icon_buildObject_SulfurPit.webp"],
  [/QuartzPit|PureQuartzMine|QuartzMine/i, "technologies/T_icon_buildObject_QuartzPit.webp"],
  [/FarmBlockV2_Berries|BerryFarm/i, "technologies/T_icon_buildObject_FarmBlockV2_Berries.webp"],
  [/FarmBlockV2_Wheat|WheatFarm/i, "technologies/T_icon_buildObject_FarmBlockV2_wheet.webp"],
  [/FarmBlockV2_Tomato|TomatoFarm/i, "technologies/T_icon_buildObject_FarmBlockV2_tomato.webp"],
  [/FarmBlockV2_Lettuce|LettuceFarm/i, "technologies/T_icon_buildObject_FarmBlockV2_Lettuce.webp"],
  [/FarmBlockV2_Carrot|CarrotFarm/i, "technologies/T_icon_buildObject_FarmBlockV2_Carrot.webp"],
  [/FarmBlockV2_Onion|OnionFarm/i, "technologies/T_icon_buildObject_FarmBlockV2_Onion.webp"],
  [/FarmBlockV2_Potato|PotatoFarm/i, "technologies/T_icon_buildObject_FarmBlockV2_Potato.webp"],
  [/MonsterFarm|Ranch/i, "technologies/T_icon_buildObject_MonsterFarm.webp"],
  [/ElectricKitchen/i, "technologies/T_icon_buildObject_ElectricKitchen.webp"],
  [/CookingStove/i, "technologies/T_icon_buildObject_CookingStove.webp"],
  [/Campfire/i, "technologies/T_icon_buildObject_CampFire.webp"],
  [/AncientBlastFurnace/i, "technologies/T_icon_buildObject_AncientBlastFurnace.webp"],
  [/BlastFurnace.*3|ElectricFurnace/i, "technologies/T_icon_buildObject_BlastFurnace3.webp"],
  [/BlastFurnace.*2|ImprovedFurnace/i, "technologies/T_icon_buildObject_BlastFurnace_2.webp"],
  [/BlastFurnace|Furnace/i, "technologies/T_icon_buildObject_BlastFurnace.webp"],
  [/WeaponFactory.*0?3/i, "technologies/T_icon_buildObject_WeaponFactory_Dirty_03.webp"],
  [/WeaponFactory.*0?2/i, "technologies/T_icon_buildObject_WeaponFactory_Dirty_02.webp"],
  [/WeaponFactory/i, "technologies/T_icon_buildObject_WeaponFactory_Dirty_01.webp"],
  [/SphereFactory.*0?4/i, "technologies/T_icon_buildObject_SphereFactory_Black_04.webp"],
  [/SphereFactory.*0?3/i, "technologies/T_icon_buildObject_SphereFactory_Black_03.webp"],
  [/SphereFactory.*0?2/i, "technologies/T_icon_buildObject_SphereFactory_Black_02.webp"],
  [/SphereFactory|SphereWorkbench/i, "technologies/T_icon_buildObject_SphereFactory_Black_01.webp"],
  [/Factory_Hard.*0?4/i, "technologies/T_icon_buildObject_Factory_Hard_04.webp"],
  [/Factory_Hard.*0?3|Factory.*3/i, "technologies/T_icon_buildObject_Factory_Hard_03.webp"],
  [/Factory_Hard.*0?2|Factory.*2/i, "technologies/T_icon_buildObject_Factory_Hard_02.webp"],
  [/Factory|WorkBench_02|HighQualityWorkBench/i, "technologies/T_icon_buildObject_Factory_Hard_01.webp"],
  [/AncientWorkBench/i, "technologies/T_icon_buildObject_AncientWorkBench.webp"],
  [/WorkBench/i, "technologies/T_icon_buildObject_WorkBench.webp"],
  [/MedicineFacility.*0?3/i, "technologies/T_icon_buildObject_MedicineFacility_03.webp"],
  [/MedicineFacility.*0?2|MedicineBench.*0?3|ElectricMedicine/i, "technologies/T_icon_buildObject_MedicineFacility_02.webp"],
  [/MedicineFacility|MedicineBench/i, "technologies/T_icon_buildObject_MedicineFacility_01.webp"],
  [/IceCrusher|Crusher.*0?2|RefrigeratedCrusher/i, "technologies/T_icon_buildObject_IceCrusher.webp"],
  [/Crusher/i, "technologies/T_icon_buildObject_Crusher.webp"],
  [/FlourMill/i, "technologies/T_icon_buildObject_FlourMill.webp"],
  [/ElectricGenerator.*Large|LargeElectricGenerator|PowerGenerator.*0?2/i, "technologies/T_icon_buildObject_ElectricGenerator_Large.webp"],
  [/ManualElectricGenerator/i, "technologies/T_icon_buildObject_ManualElectricGenerator.webp"],
  [/ElectricGenerator|PowerGenerator/i, "technologies/T_icon_buildObject_EnergyGenerator_Electric.webp"],
  [/MultiElectricHatchingPalEggWithBreed/i, "technologies/T_icon_buildObject_MultiElectricHatchingPalEggWithBreed.webp"],
  [/MultiElectricHatchingPalEgg/i, "technologies/T_icon_buildObject_MultiElectricHatchingPalEgg.webp"],
  [/MultiHatchingPalEgg/i, "technologies/T_icon_buildObject_MultiHatchingPalEgg.webp"],
  [/ElectricHatchingPalEgg|EggIncubator.*0?2|ElectricIncubator/i, "technologies/T_icon_buildObject_ElectricHatchingPalEgg.webp"],
  [/HatchingPalEgg|EggIncubator/i, "technologies/T_icon_buildObject_HatchingPalEgg.webp"],
  [/BreedingFarm|BreedFarm/i, "technologies/T_icon_buildObject_BreedFarm.webp"],
  [/Expedition|PalDispatch/i, "technologies/T_icon_buildObject_Expedition.webp"],
  [/LabResearch|(?:^|_)Lab(?:$|_)|ResearchLab|PalLab|LaborResearch/i, "technologies/T_icon_buildObject_Lab.webp"],
  [/CoolerPalFoodBox/i, "technologies/T_icon_buildObject_CoolerPalFoodBox.webp"],
  [/PalFoodBox|FoodBox|FeedBox/i, "technologies/T_icon_buildObject_PalFoodBox.webp"],
  [/PalMedicineBox|MedicineRack|MedicineBox|MedicalBox/i, "technologies/T_icon_buildObject_PalMedicineBox.webp"],
  [/Ancient_?Spa/i, "technologies/T_icon_buildObject_Ancient_Spa.webp"],
  [/Spa3/i, "technologies/T_icon_buildObject_Spa3.webp"],
  [/Spa2|HighGradeSpa|HotSpring2/i, "technologies/T_icon_buildObject_Spa_2.webp"],
  [/(?:^|_)Spa(?:$|_|\d)|HotSpring/i, "technologies/T_icon_buildObject_Spa.webp"],
  [/MedicalPalBed.*0?4|PalBed.*3|LargePalBed|FluffyPalBed/i, "technologies/T_icon_buildObject_MedicalPalBed_03.webp"],
  [/MedicalPalBed|PalBed/i, "technologies/T_icon_buildObject_MedicalPalBed_02.webp"],
  [/PalBox/i, "technologies/T_icon_buildObject_PalBoxV2.webp"],
  [/ItemChest/i, "technologies/T_icon_buildObject_ItemChest_03.webp"],
];

function resolveFacilityIconUrl(mapObjectId: string, fallbackItem?: GameEntity): string | undefined {
  for (const [re, relPath] of FACILITY_ICON_PATTERNS) {
    if (re.test(mapObjectId)) return `/game-data/${relPath}`;
  }
  if (fallbackItem?.icon) return itemIconUrl(fallbackItem.icon);
  return undefined;
}

function localizeFacilityName(mapObjectId: string): string {
  return t(facilityPatternKey(mapObjectId));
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

/* ── 道具、時間與樣式 helper ── */

const surfaceCard =
  "rounded-(--radius-cute) border border-line/80 bg-card shadow-(--shadow-cute)";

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

function normalizeSuitabilities(pal: MonitorWorkerPal) {
  const byType = new Map(pal.suitabilities.map((s) => [s.type, s]));
  return MONITOR_WORK_SUITABILITIES.map(
    (type) => byType.get(type) ?? { type, level: 0, enabled: false },
  );
}

function getStomachPct(pal: MonitorWorkerPal): number | null {
  if (pal.stomachPct !== null) return Math.round(pal.stomachPct);
  if (pal.stomach !== null && pal.maxStomach) {
    return Math.round((pal.stomach / pal.maxStomach) * 100);
  }
  return null;
}

function vitalsTooltip(pal: MonitorWorkerPal): string {
  const parts: string[] = [];
  if (pal.san !== null) parts.push(`SAN ${Math.round(pal.san)} / ${pal.maxSan || 100}`);
  const stPct = getStomachPct(pal);
  if (pal.stomach !== null && pal.maxStomach !== null) {
    parts.push(
      `${t("飽食度")} ${Math.round(pal.stomach)} / ${Math.round(pal.maxStomach)}${stPct !== null ? ` (${stPct}%)` : ""}`,
    );
  } else if (stPct !== null) {
    parts.push(`${t("飽食度")} ${stPct}%`);
  }
  if (pal.hp !== null && pal.maxHp !== null) {
    parts.push(`HP ${Math.round(pal.hp).toLocaleString()} / ${Math.round(pal.maxHp).toLocaleString()}`);
  } else if (pal.hp !== null) {
    parts.push(`HP ${Math.round(pal.hp).toLocaleString()}`);
  }
  if (pal.craftSpeed != null) {
    const soulNote =
      pal.craftSpeedSoulRank && pal.craftSpeedSoulRank > 0
        ? ` (${t("帕魯之魂")} +${pal.craftSpeedSoulRank * 3}%)`
        : "";
    parts.push(`${t("工速")} ${Math.round(pal.craftSpeed)}${soulNote}`);
  }
  return parts.join(" · ");
}

type WorkerFilter = "all" | "attention" | "stuck" | "idle";
type WorkerViewMode = "table" | "matrix" | "cards";
type SectionView = "pals" | "ops" | "warehouse";
const SECTION_VIEW_STORAGE_KEY = "palserver.monitor.sectionView";

function loadInitialSectionView(): SectionView {
  try {
    const raw = localStorage.getItem(SECTION_VIEW_STORAGE_KEY);
    if (raw === "pals" || raw === "ops" || raw === "warehouse") return raw;
  } catch {
    /* ignore */
  }
  return "pals";
}
type WarehouseSort = "count" | "name" | "chests";
type WorkerSortKey =
  | "slot"
  | "level"
  | "craftSpeed"
  | "san"
  | "stomach"
  | "status"
  | `suit:${WorkSuitabilityType}`;

/**
 * 據點監控台（Monitoring Stand）原生分頁 — 高密度操作介面。
 * 整合 PalMonitorBridge 即時狀態 + PalDefender + Level.sav 唯讀快照，
 * 提供純原版監控台操作（工作強度 / 12 項適性開關 / 固定指派 / 卡點召回），
 * 以及 12 工種覆蓋總覽、緊湊表格 / 12 列矩陣 / 精簡卡片、產線與後勤、2D 平面圖及倉庫檢索。
 */
export function MonitorTab({
  client,
  instanceId,
  running,
  devSnapshot,
}: {
  client: AgentClient;
  instanceId: string;
  running: boolean;
  devSnapshot?: MonitorSnapshot;
}) {
  useI18n();
  const gameData = useGameData();
  const itemLowerMap = useMemo(() => buildItemLowerMap(gameData), [gameData]);

  const [snapshot, setSnapshot] = useState<MonitorSnapshot | null>(() =>
    import.meta.env.DEV && devSnapshot ? devSnapshot : null,
  );
  const [selectedCampId, setSelectedCampId] = useState<string>("");
  const [autoRefresh, setAutoRefresh] = useState(() => !(import.meta.env.DEV && devSnapshot));
  const [loading, setLoading] = useState(() => !(import.meta.env.DEV && devSnapshot));
  const [refreshing, setRefreshing] = useState(false);
  const [bridgeBusy, setBridgeBusy] = useState(false);
  const [bridgeOpen, setBridgeOpen] = useState(false);
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [cardError, setCardError] = useState<{ palId: string; message: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // 視圖切換與篩選排序
  const [sectionView, setSectionViewState] = useState<SectionView>(loadInitialSectionView);
  const setSectionView = useCallback((next: SectionView | ((prev: SectionView) => SectionView)) => {
    setSectionViewState((prev) => {
      const resolved = typeof next === "function" ? next(prev) : next;
      try {
        localStorage.setItem(SECTION_VIEW_STORAGE_KEY, resolved);
      } catch {
        /* ignore */
      }
      return resolved;
    });
  }, []);
  const [viewMode, setViewMode] = useState<WorkerViewMode>("table");
  const [workerFilter, setWorkerFilter] = useState<WorkerFilter>("all");
  const [suitabilityFilter, setSuitabilityFilter] = useState<WorkSuitabilityType | null>(null);
  const [workerSearch, setWorkerSearch] = useState("");
  const [sortKey, setSortKey] = useState<WorkerSortKey>("slot");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  // KPI / 告警點擊跳轉時的短暫高亮錨點
  const [highlightAnchor, setHighlightAnchor] = useState<string | null>(null);
  const highlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flashAnchor = useCallback((anchor: string) => {
    setHighlightAnchor(anchor);
    if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
    highlightTimerRef.current = setTimeout(() => {
      setHighlightAnchor((cur) => (cur === anchor ? null : cur));
    }, 1700);
  }, []);

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
    };
  }, []);

  const scrollToAnchor = useCallback(
    (anchor: string, block: ScrollLogicalPosition = "center") => {
      flashAnchor(anchor);
      setTimeout(() => {
        const el = document.querySelector<HTMLElement>(`[data-monitor-anchor="${anchor}"]`);
        el?.scrollIntoView({ behavior: "smooth", block });
      }, 45);
    },
    [flashAnchor],
  );

  const jumpToWorkers = useCallback(() => {
    setSectionView("pals");
    scrollToAnchor("workers", "start");
  }, [scrollToAnchor, setSectionView]);

  const jumpToOpsTarget = useCallback(
    (anchor: "gathering" | "crafting" | "feed" | "med" | "beds" | "springs" | "power" | "lab") => {
      setSectionView("ops");
      scrollToAnchor(anchor, "center");
    },
    [scrollToAnchor, setSectionView],
  );

  // 2D 地圖狀態
  const [mapShowFacilities, setMapShowFacilities] = useState(true);
  const [mapOnlyAlertPals, setMapOnlyAlertPals] = useState(false);
  const [selectedMapPalId, setSelectedMapPalId] = useState<string | null>(null);

  // 倉庫搜尋 & v1.1.0 物流/排班互動狀態
  const [warehouseSearch, setWarehouseSearch] = useState("");
  const [warehouseSort, setWarehouseSort] = useState<WarehouseSort>("count");
  const [warehouseScope, setWarehouseScope] = useState<"chests" | "guild">("chests");
  const [takeItem, setTakeItem] = useState<MonitorWarehouseItem | null>(null);
  const [inventoryDrawerOpen, setInventoryDrawerOpen] = useState(false);
  const [restockTarget, setRestockTarget] = useState<RestockTarget | null>(null);
  const [collectPlayerSite, setCollectPlayerSite] = useState<MonitorProductionSite | null>(null);
  const [presets, setPresets] = useState<MonitorSchedulePreset[]>([]);
  const [selectedPresetId, setSelectedPresetId] = useState("");
  const [savingPreset, setSavingPreset] = useState(false);
  const [presetNameInput, setPresetNameInput] = useState("");

  const workersRef = useRef<HTMLDivElement>(null);
  const opsRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<HTMLDivElement>(null);
  const warehouseRef = useRef<HTMLDivElement>(null);
  const bridgePopoverRef = useRef<HTMLDivElement>(null);
  const inFlightActionRef = useRef(false);

  // 點擊外部或 Escape 關閉橋接彈出面板
  useEffect(() => {
    if (!bridgeOpen) return;
    const onDown = (e: MouseEvent) => {
      if (bridgePopoverRef.current && !bridgePopoverRef.current.contains(e.target as Node)) {
        setBridgeOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setBridgeOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [bridgeOpen]);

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
    if (import.meta.env.DEV && devSnapshot) {
      setSnapshot(devSnapshot);
      setLoading(false);
      return;
    }
    setLoading(true);
    void fetchSnapshot(false, false);
  }, [fetchSnapshot, devSnapshot]);

  // 自動更新（每 5 秒，執行寫入操作期間跳過以免畫面跳動）
  useEffect(() => {
    if (!autoRefresh) return;
    const timer = setInterval(() => {
      if (!inFlightActionRef.current) void fetchSnapshot(false, true);
    }, 5000);
    return () => clearInterval(timer);
  }, [autoRefresh, fetchSnapshot]);

  const camps = snapshot?.camps ?? [];
  const onlinePlayers = snapshot?.onlinePlayers ?? [];
  const camp: MonitorBaseCamp | null = useMemo(() => {
    if (camps.length === 0) return null;
    return camps.find((c) => c.id === selectedCampId) ?? camps[0];
  }, [camps, selectedCampId]);

  // 依實例與據點載入排班預設
  useEffect(() => {
    if (!camp) {
      setPresets([]);
      setSelectedPresetId("");
      return;
    }
    const loaded = loadSchedulePresets(instanceId, camp.id);
    setPresets(loaded);
    setSelectedPresetId((cur) => (loaded.some((p) => p.id === cur) ? cur : loaded[0]?.id ?? ""));
  }, [instanceId, camp?.id]);

  useEffect(() => {
    if (camp && camp.id !== selectedCampId) setSelectedCampId(camp.id);
  }, [camp, selectedCampId]);

  const bridge = snapshot?.bridge ?? null;
  const canWrite = !!bridge?.running && !snapshot?.readOnly;
  const campHibernated =
    !!camp?.workerDirectorState && camp.workerDirectorState.toLowerCase() !== "active";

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
      setBridgeOpen(false);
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

  const onBatchSuitability = (updates: MonitorBatchSuitabilityEntry[], successMsg: string) => {
    if (!camp || !canWrite || updates.length === 0) return;
    void runWrite(
      "batch-suitability",
      () =>
        client.monitorBatchSuitability(instanceId, {
          baseCampId: camp.id,
          updates,
        }),
      successMsg,
    );
  };

  const onToggleSuitabilityColumn = (type: WorkSuitabilityType) => {
    if (!camp || !canWrite) return;
    const capable = camp.workers.filter((w) => {
      const s = normalizeSuitabilities(w).find((x) => x.type === type);
      return s && s.level > 0;
    });
    if (capable.length === 0) return;
    const anyDisabled = capable.some((w) => {
      const s = normalizeSuitabilities(w).find((x) => x.type === type);
      return s && !s.enabled;
    });
    const targetEnabled = anyDisabled;
    const updates: MonitorBatchSuitabilityEntry[] = [];
    for (const w of capable) {
      const s = normalizeSuitabilities(w).find((x) => x.type === type);
      if (s && s.enabled !== targetEnabled) {
        updates.push({ palInstanceId: w.instanceId, suitability: type, enabled: targetEnabled });
      }
    }
    if (updates.length === 0) return;
    const suitName = t(SUITABILITY_META[type].label);
    onBatchSuitability(
      updates,
      targetEnabled
        ? t("已批次開啟全基地 {n} 隻帕魯的「{suit}」工種。", { n: updates.length, suit: suitName })
        : t("已批次關閉全基地 {n} 隻帕魯的「{suit}」工種。", { n: updates.length, suit: suitName }),
    );
  };

  const onSaveCurrentPreset = () => {
    if (!camp) return;
    const name = presetNameInput.trim();
    if (!name) return;
    const matrix: MonitorSchedulePreset["matrix"] = {};
    for (const w of camp.workers) {
      const row: Partial<Record<WorkSuitabilityType, boolean>> = {};
      for (const s of normalizeSuitabilities(w)) {
        if (s.level > 0) row[s.type] = s.enabled;
      }
      matrix[w.instanceId] = row;
    }
    const nextPreset: MonitorSchedulePreset = {
      id: `preset_${Date.now().toString(36)}`,
      name,
      createdAt: new Date().toISOString(),
      matrix,
    };
    const nextList = [nextPreset, ...presets.filter((p) => p.name !== name)];
    setPresets(nextList);
    setSelectedPresetId(nextPreset.id);
    saveSchedulePresets(instanceId, camp.id, nextList);
    setPresetNameInput("");
    setSavingPreset(false);
    flashNotice(t("已儲存排班預設「{name}」。", { name }));
  };

  const onApplySelectedPreset = () => {
    if (!camp || !canWrite || !selectedPresetId) return;
    const preset = presets.find((p) => p.id === selectedPresetId);
    if (!preset) return;
    const updates: MonitorBatchSuitabilityEntry[] = [];
    for (const w of camp.workers) {
      const savedRow = preset.matrix[w.instanceId];
      if (!savedRow) continue;
      for (const s of normalizeSuitabilities(w)) {
        if (s.level > 0 && typeof savedRow[s.type] === "boolean" && savedRow[s.type] !== s.enabled) {
          updates.push({
            palInstanceId: w.instanceId,
            suitability: s.type,
            enabled: savedRow[s.type]!,
          });
        }
      }
    }
    if (updates.length === 0) {
      flashNotice(t("目前基地工種排班已與預設「{name}」一致，無需變更。", { name: preset.name }));
      return;
    }
    onBatchSuitability(
      updates,
      t("已套用排班預設「{name}」（更新 {n} 項工種開關）。", { name: preset.name, n: updates.length }),
    );
  };

  const onDeleteSelectedPreset = () => {
    if (!camp || !selectedPresetId) return;
    const target = presets.find((p) => p.id === selectedPresetId);
    const nextList = presets.filter((p) => p.id !== selectedPresetId);
    setPresets(nextList);
    setSelectedPresetId(nextList[0]?.id ?? "");
    saveSchedulePresets(instanceId, camp.id, nextList);
    if (target) flashNotice(t("已刪除排班預設「{name}」。", { name: target.name }));
  };

  const onRecallAllStuck = async () => {
    if (!camp || !canWrite) return;
    const stuckPals = camp.workers.filter((w) => w.position?.stuckSuspected || w.position?.outOfBounds);
    if (stuckPals.length === 0) return;
    inFlightActionRef.current = true;
    setActionBusy("recall-all-stuck");
    setError(null);
    let okCount = 0;
    let lastErr: string | null = null;
    try {
      for (const pal of stuckPals) {
        try {
          await client.monitorRecallWorker(instanceId, {
            baseCampId: camp.id,
            palInstanceId: pal.instanceId,
          });
          okCount++;
        } catch (err) {
          lastErr = err instanceof Error ? err.message : String(err);
        }
      }
      await fetchSnapshot(false, true);
      if (okCount === stuckPals.length) {
        flashNotice(t("已一鍵召回全部 {n} 隻卡點帕魯。", { n: okCount }));
      } else {
        setError(
          t("已召回 {ok}/{total} 隻卡點帕魯；部分失敗：{err}", {
            ok: okCount,
            total: stuckPals.length,
            err: lastErr ?? "unknown",
          }),
        );
      }
    } finally {
      inFlightActionRef.current = false;
      setActionBusy(null);
    }
  };

  const onCollectProductionToWarehouse = (site: MonitorProductionSite) => {
    if (!camp || !canWrite) return;
    const siteName = localizeFacilityName(site.mapObjectId);
    void runWrite(
      `collect:wh:${site.facilityId}`,
      () =>
        client.monitorCollectProduction(instanceId, {
          baseCampId: camp.id,
          facilityId: site.facilityId,
          ...(site.containerId ? { containerId: site.containerId } : {}),
          destination: "warehouse",
        }),
      t("已從「{site}」一鍵收菜入庫。", { site: siteName }),
    );
  };

  const onCollectProductionToPlayer = (site: MonitorProductionSite) => {
    if (!camp || !canWrite) return;
    if (onlinePlayers.length === 1) {
      const p = onlinePlayers[0];
      const siteName = localizeFacilityName(site.mapObjectId);
      void runWrite(
        `collect:pl:${site.facilityId}`,
        () =>
          client.monitorCollectProduction(instanceId, {
            baseCampId: camp.id,
            facilityId: site.facilityId,
            ...(site.containerId ? { containerId: site.containerId } : {}),
            destination: "player",
            playerUId: p.playerUId,
          }),
        t("已從「{site}」收菜進 {player} 的背包。", { site: siteName, player: p.playerName }),
      );
      return;
    }
    setCollectPlayerSite(site);
  };

  /* ── 衍生資料：設施即時庫存 / 工種覆蓋統計 / 排序過濾 ── */

  const workers: MonitorWorkerPal[] = camp?.workers ?? [];

  const workerById = useMemo(() => {
    const map = new Map<string, MonitorWorkerPal>();
    for (const w of workers) map.set(w.instanceId, w);
    return map;
  }, [workers]);

  const assignableFacilities = useMemo(
    () => (camp?.facilities ?? []).filter((f) => f.assignable),
    [camp],
  );

  // 將採集庫存 / 9999滿倉 / 製造進度彙整給固定指派下拉選單顯示
  const facilityStatusMap = useMemo(() => {
    const map = new Map<string, string>();
    if (!camp) return map;
    for (const s of camp.production.gatheringSites) {
      if (s.isFull9999) {
        map.set(s.facilityId, t("9999滿"));
      } else if (s.totalCount > 0) {
        map.set(s.facilityId, s.totalCount.toLocaleString());
      }
    }
    for (const st of camp.production.craftingStations) {
      if (st.activeRecipeId) {
        const ent = findItem(gameData, itemLowerMap, st.activeRecipeId);
        const name = ent ? displayName(ent) : st.activeRecipeId;
        const pct = st.progressPct !== null ? ` ${Math.round(st.progressPct)}%` : "";
        map.set(st.facilityId, `${name}${pct}`);
      }
    }
    return map;
  }, [camp, gameData, itemLowerMap]);

  // 12 工種覆蓋摘要（計算啟用人數、最高等級與具備總人數）
  const workforceCoverage = useMemo(() => {
    return MONITOR_WORK_SUITABILITIES.map((type) => {
      let enabledCount = 0;
      let maxEnabledLevel = 0;
      let capableCount = 0;
      let maxCapableLevel = 0;
      for (const w of workers) {
        const entry = w.suitabilities.find((s) => s.type === type);
        if (entry && entry.level > 0) {
          capableCount++;
          if (entry.level > maxCapableLevel) maxCapableLevel = entry.level;
          if (entry.enabled) {
            enabledCount++;
            if (entry.level > maxEnabledLevel) maxEnabledLevel = entry.level;
          }
        }
      }
      return {
        type,
        enabledCount,
        maxEnabledLevel,
        capableCount,
        disabledCount: capableCount - enabledCount,
        maxCapableLevel,
      };
    });
  }, [workers]);

  // 工作帕魯狀態計數（hibernated 不計入 idle / 發呆中）
  const workerCounts = useMemo(() => {
    let attention = 0;
    let stuck = 0;
    let idle = 0;
    for (const w of workers) {
      const stPct = getStomachPct(w);
      if (w.sickness || (w.san !== null && w.san < 50) || (stPct !== null && stPct < 25)) {
        attention++;
      }
      if (w.position?.stuckSuspected || w.position?.outOfBounds) stuck++;
      const eff = resolveEffectiveAction(w, campHibernated);
      if (eff.category === "idle") idle++;
    }
    return { total: workers.length, attention, stuck, idle };
  }, [workers, campHibernated]);

  const toggleSort = (key: WorkerSortKey, defaultDir: "asc" | "desc" = "desc") => {
    if (sortKey === key) {
      if (sortDir === defaultDir) {
        setSortDir(defaultDir === "desc" ? "asc" : "desc");
      } else {
        setSortKey("slot");
        setSortDir("asc");
      }
    } else {
      setSortKey(key);
      setSortDir(defaultDir);
    }
  };

  const filteredWorkers = useMemo(() => {
    const q = workerSearch.trim().toLowerCase();
    const filtered = workers.filter((w) => {
      if (suitabilityFilter) {
        const matchSuit = w.suitabilities.find((s) => s.type === suitabilityFilter);
        if (!matchSuit || matchSuit.level <= 0) return false;
      }
      const stPct = getStomachPct(w);
      const eff = resolveEffectiveAction(w, campHibernated);
      if (workerFilter === "attention") {
        const flagged = !!w.sickness || (w.san !== null && w.san < 50) || (stPct !== null && stPct < 25);
        if (!flagged) return false;
      } else if (workerFilter === "stuck") {
        if (!w.position?.stuckSuspected && !w.position?.outOfBounds) return false;
      } else if (workerFilter === "idle") {
        if (eff.category !== "idle") return false;
      }
      if (!q) return true;
      const hit = findCharacter(gameData, w.characterId);
      const name = hit ? displayName(hit.entity).toLowerCase() : "";
      const act = formatActionLabel(eff.category, eff.targetFacilityType);
      const actionHay = `${act.primary} ${act.facility ?? ""}`.toLowerCase();
      const sickText = w.sickness ? localizeSickness(w.sickness).toLowerCase() : "";
      const passiveText = w.passives
        .map((id) => {
          const p = gameData?.passiveById.get(id);
          return p ? `${displayName(p)} ${p.name} ${id}` : id;
        })
        .join(" ")
        .toLowerCase();
      return (
        name.includes(q) ||
        w.characterId.toLowerCase().includes(q) ||
        (w.nickname ?? "").toLowerCase().includes(q) ||
        actionHay.includes(q) ||
        sickText.includes(q) ||
        passiveText.includes(q)
      );
    });

    const dir = sortDir === "asc" ? 1 : -1;
    const statusPriority = (w: MonitorWorkerPal): number => {
      if (w.sickness) return 0;
      if (w.position?.stuckSuspected || w.position?.outOfBounds) return 1;
      if (w.san !== null && w.san < 40) return 2;
      const eff = resolveEffectiveAction(w, campHibernated);
      if (eff.category === "idle") return 3;
      if (eff.category === "hibernated") return 5;
      return 4;
    };

    return [...filtered].sort((a, b) => {
      if (sortKey === "slot") {
        return ((a.slotIndex ?? 999) - (b.slotIndex ?? 999)) * dir;
      }
      if (sortKey === "level") {
        const diff = a.level - b.level;
        return diff !== 0 ? diff * dir : ((a.slotIndex ?? 999) - (b.slotIndex ?? 999));
      }
      if (sortKey === "craftSpeed") {
        const diff = (a.craftSpeed ?? -1) - (b.craftSpeed ?? -1);
        return diff !== 0 ? diff * dir : (a.level - b.level) * -1;
      }
      if (sortKey === "san") {
        const diff = (a.san ?? 999) - (b.san ?? 999);
        return diff !== 0 ? diff * dir : ((a.slotIndex ?? 999) - (b.slotIndex ?? 999));
      }
      if (sortKey === "stomach") {
        const diff = (getStomachPct(a) ?? 999) - (getStomachPct(b) ?? 999);
        return diff !== 0 ? diff * dir : ((a.slotIndex ?? 999) - (b.slotIndex ?? 999));
      }
      if (sortKey === "status") {
        const diff = statusPriority(a) - statusPriority(b);
        return diff !== 0 ? diff * dir : (a.san ?? 100) - (b.san ?? 100);
      }
      if (sortKey.startsWith("suit:")) {
        const st = sortKey.slice(5) as WorkSuitabilityType;
        const sa = a.suitabilities.find((x) => x.type === st);
        const sb = b.suitabilities.find((x) => x.type === st);
        const scoreA = (sa?.level ?? 0) * 10 + (sa?.enabled ? 1 : 0);
        const scoreB = (sb?.level ?? 0) * 10 + (sb?.enabled ? 1 : 0);
        if (scoreA !== scoreB) return (scoreA - scoreB) * dir;
        return (a.slotIndex ?? 999) - (b.slotIndex ?? 999);
      }
      return 0;
    });
  }, [workers, suitabilityFilter, workerFilter, workerSearch, gameData, campHibernated, sortKey, sortDir]);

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

  const visibleAlerts = useMemo(
    () => (camp?.alerts ?? []).filter((a) => a.code !== "bridge_inactive"),
    [camp],
  );

  const handleAlertClick = (alert: MonitorAlert) => {
    if (alert.code === "sick_pals" || alert.code === "low_san" || alert.code === "starving_pals") {
      setWorkerFilter("attention");
      setSectionView("pals");
      scrollToAnchor("workers", "start");
    } else if (alert.code === "stuck_pals") {
      setWorkerFilter("stuck");
      setSectionView("pals");
      scrollToAnchor("workers", "start");
    } else if (alert.code === "storage_full_9999") {
      jumpToOpsTarget("gathering");
    } else if (alert.code === "feed_box_empty" || alert.code === "feed_box_low") {
      jumpToOpsTarget("feed");
    } else if (alert.code === "medicine_box_empty" || alert.code === "medicine_box_missing") {
      jumpToOpsTarget("med");
    } else if (alert.code === "bed_deficit") {
      jumpToOpsTarget("beds");
    } else if (alert.code === "power_low") {
      jumpToOpsTarget("power");
    } else if (alert.code === "lab_ready") {
      jumpToOpsTarget("lab");
    }
  };

  const handleLocateOnMap = (palId: string) => {
    setSelectedMapPalId(palId);
    if (sectionView !== "ops") {
      setSectionView("ops");
    }
    setTimeout(() => mapRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }), 40);
  };

  if (loading && !snapshot) {
    return (
      <div className={`${surfaceCard} flex items-center gap-3 px-4 py-3 text-sm font-bold text-ink-muted`}>
        <FiRefreshCw className="size-4 animate-spin text-pal" />
        {t("載入監控台資料中…")}
      </div>
    );
  }

  const showWorkers = sectionView === "pals";
  const showOps = sectionView === "ops";
  const showWarehouse = sectionView === "warehouse";

  const feedEmpty = !!camp && camp.logistics.totalFoodCount === 0;
  const feedLow = !!camp && !feedEmpty && camp.logistics.totalFoodCount < 100;
  const medEmpty = !!camp && (!camp.logistics.hasMedicineBox || camp.logistics.medicineTotalCount === 0);
  const powerPct = camp?.production.power.hasGenerator ? camp.production.power.chargePct : null;
  const producingCount = camp
    ? camp.production.craftingStations.filter(
        (st) =>
          classifyCraftingStation(
            st,
            resolveFacilityWorkers(st.facilityId, st.assignedWorkers, workers, workerById),
          ) === "producing",
      ).length
    : 0;
  const fullGatheringCount = camp
    ? camp.production.gatheringSites.filter((s) => s.isFull9999).length
    : 0;
  const topFoodEnt = camp?.logistics.foodBreakdown[0]
    ? findItem(gameData, itemLowerMap, camp.logistics.foodBreakdown[0].itemId)
    : undefined;
  const topMedEnt = camp?.logistics.medicineItems[0]
    ? findItem(gameData, itemLowerMap, camp.logistics.medicineItems[0].itemId)
    : undefined;

  return (
    <div className="flex flex-col gap-4">
      {error && (
        <div role="alert" className={`${errorCls} flex items-start gap-2 border border-berry/30`}>
          <FiAlertTriangle className="mt-0.5 size-4 shrink-0" />
          <span className="min-w-0 flex-1 whitespace-pre-wrap break-words">{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="rounded-md p-0.5 text-berry/70 transition hover:bg-berry/15 hover:text-berry"
            aria-label={t("關閉")}
          >
            <FiX className="size-3.5" />
          </button>
        </div>
      )}
      {notice && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl border border-grass/30 bg-grass/10 px-3 py-1.5 text-xs font-bold text-grass"
        >
          <FiCheckCircle className="size-3.5 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* ════════════════════════════════════════════════════════════════
          Section A: Warm Organic Command Header + Capsule Tabs + 6 KPI Cards
         ════════════════════════════════════════════════════════════════ */}
      <div className="flex flex-col gap-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-wrap items-center gap-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-pal text-sm font-bold text-white shadow-xs">
              <FiMonitor className="size-4.5" />
            </span>
            <div className="flex min-w-0 flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
              <h2 className="truncate text-lg font-bold tracking-tight text-ink">
                {camp?.guildName || t("監控台")}
              </h2>
              {camp && (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted tabular-nums">
                  {camp.level !== null && <span>Lv.{camp.level}</span>}
                  <span>·</span>
                  <span>
                    {Math.round(camp.mapCoord.x)}, {Math.round(camp.mapCoord.y)}
                  </span>
                </span>
              )}
            </div>

            {camps.length > 1 && (
              <div className="relative inline-flex items-center">
                <select
                  aria-label={t("切換據點")}
                  value={camp?.id ?? ""}
                  onChange={(e) => {
                    setSelectedCampId(e.target.value);
                    setSelectedMapPalId(null);
                  }}
                  className="h-8 max-w-[220px] cursor-pointer appearance-none rounded-full border border-line bg-card py-0 pr-8 pl-3 text-xs font-semibold text-ink outline-none transition hover:border-pal/60 focus-visible:border-pal"
                >
                  {camps.map((c, idx) => (
                    <option key={c.id} value={c.id}>
                      {localizeBaseName(c.name, idx)} ({c.workerCount})
                    </option>
                  ))}
                </select>
                <FiChevronDown className="pointer-events-none absolute top-1/2 right-2.5 size-3.5 -translate-y-1/2 text-ink-muted" />
              </div>
            )}

            {campHibernated && (
              <span
                className="inline-flex items-center gap-1 rounded-full bg-hibernated/14 px-2.5 py-0.5 text-xs font-semibold text-hibernated"
                title={t(
                  "據點目前處於休眠狀態（尚無玩家在附近載入區塊）：工作強度、工作適性開關、取消指派與召回皆可正常操作；「固定指派至設施」需等有玩家靠近據點後才能生效。",
                )}
              >
                <FiMoon className="size-3" />
                {t("據點休眠中")}
              </span>
            )}

            {/* Capsule Segmented View Switcher (.tabs) */}
            {camp && (
              <div
                className="inline-flex flex-wrap items-center gap-0.5 rounded-full bg-card-soft p-1"
                role="tablist"
                aria-label={t("檢視區塊")}
              >
                {(
                  [
                    {
                      id: "pals",
                      label: t("帕魯監控"),
                      count: camp.workerCount,
                    },
                    {
                      id: "ops",
                      label: t("產線與後勤"),
                      count: null,
                    },
                    {
                      id: "warehouse",
                      label: t("倉庫檢索"),
                      count: camp.warehouse.uniqueItemKinds,
                    },
                  ] as const
                ).map((item) => {
                  const active = sectionView === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setSectionView(item.id)}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-pal ${
                        active
                          ? "bg-card text-ink shadow-xs"
                          : "text-ink-muted hover:text-ink"
                      }`}
                    >
                      <span>{item.label}</span>
                      {item.count !== null && (
                        <span
                          className={`rounded-full px-1.5 py-0.5 text-[10px] leading-none font-semibold tabular-nums ${
                            active
                              ? "bg-pal/14 text-pal"
                              : "bg-card/60 text-ink-muted"
                          }`}
                        >
                          {item.count.toLocaleString()}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {/* Work Intensity Segmented Pill Switch */}
            {camp && (
              <div
                className="inline-flex items-center rounded-full bg-card-soft p-0.5"
                role="group"
                aria-label={t("工作強度")}
              >
                <span
                  className="hidden items-center px-2 text-[11px] font-semibold text-ink-muted md:inline-flex"
                  title={t("工作強度")}
                >
                  <FiSliders className="size-3 text-pal" />
                </span>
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
                      className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition focus-visible:outline-2 focus-visible:outline-pal ${
                        active
                          ? meta.activeCls
                          : "text-ink-muted hover:text-ink disabled:hover:text-ink-muted"
                      } ${!canWrite && !active ? "opacity-55" : ""}`}
                    >
                      {busy ? "…" : t(meta.label)}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Bridge Status Pill + Compact Popover */}
            {bridge && (
              <div ref={bridgePopoverRef} className="relative">
                <button
                  type="button"
                  onClick={() => setBridgeOpen((v) => !v)}
                  aria-expanded={bridgeOpen}
                  title={t("檢視與管理 PalMonitorBridge 即時橋接狀態")}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-pal ${
                    bridge.running && !bridge.stale
                      ? "bg-grass/14 text-grass hover:bg-grass/20"
                      : bridge.installed && !bridge.enabled
                        ? "bg-card-soft text-ink-muted hover:text-ink"
                        : "bg-sun/16 text-sun-text hover:bg-sun/24"
                  }`}
                >
                  <span
                    className={`size-1.5 rounded-full bg-current ${
                      bridge.running && !bridge.stale ? "animate-pulse" : ""
                    }`}
                  />
                  <span>
                    {bridge.running && !bridge.stale
                      ? bridge.version
                        ? `${t("即時")} v${bridge.version}`
                        : t("即時")
                      : t("唯讀")}
                  </span>
                  <FiChevronDown
                    className={`size-3 transition-transform ${bridgeOpen ? "rotate-180" : ""}`}
                  />
                </button>

                {bridgeOpen && (
                  <div className="absolute top-full right-0 z-40 mt-1.5 w-80 max-w-[calc(100vw-2rem)] rounded-(--radius-cute) border border-line bg-card p-3.5 shadow-(--shadow-cute-hover)">
                    <div className="flex items-center justify-between gap-2">
                      <BridgeStatusBadge bridge={bridge} />
                      <button
                        type="button"
                        onClick={() => setBridgeOpen(false)}
                        className="rounded-full p-1 text-ink-muted transition hover:bg-card-soft hover:text-ink"
                        aria-label={t("關閉")}
                      >
                        <FiX className="size-3.5" />
                      </button>
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-ink-muted">
                      {bridge.running && !bridge.stale
                        ? t("UE4SS 橋接連線正常（心跳 {time}），支援即時狀態與原版監控台操作。", {
                            time: fmtTimeShort(bridge.lastHeartbeatAt),
                          })
                        : !bridge.supported
                          ? bridge.reason ??
                            t("目前環境不支援 UE4SS 橋接，以唯讀模式顯示存檔與 PalDefender 資料。")
                          : !bridge.installed
                            ? t("尚未安裝 PalMonitorBridge，目前為唯讀模式（PalDefender + Level.sav）。安裝後即可即時控制監控台。")
                            : !bridge.enabled
                              ? t("PalMonitorBridge 已停用，目前為唯讀模式。")
                              : !running
                                ? t("伺服器未運行，啟動伺服器後橋接將自動連線。")
                                : t("等待遊戲端橋接心跳中（目前顯示唯讀資料；剛安裝請重啟伺服器）。")}
                    </p>
                    {bridge.lastError && (
                      <p className="mt-1.5 rounded-xl bg-berry/10 px-2.5 py-1.5 text-[11px] font-semibold text-berry">
                        {bridge.lastError}
                      </p>
                    )}

                    {/* Data source metadata */}
                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-dashed border-line pt-2 text-[11px] text-ink-muted tabular-nums">
                      <span>
                        {t("快照更新於 {time}", {
                          time: fmtTimeShort(snapshot?.generatedAt ?? null),
                        })}
                      </span>
                      {snapshot?.sources.save.available && (
                        <span>
                          Level.sav {fmtTimeShort(snapshot.sources.save.levelSavMtime)}
                          {snapshot.sources.save.cached ? ` (${t("快取")})` : ""}
                        </span>
                      )}
                      {snapshot?.sources.paldefender.active && (
                        <span className="font-semibold text-grass">PalDefender REST</span>
                      )}
                    </div>

                    {bridge.supported && (
                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-dashed border-line pt-2.5">
                        {!bridge.installed ? (
                          <button
                            type="button"
                            className={`${btn} inline-flex items-center gap-1.5 !px-3 !py-1 text-xs`}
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
                              className={`${btnGhost} inline-flex items-center gap-1 !px-2.5 !py-1 text-xs ${
                                bridge.enabled ? "" : "border-grass/50 text-grass"
                              }`}
                              onClick={() => void toggleBridgeEnabled()}
                              disabled={bridgeBusy}
                            >
                              <FiPower className="size-3" />
                              {bridge.enabled ? t("停用") : t("啟用")}
                            </button>
                            <button
                              type="button"
                              className={`${btnGhost} inline-flex items-center gap-1 !px-2.5 !py-1 text-xs`}
                              onClick={() => void installBridge()}
                              disabled={bridgeBusy}
                              title={t("重新寫入最新版 PalMonitorBridge Lua 腳本")}
                            >
                              <FiDownload className="size-3" />
                              {bridgeBusy ? t("處理中…") : t("更新")}
                            </button>
                            <button
                              type="button"
                              className={`${btnDanger} inline-flex items-center gap-1 !px-2.5 !py-1 text-xs`}
                              onClick={() => void uninstallBridge()}
                              disabled={bridgeBusy}
                              title={t("移除 PalMonitorBridge 模組")}
                            >
                              <FiTrash2 className="size-3" />
                              {t("移除")}
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Compact Refresh Pill Controls */}
            <button
              type="button"
              onClick={() => setAutoRefresh((v) => !v)}
              title={autoRefresh ? t("每 5 秒自動重新整理監控台資料") : t("自動更新已暫停")}
              className={`inline-flex h-8 items-center gap-1 rounded-full px-2.5 text-xs font-semibold tabular-nums transition focus-visible:outline-2 focus-visible:outline-pal ${
                autoRefresh
                  ? "bg-pal/14 text-pal"
                  : "bg-card-soft text-ink-muted hover:text-ink"
              }`}
            >
              {autoRefresh ? <FiPlay className="size-3" /> : <FiPause className="size-3" />}
              <span>5s</span>
            </button>
            <button
              type="button"
              onClick={() => void fetchSnapshot(false, false)}
              disabled={refreshing}
              title={t("重新整理")}
              aria-label={t("重新整理")}
              className="grid size-8 place-items-center rounded-full bg-card-soft text-ink-muted transition hover:bg-line hover:text-pal disabled:opacity-50"
            >
              <FiRefreshCw className={`size-3.5 ${refreshing ? "animate-spin" : ""}`} />
            </button>
            <button
              type="button"
              onClick={() => void fetchSnapshot(true, false)}
              disabled={refreshing}
              title={t("強制重新解析 Level.sav 存檔以更新儲物箱與設施資料")}
              aria-label={t("重讀存檔")}
              className="grid size-8 place-items-center rounded-full bg-card-soft text-ink-muted transition hover:bg-line hover:text-pal disabled:opacity-50"
            >
              <FiLayers className="size-3.5" />
            </button>
          </div>
        </div>

        {/* 6 Independent KPI Stat Cards (.stats) */}
        {camp && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <button
              type="button"
              onClick={jumpToWorkers}
              className="flex flex-col items-start rounded-[14px] border border-line/80 bg-card px-4 py-3 text-left shadow-(--shadow-cute) transition hover:border-pal/50 active:scale-[0.99]"
              title={t("點擊切換至帕魯監控視圖")}
            >
              <span className="text-xs font-medium text-ink-muted">{t("工作帕魯")}</span>
              <span className="mt-1 text-[22px] leading-tight font-bold text-ink tabular-nums">
                {camp.workerCount}
                {camp.maxWorkers !== null && (
                  <span className="ml-1 text-sm font-medium text-ink-muted">/ {camp.maxWorkers}</span>
                )}
              </span>
            </button>

            <button
              type="button"
              onClick={() => jumpToOpsTarget("crafting")}
              className="flex flex-col items-start rounded-[14px] border border-line/80 bg-card px-4 py-3 text-left shadow-(--shadow-cute) transition hover:border-pal/50 active:scale-[0.99]"
            >
              <span className="text-xs font-medium text-ink-muted">{t("生產中")}</span>
              <span className="mt-1 text-[22px] leading-tight font-bold text-grass tabular-nums">
                {producingCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => jumpToOpsTarget("gathering")}
              className="flex flex-col items-start rounded-[14px] border border-line/80 bg-card px-4 py-3 text-left shadow-(--shadow-cute) transition hover:border-sun/60 active:scale-[0.99]"
            >
              <span className="text-xs font-medium text-ink-muted">{t("滿倉")}</span>
              <span
                className={`mt-1 text-[22px] leading-tight font-bold tabular-nums ${
                  fullGatheringCount > 0 ? "text-sun-text" : "text-ink"
                }`}
              >
                {fullGatheringCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => jumpToOpsTarget("feed")}
              className="flex flex-col items-start rounded-[14px] border border-line/80 bg-card px-4 py-3 text-left shadow-(--shadow-cute) transition hover:border-pal/50 active:scale-[0.99]"
              title={`${t("飼料箱")} (${camp.logistics.feedBoxes.length})`}
            >
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted">
                <ItemThumb ent={topFoodEnt} label={t("飼料")} size="size-4.5" />
                {t("飼料")}
              </span>
              <span
                className={`mt-1 text-[22px] leading-tight font-bold tabular-nums ${
                  feedEmpty ? "text-berry" : feedLow ? "text-sun-text" : "text-ink"
                }`}
              >
                {camp.logistics.totalFoodCount.toLocaleString()}
              </span>
            </button>

            <button
              type="button"
              onClick={() => jumpToOpsTarget("med")}
              className="flex flex-col items-start rounded-[14px] border border-line/80 bg-card px-4 py-3 text-left shadow-(--shadow-cute) transition hover:border-pal/50 active:scale-[0.99]"
              title={
                camp.logistics.hasMedicineBox
                  ? `${t("醫藥箱")}：${camp.logistics.medicineTotalCount}`
                  : t("據點尚未建造醫藥箱")
              }
            >
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted">
                <ItemThumb ent={topMedEnt} label={t("藥品")} size="size-4.5" />
                {t("藥品")}
              </span>
              <span
                className={`mt-1 text-[22px] leading-tight font-bold tabular-nums ${
                  medEmpty ? "text-berry" : "text-ink"
                }`}
              >
                {camp.logistics.medicineTotalCount.toLocaleString()}
              </span>
            </button>

            <button
              type="button"
              onClick={() => jumpToOpsTarget("power")}
              className="flex flex-col items-start rounded-[14px] border border-line/80 bg-card px-4 py-3 text-left shadow-(--shadow-cute) transition hover:border-pal/50 active:scale-[0.99]"
              title={t("電力系統")}
            >
              <span className="text-xs font-medium text-ink-muted">{t("電力")}</span>
              <span
                className={`mt-1 text-[22px] leading-tight font-bold tabular-nums ${
                  powerPct === null
                    ? "text-ink-muted"
                    : powerPct < 20
                      ? "text-berry"
                      : powerPct < 50
                        ? "text-sun-text"
                        : "text-grass"
                }`}
              >
                {powerPct !== null ? `${Math.round(powerPct)}%` : "—"}
              </span>
            </button>
          </div>
        )}

        {/* Conditional Single-Line Alert Capsule Chips */}
        {camp && visibleAlerts.length > 0 && (
          <AlertStrip
            alerts={visibleAlerts}
            onAlertClick={handleAlertClick}
            stuckCount={workerCounts.stuck}
            canWrite={canWrite}
            recallingAll={actionBusy === "recall-all-stuck"}
            onRecallAllStuck={() => void onRecallAllStuck()}
          />
        )}
      </div>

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
              Section B: High-Density Worker Pals Monitor (Coverage Strip + Table / 12-Col Matrix / Compact Cards)
             ════════════════════════════════════════════════════════════════ */}
          {showWorkers && (
            <section
              ref={workersRef}
              data-monitor-anchor="workers"
              className={`${surfaceCard} overflow-hidden ${highlightAnchor === "workers" ? "console-flash" : ""}`}
            >
              {/* Tight Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="inline-flex items-center gap-2 text-sm font-bold text-ink">
                    <FiUsers className="size-4 text-pal" />
                    {t("據點工作帕魯")}
                    <span className="rounded-full bg-card-soft px-2 py-0.5 text-[11px] font-semibold text-ink-muted tabular-nums">
                      {filteredWorkers.length}/{workerCounts.total}
                    </span>
                  </h3>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        { id: "all", label: "全部", count: workerCounts.total },
                        { id: "attention", label: "生病 / 低 SAN", count: workerCounts.attention },
                        { id: "stuck", label: "卡點", count: workerCounts.stuck },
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
                          className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-pal ${
                            active
                              ? "bg-pal text-white"
                              : "bg-card-soft text-ink-muted hover:bg-line hover:text-ink"
                          }`}
                        >
                          {t(f.label)}
                          {f.count > 0 && (
                            <span
                              className={`rounded-full px-1.5 text-[10px] tabular-nums ${
                                active
                                  ? "bg-white/25 text-white"
                                  : warnCount
                                    ? "bg-berry/15 text-berry"
                                    : "bg-card text-ink-muted"
                              }`}
                            >
                              {f.count}
                            </span>
                          )}
                        </button>
                      );
                    })}

                    {suitabilityFilter && (
                      <button
                        type="button"
                        onClick={() => setSuitabilityFilter(null)}
                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold transition ${SUITABILITY_META[suitabilityFilter].activeCls}`}
                        title={t("點擊清除工種篩選")}
                      >
                        {SUITABILITY_META[suitabilityFilter].icon("size-3")}
                        {t(SUITABILITY_META[suitabilityFilter].label)}
                        <FiX className="size-3" />
                      </button>
                    )}

                    {workerCounts.stuck > 0 && (
                      <button
                        type="button"
                        disabled={!canWrite || actionBusy !== null}
                        onClick={() => void onRecallAllStuck()}
                        title={
                          canWrite
                            ? t("依序召回全部卡點帕魯並重置位置（純原版）")
                            : t("需啟用 PalMonitorBridge 才能召回卡點帕魯")
                        }
                        className="inline-flex items-center gap-1 rounded-md border border-berry/45 bg-berry/10 px-2 py-0.5 text-[11px] font-bold text-berry transition hover:bg-berry/18 disabled:opacity-45"
                      >
                        <FiRotateCcw className={`size-3 ${actionBusy === "recall-all-stuck" ? "animate-spin" : ""}`} />
                        {actionBusy === "recall-all-stuck"
                          ? t("召回中…")
                          : t("一鍵召回全部卡點 ({n})", { n: workerCounts.stuck })}
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {/* Schedule Presets Control */}
                  <div className="flex flex-wrap items-center gap-1 rounded-lg border border-line bg-card-soft/65 px-1.5 py-0.5">
                    {savingPreset ? (
                      <>
                        <input
                          value={presetNameInput}
                          onChange={(e) => setPresetNameInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") onSaveCurrentPreset();
                            if (e.key === "Escape") setSavingPreset(false);
                          }}
                          placeholder={t("預設名稱（如：挖礦全力）")}
                          className="h-6 w-32 rounded border border-line bg-card px-2 text-[11px] text-ink outline-none focus:border-pal"
                          autoFocus
                        />
                        <button
                          type="button"
                          disabled={!presetNameInput.trim()}
                          onClick={onSaveCurrentPreset}
                          className="rounded bg-pal px-2 py-0.5 text-[11px] font-bold text-white disabled:opacity-40"
                        >
                          {t("儲存")}
                        </button>
                        <button
                          type="button"
                          onClick={() => setSavingPreset(false)}
                          className="rounded p-0.5 text-ink-muted hover:text-ink"
                          aria-label={t("取消")}
                        >
                          <FiX className="size-3" />
                        </button>
                      </>
                    ) : (
                      <>
                        {presets.length > 0 && (
                          <>
                            <select
                              value={selectedPresetId}
                              onChange={(e) => setSelectedPresetId(e.target.value)}
                              aria-label={t("選擇排班預設")}
                              className="h-6 max-w-[120px] cursor-pointer rounded border border-line bg-card px-1.5 text-[11px] font-semibold text-ink outline-none focus:border-pal"
                            >
                              {presets.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.name}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              disabled={!canWrite || !selectedPresetId || actionBusy !== null}
                              onClick={onApplySelectedPreset}
                              title={t("透過批次工種 IPC 一鍵套用此排班預設")}
                              className="rounded border border-pal/40 bg-pal/12 px-1.5 py-0.5 text-[11px] font-bold text-pal transition hover:bg-pal hover:text-white disabled:opacity-45"
                            >
                              {t("套用")}
                            </button>
                            <button
                              type="button"
                              disabled={!selectedPresetId}
                              onClick={onDeleteSelectedPreset}
                              title={t("刪除此排班預設")}
                              className="rounded p-0.5 text-ink-muted transition hover:text-berry disabled:opacity-40"
                              aria-label={t("刪除預設")}
                            >
                              <FiTrash2 className="size-3" />
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => setSavingPreset(true)}
                          title={t("將目前全基地工種開關儲存為命名預設（存於本機瀏覽器）")}
                          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-semibold text-ink-muted transition hover:bg-card hover:text-ink"
                        >
                          <FiSave className="size-3" />
                          {t("排班預設")}
                        </button>
                      </>
                    )}
                  </div>
                  <div className="relative w-40 sm:w-48">
                    <FiSearch className="pointer-events-none absolute top-1/2 left-2.5 size-3 -translate-y-1/2 text-ink-muted" />
                    <input
                      className="h-7 w-full rounded-lg border border-line bg-card-soft pr-6 pl-7 text-xs text-ink outline-none transition placeholder:text-ink-muted/75 focus:border-pal focus:bg-card"
                      value={workerSearch}
                      onChange={(e) => setWorkerSearch(e.target.value)}
                      placeholder={t("搜尋帕魯、動作、詞條…")}
                    />
                    {workerSearch && (
                      <button
                        type="button"
                        onClick={() => setWorkerSearch("")}
                        className="absolute top-1/2 right-2 -translate-y-1/2 text-ink-muted hover:text-ink"
                        aria-label={t("清除搜尋")}
                      >
                        <FiX className="size-3" />
                      </button>
                    )}
                  </div>

                  {/* 3-Mode Layout Toggle: Compact Table (Default) / 12-Col Matrix / Compact 3-Col Cards */}
                  <div
                    className="inline-flex rounded-full bg-card-soft p-0.5 text-xs font-semibold"
                    role="group"
                    aria-label={t("顯示模式")}
                  >
                    {(
                      [
                        { id: "table", label: t("表格"), icon: <FiList className="size-3" /> },
                        { id: "matrix", label: t("12列矩陣"), icon: <FiGrid className="size-3" /> },
                        { id: "cards", label: t("精簡卡片"), icon: <FiLayout className="size-3" /> },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setViewMode(m.id)}
                        className={`inline-flex items-center gap-1 rounded-full px-3 py-1 transition focus-visible:outline-2 focus-visible:outline-pal ${
                          viewMode === m.id
                            ? "bg-card text-ink shadow-xs"
                            : "text-ink-muted hover:text-ink"
                        }`}
                      >
                        {m.icon}
                        <span>{m.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Workforce Coverage Strip (All 12 Work Suitabilities Summary — Click to Filter) */}
              <div className="grid grid-cols-4 gap-1 border-t border-line bg-card-soft/50 px-2.5 py-1.5 sm:grid-cols-6 lg:grid-cols-12">
                {workforceCoverage.map((item) => {
                  const meta = SUITABILITY_META[item.type];
                  const active = suitabilityFilter === item.type;
                  const empty = item.enabledCount === 0;
                  const titleText =
                    item.enabledCount > 0
                      ? item.disabledCount > 0
                        ? t("{name}：{n} 隻啟用（最高 Lv.{lv}），另有 {off} 隻已關閉；點擊篩選", {
                            name: t(meta.label),
                            n: item.enabledCount,
                            lv: item.maxEnabledLevel,
                            off: item.disabledCount,
                          })
                        : t("{name}：{n} 隻啟用（最高 Lv.{lv}）；點擊篩選", {
                            name: t(meta.label),
                            n: item.enabledCount,
                            lv: item.maxEnabledLevel,
                          })
                      : item.disabledCount > 0
                        ? t("{name}：0 隻啟用（{off} 隻已關閉）；點擊篩選", {
                            name: t(meta.label),
                            off: item.disabledCount,
                          })
                        : t("{name}：無可用帕魯", { name: t(meta.label) });
                  return (
                    <button
                      key={item.type}
                      type="button"
                      onClick={() =>
                        setSuitabilityFilter((cur) => (cur === item.type ? null : item.type))
                      }
                      title={titleText}
                      className={`flex flex-col items-center justify-center rounded-md border px-1 py-1 text-center transition focus-visible:outline-2 focus-visible:outline-pal ${
                        active
                          ? `${meta.activeCls} ring-1 ring-pal/50`
                          : empty
                            ? "border-transparent bg-card/50 text-ink-muted opacity-45 hover:opacity-80"
                            : "border-line bg-card text-ink hover:border-pal/50"
                      }`}
                    >
                      <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold leading-tight">
                        <span className={empty && !active ? "text-ink-muted" : active ? "" : meta.iconCls}>
                          {meta.icon("size-3")}
                        </span>
                        <span className="truncate">{suitPillLabel(item.type)}</span>
                      </span>
                      <span className="mt-0.5 font-mono text-[10px] leading-none font-bold tabular-nums">
                        {item.enabledCount > 0 ? (
                          <>
                            <span>{item.enabledCount}</span>
                            <span className="ml-0.5 text-[9px] font-medium opacity-75">
                              Lv{item.maxEnabledLevel}
                            </span>
                          </>
                        ) : item.disabledCount > 0 ? (
                          <span className="text-sun-text">0/{item.capableCount}</span>
                        ) : (
                          <span>0</span>
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Worker List Content */}
              {filteredWorkers.length === 0 ? (
                <div className="border-t border-line/70 p-4">
                  <EmptyState compact icon={<FiUsers />}>
                    {workerCounts.total === 0
                      ? t("這個據點目前沒有派駐工作帕魯。")
                      : t("沒有符合篩選條件的工作帕魯。")}
                  </EmptyState>
                </div>
              ) : viewMode === "table" ? (
                <WorkerCompactTable
                  workers={filteredWorkers}
                  gameData={gameData}
                  assignableFacilities={assignableFacilities}
                  facilityStatusMap={facilityStatusMap}
                  canWrite={canWrite}
                  campHibernated={campHibernated}
                  actionBusy={actionBusy}
                  cardError={cardError}
                  selectedMapPalId={selectedMapPalId}
                  sortKey={sortKey}
                  sortDir={sortDir}
                  onSort={toggleSort}
                  onToggleSuitability={onToggleSuitability}
                  onAssignFacility={onAssignFacility}
                  onRecall={onRecallPal}
                  onLocateOnMap={handleLocateOnMap}
                />
              ) : viewMode === "matrix" ? (
                <WorkerMatrixTable
                  workers={filteredWorkers}
                  allCampWorkers={workers}
                  gameData={gameData}
                  assignableFacilities={assignableFacilities}
                  facilityStatusMap={facilityStatusMap}
                  canWrite={canWrite}
                  campHibernated={campHibernated}
                  actionBusy={actionBusy}
                  cardError={cardError}
                  selectedMapPalId={selectedMapPalId}
                  sortKey={sortKey}
                  sortDir={sortDir}
                  onSort={toggleSort}
                  onToggleSuitability={onToggleSuitability}
                  onToggleSuitabilityColumn={onToggleSuitabilityColumn}
                  onAssignFacility={onAssignFacility}
                  onRecall={onRecallPal}
                  onLocateOnMap={handleLocateOnMap}
                />
              ) : (
                <div className="grid grid-cols-1 gap-2.5 border-t border-line/70 p-3 md:grid-cols-2 xl:grid-cols-3">
                  {filteredWorkers.map((pal) => (
                    <CompactWorkerCard
                      key={pal.instanceId}
                      pal={pal}
                      gameData={gameData}
                      assignableFacilities={assignableFacilities}
                      facilityStatusMap={facilityStatusMap}
                      canWrite={canWrite}
                      campHibernated={campHibernated}
                      actionBusy={actionBusy}
                      inlineError={cardError?.palId === pal.instanceId ? cardError.message : null}
                      highlighted={selectedMapPalId === pal.instanceId}
                      onToggleSuitability={onToggleSuitability}
                      onAssignFacility={onAssignFacility}
                      onRecall={onRecallPal}
                      onLocateOnMap={() => handleLocateOnMap(pal.instanceId)}
                    />
                  ))}
                </div>
              )}
            </section>
          )}

          {/* ════════════════════════════════════════════════════════════════
              Section C & D: Compact Production, Logistics & 2D Live Map
             ════════════════════════════════════════════════════════════════ */}
          {showOps && (
            <div ref={opsRef} className="flex scroll-mt-16 flex-col gap-2.5">
              {/* Production Sites & Crafting Stations — High-Density Compact Lists */}
              <ProductionFacilitiesPair
                camp={camp}
                workers={workers}
                workerById={workerById}
                gameData={gameData}
                itemLowerMap={itemLowerMap}
                highlightAnchor={highlightAnchor}
                canWrite={canWrite}
                actionBusy={actionBusy}
                onlinePlayerCount={onlinePlayers.length}
                onCollectToWarehouse={onCollectProductionToWarehouse}
                onCollectToPlayer={onCollectProductionToPlayer}
              />

              {/* Bottom 2-Column Layout: Left Compact Logistics & Systems, Right Dedicated 2D Map */}
              <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1.12fr)_minmax(0,0.88fr)]">
                <CompactLogisticsAndFacilitiesCard
                  camp={camp}
                  workerById={workerById}
                  gameData={gameData}
                  itemLowerMap={itemLowerMap}
                  highlightAnchor={highlightAnchor}
                  canWrite={canWrite}
                  onOpenRestock={setRestockTarget}
                />
                <div ref={mapRef} className="scroll-mt-16">
                  <BaseCampMapCard
                    camp={camp}
                    campHibernated={campHibernated}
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
                </div>
              </div>
            </div>
          )}

          {/* ════════════════════════════════════════════════════════════════
              Section E: Compact Warehouse Chest Search
             ════════════════════════════════════════════════════════════════ */}
          {showWarehouse && (
            <section ref={warehouseRef} className={`${surfaceCard} flex scroll-mt-16 flex-col gap-3.5 p-5`}>
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex min-w-0 flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                  <h3 className="inline-flex shrink-0 items-center gap-2 text-sm font-bold text-ink">
                    <FiBox className="size-4 text-pal" />
                    {t("據點倉庫檢索")}
                  </h3>
                  <span className="text-xs font-medium text-ink-muted tabular-nums">
                    {t("{chests} 個儲物箱 · {kinds} 種物品 · 共 {items} 件 · 格位 {used}/{total}", {
                      chests: camp.warehouse.chestCount,
                      kinds: camp.warehouse.uniqueItemKinds,
                      items: camp.warehouse.totalItems.toLocaleString(),
                      used: camp.warehouse.usedSlots,
                      total: camp.warehouse.totalSlots,
                    })}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={!canWrite}
                    onClick={() => setInventoryDrawerOpen(true)}
                    title={
                      canWrite
                        ? t("開啟線上玩家背包並一鍵 Quick Stack 歸檔至此據點倉庫")
                        : t("需啟用 PalMonitorBridge v1.1.0 才能操作玩家背包")
                    }
                    className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-pal px-3.5 text-xs font-semibold text-white transition hover:bg-pal-strong disabled:opacity-45"
                  >
                    <FiLayers className="size-3.5 shrink-0" />
                    {t("從背包存庫 / Quick Stack")}
                    {onlinePlayers.length > 0 && (
                      <span className="rounded-full bg-white/25 px-1.5 text-[10px] text-white tabular-nums">
                        {onlinePlayers.length}
                      </span>
                    )}
                  </button>

                  {camp.warehouse.guildChest && (
                    <div className="inline-flex h-8 shrink-0 items-center rounded-full bg-card-soft p-0.5 text-xs font-semibold">
                      <button
                        type="button"
                        onClick={() => setWarehouseScope("chests")}
                        className={`h-full whitespace-nowrap rounded-full px-3 transition ${
                          warehouseScope === "chests"
                            ? "bg-card text-ink shadow-xs"
                            : "text-ink-muted hover:text-ink"
                        }`}
                      >
                        {t("據點儲物箱")}
                      </button>
                      <button
                        type="button"
                        onClick={() => setWarehouseScope("guild")}
                        className={`h-full whitespace-nowrap rounded-full px-3 transition ${
                          warehouseScope === "guild"
                            ? "bg-card text-ink shadow-xs"
                            : "text-ink-muted hover:text-ink"
                        }`}
                      >
                        {t("公會箱")} ({camp.warehouse.guildChest.totalItems.toLocaleString()})
                      </button>
                    </div>
                  )}

                  <div className="relative w-48 max-w-full shrink-0">
                    <FiSearch className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-ink-muted" />
                    <input
                      className="h-8 w-full rounded-full border border-line bg-card-soft/70 pr-3 pl-8 text-xs text-ink outline-none transition placeholder:text-ink-muted/75 focus:border-pal focus:bg-card"
                      value={warehouseSearch}
                      onChange={(e) => setWarehouseSearch(e.target.value)}
                      placeholder={t("搜尋倉庫物品名稱或 ID…")}
                    />
                  </div>

                  <div className="w-36 shrink-0">
                    <Select
                      className="!h-8 !rounded-full !py-0 !text-xs"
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
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                  {warehouseItems.map((it) => {
                    const ent = findItem(gameData, itemLowerMap, it.itemId);
                    const label = ent ? displayName(ent) : it.itemId;
                    return (
                      <div
                        key={it.itemId}
                        title={`${label} (${it.itemId})`}
                        className="group flex items-center gap-2.5 rounded-xl border border-line/80 bg-card-soft/35 px-3 py-2.5 transition hover:border-pal/50 hover:bg-card-soft/60"
                      >
                        <ItemThumb ent={ent} label={label} size="size-9" />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1.5">
                            <p className="min-w-0 flex-1 truncate text-[13px] font-semibold leading-tight text-ink">
                              {label}
                            </p>
                            {warehouseScope === "chests" && (
                              <span className="shrink-0 whitespace-nowrap rounded-full bg-card px-2 py-0.5 text-[10px] font-semibold text-ink-muted tabular-nums">
                                {t("{n} 箱", { n: it.chestCount })}
                              </span>
                            )}
                          </div>
                          <div className="mt-1.5 flex items-center justify-between gap-1.5">
                            <span className="truncate text-xs font-bold text-pal tabular-nums">
                              ×{it.totalCount.toLocaleString()}
                            </span>
                            <button
                              type="button"
                              disabled={!canWrite}
                              onClick={() => setTakeItem(it)}
                              title={
                                canWrite
                                  ? t("拿進在線玩家背包（原子搬運）")
                                  : t("需啟用 PalMonitorBridge 才能取物")
                              }
                              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-card-soft px-2.5 py-0.5 text-[11px] font-semibold text-ink transition hover:bg-pal hover:text-white disabled:opacity-40"
                            >
                              <FiArrowDown className="size-2.5 shrink-0" />
                              {t("拿進背包")}
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* v1.1.0 Logistics & Inventory Modals / Drawers */}
          {takeItem && (
            <WarehouseTakeModal
              api={client}
              instanceId={instanceId}
              camp={camp}
              item={takeItem}
              scope={warehouseScope}
              onlinePlayers={onlinePlayers}
              gameData={gameData}
              itemLowerMap={itemLowerMap}
              onClose={() => setTakeItem(null)}
              onSuccess={(msg) => {
                flashNotice(msg);
                void fetchSnapshot(false, true);
              }}
            />
          )}
          {inventoryDrawerOpen && (
            <PlayerInventoryDrawer
              api={client}
              instanceId={instanceId}
              camp={camp}
              onlinePlayers={onlinePlayers}
              gameData={gameData}
              itemLowerMap={itemLowerMap}
              onClose={() => setInventoryDrawerOpen(false)}
              onSuccess={(msg) => {
                flashNotice(msg);
                void fetchSnapshot(false, true);
              }}
            />
          )}
          {restockTarget && (
            <RestockContainerModal
              api={client}
              instanceId={instanceId}
              camp={camp}
              target={restockTarget}
              gameData={gameData}
              itemLowerMap={itemLowerMap}
              onClose={() => setRestockTarget(null)}
              onSuccess={(msg) => {
                flashNotice(msg);
                void fetchSnapshot(false, true);
              }}
            />
          )}
          {collectPlayerSite && (
            <CollectToPlayerModal
              api={client}
              instanceId={instanceId}
              camp={camp}
              site={collectPlayerSite}
              siteLabel={localizeFacilityName(collectPlayerSite.mapObjectId)}
              onlinePlayers={onlinePlayers}
              onClose={() => setCollectPlayerSite(null)}
              onSuccess={(msg) => {
                flashNotice(msg);
                void fetchSnapshot(false, true);
              }}
            />
          )}
        </>
      )}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   View 1: High-Density Compact Table View (Default — fits 12–15 Pals per screen)
   ═══════════════════════════════════════════════════════════════════════════ */

function SortHeadButton({
  active,
  dir,
  onClick,
  children,
  title,
  className = "",
}: {
  active: boolean;
  dir: "asc" | "desc";
  onClick: () => void;
  children: ReactNode;
  title?: string;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className={`inline-flex items-center gap-0.5 font-extrabold transition hover:text-ink ${
        active ? "text-pal" : "text-ink-muted"
      } ${className}`}
    >
      {children}
      {active && (dir === "asc" ? <FiArrowUp className="size-2.5" /> : <FiArrowDown className="size-2.5" />)}
    </button>
  );
}

function WorkerCompactTable({
  workers,
  gameData,
  assignableFacilities,
  facilityStatusMap,
  canWrite,
  campHibernated,
  actionBusy,
  cardError,
  selectedMapPalId,
  sortKey,
  sortDir,
  onSort,
  onToggleSuitability,
  onAssignFacility,
  onRecall,
  onLocateOnMap,
}: {
  workers: MonitorWorkerPal[];
  gameData: GameData | null;
  assignableFacilities: MonitorFacility[];
  facilityStatusMap: Map<string, string>;
  canWrite: boolean;
  campHibernated: boolean;
  actionBusy: string | null;
  cardError: { palId: string; message: string } | null;
  selectedMapPalId: string | null;
  sortKey: WorkerSortKey;
  sortDir: "asc" | "desc";
  onSort: (key: WorkerSortKey, defaultDir?: "asc" | "desc") => void;
  onToggleSuitability: (pal: MonitorWorkerPal, type: WorkSuitabilityType, next: boolean) => void;
  onAssignFacility: (pal: MonitorWorkerPal, facilityId: string | null) => void;
  onRecall: (pal: MonitorWorkerPal) => void;
  onLocateOnMap: (palId: string) => void;
}) {
  return (
    <div className="monitor-scroll overflow-x-auto border-t border-line/70">
      <table className="w-full min-w-[960px] border-collapse text-left">
        <thead className="sticky top-0 z-10 border-b border-line bg-card-soft/95 text-[11px] font-extrabold text-ink-muted backdrop-blur-xs">
          <tr>
            <th className="w-[26%] min-w-[250px] py-1 pr-2 pl-3.5">
              <div className="flex items-center gap-2">
                <SortHeadButton
                  active={sortKey === "level"}
                  dir={sortDir}
                  onClick={() => onSort("level", "desc")}
                  title={t("依等級排序")}
                >
                  {t("帕魯")}
                </SortHeadButton>
                <span className="text-line">/</span>
                <SortHeadButton
                  active={sortKey === "craftSpeed"}
                  dir={sortDir}
                  onClick={() => onSort("craftSpeed", "desc")}
                  title={t("依工作速度排序")}
                >
                  {t("工速")}
                </SortHeadButton>
              </div>
            </th>
            <th className="w-[15%] min-w-[136px] px-2 py-1">
              <SortHeadButton
                active={sortKey === "status"}
                dir={sortDir}
                onClick={() => onSort("status", "asc")}
                title={t("依異常狀態優先排序")}
              >
                {t("狀態 / 動作")}
              </SortHeadButton>
            </th>
            <th className="w-[13%] min-w-[122px] px-2 py-1">
              <div className="flex items-center gap-1.5">
                <SortHeadButton
                  active={sortKey === "san"}
                  dir={sortDir}
                  onClick={() => onSort("san", "asc")}
                  title={t("依 SAN 由低到高排序")}
                >
                  SAN
                </SortHeadButton>
                <span className="text-line">/</span>
                <SortHeadButton
                  active={sortKey === "stomach"}
                  dir={sortDir}
                  onClick={() => onSort("stomach", "asc")}
                  title={t("依飽食度由低到高排序")}
                >
                  {t("飽食")}
                </SortHeadButton>
              </div>
            </th>
            <th className="w-[24%] min-w-[215px] px-2 py-1">
              {t("工種開關（點擊切換）")}
            </th>
            <th className="w-[22%] min-w-[220px] py-1 pr-3.5 pl-2">
              {t("固定指派 & 操作")}
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-dashed divide-line">
          {workers.map((pal) => (
            <WorkerTableRow
              key={pal.instanceId}
              pal={pal}
              gameData={gameData}
              assignableFacilities={assignableFacilities}
              facilityStatusMap={facilityStatusMap}
              canWrite={canWrite}
              campHibernated={campHibernated}
              actionBusy={actionBusy}
              inlineError={cardError?.palId === pal.instanceId ? cardError.message : null}
              highlighted={selectedMapPalId === pal.instanceId}
              onToggleSuitability={onToggleSuitability}
              onAssignFacility={onAssignFacility}
              onRecall={onRecall}
              onLocateOnMap={() => onLocateOnMap(pal.instanceId)}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function WorkerTableRow({
  pal,
  gameData,
  assignableFacilities,
  facilityStatusMap,
  canWrite,
  campHibernated,
  actionBusy,
  inlineError,
  highlighted,
  onToggleSuitability,
  onAssignFacility,
  onRecall,
  onLocateOnMap,
}: {
  pal: MonitorWorkerPal;
  gameData: GameData | null;
  assignableFacilities: MonitorFacility[];
  facilityStatusMap: Map<string, string>;
  canWrite: boolean;
  campHibernated: boolean;
  actionBusy: string | null;
  inlineError: string | null;
  highlighted: boolean;
  onToggleSuitability: (pal: MonitorWorkerPal, type: WorkSuitabilityType, next: boolean) => void;
  onAssignFacility: (pal: MonitorWorkerPal, facilityId: string | null) => void;
  onRecall: (pal: MonitorWorkerPal) => void;
  onLocateOnMap: () => void;
}) {
  const hit = findCharacter(gameData, pal.characterId);
  const speciesName = hit ? displayName(hit.entity) : pal.characterId;
  const displayTitle =
    pal.nickname && pal.nickname !== speciesName ? pal.nickname : speciesName;

  const effAction = resolveEffectiveAction(pal, campHibernated);
  const actionMeta = ACTION_META[effAction.category] ?? ACTION_META.unknown;
  const actionText = formatActionLabel(effAction.category, effAction.targetFacilityType);
  const isStuck = !!(pal.position?.stuckSuspected || pal.position?.outOfBounds);
  const isLowSan = pal.san !== null && pal.san < 50;
  const isCriticalSan = pal.san !== null && pal.san < 30;
  const stomachPct = getStomachPct(pal);
  const sanVal = pal.san !== null ? Math.round(pal.san) : null;
  const sanPct = pal.san !== null ? Math.round((pal.san / (pal.maxSan || 100)) * 100) : null;

  const normalizedSuits = useMemo(() => normalizeSuitabilities(pal), [pal]);
  const activeSuits = useMemo(
    () => normalizedSuits.filter((s) => s.level > 0),
    [normalizedSuits],
  );
  const ownedSuitSet = useMemo(
    () => new Set(activeSuits.map((s) => s.type)),
    [activeSuits],
  );

  const rowBg = highlighted
    ? "bg-pal/10"
    : pal.sickness || isStuck || isCriticalSan
      ? "bg-berry/[0.045] hover:bg-berry/[0.08]"
      : "bg-card hover:bg-card-soft/35";

  return (
    <>
      <tr className={`transition-colors ${rowBg}`}>
        {/* Column 1: Pal Identity + Stats + Passives */}
        <td className="py-1 pr-2 pl-3.5 align-middle">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onLocateOnMap}
              title={t("在 2D 據點地圖中標示此帕魯")}
              className="relative shrink-0 rounded-full transition hover:scale-105"
            >
              <PalAvatar
                iconUrl={hit?.iconUrl}
                name={speciesName}
                size="size-7"
                className={
                  pal.sickness || isStuck
                    ? "ring-berry"
                    : isLowSan
                      ? "ring-sun"
                      : "ring-card"
                }
              />
              {pal.isBoss && (
                <span
                  className="absolute -right-0.5 -bottom-0.5 rounded-full bg-berry px-1 text-[7px] font-black leading-tight text-white"
                  title="BOSS"
                >
                  B
                </span>
              )}
              {!pal.isBoss && pal.isLucky && (
                <span
                  className="absolute -right-0.5 -bottom-0.5 rounded-full bg-sun px-1 text-[8px] font-black leading-tight text-white"
                  title={t("幸運")}
                >
                  ★
                </span>
              )}
            </button>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1 leading-tight">
                <span
                  className="max-w-[116px] truncate text-[13px] font-extrabold text-ink"
                  title={
                    pal.nickname && pal.nickname !== speciesName
                      ? `${pal.nickname} (${speciesName})`
                      : speciesName
                  }
                >
                  {displayTitle}
                </span>
                <span className="shrink-0 font-mono text-[10px] font-bold text-ink-muted tabular-nums">
                  Lv.{pal.level}
                </span>
                {pal.gender === "male" && (
                  <span className="shrink-0 text-[11px] font-extrabold text-sky-500" title={t("公")}>
                    ♂
                  </span>
                )}
                {pal.gender === "female" && (
                  <span className="shrink-0 text-[11px] font-extrabold text-rose-400" title={t("母")}>
                    ♀
                  </span>
                )}
                {pal.rank > 1 && (
                  <span
                    className="shrink-0 rounded bg-sun/15 px-1 font-mono text-[10px] font-extrabold text-sun-text tabular-nums"
                    title={t("濃縮星級")}
                  >
                    ★{pal.rank - 1}
                  </span>
                )}
                {pal.friendshipRank !== null && (
                  <span
                    className="inline-flex shrink-0 items-center gap-0.5 font-mono text-[10px] font-bold text-rose-400 tabular-nums"
                    title={t("親密度等級")}
                  >
                    <FiHeart className="size-2.5" />
                    {pal.friendshipRank}
                  </span>
                )}
                {pal.craftSpeed != null && (
                  <span
                    className="inline-flex shrink-0 items-center gap-0.5 rounded bg-pal/10 px-1 font-mono text-[10px] font-extrabold text-pal tabular-nums"
                    title={
                      pal.craftSpeedSoulRank && pal.craftSpeedSoulRank > 0
                        ? `${t("工速")} ${Math.round(pal.craftSpeed)}（${t("帕魯之魂")} +${pal.craftSpeedSoulRank * 3}%）`
                        : `${t("工速")} ${Math.round(pal.craftSpeed)}`
                    }
                  >
                    <FiZap className="size-2.5" />
                    {Math.round(pal.craftSpeed)}
                  </span>
                )}
              </div>

              {pal.passives.length > 0 && (
                <div className="mt-0.5 flex flex-wrap gap-1">
                  {pal.passives.map((pid) => {
                    const p = gameData?.passiveById.get(pid);
                    const rank = p?.rank ?? 1;
                    return (
                      <span
                        key={pid}
                        className={`rounded-md border px-1 py-0 text-[10px] font-bold leading-snug ${passiveChipClass(rank)}`}
                        title={passiveTooltip(pid, p)}
                      >
                        {p ? displayName(p) : pid}
                      </span>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </td>

        {/* Column 2: Status / Action + Sickness / Stuck Alert Pills */}
        <td className="px-2 py-1 align-middle">
          <div className="flex flex-col items-start gap-1">
            <span
              className={`inline-flex max-w-full items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-extrabold leading-tight ${actionMeta.cls}`}
              title={pal.action.raw ?? undefined}
            >
              <span className="shrink-0">{actionMeta.icon}</span>
              <span className="shrink-0">{actionText.primary}</span>
              {actionText.facility && (
                <span className="max-w-[92px] truncate font-bold opacity-85">
                  · {actionText.facility}
                </span>
              )}
            </span>

            {(pal.sickness || isStuck || (pal.hungerType && HUNGER_LABELS[pal.hungerType])) && (
              <div className="flex flex-wrap items-center gap-1">
                {pal.sickness && (
                  <span className="inline-flex items-center gap-0.5 rounded-full border border-berry/45 bg-berry/14 px-1.5 py-0 text-[10px] font-extrabold text-berry">
                    <GiMedicines className="size-2.5 shrink-0" />
                    {localizeSickness(pal.sickness)}
                  </span>
                )}
                {pal.hungerType && HUNGER_LABELS[pal.hungerType] && (
                  <span className="inline-flex items-center gap-0.5 rounded-full border border-sun/50 bg-sun/15 px-1.5 py-0 text-[10px] font-extrabold text-sun-text">
                    <GiMeal className="size-2.5 shrink-0" />
                    {t(HUNGER_LABELS[pal.hungerType])}
                  </span>
                )}
                {isStuck && (
                  <span className="inline-flex items-center gap-0.5 rounded-full border border-berry/45 bg-berry/14 px-1.5 py-0 text-[10px] font-extrabold text-berry">
                    <FiAlertTriangle className="size-2.5 shrink-0" />
                    {pal.position?.outOfBounds ? t("跑出範圍") : t("卡點")}
                  </span>
                )}
              </div>
            )}
          </div>
        </td>

        {/* Column 3: Compact 2-Line Vitals (SAN + Stomach) */}
        <td className="px-2 py-1 align-middle" title={vitalsTooltip(pal)}>
          <div className="flex flex-col gap-1">
            <MiniVitalRow
              label="SAN"
              valueText={sanVal !== null ? String(sanVal) : "—"}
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
            <MiniVitalRow
              label={t("飽食")}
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
        </td>

        {/* Column 4: Inline Clickable Work Suitability Pills (Zero Wasted Label Rows) */}
        <td className="px-2 py-1 align-middle">
          <div className="flex flex-wrap gap-1">
            {activeSuits.map((entry) => {
              const meta = SUITABILITY_META[entry.type];
              const busy = actionBusy === `suit:${pal.instanceId}:${entry.type}`;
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
                  className={`inline-flex min-h-[24px] items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold leading-none transition focus-visible:outline-2 focus-visible:outline-pal ${
                    entry.enabled
                      ? `${meta.activeCls} hover:brightness-95`
                      : "border-dashed border-ink-muted/35 bg-card-soft/70 text-ink-muted line-through opacity-65 hover:border-pal/60 hover:opacity-95"
                  } ${!canWrite ? "cursor-default" : "cursor-pointer active:scale-95"}`}
                >
                  {meta.icon("size-3")}
                  <span>{suitPillLabel(entry.type)}</span>
                  <span className="font-mono text-[10px] tabular-nums">
                    {busy ? "…" : entry.level}
                  </span>
                </button>
              );
            })}
          </div>
        </td>

        {/* Column 5: Fixed Facility Assignment Dropdown (with live stock) + Recall */}
        <td className="py-1 pr-3.5 pl-2 align-middle">
          <AssignAndRecallControl
            pal={pal}
            assignableFacilities={assignableFacilities}
            facilityStatusMap={facilityStatusMap}
            ownedSuitSet={ownedSuitSet}
            canWrite={canWrite}
            campHibernated={campHibernated}
            actionBusy={actionBusy}
            isStuck={isStuck}
            onAssignFacility={onAssignFacility}
            onRecall={onRecall}
          />
        </td>
      </tr>

      {inlineError && (
        <tr className="bg-berry/8">
          <td colSpan={5} className="px-3.5 py-1.5 text-xs font-bold text-berry">
            <div role="alert" className="flex items-center gap-1.5">
              <FiAlertTriangle className="size-3.5 shrink-0" />
              <span>{inlineError}</span>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   View 2: Full 12-Column Monitoring Stand Matrix View
   ═══════════════════════════════════════════════════════════════════════════ */

function WorkerMatrixTable({
  workers,
  allCampWorkers,
  gameData,
  assignableFacilities,
  facilityStatusMap,
  canWrite,
  campHibernated,
  actionBusy,
  cardError,
  selectedMapPalId,
  sortKey,
  sortDir,
  onSort,
  onToggleSuitability,
  onToggleSuitabilityColumn,
  onAssignFacility,
  onRecall,
  onLocateOnMap,
}: {
  workers: MonitorWorkerPal[];
  allCampWorkers: MonitorWorkerPal[];
  gameData: GameData | null;
  assignableFacilities: MonitorFacility[];
  facilityStatusMap: Map<string, string>;
  canWrite: boolean;
  campHibernated: boolean;
  actionBusy: string | null;
  cardError: { palId: string; message: string } | null;
  selectedMapPalId: string | null;
  sortKey: WorkerSortKey;
  sortDir: "asc" | "desc";
  onSort: (key: WorkerSortKey, defaultDir?: "asc" | "desc") => void;
  onToggleSuitability: (pal: MonitorWorkerPal, type: WorkSuitabilityType, next: boolean) => void;
  onToggleSuitabilityColumn: (type: WorkSuitabilityType) => void;
  onAssignFacility: (pal: MonitorWorkerPal, facilityId: string | null) => void;
  onRecall: (pal: MonitorWorkerPal) => void;
  onLocateOnMap: (palId: string) => void;
}) {
  return (
    <div className="monitor-scroll overflow-x-auto border-t border-line/70">
      <table className="w-full min-w-[980px] border-collapse text-left">
        <thead className="sticky top-0 z-10 border-b border-line bg-card-soft/95 text-[11px] font-extrabold text-ink-muted backdrop-blur-xs">
          <tr>
            <th className="w-[190px] min-w-[175px] py-1.5 pr-2 pl-3">
              <SortHeadButton
                active={sortKey === "level"}
                dir={sortDir}
                onClick={() => onSort("level", "desc")}
              >
                {t("帕魯")}
              </SortHeadButton>
            </th>
            <th className="w-[110px] min-w-[100px] px-1.5 py-1.5">
              <SortHeadButton
                active={sortKey === "status"}
                dir={sortDir}
                onClick={() => onSort("status", "asc")}
              >
                {t("狀態")}
              </SortHeadButton>
            </th>
            <th className="w-[82px] min-w-[78px] px-1.5 py-1.5">
              <SortHeadButton
                active={sortKey === "san"}
                dir={sortDir}
                onClick={() => onSort("san", "asc")}
              >
                {t("體徵")}
              </SortHeadButton>
            </th>
            {MONITOR_WORK_SUITABILITIES.map((type) => {
              const meta = SUITABILITY_META[type];
              const key: WorkerSortKey = `suit:${type}`;
              const active = sortKey === key;
              let capable = 0;
              let enabledCnt = 0;
              for (const w of allCampWorkers) {
                const s = normalizeSuitabilities(w).find((x) => x.type === type);
                if (s && s.level > 0) {
                  capable++;
                  if (s.enabled) enabledCnt++;
                }
              }
              const allOn = capable > 0 && enabledCnt === capable;
              const bulkTitle =
                capable === 0
                  ? t("本據點無具備「{name}」適性的帕魯", { name: t(meta.label) })
                  : allOn
                    ? t("一鍵全關本據點 {n} 隻「{name}」工種", { n: capable, name: t(meta.label) })
                    : t("一鍵全開本據點 {n} 隻「{name}」工種（目前 {on}/{n} 開啟）", {
                        n: capable,
                        on: enabledCnt,
                        name: t(meta.label),
                      });
              return (
                <th key={type} className="w-[38px] px-0.5 py-1 text-center">
                  <div className="mx-auto flex flex-col items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() => onSort(key, "desc")}
                      title={t("依{name}等級排序", { name: t(meta.label) })}
                      className={`flex flex-col items-center justify-center rounded-md px-1 py-0.5 transition hover:bg-card ${
                        active ? "text-pal" : "text-ink-muted hover:text-ink"
                      }`}
                    >
                      {meta.icon("size-3.5")}
                      <span className="mt-0.5 text-[9px] leading-none font-extrabold">
                        {suitMatrixHeader(type)}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={!canWrite || capable === 0 || actionBusy !== null}
                      onClick={() => onToggleSuitabilityColumn(type)}
                      title={bulkTitle}
                      className={`h-3.5 rounded px-1 font-mono text-[8px] leading-none font-extrabold transition disabled:opacity-35 ${
                        capable === 0
                          ? "bg-card text-ink-muted"
                          : allOn
                            ? "bg-pal/18 text-pal hover:bg-berry/18 hover:text-berry"
                            : "bg-card text-ink-muted hover:bg-pal/18 hover:text-pal"
                      }`}
                    >
                      {capable === 0 ? "—" : allOn ? t("全關") : t("全開")}
                    </button>
                  </div>
                </th>
              );
            })}
            <th className="w-[190px] min-w-[180px] py-1.5 pr-3 pl-2">
              {t("固定指派 & 操作")}
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-dashed divide-line">
          {workers.map((pal) => {
            const hit = findCharacter(gameData, pal.characterId);
            const speciesName = hit ? displayName(hit.entity) : pal.characterId;
            const displayTitle =
              pal.nickname && pal.nickname !== speciesName ? pal.nickname : speciesName;
            const effAction = resolveEffectiveAction(pal, campHibernated);
            const actionMeta = ACTION_META[effAction.category] ?? ACTION_META.unknown;
            const actionText = formatActionLabel(effAction.category, effAction.targetFacilityType);
            const isStuck = !!(pal.position?.stuckSuspected || pal.position?.outOfBounds);
            const isLowSan = pal.san !== null && pal.san < 50;
            const isCriticalSan = pal.san !== null && pal.san < 30;
            const sanVal = pal.san !== null ? Math.round(pal.san) : null;
            const stomachPct = getStomachPct(pal);
            const normalizedSuits = normalizeSuitabilities(pal);
            const ownedSuitSet = new Set(
              normalizedSuits.filter((s) => s.level > 0).map((s) => s.type),
            );
            const inlineError = cardError?.palId === pal.instanceId ? cardError.message : null;
            const highlighted = selectedMapPalId === pal.instanceId;
            const rowBg = highlighted
              ? "bg-pal/10"
              : pal.sickness || isStuck || isCriticalSan
                ? "bg-berry/[0.045] hover:bg-berry/[0.08]"
                : "odd:bg-card even:bg-card-soft/25 hover:bg-pal/[0.055]";

            const passiveTip =
              pal.passives.length > 0
                ? pal.passives
                    .map((pid) => passiveTooltip(pid, gameData?.passiveById.get(pid)))
                    .join("\n")
                : undefined;

            return (
              <MatrixRowFragment
                key={pal.instanceId}
                pal={pal}
                hit={hit}
                speciesName={speciesName}
                displayTitle={displayTitle}
                actionMeta={actionMeta}
                actionText={actionText}
                isStuck={isStuck}
                isLowSan={isLowSan}
                sanVal={sanVal}
                stomachPct={stomachPct}
                normalizedSuits={normalizedSuits}
                ownedSuitSet={ownedSuitSet}
                passiveTip={passiveTip}
                rowBg={rowBg}
                inlineError={inlineError}
                assignableFacilities={assignableFacilities}
                facilityStatusMap={facilityStatusMap}
                canWrite={canWrite}
                campHibernated={campHibernated}
                actionBusy={actionBusy}
                onToggleSuitability={onToggleSuitability}
                onAssignFacility={onAssignFacility}
                onRecall={onRecall}
                onLocateOnMap={() => onLocateOnMap(pal.instanceId)}
              />
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function MatrixRowFragment({
  pal,
  hit,
  speciesName,
  displayTitle,
  actionMeta,
  actionText,
  isStuck,
  isLowSan,
  sanVal,
  stomachPct,
  normalizedSuits,
  ownedSuitSet,
  passiveTip,
  rowBg,
  inlineError,
  assignableFacilities,
  facilityStatusMap,
  canWrite,
  campHibernated,
  actionBusy,
  onToggleSuitability,
  onAssignFacility,
  onRecall,
  onLocateOnMap,
}: {
  pal: MonitorWorkerPal;
  hit: ReturnType<typeof findCharacter>;
  speciesName: string;
  displayTitle: string;
  actionMeta: ActionMeta;
  actionText: { primary: string; facility: string | null };
  isStuck: boolean;
  isLowSan: boolean;
  sanVal: number | null;
  stomachPct: number | null;
  normalizedSuits: ReturnType<typeof normalizeSuitabilities>;
  ownedSuitSet: Set<WorkSuitabilityType>;
  passiveTip?: string;
  rowBg: string;
  inlineError: string | null;
  assignableFacilities: MonitorFacility[];
  facilityStatusMap: Map<string, string>;
  canWrite: boolean;
  campHibernated: boolean;
  actionBusy: string | null;
  onToggleSuitability: (pal: MonitorWorkerPal, type: WorkSuitabilityType, next: boolean) => void;
  onAssignFacility: (pal: MonitorWorkerPal, facilityId: string | null) => void;
  onRecall: (pal: MonitorWorkerPal) => void;
  onLocateOnMap: () => void;
}) {
  return (
    <>
      <tr className={`transition-colors ${rowBg}`}>
        {/* Pal compact identity */}
        <td className="py-1 pr-2 pl-3 align-middle" title={passiveTip}>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onLocateOnMap}
              className="relative shrink-0 rounded-full transition hover:scale-105"
            >
              <PalAvatar
                iconUrl={hit?.iconUrl}
                name={speciesName}
                size="size-7"
                className={
                  pal.sickness || isStuck ? "ring-berry" : isLowSan ? "ring-sun" : "ring-card"
                }
              />
            </button>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1 leading-tight">
                <span className="max-w-[90px] truncate text-xs font-extrabold">{displayTitle}</span>
                <span className="font-mono text-[10px] font-bold text-ink-muted tabular-nums">
                  Lv.{pal.level}
                </span>
              </div>
              <div className="mt-0.5 flex items-center gap-1 text-[10px] font-bold text-ink-muted">
                {pal.rank > 1 && <span className="font-mono text-sun-text">★{pal.rank - 1}</span>}
                {pal.craftSpeed != null && (
                  <span className="inline-flex items-center gap-0.5 font-mono text-pal tabular-nums">
                    <FiZap className="size-2.5" />
                    {Math.round(pal.craftSpeed)}
                  </span>
                )}
                {pal.passives.length > 0 && (
                  <span className="truncate opacity-80">
                    {pal.passives.length} {t("詞條")}
                  </span>
                )}
              </div>
            </div>
          </div>
        </td>

        {/* Status compact */}
        <td className="px-1.5 py-1 align-middle">
          <div className="flex flex-col items-start gap-0.5">
            <span
              className={`inline-flex max-w-[104px] items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-extrabold leading-none ${actionMeta.cls}`}
              title={actionText.facility ? `${actionText.primary} · ${actionText.facility}` : actionText.primary}
            >
              <span className="shrink-0">{actionMeta.icon}</span>
              <span className="truncate">
                {actionText.facility ? actionText.facility : actionText.primary}
              </span>
            </span>
            {pal.sickness && (
              <span className="inline-flex items-center gap-0.5 rounded-full bg-berry/15 px-1.5 py-0 text-[9px] font-extrabold text-berry">
                {localizeSickness(pal.sickness)}
              </span>
            )}
            {isStuck && (
              <span className="inline-flex items-center gap-0.5 rounded-full bg-berry/15 px-1.5 py-0 text-[9px] font-extrabold text-berry">
                {t("卡點")}
              </span>
            )}
          </div>
        </td>

        {/* Compact Vitals */}
        <td className="px-1.5 py-1 align-middle" title={vitalsTooltip(pal)}>
          <div className="flex flex-col gap-0.5 font-mono text-[10px] font-extrabold tabular-nums">
            <span
              className={
                sanVal === null
                  ? "text-ink-muted"
                  : sanVal < 40
                    ? "text-berry"
                    : sanVal < 70
                      ? "text-sun-text"
                      : "text-grass"
              }
            >
              SAN {sanVal ?? "—"}
            </span>
            <span
              className={
                stomachPct === null
                  ? "text-ink-muted"
                  : stomachPct < 25
                    ? "text-berry"
                    : stomachPct < 50
                      ? "text-sun-text"
                      : "text-ink-muted"
              }
            >
              {t("飽")} {stomachPct !== null ? `${stomachPct}%` : "—"}
            </span>
          </div>
        </td>

        {/* 12 Aligned Fixed Work Suitability Matrix Columns */}
        {normalizedSuits.map((entry) => {
          const meta = SUITABILITY_META[entry.type];
          const busy = actionBusy === `suit:${pal.instanceId}:${entry.type}`;
          if (entry.level <= 0) {
            return (
              <td key={entry.type} className="px-0.5 py-1 text-center align-middle">
                <span className="text-xs text-ink-muted/25 select-none">·</span>
              </td>
            );
          }
          return (
            <td key={entry.type} className="px-0.5 py-1 text-center align-middle">
              <button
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
                className={`mx-auto inline-grid h-[26px] min-w-[26px] place-items-center rounded-md border px-0.5 font-mono text-[11px] font-bold tabular-nums transition focus-visible:outline-2 focus-visible:outline-pal ${
                  entry.enabled
                    ? `${meta.cellCls} hover:brightness-95`
                    : "border-dashed border-ink-muted/35 bg-card-soft/70 text-ink-muted line-through opacity-65 hover:border-pal/60 hover:opacity-95"
                } ${!canWrite ? "cursor-default" : "cursor-pointer active:scale-90"}`}
              >
                {busy ? "…" : entry.level}
              </button>
            </td>
          );
        })}

        {/* Fixed Assign + Compact Recall */}
        <td className="py-1 pr-3 pl-2 align-middle">
          <AssignAndRecallControl
            pal={pal}
            assignableFacilities={assignableFacilities}
            facilityStatusMap={facilityStatusMap}
            ownedSuitSet={ownedSuitSet}
            canWrite={canWrite}
            campHibernated={campHibernated}
            actionBusy={actionBusy}
            isStuck={isStuck}
            compactRecall
            onAssignFacility={onAssignFacility}
            onRecall={onRecall}
          />
        </td>
      </tr>
      {inlineError && (
        <tr className="bg-berry/8">
          <td colSpan={16} className="px-3.5 py-1.5 text-xs font-bold text-berry">
            <div role="alert" className="flex items-center gap-1.5">
              <FiAlertTriangle className="size-3.5 shrink-0" />
              <span>{inlineError}</span>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   View 3: Compact 3-Column Cards View
   ═══════════════════════════════════════════════════════════════════════════ */

function CompactWorkerCard({
  pal,
  gameData,
  assignableFacilities,
  facilityStatusMap,
  canWrite,
  campHibernated,
  actionBusy,
  inlineError,
  highlighted,
  onToggleSuitability,
  onAssignFacility,
  onRecall,
  onLocateOnMap,
}: {
  pal: MonitorWorkerPal;
  gameData: GameData | null;
  assignableFacilities: MonitorFacility[];
  facilityStatusMap: Map<string, string>;
  canWrite: boolean;
  campHibernated: boolean;
  actionBusy: string | null;
  inlineError: string | null;
  highlighted: boolean;
  onToggleSuitability: (pal: MonitorWorkerPal, type: WorkSuitabilityType, next: boolean) => void;
  onAssignFacility: (pal: MonitorWorkerPal, facilityId: string | null) => void;
  onRecall: (pal: MonitorWorkerPal) => void;
  onLocateOnMap: () => void;
}) {
  const hit = findCharacter(gameData, pal.characterId);
  const speciesName = hit ? displayName(hit.entity) : pal.characterId;
  const displayTitle =
    pal.nickname && pal.nickname !== speciesName ? pal.nickname : speciesName;
  const effAction = resolveEffectiveAction(pal, campHibernated);
  const actionMeta = ACTION_META[effAction.category] ?? ACTION_META.unknown;
  const actionText = formatActionLabel(effAction.category, effAction.targetFacilityType);
  const isStuck = !!(pal.position?.stuckSuspected || pal.position?.outOfBounds);
  const isLowSan = pal.san !== null && pal.san < 50;
  const isCriticalSan = pal.san !== null && pal.san < 30;
  const stomachPct = getStomachPct(pal);
  const sanVal = pal.san !== null ? Math.round(pal.san) : null;
  const sanPct = pal.san !== null ? Math.round((pal.san / (pal.maxSan || 100)) * 100) : null;

  const normalizedSuits = useMemo(() => normalizeSuitabilities(pal), [pal]);
  const activeSuits = useMemo(
    () => normalizedSuits.filter((s) => s.level > 0),
    [normalizedSuits],
  );
  const ownedSuitSet = useMemo(
    () => new Set(activeSuits.map((s) => s.type)),
    [activeSuits],
  );

  const borderCls = highlighted
    ? "border-pal ring-1 ring-pal/30"
    : pal.sickness || isStuck || isCriticalSan
      ? "border-berry/55"
      : isLowSan
        ? "border-sun/55"
        : "border-line";

  return (
    <div className={`flex flex-col gap-2 rounded-2xl border bg-card-soft/45 p-2.5 transition ${borderCls}`}>
      {/* Header Row */}
      <div className="flex items-start gap-2">
        <button
          type="button"
          onClick={onLocateOnMap}
          title={t("在 2D 據點地圖中標示此帕魯")}
          className="relative shrink-0 rounded-full transition hover:scale-105"
        >
          <PalAvatar
            iconUrl={hit?.iconUrl}
            name={speciesName}
            size="size-8"
            className={
              pal.sickness || isStuck ? "ring-berry" : isLowSan ? "ring-sun" : "ring-card"
            }
          />
          {pal.isBoss && (
            <span className="absolute -right-0.5 -bottom-0.5 rounded-full bg-berry px-1 text-[7px] font-black text-white">
              B
            </span>
          )}
        </button>

        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-1">
            <div className="flex min-w-0 items-center gap-1">
              <span className="truncate text-xs font-extrabold">{displayTitle}</span>
              <span className="font-mono text-[10px] font-bold text-ink-muted tabular-nums">
                Lv.{pal.level}
              </span>
              {pal.gender === "male" && <span className="text-[11px] font-extrabold text-sky-500">♂</span>}
              {pal.gender === "female" && <span className="text-[11px] font-extrabold text-rose-400">♀</span>}
              {pal.rank > 1 && (
                <span className="font-mono text-[10px] font-extrabold text-sun">★{pal.rank - 1}</span>
              )}
              {pal.craftSpeed != null && (
                <span className="inline-flex items-center gap-0.5 font-mono text-[10px] font-extrabold text-pal tabular-nums">
                  <FiZap className="size-2.5" />
                  {Math.round(pal.craftSpeed)}
                </span>
              )}
            </div>
            <span
              className={`inline-flex max-w-[125px] shrink-0 items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-extrabold ${actionMeta.cls}`}
            >
              {actionMeta.icon}
              <span className="truncate">
                {actionText.facility ? `${actionText.primary}·${actionText.facility}` : actionText.primary}
              </span>
            </span>
          </div>

          {/* Vitals */}
          <div className="mt-1 grid grid-cols-2 gap-2" title={vitalsTooltip(pal)}>
            <MiniVitalRow
              label="SAN"
              valueText={sanVal !== null ? String(sanVal) : "—"}
              pct={sanPct}
              tone={sanPct === null ? "muted" : sanPct >= 70 ? "grass" : sanPct >= 40 ? "sun" : "berry"}
            />
            <MiniVitalRow
              label={t("飽食")}
              valueText={stomachPct !== null ? `${stomachPct}%` : "—"}
              pct={stomachPct}
              tone={stomachPct === null ? "muted" : stomachPct >= 50 ? "pal" : stomachPct >= 25 ? "sun" : "berry"}
            />
          </div>
        </div>
      </div>

      {/* Sickness / Passives */}
      {(pal.sickness || isStuck || pal.passives.length > 0) && (
        <div className="flex flex-wrap gap-1">
          {pal.sickness && (
            <span className="inline-flex items-center gap-0.5 rounded-full border border-berry/45 bg-berry/15 px-1.5 py-0 text-[10px] font-extrabold text-berry">
              <GiMedicines className="size-2.5" />
              {localizeSickness(pal.sickness)}
            </span>
          )}
          {isStuck && (
            <span className="inline-flex items-center gap-0.5 rounded-full border border-berry/45 bg-berry/15 px-1.5 py-0 text-[10px] font-extrabold text-berry">
              <FiAlertTriangle className="size-2.5" />
              {t("卡點")}
            </span>
          )}
          {pal.passives.map((pid) => {
            const p = gameData?.passiveById.get(pid);
            return (
              <span
                key={pid}
                className={`rounded-md border px-1 py-0 text-[10px] font-bold ${passiveChipClass(p?.rank ?? 1)}`}
                title={passiveTooltip(pid, p)}
              >
                {p ? displayName(p) : pid}
              </span>
            );
          })}
        </div>
      )}

      {/* Inline Suitabilities */}
      <div className="flex flex-wrap gap-1">
        {activeSuits.map((entry) => {
          const meta = SUITABILITY_META[entry.type];
          const busy = actionBusy === `suit:${pal.instanceId}:${entry.type}`;
          return (
            <button
              key={entry.type}
              type="button"
              disabled={!canWrite || !!actionBusy}
              onClick={() => onToggleSuitability(pal, entry.type, !entry.enabled)}
              className={`inline-flex min-h-[24px] items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold leading-none transition ${
                entry.enabled
                  ? `${meta.activeCls} hover:brightness-95`
                  : "border-dashed border-ink-muted/35 bg-card-soft/70 text-ink-muted line-through opacity-65 hover:border-pal/60 hover:opacity-95"
              } ${!canWrite ? "cursor-default" : "cursor-pointer active:scale-95"}`}
            >
              {meta.icon("size-3")}
              <span>{suitPillLabel(entry.type)}</span>
              <span className="font-mono text-[10px]">{busy ? "…" : entry.level}</span>
            </button>
          );
        })}
      </div>

      {inlineError && (
        <div role="alert" className="rounded-lg bg-berry/10 px-2 py-1 text-[11px] font-bold text-berry">
          {inlineError}
        </div>
      )}

      {/* Assign & Recall Footer */}
      <div className="mt-auto border-t border-line/70 pt-2">
        <AssignAndRecallControl
          pal={pal}
          assignableFacilities={assignableFacilities}
          facilityStatusMap={facilityStatusMap}
          ownedSuitSet={ownedSuitSet}
          canWrite={canWrite}
          campHibernated={campHibernated}
          actionBusy={actionBusy}
          isStuck={isStuck}
          onAssignFacility={onAssignFacility}
          onRecall={onRecall}
        />
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   Shared Row Controls (Mini Vitals + Fixed Assignment Select + Recall Button)
   ═══════════════════════════════════════════════════════════════════════════ */

function MiniVitalRow({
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
    tone === "berry"
      ? "text-berry"
      : tone === "sun"
        ? "text-sun-text"
        : tone === "grass"
          ? "text-grass"
          : "text-ink-muted";
  const clamped = pct === null ? 0 : Math.max(0, Math.min(100, pct));

  return (
    <div className="flex items-center gap-1.5">
      <span className="w-6 shrink-0 text-[10px] font-bold text-ink-muted">{label}</span>
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-line">
        <div
          className={`h-full rounded-full transition-[width] duration-300 ${fillCls}`}
          style={{ width: `${clamped}%` }}
        />
      </div>
      <span className={`w-7 shrink-0 text-right font-mono text-[10px] font-extrabold tabular-nums ${textCls}`}>
        {valueText}
      </span>
    </div>
  );
}

function AssignAndRecallControl({
  pal,
  assignableFacilities,
  facilityStatusMap,
  ownedSuitSet,
  canWrite,
  campHibernated,
  actionBusy,
  isStuck,
  compactRecall = false,
  onAssignFacility,
  onRecall,
}: {
  pal: MonitorWorkerPal;
  assignableFacilities: MonitorFacility[];
  facilityStatusMap: Map<string, string>;
  ownedSuitSet: Set<WorkSuitabilityType>;
  canWrite: boolean;
  campHibernated: boolean;
  actionBusy: string | null;
  isStuck: boolean;
  compactRecall?: boolean;
  onAssignFacility: (pal: MonitorWorkerPal, facilityId: string | null) => void;
  onRecall: (pal: MonitorWorkerPal) => void;
}) {
  const sortedFacilities = useMemo(() => {
    return [...assignableFacilities].sort((a, b) => {
      const aMatch = a.requiredSuitability && ownedSuitSet.has(a.requiredSuitability) ? 0 : 1;
      const bMatch = b.requiredSuitability && ownedSuitSet.has(b.requiredSuitability) ? 0 : 1;
      if (aMatch !== bMatch) return aMatch - bMatch;
      return localizeFacilityName(a.mapObjectId).localeCompare(localizeFacilityName(b.mapObjectId));
    });
  }, [assignableFacilities, ownedSuitSet]);

  const recalling = actionBusy === `recall:${pal.instanceId}`;

  return (
    <div className="flex items-center gap-1.5">
      <div className="relative min-w-0 flex-1">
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
          className="h-7 w-full cursor-pointer appearance-none rounded-md border border-line bg-card py-0 pr-6 pl-2 text-[11px] font-semibold text-ink outline-none transition hover:border-pal/60 focus:border-pal disabled:cursor-not-allowed disabled:opacity-60"
        >
          <option value="">{t("自由工作")}</option>
          {pal.fixedAssignment &&
            !sortedFacilities.some((f) => f.id === pal.fixedAssignment?.facilityId) && (
              <option value={pal.fixedAssignment.facilityId}>
                {localizeFacilityName(pal.fixedAssignment.facilityMapObjectId)}
              </option>
            )}
          {sortedFacilities.map((f) => {
            const suited = f.requiredSuitability && ownedSuitSet.has(f.requiredSuitability);
            const liveStatus = facilityStatusMap.get(f.id) ?? f.badge ?? null;
            return (
              <option key={f.id} value={f.id}>
                {suited ? "★ " : ""}
                {localizeFacilityName(f.mapObjectId)}
                {liveStatus ? ` (${liveStatus})` : ""}
              </option>
            );
          })}
        </select>
        <FiChevronDown className="pointer-events-none absolute top-1/2 right-1.5 size-3 -translate-y-1/2 text-ink-muted" />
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
        aria-label={t("召回終端")}
        className={`inline-flex h-7 shrink-0 items-center justify-center gap-1 rounded-md border px-2 text-[11px] font-semibold transition active:scale-95 disabled:pointer-events-none disabled:opacity-50 ${
          isStuck
            ? "border-berry bg-berry text-white hover:brightness-95"
            : "border-line bg-card text-ink-muted hover:border-pal/60 hover:bg-card-soft hover:text-pal"
        }`}
      >
        <FiRotateCcw className={`size-3 ${recalling ? "animate-spin" : ""}`} />
        {!compactRecall && <span>{recalling ? "…" : t("召回")}</span>}
      </button>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   Badges & Alerts
   ═══════════════════════════════════════════════════════════════════════════ */

function BridgeStatusBadge({ bridge }: { bridge: MonitorSnapshot["bridge"] }) {
  if (bridge.running && !bridge.stale) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-grass/45 bg-grass/15 px-2.5 py-0.5 text-xs font-extrabold text-grass">
        <span className="size-2 animate-pulse rounded-full bg-current" />
        {t("即時橋接已連線")}
        {bridge.version ? <span className="font-mono font-bold opacity-85">v{bridge.version}</span> : null}
      </span>
    );
  }
  if (bridge.installed && bridge.enabled) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-sun/45 bg-sun/15 px-2.5 py-0.5 text-xs font-extrabold text-sun">
        <span className="size-2 rounded-full bg-current" />
        {t("橋接未連線 · 唯讀模式")}
      </span>
    );
  }
  if (bridge.installed && !bridge.enabled) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-card-soft px-2.5 py-0.5 text-xs font-extrabold text-ink-muted">
        <span className="size-2 rounded-full bg-current" />
        {t("橋接已停用 · 唯讀模式")}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-sun/40 bg-sun/10 px-2.5 py-0.5 text-xs font-extrabold text-sun">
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
  stuckCount = 0,
  canWrite = false,
  recallingAll = false,
  onRecallAllStuck,
}: {
  alerts: MonitorAlert[];
  onAlertClick: (a: MonitorAlert) => void;
  stuckCount?: number;
  canWrite?: boolean;
  recallingAll?: boolean;
  onRecallAllStuck?: () => void;
}) {
  if (alerts.length === 0) return null;
  const order = { critical: 0, warning: 1, info: 2 };
  const sorted = [...alerts].sort((a, b) => order[a.severity] - order[b.severity]);
  const hasStuckAlert = sorted.some((a) => a.code === "stuck_pals") && stuckCount > 0;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {sorted.map((a) => {
        const cls =
          a.severity === "critical"
            ? "bg-berry/12 text-berry hover:bg-berry/18"
            : a.severity === "warning"
              ? "bg-sun/16 text-sun-text hover:bg-sun/24"
              : "bg-grass/14 text-grass hover:bg-grass/20";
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
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition active:scale-[0.98] ${cls}`}
            title={detailText || undefined}
          >
            <Icon className="size-3 shrink-0" />
            <span>{alertText(a)}</span>
            {detailText && a.code === "storage_full_9999" && (
              <span className="opacity-80">({detailText})</span>
            )}
          </button>
        );
      })}
      {hasStuckAlert && onRecallAllStuck && (
        <button
          type="button"
          disabled={!canWrite || recallingAll}
          onClick={onRecallAllStuck}
          className="inline-flex items-center gap-1 rounded-md border border-berry/50 bg-berry px-2.5 py-1 text-[11px] font-bold text-white transition hover:opacity-90 disabled:opacity-45"
        >
          <FiRotateCcw className={`size-3 ${recallingAll ? "animate-spin" : ""}`} />
          {recallingAll ? t("召回中…") : t("一鍵召回全部卡點帕魯 ({n})", { n: stuckCount })}
        </button>
      )}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   Section D (Part 1): Production Facilities & Crafting Stations — Compact Lists
   ═══════════════════════════════════════════════════════════════════════════ */

function initialChar(label?: string): string {
  const s = (label || "").trim();
  if (!s) return "?";
  return Array.from(s)[0]!.toUpperCase();
}

function PalAvatar({
  iconUrl,
  name,
  size = "size-6",
  className = "",
}: {
  iconUrl?: string;
  name: string;
  size?: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  return (
    <span
      className={`inline-grid ${size} shrink-0 place-items-center overflow-hidden rounded-full bg-card-soft text-[11px] font-bold text-ink-muted ring-2 ring-card ${className}`}
      title={name}
    >
      {iconUrl && !failed ? (
        <img
          src={iconUrl}
          alt={name}
          className="size-full object-cover"
          onError={() => setFailed(true)}
        />
      ) : (
        <span>{initialChar(name)}</span>
      )}
    </span>
  );
}

function FacilityIcon({
  mapObjectId,
  label,
  fallbackItem,
  size = "size-[26px]",
}: {
  mapObjectId: string;
  label: string;
  fallbackItem?: GameEntity;
  size?: string;
}) {
  const [failed, setFailed] = useState(false);
  const src = resolveFacilityIconUrl(mapObjectId, fallbackItem);
  return (
    <span
      className={`inline-grid ${size} shrink-0 place-items-center overflow-hidden rounded-[8px] bg-card-soft p-0.5 text-[11px] font-bold text-ink-muted`}
      title={label}
    >
      {src && !failed ? (
        <img
          src={src}
          alt={label}
          className="size-full object-contain"
          onError={() => setFailed(true)}
        />
      ) : (
        <span className="grid size-full place-items-center rounded-full bg-line/70 text-[10px] font-bold text-ink">
          {initialChar(label)}
        </span>
      )}
    </span>
  );
}

function AssignedPalChips({
  pals,
  gameData,
  max = 3,
}: {
  pals: MonitorWorkerPal[];
  gameData: GameData | null;
  max?: number;
}) {
  if (pals.length === 0) {
    return <span className="text-xs text-ink-muted/60">—</span>;
  }
  const shown = pals.slice(0, max);
  const allNames = pals.map((pal) => {
    const hit = findCharacter(gameData, pal.characterId);
    return pal.nickname || (hit ? displayName(hit.entity) : pal.characterId);
  });
  const firstName = allNames[0]!;
  const extraCount = pals.length - 1;
  return (
    <div
      className="flex min-w-0 items-center gap-2"
      title={allNames.join("、")}
    >
      <div className="flex shrink-0 items-center -space-x-1.5">
        {shown.map((pal, idx) => {
          const hit = findCharacter(gameData, pal.characterId);
          const name = allNames[idx]!;
          return (
            <PalAvatar
              key={pal.instanceId}
              iconUrl={hit?.iconUrl}
              name={`${name} Lv.${pal.level}`}
              size="size-6"
            />
          );
        })}
      </div>
      <span className="min-w-0 truncate text-xs font-medium text-ink">{firstName}</span>
      {extraCount > 0 && (
        <span className="shrink-0 rounded-full bg-card-soft px-1.5 py-0.5 text-[11px] font-semibold text-ink-muted tabular-nums">
          +{extraCount}
        </span>
      )}
    </div>
  );
}

function resolveFacilityWorkers(
  facilityId: string,
  explicitIds: string[],
  workers: MonitorWorkerPal[],
  workerById: Map<string, MonitorWorkerPal>,
): MonitorWorkerPal[] {
  const seen = new Set<string>();
  const out: MonitorWorkerPal[] = [];
  const push = (w: MonitorWorkerPal | undefined) => {
    if (!w || seen.has(w.instanceId)) return;
    seen.add(w.instanceId);
    out.push(w);
  };
  for (const id of explicitIds) push(workerById.get(id));
  for (const w of workers) {
    if (w.fixedAssignment?.facilityId === facilityId || w.action.targetFacilityId === facilityId) {
      push(w);
    }
  }
  return out;
}

/** 依名稱合併重複項目，輸出如「伐木場 II、家畜牧場、番茄農園×3、生菜農園×2」。 */
function formatGroupedNames(names: string[], maxGroups = 8): string {
  const counts = new Map<string, number>();
  for (const n of names) {
    counts.set(n, (counts.get(n) ?? 0) + 1);
  }
  const entries = [...counts.entries()];
  const shown = entries.slice(0, maxGroups).map(([name, count]) => (count > 1 ? `${name}×${count}` : name));
  if (entries.length > maxGroups) {
    shown.push(`+${entries.length - maxGroups}`);
  }
  return shown.join("、");
}

type CraftingStationStatus = "producing" | "missing_materials" | "no_pal" | "done_stock" | "idle";

const CRAFTING_STATUS_ORDER: Record<CraftingStationStatus, number> = {
  producing: 0,
  missing_materials: 1,
  no_pal: 2,
  done_stock: 3,
  idle: 4,
};

const LOOP_TARGET_THRESHOLD = 9000;

function isLoopCraftTarget(targetCount: number | null): boolean {
  return targetCount !== null && targetCount >= LOOP_TARGET_THRESHOLD;
}

function classifyCraftingStation(
  st: MonitorCraftingStation,
  assignedPals: MonitorWorkerPal[],
): CraftingStationStatus {
  if (!st.activeRecipeId) {
    return st.outputItems.length > 0 ? "done_stock" : "idle";
  }
  if (
    (st.targetCount !== null && st.targetCount <= 0) ||
    (st.remainingCount !== null &&
      st.remainingCount <= 0 &&
      (st.completedCount ?? 0) === 0 &&
      st.outputItems.length === 0)
  ) {
    return "missing_materials";
  }
  if (assignedPals.length > 0) {
    return "producing";
  }
  return "no_pal";
}

function CraftingStatusPill({ status }: { status: CraftingStationStatus }) {
  if (status === "producing") {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-grass/14 px-2.5 py-0.5 text-[11px] font-semibold text-grass">
        <span className="size-1.5 rounded-full bg-grass" />
        {t("生產中")}
      </span>
    );
  }
  if (status === "missing_materials") {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-berry/12 px-2.5 py-0.5 text-[11px] font-semibold text-berry">
        <span className="size-1.5 rounded-full bg-berry" />
        {t("缺材料")}
      </span>
    );
  }
  if (status === "no_pal") {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-sun/16 px-2.5 py-0.5 text-[11px] font-semibold text-sun-text">
        <span className="size-1.5 rounded-full bg-sun" />
        {t("無帕魯")}
      </span>
    );
  }
  if (status === "done_stock") {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-pal/14 px-2.5 py-0.5 text-[11px] font-semibold text-pal">
        {t("待收取")}
      </span>
    );
  }
  return (
    <span className="inline-flex shrink-0 items-center rounded-full bg-card-soft px-2.5 py-0.5 text-[11px] font-medium text-ink-muted">
      {t("空閒")}
    </span>
  );
}

function CraftingProgressCell({
  status,
  isLoop,
  completedCount,
  targetCount,
  progressPct,
}: {
  status: CraftingStationStatus;
  isLoop: boolean;
  completedCount: number | null;
  targetCount: number | null;
  progressPct: number | null;
}) {
  const showBar = status === "producing" && progressPct !== null && progressPct > 0;
  let detailLabel: string | null = null;
  if (status === "missing_materials" || status === "done_stock" || status === "idle") {
    detailLabel = null;
  } else if (isLoop) {
    detailLabel = t("循環生產");
  } else if (targetCount !== null && targetCount > 0) {
    detailLabel = `${(completedCount ?? 0).toLocaleString()} / ${targetCount.toLocaleString()}`;
  }

  return (
    <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums">
      <CraftingStatusPill status={status} />
      {showBar && (
        <div className="flex items-center gap-1.5">
          <div className="h-2 w-20 overflow-hidden rounded-full bg-card-soft">
            <div
              className="h-full rounded-full bg-pal transition-[width]"
              style={{ width: `${Math.max(0, Math.min(100, progressPct!))}%` }}
            />
          </div>
          <span className="text-[11px] font-medium text-ink-muted tabular-nums">
            {Math.round(progressPct!)}%
          </span>
        </div>
      )}
      {detailLabel && <span className="whitespace-nowrap text-xs text-ink-muted">{detailLabel}</span>}
    </div>
  );
}

const compactActionBtnCls =
  "inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-card-soft px-3 text-xs font-medium text-ink transition hover:bg-line hover:text-pal disabled:opacity-40";

function ProductionFacilitiesPair({
  camp,
  workers,
  workerById,
  gameData,
  itemLowerMap,
  highlightAnchor,
  canWrite,
  actionBusy,
  onlinePlayerCount,
  onCollectToWarehouse,
  onCollectToPlayer,
}: {
  camp: MonitorBaseCamp;
  workers: MonitorWorkerPal[];
  workerById: Map<string, MonitorWorkerPal>;
  gameData: GameData | null;
  itemLowerMap: Map<string, GameEntity>;
  highlightAnchor: string | null;
  canWrite: boolean;
  actionBusy: string | null;
  onlinePlayerCount: number;
  onCollectToWarehouse: (site: MonitorProductionSite) => void;
  onCollectToPlayer: (site: MonitorProductionSite) => void;
}) {
  const { production } = camp;
  const [showIdleGathering, setShowIdleGathering] = useState(false);
  const [showIdleStations, setShowIdleStations] = useState(false);
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});

  const toggleGroup = (key: string) =>
    setExpandedGroups((prev) => ({ ...prev, [key]: !prev[key] }));

  // 1. Gathering sites: split into active (has output/stock) vs idle (0 output)
  const { activeSites, idleSites, fullSitesCount } = useMemo(() => {
    const active: Array<{ site: MonitorProductionSite; assignedPals: MonitorWorkerPal[] }> = [];
    const idle: Array<{ site: MonitorProductionSite; assignedPals: MonitorWorkerPal[] }> = [];
    let full = 0;
    for (const site of production.gatheringSites) {
      if (site.isFull9999) full += 1;
      const assignedPals = resolveFacilityWorkers(
        site.facilityId,
        site.assignedWorkers,
        workers,
        workerById,
      );
      if (site.totalCount > 0 || site.items.length > 0) {
        active.push({ site, assignedPals });
      } else {
        idle.push({ site, assignedPals });
      }
    }
    active.sort((a, b) => {
      if (a.site.isFull9999 !== b.site.isFull9999) return a.site.isFull9999 ? -1 : 1;
      return b.site.totalCount - a.site.totalCount;
    });
    return { activeSites: active, idleSites: idle, fullSitesCount: full };
  }, [production.gatheringSites, workers, workerById]);

  const idleGatheringSummary = formatGroupedNames(
    idleSites.map((x) => localizeFacilityName(x.site.mapObjectId)),
  );

  // 2. Crafting stations: classify status accurately + group same facility type & recipe
  const { stationGroups, idleStations, statusCounts } = useMemo(() => {
    type Entry = {
      station: MonitorCraftingStation;
      assignedPals: MonitorWorkerPal[];
      status: CraftingStationStatus;
      facilityKey: string;
    };
    const nonIdle: Entry[] = [];
    const idle: Entry[] = [];
    const counts = { producing: 0, missing_materials: 0, no_pal: 0, idle: 0 };

    for (const st of production.craftingStations) {
      const assignedPals = resolveFacilityWorkers(
        st.facilityId,
        st.assignedWorkers,
        workers,
        workerById,
      );
      const status = classifyCraftingStation(st, assignedPals);
      const entry: Entry = {
        station: st,
        assignedPals,
        status,
        facilityKey: facilityPatternKey(st.mapObjectId),
      };
      if (status === "idle") {
        counts.idle += 1;
        idle.push(entry);
      } else {
        if (status === "producing") counts.producing += 1;
        else if (status === "missing_materials") counts.missing_materials += 1;
        else if (status === "no_pal") counts.no_pal += 1;
        nonIdle.push(entry);
      }
    }

    // Group by language-independent facility key + activeRecipeId
    const map = new Map<string, Entry[]>();
    for (const entry of nonIdle) {
      const key = `${entry.facilityKey}::${entry.station.activeRecipeId ?? "__none__"}`;
      const list = map.get(key);
      if (list) list.push(entry);
      else map.set(key, [entry]);
    }

    const groups = [...map.entries()].map(([key, entries]) => {
      // Determine dominant status for sorting & group badge
      const sortedByStatus = [...entries].sort(
        (a, b) => CRAFTING_STATUS_ORDER[a.status] - CRAFTING_STATUS_ORDER[b.status],
      );
      const primaryStatus = sortedByStatus[0].status;
      // Deduplicate assigned pals across group
      const seenPal = new Set<string>();
      const allPals: MonitorWorkerPal[] = [];
      for (const e of entries) {
        for (const p of e.assignedPals) {
          if (!seenPal.has(p.instanceId)) {
            seenPal.add(p.instanceId);
            allPals.push(p);
          }
        }
      }
      // Aggregate output items
      const outAgg = new Map<string, number>();
      for (const e of entries) {
        for (const it of e.station.outputItems) {
          outAgg.set(it.itemId, (outAgg.get(it.itemId) ?? 0) + it.count);
        }
      }
      const totalOutputs: MonitorItemStack[] = [...outAgg.entries()].map(([itemId, count]) => ({
        itemId,
        count,
      }));
      // Aggregate progress
      const anyLoop = entries.some((e) => isLoopCraftTarget(e.station.targetCount));
      let groupCompleted: number | null = null;
      let groupTarget: number | null = null;
      let groupProgressPct: number | null = null;
      if (anyLoop) {
        const pcts = entries
          .map((e) => e.station.progressPct)
          .filter((p): p is number => p !== null && p > 0);
        groupProgressPct =
          pcts.length > 0 ? Math.round(pcts.reduce((s, p) => s + p, 0) / pcts.length) : null;
      } else {
        const finite = entries.filter(
          (e) => e.station.targetCount !== null && e.station.targetCount > 0,
        );
        if (finite.length > 0) {
          groupCompleted = finite.reduce((s, e) => s + (e.station.completedCount ?? 0), 0);
          groupTarget = finite.reduce((s, e) => s + (e.station.targetCount ?? 0), 0);
          if (groupTarget > 0 && groupCompleted > 0) {
            groupProgressPct = Math.min(100, Math.round((groupCompleted / groupTarget) * 100));
          } else {
            const pcts = finite
              .map((e) => e.station.progressPct)
              .filter((p): p is number => p !== null && p > 0);
            groupProgressPct =
              pcts.length > 0 ? Math.round(pcts.reduce((s, p) => s + p, 0) / pcts.length) : null;
          }
        }
      }

      return {
        key,
        facilityKey: entries[0].facilityKey,
        activeRecipeId: entries[0].station.activeRecipeId,
        entries,
        primaryStatus,
        allPals,
        totalOutputs,
        anyLoop,
        groupCompleted,
        groupTarget,
        groupProgressPct,
      };
    });

    groups.sort(
      (a, b) => CRAFTING_STATUS_ORDER[a.primaryStatus] - CRAFTING_STATUS_ORDER[b.primaryStatus],
    );

    return { stationGroups: groups, idleStations: idle, statusCounts: counts };
  }, [production.craftingStations, workers, workerById]);

  const idleStationsSummary = formatGroupedNames(idleStations.map((x) => t(x.facilityKey)));

  return (
    <div className="flex flex-col gap-4">
      {/* 1. Resource Gathering Sites — Compact List */}
      <section
        data-monitor-anchor="gathering"
        className={`${surfaceCard} scroll-mt-16 overflow-hidden ${highlightAnchor === "gathering" ? "console-flash" : ""}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
          <div className="flex items-center gap-2">
            <h4 className="inline-flex items-center gap-2 text-sm font-bold text-ink">
              <GiOre className="size-4 text-pal" />
              {t("資源採集與農牧設施")}
            </h4>
            <span className="rounded-full bg-card-soft px-2 py-0.5 text-[11px] font-semibold text-ink-muted tabular-nums">
              {production.gatheringSites.length}
            </span>
          </div>
          {fullSitesCount > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-sun/16 px-2.5 py-0.5 text-xs font-semibold text-sun-text tabular-nums">
              <FiAlertTriangle className="size-3" />
              {t("滿倉 {n}", { n: fullSitesCount })}
            </span>
          )}
        </div>

        {production.gatheringSites.length === 0 ? (
          <div className="border-t border-dashed border-line p-4">
            <EmptyState compact>{t("尚未偵測到採礦、伐木或農牧設施。")}</EmptyState>
          </div>
        ) : (
          <div>
            {/* Column Header (Desktop) */}
            {activeSites.length > 0 && (
              <div className="hidden items-center gap-3 border-t border-dashed border-line bg-card-soft/45 px-5 py-2 text-[11px] font-semibold text-ink-muted md:grid md:grid-cols-[minmax(155px,1.2fr)_minmax(130px,1fr)_minmax(145px,1.2fr)_minmax(105px,0.8fr)_auto]">
                <span>{t("設施名")}</span>
                <span>{t("工作帕魯")}</span>
                <span>{t("產出")}</span>
                <span className="text-right">{t("庫存")}</span>
                <span className="w-[158px] text-right">{t("操作")}</span>
              </div>
            )}

            {/* Active Gathering Rows */}
            {activeSites.map(({ site, assignedPals }) => {
              const facLabel = localizeFacilityName(site.mapObjectId);
              const firstOutEnt = site.items[0]
                ? findItem(gameData, itemLowerMap, site.items[0].itemId)
                : undefined;
              return (
                <div
                  key={site.facilityId}
                  className="flex flex-col gap-2 border-t border-dashed border-line px-5 py-2.5 transition-colors hover:bg-card-soft/40 md:grid md:grid-cols-[minmax(155px,1.2fr)_minmax(130px,1fr)_minmax(145px,1.2fr)_minmax(105px,0.8fr)_auto] md:items-center md:gap-3"
                >
                  {/* Line 1 on mobile: Facility + Stock */}
                  <div className="flex min-w-0 items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <FacilityIcon
                        mapObjectId={site.mapObjectId}
                        label={facLabel}
                        fallbackItem={firstOutEnt}
                      />
                      <span className="truncate text-[13px] font-semibold text-ink">
                        {facLabel}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5 md:hidden">
                      {site.isFull9999 && (
                        <span className="rounded-full bg-sun/16 px-2 py-0.5 text-[11px] font-semibold text-sun-text">
                          {t("滿倉")}
                        </span>
                      )}
                      <span className="text-[13px] font-semibold text-ink tabular-nums">
                        {site.totalCount.toLocaleString()}
                      </span>
                    </div>
                  </div>

                  {/* Assigned Pals */}
                  <div className="min-w-0">
                    <AssignedPalChips pals={assignedPals} gameData={gameData} max={3} />
                  </div>

                  {/* Output Items */}
                  <div className="min-w-0">
                    {site.items.length > 0 ? (
                      <ItemChipList
                        items={site.items}
                        gameData={gameData}
                        itemLowerMap={itemLowerMap}
                        max={3}
                        compact
                      />
                    ) : (
                      <span className="text-xs text-ink-muted/60">—</span>
                    )}
                  </div>

                  {/* Stock (Desktop) */}
                  <div className="hidden items-center justify-end gap-2 md:flex">
                    {site.isFull9999 && (
                      <span className="rounded-full bg-sun/16 px-2.5 py-0.5 text-[11px] font-semibold text-sun-text">
                        {t("滿倉")}
                      </span>
                    )}
                    <span className="text-[13px] font-semibold text-ink tabular-nums">
                      {site.totalCount.toLocaleString()}
                    </span>
                  </div>

                  {/* Actions */}
                  <div className="flex shrink-0 items-center justify-end gap-1.5 md:w-[158px]">
                    <button
                      type="button"
                      disabled={!canWrite || actionBusy !== null}
                      onClick={() => onCollectToWarehouse(site)}
                      title={t("將此採集設施產出原子搬運至據點儲物箱")}
                      className={compactActionBtnCls}
                    >
                      <FiBox className="size-3 shrink-0 text-ink-muted" />
                      {actionBusy === `collect:wh:${site.facilityId}` ? "…" : t("入庫")}
                    </button>
                    <button
                      type="button"
                      disabled={!canWrite || actionBusy !== null}
                      onClick={() => onCollectToPlayer(site)}
                      title={
                        onlinePlayerCount > 0
                          ? t("將產出直接收進在線玩家背包")
                          : t("需要至少一名在線玩家才可收進背包")
                      }
                      className={compactActionBtnCls}
                    >
                      <FiArrowDown className="size-3 shrink-0 text-ink-muted" />
                      {actionBusy === `collect:pl:${site.facilityId}` ? "…" : t("背包")}
                    </button>
                  </div>
                </div>
              );
            })}

            {/* Collapsed Idle Gathering Summary Row */}
            {idleSites.length > 0 && (
              <div className="border-t border-dashed border-line">
                <button
                  type="button"
                  onClick={() => setShowIdleGathering((v) => !v)}
                  className="flex w-full items-center justify-between gap-2 px-5 py-2.5 text-left text-[13px] text-ink-muted transition-colors hover:bg-card-soft/45 hover:text-ink"
                >
                  <span className="min-w-0 truncate">
                    <span className="font-semibold text-ink-muted">{t("空閒")} {idleSites.length}：</span>
                    <span>{idleGatheringSummary}</span>
                  </span>
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-card-soft px-2.5 py-0.5 text-[11px] font-medium text-ink-muted tabular-nums">
                    <span>{showIdleGathering ? t("收起") : t("展開")}</span>
                    <FiChevronDown
                      className={`size-3.5 transition-transform ${showIdleGathering ? "rotate-180" : ""}`}
                    />
                  </span>
                </button>
                {showIdleGathering && (
                  <div className="bg-card-soft/25">
                    {idleSites.map(({ site, assignedPals }) => {
                      const facLabel = localizeFacilityName(site.mapObjectId);
                      return (
                        <div
                          key={site.facilityId}
                          className="flex items-center justify-between gap-3 border-t border-dashed border-line/70 px-5 py-2 pl-8 text-xs text-ink-muted md:grid md:grid-cols-[minmax(155px,1.2fr)_minmax(130px,1fr)_minmax(145px,1.2fr)_minmax(105px,0.8fr)_auto]"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <FacilityIcon mapObjectId={site.mapObjectId} label={facLabel} size="size-5" />
                            <span className="truncate font-medium text-ink/85">{facLabel}</span>
                          </div>
                          <div className="min-w-0">
                            <AssignedPalChips pals={assignedPals} gameData={gameData} max={3} />
                          </div>
                          <span className="hidden text-ink-muted/60 md:inline">—</span>
                          <span className="text-right tabular-nums">0</span>
                          <span className="hidden w-[158px] text-right text-ink-muted/60 md:inline">—</span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      {/* 2. Crafting, Smelting & Cooking Stations — Compact Grouped List */}
      <section
        data-monitor-anchor="crafting"
        className={`${surfaceCard} scroll-mt-16 overflow-hidden ${highlightAnchor === "crafting" ? "console-flash" : ""}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="inline-flex items-center gap-2 text-sm font-bold text-ink">
              <GiAnvil className="size-4 text-pal" />
              {t("烹飪、冶煉與製造產線")}
            </h4>
            <span className="rounded-full bg-card-soft px-2 py-0.5 text-[11px] font-semibold text-ink-muted tabular-nums">
              {production.craftingStations.length}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold tabular-nums">
            {statusCounts.producing > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-grass/14 px-2.5 py-0.5 text-grass">
                <span className="size-1.5 rounded-full bg-grass" />
                {t("生產中 {n}", { n: statusCounts.producing })}
              </span>
            )}
            {statusCounts.no_pal > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-sun/16 px-2.5 py-0.5 text-sun-text">
                <span className="size-1.5 rounded-full bg-sun" />
                {t("無帕魯 {n}", { n: statusCounts.no_pal })}
              </span>
            )}
            {statusCounts.missing_materials > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-berry/12 px-2.5 py-0.5 text-berry">
                <span className="size-1.5 rounded-full bg-berry" />
                {t("缺材料 {n}", { n: statusCounts.missing_materials })}
              </span>
            )}
            {statusCounts.idle > 0 && (
              <span className="rounded-full bg-card-soft px-2.5 py-0.5 text-ink-muted">
                {t("空閒 {n}", { n: statusCounts.idle })}
              </span>
            )}
          </div>
        </div>

        {production.craftingStations.length === 0 ? (
          <div className="border-t border-dashed border-line p-4">
            <EmptyState compact>{t("尚未偵測到烹飪、熔爐或流水線設施。")}</EmptyState>
          </div>
        ) : (
          <div>
            {/* Column Header (Desktop) */}
            {stationGroups.length > 0 && (
              <div className="hidden items-center gap-3 border-t border-dashed border-line bg-card-soft/45 px-5 py-2 text-[11px] font-semibold text-ink-muted md:grid md:grid-cols-[minmax(155px,1.2fr)_minmax(130px,1fr)_minmax(135px,1.1fr)_minmax(195px,1.45fr)_minmax(105px,0.85fr)_68px]">
                <span>{t("設施名")}</span>
                <span>{t("工作帕魯")}</span>
                <span>{t("配方 / 產出")}</span>
                <span>{t("進度")}</span>
                <span>{t("庫存")}</span>
                <span className="text-right">{t("操作")}</span>
              </div>
            )}

            {/* Active / Configured Station Rows (Grouped by Facility + Recipe) */}
            {stationGroups.map((group) => {
              const isMulti = group.entries.length > 1;
              const isExpanded = Boolean(expandedGroups[group.key]);
              const facilityName = t(group.facilityKey);
              const sampleMapObjId = group.entries[0]!.station.mapObjectId;
              const recipeEnt = group.activeRecipeId
                ? findItem(gameData, itemLowerMap, group.activeRecipeId)
                : undefined;
              const recipeLabel = group.activeRecipeId
                ? recipeEnt
                  ? displayName(recipeEnt)
                  : group.activeRecipeId
                : null;

              return (
                <div key={group.key} className="border-t border-dashed border-line">
                  <div
                    onClick={isMulti ? () => toggleGroup(group.key) : undefined}
                    className={`flex flex-col gap-2 px-5 py-2.5 transition-colors hover:bg-card-soft/40 md:grid md:grid-cols-[minmax(155px,1.2fr)_minmax(130px,1fr)_minmax(135px,1.1fr)_minmax(195px,1.45fr)_minmax(105px,0.85fr)_68px] md:items-center md:gap-3 ${
                      isMulti ? "cursor-pointer" : ""
                    }`}
                  >
                    {/* Col 1: Facility Icon + Name (+ count if grouped) */}
                    <div className="flex min-w-0 items-center justify-between gap-2 md:justify-start">
                      <div className="flex min-w-0 items-center gap-2">
                        <FacilityIcon
                          mapObjectId={sampleMapObjId}
                          label={facilityName}
                          fallbackItem={recipeEnt}
                        />
                        <span className="truncate text-[13px] font-semibold text-ink">
                          {facilityName}
                        </span>
                        {isMulti && (
                          <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-pal/14 px-2 py-0.5 text-[11px] font-semibold text-pal tabular-nums">
                            ×{group.entries.length}
                            <FiChevronDown
                              className={`size-3 transition-transform ${
                                isExpanded ? "rotate-180" : ""
                              }`}
                            />
                          </span>
                        )}
                      </div>
                      {isMulti && (
                        <span className="shrink-0 text-[11px] font-medium text-ink-muted md:hidden">
                          {isExpanded ? t("收起") : t("明細")}
                        </span>
                      )}
                    </div>

                    {/* Col 2: Assigned Pals */}
                    <div className="min-w-0">
                      <AssignedPalChips pals={group.allPals} gameData={gameData} max={3} />
                    </div>

                    {/* Col 3: Recipe */}
                    <div className="flex min-w-0 items-center gap-2">
                      {recipeLabel ? (
                        <>
                          <ItemThumb ent={recipeEnt} label={recipeLabel} size="size-5" />
                          <span className="truncate text-[13px] font-medium text-ink">{recipeLabel}</span>
                        </>
                      ) : (
                        <span className="text-xs text-ink-muted/60">—</span>
                      )}
                    </div>

                    {/* Col 4: Status & Progress */}
                    <div className="min-w-0">
                      <CraftingProgressCell
                        status={group.primaryStatus}
                        isLoop={group.anyLoop}
                        completedCount={group.groupCompleted}
                        targetCount={group.groupTarget}
                        progressPct={group.groupProgressPct}
                      />
                    </div>

                    {/* Col 5: Output Stock */}
                    <div className="min-w-0">
                      {group.totalOutputs.length > 0 ? (
                        <ItemChipList
                          items={group.totalOutputs}
                          gameData={gameData}
                          itemLowerMap={itemLowerMap}
                          max={2}
                          compact
                        />
                      ) : (
                        <span className="text-xs text-ink-muted/60">—</span>
                      )}
                    </div>

                    {/* Col 6: Expand Action */}
                    <div className="hidden justify-end md:flex">
                      {isMulti ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleGroup(group.key);
                          }}
                          className="inline-flex h-7 items-center gap-0.5 rounded-full bg-card-soft px-3 text-xs font-medium text-ink-muted transition hover:bg-line hover:text-pal"
                        >
                          {isExpanded ? t("收起") : t("明細")}
                        </button>
                      ) : (
                        <span className="text-xs text-ink-muted/45">—</span>
                      )}
                    </div>
                  </div>

                  {/* Expanded Per-Unit Detail Rows */}
                  {isMulti && isExpanded && (
                    <div className="bg-card-soft/25">
                      {group.entries.map(({ station: st, assignedPals, status }, idx) => (
                        <div
                          key={st.facilityId}
                          className="flex flex-col gap-1 border-t border-dashed border-line/70 px-5 py-2 pl-10 text-xs md:grid md:grid-cols-[minmax(155px,1.2fr)_minmax(130px,1fr)_minmax(135px,1.1fr)_minmax(195px,1.45fr)_minmax(105px,0.85fr)_68px] md:items-center md:gap-3"
                        >
                          <span className="truncate font-medium text-ink-muted tabular-nums">
                            {facilityName} #{idx + 1}
                          </span>
                          <div className="min-w-0">
                            <AssignedPalChips pals={assignedPals} gameData={gameData} max={3} />
                          </div>
                          <div className="flex min-w-0 items-center gap-1.5">
                            {recipeLabel ? (
                              <>
                                <ItemThumb ent={recipeEnt} label={recipeLabel} size="size-5" />
                                <span className="truncate text-xs text-ink-muted">{recipeLabel}</span>
                              </>
                            ) : (
                              <span className="text-ink-muted/60">—</span>
                            )}
                          </div>
                          <div className="min-w-0">
                            <CraftingProgressCell
                              status={status}
                              isLoop={isLoopCraftTarget(st.targetCount)}
                              completedCount={st.completedCount}
                              targetCount={st.targetCount}
                              progressPct={st.progressPct}
                            />
                          </div>
                          <div className="min-w-0">
                            {st.outputItems.length > 0 ? (
                              <ItemChipList
                                items={st.outputItems}
                                gameData={gameData}
                                itemLowerMap={itemLowerMap}
                                max={2}
                                compact
                              />
                            ) : (
                              <span className="text-xs text-ink-muted/60">—</span>
                            )}
                          </div>
                          <span className="hidden text-right text-ink-muted/45 md:inline">—</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}

            {/* Collapsed Idle Crafting Stations Summary Row */}
            {idleStations.length > 0 && (
              <div className="border-t border-dashed border-line">
                <button
                  type="button"
                  onClick={() => setShowIdleStations((v) => !v)}
                  className="flex w-full items-center justify-between gap-2 px-5 py-2.5 text-left text-[13px] text-ink-muted transition-colors hover:bg-card-soft/45 hover:text-ink"
                >
                  <span className="min-w-0 truncate">
                    <span className="font-semibold text-ink-muted">{t("空閒")} {idleStations.length}：</span>
                    <span>{idleStationsSummary}</span>
                  </span>
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-card-soft px-2.5 py-0.5 text-[11px] font-medium text-ink-muted tabular-nums">
                    <span>{showIdleStations ? t("收起") : t("展開")}</span>
                    <FiChevronDown
                      className={`size-3.5 transition-transform ${showIdleStations ? "rotate-180" : ""}`}
                    />
                  </span>
                </button>
                {showIdleStations && (
                  <div className="bg-card-soft/25">
                    {idleStations.map(({ station: st, facilityKey }) => {
                      const label = t(facilityKey);
                      return (
                        <div
                          key={st.facilityId}
                          className="flex items-center justify-between gap-3 border-t border-dashed border-line/70 px-5 py-2 pl-8 text-xs text-ink-muted"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <FacilityIcon mapObjectId={st.mapObjectId} label={label} size="size-5" />
                            <span className="truncate font-medium text-ink/85">{label}</span>
                          </div>
                          <CraftingStatusPill status="idle" />
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   Section D (Part 2): Unified Compact Logistics & Base Systems Card
   ═══════════════════════════════════════════════════════════════════════════ */

function CompactLogisticsAndFacilitiesCard({
  camp,
  workerById,
  gameData,
  itemLowerMap,
  highlightAnchor,
  canWrite,
  onOpenRestock,
}: {
  camp: MonitorBaseCamp;
  workerById: Map<string, MonitorWorkerPal>;
  gameData: GameData | null;
  itemLowerMap: Map<string, GameEntity>;
  highlightAnchor: string | null;
  canWrite: boolean;
  onOpenRestock: (target: RestockTarget) => void;
}) {
  const { logistics, production } = camp;
  const medEmpty = !logistics.hasMedicineBox || logistics.medicineTotalCount === 0;
  const feedEmpty = logistics.totalFoodCount === 0;
  const feedLow = !feedEmpty && logistics.totalFoodCount < 100;
  const [showEmptyIncubators, setShowEmptyIncubators] = useState(false);

  const { activeIncubators, emptyIncubators } = useMemo(() => {
    const active: typeof production.incubators = [];
    const empty: typeof production.incubators = [];
    for (const inc of production.incubators) {
      if (inc.eggItemId || inc.ready) active.push(inc);
      else empty.push(inc);
    }
    active.sort((a, b) => Number(b.ready) - Number(a.ready));
    return { activeIncubators: active, emptyIncubators: empty };
  }, [production.incubators]);
  const collapseEmptyIncubators = emptyIncubators.length > 0;
  const visibleIncubators =
    !collapseEmptyIncubators || showEmptyIncubators
      ? [...activeIncubators, ...emptyIncubators]
      : activeIncubators;

  const powerPct = production.power.chargePct;
  const powerTone =
    powerPct !== null && powerPct < 20
      ? { text: "text-berry", bar: "bg-berry" }
      : powerPct !== null && powerPct < 50
        ? { text: "text-sun-text", bar: "bg-sun" }
        : { text: "text-grass", bar: "bg-grass" };
  const cakeEnt = findItem(gameData, itemLowerMap, "Cake");

  return (
    <section className={`${surfaceCard} overflow-hidden`}>
      <div className="flex items-center justify-between gap-2 px-5 py-3">
        <h3 className="inline-flex items-center gap-2 text-sm font-bold text-ink">
          <FiHome className="size-4 text-pal" />
          {t("後勤與基礎設施")}
        </h3>
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
            logistics.monitoringStandPresent
              ? "bg-grass/14 text-grass"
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

      <div className="text-[13px]">
        {/* 1. Feed Box */}
        <div
          data-monitor-anchor="feed"
          className={`flex scroll-mt-16 flex-col gap-2 border-t border-dashed border-line px-5 py-2.5 ${highlightAnchor === "feed" ? "console-flash" : ""}`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FacilityIcon mapObjectId="FeedBox" label={t("飼料箱")} size="size-6" />
              <span className="font-semibold text-ink">{t("飼料箱")}</span>
              <span className="text-xs text-ink-muted tabular-nums">
                ×{logistics.feedBoxes.length}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums ${
                  feedEmpty
                    ? "bg-berry/12 text-berry"
                    : feedLow
                      ? "bg-sun/16 text-sun-text"
                      : "bg-grass/14 text-grass"
                }`}
              >
                {t("{n} 份", { n: logistics.totalFoodCount.toLocaleString() })}
              </span>
              {logistics.feedBoxes.length > 0 && (
                <button
                  type="button"
                  disabled={!canWrite}
                  onClick={() =>
                    onOpenRestock({
                      targetType: "feed_box",
                      title: t("飼料箱"),
                      targetFacilityId: logistics.feedBoxes[0]?.facilityId,
                      targetContainerId: logistics.feedBoxes[0]?.containerId,
                    })
                  }
                  title={t("從據點倉庫補充料理到飼料箱")}
                  className={compactActionBtnCls}
                >
                  <FiArrowUp className="size-3 text-ink-muted" />
                  {t("補貨")}
                </button>
              )}
            </div>
          </div>
          {logistics.foodBreakdown.length > 0 ? (
            <div className="pl-8">
              <ItemChipList
                items={logistics.foodBreakdown}
                gameData={gameData}
                itemLowerMap={itemLowerMap}
                max={6}
                compact
              />
            </div>
          ) : (
            <p className="pl-8 text-xs font-medium text-berry">
              {t("飼料箱目前沒有食物！請儘快補充以免帕魯飢餓掉 SAN。")}
            </p>
          )}
        </div>

        {/* 2. Medicine Box */}
        <div
          data-monitor-anchor="med"
          className={`flex scroll-mt-16 flex-col gap-2 border-t border-dashed border-line px-5 py-2.5 ${highlightAnchor === "med" ? "console-flash" : ""}`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FacilityIcon mapObjectId="MedicineBox" label={t("醫藥箱")} size="size-6" />
              <span className="font-semibold text-ink">{t("醫藥箱")}</span>
            </div>
            <div className="flex items-center gap-2">
              {medEmpty ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-berry/12 px-2.5 py-0.5 text-xs font-semibold text-berry">
                  <FiAlertCircle className="size-3" />
                  {logistics.hasMedicineBox ? t("已空 · 請補藥") : t("未建造")}
                </span>
              ) : (
                <span className="rounded-full bg-grass/14 px-2.5 py-0.5 text-xs font-semibold text-grass tabular-nums">
                  {t("{n} 份", { n: logistics.medicineTotalCount.toLocaleString() })}
                </span>
              )}
              {logistics.hasMedicineBox && (
                <button
                  type="button"
                  disabled={!canWrite}
                  onClick={() =>
                    onOpenRestock({
                      targetType: "medicine_box",
                      title: t("醫藥箱"),
                      targetFacilityId: logistics.medicineBoxes[0]?.facilityId,
                      targetContainerId: logistics.medicineBoxes[0]?.containerId,
                    })
                  }
                  title={t("從據點倉庫補充藥品到醫藥箱")}
                  className={compactActionBtnCls}
                >
                  <FiArrowUp className="size-3 text-ink-muted" />
                  {t("補貨")}
                </button>
              )}
            </div>
          </div>
          {logistics.medicineItems.length > 0 ? (
            <div className="pl-8">
              <ItemChipList
                items={logistics.medicineItems}
                gameData={gameData}
                itemLowerMap={itemLowerMap}
                max={6}
                compact
              />
            </div>
          ) : (
            <p className="pl-8 text-xs font-medium text-berry">
              {logistics.hasMedicineBox
                ? t("醫藥箱庫存為 0，生病帕魯將無法自行服藥康復！")
                : t("尚未偵測到醫藥箱設施，建議建造並備妥各類藥品。")}
            </p>
          )}
        </div>

        {/* 3. Life & Recovery (Beds & Hot Springs) */}
        <div className="grid grid-cols-1 border-t border-dashed border-line sm:grid-cols-2">
          <div
            data-monitor-anchor="beds"
            className={`flex scroll-mt-16 flex-col gap-1 px-5 py-2.5 ${
              logistics.beds.deficit > 0 ? "bg-berry/5" : ""
            } ${highlightAnchor === "beds" ? "console-flash" : ""}`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 font-semibold text-ink">
                <FacilityIcon mapObjectId="LargePalBed" label={t("床位")} size="size-6" />
                {t("床位")}
              </span>
              <div className="flex items-center gap-1.5 tabular-nums">
                <span className="font-semibold text-ink">
                  {logistics.beds.total}
                  <span className="font-normal text-ink-muted"> / {logistics.beds.workers}</span>
                </span>
                {logistics.beds.deficit > 0 && (
                  <span className="rounded-full bg-berry/12 px-2 py-0.5 text-[11px] font-semibold text-berry">
                    -{logistics.beds.deficit}
                  </span>
                )}
              </div>
            </div>
            {Object.keys(logistics.beds.byType).length > 0 && (
              <p className="truncate pl-8 text-xs text-ink-muted tabular-nums">
                {Object.entries(logistics.beds.byType)
                  .map(([k, count]) => `${localizeFacilityName(k)} ×${count}`)
                  .join(" · ")}
              </p>
            )}
          </div>

          <div
            data-monitor-anchor="springs"
            className={`flex scroll-mt-16 flex-col gap-1 border-t border-dashed border-line px-5 py-2.5 sm:border-t-0 sm:border-l ${highlightAnchor === "springs" ? "console-flash" : ""}`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 font-semibold text-ink">
                <FacilityIcon mapObjectId="HotSpring2" label={t("溫泉")} size="size-6" />
                {t("溫泉")}
              </span>
              <div className="flex items-center gap-1.5 tabular-nums">
                <span className="font-semibold text-ink">
                  {logistics.hotSprings.total}{" "}
                  <span className="font-normal text-ink-muted">{t("座")}</span>
                </span>
                {logistics.hotSprings.workersPerSpring !== null && (
                  <span className="rounded-full bg-card-soft px-2 py-0.5 text-[11px] font-medium text-ink-muted">
                    1:{logistics.hotSprings.workersPerSpring.toFixed(1)}
                  </span>
                )}
              </div>
            </div>
            <p className="truncate pl-8 text-xs text-ink-muted tabular-nums">
              {logistics.hotSprings.total === 0 ? (
                <span className="font-medium text-sun-text">{t("尚未建造溫泉")}</span>
              ) : (
                [
                  logistics.hotSprings.highGrade > 0
                    ? `${t("高級溫泉")} ×${logistics.hotSprings.highGrade}`
                    : null,
                  logistics.hotSprings.regular > 0
                    ? `${t("溫泉")} ×${logistics.hotSprings.regular}`
                    : null,
                ]
                  .filter(Boolean)
                  .join(" · ")
              )}
            </p>
          </div>
        </div>

        {/* 4. Power System */}
        <div
          data-monitor-anchor="power"
          className={`flex scroll-mt-16 items-center justify-between gap-3 border-t border-dashed border-line px-5 py-2.5 ${highlightAnchor === "power" ? "console-flash" : ""}`}
        >
          <div className="flex items-center gap-2">
            <FacilityIcon mapObjectId="ElectricGenerator" label={t("電力")} size="size-6" />
            <span className="font-semibold text-ink">{t("電力")}</span>
            {production.power.generators.length > 0 && (
              <span className="text-xs text-ink-muted tabular-nums">
                ×{production.power.generators.length}
              </span>
            )}
          </div>
          {production.power.hasGenerator && powerPct !== null ? (
            <div className="flex items-center gap-2.5">
              <div className="h-2 w-24 overflow-hidden rounded-full bg-card-soft sm:w-32">
                <div
                  className={`h-full rounded-full transition-[width] ${powerTone.bar}`}
                  style={{ width: `${Math.max(0, Math.min(100, powerPct))}%` }}
                />
              </div>
              <span className={`w-10 text-right font-semibold tabular-nums ${powerTone.text}`}>
                {Math.round(powerPct)}%
              </span>
            </div>
          ) : (
            <span className="text-xs text-ink-muted">{t("無發電機")}</span>
          )}
        </div>

        {/* 5. Lab Research */}
        <div
          data-monitor-anchor="lab"
          className={`flex scroll-mt-16 flex-wrap items-center justify-between gap-2 border-t border-dashed border-line px-5 py-2.5 ${
            production.labResearch?.readyToClaim ? "bg-grass/6" : ""
          } ${highlightAnchor === "lab" ? "console-flash" : ""}`}
        >
          <div className="flex min-w-0 items-center gap-2">
            <FacilityIcon mapObjectId="LabResearch" label={t("研究")} size="size-6" />
            <span className="shrink-0 font-semibold text-ink">{t("研究")}</span>
            {production.labResearch?.hasLab && production.labResearch.currentResearchId && (
              <span className="truncate text-xs text-ink-muted">
                ·{" "}
                {(() => {
                  const r =
                    gameData?.researchById.get(production.labResearch.currentResearchId!) ??
                    gameData?.researchById.get(
                      production.labResearch.currentResearchId!.toLowerCase(),
                    );
                  return r ? displayName(r) : production.labResearch.currentResearchId;
                })()}
              </span>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2 tabular-nums">
            {production.labResearch?.readyToClaim ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-grass/14 px-2.5 py-0.5 text-[11px] font-semibold text-grass">
                <FiCheckCircle className="size-3" /> {t("100% 可領取！")}
              </span>
            ) : production.labResearch?.hasLab ? (
              <>
                {production.labResearch.currentResearchId &&
                  production.labResearch.progressPct !== null && (
                    <div className="flex items-center gap-1.5">
                      <div className="h-2 w-16 overflow-hidden rounded-full bg-card-soft">
                        <div
                          className="h-full rounded-full bg-pal"
                          style={{
                            width: `${Math.max(0, Math.min(100, production.labResearch.progressPct))}%`,
                          }}
                        />
                      </div>
                      <span className="text-xs font-semibold text-pal">
                        {Math.round(production.labResearch.progressPct)}%
                      </span>
                    </div>
                  )}
                <span className="text-xs text-ink-muted">
                  {t("已完成 {n} 項", { n: production.labResearch.completedCount })}
                </span>
              </>
            ) : (
              <span className="text-xs text-ink-muted">{t("未建造")}</span>
            )}
          </div>
        </div>

        {/* 6. Expeditions */}
        {production.expeditions.map((exp) => (
          <div
            key={exp.facilityId}
            className="flex flex-wrap items-center justify-between gap-2 border-t border-dashed border-line px-5 py-2.5"
          >
            <div className="flex min-w-0 items-center gap-2">
              <FacilityIcon mapObjectId={exp.mapObjectId} label={t("遠征")} size="size-6" />
              <span className="shrink-0 font-semibold text-ink">{t("遠征")}</span>
              {exp.expeditionId && (
                <span className="truncate text-xs text-ink-muted">· {exp.expeditionId}</span>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-2 tabular-nums">
              {exp.status === "completed" ? (
                <span className="rounded-full bg-grass/14 px-2.5 py-0.5 text-[11px] font-semibold text-grass">
                  {t("已完成 · 可領取")}
                </span>
              ) : exp.status === "running" ? (
                <>
                  {exp.progressPct !== null && (
                    <div className="flex items-center gap-1.5">
                      <div className="h-2 w-16 overflow-hidden rounded-full bg-card-soft">
                        <div
                          className="h-full rounded-full bg-pal"
                          style={{ width: `${Math.max(0, Math.min(100, exp.progressPct))}%` }}
                        />
                      </div>
                      <span className="text-xs font-semibold text-pal">
                        {Math.round(exp.progressPct)}%
                      </span>
                    </div>
                  )}
                  <span className="text-xs text-ink-muted">
                    {fmtSeconds(exp.remainingSeconds)}
                  </span>
                </>
              ) : (
                <span className="text-xs text-ink-muted">{t("待命中")}</span>
              )}
            </div>
          </div>
        ))}

        {/* 7. Incubators — Tight Single-Line Rows Matching Logistics Density */}
        {visibleIncubators.map((inc, idx) => {
          const eggEnt = inc.eggItemId
            ? findItem(gameData, itemLowerMap, inc.eggItemId)
            : undefined;
          const eggLabel = inc.eggItemId
            ? eggEnt
              ? displayName(eggEnt)
              : inc.eggItemId
            : t("空孵化器");
          return (
            <div
              key={inc.facilityId}
              className={`flex flex-wrap items-center justify-between gap-2 border-t border-dashed border-line px-5 py-2.5 ${
                inc.ready ? "bg-grass/6" : ""
              }`}
            >
              <div className="flex min-w-0 items-center gap-2">
                {eggEnt ? (
                  <ItemThumb ent={eggEnt} label={eggLabel} size="size-6" />
                ) : (
                  <FacilityIcon mapObjectId={inc.mapObjectId} label={t("孵化器")} size="size-6" />
                )}
                <span className="shrink-0 font-semibold text-ink">{t("孵化器")}</span>
                <span className="truncate text-xs text-ink-muted">· {eggLabel}</span>
              </div>
              <div className="flex shrink-0 items-center gap-2 text-xs text-ink-muted tabular-nums">
                {inc.ready ? (
                  <span className="rounded-full bg-grass/14 px-2.5 py-0.5 text-[11px] font-semibold text-grass">
                    {t("可孵化！")}
                  </span>
                ) : inc.eggItemId ? (
                  <>
                    {inc.temperatureStatus && (
                      <span className="inline-flex items-center gap-0.5">
                        <FiThermometer className="size-3" />
                        {localizeTemperatureStatus(inc.temperatureStatus)}
                      </span>
                    )}
                    <span className="font-semibold text-pal">
                      {inc.progressPct !== null
                        ? `${Math.round(inc.progressPct)}%`
                        : fmtSeconds(inc.remainingSeconds)}
                    </span>
                  </>
                ) : (
                  <span>{t("空閒")}</span>
                )}
                {idx === 0 && collapseEmptyIncubators && (
                  <button
                    type="button"
                    onClick={() => setShowEmptyIncubators((v) => !v)}
                    className="rounded-full bg-card-soft px-2 py-0.5 text-[11px] font-medium text-ink-muted transition hover:bg-line hover:text-ink"
                  >
                    {showEmptyIncubators
                      ? t("收起空位")
                      : t("+{n} 空", { n: emptyIncubators.length })}
                  </button>
                )}
              </div>
            </div>
          );
        })}

        {/* 8. Breeding Farms — Tight Single-Line Rows with Parent Avatars & Cake Icon */}
        {production.breedingFarms.map((bf, idx) => {
          const parents = bf.parentInstanceIds
            .map((id) => workerById.get(id))
            .filter((w): w is MonitorWorkerPal => Boolean(w));
          return (
            <div
              key={bf.facilityId}
              className="flex flex-wrap items-center justify-between gap-2 border-t border-dashed border-line px-5 py-2.5"
            >
              <div className="flex min-w-0 items-center gap-2">
                <FacilityIcon mapObjectId={bf.mapObjectId} label={t("配種牧場")} size="size-6" />
                <span className="shrink-0 font-semibold text-ink">
                  {production.breedingFarms.length > 1
                    ? t("配種牧場 #{n}", { n: idx + 1 })
                    : t("配種牧場")}
                </span>
                {parents.length > 0 ? (
                  <AssignedPalChips pals={parents} gameData={gameData} max={2} />
                ) : (
                  <span className="text-xs text-ink-muted tabular-nums">
                    {t("親代 {n}/2", { n: bf.parentInstanceIds.length })}
                  </span>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-1.5 tabular-nums">
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                    bf.cakeCount === 0
                      ? "bg-sun/16 text-sun-text"
                      : "bg-card-soft text-ink"
                  }`}
                >
                  <ItemThumb ent={cakeEnt} label={t("蛋糕")} size="size-4" />
                  ×{bf.cakeCount}
                </span>
                {bf.eggCount > 0 && (
                  <span className="rounded-full bg-pal/14 px-2 py-0.5 text-[11px] font-semibold text-pal">
                    {t("蛋 ×{n}", { n: bf.eggCount })}
                  </span>
                )}
                {bf.progressPct !== null && (
                  <span className="text-xs font-semibold text-pal">{Math.round(bf.progressPct)}%</span>
                )}
                <button
                  type="button"
                  disabled={!canWrite}
                  onClick={() =>
                    onOpenRestock({
                      targetType: "breeding",
                      title: t("配種牧場 #{n}", { n: idx + 1 }),
                      targetFacilityId: bf.facilityId,
                      targetContainerId: bf.containerId,
                    })
                  }
                  title={t("從據點倉庫補充蛋糕到配種牧場")}
                  className={compactActionBtnCls}
                >
                  <FiArrowUp className="size-3 text-ink-muted" />
                  {t("補貨")}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   Section C: Dedicated 2D Base Camp Live Map (SVG Top-Down View)
   ═══════════════════════════════════════════════════════════════════════════ */

function BaseCampMapCard({
  camp,
  campHibernated,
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
  campHibernated: boolean;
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
    <section className={`${surfaceCard} flex flex-col overflow-hidden`}>
      <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
        <h3 className="inline-flex items-center gap-2 text-sm font-bold text-ink">
          <FiCompass className="size-4 text-pal" />
          {t("2D 據點即時平面圖")}
        </h3>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleFacilities}
            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums transition ${
              showFacilities ? "bg-pal/14 text-pal" : "bg-card-soft text-ink-muted hover:text-ink"
            }`}
          >
            {t("設施")} {camp.facilities.length}
          </button>
          <button
            type="button"
            onClick={onToggleOnlyAlertPals}
            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold transition ${
              onlyAlertPals ? "bg-berry/12 text-berry" : "bg-card-soft text-ink-muted hover:text-ink"
            }`}
          >
            {t("只看異常")}
          </button>
        </div>
      </div>

      {/* SVG Canvas — Warm Meadow Gradient, Full Unclipped Fit */}
      <div className="px-4 pb-3.5">
        <div
          className="relative flex h-[340px] w-full items-center justify-center rounded-[14px] p-2 sm:h-[380px]"
          style={{
            background:
              "radial-gradient(circle, var(--color-map-inner) 0%, var(--color-map-mid) 60%, var(--color-map-outer) 100%)",
          }}
        >
          <svg
            viewBox="-134 -134 268 268"
            preserveAspectRatio="xMidYMid meet"
            className="size-full select-none"
            onClick={() => onSelectPal(null)}
          >
            <defs>
              <radialGradient id="monitor-camp-bg" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="var(--color-pal)" stopOpacity="0.10" />
                <stop offset="82%" stopColor="var(--color-pal)" stopOpacity="0.03" />
                <stop offset="100%" stopColor="var(--color-pal)" stopOpacity="0" />
              </radialGradient>
              {positionedPals.map((w) => (
                <clipPath
                  key={`clip-${w.instanceId}`}
                  id={`pal-clip-${w.instanceId.replace(/[^a-zA-Z0-9_-]/g, "")}`}
                >
                  <circle cx="0" cy="0" r="8.5" />
                </clipPath>
              ))}
            </defs>

            <line x1="-116" y1="0" x2="116" y2="0" stroke="var(--color-line)" strokeWidth="0.7" strokeDasharray="3 3" />
            <line x1="0" y1="-116" x2="0" y2="116" stroke="var(--color-line)" strokeWidth="0.7" strokeDasharray="3 3" />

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

            <text x="0" y="-120" textAnchor="middle" fontSize="8" fontWeight="700" fill="var(--color-ink-muted)">
              N
            </text>
            <text x="0" y="126" textAnchor="middle" fontSize="8" fontWeight="700" fill="var(--color-ink-muted)">
              S
            </text>
            <text x="122" y="3" textAnchor="middle" fontSize="8" fontWeight="700" fill="var(--color-ink-muted)">
              E
            </text>
            <text x="-122" y="3" textAnchor="middle" fontSize="8" fontWeight="700" fill="var(--color-ink-muted)">
              W
            </text>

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

            <circle cx="0" cy="0" r="3" fill="var(--color-pal)" stroke="var(--color-card)" strokeWidth="1.2" />

            {positionedPals.map((pal) => {
              const pos = pal.position!;
              const { cx, cy, edgeX, edgeY, outside } = toSvg(pos.normX, pos.normY);
              const isAlert = !!pal.sickness || pos.stuckSuspected || pos.outOfBounds;
              const isSelected = activePalId === pal.instanceId;
              const hit = findCharacter(gameData, pal.characterId);
              const eff = resolveEffectiveAction(pal, campHibernated);
              const dotColor = isAlert
                ? "#ef6a6a"
                : pal.san !== null && pal.san < 50
                  ? "#f2b64f"
                  : ACTION_META[eff.category].dotColor;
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
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-4 text-center">
              <span className="rounded-lg bg-card/90 px-3 py-1.5 text-[11px] font-semibold text-ink-muted shadow">
                {onlyAlertPals
                  ? t("目前沒有異常或卡點的帕魯")
                  : t("尚無帕魯即時座標（需橋接連線或存檔座標）")}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Hover / Selected Inspector Bar */}
      <div className="border-t border-dashed border-line px-5 py-2.5">
        {activePal ? (
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              {(() => {
                const hit = findCharacter(gameData, activePal.characterId);
                const name = activePal.nickname || (hit ? displayName(hit.entity) : activePal.characterId);
                return <PalAvatar iconUrl={hit?.iconUrl} name={name} size="size-7" />;
              })()}
              <div className="min-w-0 text-[11px]">
                <p className="truncate font-semibold text-ink">
                  {(() => {
                    const hit = findCharacter(gameData, activePal.characterId);
                    return activePal.nickname || (hit ? displayName(hit.entity) : activePal.characterId);
                  })()}{" "}
                  <span className="text-ink-muted tabular-nums">Lv.{activePal.level}</span>
                </p>
                <p className="truncate text-ink-muted tabular-nums">
                  {(() => {
                    const eff = resolveEffectiveAction(activePal, campHibernated);
                    const lbl = formatActionLabel(eff.category, eff.targetFacilityType);
                    return lbl.facility ? `${lbl.primary} · ${lbl.facility}` : lbl.primary;
                  })()}
                  {activePal.san !== null ? ` · SAN ${Math.round(activePal.san)}` : ""}
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={!canWrite || !!actionBusy}
              onClick={() => onRecallPal(activePal)}
              className={compactActionBtnCls}
            >
              <FiRotateCcw className="size-2.5" /> {t("召回")}
            </button>
          </div>
        ) : hoveredFac ? (
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <div className="min-w-0">
              <p className="truncate font-semibold text-ink">{localizeFacilityName(hoveredFac.mapObjectId)}</p>
              <p className="truncate text-ink-muted">
                {t(FACILITY_CATEGORY_LABEL[hoveredFac.category])}
                {hoveredFac.badge ? ` · ${hoveredFac.badge}` : ""}
                {hoveredFac.assignedWorkerIds.length > 0
                  ? ` · ${t("已指派 {n} 隻", { n: hoveredFac.assignedWorkerIds.length })}`
                  : ""}
              </p>
            </div>
            <span className="shrink-0 text-[10px] text-ink-muted tabular-nums">
              ({Math.round(hoveredFac.position.relX)}, {Math.round(hoveredFac.position.relY)})
            </span>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-medium text-ink-muted">
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-full bg-grass" /> {t("工作中")}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-full bg-hibernated" /> {t("掛機")}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-full bg-sun" /> {t("低 SAN / 發呆")}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-full bg-berry" /> {t("生病 / 卡點")}
            </span>
          </div>
        )}
      </div>
    </section>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   Shared Item Thumbnail & Chips
   ═══════════════════════════════════════════════════════════════════════════ */

function ItemThumb({
  ent,
  label,
  size = "size-6",
}: {
  ent?: GameEntity;
  label?: string;
  size?: string;
}) {
  const [failed, setFailed] = useState(false);
  const name = label || (ent ? displayName(ent) : "");
  return (
    <span
      className={`inline-grid ${size} shrink-0 place-items-center overflow-hidden rounded-[6px] bg-card-soft p-0.5 text-[10px] font-bold text-ink-muted`}
      title={name || undefined}
    >
      {ent?.icon && !failed ? (
        <img
          src={itemIconUrl(ent.icon)}
          alt={name}
          className="size-full object-contain"
          onError={() => setFailed(true)}
        />
      ) : (
        <span className="grid size-full place-items-center rounded-full bg-line/70 text-[9px] font-bold text-ink">
          {initialChar(name)}
        </span>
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
  compact = false,
}: {
  items: MonitorItemStack[];
  gameData: GameData | null;
  itemLowerMap: Map<string, GameEntity>;
  max?: number;
  highlightMax?: number;
  compact?: boolean;
}) {
  const shown = items.slice(0, max);
  const rest = items.length - shown.length;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {shown.map((st, idx) => {
        const ent = findItem(gameData, itemLowerMap, st.itemId);
        const label = ent ? displayName(ent) : st.itemId;
        const full = highlightMax !== undefined && st.count >= highlightMax;
        return (
          <span
            key={`${st.itemId}-${idx}`}
            className={`inline-flex items-center gap-1.5 rounded-full ${
              compact ? "py-0.5 pr-2.5 pl-1 text-xs" : "py-0.5 pr-3 pl-1 text-xs"
            } font-medium ${
              full
                ? "bg-sun/16 text-sun-text"
                : "bg-card-soft/75 text-ink"
            }`}
            title={label}
          >
            <ItemThumb ent={ent} label={label} size="size-5" />
            <span className="max-w-28 truncate">{label}</span>
            <span className="text-xs font-semibold text-ink-muted tabular-nums">
              ×{st.count.toLocaleString()}
            </span>
          </span>
        );
      })}
      {rest > 0 && (
        <span className="rounded-full bg-card-soft px-2 py-0.5 text-[11px] font-semibold text-ink-muted tabular-nums">
          +{rest}
        </span>
      )}
    </div>
  );
}
