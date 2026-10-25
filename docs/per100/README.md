# PER100 first vertical

Current universal Game implementation and source/AS-OF contract:
[Stage 3 Match Center](MATCH_CENTER_STAGE3.md). Local acceptance uses PER100
8001/3100; the historical 8010/3000 Basket Monster processes are separate.

## Локальный START / STOP (Windows)

В PowerShell из текущего frontend-репозитория:

```powershell
cd C:\PT3\PR\Sportapp\basket\betmonster-basket-web-per100
.\scripts\START_PER100.cmd
.\scripts\STATUS_PER100.cmd
.\scripts\STOP_PER100.cmd
```

START запускает backend из соседнего `per100-website-phase1` на `127.0.0.1:8001`
и этот frontend на `127.0.0.1:3100`, проверяет PostgreSQL read-only identity,
OpenAPI, `/api/v2/leagues`, `/schedule` и Next.js proxy к локальному API.
После `READY` сайт: <http://127.0.0.1:3100/schedule>.
Процессы работают в фоне; окно запуска можно закрыть. Первый запуск может
занять несколько минут из-за компиляции Next.js. Это локальный dev-сервер,
без сборки или deployment на VPS.

Требования: Python с установленными backend-зависимостями, frontend `node_modules`,
Node.js в PATH либо существующий bundled Codex runtime, SSH alias `per100-vps`
с ключом и `LocalForward 127.0.0.1:5434 127.0.0.1:5432` (уже настроен на этой машине).
Используется существующая роль `per100_api_ro`; через SSH читается только
`PER100_API_RO_PASSWORD` из `/opt/per100/infra/.env` без вывода содержимого.
Можно использовать `PER100_DB_USER` и
`PER100_DB_PASSWORD` / `PER100_DB_PASSWORD_FILE`; соединение всегда проверяется
на `per100_data`, read-only, отсутствие superuser и прав записи.
Пароль не записывается в логи или PID state. На VPS ничего не изменяется.

Если SSH-туннеля на 5434 нет, START поднимает его самостоятельно.
Если он уже работает, использует его повторно; STOP такой внешний туннель
сохраняет. STOP завершает только собственные деревья процессов по сохранённым
PID и времени создания. Старый Basket Monster на 3000/8010 не затрагивается.
Повторный START проверяет готовность без дубликатов. При частичном запуске
повторный START убирает оставшиеся собственные процессы и запускает заново.
Занятый посторонним процессом порт 8001/3100 вызывает понятную ошибку;
автоматического убийства процесса по номеру порта нет.

Логи сохраняются в `logs\per100` (исключены из Git):

- `startup.log` — действия START/STOP/STATUS, PID, проверки HTTP/БД, ошибки запуска.
- `backend.stdout.log`, `backend.stderr.log` — FastAPI, включая runtime ошибки.
- `frontend.stdout.log`, `frontend.stderr.log` — Next.js, компиляция и runtime ошибки.
- `tunnel.stdout.log`, `tunnel.stderr.log` — SSH, если запущен этим launcher.
- `state.json` — PID и время создания управляемых процессов, без секретов.

```powershell
Get-Content .\logs\per100\startup.log -Tail 50 -Wait
Get-Content .\logs\per100\backend.stderr.log -Tail 50 -Wait
Get-Content .\logs\per100\frontend.stderr.log -Tail 50 -Wait
```

START возвращает код 0 только после проверок готовности. При ошибке он возвращает
ненулевой код, пишет причину и останавливает только поднятые им процессы.
STATUS повторяет HTTP проверки; это не постоянный watchdog. При падении во время
работы подробности остаются в компонентных логах, автоматического перезапуска нет.
Логи дописываются между запусками с временными метками; автоматической ротации нет.
Dev output находится в `.next-dev`, production build — в `.next`; generated
`next-env.d.ts` Next.js может переключать между этими каталогами.

Проверка безопасности supervisor без SSH/БД:
`python -m unittest discover -s scripts -p test_per100_stack.py -v`.

NBA Match Center uses only the official regular-season ledger for profiles, form
windows, recent games, H2H and market coverage. Schedule itself still lists the
stored games. Unknown season membership and preseason are excluded. The NBA
adapter reads exact possessions from the root `team_*_metrics.Poss_Lineups_Exact`
and `Opp_Poss_Lineups_Exact`, with metric-specific quality. Shared Pace40 uses
both exact possession counts and court seconds; offensive Pace and Pace48 are
not substituted. Missing or D-grade inputs remain null.

`prematch.data.teams.*.profile_context` identifies the target season, source
season, regular-season policy, fallback and traditional game IDs. A published
NBA Profile V2 may explicitly use the previous regular season. Its traditional
statistics and ratings are displayed together, with an independent sample and
quality for each metric. Source games, cutoff, saved components and boxscore
sums are verified read-only before accepting the snapshot. Current-season form
windows remain a separate sample. No profiles are rewritten by HTTP requests.

NBA bookmaker payloads are accepted only with unique event mapping, full
league/season/game identity and matching home/away team IDs. Provider quote time
and collection time remain distinct: `quote_at` can be null while `fetched_at`
is known. The UI labels collection time as “Получено / Captured”.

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
Run installed Chrome with Playwright; current local PER100 API on 8001, frontend on 3100.
The separate .next-dev output avoids a dev/build directory collision.
Production Docker builds Next standalone with a build-time internal API URL.

Backend audit and exact SQL/JSON mapping: sibling prod worktree reports/website-phase1/AUDIT_AND_CONTRACT.md.
Known limits: CURRENT/season_final, auth/paid, new live coverage, player/lineup/shot/model/CMS work are outside Phase1.


## Local revision — 2026-10-25: quality-aware Flow, history, saved projections

Local only. PostgreSQL, writers, Redis, VPS, Docker and DNS were not changed.
The database identity readback was `per100_data / per100_api_ro / transaction_read_only=on`,
with INSERT/UPDATE/DELETE privileges false. API v1 and the main PER100 navigation were not edited.

### Display and source contract

- Summary/Schedule/Flow accept the persisted POSSESSION_FLOW_V2 publications
  PUBLISHED_VERIFIED, SOURCE_WARN and PUBLISHED_PARTIAL. A warning no longer hides the game.
- Every saved interval metric is exposed, with separate EVENT_TIME, POSSESSION_END,
  OVERLAP and derived PBP ratings. Values, NULLs, quality, reasons and source basis survive decoding.
  Additional metrics are available under “All computed metrics in this interval”.
- EL52: 88:91, 76/75 completed possessions, settled PPP 1.157895/1.213333,
  duration sums 1072/1328 seconds. Its SOURCE_WARN comes from foul reconciliation;
  Flow metrics remain A. EL45 retains 97:102, 86/86 possessions and the separate defensive point:
  Valencia has 96 settled offense points; the extra point belongs to defense during an opposing possession.
- EL9 boundary readback: event_seq 392, Q3 clock 03:20, elapsed 1600 (400 into Q3),
  is absent from the 200–400 Events window and present in 400–600. Q1 Flow bucket points
  also match direct canonical-event SQL sums: 7:8 and 7:4 for the first two 200-second buckets.
- Profile/Season/Last N retain team, league, season, venue and strict pregame cutoff rules.
  Rates still require a compatible cohort and known nonzero denominators. Numeric diagnostic
  D values are exposed separately under “All saved computed metrics for these games”; missing
  values remain NULL. Explicit saved NULL possession times are not replaced from lineups.
- Recent Games initially show up to ten current-season games. Older games are loaded ten at a time
  through the existing team-form route (`history_only`, `team_side`, `venue`, `h2h`,
  `history_offset`, `history_limit`). Season rows separate the groups. Profile windows never mix seasons.
- H2H uses the same 23-column RecentTable, oriented to the current home team, with shooting,
  possessions/time metrics, quotes and quarter/half scores. All history stays in one league and
  before target kickoff. ACB105375 has two real 2026 H2H records; EL52 also has two.
  Girona/Coruna #105405 has no exact-name direct meetings in the available source;
  both target team_id columns are NULL, so no unverified alias/ID match is invented.
- Saved calculation_exp/calculation_conf feed Expected/Confirmed in the match Projections tab.
  Both stages remain separately selectable; Confirmed is the default when present. M1–M4,
  saved Last N variants, period and 2P/3P projections are displayed; all remaining source fields
  can be fetched on demand (`models?include_details=true`). No ALL1/PBP engine is executed.
  No missing total or consensus is synthesized. Sparse scheduled-card forecasts use M2 and
  are explicitly marked as projections; official nullable scores and status are unchanged.
- Flow routes for ACB/NBL/NBA are still not connected; Summary, Form and Projections are independent.
  Identity, AS-OF, regular-season membership for NBA, and unambiguous-market-side checks remain.

### Leagues timeout and observed performance

The old exact /leagues query unpacked large JSON values across all historical games and hit
statement_timeout=5000. EXPLAIN of the original whole-table query timed out; a scalar-only
alternative still took about 3.99 seconds on a warmed server and was not a stable first-load solution.
About 329 MiB of stored aggregate values were present in the inspected dataset.

The catalogue now returns independently of the exact coverage scan. Coverage is explicitly
PENDING with nullable counts until READY; a failed refresh is UNAVAILABLE with coverage_error,
not a fake zero. Exact coverage uses two checked read-only leases and server-cursor FETCH batches
of 128 rows under the unchanged statement timeout. Requests share in-flight work. Catalogue TTL:
15 seconds while warming; exact snapshot TTL: 60 seconds. `leagues?coverage=full` waits for exact
counts for diagnostic use. This is process-local caching, not Redis.

Frontend and backend must be released together: LeagueSeason.game_flow_v2 is now nullable while
coverage is pending. Schedule game flags still come directly from the selected games.

Real local HTTP, without frontend retry:

| Scenario | Result | Observed wall time |
| --- | --- | --- |
| Four cold /leagues requests after restart | 4 x 200, PENDING | 1.414–1.570 s |
| One warmed catalogue request | 200 | 0.006 s |
| Two simultaneous warmed requests | 2 x 200 | 0.016–0.017 s |
| Four simultaneous warmed requests | 4 x 200 | 0.006–0.009 s |
| Mixed leagues/Schedule/EL Summary/NBL Summary | 4 x 200 | 0.021 / 10.293 / 2.579 / 6.400 s |
| Full coverage after joining the running refresh | 200, READY | 4.745 s |

Exact EL2027 coverage readback: 70 available, 42 verified, 28 source warnings, zero partial.
ACB2027: 36 available (7 verified, 20 warnings, 9 partial); ACB2026: 292/327.
NBL2027: 41 available, all partial. NBA coverage changes as the independent writers run;
no fixed historical count is assumed by acceptance tests.

Cold mixed Schedule latency is still noticeable. One early browser run also recorded a controlled
503 PER100_CONNECTION_FAILED during a new connection to PostgreSQL. A redundant Team Form
request before the automatic finished-game Flow selection was removed; final browser checks
assert no unexpected API 5xx and no such initial request. This does not claim to eliminate every
possible SSH/network connection failure; connect_timeout/pool/PostgreSQL limits were not raised.

### Validation and local use

- Full backend pytest: 205 PASS; compileall and git diff --check PASS.
- Frontend unit: 60 PASS; TypeScript and production build PASS.
- Local Playwright: 6 PASS in 2.6 minutes; no JS errors, unexpected API 5xx or page overflow.
  Scenarios cover desktop/mobile Flow 52/45/9, seasonal paging and real H2H,
  Expected/Confirmed and scheduled projections; captures use `screenshots/local-revision-*.png`.
- Managed local services use FastAPI 8001 and Next.js 3100. Existing START_PER100.cmd /
  STOP_PER100.cmd remain the entrypoints. The reused 5434 SSH tunnel is preserved.
- Existing unrelated dirty launcher files, old screenshots and reports were preserved.
  The revision also retains the previously prepared local NBA adapter and Team Form changes
  in the same source files; no production release has been performed.


## Local Players quality V4 / NBA Pace48 revision — 2026-10-25

This revision changes only the existing local API, frontend and tests. No database,
writer, PBP engine, Redis or VPS configuration/deployment was changed. The API
still uses `per100_data`, role `per100_api_ro`, transaction_read_only=on.

### Player sources and aggregation

- Pregame traditional MIN/PTS/shooting/REB/AST/TOV are aggregated from saved
  `euro_basket_games.players_home_match / players_away_match` boxscores.
- Match boxscore mode shows the target game's official player boxscore separately.
- Displayed On/Off uses `euro_basket_onoff` full-game rows (`quarter=0`) joined
  through league_id + league + season + game_id, completed before target tip-off.
  Quarter rows are not added to full-game rows. Venue and Season/L5/L10 filters
  apply to the selected games; NBA history remains regular-season only.
- V4 `processing_status.v/base/tier/q/why/na` is now read directly, with old
  V1/V3 metadata retained as a supported format. Grade D never hides a number.
  Each count and rate carries grade, source game IDs, sample size and reasons.
  Missing defense does not erase available offense/time. A NULL is not a zero;
  a zero denominator cannot produce a rating.
- ORtg=100*sum(points_for)/sum(OFF possessions), DRtg analogously with points
  against and DEF possessions. Each uses its own paired cohort. Net uses only
  games with both attack and defense; On/Off delta uses a common ON/OFF cohort.
- `euro_basket_player_profiles.profile_v2.windows.{season,last5,last10}` contains
  traditional counts/shooting and `advanced_onoff.on/off/net_onoff/usage_pct`,
  sufficient statistics and per-metric `paired_rates` (values, numerators,
  denominators, game IDs, quality and exclusions). Periods q1/q2/h1/q3/q4/h2/ot
  are also present. In the audited snapshots, `splits` is empty; its existence as
  a JSON key is not proof of saved Home/Away player aggregates.
- Profiles are saved snapshots, not another independent measurement. Identical
  source IDs, data revision, filtering and basis give the same pooled result.
  Quality-approved snapshot cohorts can differ from the website's requested
  all-numeric cohorts. A later correction to a game can also make a saved
  snapshot stale. Profile JSON is shown separately and is not substituted over
  current On/Off silently. It does not contain every raw event/lineup row.

Read-only audit of 2027 quarter=0 On/Off rows found V4 in all four leagues:
NBA 2632 rows, ACB 809, EuroLeague 1591, NBL 834. These are player-game rows,
not game coverage counts; the NBA table count can include other season stages.
The actual NBA web cohort still excludes preseason/play-in/playoffs.

Verified EuroLeague 2027/52 AS-OF game IDs: 8,15,26,34,45 for both players:

| Player | ON ORtg | ON DRtg | OFF ORtg | OFF DRtg | Net ON/OFF delta | N |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Kameron Taylor | 132.635983 | 105.957447 | 111.445783 | 122.941176 | 38.173929 | 5 |
| Tj Shorts | 134.913793 | 106.465517 | 109.248555 | 121.965318 | 41.165039 | 5 |

Current On/Off and saved Profile V2 match these values within 1e-6, with quality C.
NBA Brandon Miller illustrates why equality is conditional: current On/Off ON
ORtg=82.113821 for 2 games, while the saved profile holds 100.0 for only
0022600087, excluding 0022600094 with NULL_DENOMINATOR / QUALITY_D at snapshot time.
Neither snapshot nor producers were updated by this revision.

Example audit SQL (read-only, same full identity and pregame cutoff):

```sql
SELECT o.player_id, count(*) AS games,
       array_agg(o.game_id ORDER BY g.game_date) AS game_ids,
       100.0 * sum(o.points_for_on) / NULLIF(sum(o.possessions_off_exact_on),0) AS on_ortg,
       100.0 * sum(o.points_against_on) / NULLIF(sum(o.possessions_def_exact_on),0) AS on_drtg
FROM public.euro_basket_onoff o
JOIN public.euro_basket_games g
  ON (g.league_id,g.league,g.season,g.game_id)=(o.league_id,o.league,o.season,o.game_id)
JOIN public.euro_basket_games target
  ON target.league_id=g.league_id AND target.league=g.league
 AND target.season=g.season AND target.game_id='52'
WHERE o.league_id=102 AND o.season='2027' AND o.team='Valencia'
  AND o.player_id IN (11217,12608) AND o.quarter=0
  AND g.status='finished' AND g.game_date<target.game_date
GROUP BY o.player_id;
```

All denominator inputs in this specific example are present. General API
aggregation pairs each metric's inputs before summing; it does not independently
sum incomplete numerator and denominator samples as a general SQL shortcut.

### NBA tempo and H2H

- NBA shows **Pace48 shared**; all other leagues show Pace40. The NBA rate is
  `2880 * sum((OFF possessions + DEF possessions)/2) / sum(court_seconds)`
  on a complete paired cohort. It uses saved exact PBP counts, not 0.44*FTA.
- The producer's `team_*_metrics.pbp_metrics.Pace_Per48` is offensive-only:
  OFF possessions*2880/court_seconds. It remains available in saved diagnostics
  and is not silently substituted for shared pace when DEF possessions are NULL.
- Actual NBA 2027/0022600104 pregame response: Charlotte shared Pace48=101.25
  (A,N=2; games 0022600094,0022600087), Miami=102.5
  (A,N=1; game 0022600098). Miami Net=-17.723206 on that common N=1 cohort,
  not ORtg(N=2) minus DRtg(N=1). 0022600004 retains NULL DEF counts/time in DB.
- H2H explicitly names both teams and captions the fixed perspective. Score,
  W/L, periods and counts are from the current home team's perspective; Side is
  that team's historical venue. Row tooltips retain actual Home:Away identities
  and score. Previous seasons are paged; NBA remains regular-season only.

### Verification / local runtime

- Backend: 212 pytest PASS; compileall and diff checks. The existing mocked
  league-cache fixture now settles/cancels its background refresh at teardown,
  preventing one test's refresh from refilling the following test's empty cache.
  No production league/pool/time-limit behavior was changed.
- Frontend: 62 unit PASS, TypeScript and production build PASS.
- Actual Players HTTP readbacks: EuroLeague 52, ACB 105405, NBL 330000034,
  NBA 0022600104 returned 200 with numeric On/Off for available player samples.
- Desktop/mobile browser scenarios cover Players V4, NBA pace/H2H and preserved
  EuroLeague Flow 52/45/9. New captures: screenshots/local-player-v4-*.png and
  screenshots/local-nba-pace48-*.png.
- Local managed frontend/backend run on 3100/8001. During verification the
  external SSH forward 5434 stopped completing PostgreSQL handshakes, while a
  fresh forward to the same server/database worked. That external PID was not
  terminated. This run uses an owned forward 5435, tracked by the existing STOP
  launcher. Launcher source was not changed; after STOP, a new default START
  still depends on the externally maintained 5434 forward being healthy.
- No deployment. Existing unrelated launcher edits, reports and screenshots
  remain outside this revision's commits.


Final browser outcome for this revision: Players V4 desktop/mobile 2 PASS,
NBA Pace48/H2H desktop/mobile 2 PASS, Flow 52/45/9 mobile PASS; the desktop
Flow rerun PASS (12.4s). The initial cold desktop Flow run had one controlled
503 PER100_CONNECTION_FAILED while the API was creating a DB connection.
No frontend retry was added. Repeating the scenario on the warm process passed
without source changes; intermittent SSH/new-connection failures remain an
operational limitation, not a claimed fix in this metrics revision.
ACB Players HTTP 200: Girona 12/12, Coruna 12/12 numeric ON ORtg;
NBL Players HTTP 200: Sydney 13/13, Perth 14/14. Missing/no-exposure player
ratings stay NULL, as verified by real and synthetic partial samples.
Backend commit for the revision: d4dedef19.


## Local START/STOP tunnel recovery and Player Profile source audit — 2026-10-25

This supersedes the preceding launcher limitation. The existing commands remain:

```powershell
cd C:\PT3\PR\Sportapp\basket\betmonster-basket-web-per100
.\scripts\START_PER100.cmd
.\scripts\STOP_PER100.cmd
```

START probes PostgreSQL identity/read-only permissions rather than treating a TCP
listener as proof of a healthy tunnel. Healthy external 5434 is reused without
owning its PID. An unavailable external forward is preserved; a fresh owned SSH
connection forwards a free localhost port from 5434..5453 to the same existing
PostgreSQL address. The backend receives that verified port in its environment.
SSH transport/key/known-host settings come from the existing per100-vps alias;
implicit LocalForward settings are suppressed in the separate child connection.
No SSH config, database, writer, firewall, DNS, Caddy or VPS file was changed.

State stores only non-secret host/port/ownership and PID+creation-time records.
STOP kills only recorded owned process trees; external listeners are never added
to that list. Failure cleanup uses the same ownership checks. Repeated START
verifies the recorded DB port and service readiness; an unhealthy owned stack is
rebuilt, while a healthy stack retains its PIDs. Legacy state without a verified
port is migrated through an owned-service restart. HTTP 5xx remain visible.

Startup attempts and component stdout/stderr stay in logs/per100/; credentials
are never printed or persisted there. The commit also preserves the previously
local API read-only credential selection and detailed identity-check diagnostic.

Validation:

- 18 supervisor unittest cases cover process ownership, secret
  redaction, selected-port propagation, external healthy/unhealthy/incorrect
  identity, bounded owned-tunnel readiness, rollback and no duplicate services.
- Real normal STOP -> START -> START -> STATUS through existing entrypoints:
  PASS; read-only per100_data, API 8001 and Next.js 3100, all HTTP 200.
- Real fallback integration used a deliberately unresponsive local test listener
  on 5436 as the preferred port (override in the test process only). The launcher
  created and SQL-verified its own 5437 forward, then started both applications.
  It retained all PIDs on repeated START. After the owned SSH PID was terminated,
  START rebuilt only owned services and opened a new working SSH forward.
- STOP then closed 5437/8001/3100. The real external 5434 SSH PID 7992 and its
  creation stamp remained unchanged throughout. No external listener was killed.
- Test listener/forward were closed. Final ordinary START uses the verified
  external 5434 and leaves frontend/backend running for inspection.

### What Players actually uses today

There is no per-player SQL request. The players() adapter performs five bulk
business reads for both teams: prior games with player boxscore arrays, target
roster/boxscore JSON, latest eligible player profiles, full-game On/Off rows,
and roster memberships. The route also loads game Summary, and the DB pool
checks read-only identity. Python groups the loaded boxscores by player ID and
computes means; SQL does not run a separate aggregation for every player.
The existing PBP engine is not executed by these requests.

Profiles are already fetched and used for player metadata, the V2 summary/raw
window, and as a traditional-stat fallback when historical player boxes are
missing. With boxscores available, displayed MIN/PTS/etc still use those saved
boxes. Displayed ON/OFF always uses the current quarter=0 On/Off bulk rows.
Thus profiles are connected, but are not yet the primary source of every cell.
No Player adapter/source-policy change was made in this launcher revision.

The producer already builds persisted aggregates from those same game boxes
and On/Off rows, so this work need not be repeated for every request when a
compatible snapshot is available:

| Ready value | profile_v2.windows.season path |
| --- | --- |
| GP / mean minutes | traditional.games_used / traditional.minutes_avg |
| PTS, REB, AST, TOV | traditional.counts.{points,reb,ast,tov}.avg |
| 2PM/A, 3PM/A, FT, OREB/DREB, STL/BLK, fouls | traditional.counts.{two_pm,two_pa,three_pm,three_pa,ftm,fta,oreb,dreb,stl,blk,pf} |
| Shooting percentages and other saved traditional rates | traditional.shooting / traditional.paired_rates |
| ON/OFF ORtg, DRtg, Net | advanced_onoff.on / advanced_onoff.off |
| ON minus OFF Net | advanced_onoff.net_onoff |
| ON/OFF seconds, PF/PA and OFF/DEF possession sums | advanced_onoff.sufficient_statistics |
| Per-rate values, correct input sums, N, IDs, grade, exclusions | advanced_onoff.paired_rates |
| Usage | advanced_onoff.usage_pct (see usage_basis) |

The same window structure exists for last5 and last10; last3 is not currently a
saved player window. Player periods contain traditional quarter/half statistics;
they are not a complete quarter On/Off profile. Home/Away player splits are
explicitly empty in both the source code and checked snapshots.
NBA player profiles additionally expose pbp_rates with their own definitions;
that block must not be renamed as standard TS/usage without checking its basis.

Concrete saved Valencia/Taylor snapshot before EL2027/52, generated 2026-10-22:
GP5, MIN24.433333, PTS12.8, 2PM/A3.4/5.4, 3PM/A1.4/2.8, REB5, AST2, TOV1.2.
ON/OFF seconds=7330/4970; PF=317/185; PA=249/209;
OFF possessions=239/166; DEF possessions=235/170;
ON ORtg/DRtg=132.635983/105.957447;
OFF ORtg/DRtg=111.445783/122.941176; Net delta=38.173929, quality C, N5.
These exact source game IDs are 8,15,26,34,45. Tj Shorts is also confirmed with
GP5, MIN23.423333, PTS17.2, REB1.2, AST6, TOV1.8, Net delta41.165039.

Recommended next adapter change: use a compatible AS-OF profile as the primary
source of saved traditional statistics and paired rates; retain one bulk
match-based fallback for missing/stale snapshots, unsupported venue/window or
metrics excluded by the snapshot's older quality policy. Verify identity, NBA
regular-season membership, target cutoff, cohort IDs and source revision.
Do not use CURRENT profiles for historical prematch pages. A saved NULL remains
NULL; do not construct a rating from independently summed incomplete raw fields.
Quality-approved paired_rates and raw sufficient_statistics can have different
cohorts, so they are not interchangeable. Current all-numeric display semantics
must be retained during any future profile-first integration.
