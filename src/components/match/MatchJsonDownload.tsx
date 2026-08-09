"use client";

import { useState } from "react";

import { apiGet } from "@/lib/api";
import type { ApiObject } from "@/lib/matchTypes";

export function MatchJsonDownload({ payload, compactPayload, live = false }: { payload: ApiObject; compactPayload?: ApiObject; live?: boolean }) {
  const [analysisExporting, setAnalysisExporting] = useState<"full" | "compact" | null>(null);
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

  async function downloadAnalysis(format: "full" | "compact") {
    setAnalysisExporting(format);
    setLiveExportError(false);
    try {
      const gameId = String(payload.game_id || "");
      const query = format === "compact" ? "?format=compact" : "";
      const fresh = await apiGet<ApiObject>(`/api/v1/public/basket/matches/${encodeURIComponent(gameId)}/analysis-export${query}`);
      saveJson(fresh, format === "compact" ? "llm-compact-v2" : "forensic-full-v1");
    } catch {
      setLiveExportError(true);
    } finally {
      setAnalysisExporting(null);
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
        disabled={analysisExporting !== null}
        onClick={() => downloadAnalysis("full")}
        title="Download the complete forensic match export"
      >
        {analysisExporting === "full" ? "PREPARING..." : live ? "LIVE FORENSIC FULL" : "FORENSIC FULL"}
      </button>
      <button
        className="tabActionButton liveJsonButton"
        type="button"
        disabled={analysisExporting !== null}
        onClick={() => downloadAnalysis("compact")}
        title="Download the compact current-state export for LLM review"
      >
        {analysisExporting === "compact" ? "PREPARING..." : "LLM COMPACT"}
      </button>
      {liveExportError ? <span className="jsonDownloadError" role="alert">Export failed</span> : null}
    </>
  );
}
