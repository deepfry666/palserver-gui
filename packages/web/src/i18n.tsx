import { useEffect, useState } from "react";
import { FiChevronDown } from "react-icons/fi";

/**
 * i18n:繁中(zh-TW,原文)/ 簡中 / 英 / 日。
 *
 * 設計:程式碼裡的字串一律寫繁中原文,t() 拿原文當 key 查字典;其他語言字典是
 * public/i18n/{zh-CN,en,ja}.json 的「繁中 → 譯文」對照表,查不到就顯示繁中原文,
 * 所以漏翻不會壞版面。插值用 {名稱} 佔位,例:t("第 {n} 天", { n })。
 *
 * 所有語言均使用同源 bundled 檔(/i18n/{zh-CN,en,ja}.json),確保本地新增與校對的譯文不被遠端覆蓋。
 */

export type Lang = "zh" | "zh-CN" | "en" | "ja";

export const LANG_LABELS: Record<Lang, string> = {
  zh: "繁體中文",
  "zh-CN": "简体中文",
  en: "English",
  ja: "日本語",
};

const KEY = "palserver.lang";
const DICT_CACHE_PREFIX = "palserver.i18n.";
const LOCAL_BASE = "/i18n/";

type Dict = Record<string, string>;

function isLang(value: string | null): value is Lang {
  return value === "zh" || value === "zh-CN" || value === "en" || value === "ja";
}

function htmlLang(l: Lang): string {
  return l === "zh" ? "zh-TW" : l;
}

function detectLang(): Lang {
  try {
    const stored = localStorage.getItem(KEY);
    if (isLang(stored)) return stored;
  } catch {
    /* ignore */
  }
  const nav = (navigator.language || "").toLowerCase();
  if (nav.startsWith("zh")) {
    return /(^|-)zh-(tw|hk|mo|hant)(-|$)/.test(nav) ? "zh" : "zh-CN";
  }
  if (nav.startsWith("ja")) return "ja";
  return "en";
}

let lang: Lang = detectLang();
const dicts: Partial<Record<Lang, Dict>> = {};
const loaded = new Set<Lang>(); // 這個 session 已經跑過載入流程的語言
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

function readDictCache(l: Lang): Dict | null {
  try {
    return JSON.parse(localStorage.getItem(DICT_CACHE_PREFIX + l) ?? "null");
  } catch {
    return null;
  }
}

async function loadDict(l: Lang): Promise<void> {
  if (l === "zh" || loaded.has(l)) return;
  loaded.add(l);

  try {
    const res = await fetch(`${LOCAL_BASE}${l}.json`, {
      cache: "no-cache",
      signal: AbortSignal.timeout(4000),
    });
    if (res.ok) {
      dicts[l] = (await res.json()) as Dict;
      try {
        localStorage.removeItem(DICT_CACHE_PREFIX + l);
      } catch {
        /* ignore */
      }
      notify();
      return;
    }
  } catch {
    /* 同源檔不可用時再嘗試舊快取 */
  }
  const cached = readDictCache(l);
  if (cached) {
    dicts[l] = cached;
    notify();
  }
}

export function getLang(): Lang {
  return lang;
}

export function setLang(next: Lang): void {
  if (next === lang) return;
  lang = next;
  try {
    localStorage.setItem(KEY, next);
  } catch {
    /* 無痕模式等存不進去就只作用當次 */
  }
  document.documentElement.lang = htmlLang(next);
  void loadDict(next);
  notify();
}

/** 翻譯:原文(中文)→ 目前語言;插值 {k} 以 params[k] 代入。 */
export function t(source: string, params?: Record<string, string | number>): string {
  let out = (lang !== "zh" && dicts[lang]?.[source]) || source;
  if (params) {
    for (const [k, v] of Object.entries(params)) out = out.split(`{${k}}`).join(String(v));
  }
  return out;
}

/** 將遊戲自動產生的日文據點模板名換成目前介面的語言;自訂名稱保持原樣。 */
export function localizeBaseName(name: string, index: number): string {
  return !name || /^新規生成拠点テンプレート名\d+\(仮\)$/.test(name)
    ? t("據點 {n}", { n: index + 1 })
    : name;
}

/** React 入口:訂閱語言/字典變化,回傳 t 與目前語言。 */
export function useI18n(): { lang: Lang; setLang: (l: Lang) => void; t: typeof t } {
  const [, bump] = useState(0);
  useEffect(() => {
    const l = () => bump((n) => n + 1);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);
  return { lang, setLang, t };
}

/** 啟動:套 <html lang> 並預載目前語言的字典(main.tsx 掛載前呼叫)。 */
export function initI18n(): void {
  document.documentElement.lang = htmlLang(lang);
  void loadDict(lang);
}

/** header 上的語言下拉選單(樣式比照 ghost 按鈕)。原生箭頭位置各瀏覽器
 * 不一,改用 appearance-none + 自繪箭頭,右側留出舒服的間距。 */
export function LangSelect() {
  const { lang: current, setLang: set } = useI18n();
  return (
    <span className="relative inline-flex">
      <select
        className="h-8 appearance-none rounded-lg border border-line bg-card py-0 pr-8 pl-2.5 text-xs font-semibold text-ink outline-none transition hover:border-pal/60 hover:bg-card-soft focus:border-pal"
        value={current}
        onChange={(e) => set(e.target.value as Lang)}
        aria-label="Language"
      >
        {(Object.keys(LANG_LABELS) as Lang[]).map((l) => (
          <option key={l} value={l}>
            {LANG_LABELS[l]}
          </option>
        ))}
      </select>
      <FiChevronDown className="pointer-events-none absolute top-1/2 right-2.5 size-3.5 -translate-y-1/2 text-ink-muted" />
    </span>
  );
}
