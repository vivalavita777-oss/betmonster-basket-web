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
