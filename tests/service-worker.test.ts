import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("service worker API strategy", () => {
  const source = readFileSync("public/sw.js", "utf-8");

  it("uses a fresh PER100 cache namespace", () => {
    expect(source).toContain("per100-shell-v2");
    expect(source).toContain("per100-static-v2");
    expect(source).toContain("per100-pages-v2");
  });

  it("keeps backend API requests network-only", () => {
    expect(source).toContain('url.pathname.startsWith("/api/")');
    expect(source).toContain("event.respondWith(fetch(event.request))");
    expect(source).not.toContain("isNetworkOnlyApi");
  });
});
