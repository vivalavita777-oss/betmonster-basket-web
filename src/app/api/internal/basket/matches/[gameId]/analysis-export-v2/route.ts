import { NextResponse } from "next/server";

import { getCurrentMatchAnalysisExportV2 } from "@/lib/matchAnalysisExport";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: Request, { params }: { params: Promise<{ gameId: string }> }) {
  const { gameId } = await params;
  const compact = new URL(request.url).searchParams.get("format") === "compact";
  try {
    const payload = await getCurrentMatchAnalysisExportV2(gameId, compact);
    return NextResponse.json(payload, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: { code: "CURRENT_EXPORT_FAILED", message: "Current match export is unavailable" } }, { status: 502 });
  }
}
