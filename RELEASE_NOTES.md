# palserver GUI — v2.10.1

新增原生「監控台」分頁（整合內建 UE4SS v4.0.0 `PalMonitorBridge` 即時橋接器 + `PalDefender` REST + `Level.sav` 唯讀聚合），提供工作帕魯即時狀態、2D 據點地圖、12 項工作適性開關、固定設施指派、卡住帕魯召回、後勤/產線 9999 滿倉警示與據點倉庫箱搜尋；修正地圖座標傳送不再吞錯並支援遠距未載入區塊自動高空預載落地；全面移除贊助者鎖與相關介面元素，並將自我更新來源指向 `deepfry666/palserver-gui`。

Adds a native Monitoring Stand tab (combining the built-in UE4SS v4.0.0 `PalMonitorBridge` + `PalDefender` REST + read-only `Level.sav` aggregation) with live worker Pal actions/positions/SAN/stomach/sickness, a 2D base camp live map, pure-vanilla Monitoring Stand controls (work intensity, 12 work suitability toggles, fixed facility assignment, stuck Pal recall), logistics & 9999-full production alerts, and aggregated base chest search. Fixes map-coordinate teleport to surface real PalDefender RCON errors and auto-preload unloaded distant chunks at sky-safe altitude before landing. Removes all sponsor/early-access UI clutter and gates, and points in-app self-update at `deepfry666/palserver-gui`.

ネイティブの「監視台」タブを追加（組み込み UE4SS v4.0.0 `PalMonitorBridge` + `PalDefender` REST + 読み取り専用 `Level.sav` 集約）。拠点パルのリアルタイム行動・2D マップ・12 種の作業適性切替・固定アサイン・スタック時の呼び戻し・9999 満杯警告・拠点チェスト検索に対応。マップ座標テレポートのエラー握りつぶしと遠距離未ロードチャンクでの床検出失敗を修正。スポンサー表示・ゲートをすべて撤去し、自動更新先を `deepfry666/palserver-gui` に設定しました。

<details open>
<summary><b>🇨🇳 简体中文</b></summary>

### 新功能
- **原生「监控台」标签页（纯原版监控台操作）**：
  - 原生注册于「公会」标签页之后，支持「管理标签页」开关、排序与恢复默认，完整适配浅色/深色主题及繁中/简中/英/日四语。
  - **内置 `PalMonitorBridge`（UE4SS v4.0.0 / Palworld v1.1 兼容）**：支持一键安装、启用/停用、卸载，自动配置无头服务器 `UE4SS-settings.ini`，并更新 UE4SS 下载源至 `Okaetsu/RE-UE4SS@palworld-4.0.0`；未启用桥接器时自动优雅降级为 `PalDefender + Level.sav` 只读模式。
  - **纯原版监控台控制**：切换据点工作强度（普通 / 努力 / 超残酷）、单项切换帕鲁 12 项工作适性、固定指派/取消指派工作设施（休眠据点返回清晰提示）、一键召回卡住的帕鲁至终端重置（不含任何作弊回血或恢复 SAN 功能）。
  - **2D 据点实时地图与后勤/产线/仓库总览**：实时展示帕鲁位置与越界/卡点状态；只读解析 `Level.sav` 汇总饲料箱、医药箱（缺药红警）、床位/温泉配比、采矿/伐木/农园 9999 满仓警示、制作配方、发电储能、孵化器、配种牧场、远征、研究所 100% 提示，以及聚合据点所有 `ItemChest*` 储物箱物品搜索。

### 修复与优化
- **修复地图描点坐标传送**：不再吞掉 RCON 失败输出或硬编码返回 `OK`，真实透传 PalDefender 报错并在弹窗中清晰显示；针对远距未加载区块触发 `Failed to find floor` 时，自动先传至安全高空（`Z=55000`）触发区块流式加载，再重试落地。
- **全面清理赞助者界面与权限锁**：移除前端所有赞助者标签、星标、锁定横幅、识别码设置与上游赞助公告弹窗，并清理后端无用 403 赞助拦截检查。
- **自我更新指向当前 Fork**：默认更新仓库改为 `deepfry666/palserver-gui`（保留 `palsav-tools-v1` 上游兜底下载）。

</details>

<details>
<summary><b>🇹🇼 繁體中文</b></summary>

### 新功能
- **原生「監控台」分頁（純原版監控台操作）**：
  - 內建 `PalMonitorBridge`（相容 Palworld v1.1 與 UE4SS v4.0.0 `Okaetsu/RE-UE4SS@palworld-4.0.0`），支援一鍵安裝、啟用/停用、移除；未啟用時自動降級為 `PalDefender + Level.sav` 唯讀模式。
  - 支援工作強度切換（普通 / 努力 / 超殘酷）、12 項工作適性開關、固定設施指派/解除、召回卡住帕魯，並提供 2D 據點即時地圖、飼料/醫藥/床位/溫泉/產線 9999 滿倉警示與據點倉庫箱彙整搜尋。

### 修正與最佳化
- **修正地圖座標傳送**：嚴格檢查 PalDefender RCON 回應並回報真實錯誤；2 參數座標遇遠距未載入區塊 `Failed to find floor` 時自動高空安全點（`Z=55000`）預載並重試落地。
- **全面移除贊助者介面與 403 閘門**：清除所有贊助者標記、鎖定遮罩、識別碼設定與上游贊助公告。
- **自我更新指向本 Fork**：預設更新來源改為 `deepfry666/palserver-gui`（`palsav-tools-v1` 保留上游備援）。

</details>

<details>
<summary><b>🇺🇸 English</b></summary>

### New
- **Native Monitoring Stand Tab (Pure Vanilla Operations)**:
  - Integrated natively after the Guilds tab with full light/dark theme and zh-TW/zh-CN/en/ja localization.
  - Built-in `PalMonitorBridge` (Palworld v1.1 + UE4SS v4.0.0 via `Okaetsu/RE-UE4SS@palworld-4.0.0`) with one-click install/enable/disable/uninstall, headless `UE4SS-settings.ini` setup, and graceful read-only fallback (`PalDefender + Level.sav`).
  - Pure vanilla Monitoring Stand controls: base work intensity (`Normal` / `Hard` / `SuperHard`), per-Pal 12 work suitability toggles, fixed facility assign/unassign (with clear hibernated-camp feedback), and stuck Pal recall (no cheat heal/SAN endpoints).
  - 2D SVG live base camp map, logistics & production overview (feed boxes, medicine box alerts, beds/hot springs ratio, 9999-full gathering site badges, crafting recipes, power, incubators, breeding, expeditions, lab research), and aggregated warehouse search across all base `ItemChest*` containers.

### Fixes & Improvements
- **Map-coordinate teleport fix**: Stops swallowing PalDefender RCON failures or hardcoding `OK`; surfaces real error responses in `TeleportModal`. For 2-arg map coordinates hitting `Failed to find floor` in unloaded distant chunks, automatically preloads at sky-safe `Z=55000` and retries ground landing.
- **Sponsor UI & gate cleanup**: Removed all sponsor badges, lock overlays, license-key settings, upstream sponsor announcement popups, and unused backend 403 sponsor checks.
- **Fork self-update pointer**: Default GitHub update repo changed to `deepfry666/palserver-gui` (with `palserver-gui/palserver-gui` fallback for `palsav-tools-v1`).

</details>

<details>
<summary><b>🇯🇵 日本語</b></summary>

### 新機能
- **ネイティブ「監視台」タブ（純バニラ操作のみ）**：
  - 組み込み `PalMonitorBridge`（Palworld v1.1 + UE4SS v4.0.0 `Okaetsu/RE-UE4SS@palworld-4.0.0` 対応）のワンクリック導入・有効/無効切替・削除に対応。未導入時は `PalDefender + Level.sav` の読み取り専用モードへ自動フォールバック。
  - 作業強度切替、12 種の作業適性 ON/OFF、施設の固定アサイン/解除、スタックしたパルの呼び戻し、2D 拠点マップ、9999 満杯警告、拠点チェスト一括検索を搭載。

### 修正・改善
- **マップ座標テレポートの修正**：RCON エラーを握りつぶさず正確に通知し、未ロード遠距離チャンクでの `Failed to find floor` 時は上空 `Z=55000` への事前ロード後に地上へ再テレポートします。
- **スポンサー表示・ゲートの撤去**：UI のスポンサー表記・ロック表示・認証コード欄・上流スポンサー告知およびバックエンドの不要な 403 チェックを削除。
- **自動更新先の変更**：デフォルトの更新リポジトリを `deepfry666/palserver-gui` に変更しました（`palsav-tools-v1` の上流フォールバック付き）。

</details>
