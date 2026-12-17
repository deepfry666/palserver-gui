# palserver GUI — v2.10.2

全面最佳化原生「監控台」分頁的資訊密度與視覺版面：預設改為緊湊型高密度帕魯表格（單屏可同覽 12–15 隻帕魯），新增「12 列矩陣」對齊視圖、「精簡卡片」切換與 12 項工種覆蓋統計條；補齊工作速度（工速）與詞條效果 hover 提示；修正據點休眠（`WaitForLoadingAround`）時將工作帕魯誤判為「發呆」的問題，並升級內建 `PalMonitorBridge` Lua 橋接器至 v1.0.1（即時回傳 HP / MaxHP / 工速，與存檔技巧書 `GotWorkSuitabilityAddRankList` 解析）。

Redesigns the native Monitoring Stand tab for high information density: defaults to a compact Pal table (fitting 12–15 Pals per desktop screen) with toggles for an aligned 12-column Monitoring Stand matrix and compact cards, an ultra-compact command bar, and a clickable 12-job workforce coverage strip. Adds per-Pal Work Speed (`craftSpeed` + Pal Soul rank) and localized passive skill effect tooltips, distinguishes hibernated base camps (`hibernated`) from genuine in-world idling (`idle`), parses Applied Technique Books (`GotWorkSuitabilityAddRankList`) in `Level.sav`, and updates the built-in `PalMonitorBridge` Lua script to v1.0.1 with live HP/MaxHP/CraftSpeed telemetry.

ネイティブ「監視台」タブの情報密度とレイアウトを大幅に刷新しました。デフォルトを高密度コンパクトテーブル（1 画面に 12〜15 体のパルを表示）に変更し、12 列マトリクス表示・コンパクトカード切替・クリック絞り込み対応の 12 適性カバレッジバーを追加。パルの作業速度（`craftSpeed`）とパッシブ効果ツールチップを追加し、拠点休止中（`hibernated`）が「サボり / 待機中（`idle`）」と誤判定される不具合を修正、組み込み `PalMonitorBridge` Lua を v1.0.1（リアルタイム HP / MaxHP / 作業速度取得対応）へ更新しました。

<details open>
<summary><b>🇨🇳 简体中文</b></summary>

### 界面与密度优化
- **高密度「监控台」紧凑布局**：
  - **超紧凑顶部控制栏**：将据点切换、工作强度分段开关（普通 / 努力 / 超残酷）、核心 KPI 胶囊（工作帕鲁 / 床位 / 温泉 / 饲料 / 药品 / 电力）、桥接器状态弹出面板与自动刷新整合至精简顶栏，仅在存在告警时展示单行告警胶囊。
  - **12 项工种覆盖统计条**：在帕鲁列表上方一目了然地展示 12 项工作适性的启用人数与最高等级（完整支持 Palworld 1.0+ Lv1–10 适性等级），点击任意工种即可一键筛选。
  - **默认高密度表格 +「12 列矩阵」+「精简卡片」三视图**：
    - 紧凑行高、支持按等级 / 工速 / 状态 / SAN / 饱食度及各工种等级排序；单屏可直观浏览 12–15 只工作帕鲁，浅色 / 深色主题与四语本地化完整适配。
    - 每行完整呈现帕鲁头像（含首领 / 稀有徽标）、等级、性别、浓缩星级、信赖度、**工作速度（工速）**、按品级着色的词条与效果悬浮提示、体征进度条（SAN / 饱食 / HP 提示）、行内可点击工种开关、带库存/配方状态的固定指派下拉菜单与原版「召回」按钮。
    - 产线与设施卡片直接显示已指派帕鲁头像与名称，同步紧凑排版后勤、2D 地图与 6 列仓库检索。

### 数据修复与桥接器更新
- **修复休眠据点误报「发呆中」**：新增独立动作分类 `hibernated`；当据点处于休眠加载状态（`workerDirectorState !== "Active"`，如 0 人在线的 `WaitForLoadingAround`）或 3D 帕鲁实体未生成时，准确显示为「挂机 · 设施名」或「休眠待命」，不再误计入「发呆中」并保留实时活跃据点的真实 `idle` 判定。
- **补齐工速、生命值与词条效果数据**：
  - 新增 `craftSpeed`（工作速度）与 `craftSpeedSoulRank`（帕鲁之魂工速强化等级），在 `@palserver/shared` 内置常见工作/据点/战斗/移动词条多语言效果说明；优化 `hp` / `maxHp` / `stomach` / `maxStomach` 三源合并，避免空值或 `0` 覆盖有效数值。
  - `Level.sav` 解析补全技巧书 `GotWorkSuitabilityAddRankList`（上限 Lv10）并防止其嵌套 `Rank` 覆盖帕鲁浓缩星级。
- **内置 `PalMonitorBridge` Lua 升级至 v1.0.1**：在原有纯原版 GameThread 轮询架构下新增 `pcall` 保护的实时 `GetHP()` / `GetMaxHP()` / `GetCraftSpeed()` / `CraftSpeed` / `Rank_CraftSpeed` 读取（向后兼容 v1.0.0 协议，零作弊接口）。

</details>

<details>
<summary><b>🇹🇼 繁體中文</b></summary>

### 介面與密度最佳化
- **高密度「監控台」緊湊版面**：
  - 合併據點切換、工作強度開關、關鍵 KPI 膠囊（工作數 / 床位 / 溫泉 / 飼料 / 藥品 / 電力）、橋接器狀態彈出選單與自動重新整理為超緊湊頂欄。
  - 新增 **12 項工種覆蓋統計條**（支援 Palworld 1.0+ Lv1–10 等級，點擊篩選）與三種帕魯檢視模式：**高密度緊湊表格（預設）**、**12 列矩陣**、**精簡卡片**，並支援多欄排序。
  - 產線與設施卡片直接顯示固定指派的帕魯頭像與名稱，全面強化單屏可用資訊量。

### 資料修正與橋接器更新
- **修正休眠據點誤判「發呆中」**：新增 `hibernated` 動作分類，區分據點休眠掛機（`掛機 · 設施` / `休眠待命`）與活躍據點真實發呆（`發呆`），不再污染「發呆中」統計。
- **補齊工速、HP 與詞條提示**：新增 `craftSpeed`、`craftSpeedSoulRank` 與詞條多語效果提示；修正 `Level.sav` 技巧書 `GotWorkSuitabilityAddRankList` 解析並避免覆寫濃縮星級；強化 `hp` / `maxHp` / `stomach` / `maxStomach` 合併回退。
- **內建 `PalMonitorBridge` Lua 升級至 v1.0.1**：新增 `pcall` 保護之即時 HP / MaxHP / 工速讀取（相容 v1.0.0，純原版唯讀擴充）。

</details>

<details>
<summary><b>🇺🇸 English</b></summary>

### UI & Information Density
- **High-Density Monitoring Stand Redesign**:
  - **Ultra-compact command bar**: Combines base camp selector, work intensity segmented control, inline KPI pills (workers, beds, hot springs, feed, medicine, power), Bridge status popover, view switcher, and refresh controls into a single compact header with conditional single-line alert chips.
  - **12-Suitability Workforce Coverage Strip**: Shows active worker counts and max levels (supporting Palworld 1.0+ Lv1–10) across all 12 work types with click-to-filter support.
  - **Compact Table (default), 12-Column Matrix, & Compact Cards**: Fits 12–15 Pals per desktop viewport with sortable columns, Work Speed (`craftSpeed`) readout, tier-colored passive chips with hover effect tooltips, compact SAN/Food/HP bars, inline suitability toggles, live-stock assignment dropdowns, and assigned Pal badges on production facilities.

### Data Fixes & Bridge v1.0.1
- **Hibernated camp status fix**: Introduces `"hibernated"` action category distinct from `"idle"` so unloaded camps (`workerDirectorState !== "Active"`) display background assignment (`Hibernated · Facility` / `Standby`) without inflating live idle counts.
- **Per-Pal telemetry & save parsing**: Adds `craftSpeed`, `craftSpeedSoulRank`, multi-locale passive effect tooltips (`MONITOR_PASSIVE_EFFECTS`), non-clobbering `hp`/`maxHp`/`stomach`/`maxStomach` merging, and `Level.sav` `GotWorkSuitabilityAddRankList` (Applied Technique Books) parsing without clobbering condensation `Rank`.
- **`PalMonitorBridge` Lua v1.0.1**: Adds `pcall`-guarded live reads for `GetHP()`, `GetMaxHP()`, `GetCraftSpeed()`, `SaveParameter.CraftSpeed`, and `SaveParameter.Rank_CraftSpeed` (strictly additive on schema v1, UE4SS v4.0.0 GameThread-only, pure vanilla).

</details>

<details>
<summary><b>🇯🇵 日本語</b></summary>

### UI・情報密度の改善
- **高密度「監視台」レイアウトへ刷新**：
  - 拠点切替・作業強度スイッチ・主要 KPI・ブリッジ状態ポップオーバー・更新操作をコンパクトなヘッダーに統合。
  - Palworld 1.0+（Lv1〜10）対応の **12 適性カバレッジバー**（クリック絞り込み対応）と、**高密度テーブル（デフォルト）・12 列マトリクス・コンパクトカード** の 3 表示モードおよびソート機能を追加。
  - 作業速度（`craftSpeed`）・パッシブ効果ツールチップ・生産施設へのアサイン済みパル表示を追加。

### データ修正・ブリッジ v1.0.1
- **休止中拠点の誤判定を修正**：`hibernated` カテゴリを新設し、プレイヤー不在で休止中の拠点パルが「待機中 / サボり（`idle`）」に誤集計されないように改善。
- **ステータス補強とセーブ解析改善**：`craftSpeed` / `craftSpeedSoulRank` / `hp` / `maxHp` / `stomach` の統合精度を向上し、`Level.sav` の作業適性上昇本（`GotWorkSuitabilityAddRankList`）解析および濃縮ランク上書き防止を実装。
- **組み込み `PalMonitorBridge` Lua v1.0.1**：`pcall` 保護付きでリアルタイムの HP / MaxHP / 作業速度を取得（純バニラ・スキーマ v1 後方互換）。

</details>
