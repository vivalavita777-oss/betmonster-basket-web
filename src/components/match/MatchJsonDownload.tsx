"use client";

import { useState } from "react";

import { apiGet } from "@/lib/api";
import type { ApiObject } from "@/lib/matchTypes";

export function MatchJsonDownload({ payload, compactPayload, live = false }: { payload: ApiObject; compactPayload?: ApiObject; live?: boolean }) {
  const [liveExporting, setLiveExporting] = useState(false);
  const [liveExportError, setLiveExportError] = useState(false);

  function saveJson(source: ApiObject, kind: string) {
    const runtimePayload = { ...source, current_client_time: new Date().toISOString() };
    const gameId = String(payload.game_id || "match");
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const blob = new Blob([JSON.stringify(runtimePayload, null, 2)], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `basket_match_${gameId}_${kind}_${stamp}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  function downloadJson(kind: "full" | "compact") {
    saveJson(kind === "compact" && compactPayload ? compactPayload : payload, kind);
  }

  async function downloadLiveAnalysis() {
    setLiveExporting(true);
    setLiveExportError(false);
    try {
      const gameId = String(payload.game_id || "");
      const fresh = await apiGet<ApiObject>(`/api/v1/public/basket/matches/${encodeURIComponent(gameId)}/analysis-export`);
      saveJson(fresh, "live-analysis");
    } catch {
      setLiveExportError(true);
    } finally {
      setLiveExporting(false);
    }
  }

  return (
    <>
      <button className="tabActionButton" type="button" onClick={() => downloadJson("full")}>
        JSON FULL
      </button>
      <button className="tabActionButton" type="button" onClick={() => downloadJson("compact")}>
        JSON COMPACT
      </button>
      <button
        className="tabActionButton liveJsonButton"
        type="button"
        disabled={liveExporting}
        onClick={downloadLiveAnalysis}
        title="Download current match state, signals, team form and recent model history"
      >
        {liveExporting ? "PREPARING..." : live ? "LIVE ANALYSIS JSON" : "ANALYSIS JSON"}
      </button>
      {liveExportError ? <span className="jsonDownloadError" role="alert">Export failed</span> : null}
    </>
  );
}
