import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { apiGet } = vi.hoisted(() => ({ apiGet: vi.fn() }));
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<object>("@/lib/api");
  return { ...actual, apiGet };
});

import { MatchJsonDownload } from "@/components/match/MatchJsonDownload";

describe("MatchJsonDownload", () => {
  beforeEach(() => {
    apiGet.mockReset().mockResolvedValue({ schema_version: "match_live_analysis_export_v1", game_id: "g1" });
    Object.defineProperty(URL, "createObjectURL", { configurable: true, value: vi.fn(() => "blob:test") });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: vi.fn() });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
  });

  it("requests a fresh enriched export when the match is live", async () => {
    render(<MatchJsonDownload payload={{ game_id: "g1" }} live />);
    fireEvent.click(screen.getByText("LIVE ANALYSIS JSON"));
    await waitFor(() => expect(apiGet).toHaveBeenCalledWith("/api/v1/public/basket/matches/g1/analysis-export"));
    await waitFor(() => expect(URL.createObjectURL).toHaveBeenCalled());
  });

  it("offers the enriched export for a scheduled match without labeling it live", () => {
    render(<MatchJsonDownload payload={{ game_id: "g1" }} />);
    expect(screen.queryByText("LIVE ANALYSIS JSON")).toBeNull();
    expect(screen.getByText("ANALYSIS JSON")).toBeTruthy();
  });
});
