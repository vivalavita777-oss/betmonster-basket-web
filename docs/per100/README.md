# PER100 first vertical

Current universal Game implementation and source/AS-OF contract:
[Stage 3 Match Center](MATCH_CENTER_STAGE3.md). Local acceptance uses PER100
8001/3100; the historical 8010/3000 Basket Monster processes are separate.

Source design: supplied `C:/Users/Administrator/Downloads/PER100_interactive_website_concept.html`.
The original HTML and its SHA256 are retained. `scripts/import-per100-concept.cjs` extracts
the original CSS, RU/EN copy and home HTML without inventing a new visual design.
Home illustrative stats remain visibly SIMULATED, as in the original concept.

`visual-comparison.json` records identical geometry/fonts of header, hero/title,
illustration, cards, feature grid and footer at 1280px desktop and 393px mobile.
Reference/implementation screenshots are included; the only pixel difference was
the Models button in the shared header. Logo is retained for the user's later replacement.

Actual pages:
- /schedule and /leagues/euroleague/2027: scoped API schedule, local time, official scores/quarters, 2026 coverage warning.
- /games/euroleague/2027/52: 120/200/300s Game Flow, Q1–Q4/OT, distinct event-time/settled/overlap metrics,
  linked possession/event drill-down, pregame team profiles.
- /teams/euroleague/2027/Valencia?game_id=52: real Profile V2 plus pooled PBP Team AS-OF, Season/L5/L10.
- Other league/model/research pages explicitly state unpublished coverage.

Previous /match and WNBA/NBL1 pages remain available in their original shell.
Legacy game_id-only URLs are not redirected to an ambiguous season/league.
API requests use full-identity URLs and network-only service worker policy.

Validation: `tests/e2e/per100.spec.ts` uses real API responses on desktop Chrome/Pixel7,
with screenshots for home, game52 and schedule2026. No mocked basketball data.
Run installed Chrome with Playwright; local API on 8010, frontend on 3000.
The separate .next-dev output avoids a dev/build directory collision.
Production Docker builds Next standalone with a build-time internal API URL.

Backend audit and exact SQL/JSON mapping: sibling prod worktree reports/website-phase1/AUDIT_AND_CONTRACT.md.
Known limits: CURRENT/season_final, auth/paid, new live coverage, player/lineup/shot/model/CMS work are outside Phase1.
