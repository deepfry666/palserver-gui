import { useState, type ReactNode } from "react";
import { FiChevronDown, FiInfo, FiX } from "react-icons/fi";
import type { InstanceStatus } from "@palserver/shared";
import { STATUS_LABELS } from "./labels";
import { t, useI18n } from "./i18n";
import { useHiddenCards } from "./tabPrefs";

/** 統一的空狀態/前置條件提示:虛線框、訊息置中,圖示與粗體標題可選。
 *  compact 給卡片/清單內嵌用(小 padding、小圖示)。 */
export function EmptyState({
  icon,
  title,
  children,
  compact = false,
  className = "",
}: {
  icon?: ReactNode;
  title?: ReactNode;
  children?: ReactNode;
  compact?: boolean;
  className?: string;
}) {
  return (
    <div
      className={`rounded-(--radius-cute) border border-dashed border-line bg-card-soft/40 text-center text-ink-muted ${
        compact ? "px-4 py-5" : "px-6 py-10"
      } ${className}`}
    >
      {icon && <div className={`mx-auto mb-2 w-fit opacity-75 ${compact ? "[&_svg]:size-7" : "[&_svg]:size-10"}`}>{icon}</div>}
      {title && <p className="font-semibold text-ink">{title}</p>}
      {children != null && children !== "" && (
        <div className={`text-[13px]${title || icon ? " mt-1" : ""}`}>{children}</div>
      )}
    </div>
  );
}

export const btn =
  "rounded-full bg-pal px-4 py-1.5 text-[13px] font-semibold text-white transition " +
  "hover:bg-pal-strong active:scale-[0.98] " +
  "disabled:pointer-events-none disabled:opacity-50";
export const btnGhost =
  "rounded-full border border-line/80 bg-card-soft px-3.5 py-1.5 text-[13px] font-semibold text-ink " +
  "transition hover:border-pal/45 hover:bg-line/70 active:scale-[0.98] " +
  "disabled:pointer-events-none disabled:opacity-50";
export const btnDanger =
  "rounded-full bg-berry/12 px-3.5 py-1.5 text-[13px] font-semibold text-berry " +
  "transition hover:bg-berry/20 active:scale-[0.98] " +
  "disabled:pointer-events-none disabled:opacity-50";
export const card = "rounded-(--radius-cute) border border-line bg-card p-5 shadow-(--shadow-cute)";
export const inputCls =
  "rounded-xl border border-line bg-card px-3 py-1.5 text-sm text-ink outline-none " +
  "transition placeholder:text-ink-muted/70 focus:border-pal focus:ring-2 focus:ring-pal/15";
export const labelCls = "flex flex-col gap-1.5 text-left text-xs font-semibold text-ink-muted";
export const errorCls = "rounded-xl border border-berry/30 bg-berry/10 px-3 py-2 text-[13px] font-semibold text-berry";

/** 上線時間統一顯示。優先序:agent lastSeen(精確日期+時間,即真實最後上線) >
 *  SAV daysAgo(整日精度,只顯示日期,避免時分秒淪為「現在」隨秒跳動) > 空。荒廢篩選另用天數。 */
export const fmtLastOnline = (
  daysAgo: number | null | undefined,
  lastSeen?: string,
): string =>
  lastSeen
    ? new Date(lastSeen).toLocaleString()
    : daysAgo != null
      ? new Date(Date.now() - daysAgo * 86_400_000).toLocaleDateString()
      : "";

/** 下拉選單:隱藏各瀏覽器不一致的原生箭頭,改用自繪 chevron(和語言切換一致)。 */
export function Select({
  value,
  onChange,
  children,
  className = "",
}: {
  value: string;
  onChange: (e: React.ChangeEvent<HTMLSelectElement>) => void;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span className="relative inline-flex w-full">
      <select
        className={`${inputCls} w-full cursor-pointer appearance-none pr-10 ${className}`}
        value={value}
        onChange={onChange}
      >
        {children}
      </select>
      <FiChevronDown className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-ink-muted" />
    </span>
  );
}

const STATUS_CLS: Record<InstanceStatus, string> = {
  running: "bg-grass/14 text-grass",
  installing: "bg-sun/16 text-sun-text",
  restarting: "bg-sun/16 text-sun-text",
  starting: "bg-pal/14 text-pal",
  exited: "bg-berry/12 text-berry",
  missing: "bg-berry/12 text-berry",
  created: "bg-card-soft text-ink-muted",
};

export function StatusBadge({ status }: { status: InstanceStatus }) {
  useI18n();
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS_CLS[status]}`}
    >
      <span className={`size-1.5 rounded-full bg-current ${status === "running" ? "animate-pulse" : ""}`} />
      {t(STATUS_LABELS[status])}
    </span>
  );
}

/** 伺服器安裝/更新的下載進度條(percent=null 表示還沒解析到進度,顯示未定式動畫)。 */
export function InstallProgress({ percent }: { percent: number | null }) {
  useI18n();
  return (
    <div className="mt-2">
      <div className="flex items-center justify-between text-xs font-bold text-sun">
        <span>{t("安裝中 — 正在下載伺服器檔案")}</span>
        <span className="font-mono">{percent !== null ? `${percent.toFixed(percent < 10 ? 1 : 0)}%` : "…"}</span>
      </div>
      <div className="mt-1 h-2 overflow-hidden rounded-full bg-line">
        {percent !== null ? (
          <div
            className="h-full rounded-full bg-sun transition-[width] duration-700 ease-out"
            style={{ width: `${Math.max(percent, 2)}%` }}
          />
        ) : (
          <div className="h-full w-1/4 animate-pulse rounded-full bg-sun/60" />
        )}
      </div>
    </div>
  );
}

export function Overlay({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[rgb(9_9_11/0.6)] p-3 backdrop-blur-[2px] sm:p-6"
      onClick={onClose}
    >
      {children}
    </div>
  );
}

/**
 * 常駐的黃色警告橫幅,右上角帶叉叉可按掉(收起後可在設定→「卡片隱藏」恢復)。
 * id 需登記在 tabPrefs 的 DISMISSIBLE_WARNINGS,設定頁才列得出來。
 */
export function DismissibleWarning({
  id,
  children,
  className,
}: {
  id: string;
  children: React.ReactNode;
  className?: string;
}) {
  useI18n();
  const [hidden, setHidden] = useHiddenCards();
  if (hidden.includes(id)) return null;
  return (
    <div
      className={`relative rounded-lg border border-sun/40 bg-sun/10 py-2 pl-3 pr-9 text-[13px] text-sun-text ${className ?? ""}`}
    >
      {children}
      <button
        className="absolute right-1.5 top-1.5 rounded-lg p-1 text-sun/70 transition hover:bg-sun/20 hover:text-sun"
        onClick={() => setHidden([...hidden, id])}
        title={t("關閉此提醒(可在設定恢復)")}
        aria-label={t("關閉此提醒(可在設定恢復)")}
      >
        <FiX className="size-4" />
      </button>
    </div>
  );
}

/** 「詳細資訊」開關按鈕 —— 玩家/公會詳情彈窗右上角共用,
 *  開啟時高亮(樣式比照地圖圖層開關)。 */
export function DetailsToggle({
  show,
  onToggle,
  hint,
}: {
  show: boolean;
  onToggle: () => void;
  /** tooltip:開關內包含哪些內容 */
  hint: string;
}) {
  useI18n();
  return (
    <button
      className={`${btnGhost} inline-flex items-center gap-1.5 ${show ? "border-pal text-pal" : ""}`}
      onClick={onToggle}
      title={hint}
    >
      <FiInfo className="size-3.5" />
      {t("詳細資訊")}
    </button>
  );
}

const DETAILS_KEY = "palserver.showDetails";

/** 「詳細資訊」開關的記憶(localStorage):關掉彈窗重開不會跳回收合狀態。 */
export function useDetailsPref(): [boolean, () => void] {
  const [show, setShow] = useState(() => {
    try {
      return localStorage.getItem(DETAILS_KEY) === "1";
    } catch {
      return false;
    }
  });
  const toggle = () =>
    setShow((v) => {
      const next = !v;
      try {
        localStorage.setItem(DETAILS_KEY, next ? "1" : "0");
      } catch {
        /* 私密模式等寫不進去:僅本次不記憶 */
      }
      return next;
    });
  return [show, toggle];
}

/* ═══════════════════════════════════════════════════════════════════════════
   Design-system primitives (see /DESIGN.md)
   三級層級:① AppTopBar(應用頂欄)② PageHeader(頁面頭)③ SectionCard(區塊卡片)。
   首頁與實例詳情頁共用,不要在各處手寫同類 class。
   ═══════════════════════════════════════════════════════════════════════════ */

/** 統一內容寬度與邊距(首頁、詳情頁主內容區共用)。 */
export const pageContainer = "mx-auto flex w-full max-w-[1600px] flex-col gap-5 px-4 py-5 sm:px-6 lg:px-8 lg:py-6";

/** 頂欄上的圖示按鈕(主題 / 設定 / 選單)。 */
export const topBarIconBtn =
  "inline-flex size-9 shrink-0 items-center justify-center rounded-full border border-line bg-card text-ink-muted " +
  "transition hover:border-pal/50 hover:bg-card-soft hover:text-ink";

/** ① 應用頂欄:全寬、卡片色底 + 底線;左 logo + 產品名(+ 麵包屑),右側全域操作。 */
export function AppTopBar({
  onHome,
  leading,
  breadcrumb,
  actions,
}: {
  onHome?: () => void;
  /** logo 前的元素(例:行動端選單鈕) */
  leading?: ReactNode;
  /** 產品名後的麵包屑(例:伺服器名稱) */
  breadcrumb?: ReactNode;
  actions?: ReactNode;
}) {
  useI18n();
  const brand = (
    <>
      <img src="/logo.png" alt="" className="size-8 shrink-0 rounded-lg border border-line" />
      <span className="truncate text-[15px] font-semibold tracking-tight text-ink">palserver GUI</span>
    </>
  );
  return (
    <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-line bg-card px-4 sm:px-6">
      <div className="flex min-w-0 items-center gap-2.5">
        {leading}
        {onHome ? (
          <button type="button" className="flex min-w-0 items-center gap-2.5" onClick={onHome} title={t("返回伺服器列表")}>
            {brand}
          </button>
        ) : (
          <span className="flex min-w-0 items-center gap-2.5">{brand}</span>
        )}
        {breadcrumb && (
          <>
            <span className="hidden text-ink-muted/60 sm:inline" aria-hidden="true">/</span>
            <span className="hidden min-w-0 truncate text-sm font-medium text-ink-muted sm:inline">{breadcrumb}</span>
          </>
        )}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </header>
  );
}

/** ② 頁面頭:22px 標題 + 狀態 + 13px 副資訊,右側主操作;底線與下方內容分隔。 */
export function PageHeader({
  title,
  badge,
  meta,
  actions,
  icon,
}: {
  title: ReactNode;
  badge?: ReactNode;
  meta?: ReactNode;
  actions?: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b border-line pb-5">
      <div className="flex min-w-0 items-center gap-3">
        {icon && (
          <span className="grid size-11 shrink-0 place-items-center rounded-(--radius-inner) bg-pal/12 text-pal [&_svg]:size-5">
            {icon}
          </span>
        )}
        <div className="min-w-0">
          <div className="flex min-w-0 flex-wrap items-center gap-2.5">
            <h1 className="truncate text-page-title text-ink">{title}</h1>
            {badge}
          </div>
          {meta && <div className="mt-1 text-secondary text-ink-muted">{meta}</div>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/** ③ 區塊卡片:16px 圓角;標題列(16px/600 + 圖示/計數/副資訊 + 右側工具列)+ 內容。
 *  flush:內容不留內距(表格/清單),以分隔線接在標題列下。 */
export function SectionCard({
  title,
  icon,
  count,
  meta,
  actions,
  children,
  flush = false,
  className = "",
  bodyClassName = "",
  sectionRef,
  ...rest
}: {
  title?: ReactNode;
  icon?: ReactNode;
  count?: ReactNode;
  meta?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
  flush?: boolean;
  className?: string;
  bodyClassName?: string;
  sectionRef?: React.Ref<HTMLElement>;
} & Omit<React.HTMLAttributes<HTMLElement>, "title">) {
  const hasHead = title != null || actions != null;
  return (
    <section
      ref={sectionRef}
      className={`rounded-(--radius-cute) border border-line bg-card shadow-(--shadow-cute) ${flush ? "overflow-hidden" : ""} ${className}`}
      {...rest}
    >
      {hasHead && (
        <div className={`flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 px-5 ${flush ? "py-4" : "pt-5"}`}>
          <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
            {title != null && (
              <h2 className="inline-flex items-center gap-2 text-section-title text-ink">
                {icon && <span className="text-pal [&_svg]:size-[18px]">{icon}</span>}
                {title}
                {count != null && (
                  <span className="rounded-full bg-card-soft px-2 py-0.5 text-xs font-semibold text-ink tabular-nums">
                    {count}
                  </span>
                )}
              </h2>
            )}
            {meta && <span className="text-secondary text-ink-muted tabular-nums">{meta}</span>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className={flush ? `${hasHead ? "border-t border-line" : ""} ${bodyClassName}` : `p-5 ${hasHead ? "pt-4" : ""} ${bodyClassName}`}>
        {children}
      </div>
    </section>
  );
}

export type StatTone = "default" | "good" | "warn" | "bad" | "muted";
const STAT_TONE_CLS: Record<StatTone, string> = {
  default: "text-ink",
  good: "text-grass",
  warn: "text-sun-text",
  bad: "text-berry",
  muted: "text-ink-muted",
};

/** 統一 KPI 卡(首頁總覽與監控台共用):13px 標籤 + 圖示,24px 數值 + 單位。 */
export function StatCard({
  label,
  icon,
  value,
  suffix,
  hint,
  tone = "default",
  onClick,
  title,
}: {
  label: ReactNode;
  icon?: ReactNode;
  value: ReactNode;
  suffix?: ReactNode;
  hint?: ReactNode;
  tone?: StatTone;
  onClick?: () => void;
  title?: string;
}) {
  const body = (
    <>
      <span className="flex w-full items-center justify-between gap-2 text-secondary font-medium text-ink-muted">
        <span className="truncate">{label}</span>
        {icon && <span className="shrink-0 text-pal [&_img]:size-5 [&_svg]:size-[18px]">{icon}</span>}
      </span>
      <span className={`mt-1.5 flex items-baseline gap-1.5 text-2xl leading-tight font-bold tabular-nums ${STAT_TONE_CLS[tone]}`}>
        {value}
        {suffix != null && <span className="text-sm font-medium text-ink-muted">{suffix}</span>}
      </span>
      {hint != null && <span className="mt-1 truncate text-xs text-ink-muted">{hint}</span>}
    </>
  );
  const cls =
    "flex min-w-0 flex-col items-start rounded-(--radius-cute) border border-line bg-card px-5 py-4 text-left shadow-(--shadow-cute)";
  return onClick ? (
    <button type="button" onClick={onClick} title={title} className={`${cls} transition hover:border-pal/50 active:scale-[0.99]`}>
      {body}
    </button>
  ) : (
    <div className={cls} title={title}>
      {body}
    </div>
  );
}

/** KPI 卡網格:依卡片數決定寬螢幕欄數,窄螢幕自動降為 2~3 欄,避免最後一列只剩一張。 */
export function statGrid(count: number): string {
  const wide =
    count >= 8 ? "xl:grid-cols-4 2xl:grid-cols-8" : count === 6 ? "lg:grid-cols-6" : count === 4 ? "lg:grid-cols-4" : "lg:grid-cols-3";
  return `grid grid-cols-2 gap-3 ${count % 3 === 0 ? "md:grid-cols-3" : "md:grid-cols-4"} ${wide}`;
}

/** 膠囊式分頁切換(監控台三視圖等)。 */
export function SegmentedTabs<T extends string>({
  items,
  value,
  onChange,
  ariaLabel,
}: {
  items: readonly { id: T; label: ReactNode; count?: number | null }[];
  value: T;
  onChange: (id: T) => void;
  ariaLabel?: string;
}) {
  return (
    <div className="inline-flex flex-wrap items-center gap-1 rounded-full border border-line bg-card-soft p-1" role="tablist" aria-label={ariaLabel}>
      {items.map((item) => {
        const active = item.id === value;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(item.id)}
            className={`inline-flex h-9 items-center gap-2 rounded-full px-4 text-sm font-semibold transition ${
              active ? "bg-card text-ink shadow-(--shadow-cute-hover)" : "text-ink-muted hover:text-ink"
            }`}
          >
            {item.label}
            {item.count != null && (
              <span
                className={`rounded-full px-2 py-px text-xs font-semibold tabular-nums ${
                  active ? "bg-pal/14 text-pal" : "bg-card/70 text-ink-muted"
                }`}
              >
                {item.count.toLocaleString()}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/** 小型標籤(詞條 / 狀態),全站最小 12px。 */
export const chipCls = "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold leading-normal";
