import { useEffect, useState } from "react";
import { FiAlertTriangle, FiCheck, FiX, FiMapPin, FiSend } from "react-icons/fi";
import type { KnownPlayer } from "@palserver/shared";
import type { AgentClient } from "./api";
import { PlayerPicker } from "./PlayerPicker";
import { MapPickModal } from "./MapPickModal";
import { t, useI18n } from "./i18n";
import { Overlay, btn, btnGhost, card, errorCls, inputCls } from "./ui";

/**
 * 傳送玩家:把某玩家傳送到「另一玩家」或「地圖上描點的座標」。
 * 底層走 PalDefender RCON `tp <來源> <目標玩家|x y z>`,立即生效。
 */
export function TeleportModal({
  client,
  instanceId,
  initialSource,
  initialTargetPlayer,
  onClose,
}: {
  client: AgentClient;
  instanceId: string;
  initialSource?: string;
  /** 預填「傳送目的地=此玩家」(例:操作選單的「傳送到此玩家位置」) */
  initialTargetPlayer?: string;
  onClose: () => void;
}) {
  useI18n();
  const [players, setPlayers] = useState<KnownPlayer[]>([]);
  const [source, setSource] = useState(initialSource ?? "");
  const [mode, setMode] = useState<"player" | "coords">("player");
  const [targetPlayer, setTargetPlayer] = useState(initialTargetPlayer ?? "");
  const [coords, setCoords] = useState("");
  const [showMap, setShowMap] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);

  useEffect(() => {
    client.knownPlayers(instanceId).then(setPlayers).catch(() => setPlayers([]));
  }, [client, instanceId]);

  const rawTarget = (mode === "player" ? targetPlayer : coords).trim();
  const normalizedTarget =
    mode === "coords" ? rawTarget.replace(/[,\s]+/g, " ").trim() : rawTarget;
  const canSubmit = source.trim() !== "" && normalizedTarget !== "" && !busy;

  const submit = async () => {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const res = await client.teleport(instanceId, source.trim(), normalizedTarget);
      const out = (res.output ?? "").trim();
      setResult(out || t("傳送成功"));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Overlay onClose={onClose}>
      <div
        className={`${card} flex max-h-[86vh] w-160 max-w-full flex-col gap-3 overflow-auto`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between">
          <h2 className="inline-flex items-center gap-2 text-lg font-extrabold">
            <FiSend className="size-5 text-pal" /> {t("傳送玩家")}
          </h2>
          <button className="text-ink-muted transition hover:text-ink" onClick={onClose} aria-label={t("關閉")}>
            <FiX className="size-5" />
          </button>
        </div>

        <p className="text-xs text-ink-muted">
          {t("把某玩家傳送到另一玩家所在,或地圖上描點的座標(透過 PalDefender),立即生效。")}
        </p>

        <div className="flex flex-col gap-3">
          <label className="flex min-w-0 flex-col gap-1 text-xs font-bold text-ink-muted">
            {t("要傳送的玩家")}
            <PlayerPicker roster={players} value={source} onChange={setSource} />
          </label>

          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-bold text-ink-muted">{t("傳送到")}</span>
            <div className="flex gap-1.5">
              {(["player", "coords"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  className={`rounded-full border-2 px-3 py-1 text-xs font-bold transition ${
                    mode === m ? "border-pal bg-pal/10 text-pal" : "border-line text-ink-muted hover:border-pal/50"
                  }`}
                  onClick={() => {
                    setMode(m);
                    setError(null);
                    setResult(null);
                  }}
                >
                  {m === "player" ? t("另一玩家") : t("地圖座標")}
                </button>
              ))}
            </div>
            {mode === "player" ? (
              <PlayerPicker roster={players} value={targetPlayer} onChange={setTargetPlayer} />
            ) : (
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center gap-2">
                  <input
                    className={`${inputCls} min-w-0 flex-1 font-mono`}
                    value={coords}
                    onChange={(e) => {
                      setCoords(e.target.value);
                      setError(null);
                      setResult(null);
                    }}
                    placeholder={t("x y [z](如 100 200),或在地圖描點")}
                  />
                  <button
                    type="button"
                    className={`${btnGhost} inline-flex shrink-0 items-center gap-1.5`}
                    onClick={() => setShowMap(true)}
                  >
                    <FiMapPin className="size-4" /> {t("地圖描點")}
                  </button>
                </div>
                <p className="text-[11px] text-ink-muted">
                  {t("使用遊戲地圖座標 X Y（可選填 Z 高度）；留空 Z 時由伺服器自動定位安全落點。")}
                </p>
              </div>
            )}
          </div>
        </div>

        {error && (
          <div role="alert" className={`${errorCls} flex items-start gap-2 border border-berry/30`}>
            <FiAlertTriangle className="mt-0.5 size-4 shrink-0" />
            <span className="min-w-0 flex-1 whitespace-pre-wrap break-words">{error}</span>
          </div>
        )}
        {result && (
          <div
            role="status"
            className="flex items-start gap-2 rounded-xl border border-grass/30 bg-grass/10 px-3 py-2 text-[13px] font-bold text-grass"
          >
            <FiCheck className="mt-0.5 size-4 shrink-0" />
            <span className="min-w-0 flex-1 whitespace-pre-wrap break-words">{result}</span>
          </div>
        )}

        <button className={`${btn} inline-flex items-center justify-center gap-1.5`} onClick={submit} disabled={!canSubmit}>
          <FiSend className="size-4" /> {busy ? t("傳送中…") : t("傳送")}
        </button>
      </div>

      {showMap && (
        <MapPickModal
          onClose={() => setShowMap(false)}
          onPick={(c) => {
            setCoords(c);
            setMode("coords");
            setError(null);
            setResult(null);
            setShowMap(false);
          }}
        />
      )}
    </Overlay>
  );
}
