/**
 * Dev-only fixture previews. Loaded exclusively through a dynamic import guarded by
 * `import.meta.env.DEV` in App.tsx, so production builds never include this module.
 *
 * Routes:
 *   /__dev-monitor?view=pals|ops|warehouse      — bare MonitorTab (legacy harness)
 *   /__dev-home[?advanced=1]                    — Dashboard (home) inside the real Shell
 *   /__dev-instance?tab=<Tab>&view=pals|ops|warehouse — InstanceDetail shell (sidebar + header)
 */
import { useRef, useState } from "react";
import {
  DEFAULT_RESTART_POLICY,
  type InstanceDetail,
  type InstanceStats,
  type InstanceSummary,
  type LiveStatus,
  type MonitorSuitabilityRequest,
  type WorldSettings,
} from "@palserver/shared";
import { AgentClient } from "./api";
import { Shell } from "./App";
import { MonitorTab } from "./MonitorTab";
import { DEV_MONITOR_SNAPSHOT } from "./devMonitorFixture";
import { SettingsModal } from "./SettingsModal";
import { ThemePicker } from "./ThemePicker";
import { ThemeToggle } from "./theme";
import { LangSelect } from "./i18n";
import type { Tab } from "./tabPrefs";

const NOW = Date.now();

const SUMMARIES: InstanceSummary[] = [
  {
    id: "dev-fixture",
    name: "帕鲁大陆 · 主服",
    backend: "native",
    flavor: "modded",
    gamePort: 8211,
    status: "running",
    createdAt: new Date(NOW - 86400_000 * 42).toISOString(),
    gameVersion: "v1.1.0.106683",
    updateAvailable: false,
    enhancements: ["PalDefender", "UE4SS"],
    installError: null,
    installProgress: null,
  },
  {
    id: "dev-creative",
    name: "建筑测试服",
    backend: "native",
    flavor: "vanilla",
    gamePort: 8212,
    status: "running",
    createdAt: new Date(NOW - 86400_000 * 9).toISOString(),
    gameVersion: "v1.1.0.106683",
    updateAvailable: true,
    enhancements: [],
    installError: null,
    installProgress: null,
  },
  {
    id: "dev-old",
    name: "旧世界存档(封存)",
    backend: "docker",
    flavor: "vanilla",
    gamePort: 8215,
    status: "exited",
    createdAt: new Date(NOW - 86400_000 * 180).toISOString(),
    gameVersion: "v0.6.9",
    updateAvailable: null,
    enhancements: [],
    installError: null,
    installProgress: null,
  },
  {
    id: "dev-new",
    name: "新手友善服",
    backend: "native",
    flavor: "vanilla",
    gamePort: 8217,
    status: "installing",
    createdAt: new Date(NOW - 3600_000).toISOString(),
    gameVersion: null,
    updateAvailable: null,
    enhancements: [],
    installError: null,
    installProgress: 63.4,
  },
];

const SETTINGS = {
  ServerName: "帕鲁大陆 · 主服",
  ServerDescription: "每周六晚上 8 点固定开荒",
  ServerPlayerMaxNum: 32,
  ServerPassword: "",
  AdminPassword: "dev",
  RESTAPIEnabled: true,
  RESTAPIPort: 8212,
  RCONEnabled: true,
  RCONPort: 25575,
  ExpRate: 1.5,
  PalCaptureRate: 1.2,
  DayTimeSpeedRate: 1,
  NightTimeSpeedRate: 1,
} as unknown as WorldSettings;

function detailOf(id: string): InstanceDetail {
  const s = SUMMARIES.find((x) => x.id === id) ?? SUMMARIES[0]!;
  return {
    ...s,
    settings: SETTINGS,
    autoStart: true,
    runtimeId: s.status === "running" ? "48213" : null,
    serverDir: null,
    effectiveServerDir: "C:\\palserver\\instances\\dev-fixture",
  };
}

function statsOf(id: string): InstanceStats {
  const seed = id.length;
  return {
    cpuPercent: 18 + seed * 2,
    cpuCores: 8,
    perCore: [22, 31, 12, 40, 18, 9, 27, 15],
    perCoreScope: "system",
    memoryBytes: (6.2 + seed * 0.2) * 1024 ** 3,
    memoryLimitBytes: 32 * 1024 ** 3,
    processCount: 3,
    uptimeSeconds: 3600 * 27 + 1260,
  };
}

function liveOf(id: string): LiveStatus {
  const n = id === "dev-fixture" ? 6 : 2;
  return {
    available: true,
    info: { version: "v1.1.0.106683", servername: id, description: "", worldguid: "DEV" },
    metrics: {
      serverfps: id === "dev-fixture" ? 58 : 60,
      currentplayernum: n,
      serverframetime: 16.9,
      maxplayernum: 32,
      uptime: 3600 * 27,
      basecampnum: 4,
      days: 128,
    },
    players: Array.from({ length: n }, (_, i) => ({
      name: ["阿翔", "小雨", "Kuro", "大熊", "Mika", "阿哲"][i] ?? `P${i}`,
      accountName: `player${i}`,
      playerId: `pid-${i}`,
      userId: `steam_7656119800000000${i}`,
      ip: "",
      ping: 30 + i * 9,
      location_x: 0,
      location_y: 0,
      level: 30 + i * 4,
      building_count: 120 + i * 30,
    })),
  };
}

/** AgentClient whose network calls are replaced with fixtures; anything unmocked rejects. */
function makeDevClient(): AgentClient {
  const real = new AgentClient({ url: "http://127.0.0.1:1", token: "" }, () => {});
  const ok = <T,>(v: T) => () => Promise.resolve(v);
  let snapshot = DEV_MONITOR_SNAPSHOT;
  const mocks: Record<string, (...args: never[]) => Promise<unknown>> = {
    listInstances: ok(SUMMARIES),
    getInstance: ((id: string) => Promise.resolve(detailOf(id))) as never,
    stats: ((id: string) => Promise.resolve(statsOf(id))) as never,
    live: ((id: string) => Promise.resolve(liveOf(id))) as never,
    monitor: async () => snapshot,
    monitorSetSuitability: async (_id: string, req: MonitorSuitabilityRequest) => {
      // Simulate a pending write and a fresh snapshot without mutating the rendered one.
      await new Promise((resolve) => setTimeout(resolve, 250));
      const next = structuredClone(snapshot);
      const camp = next.camps.find((c) => c.id === req.baseCampId);
      const pal = camp?.workers.find((w) => w.instanceId === req.palInstanceId);
      const entry = pal?.suitabilities.find((s) => s.type === req.suitability);
      if (!pal || !entry?.level) throw new Error("Invalid dev fixture suitability");
      entry.enabled = req.enabled;
      pal.disabledSuitabilities = pal.suitabilities.filter((s) => s.level > 0 && !s.enabled).map((s) => s.type);
      snapshot = next;
      return { ok: true, action: "suitability", message: "", updatedAt: new Date().toISOString() };
    },
    mods: ok({
      supported: true,
      serverInstalled: true,
      ue4ss: { installed: true, version: "4.0.0", enabled: true },
      paldefender: { installed: true, version: "1.10.1", enabled: true },
      luaMods: [{ name: "PalMonitorBridge", enabled: true }],
      luaModsDir: "Pal/Binaries/Win64/ue4ss/Mods",
      pakMods: [],
    }),
    version: ok({
      supported: true,
      gameVersion: "v1.1.0.106683",
      installedBuild: "8123456",
      latestBuild: "8123456",
      latestUpdatedAt: new Date(NOW - 86400_000 * 3).toISOString(),
      updateAvailable: false,
      checkedAt: new Date(NOW - 600_000).toISOString(),
      autoUpdate: true,
    }),
    connection: ok({
      gamePort: 8211,
      lan: ["192.168.1.20"],
      vpns: [{ name: "Tailscale", address: "100.88.12.4" }],
      publicIp: "203.0.113.24",
      behindNat: true,
      externalAddress: null,
    }),
    restartPolicy: ok({
      supported: true,
      policy: DEFAULT_RESTART_POLICY,
      events: [],
      restartsLastHour: 0,
      memoryMB: 6400,
    }),
    webhooks: ok([]),
    worldOptionsStatus: ok({ hasWorldOptions: false, worldGuid: null, supported: true }),
    info: ok({
      name: "dev",
      version: "2.12.0",
      dockerVersion: "",
      instanceCount: SUMMARIES.length,
      authenticated: true,
      platform: "win32",
    }),
  };
  return new Proxy(real, {
    get(target, prop, receiver) {
      if (typeof prop === "string" && prop in mocks) return mocks[prop];
      const v = Reflect.get(target, prop, receiver);
      if (typeof v === "function") {
        return () => Promise.reject(new Error(`dev fixture: ${String(prop)} not mocked`));
      }
      return v;
    },
  });
}

function primeMonitorView(view: string | null) {
  try {
    if (view === "pals" || view === "ops" || view === "warehouse") {
      localStorage.setItem("palserver.monitor.sectionView", view);
    } else if (!localStorage.getItem("palserver.monitor.sectionView")) {
      localStorage.setItem("palserver.monitor.sectionView", "ops");
    }
  } catch {
    /* ignore */
  }
}

export function DevPreview() {
  const path = window.location.pathname.replace(/\/+$/, "");
  const params = new URLSearchParams(window.location.search);
  primeMonitorView(params.get("view"));
  if (path === "/__dev-home" || path === "/__dev-instance") {
    if (params.get("advanced") === "1") localStorage.setItem("palserver.dashboardAdvanced", "1");
    if (params.get("advanced") === "0") localStorage.setItem("palserver.dashboardAdvanced", "0");
    return (
      <DevShell
        initialSelectedId={path === "/__dev-instance" ? "dev-fixture" : null}
        initialTab={(params.get("tab") as Tab | null) ?? (path === "/__dev-instance" ? "monitor" : undefined)}
      />
    );
  }
  return <DevMonitorPreview />;
}

function DevShell({ initialSelectedId, initialTab }: { initialSelectedId: string | null; initialTab?: Tab }) {
  const client = useRef(makeDevClient()).current;
  return (
    <Shell
      conn={{ url: "http://127.0.0.1:8250", token: "dev-preview-token" }}
      onDisconnect={() => {}}
      clientOverride={client}
      initialSelectedId={initialSelectedId}
      initialTab={initialTab}
    />
  );
}

/** Bare MonitorTab harness (kept for quick component checks). */
function DevMonitorPreview() {
  const client = useRef(makeDevClient()).current;
  const params = new URLSearchParams(window.location.search);
  const initialModal = params.get("modal");
  const [showSettings, setShowSettings] = useState(initialModal === "settings");
  const [showThemes, setShowThemes] = useState(initialModal === "themes");
  return (
    <div className="min-h-screen bg-sky-soft text-ink">
      {showSettings && (
        <SettingsModal
          client={client}
          conn={{ url: "http://127.0.0.1:8250", token: "dev-preview-token" }}
          onClose={() => setShowSettings(false)}
        />
      )}
      {showThemes && <ThemePicker onClose={() => setShowThemes(false)} />}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b border-line bg-card px-6">
        <span className="text-[15px] font-semibold">palserver GUI · DEV FIXTURE</span>
        <div className="flex items-center gap-2">
          <LangSelect />
          <ThemeToggle />
        </div>
      </header>
      <div className="mx-auto max-w-[1600px] px-6 py-6">
        <MonitorTab client={client} instanceId="dev-fixture" running devSnapshot={DEV_MONITOR_SNAPSHOT} />
      </div>
    </div>
  );
}
