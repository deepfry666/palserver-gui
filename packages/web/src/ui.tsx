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
  "rounded-lg bg-pal px-3.5 py-1.5 text-[13px] font-semibold text-white shadow-xs transition " +
  "hover:bg-pal-strong active:scale-[0.98] " +
  "disabled:pointer-events-none disabled:opacity-50";
export const btnGhost =
  "rounded-lg border border-line bg-card px-3 py-1.5 text-[13px] font-semibold text-ink " +
  "transition hover:border-pal/50 hover:bg-card-soft active:scale-[0.98] " +
  "disabled:pointer-events-none disabled:opacity-50";
export const btnDanger =
  "rounded-lg border border-berry/35 bg-berry/8 px-3 py-1.5 text-[13px] font-semibold text-berry " +
  "transition hover:border-berry hover:bg-berry/15 active:scale-[0.98] " +
  "disabled:pointer-events-none disabled:opacity-50";
export const card = "rounded-(--radius-cute) border border-line bg-card p-5 shadow-(--shadow-cute)";
export const inputCls =
  "rounded-lg border border-line bg-card px-3 py-1.5 text-sm text-ink outline-none " +
  "transition placeholder:text-ink-muted/70 focus:border-pal focus:ring-2 focus:ring-pal/15";
export const labelCls = "flex flex-col gap-1.5 text-left text-xs font-semibold text-ink-muted";
export const errorCls = "rounded-lg border border-berry/30 bg-berry/10 px-3 py-2 text-[13px] font-semibold text-berry";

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
  running: "border-grass/40 bg-grass/15 text-grass",
  installing: "border-sun/40 bg-sun/15 text-sun",
  restarting: "border-sun/40 bg-sun/15 text-sun",
  starting: "border-pal/40 bg-pal/15 text-pal",
  exited: "border-berry/35 bg-berry/10 text-berry",
  missing: "border-berry/35 bg-berry/10 text-berry",
  created: "border-line bg-card-soft text-ink-muted",
};

export function StatusBadge({ status }: { status: InstanceStatus }) {
  useI18n();
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-semibold ${STATUS_CLS[status]}`}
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
