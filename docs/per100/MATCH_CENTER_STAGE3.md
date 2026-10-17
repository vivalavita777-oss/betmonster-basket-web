# Universal Match Center — Stage 3

Local implementation, 18 October 2026. No VPS deployment, database/Redis writes,
writer, PBP, ALL1 or model execution. The original WNBA `/match/[gameId]` page is
the functional reference; new pages never use its v1 data API.

Backend checkout: `C:\PT3\PR\Sportapp\basket\per100-website-phase1`.
Frontend checkout: `C:\PT3\PR\Sportapp\basket\betmonster-basket-web-per100`.

## Implemented contract

One `/games/{league}/{season}/{game_id}` page, with full canonical identity.
Slugs: `euroleague` (102), `acb-liga` (100), `nbl` (103), `nba` (20).
NBA seasons remain strings (`2026-27`); Schedule now enables NBA Summary links.
Existing EuroLeague Flow/Events/Possessions routes retain their original contract.
ACB/NBL/NBA Flow is explicitly NOT_IMPLEMENTED, independently of saved publication.

Scheduled default: Line Markets. Finished default: published EuroLeague Flow,
otherwise Result. Profiles and markets are independent of the active tab.
The original CSS, menu, colors, card layout and page width are unchanged.
New tables use the existing internal horizontal scroll container.

New v2 game subroutes: `prematch`, `team-form`, `markets`, `models`, `players`,
`signals`, `recommendations`, `result`. Each returns independent availability,
reason, source, version, full identity and target kickoff. The existing team
`profile?game_id=...` route also accepts the four supported leagues.

## AS-OF and mathematical basis

- History uses the same league ID, league name and season, finished status,
  `game_date < target kickoff`, excludes the target game ID and other teams.
- Venue filtering precedes Season/L5/L10 selection; Team Form also supports L3.
- Complete V2 snapshots are checked against canonical history IDs, identity,
  saved sufficient statistics, quality and independently known official counts.
  A missing current exact-count field does not invalidate a sound saved V2 source.
- A stale/incomplete snapshot is labelled in provenance and replaced by a read-only
  aggregate of already saved canonical statistics. No PBP is parsed or recalculated.
- ORtg = 100 × sum(points) / sum(OFF possessions); DRtg uses DEF possessions.
  Pace40 shared = 2400 × sum((OFF + DEF possessions)/2) / sum(game seconds).
  NetRtg requires aligned numerator/denominator cohorts. Rates are never averaged
  across games. NBA regulation seconds are 2880; displayed pace is explicitly Pace40.
- Missing exact denominators remain null. Per-metric sample, excluded IDs,
  quality and reasons accompany rates. Official PPG/shooting can remain available.
- Player On/Off reads `quarter=0` only, pools saved counts, excludes invalid
  quality and zero denominators. Trio aggregates are not summed.
- Player snapshot metadata/sample is distinct from canonical boxscore averages.
  Partial V2 snapshots remain visibly partial. A safe profile-only player is retained.
  Previous starters/list changes are observations, never a confirmed future roster
  or an inferred injury. Future injury metadata is excluded.

## Source → API → component matrix

All tables below are in `per100_data.public`; all queries use `per100_db` and its
existing read-only identity check. The adapter has no legacy DB import/fallback.

| Data | Exact source | Game subroute | Display |
|---|---|---|---|
| Identity/status/score/quarters | `euro_basket_games.league_id,league,season,game_id,status,home_score,away_score,team_home_q,team_away_q` | `summary` | `Game` header |
| Saved team rates | `euro_basket_team_profiles.profile_v2.windows.{season,last5,last10}.advanced`, `splits.{home,away}.{window}.advanced`, `paired_rates` | `prematch`, team `profile` | `PregameProfiles` / `ProfileCard` |
| Snapshot provenance | `history_cutoff_at,history_last_game_at,as_of_game_id,generated_at,source_fingerprint,profile_v2_status`; `profile_v2.identity,code_version` | `prematch` | expandable source/sample |
| PPG, shooting, form | `euro_basket_games.home_score,away_score,team_home_match,team_away_match,team_home_q,team_away_q` | `prematch`, `team-form`, `result` | `ProfileCard`, `TeamFormSection`, `ResultSection` |
| Saved exact counts/time/quality | `team_{home,away}_metrics.lineups_team.{Poss_Lineups_Exact,Opp_Poss_Lineups_Exact,Off_Time_Sec_Exact,Def_Time_Sec_Exact,game_seconds}`; `processing_status.row_quality_v1.teams[team]` | `prematch`, `team-form`, `result` | rate/sample/quality fields |
| Last Fonbet line | `euro_basket_games.fonbet.now.main.{winner,spreads,totals,it1,it2}`, `.now.splits[period]`, `event_id,match_meta,captured_at,source_updated_at` | `markets` | `MarketHero`, `LineMarketsSection` |
| 2PM/3PM/REB/AST/fouls markets | `fonbet.now.stats[stat].{total,it1,it2,hcp}` (root `stats` fallback in the same canonical payload) | `markets` | same FT table; raw handicap side/sign marked DATA_QUALITY_BLOCKED |
| Historical bookmaker archive | `euro_basket_games.oddsportal.db_identity`, `markets[period][market].lines[].bookmakers[].outcomes`, `fetched_at` | `markets` | separate source selector, archive label |
| Saved models | `euro_basket_games.calculation_exp,calculation_conf,calculation,calculation_past`; existing `normalize_model_summary` | `models` | model board, market M2/M4/Consensus columns |
| Player statistics | `euro_basket_games.players_home_match,players_away_match` | `players` | `PlayersSection`, actual/pre-game toggle |
| Player V2 | `euro_basket_player_profiles.profile_v2.windows[window].{traditional,advanced_onoff}`, `.identity`; snapshot metadata | `players` | V2 summary and expandable sample |
| Player On/Off | `euro_basket_onoff.seconds_{on,off},points_{for,against}_{on,off},possessions_{off,def}_exact_{on,off},processing_status`, `quarter=0` | `players` | ON ratings, net ON/OFF, seconds/sample/quality |
| Membership/injury | `euro_basket_roster.player_id,team_name,status,injury,updated_rotowire,team_valid_from,team_valid_to`; game `roster,live_roster` | `players` | source-qualified roster information |
| Signals/recommendations | `basket_signal_ledger` with an additional cross-season ambiguity guard | `signals`, `recommendations` | `SignalsSection` |
| Existing postgame Flow | `euro_basket_games.pbp_aggregates_v1`, canonical possession/event tables | unchanged `flow/possessions/events` | unchanged Flow rendering |

## Actual readback

Verified connection: `current_database()=per100_data`,
`current_user=per100_adminer_ro`, `transaction_read_only=on`.
The production writers continue independently, so statuses/counts may advance.

| Control | Actual useful content |
|---|---|
| ACB 2027/105403 Andorra–Breogan | now finished 108:102; pregame V2 GP 3/3, ORtg 104.721030 / 127.343750; history, player profiles, On/Off, actual boxscore |
| EuroLeague 2027/61 Hapoel–Virtus | scheduled; history GP 6/6, canonical AS-OF ORtg 119.205298 / 111.702128; stale snapshots do not hide completed games |
| NBL 2027/330000034 Sydney–Perth | now finished 102:81; V2 GP 5/5, ORtg 121.739130 / 119.794344; Pace40 82.3 / 77.7 |
| NBL Kendric Davis | GP 5, MIN 33.2766, PTS 22.8, REB 4.8, AST 7.4; canonical and saved V2 agree |
| Saved NBL On/Off examples | Davis: 5 games, quality C, ON ORtg 122.781065 / DRtg 115.178571, net ON/OFF −17.721948. Perth Kristian Doolittle: 5 games, PPG 15.2, quality B, ON ORtg/DRtg 121.739130, net ON/OFF −6.871036. Observed splits; seconds and exact denominators are in the API. |
| EuroLeague 2027/57 | 70:85, published Flow, 18 saved Fonbet quotes; FT moneyline 1.37 / 3.10, timestamp 2026-10-15T18:06:40.489634Z; historical |
| EuroLeague 2027/52 statistic quotes | saved 2PM total 43.5 OVER 1.75 / UNDER 1.96; 3PM total 21.5 OVER 1.90 / UNDER 1.80; also REB/AST/fouls. Stats also exist on #51/#53. Raw stat handicaps lack saved signed team sides and remain blocked for interpretation/Edge. |
| EuroLeague 2027/35 | nonempty OddsPortal FT/period archive; quote timestamp unknown, fetched time separate |
| ACB 2027/105375 | 107:92; real quarters/shooting/rebounds/assists/turnovers; PUBLISHED_PARTIAL is preserved |
| NBA 2026-27/0012600010 GSW–LAL | 124:98; quarters 45:31, 36:22, 15:22, 28:23; actual 17/14 player boxscore rows; no earlier same-season games for those teams |

ACB current game rows can lack exact metrics while valid saved Profile V2 remains.
Team Form preserves official results/shooting and leaves missing per-game rates null.

## Source availability (tested control games / observed league coverage)

| League | Profiles | Team Form | Fonbet | Models | Players | Game Flow |
|---|---|---|---|---|---|---|
| EuroLeague | CONNECTED | CONNECTED | CONNECTED on 9 saved games; SOURCE_MISSING on #61 | SOURCE_MISSING | CONNECTED | CONNECTED on verified finished games; NOT_PUBLISHED on #61 |
| ACB | CONNECTED | CONNECTED | SOURCE_MISSING | SOURCE_MISSING | CONNECTED | NOT_IMPLEMENTED (saved publication retained) |
| NBL | CONNECTED | CONNECTED | SOURCE_MISSING | SOURCE_MISSING | CONNECTED | NOT_IMPLEMENTED |
| NBA current control | SOURCE_MISSING | SOURCE_MISSING | SOURCE_MISSING | SOURCE_MISSING | CONNECTED actual boxscore | NOT_IMPLEMENTED |

NBA 2026 historical form can use existing completed games; current-season missing
history is not borrowed from another season. Serie A/BBL coverage is not invented.

## Reproducible source audit SQL

```sql
SELECT current_database(), current_user, current_setting('transaction_read_only');
SELECT league_id, league, season, count(*) AS games,
       count(*) FILTER (WHERE calculation_exp IS NOT NULL) AS exp,
       count(*) FILTER (WHERE calculation_conf IS NOT NULL) AS conf,
       count(*) FILTER (WHERE coalesce(live_llm_projection, '{}') <> '{}') AS projection,
       count(*) FILTER (WHERE fonbet IS NOT NULL AND fonbet <> '{}') AS fonbet,
       count(*) FILTER (WHERE oddsportal IS NOT NULL AND oddsportal <> '{}') AS oddsportal
FROM public.euro_basket_games GROUP BY 1,2,3 ORDER BY 1,3;
SELECT count(*) FROM public.euro_basket_roster;
SELECT count(*) FROM public.basket_signal_ledger;
```

| League / season | Games | EXP / CONF / projection | Fonbet | OddsPortal |
|---|---:|---|---:|---:|
| NBA 2026 | 1393 | 0 / 0 / 0 | 0 | 0 |
| NBA 2026-27 | 2 | 0 / 0 / 0 | 0 | 0 |
| NBA 2027 | 2 | 0 / 0 / 0 | 0 | 0 |
| ACB 2026 | 327 | 0 / 0 / 0 | 0 | 0 |
| ACB 2027 | 306 | 0 / 0 / 0 | 0 | 0 |
| EuroLeague 2026 | 402 | 0 / 0 / 0 | 0 | 402 |
| EuroLeague 2027 | 380 | 0 / 0 / 0 | 9 | 37 |
| NBL 2027 | 165 | 0 / 0 / 0 | 0 | 0 |

Total 2977 games. Roster and signal ledger: zero rows each. Other saved calculation
fields, game `roster` and `live_roster` were also checked and are null/empty. Consequently there is no allowed real
model payload to demonstrate. Unit coverage validates the saved adapter contract;
this is explicitly not a successful real ALL1/model acceptance demonstration.

Missing transfer work: publish existing ALL1 outputs with canonical identity,
model version/time, expected/confirmed roster basis and aligned quote fingerprint
into the website data source. Publish reliable future roster/injury data and actual
markets outside the nine current Fonbet payloads. No synthetic Edge/projections,
confirmed starters, injuries or player props are generated by this implementation.

## Local execution and validation

PER100 API 127.0.0.1:8001, frontend 127.0.0.1:3100 with
`BASKET_API_INTERNAL_URL=http://127.0.0.1:8001`. Old 3000/8010 processes untouched.
No database DSN code, pool limits, statement timeout, Docker or DNS changes.

Game requests share full-URL in-flight promises and permit two active reads per
browser document, preventing Strict Mode duplicate SQL work. No response cache or
retry masks 5xx. Stale route/filter responses cannot update a newer selection.

NBA scalar quarter JSON (`q1: 45`) and existing nested quarter JSON
(`1: {points: 23}`) both retain real values. Summary/Schedule keep existing key
names; Game normalizes only their visible labels. No NULL-to-zero substitution.

Validation outcomes and final commit IDs are recorded in the accompanying delivery.
Screenshots use the `stage3-` prefix in the existing screenshots directory.

Changed source files:

- Backend: `basket_public_api/app/routers/per100.py`, `basket_public_api/app/per100_dto.py`,
  `basket_public_api/app/services/per100_match_center.py`, `basket_public_api/tests/test_per100.py`,
  `basket_public_api/tests/test_per100_match_center.py`.
- Frontend: `src/components/per100/Game.tsx`, `src/components/per100/MatchCenter.tsx`, `src/components/per100/Per100Shell.tsx`,
  `src/lib/per100/types.ts`, `src/app/per100-functional.css`,
  `tests/per100-match-center.test.tsx`, `tests/e2e/per100.spec.ts`.
- Source/acceptance documents and new `stage3-` screenshots in this existing folder.
  Earlier dirty screenshots and untracked `reports/` were preserved and excluded
  from the Stage 3 commit.

Observed local performance limitation: a two-worker browser run intermittently
exceeded the 30-second Schedule loading assertion through the SSH tunnel. At that
time a fresh PG connection took 3.155s; a read-only activity sample showed short
active statements (about 0.25s), not statement cancellation. Sequential direct HTTP
returned 200 in 3.256s (Summary), 7.941s (Schedule), 5.728s (markets), 8.400s
(prematch). Logs contained no new HTTP 500/503/QueryCanceled in that interval.
This points to connection/roundtrip latency in the local remote-DB test setup;
the exact source of intermittent delay has not been fully isolated. No DB pool,
PostgreSQL or HTTP timeout was increased, and no retry was added. Only the total
budget for the long multi-filter Schedule test was extended to 240 seconds;
individual UI loading assertions remain 30 seconds. Production concurrency
readiness is not established by these local results.


## Final validation

- Backend: **170 pytest PASS**, compileall PASS, diff check PASS.
- Frontend: **50 unit PASS**, TypeScript PASS, production build PASS.
  The build reports existing `align-items: end` autoprefixer warnings on the
  unchanged first line of the functional stylesheet; compilation/type checking succeeds.
- PER100 Playwright: **26 PASS**, one worker, desktop Chrome and Pixel 7, 10.8 minutes.
  This includes actual L5/L10/venue responses, no future/target IDs, real nonempty
  profiles/form/players, Fonbet 2PM/3PM, OddsPortal, Flow 52/45/9, Schedule links,
  timezone/pagination, no JS errors and no horizontal page overflow. Four cases
  across the two projects use intentional mocks for pagination/503 handling;
  basketball content acceptance uses the real local API.
- After the final PUBLISHED_PARTIAL wording correction: **2 additional PASS**
  on desktop/mobile universal Summary/Result canaries.
- **22 direct HTTP 200 readbacks**, including EL Flow 52/45/9/57 and the Hapoel/Sydney
  existing team-profile route. Readback identity: `per100_data`, `per100_adminer_ro`,
  read-only on, no write privilege, 2977 game rows. See
  [actual JSON excerpts and timings](stage3-http-readback.json).
- Safe direct API concurrency waves **1/2/4 PASS**, all 200 and valid payloads:
  first `/leagues` 2.704s; warm cache 0.014–0.016s. Four-request mixed wave:
  `/leagues` 0.016s, `/schedule` 1.995s, NBL Summary 1.023s, EL Summary 1.478s.
  No retry, 500/503 or statement timeout. This does not erase the intermittent
  two-browser SSH-contour loading failures described above.
- Pool settings remain min 1 / max 6. Inspection of the installed psycopg2 pool
  confirms surplus idle connections are closed above minconn, which can amplify
  costly remote connection setup under overlap. This is a possible contributing
  factor, not a fully isolated diagnosis or a configuration change.

Backend commits: `5740761b` (universal adapters), `abbec269` (scalar NBA quarters),
`9425b78a` (saved statistic quotes). Frontend commit is given in the delivery message.
No deployment or database/writer changes. Local review processes remain on
8001 (FastAPI) and 3100 (Next dev); old Basket Monster 3000/8010 remain untouched.

## Screenshots

| League / content | Desktop | Mobile |
|---|---|---|
| ACB profiles / form | [image](screenshots/stage3-acb-liga-form-chromium.png) | [image](screenshots/stage3-acb-liga-form-mobile.png) |
| EuroLeague profiles / form | [image](screenshots/stage3-euroleague-form-chromium.png) | [image](screenshots/stage3-euroleague-form-mobile.png) |
| NBL profiles / players | [image](screenshots/stage3-nbl-players-chromium.png) | [image](screenshots/stage3-nbl-players-mobile.png) |
| NBA actual players | [image](screenshots/stage3-nba-players-chromium.png) | [image](screenshots/stage3-nba-players-mobile.png) |
| Fonbet / 2PM / 3PM | [image](screenshots/stage3-fonbet-chromium.png) | [image](screenshots/stage3-fonbet-mobile.png) |
| OddsPortal archive | [image](screenshots/stage3-oddsportal-chromium.png) | [image](screenshots/stage3-oddsportal-mobile.png) |
