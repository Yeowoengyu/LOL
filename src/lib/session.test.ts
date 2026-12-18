import { describe, expect, it } from "vitest";
import data from "../data/champions.json";
import { lockChampion, TURNS } from "./draft";
import type { Champion, Draft } from "./draft";
import {
  addRecord,
  decodeDraft,
  encodeDraft,
  lockedChampions,
  MAX_RECORDS,
  parseRecords,
  parseSeries,
  parseSettings,
} from "./session";

const champions = data.champions as Champion[];
const fullDraft = (offset = 0): Draft => {
  let draft: Draft = { selections: [] };
  for (let i = 0; i < TURNS.length; i++)
    draft = lockChampion(draft, champions[offset + i]);
  return draft;
};

describe("share links", () => {
  it("round-trips a complete draft including roles", () => {
    const draft = fullDraft();
    const code = encodeDraft(draft, champions);
    expect(code).toMatch(/^[0-9tjmas-]+$/);
    expect(decodeDraft(code, champions)).toEqual(draft);
  });
  it("round-trips a draft in progress", () => {
    const draft = { selections: fullDraft().selections.slice(0, 8) };
    expect(decodeDraft(encodeDraft(draft, champions), champions)).toEqual(draft);
  });
  it("rejects malformed, unknown and duplicated input", () => {
    const key = champions[0].key;
    expect(decodeDraft("", champions)).toBeNull();
    expect(decodeDraft("<script>", champions)).toBeNull();
    expect(decodeDraft("99999999", champions)).toBeNull();
    expect(decodeDraft(`${key}-${key}`, champions)).toBeNull();
    expect(decodeDraft(`${key}--`, champions)).toBeNull();
  });
});

describe("records, series and settings", () => {
  it("keeps one record per draft and caps the list", () => {
    const code = encodeDraft(fullDraft(), champions);
    let records = addRecord([], code, 1);
    expect(addRecord(records, code, 2)).toBe(records);
    // 포지션만 바꾼 같은 밴픽은 기존 기록을 대체합니다.
    const swapped = code.replace("t", "x").replace("j", "t").replace("x", "j");
    records = addRecord(records, swapped, 3);
    expect(records).toEqual([{ code: swapped, savedAt: 1 }]);
    for (let i = 0; i < MAX_RECORDS + 5; i++)
      records = addRecord(records, `${i}`, i);
    expect(records).toHaveLength(MAX_RECORDS);
  });
  it("drops invalid stored records and series", () => {
    const code = encodeDraft(fullDraft(), champions);
    const raw = JSON.stringify([
      { code, savedAt: 5 },
      { code: "1-2", savedAt: 5 },
      { code: 3 },
      null,
    ]);
    expect(parseRecords(raw, champions)).toEqual([{ code, savedAt: 5 }]);
    expect(parseRecords("not json", champions)).toEqual([]);
    expect(parseSeries(JSON.stringify([code]), champions)).toHaveLength(1);
    expect(parseSeries(JSON.stringify([code, "1"]), champions)).toEqual([]);
  });
  it("locks only earlier picks in fearless", () => {
    const game = fullDraft();
    const locked = lockedChampions([game]);
    expect(locked.size).toBe(10);
    game.selections.forEach((s, i) =>
      expect(locked.has(s.championId)).toBe(TURNS[i].action === "pick"),
    );
    expect(lockedChampions([game, fullDraft(20)]).size).toBe(20);
  });
  it("falls back to safe settings", () => {
    expect(parseSettings(null)).toEqual({
      timer: false,
      fearless: false,
      myTeam: null,
      hideTaken: false,
      swapSides: false,
    });
    expect(
      parseSettings('{"timer":true,"myTeam":"green","hideTaken":1}'),
    ).toEqual({ timer: true, fearless: false, myTeam: null, hideTaken: false, swapSides: false });
    expect(parseSettings("{{")).toEqual(parseSettings(null));
  });
});
