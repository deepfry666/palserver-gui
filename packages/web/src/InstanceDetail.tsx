import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  FiActivity,
  FiAlertTriangle,
  FiAlignLeft,
  FiArchive,
  FiArrowLeft,
  FiAward,
  FiCheck,
  FiChevronLeft,
  FiChevronRight,
  FiCpu,
  FiCrosshair,
  FiFileText,
  FiGlobe,
  FiGrid,
  FiHeart,
  FiHome,
  FiLink,
  FiMap,
  FiMenu,
  FiMessageSquare,
  FiMonitor,
  FiPackage,
  FiPlay,
  FiRefreshCw,
  FiRotateCw,
  FiSave,
  FiSend,
  FiSettings,
  FiShield,
  FiSliders,
  FiSquare,
  FiTerminal,
  FiUsers,
  FiX,
  FiZap,
} from "react-icons/fi";
import type {
  InstanceDetail as Detail,
  LogSource,
  LogSourceId,
  WorldSettings,
} from "@palserver/shared";
import type { AgentClient } from "./api";
import { SettingsEditor } from "./SettingsEditor";
import { ModsTab } from "./ModsTab";
import { PalDefenderTab } from "./PalDefenderTab";
import { PalStatsTab } from "./PalStatsTab";
import { BossRespawnTab } from "./BossRespawnTab";
import { PalSummonEventsTab } from "./PalSummonEventsTab";
import { BreedingTab } from "./BreedingTab";
import { WebhookSettingsTab } from "./WebhookSettingsTab";
import { DiscordBotTab } from "./DiscordBotTab";
import { PlayersTab } from "./PlayersTab";
import { GuildsTab } from "./GuildsTab";
import { MonitorTab } from "./MonitorTab";
import { LeaderboardTab } from "./LeaderboardTab";
import { MapTab } from "./MapTab";
import { ConsoleTab } from "./ConsoleTab";
import { SavesTab } from "./SavesTab";
import { RestartCard } from "./RestartCard";
import { VersionCard } from "./VersionCard";
import { ConnectionCard } from "./ConnectionCard";
import { InstanceSettingsTab } from "./InstanceSettingsTab";
import { SHOW_BOSS_RESPAWN } from "./flags";
import { PerformanceTab } from "./PerformanceTab";
import { EngineTab } from "./EngineTab";
import { maskSteamIdsInText } from "./SteamId";
import { classifyLine, categoryColor, formatLine, genericLine, translateTarget, useLogPrefs } from "./logHighlight";
import { STATUS_LABELS } from "./labels";
import { TABS, TAB_GROUPS, LOCKED_TABS, defaultHiddenTabs, useHiddenTabs, useHiddenCards, useTabOrder, type Tab } from "./tabPrefs";
import { ThemeToggle } from "./theme";
import { t, t as translate, useI18n } from "./i18n";
import { InstallProgress, Overlay, StatusBadge, btn, btnGhost, card, errorCls, inputCls } from "./ui";
import { PortConflictModal } from "./PortConflictModal";
import { WorldOptionsBlockModal } from "./WorldOptionsBlockModal";
import type { PortsCheckResult } from "./api";

const SIDEBAR_COLLAPSED_KEY = "palserver.sidebarCollapsed";

const TAB_ICONS: Record<Tab, ReactNode> = {
  overview: <FiHome className="size-4 shrink-0" />,
  monitor: <FiMonitor className="size-4 shrink-0" />,
  performance: <FiActivity className="size-4 shrink-0" />,
  saves: <FiArchive className="size-4 shrink-0" />,
  restart: <FiRotateCw className="size-4 shrink-0" />,
  players: <FiUsers className="size-4 shrink-0" />,
  guilds: <FiGrid className="size-4 shrink-0" />,
  map: <FiMap className="size-4 shrink-0" />,
  leaderboard: <FiAward className="size-4 shrink-0" />,
  breeding: <FiHeart className="size-4 shrink-0" />,
  summons: <FiZap className="size-4 shrink-0" />,
  bossrespawn: <FiCrosshair className="size-4 shrink-0" />,
  settings: <FiSliders className="size-4 shrink-0" />,
  engine: <FiCpu className="size-4 shrink-0" />,
  mods: <FiPackage className="size-4 shrink-0" />,
  paldefender: <FiShield className="size-4 shrink-0" />,
  palstats: <FiAlignLeft className="size-4 shrink-0" />,
  webhooks: <FiLink className="size-4 shrink-0" />,
  "discord-bot": <FiMessageSquare className="size-4 shrink-0" />,
  instance: <FiSettings className="size-4 shrink-0" />,
};

export function InstanceDetailPage({
  client,
  instanceId,
  onBack,
  onDeleted,
  onOpenSettings,
}: {
  client: AgentClient;
  instanceId: string;
  onBack: () => void;
  onDeleted: () => void;
  onOpenSettings?: () => void;
}) {
  useI18n();
  const [detail, setDetail] = useState<Detail | null>(null);
  const [tab, setTab] = useState<Tab>("overview");
  // 玩家詳情「據點跳地圖」:切到地圖分頁並聚焦座標(n 為 nonce,連點同一點也重觸發)
  const [mapFocus, setMapFocus] = useState<{ x: number; y: number; n: number } | null>(null);
  // 配種圖的據點定位留在目前分頁,以地圖小窗顯示。
  const [breedingMapFocus, setBreedingMapFocus] = useState<{ x: number; y: number; n: number } | null>(null);
  // 分頁偏好每實例獨立;預設集合只看「建立時選的口味」——事後手動安裝模組
  // 不改變預設可見分頁(避免裝完 PalDefender 分頁自己跳出來),要開去「＋」面板。
  // PalDefender 分頁的 gating(裝了才有/預設顯示);checkPalDefender 重查後更新。
  const [palDefender, setPalDefender] = useState(false);
  const enhancedMode = detail ? detail.flavor === "modded" : false;
  // PalDefender 已安裝時,其分頁預設顯示(裝了反作弊插件卻找不到設定分頁很困惑;
  // 只影響 paldefender 這一頁,不牽動其他強化分頁)。使用者仍可在「＋」面板手動隱藏。
  const [hiddenTabs, setHiddenTabs] = useHiddenTabs(instanceId, enhancedMode, palDefender);
  const [tabOrder, setTabOrder] = useTabOrder(instanceId);
  // 側邊欄展開/收合狀態(存 localStorage)與行動端抽屜狀態
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "1";
    } catch {
      return false;
    }
  });
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  // 管理導航項彈窗(保留 tabPrefs 顯隱與重設能力)
  const [manageNavOpen, setManageNavOpen] = useState(false);

  const toggleSidebarCollapsed = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_COLLAPSED_KEY, next ? "1" : "0");
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  useEffect(() => {
    if (!mobileNavOpen && !manageNavOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMobileNavOpen(false);
        setManageNavOpen(false);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [mobileNavOpen, manageNavOpen]);

  const tabMetaMap = useMemo(() => new Map(TABS.map((tb) => [tb.id, tb] as const)), []);
  const groupedNav = useMemo(() => {
    const orderRank = new Map(tabOrder.map((id, idx) => [id, idx] as const));
    return TAB_GROUPS.map((group) => {
      const items = group.tabs
        .filter((id) => id !== "bossrespawn" || SHOW_BOSS_RESPAWN)
        .filter((id) => LOCKED_TABS.includes(id) || !hiddenTabs.includes(id))
        .sort((a, b) => (orderRank.get(a) ?? 999) - (orderRank.get(b) ?? 999))
        .map((id) => tabMetaMap.get(id))
        .filter((tb): tb is (typeof TABS)[number] => !!tb);
      return { ...group, items };
    }).filter((g) => g.items.length > 0);
  }, [hiddenTabs, tabOrder, tabMetaMap]);
  // 若目前分頁被使用者在設定裡藏起來,退回總覽,避免停在看不見的分頁。
  useEffect(() => {
    if (
      !LOCKED_TABS.includes(tab) &&
      (hiddenTabs.includes(tab) || (tab === "bossrespawn" && !SHOW_BOSS_RESPAWN))
    )
      setTab("overview");
  }, [hiddenTabs, tab]);
  const [showConsole, setShowConsole] = useState(false);
  const [showLogs, setShowLogs] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [savingWorld, setSavingWorld] = useState(false);
  // 非 null 時代表正在倒數(數字為剩餘秒數),用來鎖按鈕與顯示提示。
  const [countdown, setCountdown] = useState<number | null>(null);
  // 倒數中的動作(停止/重啟):停止倒數時把「停止」鈕換成「立即停止」(再按一下跳過倒數)
  const countdownAction = useRef<"stop" | "restart" | null>(null);
  // 意外停止偵測:上次輪詢還是 running、這次變 stopped、且使用者沒按過停止/重啟
  // → 幾乎都是閃退(壞 ini / 模組衝突),要明講而不是默默變「已停止」。
  const stopRequested = useRef(false);
  const prevStatus = useRef<string | null>(null);
  const [unexpectedStop, setUnexpectedStop] = useState(false);
  // 連續崩潰達上限 → supervisor 停止自動重啟:這件事不能只埋在重啟紀錄裡
  const [restartHalted, setRestartHalted] = useState(false);
  // 啟動前偵測到埠被占用 → 開修改面板(新手最常見的開不起來原因)
  const [portConflict, setPortConflict] = useState<PortsCheckResult | null>(null);
  const [worldOptionsConflict, setWorldOptionsConflict] = useState<{ worldGuid: string } | null>(null);

  const refresh = useCallback(async () => {
    try {
      const d = await client.getInstance(instanceId);
      if (prevStatus.current === "running" && d.status === "exited" && !stopRequested.current) {
        setUnexpectedStop(true);
      }
      if (d.status === "running") {
        stopRequested.current = false;
        setUnexpectedStop(false);
        setRestartHalted(false);
      }
      // 停止狀態時查一次重啟紀錄:最新事件若是「崩潰達上限」就浮出橫幅
      if (d.status === "exited" && prevStatus.current !== "exited") {
        client
          .restartPolicy(instanceId)
          .then(({ events }) => {
            const last = events[0];
            if (
              last &&
              last.reason === "crash" &&
              !last.ok &&
              Date.now() - new Date(last.at).getTime() < 24 * 60 * 60 * 1000
            ) {
              setRestartHalted(true);
            }
          })
          .catch(() => {});
      }
      prevStatus.current = d.status;
      setDetail(d);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [client, instanceId]);

  // Gate PalDefender-only tabs on whether the plugin is installed.
  // ModsTab 安裝/移除後呼叫 onModsChanged 重查,分頁即時出現/消失(不用刷新頁面)。
  const checkPalDefender = useCallback(() => {
    client
      .mods(instanceId)
      .then((m) => setPalDefender(m.supported && m.paldefender.installed))
      .catch(() => setPalDefender(false));
  }, [client, instanceId]);
  useEffect(() => checkPalDefender(), [checkPalDefender]);

  useEffect(() => {
    void refresh();
    const timer = setInterval(refresh, 5000);
    return () => clearInterval(timer);
  }, [refresh]);

  const act = async (action: "start" | "stop" | "restart", skipPortCheck = false) => {
    if (action === "stop" || action === "restart") stopRequested.current = true;
    if (action === "start") setUnexpectedStop(false);
    // 啟動前先偵測「當前世界有沒有 WorldOptions.sav」——四人存檔遺留的它會覆蓋 ini(世界設定/管理員密碼失效);
    // 有就擋下啟動、跳硬限制 modal(刪除後才放行)。比埠衝突更根本,故排在埠檢查前面。
    if (action === "start" && !skipPortCheck && detail && detail.status !== "running") {
      const wo = await client.worldOptionsStatus(instanceId).catch(() => null);
      if (wo?.hasWorldOptions && wo.worldGuid) {
        setWorldOptionsConflict({ worldGuid: wo.worldGuid });
        return;
      }
    }
    // 啟動前先檢查五種埠(遊戲/查詢/REST/RCON/PalDefender)有沒有被其他程式占走;
    // 有衝突就開修改面板,而不是讓伺服器啟動失敗留下天書錯誤。
    if (action === "start" && !skipPortCheck && detail && detail.status !== "running") {
      const chk = await client.portsCheck(instanceId).catch(() => null);
      if (chk?.supported && chk.anyConflict) {
        setPortConflict(chk);
        return;
      }
    }
    // 手動停止/重啟時,agent 端會依「伺服器重啟設定」裡的倒數秒數,在遊戲聊天室倒數公告
    // 再執行;公告訊息用 GUI 介面語言的模板({n} 由 agent 代入剩餘秒數)。前端只負責把
    // 模板傳過去,並用讀到的秒數跑一個純顯示用的本地倒數。
    const isDowntime = (action === "stop" || action === "restart") && detail?.status === "running";
    let timer: ReturnType<typeof setInterval> | undefined;
    try {
      const template = !isDowntime
        ? undefined
        : action === "stop"
          ? t("伺服器將在 {n} 秒後停止")
          : t("伺服器將在 {n} 秒後重新啟動");
      if (isDowntime) {
        const seconds = await client
          .restartPolicy(instanceId)
          .then((p) => p.policy.announceSeconds)
          .catch(() => 0);
        if (seconds > 0) {
          const startedAt = Date.now();
          countdownAction.current = action as "stop" | "restart";
          setCountdown(seconds);
          timer = setInterval(() => {
            const left = seconds - Math.floor((Date.now() - startedAt) / 1000);
            setCountdown(left > 0 ? left : 0);
          }, 500);
        }
      }
      await client.action(instanceId, action, template);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      if (timer) clearInterval(timer);
      countdownAction.current = null;
      setCountdown(null);
    }
  };

  /** 倒數中的「立即停止」:中止 agent 端倒數,原請求立刻執行停止。 */
  const stopNow = async () => {
    try {
      await client.action(instanceId, "stop", undefined, true);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  /** 倒數中「取消」:中止 agent 端倒數且不執行停止/重啟,伺服器繼續跑。
   *  原本掛著等倒數的 act() 請求會因此 resolve(仍在跑),其 finally 會清掉倒數 UI。 */
  const cancelDowntime = async () => {
    const action = countdownAction.current;
    if (action !== "stop" && action !== "restart") return;
    stopRequested.current = false; // 沒有真的要停,別讓輪詢把它誤判成意外停止
    try {
      await client.action(instanceId, action, undefined, undefined, true);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const saveWorld = async () => {
    setSavingWorld(true);
    setError(null);
    try {
      await client.saveWorld(instanceId);
      setNotice(t("世界已存檔"));
      setTimeout(() => setNotice(null), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingWorld(false);
    }
  };

  const saveSettings = async (patch: Partial<WorldSettings>) => {
    setSaving(true);
    try {
      await client.updateSettings(instanceId, patch);
      await refresh();
    } finally {
      setSaving(false);
    }
  };

  if (!detail) {
    return (
      <div className="mx-auto max-w-[1280px] p-4 sm:p-6">
        <button className={`${btnGhost} inline-flex items-center gap-1.5`} onClick={onBack}>
          <FiArrowLeft className="size-4" /> {t("返回")}
        </button>
        {error ? <p className={`mt-4 ${errorCls}`}>{error}</p> : <p className="mt-4 text-sm text-ink-muted">{t("載入中…")}</p>}
      </div>
    );
  }

  const renderSidebarNav = (collapsed: boolean, onAfterSelect?: () => void) => (
    <div className="flex h-full flex-col">
      <nav
        aria-label={t("實例導航")}
        className="monitor-scroll flex-1 overflow-y-auto px-2 py-2.5"
      >
        <div className="flex flex-col gap-3.5">
          {groupedNav.map((group, gIdx) => (
            <div key={group.id} className="flex flex-col gap-0.5">
              {!collapsed ? (
                <div className="px-2.5 pb-1 text-[11px] font-semibold tracking-wider text-ink-muted/80 uppercase">
                  {translate(group.label)}
                </div>
              ) : (
                gIdx > 0 && <div className="mx-2 my-1 border-t border-line" />
              )}
              {group.items.map((tb) => {
                const active = tb.id === tab;
                const label = translate(tb.label);
                return (
                  <button
                    key={tb.id}
                    type="button"
                    data-tab={tb.id}
                    title={collapsed ? label : undefined}
                    aria-current={active ? "page" : undefined}
                    onClick={() => {
                      setTab(tb.id);
                      onAfterSelect?.();
                    }}
                    className={`group relative flex w-full items-center gap-2.5 rounded-lg text-[13px] transition ${
                      collapsed ? "justify-center px-0 py-2" : "px-2.5 py-1.5"
                    } ${
                      active
                        ? "bg-pal/12 font-semibold text-pal"
                        : "font-medium text-ink-muted hover:bg-card-soft hover:text-ink"
                    }`}
                  >
                    <span className={active ? "text-pal" : "text-ink-muted group-hover:text-ink"}>
                      {TAB_ICONS[tb.id]}
                    </span>
                    {!collapsed && <span className="truncate">{label}</span>}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </nav>

      {/* Sidebar Footer: Manage Navigation Items + Collapse Toggle */}
      <div className="shrink-0 border-t border-line p-2">
        <div className="flex flex-col gap-1">
          <button
            type="button"
            onClick={() => {
              setManageNavOpen(true);
              onAfterSelect?.();
            }}
            title={translate("管理導航項")}
            className={`flex w-full items-center gap-2 rounded-lg text-xs font-semibold text-ink-muted transition hover:bg-card-soft hover:text-ink ${
              collapsed ? "justify-center py-2" : "px-2.5 py-1.5"
            }`}
          >
            <FiSliders className="size-3.5 shrink-0" />
            {!collapsed && <span className="truncate">{translate("管理導航項")}</span>}
          </button>
          {!onAfterSelect && (
            <button
              type="button"
              onClick={toggleSidebarCollapsed}
              title={collapsed ? translate("展開側邊欄") : translate("收合側邊欄")}
              aria-label={collapsed ? translate("展開側邊欄") : translate("收合側邊欄")}
              className={`hidden w-full items-center gap-2 rounded-lg text-xs font-semibold text-ink-muted transition hover:bg-card-soft hover:text-ink lg:flex ${
                collapsed ? "justify-center py-2" : "px-2.5 py-1.5"
              }`}
            >
              {collapsed ? (
                <FiChevronRight className="size-3.5 shrink-0" />
              ) : (
                <>
                  <FiChevronLeft className="size-3.5 shrink-0" />
                  <span className="truncate">{translate("收合側邊欄")}</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen flex-col">
      {/* Compact Single-Row Top Bar */}
      <header className="sticky top-0 z-30 flex h-12 shrink-0 items-center justify-between gap-2 border-b border-line bg-card/95 px-3 backdrop-blur-xs sm:px-4">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={() => setMobileNavOpen(true)}
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg border border-line bg-card text-ink-muted transition hover:border-pal/60 hover:bg-card-soft hover:text-ink lg:hidden"
            aria-label={t("開啟導航選單")}
          >
            <FiMenu className="size-4" />
          </button>
          <button
            type="button"
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg border border-line bg-card text-ink-muted transition hover:border-pal/60 hover:bg-card-soft hover:text-ink"
            onClick={onBack}
            title={t("返回伺服器列表")}
            aria-label={t("返回")}
          >
            <FiArrowLeft className="size-4" />
          </button>
          <div className="flex min-w-0 items-center gap-2">
            <h2 className="truncate text-sm font-bold tracking-tight text-ink sm:text-[15px]">
              {detail.name}
            </h2>
            <StatusBadge status={detail.status} />
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {detail.status !== "running" ? (
            <button
              type="button"
              className={`${btn} inline-flex h-8 items-center gap-1.5 !px-3 text-xs`}
              onClick={() => act("start")}
              disabled={detail.status === "installing" || countdown !== null}
            >
              <FiPlay className="size-3.5" />
              <span className="hidden sm:inline">
                {detail.status === "installing" ? t("安裝中…") : t("啟動")}
              </span>
            </button>
          ) : (
            <button
              type="button"
              className={`${btn} inline-flex h-8 items-center gap-1.5 !px-3 text-xs`}
              onClick={() => (countdown !== null && countdownAction.current === "stop" ? void stopNow() : void act("stop"))}
              disabled={countdown !== null && countdownAction.current !== "stop"}
            >
              <FiSquare className="size-3.5" />
              <span className="hidden sm:inline">
                {countdown !== null && countdownAction.current === "stop" ? t("立即停止") : t("停止")}
              </span>
            </button>
          )}
          <button
            type="button"
            className={`${btnGhost} inline-flex h-8 items-center gap-1.5 !px-2.5 text-xs`}
            onClick={() => act("restart")}
            disabled={countdown !== null}
            title={t("重啟")}
          >
            <FiRefreshCw className="size-3.5" />
            <span className="hidden md:inline">{t("重啟")}</span>
          </button>
          {detail.status === "running" && (
            <button
              type="button"
              className={`${btnGhost} inline-flex h-8 items-center gap-1.5 !px-2.5 text-xs`}
              onClick={saveWorld}
              disabled={savingWorld || countdown !== null}
              title={t("立即存檔")}
            >
              <FiSave className="size-3.5" />
              <span className="hidden md:inline">{savingWorld ? t("儲存中…") : t("立即存檔")}</span>
            </button>
          )}
          <button
            type="button"
            className={`${btnGhost} inline-flex h-8 items-center gap-1.5 !px-2.5 text-xs`}
            onClick={() => setShowLogs(true)}
            title={t("日誌")}
            aria-label={t("日誌")}
          >
            <FiFileText className="size-3.5" />
            <span className="hidden xl:inline">{t("日誌")}</span>
          </button>
          <button
            type="button"
            className={`${btnGhost} inline-flex h-8 items-center gap-1.5 !px-2.5 text-xs`}
            onClick={() => setShowConsole(true)}
            title={t("指令台")}
            aria-label={t("指令台")}
          >
            <FiTerminal className="size-3.5" />
            <span className="hidden xl:inline">{t("指令台")}</span>
          </button>

          <span className="mx-0.5 hidden h-4 w-px bg-line sm:inline-block" aria-hidden="true" />

          <ThemeToggle />
          {onOpenSettings && (
            <button
              type="button"
              onClick={onOpenSettings}
              title={t("全域設定")}
              aria-label={t("設定")}
              className="inline-flex size-8 items-center justify-center rounded-lg border border-line bg-card text-ink-muted transition hover:border-pal/60 hover:bg-card-soft hover:text-ink"
            >
              <FiSettings className="size-4" />
            </button>
          )}
        </div>
      </header>

      {/* Mobile Slide-Over Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[rgb(9_9_11/0.55)] backdrop-blur-[2px]"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative z-10 flex h-full w-64 max-w-[82vw] flex-col border-r border-line bg-card shadow-xl">
            <div className="flex h-12 shrink-0 items-center justify-between border-b border-line px-3.5">
              <span className="truncate text-sm font-bold text-ink">{detail.name}</span>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                className="inline-flex size-7 items-center justify-center rounded-lg text-ink-muted transition hover:bg-card-soft hover:text-ink"
                aria-label={t("關閉")}
              >
                <FiX className="size-4" />
              </button>
            </div>
            <div className="min-h-0 flex-1">
              {renderSidebarNav(false, () => setMobileNavOpen(false))}
            </div>
          </aside>
        </div>
      )}

      {/* Manage Navigation Items Modal */}
      {manageNavOpen && (
        <Overlay onClose={() => setManageNavOpen(false)}>
          <div
            className={`${card} flex max-h-[85vh] w-132 max-w-full flex-col gap-4 overflow-hidden`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 border-b border-line pb-3">
              <div>
                <h3 className="text-base font-bold text-ink">{translate("管理導航項")}</h3>
                <p className="mt-0.5 text-xs text-ink-muted">
                  {translate("勾選要顯示在左側導航欄的功能頁籤，偏好設定按實例獨立儲存。")}
                </p>
              </div>
              <button
                type="button"
                className="inline-flex size-8 items-center justify-center rounded-lg text-ink-muted transition hover:bg-card-soft hover:text-ink"
                onClick={() => setManageNavOpen(false)}
                aria-label={t("關閉")}
              >
                <FiX className="size-4" />
              </button>
            </div>

            <div className="monitor-scroll flex flex-1 flex-col gap-4 overflow-y-auto pr-1">
              {TAB_GROUPS.map((group) => {
                const items = group.tabs
                  .filter((id) => id !== "bossrespawn" || SHOW_BOSS_RESPAWN)
                  .map((id) => tabMetaMap.get(id))
                  .filter((tb): tb is (typeof TABS)[number] => !!tb);
                if (items.length === 0) return null;
                return (
                  <div key={group.id}>
                    <div className="mb-1.5 text-[11px] font-semibold tracking-wider text-ink-muted uppercase">
                      {translate(group.label)}
                    </div>
                    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                      {items.map((tb) => {
                        const locked = LOCKED_TABS.includes(tb.id);
                        const shown = locked || !hiddenTabs.includes(tb.id);
                        return (
                          <button
                            key={tb.id}
                            type="button"
                            disabled={locked}
                            onClick={() => {
                              if (locked) return;
                              if (shown) {
                                setHiddenTabs([...hiddenTabs, tb.id]);
                              } else {
                                setHiddenTabs(hiddenTabs.filter((id) => id !== tb.id));
                              }
                            }}
                            className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left text-xs font-semibold transition ${
                              shown
                                ? "border-pal/40 bg-pal/8 text-ink"
                                : "border-line bg-card-soft/50 text-ink-muted hover:border-pal/40 hover:text-ink"
                            } ${locked ? "cursor-not-allowed opacity-75" : ""}`}
                          >
                            <span className="inline-flex min-w-0 items-center gap-2">
                              <span className={shown ? "text-pal" : "text-ink-muted"}>{TAB_ICONS[tb.id]}</span>
                              <span className="truncate">{translate(tb.label)}</span>
                            </span>
                            <span
                              className={`grid size-4 shrink-0 place-items-center rounded border ${
                                shown
                                  ? "border-pal bg-pal text-white"
                                  : "border-line bg-card text-transparent"
                              }`}
                            >
                              <FiCheck className="size-3" />
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-line pt-3">
              <button
                type="button"
                className={`${btnGhost} inline-flex items-center gap-1.5 text-xs`}
                onClick={() => {
                  setHiddenTabs(defaultHiddenTabs(enhancedMode, palDefender));
                  setTabOrder(TABS.map((tb) => tb.id));
                }}
              >
                <FiRefreshCw className="size-3.5" /> {translate("恢復預設分頁與順序")}
              </button>
              <button
                type="button"
                className={`${btn} text-xs`}
                onClick={() => setManageNavOpen(false)}
              >
                {t("完成")}
              </button>
            </div>
          </div>
        </Overlay>
      )}

      {/* Main Body: Left Collapsible Sidebar + Right Scrollable Content */}
      <div className="flex min-h-0 flex-1">
        <aside
          className={`sticky top-12 hidden h-[calc(100vh-3rem)] shrink-0 border-r border-line bg-card transition-[width] duration-200 lg:block ${
            sidebarCollapsed ? "w-14" : "w-56"
          }`}
        >
          {renderSidebarNav(sidebarCollapsed)}
        </aside>

        <main className="min-w-0 flex-1 px-3 py-3 sm:px-5 sm:py-4">
          <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-3.5">

      {countdown !== null && (
        <div className="flex items-center justify-between gap-3 rounded-xl bg-sun/15 px-3 py-2 text-[13px] font-bold text-sun">
          <span>{t("已在遊戲聊天室公告,{n} 秒後執行…", { n: countdown })}</span>
          <button
            className="shrink-0 underline underline-offset-2 transition hover:opacity-80"
            onClick={() => void cancelDowntime()}
          >
            {countdownAction.current === "restart" ? t("取消重啟") : t("取消停止")}
          </button>
        </div>
      )}

      {detail.status === "installing" && (
        <div className="rounded-xl border-2 border-sun/40 bg-sun/10 px-4 py-3">
          <InstallProgress percent={detail.installProgress} />
        </div>
      )}

      {portConflict && (
        <PortConflictModal
          client={client}
          instanceId={instanceId}
          check={portConflict}
          onResolved={() => {
            setPortConflict(null);
            void act("start", true);
          }}
          onClose={() => setPortConflict(null)}
        />
      )}

      {worldOptionsConflict && (
        <WorldOptionsBlockModal
          client={client}
          instanceId={instanceId}
          worldGuid={worldOptionsConflict.worldGuid}
          onResolved={() => {
            setWorldOptionsConflict(null);
            void act("start");
          }}
        />
      )}

      {showConsole && (
        <Overlay onClose={() => setShowConsole(false)}>
          <div
            className={`${card} flex h-[82vh] w-240 max-w-full flex-col gap-3 overflow-hidden`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex shrink-0 items-center justify-between">
              <h2 className="inline-flex items-center gap-2 text-lg font-extrabold">
                <FiTerminal className="size-5 text-pal" /> {t("指令台")}
              </h2>
              <button className={btnGhost} onClick={() => setShowConsole(false)} aria-label={t("關閉")}>
                <FiX className="size-4" />
              </button>
            </div>
            <ConsoleTab client={client} instanceId={detail.id} />
          </div>
        </Overlay>
      )}

      {showLogs && (
        <Overlay onClose={() => setShowLogs(false)}>
          <div
            className={`${card} flex max-h-[90vh] w-240 max-w-full flex-col gap-3 overflow-y-auto`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex shrink-0 items-center justify-between">
              <h2 className="inline-flex items-center gap-2 text-lg font-extrabold">
                <FiFileText className="size-5 text-pal" /> {t("日誌")}
              </h2>
              <button className={btnGhost} onClick={() => setShowLogs(false)} aria-label={t("關閉")}>
                <FiX className="size-4" />
              </button>
            </div>
            <LogsTab client={client} instanceId={detail.id} />
          </div>
        </Overlay>
      )}

      {notice && (
        <p className="rounded-xl bg-grass/10 px-3 py-2 text-[13px] font-bold text-grass">{notice}</p>
      )}
      {error && (
        <p className={`${errorCls} inline-flex flex-wrap items-center gap-2`}>
          <span className="min-w-0 break-all">{error}</span>
          <button
            className="shrink-0 underline underline-offset-2 hover:opacity-80"
            onClick={() => setShowLogs(true)}
          >
            {t("查看日誌")}
          </button>
        </p>
      )}

      {restartHalted && (
        <p className={`${errorCls} inline-flex flex-wrap items-start gap-2`}>
          <FiAlertTriangle className="mt-0.5 size-4 shrink-0" />
          <span>
            {t("伺服器連續崩潰達上限,自動重啟已暫停。請先查日誌排除原因(常見:模組不相容、存檔損壞),再手動啟動。")}{" "}
            <button className="underline underline-offset-2 hover:opacity-80" onClick={() => setShowLogs(true)}>
              {t("查看日誌")}
            </button>{" "}
            <button className="underline underline-offset-2 hover:opacity-80" onClick={() => setTab("restart")}>
              {t("重啟設定")}
            </button>
          </span>
        </p>
      )}

      {unexpectedStop && (
        <p className={`${errorCls} inline-flex flex-wrap items-start gap-2`}>
          <FiAlertTriangle className="mt-0.5 size-4 shrink-0" />
          <span>
            {t("伺服器意外停止了(不是你按的)。最常見原因:模組與遊戲版本不相容、世界設定檔損壞、或記憶體不足。")}{" "}
            <button
              className="underline underline-offset-2 hover:opacity-80"
              onClick={() => setShowLogs(true)}
            >
              {t("查看日誌")}
            </button>{" "}
            <button
              className="underline underline-offset-2 hover:opacity-80"
              onClick={() => setUnexpectedStop(false)}
            >
              {t("知道了")}
            </button>
          </span>
        </p>
      )}

      {detail.installError && (
        <p className={`${errorCls} inline-flex flex-wrap items-start gap-2`}>
          <FiAlertTriangle className="mt-0.5 size-4 shrink-0" />
          {/* whitespace-pre-wrap:錯誤訊息可能帶「下載器輸出尾段」多行診斷 */}
          <span className="whitespace-pre-wrap">
            {t("安裝失敗")}:{" "}
            {detail.installError.code === "disk-full"
              ? t("磁碟空間不足,請清出更多空間後再試(Palworld 伺服器約需數十 GB)。")
              : detail.installError.message}{" "}
            <button
              className="underline underline-offset-2 hover:opacity-80"
              onClick={() => setShowLogs(true)}
            >
              {t("查看日誌")}
            </button>
          </span>
        </p>
      )}

      {tab === "overview" && <OverviewTab client={client} detail={detail} onRefresh={refresh} />}
      {tab === "performance" && (
        <PerformanceTab client={client} instanceId={detail.id} running={detail.status === "running"} />
      )}
      {tab === "players" && (
        <PlayersTab
          client={client}
          instanceId={detail.id}
          onGoToPalDefender={palDefender ? () => setTab("paldefender") : undefined}
          onShowOnMap={(x, y) => {
            setMapFocus({ x, y, n: Date.now() });
            setTab("map");
          }}
        />
      )}
      {tab === "guilds" && (
        <GuildsTab
          client={client}
          instanceId={detail.id}
          onShowOnMap={(x, y) => {
            setMapFocus({ x, y, n: Date.now() });
            setTab("map");
          }}
        />
      )}
      {tab === "monitor" && (
        <MonitorTab
          client={client}
          instanceId={detail.id}
          running={detail.status === "running"}
        />
      )}
      {tab === "leaderboard" && <LeaderboardTab client={client} instanceId={detail.id} />}
      {tab === "map" && <MapTab client={client} instanceId={detail.id} externalFocus={mapFocus} />}
      {tab === "settings" && (
        <SettingsEditor
          settings={detail.settings}
          saving={saving}
          onSave={saveSettings}
          client={client}
          instanceId={detail.id}
          canEditRaw={true}
          running={detail.status === "running" && detail.backend === "native"}
          onSynced={() => void refresh()}
        />
      )}
      {tab === "engine" && (
        <EngineTab client={client} instanceId={detail.id} running={detail.status === "running"} />
      )}
      {tab === "mods" && (
        <ModsTab
          client={client}
          instanceId={detail.id}
          running={detail.status === "running"}
          onModsChanged={checkPalDefender}
        />
      )}
      {tab === "paldefender" && (
        <PalDefenderTab client={client} instanceId={detail.id} running={detail.status === "running"} />
      )}
      {tab === "palstats" && <PalStatsTab client={client} instanceId={detail.id} running={detail.status === "running"} />}
      {SHOW_BOSS_RESPAWN && tab === "bossrespawn" && <BossRespawnTab client={client} instanceId={detail.id} running={detail.status === "running"} />}
      {tab === "summons" && (
        <PalSummonEventsTab client={client} instanceId={detail.id} running={detail.status === "running"} />
      )}
      {tab === "breeding" && (
        <>
          <BreedingTab
            client={client}
            instanceId={detail.id}
            onShowOnMap={(x, y) => setBreedingMapFocus({ x, y, n: Date.now() })}
          />
          {breedingMapFocus && (
            <MapTab
              client={client}
              instanceId={detail.id}
              externalFocus={breedingMapFocus}
              overlayOnly
              onOverlayClose={() => setBreedingMapFocus(null)}
            />
          )}
        </>
      )}
      {tab === "saves" && (
        <SavesTab client={client} instanceId={detail.id} running={detail.status === "running"} />
      )}
      {tab === "restart" && <RestartCard client={client} instanceId={detail.id} />}
      {tab === "webhooks" && <WebhookSettingsTab client={client} instanceId={detail.id} />}
      {tab === "discord-bot" && <DiscordBotTab client={client} instanceId={detail.id} />}
      {tab === "instance" && (
        <InstanceSettingsTab client={client} detail={detail} onChanged={refresh} onDeleted={onDeleted} />
      )}
          </div>
        </main>
      </div>
    </div>
  );
}

function OverviewTab({
  client,
  detail,
  onRefresh,
}: {
  client: AgentClient;
  detail: Detail;
  onRefresh: () => void;
}) {
  useI18n();
  const [enhancements, setEnhancements] = useState<string[] | null>(null);
  const [hiddenCards, setHiddenCards] = useHiddenCards();

  useEffect(() => {
    client
      .mods(detail.id)
      .then((m) => {
        const on: string[] = [];
        if (m.paldefender.installed) on.push("PalDefender");
        if (m.ue4ss.installed) on.push("UE4SS");
        setEnhancements(on);
      })
      .catch(() => setEnhancements(null));
  }, [client, detail.id]);

  const rows: [string, React.ReactNode][] = [
    [t("狀態"), t(STATUS_LABELS[detail.status])],
    [t("運行方式"), detail.backend === "native" ? t("原生") : detail.backend === "docker" ? t("Docker 容器") : t("Kubernetes Pod")],
    [
      t("類型"),
      enhancements && enhancements.length > 0 ? t("強化({list})", { list: enhancements.join(" + ") }) : t("原味"),
    ],
    [t("遊戲埠(UDP)"), String(detail.gamePort)],
    ["REST API", detail.settings.RESTAPIEnabled ? t("啟用({port})", { port: Number(detail.settings.RESTAPIPort) }) : t("停用")],
    ["RCON", detail.settings.RCONEnabled ? t("啟用({port})", { port: Number(detail.settings.RCONPort) }) : t("停用")],
    [detail.backend === "native" ? t("行程 PID") : detail.backend === "docker" ? t("容器 ID") : t("Pod 名稱"), detail.runtimeId ? detail.runtimeId.slice(0, 12) : "—"],
    // 伺服器目錄刻意不放總覽(截圖/直播容易外洩本機路徑);要看去實例「設定」分頁,那裡有遮蔽。
    [t("建立時間"), new Date(detail.createdAt).toLocaleString()],
  ];

  return (
    <div className="flex flex-col gap-4">
      {/* 邀請卡顯示時:左欄「伺服器資訊+遊戲版本」疊放,右欄邀請卡(內容高度);
          關掉邀請卡後:回到資訊左、版本右的兩欄並排。 */}
      {(() => {
        const infoCard = (
          <div className={card}>
            <h3 className="mb-3 text-sm font-extrabold text-ink-muted">{t("伺服器資訊")}</h3>
            <dl className="flex flex-col gap-2">
              {rows.map(([k, v], i) => (
                <div key={i} className="flex items-center justify-between gap-4 text-sm">
                  <dt className="shrink-0 text-ink-muted">{k}</dt>
                  <dd className="min-w-0 text-right font-bold">
                    {typeof v === "string" ? <span className="break-all">{v}</span> : v}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        );
        const versionCard = (
          <VersionCard
            client={client}
            instanceId={detail.id}
            running={detail.status === "running"}
            canReinstall={detail.backend === "native"}
            onUpdateStarted={onRefresh}
          />
        );
        return hiddenCards.includes("invite") ? (
          <div className="grid gap-4 sm:grid-cols-2">
            {infoCard}
            {versionCard}
          </div>
        ) : (
          <div className="grid items-start gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-4">
              {infoCard}
              {versionCard}
            </div>
            <ConnectionCard
              client={client}
              instanceId={detail.id}
              onDismiss={() => setHiddenCards([...hiddenCards, "invite"])}
            />
          </div>
        );
      })()}
    </div>
  );
}

/** 小圓角開關(重點標記 / 格式化 / 翻譯)。 */
function LogToggle({
  on,
  onChange,
  icon,
  label,
  disabled,
  title,
}: {
  on: boolean;
  onChange: (v: boolean) => void;
  icon?: React.ReactNode;
  label: string;
  disabled?: boolean;
  title?: string;
}) {
  return (
    <button
      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-extrabold transition ${
        on ? "bg-pal text-white" : "border-2 border-line bg-card-soft text-ink-muted hover:border-pal"
      } ${disabled ? "cursor-not-allowed opacity-50 hover:border-line" : ""}`}
      onClick={() => !disabled && onChange(!on)}
      disabled={disabled}
      title={title}
      aria-pressed={on}
    >
      {icon} {label}
    </button>
  );
}

function LogsTab({ client, instanceId }: { client: AgentClient; instanceId: string }) {
  useI18n();
  const [sources, setSources] = useState<LogSource[]>([]);
  const [source, setSource] = useState<LogSourceId | "">("");
  const [lines, setLines] = useState<string[]>([]);
  const prefs = useLogPrefs();
  const transRef = useRef<Map<string, string>>(new Map());
  const [, bumpTrans] = useState(0);
  const bottomRef = useRef<HTMLDivElement>(null);
  // 廣播訊息(從玩家分頁移來):日誌串流就在上方,管理員能邊看聊天邊回話。
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const sendAnnounce = async () => {
    if (!message.trim()) return;
    setSending(true);
    setSendError(null);
    try {
      await client.announce(instanceId, message.trim());
      setMessage("");
    } catch (err) {
      setSendError(err instanceof Error ? err.message : String(err));
    } finally {
      setSending(false);
    }
  };

  useEffect(() => {
    client
      .logSources(instanceId)
      .then((s) => {
        setSources(s);
        // 預設選第一個可用來源(PalDefender 優先,否則原生遊戲);不再寫死已移除的 agent。
        setSource((cur) => (cur && s.some((x) => x.id === cur) ? cur : s[0]?.id ?? ""));
      })
      .catch(() => setSources([]));
  }, [client, instanceId]);

  useEffect(() => {
    if (!source) return;
    setLines([]);
    const socket = client.logsSocket(instanceId, source);
    // Windows 的日誌是 CRLF,切行後每行尾端會留一個 \r;不去掉的話,formatLine 裡收在
    // 行尾的 regex($ 錨點)會匹配失敗(JS 的 $ 不在 \r 前匹配)。進來就正規化掉。
    socket.onmessage = (ev) => setLines((prev) => [...prev.slice(-999), String(ev.data).replace(/\r+$/, "")]);
    socket.onclose = (ev) => {
      if (ev.code !== 1000 && ev.code !== 1005) {
        setLines((prev) => [...prev, t("— 日誌串流已中斷({reason})—", { reason: String(ev.reason || ev.code) })]);
      }
    };
    return () => socket.close();
  }, [client, instanceId, source]);

  // 翻譯:把要翻的行一次「批次」送 agent 代理 Google 翻譯(換行合併,
  // 一個請求翻很多行 → 即時感),結果快取,同句不重複。格式化開著就只翻套不了版的一般行訊息
  // (事件行已中文套版);沒開就整行送翻。英文介面不翻。開著時新行進來會再補翻。
  useEffect(() => {
    if (!prefs.translate) return;
    const tlv = translateTarget();
    if (tlv === "en") return;
    // 收集近 300 行裡還沒翻的句子(去重)。
    const need: string[] = [];
    const seen = new Set<string>();
    for (const line of lines.slice(-300)) {
      let q: string;
      if (prefs.format) {
        if (formatLine(line)) continue; // 事件行不翻
        const g = genericLine(line);
        if (!g || !g.message.trim()) continue;
        q = g.message;
      } else {
        q = line.replace(/[\s﻿]+$/, "");
        if (!q.trim()) continue;
      }
      if (transRef.current.has(`${tlv}\n${q}`) || seen.has(q)) continue;
      seen.add(q);
      need.push(q);
    }
    if (!need.length) return;
    need.forEach((q) => transRef.current.set(`${tlv}\n${q}`, "")); // 佔位避免同句重複請求
    // 注意:不要因 effect 重跑(串流每來一行就重跑)而丟棄結果 —— transRef 是持久的 ref,
    // 一律寫回快取才不會讓在途批次的譯文被孤兒化。翻到的寫回;失敗/空的移除佔位讓下次重試。
    (async () => {
      try {
        const r = await client.translateBatch(need, tlv);
        need.forEach((q, i) => {
          const val = r.texts[i] || "";
          if (val) transRef.current.set(`${tlv}\n${q}`, val);
          else transRef.current.delete(`${tlv}\n${q}`);
        });
      } catch {
        need.forEach((q) => transRef.current.delete(`${tlv}\n${q}`));
      }
      bumpTrans((v) => v + 1);
    })();
  }, [prefs.translate, prefs.format, lines, client]);

  // 只看重點:錯誤/警告過濾(重用 classifyLine 分類);聊天=chat/join/leave/death/capture
  const [logFilter, setLogFilter] = useState<"all" | "issues" | "chat">("all");
  // 智慧跟捲:使用者在底部才自動捲;往上回看時暫停,顯示「N 行新日誌」浮動按鈕
  const atBottomRef = useRef(true);
  const [pendingLines, setPendingLines] = useState(0);
  const scrollBoxRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (atBottomRef.current) {
      bottomRef.current?.scrollIntoView({ behavior: "smooth" });
      setPendingLines(0);
    } else {
      setPendingLines((n) => n + 1);
    }
  }, [lines]);
  const jumpToLatest = () => {
    atBottomRef.current = true;
    setPendingLines(0);
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  const highlight = prefs.highlight;
  const format = prefs.format;
  const translate = prefs.translate;
  const tl = translateTarget();

  return (
    <div className="flex flex-col gap-3">
      {sources.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {sources.map((s) => (
            <button
              key={s.id}
              className={
                s.id === source
                  ? "rounded-full bg-pal px-4 py-1.5 text-[13px] font-extrabold text-white"
                  : "rounded-full border-2 border-line bg-card-soft px-4 py-1.5 text-[13px] font-extrabold text-ink-muted transition hover:border-pal disabled:opacity-40 disabled:hover:border-line"
              }
              onClick={() => setSource(s.id)}
              disabled={!s.available}
              title={s.available ? undefined : t("此日誌尚未產生")}
            >
              {t(s.label)}
            </button>
          ))}
        </div>
      )}

      {source && (
        <p className="inline-flex w-fit items-center gap-1.5 rounded-full bg-card-soft px-3 py-1 text-[12px] font-bold text-ink-muted">
          <FiFileText className="size-3.5" />
          {t("日誌來源:{src}", { src: t(sources.find((s) => s.id === source)?.label ?? source) })}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <LogToggle on={prefs.highlight} onChange={prefs.setHighlight} label={t("重點標記")} />
        <LogToggle on={prefs.format} onChange={prefs.setFormat} icon={<FiAlignLeft className="size-4" />} label={t("格式化")} />
        <LogToggle
          on={translate}
          onChange={prefs.setTranslate}
          icon={<FiGlobe className="size-4" />}
          label={t("翻譯")}
        />
        <span className="mx-1 h-5 w-0.5 rounded bg-line" />
        {(
          [
            { id: "all", label: "全部" },
            { id: "issues", label: "錯誤與警告" },
            { id: "chat", label: "聊天與事件" },
          ] as const
        ).map((f) => (
          <button
            key={f.id}
            className={
              logFilter === f.id
                ? "rounded-full bg-pal px-3 py-1 text-[12px] font-extrabold text-white"
                : "rounded-full border-2 border-line bg-card-soft px-3 py-1 text-[12px] font-extrabold text-ink-muted transition hover:border-pal"
            }
            onClick={() => setLogFilter(f.id)}
          >
            {t(f.label)}
          </button>
        ))}
      </div>

      <div className="relative">
      <div
        ref={scrollBoxRef}
        className="h-[440px] overflow-auto rounded-(--radius-cute) bg-[#1c1927] p-4 font-mono text-sm"
        onScroll={(e) => {
          const el = e.currentTarget;
          const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
          atBottomRef.current = atBottom;
          if (atBottom) setPendingLines(0);
        }}
      >
        {lines.length ? (
          lines.map((line, i) => {
            const cat = classifyLine(line);
            if (logFilter === "issues" && cat !== "warn" && cat !== "error") return null;
            if (logFilter === "chat" && (cat === null || cat === "warn" || cat === "error")) return null;
            const color = highlight ? categoryColor(cat) : "#cfd6df";
            let text = line;
            if (format) {
              const ev = formatLine(line);
              if (ev) {
                text = ev; // 事件行:套版好的
              } else {
                const g = genericLine(line);
                if (g) {
                  // 一般英文行:翻譯開著且有譯文就用譯文,否則用去前綴的原文。
                  const tr = translate && tl !== "en" ? transRef.current.get(`${tl}\n${g.message}`) : "";
                  text = `${g.time}  ${tr || g.message}`;
                }
              }
            } else if (translate && tl !== "en") {
              // 不格式化但開翻譯:整行送翻。
              const q = line.replace(/[\s﻿]+$/, "");
              text = transRef.current.get(`${tl}\n${q}`) || line;
            }
            return (
              <div key={i} className="whitespace-pre-wrap break-all" style={{ color }}>
                {maskSteamIdsInText(text)}
              </div>
            );
          })
        ) : (
          <span className="text-[#cfd6df]">{t("(尚無日誌)")}</span>
        )}
        <div ref={bottomRef} />
      </div>
      {pendingLines > 0 && (
        <button
          className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-pal px-4 py-1.5 text-[12px] font-extrabold text-white shadow-lg transition hover:bg-pal-strong"
          onClick={jumpToLatest}
        >
          {t("{n} 行新日誌,跳到最新", { n: pendingLines })}
        </button>
      )}
      </div>

      {/* 廣播訊息(從玩家分頁移來):貼在日誌下方,聊天訊息在上面滾,回話就在手邊。 */}
      {sendError && <p className={errorCls}>{sendError}</p>}
      <form
        className="flex shrink-0 items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void sendAnnounce();
        }}
      >
        <input
          className={`${inputCls} min-w-0 flex-1`}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder={t("輸入要廣播給所有玩家的訊息…")}
          maxLength={500}
        />
        <button className={`${btn} inline-flex shrink-0 items-center gap-1.5`} disabled={sending || !message.trim()}>
          <FiSend className="size-4" /> {sending ? t("發送中…") : t("廣播")}
        </button>
      </form>
    </div>
  );
}
