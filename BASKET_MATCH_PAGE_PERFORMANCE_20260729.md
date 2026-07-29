# Basket Match UI Performance

Date: 2026-07-29

Branch: `codex/basket-ui-page-performance`

Backend dependency: `codex/basket-api-page-performance`

## What changed

The match route previously waited for seven backend HTTP requests and rendered
all CSS-hidden tabs during the first server render.

It now performs one server request:

```text
GET /api/v1/public/basket/matches/{game_id}/page?sections=...
```

Tabs are URL-backed:

```text
/match/{game_id}?tab=lines
/match/{game_id}?tab=form
/match/{game_id}?tab=players
/match/{game_id}?tab=signals
/match/{game_id}?tab=recommendations
/match/{game_id}?tab=result
/match/{game_id}?tab=meta
/match/{game_id}?tab=live
```

Only the active tab is rendered on the server. Links use `prefetch={false}`,
so opening a match does not silently load every heavy tab in the background.

## Section map

| Tab | API sections |
|---|---|
| Line Markets | `prematch,analytics` |
| Team Form | `analytics` |
| Players | `analytics,prematch` |
| Signals | `signals` |
| Recommendations | `analytics,recommendations` |
| Result | `frozen,recommendations,postgame,signals` |
| Meta | `prematch,analytics,frozen,signals,postgame` |
| Live | `signals` plus client live polling |

The backend automatically replaces `analytics` with `frozen` after tipoff.
The UI continues to prefer `frozen.analytics_v2` and displays an explicit
partial state when no valid frozen analytics exists.

## Polling

- A finished match does not request `/live`.
- Signals poll only while the effective match status is live.
- Valid SSR seed data uses `revalidateOnMount: false`, removing the duplicate
  signals request immediately after hydration.
- Live refresh remains 10 seconds.
- Scheduled live-state detection remains 60 seconds.
- Settlement polling exists only inside the Result tab and only when prematch
  bets exist and settlement is incomplete.

## Compatibility

Existing visual sections and match semantics are retained, including:

- Line Markets sub-tabs.
- Team Form, Players, Signals, Recommendations, Result, Meta, and Live.
- Frozen-first post-tipoff analytics.
- Separate Signals and Recommendations.
- The pre-existing total-profile component and paired total hit-rate changes
  in `page.tsx`.

JSON download now describes the active lazy tab and lists the API sections
present in that export. It no longer claims that unopened tabs were loaded.

## Verification

All Node commands were run with:

```text
NODE_OPTIONS=--max-old-space-size=768
```

Commands:

```powershell
pnpm exec tsc --noEmit
pnpm test
pnpm build
```

Expected production route result:

```text
/match/[gameId]  Dynamic  First Load JS approximately 117 kB
```

The frontend must be deployed together with a backend containing
`match_page_v1`; otherwise the route shows the existing API-unavailable state.
