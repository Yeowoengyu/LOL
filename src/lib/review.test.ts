import { describe, expect, it } from "vitest";
import data from "../data/champions.json";
import { PLAYSTYLES } from "../data/playstyles";
import type { Champion, Role } from "./draft";
import { playstyleFor } from "./insights";
import { reviewTeam } from "./review";

const champions = data.champions as Champion[];
const team = (...entries: [string, Role][]) =>
  entries.map(([id, role]) => ({
    champion: champions.find((c) => c.id === id)!,
    role,
  }));

describe("champion play guides", () => {
  it("covers every champion with four filled lines and nothing extra", () => {
    expect(Object.keys(PLAYSTYLES).sort()).toEqual(
      champions.map((c) => c.id).sort(),
    );
    for (const champion of champions) {
      const guide = playstyleFor(champion)!;
      for (const text of Object.values(guide)) {
        expect(text.length, champion.id).toBeGreaterThan(15);
        // 통계처럼 보이는 표현은 쓰지 않습니다.
        expect(text, champion.id).not.toMatch(/승률|픽률|티어|%/);
      }
    }
  });
});

describe("team review", () => {
  const blue = team(
    ["Malphite", "TOP"],
    ["JarvanIV", "JUNGLE"],
    ["Orianna", "MID"],
    ["Jinx", "ADC"],
    ["Leona", "SUPPORT"],
  );
  const red = team(
    ["Fiora", "TOP"],
    ["Khazix", "JUNGLE"],
    ["Zed", "MID"],
    ["Ezreal", "ADC"],
    ["Yuumi", "SUPPORT"],
  );
  it("describes identity, timeline, lanes and key players", () => {
    const review = reviewTeam(blue, red);
    expect(review.identity.title).toBe("돌진 한타 조합");
    expect(review.timeline.map((t) => t.label)).toEqual(["초반", "중반", "후반"]);
    expect(review.timeline.flatMap((t) => t.champions)).toHaveLength(5);
    expect(review.laneLinks.map((l) => l.label)).toEqual([
      "봇 듀오",
      "미드–정글",
      "탑–정글",
    ]);
    expect(review.keyPlayers[0]).toMatchObject({ label: "핵심 딜러" });
    expect(review.keyPlayers[0].champion.id).toBe("Jinx");
    expect(review.winCondition.length).toBeGreaterThan(0);
    expect(review.enemyPrep.length).toBeGreaterThan(0);
  });
  it("mirrors favourable and risky matchups between the two teams", () => {
    const mine = reviewTeam(blue, red);
    const theirs = reviewTeam(red, blue);
    expect(mine.edges.map((e) => e.own.id + e.enemy.id).sort()).toEqual(
      theirs.threats.map((e) => e.enemy.id + e.own.id).sort(),
    );
    expect(theirs.identity.title).toBe("끊어먹기 조합");
    expect(theirs.winCondition.join(" ")).toContain("전방 탱커가 없어요");
  });
  it("handles an incomplete team without throwing", () => {
    const review = reviewTeam(blue.slice(0, 2), []);
    expect(review.laneLinks.map((l) => l.label)).toEqual(["탑–정글"]);
    expect(review.enemyPrep).toEqual([]);
  });
});
