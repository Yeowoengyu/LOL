import { restoreDraft, ROLES, teamSelections, TURNS } from "./draft";
import type { Champion, Draft, Team } from "./draft";

// 공유 링크·기록·피어리스 시리즈·연습 설정을 다루는 순수 함수 모음입니다.

const ROLE_CODES = "tjmas";
export const TURN_SECONDS = 30;
export const MAX_RECORDS = 20;
export const MAX_SERIES_GAMES = 5;

/** 드래프트를 주소에 담을 수 있는 짧은 문자열로 바꿉니다. 예: `266-103-84m` */
export function encodeDraft(draft: Draft, champions: Champion[]): string {
  const byId = new Map(champions.map((c) => [c.id, c]));
  return draft.selections
    .map(
      (s) =>
        `${byId.get(s.championId)?.key ?? ""}${s.role ? ROLE_CODES[ROLES.indexOf(s.role)] : ""}`,
    )
    .join("-");
}

/** 잘못된 문자열이면 null을 돌려줍니다. 순서·중복·포지션은 restoreDraft가 검증합니다. */
export function decodeDraft(code: string, champions: Champion[]): Draft | null {
  if (!/^[0-9tjmas-]{1,200}$/.test(code)) return null;
  const byKey = new Map(champions.map((c) => [c.key, c]));
  const selections = [];
  for (const part of code.split("-")) {
    const match = /^(\d+)([tjmas]?)$/.exec(part);
    const champion = match && byKey.get(match[1]);
    if (!match || !champion) return null;
    selections.push({
      championId: champion.id,
      role: match[2] ? ROLES[ROLE_CODES.indexOf(match[2])] : undefined,
    });
  }
  const draft = restoreDraft(JSON.stringify({ selections }), champions);
  return draft.selections.length === selections.length ? draft : null;
}

export interface DraftRecord {
  code: string;
  savedAt: number;
}

const withoutRoles = (code: string) => code.replace(/[tjmas]/g, "");

/** 같은 밴픽(포지션만 다른 경우 포함)은 한 번만 남기고 최신 내용으로 바꿉니다. */
export function addRecord(
  records: DraftRecord[],
  code: string,
  now: number,
): DraftRecord[] {
  const same = records.find((r) => withoutRoles(r.code) === withoutRoles(code));
  if (same?.code === code) return records;
  return [
    { code, savedAt: same?.savedAt ?? now },
    ...records.filter((r) => r !== same),
  ].slice(0, MAX_RECORDS);
}

export function parseRecords(
  raw: string | null,
  champions: Champion[],
): DraftRecord[] {
  try {
    const value: unknown = JSON.parse(raw ?? "[]");
    if (!Array.isArray(value)) return [];
    return value
      .filter(
        (r): r is DraftRecord =>
          !!r &&
          typeof r === "object" &&
          typeof r.code === "string" &&
          typeof r.savedAt === "number" &&
          decodeDraft(r.code, champions)?.selections.length === TURNS.length,
      )
      .map((r) => ({ code: r.code, savedAt: r.savedAt }))
      .slice(0, MAX_RECORDS);
  } catch {
    return [];
  }
}

/** 피어리스 시리즈의 이전 세트들. 완료된 드래프트 코드 배열로 저장합니다. */
export function parseSeries(raw: string | null, champions: Champion[]): Draft[] {
  try {
    const value: unknown = JSON.parse(raw ?? "[]");
    if (!Array.isArray(value)) return [];
    const games: Draft[] = [];
    for (const code of value.slice(0, MAX_SERIES_GAMES - 1)) {
      const draft = typeof code === "string" && decodeDraft(code, champions);
      if (!draft || draft.selections.length !== TURNS.length) return [];
      games.push(draft);
    }
    return games;
  } catch {
    return [];
  }
}

/** 이전 세트에서 어느 팀이든 픽한 챔피언은 다음 세트에서 고를 수 없습니다. 밴은 이어지지 않습니다. */
export function lockedChampions(games: Draft[]): Set<string> {
  const locked = new Set<string>();
  for (const game of games)
    for (const team of ["blue", "red"] as Team[])
      for (const pick of teamSelections(game, team, "pick"))
        locked.add(pick.championId);
  return locked;
}

export interface Settings {
  timer: boolean;
  fearless: boolean;
  myTeam: Team | null;
  hideTaken: boolean;
  /** 피어리스에서 세트가 바뀔 때 내 팀 진영을 바꿉니다 */
  swapSides: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  timer: false,
  fearless: false,
  myTeam: null,
  hideTaken: false,
  swapSides: false,
};

export function parseSettings(raw: string | null): Settings {
  try {
    const value: unknown = JSON.parse(raw ?? "{}");
    if (!value || typeof value !== "object") return DEFAULT_SETTINGS;
    const v = value as Record<string, unknown>;
    return {
      timer: v.timer === true,
      fearless: v.fearless === true,
      myTeam: v.myTeam === "blue" || v.myTeam === "red" ? v.myTeam : null,
      hideTaken: v.hideTaken === true,
      swapSides: v.swapSides === true,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}
