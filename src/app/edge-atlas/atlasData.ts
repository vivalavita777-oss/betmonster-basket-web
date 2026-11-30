import { useEffect, useState } from 'react';

export const TABS = [
  ['overview', 'Обзор'], ['prematch', 'Прематч'], ['periods', 'Отрезки игры'],
  ['live', 'LIVE'], ['movement', 'Движение линии'], ['teams', 'Команды'],
] as const;
export type Tab = typeof TABS[number][0];
export type MatrixTab = Exclude<Tab, 'overview'>;
export type Filter = Record<string, string>;
export type Metric = 'hit_rate' | 'roi' | 'n';
export type Sample = {
  n: number; wins: number; losses: number; push: number; half_wins: number; half_losses: number;
  hit_rate: number | null; wilson_low: number | null; wilson_high: number | null;
  avg_odds: number | null; roi: number | null; priced_n: number; mean_edge: number | null;
  median_edge: number | null; status: string;
};
export type Cell = Sample & {id: string; axis: string; market: string; side: string; scopes: string[]};
export type Card = Cell & {context: Filter; cut: number};
export type Matrix = {
  context: Filter; choices: Record<string, string[]>; rows: string[]; cells: Cell[]; teams: string[];
  coverage?: {eligible_games: number; all_versions_games: number; versions: number; latest: string | null;
    by_version: Record<string,number>};
  source_exclusions: {reason: string; rows: number}[]; status: string;
};
export type Boards = {
  context: Filter; choices: Record<string,string[]>; boards: (Omit<Matrix,'coverage'> & {
    coverage: {eligible_games:number; versions:number; late_games:number}
  })[]; saved_games:number|null; field:string;
};
type Inventory = {finished:number; fields:Record<string,{n:number; latest:string|null}>;
  past_without_team?:number};
export type Catalog = {
  leagues: Record<string, string[]>;
  coverage: {redis: {lists: number; lists_length_one: number}; japan: {attempted_games: number;
    matches: {league: string; season: number; attempted: boolean; n: number}[];
    quotes: {league: string; season: number; market: string; status: string; n: number}[]};
    nba_database?: {cohorts: Record<string,Inventory>}; dashboard_database?: Record<string,Record<string,Inventory>>};
};
export type Band = Sample & {low: number; high: number | null};
export type Match = {
  game_id: string; league: string; home_team: string | null; away_team: string | null; line: number | null;
  forecast: number | null; edge: number | null; movement_delta: number | null; price: number | null;
  fact: number | null; result: string | null; tip_at: string | null; calculated_at: string | null;
  quote_at: string | null; anchor_at: string | null; anchor_line: number | null; team_venue: string | null;
  timing_quality?: string | null; model_version?: string | null;
};
export type Lab = {context: Filter; cell: Cell; thresholds: Band[]; intervals: Band[]; matches: Match[]; next_offset: number | null};

const LABELS: Record<string, string> = {
  Euroleague: 'Евролига', 'ACB Liga': 'ACB · Испания', 'Japan B1': 'Япония B1', 'Japan B2': 'Япония B2',
  PREMATCH_SNAPSHOT: 'Прематч · архив', PAST_ORACLE: 'PAST Oracle', PERIODS_ONLY: 'Periods Only',
  PAST_CONF_V2: 'PAST как CONF · БД', TEAM_PERIOD_SAVED: 'Team Period · до матча',
  TEAM_PERIOD_BACKFILL: 'Team Period · восстановленный',
  TEAM_PERIOD_DB: 'Team Period', CONF_AFTER_TIP: 'CONF после старта', EXP_AFTER_TIP: 'EXP после старта',
  MATCH: 'Весь матч', ROTATION: 'Rotation · периоды', QUARTERS: 'Четверти', HALVES: 'Половины',
  ALL: 'Все', UNSPECIFIED: 'Без пометки',
  NCAA_PAST: 'NCAA PAST', NCAA_MOVEMENT: 'NCAA · 35:00', LINE_MOVEMENT: 'Архив правил V3',
  MARKET_MOVEMENT: 'Наблюдаемое движение', MARKET_EXTREMA: 'Экстремумы · ретроспектива',
  LIVE_M4: 'LIVE M4', TEAM_PERIOD: 'LIVE Team Period', MARKET_CONTROL: 'Контроль рынка',
  INCLUDING_OT: 'FT и H2 с ОТ', REGULATION: 'Основное время', NO_OT: 'Игры без ОТ',
  PERIOD_ONLY: 'Расчёт по периоду', MARKET_SCOPE_UNVERIFIED: 'Исход рынка не подтверждён',
  END_Q1: 'Конец Q1', END_Q3: 'Конец Q3', HT: 'Перерыв',
  FIRST_OBSERVED_REACH: 'Первое наблюдаемое достижение', FIRST_REACH: 'Первое подтверждённое достижение',
  FIXED_CHECKPOINT: 'Контрольное игровое время', RETRACEMENT: 'Откат от экстремума',
  EXTREMA: 'Минимум / максимум периода', LAST_AVAILABLE: 'Последняя котировка',
  PREVIOUS_HIGH: 'Предыдущий максимум', PREVIOUS_LOW: 'Предыдущий минимум',
  REPEAT_CROSSING: 'Повторное пересечение', UP: 'Рост линии', DOWN: 'Снижение линии',
  HOME: 'Дома', AWAY: 'В гостях', FAVORITE: 'Фаворит', UNDERDOG: 'Андердог',
  ASOF_ORACLE: 'История до игры · состав из протокола', PRETIP_CHECKED: 'До начала матча',
  TEAM_HISTORY_EXCLUSIVE: 'История команд до игры',
  FT_INCLUDING_OT: 'Матч с ОТ', FT_EXCLUDING_OT: 'Матч без ОТ',
  FIRST_HALF_ONLY: 'Первая половина', SECOND_HALF_INCLUDING_OT: 'Вторая половина с ОТ',
  SECOND_HALF_EXCLUDING_OT: 'Вторая половина без ОТ',
  ODDSPORTAL: 'OddsPortal', FONBET: 'Fonbet', AISCORE_1XBET: 'AiScore · 1xBet',
  PG_SAVED_CALCULATION_EXP: 'Сохранённые EXP', PG_SAVED_CALCULATION_CONF: 'Сохранённые CONF',
  'Regular Season': 'Регулярный сезон', 'PERIODS_ONLY Regular Season': 'Регулярный сезон',
  PG_ARCHIVED_OBSERVATIONS: 'Архив наблюдений PostgreSQL',
  PG_OFFICIAL_NO_OT_PRICE_GE_1_80: 'Официальный счёт · без ОТ · цена ≥ 1,80',
  PAST_NCAA: 'NCAA · историческая выборка', PAST_NCAA_WITH_OT_MARKET: 'NCAA · рынок H2 с ОТ',
  WIN: 'Выигрыш', LOSS: 'Проигрыш', PUSH: 'Возврат', HALF_WIN: '½ выигрыша', HALF_LOSS: '½ проигрыша',
};
export const label = (value: string) => LABELS[value] || value;
export const calculationBasis = (context: Filter) => {
  if (context.family === 'PERIODS_ONLY') return context.model === 'Rotation'
    ? 'Periods Only PAST · пятёрки из послематчевого протокола, прогнозные минуты по истории до игры'
    : 'Periods Only · прогноз по истории команд';
  return ({
    PAST_CONF_V2: 'PostgreSQL · all1_past_research · математика CONF, заявка из послематчевого протокола',
    PAST_ORACLE: 'Замороженный архив PAST Oracle',
    EXP: 'PostgreSQL · сохранённый EXP',
    CONF: 'PostgreSQL · сохранённый CONF',
    TEAM_PERIOD_DB: 'PostgreSQL · team_period · история команд',
    TEAM_PERIOD_SAVED: 'PostgreSQL · team_period · командный прогноз сохранён до старта',
    TEAM_PERIOD_BACKFILL: 'PostgreSQL · team_period · восстановление по истории команд до старта',
  } as Record<string,string>)[context.family];
};
const numberFormat = new Intl.NumberFormat('ru', {maximumFractionDigits: 2});
const pctFormat = new Intl.NumberFormat('ru', {style: 'percent', maximumFractionDigits: 1});
const msk = new Intl.DateTimeFormat('ru', {timeZone: 'Europe/Moscow', day:'2-digit', month:'2-digit',
  hour:'2-digit', minute:'2-digit'});
export const num = (value: number | null | undefined) => value == null ? '—' : numberFormat.format(value);
export const pct = (value: number | null | undefined) => value == null ? '—' : pctFormat.format(value);
export const time = (value: string | null) => value && Number.isFinite(Date.parse(value)) ? msk.format(new Date(value)) : '—';
export const winsLosses = (m: Sample) => `${num(m.wins + m.half_wins/2)} / ${num(m.losses + m.half_losses/2)}`;
export const interval = (m: Sample) => m.wilson_low == null ? '—' : `${pct(m.wilson_low)} – ${pct(m.wilson_high)}`;
export const address = (path: string, values: Record<string, string | number>) =>
  path + '?' + new URLSearchParams(Object.entries(values).filter(([,v]) => v !== '').map(([k,v])=>[k,String(v)]));
export const EDGES = [0, ...Array.from({length: 12}, (_,index) => index+1.5)];
export const MOVEMENT = [0, 5, 10, 15, 20];
export const COLS = [
  ['TOTAL','OVER','ТБ','ТБ'], ['TOTAL','UNDER','ТМ','ТМ'],
  ['SPREAD','HOME','Ф1','Фора команды'], ['SPREAD','AWAY','Ф2','Фора соперника'],
  ['IT1','OVER','ИТ1 Б','ИТ команды Б'], ['IT1','UNDER','ИТ1 М','ИТ команды М'],
  ['IT2','OVER','ИТ2 Б','ИТ соперника Б'], ['IT2','UNDER','ИТ2 М','ИТ соперника М'],
] as const;
export const cellLabel = (cell: Cell, relative = false) => {
  const c = COLS.find(([market,side]) => cell.market === market && cell.side === side);
  return c?.[relative ? 3 : 2] || cell.market;
};

/** Reading state belongs to a URL, including while a previous request is aborting. */
export function useAtlas<T>(path: string | null) {
  const [record, setRecord] = useState<{path: string; data?: T; failed?: boolean}>();
  useEffect(() => {
    if (!path) return;
    const request = new AbortController();
    fetch('/api/backend/api/v1/public/basket/edge-atlas/v2'+path,{signal:request.signal,cache:'no-store'})
      .then(response => {
        if (!response.ok) throw Error(String(response.status));
        return response.json() as Promise<T>;
      })
      .then(data => {if (!request.signal.aborted) setRecord({path,data})})
      .catch(() => {if (!request.signal.aborted) setRecord({path,failed:true})});
    return () => request.abort();
  }, [path]);
  return record?.path === path ? record : undefined;
}
