import { describe, expect, it } from "vitest";
import data from "../data/champions.json";
import {
  changeRole,
  lockChampion,
  matchesSearch,
  nextRole,
  restoreDraft,
  ROLES,
  teamSelections,
  TURNS,
} from "./draft";
import type { Champion, Draft, Role, Team } from "./draft";
import { ALL_COUNTERS, countersTo, matchup, recommend, threatFor } from "./recommend";
import { COUNTERS, SYNERGIES } from "../data/strategy";
import { MATCHUP_TIPS } from "../data/matchupTips";
import { analyzeComposition } from "./composition";
import { phasePlan, profileFor, responseAdvice, traitsOf } from "./insights";
import { PROFILES } from "../data/profiles";
const champions = data.champions as Champion[];
const champion = (id: string) => champions.find((c) => c.id === id)!;
const openingBans = [
  "Teemo",
  "Shaco",
  "Singed",
  "MasterYi",
  "Yuumi",
  "DrMundo",
];
function draftWithBans() {
  return openingBans.reduce((d, id) => lockChampion(d, champion(id)), {
    selections: [],
  } as Draft);
}
function pick(d: Draft, id: string, role?: Role) {
  return lockChampion(d, champion(id), role);
}

describe("tournament draft integrity", () => {
  it("follows tournament side order, including red opening the second ban and pick phases", () => {
    expect(TURNS.map((t) => `${t.team[0]}${t.action[0]}`).join(" ")).toBe(
      "bb rb bb rb bb rb bp rp rp bp bp rp rb bb rb bb rp bp bp rp",
    );
  });
  it("finishes with exactly five unique bans and five unique picks on each side", () => {
    let d: Draft = { selections: [] };
    for (let i = 0; i < 20; i++) d = lockChampion(d, champions[i]);
    for (const team of ["blue", "red"] as Team[]) {
      expect(teamSelections(d, team, "ban")).toHaveLength(5);
      expect(teamSelections(d, team, "pick")).toHaveLength(5);
      expect(
        new Set(teamSelections(d, team, "pick").map((p) => p.role)).size,
      ).toBe(5);
    }
    expect(lockChampion(d, champions[30])).toBe(d);
  });
  it("rejects a banned or picked champion without advancing the turn", () => {
    const d = pick(draftWithBans(), "Ahri", "MID");
    expect(pick(d, "Ahri")).toBe(d);
    expect(pick(d, "Teemo")).toBe(d);
  });
  it("swaps roles on the same team without changing the other team", () => {
    let d = draftWithBans();
    for (const [id, role] of [
      ["Ahri", "MID"],
      ["Jinx", "ADC"],
      ["Nautilus", "SUPPORT"],
      ["Vi", "JUNGLE"],
    ] as const)
      d = pick(d, id, role);
    const updated = changeRole(d, 6, "JUNGLE");
    expect(updated.selections[6].role).toBe("JUNGLE");
    expect(updated.selections[9].role).toBe("MID");
    expect(updated.selections[7]).toEqual(d.selections[7]);
    expect(restoreDraft(JSON.stringify(updated), champions)).toEqual(updated);
  });
  it("restores valid drafts and rejects corrupt storage, invalid roles, duplicates and oversized drafts", () => {
    const d = pick(draftWithBans(), "Ahri", "MID");
    expect(restoreDraft(JSON.stringify(d), champions)).toEqual(d);
    for (const raw of [
      "{broken",
      '{"selections":[null]}',
      JSON.stringify({ selections: [{ championId: "Missing" }] }),
      JSON.stringify({ selections: [...d.selections, d.selections[0]] }),
      JSON.stringify({
        selections: [
          ...d.selections.slice(0, 6),
          { championId: "Ahri", role: "INVALID" },
        ],
      }),
      JSON.stringify({ selections: Array(21).fill({ championId: "Ahri" }) }),
    ])
      expect(restoreDraft(raw, champions)).toEqual({ selections: [] });
  });
  it("supports Korean names, English IDs and Korean initials", () => {
    for (const search of ["아리", "ahri", "ㅇㄹ", "AHRI"])
      expect(matchesSearch(champion("Ahri"), search)).toBe(true);
    expect(matchesSearch(champion("LeeSin"), "리 신")).toBe(true);
    expect(matchesSearch(champion("Ahri"), "징크스")).toBe(false);
  });
});

describe("recommendations and matchup knowledge", () => {
  it("offers three skill-based responses to an opening Ahri", () => {
    const d = pick(draftWithBans(), "Ahri", "MID");
    const recs = recommend(d, champions);
    expect(recs).toHaveLength(3);
    expect(
      recs.every((r) =>
        r.reasons.some((reason) => reason.label === "아리 대응"),
      ),
    ).toBe(true);
  });
  it("responds to an opening Yasuo pick with a Vex counter option", () => {
    const d = pick(draftWithBans(), "Yasuo", "MID");
    const recs = recommend(d, champions);
    expect(recs).toHaveLength(3);
    expect(
      recs.some(
        (r) =>
          r.champion.id === "Vex" &&
          r.reasons.some((reason) => reason.label === "야스오 대응"),
      ),
    ).toBe(true);
  });
  it.each([
    ["Jinx", "ADC", "Lulu", "SUPPORT"],
    ["Nami", "SUPPORT", "Lucian", "ADC"],
    ["Ahri", "MID", "Vi", "JUNGLE"],
    ["Diana", "JUNGLE", "Yasuo", "MID"],
  ] as const)(
    "recommends a partner for %s in either direction",
    (ally, role, partner, expectedRole) => {
      let d = pick(draftWithBans(), ally, role);
      d = pick(d, "Ornn", "TOP");
      d = pick(d, "Ezreal", "ADC");
      expect(nextRole(d, champions)).toBe(expectedRole);
      const recs = recommend(d, champions);
      expect(recs.some((r) => r.champion.id === partner)).toBe(true);
      expect(
        recs.every(
          (r) => !d.selections.some((s) => s.championId === r.champion.id),
        ),
      ).toBe(true);
    },
  );
  it("never recommends unavailable champions and respects the requested role", () => {
    const d = pick(draftWithBans(), "Ahri", "MID");
    for (const role of ROLES) {
      const recommendations = recommend(d, champions, role);
      expect(recommendations).toHaveLength(3);
      expect(
        recommendations.every(
          (r) =>
            r.champion.roles.includes(role) &&
            !d.selections.some((s) => s.championId === r.champion.id),
        ),
      ).toBe(true);
    }
  });
  it("distinguishes exact matchup guides, general guides and missing advice", () => {
    expect(matchup(champion("Morgana"), champion("Blitzcrank")).specific).toBe(
      true,
    );
    expect(matchup(champion("Ahri"), champion("Yasuo")).specific).toBe(false);
    expect(
      matchup(champion("Ahri"), champion("Yasuo")).tips.length,
    ).toBeGreaterThan(0);
    expect(
      matchup(champion("Ahri"), champion("Yunara")).tips.length,
    ).toBeGreaterThan(0);
    const filled = matchup(champion("Teemo"), champion("Garen"));
    expect(filled.specific).toBe(true);
    expect(filled.tips).toHaveLength(2);
  });
  it("covers every champion with a basic guide and counter candidates", () => {
    for (const c of champions) {
      const threat = threatFor(c);
      expect(threat, c.id).toBeDefined();
      expect(threat!.key).toMatch(/^(패시브|[QWER]) · \S/);
      expect(threat!.advice.length, c.id).toBeGreaterThan(20);
      expect(threat!.fight.length, c.id).toBeGreaterThan(20);
      expect(countersTo(c.id).length, c.id).toBeGreaterThan(0);
    }
  });
  it("attaches detailed tips only to existing counter pairs", () => {
    const pairs = new Set(ALL_COUNTERS.map((c) => `${c.pick}>${c.enemy}`));
    for (const [key, tips] of Object.entries(MATCHUP_TIPS)) {
      expect(pairs.has(key), key).toBe(true);
      expect(tips).toHaveLength(2);
      for (const tip of tips) expect(tip.length, key).toBeGreaterThan(20);
    }
    const detailed = matchup(champion("Quinn"), champion("Garen"));
    expect(detailed.tips).toEqual(MATCHUP_TIPS["Quinn>Garen"]);
    // strategy.ts에 팁이 직접 적힌 쌍을 포함해 모든 카운터 쌍이 세부 팁을 가집니다.
    for (const c of ALL_COUNTERS)
      expect(c.tips.length, `${c.pick}>${c.enemy}`).toBe(2);
  });
  it("has a profile and response advice for every champion", () => {
    for (const c of champions) {
      const profile = profileFor(c);
      expect(profile, c.id).toBeDefined();
      expect(profile!.strength.length, c.id).toBeGreaterThan(10);
      expect(profile!.weakness.length, c.id).toBeGreaterThan(10);
      expect(responseAdvice(c).length, c.id).toBeGreaterThan(0);
      expect(traitsOf(c).length, c.id).toBeGreaterThan(0);
    }
    expect(Object.keys(PROFILES).every((id) => champions.some((c) => c.id === id))).toBe(true);
    expect(phasePlan(champion("Renekton"), champion("Kayle"))).toContain("격차");
    expect(phasePlan(champion("Kayle"), champion("Renekton"))).toContain("버티");
  });
  it("returns more candidates on request and flags risky picks", () => {
    const d = pick(draftWithBans(), "Yasuo", "MID");
    expect(recommend(d, champions, undefined, "blue", 8)).toHaveLength(8);
    // 상대 픽이 야스오뿐이므로, 주의 대상이 있다면 모두 야스오여야 합니다.
    for (const r of recommend(d, champions, "MID", "blue", 20))
      for (const risk of r.risks) expect(risk.name).toBe("야스오");
  });
  it("skips ban candidates that only play roles the enemy already filled", () => {
    // 1차 픽 6개까지 진행: 블루 정글·미드·원딜, 레드 탑·정글·서포터
    let d = draftWithBans();
    for (const [id, role] of [
      ["LeeSin", "JUNGLE"],
      ["Garen", "TOP"],
      ["Vi", "JUNGLE"],
      ["Orianna", "MID"],
      ["Jinx", "ADC"],
      ["Leona", "SUPPORT"],
    ] as [string, Role][])
      d = pick(d, id, role);
    expect(TURNS[d.selections.length]).toMatchObject({
      team: "red",
      action: "ban",
    });
    const filled: Role[] = ["JUNGLE", "MID", "ADC"];
    const bans = recommend(d, champions, undefined, "blue", 200);
    expect(bans.length).toBeGreaterThan(20);
    for (const r of bans)
      expect(r.champion.roles.some((role) => !filled.includes(role))).toBe(
        true,
      );
  });
  it("summarises team compositions", () => {
    const team = (...ids: string[]) => ids.map(champion);
    const allPhysical = analyzeComposition(
      team("Garen", "LeeSin", "Zed", "Jinx", "Pyke"),
    );
    expect(allPhysical.physical).toBe(5);
    expect(allPhysical.cautions.some((c) => c.includes("물리 피해"))).toBe(
      true,
    );
    const balanced = analyzeComposition(
      team("Malphite", "JarvanIV", "Orianna", "Jinx", "Leona"),
    );
    expect(balanced.physical + balanced.magic).toBe(5);
    expect(balanced.engage.map((c) => c.id)).toEqual([
      "Malphite",
      "JarvanIV",
      "Leona",
    ]);
    expect(balanced.frontline.length).toBeGreaterThanOrEqual(2);
    expect(balanced.crowdControl).toHaveLength(5);
    expect(balanced.cautions).toHaveLength(0);
    expect(balanced.strengths.length).toBeGreaterThanOrEqual(3);
    // 진행 중(3명)에는 2:1 구성을 치우쳤다고 보지 않습니다.
    const partial = analyzeComposition(team("Zed", "Talon", "Orianna"));
    expect(partial.cautions.some((c) => c.includes("치우쳐"))).toBe(false);
    // 혼합 피해 챔피언은 물리와 마법에 절반씩 반영합니다.
    const mixed = analyzeComposition(team("Jax"));
    expect([mixed.physical, mixed.magic]).toEqual([0.5, 0.5]);
    expect(mixed.strengths.concat(mixed.cautions)).toHaveLength(0);
  });
  it("keeps synergy pairs unique and well formed", () => {
    const seen = new Set<string>();
    for (const s of SYNERGIES) {
      expect(s.pair[0]).not.toBe(s.pair[1]);
      expect(s.reason.length).toBeGreaterThan(15);
      const key = [...s.pair].sort().join("+");
      expect(seen.has(key), key).toBe(false);
      seen.add(key);
    }
    expect(SYNERGIES.length).toBeGreaterThanOrEqual(150);
  });
  it("keeps counter candidates consistent", () => {
    const ids = new Set(champions.map((c) => c.id));
    const seen = new Set<string>();
    for (const c of ALL_COUNTERS) {
      expect(ids.has(c.pick), c.pick).toBe(true);
      expect(ids.has(c.enemy), c.enemy).toBe(true);
      expect(c.pick).not.toBe(c.enemy);
      expect(c.reason.length).toBeGreaterThan(10);
      const key = `${c.pick}>${c.enemy}`;
      expect(seen.has(key), key).toBe(false);
      seen.add(key);
    }
    // 서로를 카운터로 지목하는 모순된 쌍이 없어야 합니다.
    for (const c of ALL_COUNTERS)
      expect(seen.has(`${c.enemy}>${c.pick}`), `${c.pick}<>${c.enemy}`).toBe(
        false,
      );
  });
  it("contains only existing champions and complete Korean skill data", () => {
    const ids = new Set(champions.map((c) => c.id));
    for (const pair of SYNERGIES)
      for (const id of pair.pair) expect(ids.has(id), id).toBe(true);
    for (const counter of COUNTERS) {
      expect(ids.has(counter.pick)).toBe(true);
      expect(ids.has(counter.enemy)).toBe(true);
    }
    expect(champions).toHaveLength(173);
    for (const c of champions) {
      expect(c.roles.length).toBeGreaterThan(0);
      expect(c.spells).toHaveLength(4);
    }
  });
});
