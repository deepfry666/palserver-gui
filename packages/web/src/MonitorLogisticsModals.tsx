import { useCallback, useEffect, useMemo, useState } from "react";
import {
  FiArrowDown,
  FiArrowUp,
  FiBox,
  FiCheck,
  FiLayers,
  FiPackage,
  FiRefreshCw,
  FiSearch,
  FiUser,
  FiX,
} from "react-icons/fi";
import {
  GiCrown,
  GiMeal,
  GiMedicines,
} from "react-icons/gi";
import type {
  MonitorBaseCamp,
  MonitorOnlinePlayer,
  MonitorPlayerInventory,
  MonitorProductionSite,
  MonitorWarehouseItem,
  WorkSuitabilityType,
} from "@palserver/shared";
import type { AgentClient } from "./api";
import { displayName, itemIconUrl, type GameData, type GameEntity } from "./gameData";
import { t } from "./i18n";
import { EmptyState, Select, btn, btnGhost, errorCls, inputCls } from "./ui";

/* ── Schedule Preset persistence (localStorage per instance + camp) ── */

export interface MonitorSchedulePreset {
  id: string;
  name: string;
  createdAt: string;
  /** palInstanceId -> WorkSuitabilityType -> enabled */
  matrix: Record<string, Partial<Record<WorkSuitabilityType, boolean>>>;
}

function presetStorageKey(instanceId: string, baseCampId: string): string {
  return `palserver.monitor.presets.${instanceId}.${baseCampId}`;
}

export function loadSchedulePresets(instanceId: string, baseCampId: string): MonitorSchedulePreset[] {
  try {
    const raw = window.localStorage.getItem(presetStorageKey(instanceId, baseCampId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (p): p is MonitorSchedulePreset =>
        Boolean(p && typeof p === "object" && typeof (p as MonitorSchedulePreset).id === "string" && typeof (p as MonitorSchedulePreset).name === "string"),
    );
  } catch {
    return [];
  }
}

export function saveSchedulePresets(
  instanceId: string,
  baseCampId: string,
  presets: MonitorSchedulePreset[],
): void {
  try {
    window.localStorage.setItem(presetStorageKey(instanceId, baseCampId), JSON.stringify(presets));
  } catch {
    // ignore quota errors
  }
}

/* ── Shared Item Thumb ── */

function ModalItemThumb({ ent, size = "size-8" }: { ent?: GameEntity; size?: string }) {
  if (ent?.icon) {
    return (
      <img
        src={itemIconUrl(ent.icon)}
        alt=""
        loading="lazy"
        className={`${size} shrink-0 rounded-lg border border-line/70 bg-card object-contain p-0.5`}
      />
    );
  }
  return (
    <span
      className={`${size} inline-flex shrink-0 items-center justify-center rounded-lg border border-line/70 bg-card text-ink-muted`}
    >
      <FiPackage className="size-4" />
    </span>
  );
}

function findItemEntity(
  gameData: GameData | null,
  itemLowerMap: Map<string, GameEntity>,
  itemId: string,
): GameEntity | undefined {
  if (!gameData) return undefined;
  return gameData.itemById.get(itemId) ?? itemLowerMap.get(itemId.toLowerCase());
}

/* ── 1. Warehouse -> Online Player Popover/Modal ── */

export function WarehouseTakeModal({
  api,
  instanceId,
  camp,
  item,
  scope,
  onlinePlayers,
  gameData,
  itemLowerMap,
  onClose,
  onSuccess,
}: {
  api: AgentClient;
  instanceId: string;
  camp: MonitorBaseCamp;
  item: MonitorWarehouseItem;
  scope: "chests" | "guild";
  onlinePlayers: MonitorOnlinePlayer[];
  gameData: GameData | null;
  itemLowerMap: Map<string, GameEntity>;
  onClose: () => void;
  onSuccess: (message: string) => void;
}) {
  const [playerUId, setPlayerUId] = useState(onlinePlayers[0]?.playerUId ?? "");
  const [count, setCount] = useState(Math.min(100, item.totalCount));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!playerUId && onlinePlayers.length > 0) {
      setPlayerUId(onlinePlayers[0].playerUId);
    }
  }, [onlinePlayers, playerUId]);

  const ent = findItemEntity(gameData, itemLowerMap, item.itemId);
  const label = ent ? displayName(ent) : item.itemId;
  const quickAmounts = [
    { label: "1", value: 1 },
    { label: "10", value: 10 },
    { label: t("1組"), value: Math.min(100, item.totalCount) },
    { label: t("全部"), value: item.totalCount },
  ];

  const handleSubmit = async () => {
    if (!playerUId) return;
    const safeCount = Math.max(1, Math.min(item.totalCount, Math.floor(count || 0)));
    setBusy(true);
    setErr(null);
    try {
      const res = await api.monitorWarehouseToPlayer(instanceId, {
        baseCampId: camp.id,
        playerUId,
        itemId: item.itemId,
        count: safeCount,
        ...(scope === "guild" && camp.warehouse.guildChest
          ? { containerId: camp.warehouse.guildChest.containerId, includeGuildChest: true }
          : {}),
      });
      const moved = Number((res.applied as { movedCount?: number } | undefined)?.movedCount ?? safeCount);
      const deductions = (res.applied as { deductions?: Array<{ count: number }> } | undefined)?.deductions ?? [];
      const targetPlayer = onlinePlayers.find((p) => p.playerUId === playerUId)?.playerName ?? playerUId.slice(0, 8);
      const suffix = deductions.length > 0 ? t("（扣減 {n} 箱）", { n: deductions.length }) : "";
      onSuccess(t("已原子搬運 {n} × {item} 至 {player}{suffix}", { n: moved, item: label, player: targetPlayer, suffix }));
      onClose();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-xl border border-line bg-card p-4 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2 border-b border-line pb-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <ModalItemThumb ent={ent} size="size-10" />
            <div className="min-w-0">
              <h4 className="truncate text-sm font-extrabold text-ink">{t("拿進玩家背包")}</h4>
              <p className="truncate text-xs text-ink-muted">
                {label} · <span className="font-mono font-bold text-pal">×{item.totalCount.toLocaleString()}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-ink-muted hover:bg-card-soft hover:text-ink"
            aria-label={t("關閉")}
          >
            <FiX className="size-4" />
          </button>
        </div>

        <div className="mt-3 flex flex-col gap-3">
          {/* Source summary */}
          <div className="rounded-lg border border-line bg-card-soft/60 px-3 py-2 text-xs text-ink-muted">
            <span className="font-semibold text-ink">{t("扣減來源")}：</span>
            {scope === "guild"
              ? t("公會儲物箱（純原味原子扣減，不刷物）")
              : t("「{camp}」據點儲物箱（跨 {n} 箱自動彙整提取）", { camp: camp.name, n: item.chestCount })}
          </div>

          {/* Online player select */}
          <div className="flex flex-col gap-1">
            <label className="inline-flex items-center gap-1.5 text-xs font-bold text-ink-muted">
              <FiUser className="size-3.5 text-pal" />
              {t("目標在線玩家")}
              <span className="font-mono text-[11px] text-grass">({onlinePlayers.length} {t("在線")})</span>
            </label>
            {onlinePlayers.length === 0 ? (
              <div className="rounded-lg border border-sun/45 bg-sun/10 px-3 py-2 text-xs font-semibold text-sun-text">
                {t("目前沒有在線玩家，背包操作需要玩家在線。")}
              </div>
            ) : (
              <Select value={playerUId} onChange={(e) => setPlayerUId(e.target.value)} className="!text-xs">
                {onlinePlayers.map((p) => (
                  <option key={p.playerUId} value={p.playerUId}>
                    {p.playerName} ({p.playerUId.slice(0, 8)})
                  </option>
                ))}
              </Select>
            )}
          </div>

          {/* Quantity selector */}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-bold text-ink-muted">{t("提取數量")}</label>
            <div className="flex flex-wrap items-center gap-1.5">
              {quickAmounts.map((q) => (
                <button
                  key={q.label}
                  type="button"
                  onClick={() => setCount(Math.max(1, Math.min(item.totalCount, q.value)))}
                  className={`rounded-md border px-2.5 py-1 font-mono text-xs font-bold transition ${
                    count === q.value
                      ? "border-pal bg-pal text-white"
                      : "border-line bg-card-soft text-ink hover:border-pal/60"
                  }`}
                >
                  {q.label}
                </button>
              ))}
              <input
                type="number"
                min={1}
                max={item.totalCount}
                value={count}
                onChange={(e) => setCount(Math.max(1, Math.min(item.totalCount, Number(e.target.value) || 1)))}
                className={`${inputCls} ml-auto w-24 !py-1 text-right font-mono text-xs tabular-nums`}
              />
            </div>
          </div>

          {err && <div className={errorCls}>{err}</div>}

          <div className="flex items-center justify-end gap-2 border-t border-line pt-3">
            <button type="button" onClick={onClose} className={`${btnGhost} !px-3 !py-1.5 !text-xs`}>
              {t("取消")}
            </button>
            <button
              type="button"
              disabled={busy || !playerUId || onlinePlayers.length === 0}
              onClick={handleSubmit}
              className={`${btn} inline-flex items-center gap-1.5 !px-3.5 !py-1.5 !text-xs`}
            >
              <FiArrowDown className="size-3.5" />
              {busy ? t("搬運中…") : t("確認拿進背包")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ── 2. Online Player Inventory Drawer (Single Deposit + Quick Stack) ── */

export function PlayerInventoryDrawer({
  api,
  instanceId,
  camp,
  onlinePlayers,
  gameData,
  itemLowerMap,
  onClose,
  onSuccess,
}: {
  api: AgentClient;
  instanceId: string;
  camp: MonitorBaseCamp;
  onlinePlayers: MonitorOnlinePlayer[];
  gameData: GameData | null;
  itemLowerMap: Map<string, GameEntity>;
  onClose: () => void;
  onSuccess: (message: string) => void;
}) {
  const [playerUId, setPlayerUId] = useState(onlinePlayers[0]?.playerUId ?? "");
  const [inventory, setInventory] = useState<MonitorPlayerInventory | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [depositUnmatched, setDepositUnmatched] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadInventory = useCallback(async (uid: string) => {
    if (!uid) {
      setInventory(null);
      return;
    }
    setLoading(true);
    setErr(null);
    try {
      const inv = await api.monitorPlayerInventory(instanceId, uid);
      setInventory(inv);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setInventory(null);
    } finally {
      setLoading(false);
    }
  }, [api, instanceId]);

  useEffect(() => {
    if (playerUId) {
      void loadInventory(playerUId);
    }
  }, [playerUId, loadInventory]);

  const handleQuickStack = async () => {
    if (!playerUId) return;
    setBusyKey("quick_stack");
    setErr(null);
    setNotice(null);
    try {
      const res = await api.monitorPlayerToWarehouse(instanceId, {
        baseCampId: camp.id,
        playerUId,
        mode: "quick_stack",
        depositUnmatched,
      });
      const moved = Number((res.applied as { movedTotal?: number } | undefined)?.movedTotal ?? 0);
      const skippedFull = Number((res.applied as { skippedFull?: number } | undefined)?.skippedFull ?? 0);
      const msg =
        moved > 0
          ? t("Quick Stack 已歸檔 {n} 件物品至「{camp}」倉庫{full}", {
              n: moved,
              camp: camp.name,
              full: skippedFull > 0 ? t("（{s} 格因目標箱滿而略過）", { s: skippedFull }) : "",
            })
          : t("背包中沒有可堆疊到現有儲物箱的同類物品。");
      setNotice(msg);
      if (moved > 0) onSuccess(msg);
      await loadInventory(playerUId);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyKey(null);
    }
  };

  const handleDepositSlot = async (slotIndex: number, itemId: string, count: number) => {
    if (!playerUId) return;
    setBusyKey(`slot:${slotIndex}`);
    setErr(null);
    setNotice(null);
    try {
      const res = await api.monitorPlayerToWarehouse(instanceId, {
        baseCampId: camp.id,
        playerUId,
        mode: "single",
        slotIndex,
        itemId,
        count,
      });
      const moved = Number((res.applied as { movedTotal?: number } | undefined)?.movedTotal ?? count);
      const ent = findItemEntity(gameData, itemLowerMap, itemId);
      const label = ent ? displayName(ent) : itemId;
      const msg = t("已將 {n} × {item} 存入「{camp}」倉庫", { n: moved, item: label, camp: camp.name });
      setNotice(msg);
      onSuccess(msg);
      await loadInventory(playerUId);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/55 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="flex h-full w-full max-w-lg flex-col border-l border-line bg-card shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
          <div className="min-w-0">
            <h4 className="inline-flex items-center gap-2 text-sm font-extrabold text-ink">
              <FiLayers className="size-4 text-pal" />
              {t("玩家背包存庫 / Quick Stack")}
            </h4>
            <p className="text-xs text-ink-muted">
              {t("目標倉庫：{camp}（{n} 個儲物箱）", { camp: camp.name, n: camp.warehouse.chestCount })}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-ink-muted hover:bg-card-soft hover:text-ink"
            aria-label={t("關閉")}
          >
            <FiX className="size-4" />
          </button>
        </div>

        <div className="flex flex-col gap-3 border-b border-line bg-card-soft/45 px-4 py-3">
          <div className="flex items-center gap-2">
            <div className="flex-1">
              {onlinePlayers.length === 0 ? (
                <div className="rounded-lg border border-sun/45 bg-sun/10 px-3 py-1.5 text-xs font-semibold text-sun-text">
                  {t("目前無在線玩家")}
                </div>
              ) : (
                <Select value={playerUId} onChange={(e) => setPlayerUId(e.target.value)} className="!py-1.5 !text-xs">
                  {onlinePlayers.map((p) => (
                    <option key={p.playerUId} value={p.playerUId}>
                      {p.playerName} ({p.playerUId.slice(0, 8)})
                    </option>
                  ))}
                </Select>
              )}
            </div>
            <button
              type="button"
              disabled={!playerUId || loading}
              onClick={() => void loadInventory(playerUId)}
              className={`${btnGhost} inline-flex items-center gap-1 !px-2.5 !py-1.5 !text-xs`}
            >
              <FiRefreshCw className={`size-3.5 ${loading ? "animate-spin" : ""}`} />
              {t("重讀")}
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-ink-muted">
              <input
                type="checkbox"
                checked={depositUnmatched}
                onChange={(e) => setDepositUnmatched(e.target.checked)}
                className="rounded border-line accent-pal"
              />
              {t("未匹配物品也存入空箱位")}
            </label>
            <button
              type="button"
              disabled={!playerUId || busyKey !== null || !inventory || inventory.slots.length === 0}
              onClick={handleQuickStack}
              className={`${btn} inline-flex items-center gap-1.5 !px-3 !py-1.5 !text-xs`}
            >
              <FiArrowUp className="size-3.5" />
              {busyKey === "quick_stack" ? t("歸檔中…") : t("Quick Stack 一鍵歸檔")}
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {err && <div className={`${errorCls} mb-3`}>{err}</div>}
          {notice && (
            <div className="mb-3 flex items-center gap-1.5 rounded-lg border border-grass/40 bg-grass/10 px-3 py-2 text-xs font-semibold text-grass">
              <FiCheck className="size-3.5 shrink-0" />
              <span>{notice}</span>
            </div>
          )}

          {loading && !inventory ? (
            <div className="py-12 text-center text-xs text-ink-muted">{t("讀取玩家背包中…")}</div>
          ) : !inventory || inventory.slots.length === 0 ? (
            <EmptyState compact icon={<FiBox />}>
              {onlinePlayers.length === 0
                ? t("需有玩家在線才能讀取 Common 背包。")
                : t("該玩家的 Common 背包目前是空的。")}
            </EmptyState>
          ) : (
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between text-[11px] font-bold text-ink-muted">
                <span>{t("Common 背包物品")}</span>
                <span className="font-mono tabular-nums">
                  {inventory.usedSlots} / {inventory.slotCount} {t("格")}
                </span>
              </div>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {inventory.slots.map((slot) => {
                  const ent = findItemEntity(gameData, itemLowerMap, slot.itemId);
                  const label = ent ? displayName(ent) : slot.itemId;
                  const slotBusy = busyKey === `slot:${slot.slotIndex}`;
                  return (
                    <div
                      key={`${slot.slotIndex}-${slot.itemId}`}
                      className="flex items-center gap-2 rounded-xl border border-line/85 bg-card-soft/55 px-2.5 py-2"
                    >
                      <ModalItemThumb ent={ent} size="size-8" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-extrabold leading-tight">{label}</p>
                        <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-ink-muted">
                          <span className="font-mono font-extrabold text-pal tabular-nums">
                            ×{slot.count.toLocaleString()}
                          </span>
                          <span className="font-mono text-[10px]">#{slot.slotIndex}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={busyKey !== null}
                        onClick={() => void handleDepositSlot(slot.slotIndex, slot.itemId, slot.count)}
                        className="shrink-0 rounded-md border border-line bg-card px-2 py-1 text-[11px] font-bold text-ink transition hover:border-pal hover:text-pal disabled:opacity-50"
                      >
                        {slotBusy ? "…" : t("存庫")}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ── 3. Restock Container Modal (Breeding / Feed Box / Medicine Box) ── */

export interface RestockTarget {
  targetType: "breeding" | "feed_box" | "medicine_box";
  title: string;
  targetFacilityId?: string;
  targetContainerId?: string | null;
}

function matchesTargetCategory(targetType: RestockTarget["targetType"], itemId: string): boolean {
  if (targetType === "breeding") return /cake/i.test(itemId);
  if (targetType === "medicine_box") return /medicine|drug|potion|mind|memory/i.test(itemId);
  // feed_box: common meals/foods
  return /salad|pizza|berry|baked|grilled|fried|stew|soup|jam|bread|omelet|curry|pancake|cake|cooked|roast|carbonara|chowder|burger|ramen|meat|milk|egg|honey|wheat|tomato|lettuce|carrot|potato|onion/i.test(
    itemId,
  );
}

export function RestockContainerModal({
  api,
  instanceId,
  camp,
  target,
  gameData,
  itemLowerMap,
  onClose,
  onSuccess,
}: {
  api: AgentClient;
  instanceId: string;
  camp: MonitorBaseCamp;
  target: RestockTarget;
  gameData: GameData | null;
  itemLowerMap: Map<string, GameEntity>;
  onClose: () => void;
  onSuccess: (message: string) => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const candidates = useMemo(() => {
    const all = camp.warehouse.items;
    const matched = all.filter((it) => matchesTargetCategory(target.targetType, it.itemId));
    const base = showAll || matched.length === 0 ? all : matched;
    const q = search.trim().toLowerCase();
    if (!q) return base;
    return base.filter((it) => {
      if (it.itemId.toLowerCase().includes(q)) return true;
      const ent = findItemEntity(gameData, itemLowerMap, it.itemId);
      return ent ? displayName(ent).toLowerCase().includes(q) : false;
    });
  }, [camp.warehouse.items, target.targetType, showAll, search, gameData, itemLowerMap]);

  const [selectedId, setSelectedId] = useState<string>(candidates[0]?.itemId ?? "");
  const selectedItem = candidates.find((c) => c.itemId === selectedId) ?? candidates[0] ?? null;
  const [count, setCount] = useState<number>(() =>
    selectedItem ? Math.min(target.targetType === "breeding" ? 10 : 100, selectedItem.totalCount) : 10,
  );

  useEffect(() => {
    if (selectedItem && selectedItem.itemId !== selectedId) {
      setSelectedId(selectedItem.itemId);
      setCount(Math.min(target.targetType === "breeding" ? 10 : 100, selectedItem.totalCount));
    }
  }, [selectedItem, selectedId, target.targetType]);

  const icon =
    target.targetType === "breeding" ? (
      <GiCrown className="size-4 text-pink-400" />
    ) : target.targetType === "feed_box" ? (
      <GiMeal className="size-4 text-sun" />
    ) : (
      <GiMedicines className="size-4 text-teal-500" />
    );

  const handleSubmit = async () => {
    if (!selectedItem) return;
    const safeCount = Math.max(1, Math.min(selectedItem.totalCount, Math.floor(count || 0)));
    setBusy(true);
    setErr(null);
    try {
      const res = await api.monitorTransferContainer(instanceId, {
        baseCampId: camp.id,
        targetType: target.targetType,
        ...(target.targetFacilityId ? { targetFacilityId: target.targetFacilityId } : {}),
        ...(target.targetContainerId ? { targetContainerId: target.targetContainerId } : {}),
        itemId: selectedItem.itemId,
        count: safeCount,
      });
      const moved = Number((res.applied as { movedCount?: number } | undefined)?.movedCount ?? safeCount);
      const ent = findItemEntity(gameData, itemLowerMap, selectedItem.itemId);
      const label = ent ? displayName(ent) : selectedItem.itemId;
      onSuccess(t("已從倉庫補貨 {n} × {item} 至 {target}", { n: moved, item: label, target: target.title }));
      onClose();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-xl border border-line bg-card p-4 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 border-b border-line pb-3">
          <h4 className="inline-flex items-center gap-2 text-sm font-extrabold text-ink">
            {icon}
            {t("從倉庫補貨")} · {target.title}
          </h4>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-ink-muted hover:bg-card-soft hover:text-ink"
            aria-label={t("關閉")}
          >
            <FiX className="size-4" />
          </button>
        </div>

        <div className="mt-3 flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <FiSearch className="pointer-events-none absolute top-1/2 left-2.5 size-3 -translate-y-1/2 text-ink-muted" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t("搜尋倉庫物品…")}
                className="h-7 w-full rounded-lg border border-line bg-card-soft pr-2.5 pl-7 text-xs text-ink outline-none focus:border-pal"
              />
            </div>
            <label className="inline-flex shrink-0 cursor-pointer items-center gap-1 text-[11px] font-semibold text-ink-muted">
              <input
                type="checkbox"
                checked={showAll}
                onChange={(e) => setShowAll(e.target.checked)}
                className="rounded border-line accent-pal"
              />
              {t("全部物品")}
            </label>
          </div>

          {candidates.length === 0 ? (
            <EmptyState compact icon={<FiBox />}>
              {t("據點倉庫中找不到可補貨的物品。")}
            </EmptyState>
          ) : (
            <div className="max-h-48 overflow-y-auto rounded-lg border border-line bg-card-soft/45 p-1.5">
              <div className="flex flex-col gap-1">
                {candidates.slice(0, 40).map((it) => {
                  const ent = findItemEntity(gameData, itemLowerMap, it.itemId);
                  const label = ent ? displayName(ent) : it.itemId;
                  const active = selectedItem?.itemId === it.itemId;
                  return (
                    <button
                      key={it.itemId}
                      type="button"
                      onClick={() => {
                        setSelectedId(it.itemId);
                        setCount(Math.min(target.targetType === "breeding" ? 10 : 100, it.totalCount));
                      }}
                      className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 text-left transition ${
                        active
                          ? "border-pal bg-pal/12 text-ink"
                          : "border-transparent hover:bg-card"
                      }`}
                    >
                      <ModalItemThumb ent={ent} size="size-7" />
                      <span className="min-w-0 flex-1 truncate text-xs font-bold">{label}</span>
                      <span className="font-mono text-xs font-extrabold text-pal tabular-nums">
                        ×{it.totalCount.toLocaleString()}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {selectedItem && (
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-bold text-ink-muted">{t("補貨數量")}</label>
              <div className="flex flex-wrap items-center gap-1.5">
                {[1, 5, 10, 50, 100].map((n) => {
                  const v = Math.min(n, selectedItem.totalCount);
                  return (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setCount(v)}
                      className={`rounded-md border px-2 py-1 font-mono text-xs font-bold transition ${
                        count === v
                          ? "border-pal bg-pal text-white"
                          : "border-line bg-card-soft text-ink hover:border-pal/60"
                      }`}
                    >
                      {n}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => setCount(selectedItem.totalCount)}
                  className={`rounded-md border px-2 py-1 text-xs font-bold transition ${
                    count === selectedItem.totalCount
                      ? "border-pal bg-pal text-white"
                      : "border-line bg-card-soft text-ink hover:border-pal/60"
                  }`}
                >
                  {t("全部")}
                </button>
                <input
                  type="number"
                  min={1}
                  max={selectedItem.totalCount}
                  value={count}
                  onChange={(e) =>
                    setCount(Math.max(1, Math.min(selectedItem.totalCount, Number(e.target.value) || 1)))
                  }
                  className={`${inputCls} ml-auto w-20 !py-1 text-right font-mono text-xs tabular-nums`}
                />
              </div>
            </div>
          )}

          {err && <div className={errorCls}>{err}</div>}

          <div className="flex items-center justify-end gap-2 border-t border-line pt-3">
            <button type="button" onClick={onClose} className={`${btnGhost} !px-3 !py-1.5 !text-xs`}>
              {t("取消")}
            </button>
            <button
              type="button"
              disabled={busy || !selectedItem}
              onClick={handleSubmit}
              className={`${btn} !px-3.5 !py-1.5 !text-xs`}
            >
              {busy ? t("補貨中…") : t("確認補貨")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ── 4. Collect Production to Online Player Modal ── */

export function CollectToPlayerModal({
  api,
  instanceId,
  camp,
  site,
  siteLabel,
  onlinePlayers,
  onClose,
  onSuccess,
}: {
  api: AgentClient;
  instanceId: string;
  camp: MonitorBaseCamp;
  site: MonitorProductionSite;
  siteLabel: string;
  onlinePlayers: MonitorOnlinePlayer[];
  onClose: () => void;
  onSuccess: (message: string) => void;
}) {
  const [playerUId, setPlayerUId] = useState(onlinePlayers[0]?.playerUId ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const handleSubmit = async () => {
    if (!playerUId) return;
    setBusy(true);
    setErr(null);
    try {
      const res = await api.monitorCollectProduction(instanceId, {
        baseCampId: camp.id,
        facilityId: site.facilityId,
        ...(site.containerId ? { containerId: site.containerId } : {}),
        destination: "player",
        playerUId,
      });
      const moved = Number((res.applied as { movedTotal?: number } | undefined)?.movedTotal ?? 0);
      const pName = onlinePlayers.find((p) => p.playerUId === playerUId)?.playerName ?? playerUId.slice(0, 8);
      onSuccess(t("已從 {site} 收菜 {n} 件進 {player} 的背包", { site: siteLabel, n: moved, player: pName }));
      onClose();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-xl border border-line bg-card p-4 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 border-b border-line pb-2.5">
          <h4 className="text-sm font-extrabold text-ink">{t("收菜進玩家背包")}</h4>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-ink-muted hover:bg-card-soft hover:text-ink"
            aria-label={t("關閉")}
          >
            <FiX className="size-4" />
          </button>
        </div>
        <div className="mt-3 flex flex-col gap-3">
          <p className="text-xs text-ink-muted">
            {t("將「{site}」內的 {n} 件產出原子搬運至在線玩家背包：", {
              site: siteLabel,
              n: site.totalCount.toLocaleString(),
            })}
          </p>
          {onlinePlayers.length === 0 ? (
            <div className="rounded-lg border border-sun/45 bg-sun/10 px-3 py-2 text-xs font-semibold text-sun-text">
              {t("目前無在線玩家，請改用「收菜入庫」或等待玩家上線。")}
            </div>
          ) : (
            <Select value={playerUId} onChange={(e) => setPlayerUId(e.target.value)} className="!text-xs">
              {onlinePlayers.map((p) => (
                <option key={p.playerUId} value={p.playerUId}>
                  {p.playerName} ({p.playerUId.slice(0, 8)})
                </option>
              ))}
            </Select>
          )}
          {err && <div className={errorCls}>{err}</div>}
          <div className="flex items-center justify-end gap-2 border-t border-line pt-2.5">
            <button type="button" onClick={onClose} className={`${btnGhost} !px-3 !py-1.5 !text-xs`}>
              {t("取消")}
            </button>
            <button
              type="button"
              disabled={busy || !playerUId || onlinePlayers.length === 0}
              onClick={handleSubmit}
              className={`${btn} !px-3.5 !py-1.5 !text-xs`}
            >
              {busy ? t("收菜中…") : t("確認收進背包")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
