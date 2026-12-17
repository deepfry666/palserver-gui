# palserver GUI Design System

**Theme:** Palworld Warm Organic (Scheme C) — Light & Dark Dual-Theme  
**Core Principle:** Readability first (show less rather than unreadable), unified visual language across Dashboard and Instance Detail.

---

## 1. Color Tokens (`packages/web/src/styles.css`)

| Token | Light (Warm Cream) | Dark (Roasted Umber) | Usage |
|---|---|---|---|
| `--color-sky-soft` | `#f6f1e7` | `#1c1813` | App canvas background |
| `--color-card` | `#fffdf8` | `#26211a` | Primary cards, AppTopBar, Sidebar |
| `--color-card-soft` | `#efe7d6` | `#312a21` | Secondary buttons, hover fills, recessed panels |
| `--color-ink` | `#3b3226` | `#f3ece1` | Primary text |
| `--color-ink-muted` | `#665a47` | `#bfb29d` | Secondary text, labels (≥ 4.5:1 contrast) |
| `--color-pal` | `#3f8f5a` | `#5cb87a` | Primary brand accent (meadow green) |
| `--color-pal-strong` | `#327549` | `#72cc90` | Accent hover |
| `--color-grass` | `#3f8f5a` | `#5cb87a` | Online / healthy / Normal intensity |
| `--color-sun` | `#d98a1c` | `#e8a33a` | Warning / Hard intensity |
| `--color-sun-text` | `#a66108` | `#f5be62` | High-contrast warning text |
| `--color-berry` | `#c9483b` | `#e26b5e` | Critical / error / SuperHard intensity |
| `--color-hibernated` | `#2f8a7e` | `#4eb5a8` | Hibernated / background production |
| `--color-line` | `#e6dcc7` | `#3a3228` | 1px borders and dashed row dividers |

---

## 2. Typography Scale

**Hard floor:** No text smaller than `12px` anywhere in the UI (including badges, tags, chips, table headers and counters). Line-height ≥ `1.45` (the stock `text-xs` / `text-sm` / `text-base` line-heights are lifted to `1.5` in `@theme`). Numerals use `tabular-nums`. Body copy uses `--font-sans`; monospace only for code, logs, file paths and raw IDs — never for levels, counts or labels.

Tailwind v4 reads the `--text-*` namespace, so each role is a utility class:

| Role | Utility | Size | Weight | Line Height |
|---|---|---|---|---|
| Page title (PageHeader) | `text-page-title` | `22px` | `600` | `1.35` |
| Section title (SectionCard, card `h3`) | `text-section-title` | `16px` | `600` | `1.45` |
| Body | `text-body` / `text-sm` | `14px` | `400` / `500` | `1.5` |
| Secondary / meta | `text-secondary` / `text-[13px]` | `13px` | `400` / `500` | `1.5` |
| Minimum / label / chip | `text-min` / `text-xs` | `12px` | `500` / `600` | `1.5` |
| KPI value (StatCard) | `text-2xl` | `24px` | `700` | `1.25` |
| Modal title | `text-lg` | `18px` | `600` | — |

Arbitrary sizes below 12px (`text-[10px]`, `text-[11px]` …) are banned; use `text-xs`.

---

## 3. Avatars & Item Icons

| Element | Size | Tailwind |
|---|---|---|
| List primary Pal avatar (monitor table) | `36px` | `size-9` |
| Facility worker Pal avatar (single) | `32px` | `size-8` |
| Stacked Pal avatars (2+) | `28px` | `size-7`, `-space-x-2` |
| Map markers | Unchanged | — |
| Item / facility icon (list, chip) | `24px` | `size-6` |
| Item icon (warehouse card) | `40px` | `size-10` |
| KPI card inline item icon | `20px` | `size-5` |

---

## 4. Spacing & Layout Rhythm

- **Content width:** one container for every page — `pageContainer` in `ui.tsx` (`max-w-[1600px]`, `px-4 sm:px-6 lg:px-8`, `py-5 lg:py-6`, `gap-5`). The home page and the instance detail main column use the same constant.
- **Section gap:** `20px` (`gap-5`).
- **Card padding:** `20px` (`p-5`); stat cards `px-5 py-4`.
- **List rows:** min `52px`. Pal monitor rows are a fixed `64px` (`h-16` on every cell, `table-fixed`), so rows never differ in height; inline-error rows are the only exception.
- **Border radii:** `--radius-cute: 16px` (cards), `--radius-inner: 12px` (sub-cards, inputs, nav items), `9999px` (pills, badges).
- **Borders:** always `1px` (`border`); `border-2` / `border-[1.5px]` are retired.

---

## 5. Three-Tier Visual Hierarchy & Shared Components (`packages/web/src/ui.tsx`)

1. **`AppTopBar` (Level 1 — application chrome):**
   - Full-width sticky `h-14`, `bg-card`, `border-b border-line`.
   - Left: logo + `palserver GUI` (clickable → server list); on detail pages a `/ server name` breadcrumb and the mobile menu button.
   - Right: `GlobalTopBarActions` (language, theme, FAQ, settings) — identical on both pages; 36px round controls (`topBarIconBtn`).
2. **`PageHeader` (Level 2 — page identity):**
   - `22px/600` title + optional badge, `13px` meta line, right-aligned actions (36px pills). Separated from the content by `border-b` + `pb-5`.
   - Home: title「服务器」, meta「共 N 台 · M 台运行中」, actions 进阶显示 / 配置评估健检 / 导入存档 / 创建服务器.
   - Detail: title = server name + StatusBadge, meta = current tab · flavour · UDP port · version, actions = 启动/停止 · 重启 · 立即存档 · 日志 · 命令台.
3. **`SectionCard` (Level 3 — content block):** `16px` radius, header row (`16px/600` title, icon 18px, count pill, meta, toolbar) + body (`p-5`, or `flush` for tables/lists with a top divider).
4. **`StatCard`:** the single KPI card for the home overview *and* the monitor KPI strip. `13px` label + 18px icon, `24px/700` value, optional suffix / hint, tone (`good` / `warn` / `bad` / `muted`). Grid via `statGrid(count)` so the last row is never a single orphan.
5. **`SegmentedTabs`:** 36px capsule tabs with count pills (monitor 帕鲁监控 / 产线与后勤 / 仓库检索).
6. **`chipCls`:** 12px pill for tags/passives.

---

## 6. Sidebar Navigation (`InstanceDetail.tsx`)

- Same surface as cards: `bg-card`, `border-r border-line`, no shadow / dark edge; the column stretches the full page height with a sticky inner nav.
- Width `240px` (collapsed `68px`).
- Group heading: `12px`, `font-semibold`, `text-ink-muted`.
- Item: `14px`, icon `18px`, `min-h-10`, `rounded-(--radius-inner)`, ink-coloured text (not grey).
- Active: `bg-pal/12 text-pal font-semibold` + `4×20px` rounded green indicator on the sidebar edge.
- Hover: `bg-card-soft` (`#efe7d6` light).

---

## 7. Monitor-specific patterns (`MonitorTab.tsx`)

- **Header:** camp name (16px) + 「据点 Lv · 坐标」 meta and hibernation badge on the left, then right-aligned data-source controls with explicit text: 「桥接 v1.1.0 · 实时」 (popover for details), 「每 5 秒刷新 / 自动刷新已暂停」, refresh icon, 「重读存档」.
- **Work intensity (`WorkIntensityCard`):** full-width card directly under the header — three large radio segments (普通 green / 努力 amber / 超残酷 red), each with a one-line description; current option gets a coloured border, tinted fill, ring and a 「当前」 tag. Uses the existing `onSetWorkHard` write path.
- **View navigation:** `SegmentedTabs` on its own row below work intensity, followed by the KPI strip, alerts and the selected view.
- **Pal row:** col 1 = avatar 36 + name `15px/600` + `Lv` (13px muted) / second line ≤ 2 passive chips + `+N` (full list + gender/boss/lucky in tooltips); col 2 = work speed (15px) with friendship ♥ and condensation ★ as a 12px secondary line; then status, SAN/饱食, suitability toggles (22px chips, max two lines), assignment.
- **Warehouse card:** 40px icon + name `14px/600` + 「分布于 N 个箱子」 (12px) / big `×count` (18–20px/700) + 「拿进背包」 secondary pill. The action wraps below the count when space runs out and spans narrow cards. The `auto-rows-fr` grid keeps all cards the same height.

---

## 8. Localisation

Source strings stay Traditional Chinese (they are i18n keys); every user-visible key must exist in `public/i18n/zh-CN.json` (plus `en.json`, `ja.json`). Constants such as `WORK_HARD_META`, `SICKNESS_LABELS` are rendered through `t()`.

---

## 9. Dev fixtures (verification only)

`src/devPreview.tsx` is loaded via a dynamic import guarded by `import.meta.env.DEV`; production bundles contain none of it.

- `/__dev-home?advanced=1|0` — home dashboard inside the real `Shell`.
- `/__dev-instance?tab=<tab>&view=pals|ops|warehouse` — instance detail shell (top bar, sidebar, page header) with a mocked `AgentClient`.
- `/__dev-monitor?view=…` — bare MonitorTab harness.
