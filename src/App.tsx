import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Crosshair,
  ExternalLink,
  Flag,
  EyeOff,
  GitBranch,
  HeartHandshake,
  History,
  Info,
  Layers3,
  Link2,
  Lock,
  Repeat,
  RotateCcw,
  SkipForward,
  Timer,
  Trash2,
  Search,
  Shield,
  ShieldBan,
  Sparkles,
  Swords,
  Target,
  TreePine,
  Undo2,
  X,
} from "lucide-react";
import rawData from "./data/champions.json";
import { SYNERGIES } from "./data/strategy";
import {
  changeRole,
  lockChampion,
  matchesSearch,
  nextRole,
  otherTeam,
  PHASE_NAMES,
  ROLE_NAMES,
  ROLES,
  restoreDraft,
  TEAM_NAMES,
  teamSelections,
  TURNS,
} from "./lib/draft";
import type { Champion, Draft, Role, Team } from "./lib/draft";
import { analyzeComposition } from "./lib/composition";
import {
  phasePlan,
  playstyleFor,
  profileFor,
  responseAdvice,
  traitsOf,
} from "./lib/insights";
import {
  canStillBePicked,
  countersTo,
  matchup,
  recommend,
  threatFor,
} from "./lib/recommend";
import { reviewTeam } from "./lib/review";
import {
  addRecord,
  decodeDraft,
  encodeDraft,
  lockedChampions,
  MAX_SERIES_GAMES,
  parseRecords,
  parseSeries,
  parseSettings,
  TURN_SECONDS,
} from "./lib/session";
import type { DraftRecord, Settings } from "./lib/session";

const champions = rawData.champions as Champion[];
const championMap = new Map(champions.map((c) => [c.id, c]));
const TAG_NAMES: Record<string, string> = {
  Fighter: "전사",
  Tank: "탱커",
  Mage: "마법사",
  Assassin: "암살자",
  Marksman: "원거리 딜러",
  Support: "서포터",
};
const STORAGE_KEY = "draft-lab:v1";
const SETTINGS_KEY = "draft-lab:settings";
const RECORDS_KEY = "draft-lab:records";
const SERIES_KEY = "draft-lab:series";
const readStorage = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const writeStorage = (key: string, value: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // 저장이 막힌 브라우저에서는 현재 화면에서만 유지합니다.
  }
};
const embeddedPortraits = (
  window as Window & {
    __DRAFT_LAB_PORTRAITS__?: Record<string, string>;
  }
).__DRAFT_LAB_PORTRAITS__;
function RoleIcon({ role, size = 17 }: { role: Role; size?: number }) {
  const Icon = {
    TOP: Swords,
    JUNGLE: TreePine,
    MID: GitBranch,
    ADC: Crosshair,
    SUPPORT: HeartHandshake,
  }[role];
  return <Icon size={size} strokeWidth={1.65} aria-hidden="true" />;
}
function Portrait({
  champion,
  className = "",
}: {
  champion: Champion;
  className?: string;
}) {
  return (
    <img
      className={className}
      src={
        embeddedPortraits?.[champion.id] ??
        `${import.meta.env.BASE_URL}champions/${champion.id}.png`
      }
      alt={champion.name}
      loading="lazy"
      draggable={false}
    />
  );
}
function Modal({
  title,
  children,
  onClose,
  className = "",
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    ref.current?.focus();
    const handler = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key === "Tab") {
        const nodes = ref.current?.querySelectorAll<HTMLElement>(
          'button:not(:disabled), a[href], select, input, [tabindex="0"]',
        );
        if (!nodes?.length) return;
        const first = nodes[0],
          last = nodes[nodes.length - 1];
        if (
          event.shiftKey &&
          (document.activeElement === first ||
            document.activeElement === ref.current)
        ) {
          event.preventDefault();
          last.focus();
        } else if (
          !event.shiftKey &&
          (document.activeElement === last ||
            document.activeElement === ref.current)
        ) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", handler);
    return () => {
      document.body.style.overflow = oldOverflow;
      document.removeEventListener("keydown", handler);
      before?.focus();
    };
  }, [onClose]);
  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={ref}
        className={`modal ${className}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
      >
        <div className="modal-top">
          <span className="eyebrow">DRAFT LAB / {title}</span>
          <button className="icon-button" onClick={onClose} aria-label="닫기">
            <X size={21} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
// 추천 카드 아래쪽의 챔피언 프로필 요약입니다.
function RecommendationProfile({ champion }: { champion: Champion }) {
  const profile = profileFor(champion);
  return (
    <span className="card-profile">
      <span className="card-traits">
        {profile && <i className="timing">{profile.timingName} 강세</i>}
        {traitsOf(champion).map((t) => (
          <i key={t}>{t}</i>
        ))}
      </span>
      {profile && (
        <>
          <span className="card-line">
            <b>강점</b>
            {profile.strength}
          </span>
          <span className="card-line weak">
            <b>약점</b>
            {profile.weakness}
          </span>
        </>
      )}
    </span>
  );
}
// 상대법 창에서 한 챔피언의 프로필을 보여 줍니다.
function ProfileCard({
  champion,
  heading,
}: {
  champion: Champion;
  heading: string;
}) {
  const profile = profileFor(champion);
  if (!profile) return null;
  return (
    <section className="profile-card">
      <h4>
        <Portrait champion={champion} />
        {heading}
        <span className="timing">{profile.timingName} 강세</span>
      </h4>
      <div className="card-traits">
        {traitsOf(champion).map((t) => (
          <i key={t}>{t}</i>
        ))}
      </div>
      <PlayGuide champion={champion} />
    </section>
  );
}
// 챔피언의 역할과 플레이 방법을 정리한 가이드입니다.
function PlayGuide({ champion }: { champion: Champion }) {
  const guide = playstyleFor(champion);
  const profile = profileFor(champion);
  if (!guide && !profile) return null;
  const rows: [string, string | undefined, string][] = [
    ["역할", guide?.role, ""],
    ["플레이", guide?.play, ""],
    ["핵심 스킬", guide?.tip, ""],
    ["이럴 때", guide?.pickWhen, ""],
    ["강점", profile?.strength, "strong"],
    ["약점", profile?.weakness, "weak"],
  ];
  return (
    <dl className="play-guide">
      {rows.map(
        ([label, text, tone]) =>
          text && (
            <div key={label} className={tone}>
              <dt>{label}</dt>
              <dd>{text}</dd>
            </div>
          ),
      )}
    </dl>
  );
}
// 픽·밴을 확정하기 전에 고른 챔피언을 소개합니다.
function ChampionBrief({ champion }: { champion: Champion }) {
  const profile = profileFor(champion);
  return (
    <section className="champion-brief" aria-label={`${champion.name} 소개`}>
      <h4>
        {champion.name}
        <small>{champion.title}</small>
      </h4>
      <div className="card-traits">
        {champion.roles.map((r) => (
          <i key={r} className="role">
            {ROLE_NAMES[r]}
          </i>
        ))}
        {champion.tags.map((t) => (
          <i key={t}>{TAG_NAMES[t] ?? t}</i>
        ))}
        {profile && <i className="timing">{profile.timingName} 강세</i>}
        {traitsOf(champion).map((t) => (
          <i key={t}>{t}</i>
        ))}
      </div>
      <PlayGuide champion={champion} />
    </section>
  );
}
// 완료 화면의 팀별 조합 총평입니다.
function TeamReviewSection({ team, draft }: { team: Team; draft: Draft }) {
  const toPicks = (side: Team) =>
    teamSelections(draft, side, "pick").map((s) => ({
      champion: championMap.get(s.championId)!,
      role: s.role,
    }));
  const review = reviewTeam(toPicks(team), toPicks(otherTeam(team)));
  return (
    <section className="team-review" aria-label={`${TEAM_NAMES[team]} 조합 총평`}>
      <h4>
        조합 총평 <span>{review.identity.title}</span>
      </h4>
      <p className="review-lead">{review.identity.text}</p>
      <h5>이기는 그림</h5>
      <ul className="review-list">
        {review.winCondition.map((text) => (
          <li key={text}>{text}</li>
        ))}
      </ul>
      <h5>시간대별 운영</h5>
      <ul className="review-list timeline">
        {review.timeline.map((t) => (
          <li key={t.label} className={t.champions.length ? "" : "is-empty"}>
            <b>{t.label}</b>
            {t.text}
          </li>
        ))}
      </ul>
      <h5>핵심 역할</h5>
      <ul className="review-players">
        {review.keyPlayers.map((p) => (
          <li key={p.label}>
            <Portrait champion={p.champion} />
            <div>
              <b>
                {p.label} · {p.champion.name}
              </b>
              {p.text}
            </div>
          </li>
        ))}
      </ul>
      <h5>라인별 호흡</h5>
      <ul className="review-list">
        {review.laneLinks.map((l) => (
          <li key={l.label}>
            <b>
              {l.label} · {l.names}
              {l.registered && <i>전용 연계</i>}
            </b>
            {l.text}
          </li>
        ))}
      </ul>
      {review.synergies.length > 0 && (
        <>
          <h5>챔피언 시너지 {review.synergies.length}개</h5>
          <ul className="review-list">
            {review.synergies.map((s) => (
              <li key={s.names}>
                <b>{s.names}</b>
                {s.reason}
              </li>
            ))}
          </ul>
        </>
      )}
      {review.edges.length > 0 && (
        <>
          <h5>유리한 상성</h5>
          <ul className="review-list good">
            {review.edges.map((e) => (
              <li key={e.own.id + e.enemy.id}>
                <b>
                  {e.own.name} → 상대 {e.enemy.name}
                </b>
                {e.reason}
              </li>
            ))}
          </ul>
        </>
      )}
      {review.threats.length > 0 && (
        <>
          <h5>조심할 상성</h5>
          <ul className="review-list bad">
            {review.threats.map((e) => (
              <li key={e.own.id + e.enemy.id}>
                <b>
                  상대 {e.enemy.name} → {e.own.name}
                </b>
                {e.reason}
              </li>
            ))}
          </ul>
        </>
      )}
      {review.enemyPrep.length > 0 && (
        <>
          <h5>상대 조합 대비</h5>
          <ul className="review-list">
            {review.enemyPrep.map((p) => (
              <li key={p.label}>
                <b>
                  {p.label} <i>{p.names}</i>
                </b>
                {p.text}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
// 밴픽 진행 중 팀 패널에 보여주는 간단한 조합 분석입니다.
function LiveComposition({
  team,
  champions: picked,
}: {
  team: Team;
  champions: Champion[];
}) {
  const report = analyzeComposition(picked);
  const magicShare = Math.round((report.magic / report.size) * 100);
  const ids = picked.map((c) => c.id);
  const synergies = SYNERGIES.filter((s) =>
    s.pair.every((id) => ids.includes(id)),
  );
  const stats: [string, Champion[]][] = [
    ["군중 제어", report.crowdControl],
    ["진입", report.engage],
    ["탱커", report.frontline],
  ];
  return (
    <section
      className="live-composition"
      aria-label={`${TEAM_NAMES[team]} 현재 조합 분석`}
    >
      <h3>
        현재 조합 <small>참고 분류</small>
      </h3>
      <div
        className="damage-bar"
        role="img"
        aria-label={`물리 ${100 - magicShare}%, 마법 ${magicShare}%`}
      >
        <span style={{ width: `${100 - magicShare}%` }} />
      </div>
      <div className="damage-legend">
        <span>물리 {100 - magicShare}%</span>
        <span>마법 {magicShare}%</span>
      </div>
      <ul className="live-stats">
        {stats.map(([label, list]) => (
          <li
            key={label}
            className={list.length ? "" : "is-empty"}
            title={list.map((c) => c.name).join(", ") || "없음"}
          >
            {label} <strong>{list.length}</strong>
          </li>
        ))}
      </ul>
      {synergies.length > 0 && (
        <ul className="live-synergies">
          {synergies.map((s) => (
            <li key={s.pair.join()}>
              <strong>
                <Sparkles size={11} />
                {s.pair.map((id) => championMap.get(id)?.name).join(" + ")}
              </strong>
              {s.reason}
            </li>
          ))}
        </ul>
      )}
      {report.size < 3 ? (
        <p className="live-hint">3명을 고르면 강점과 주의점을 알려드려요.</p>
      ) : (
        <ul className="live-notes">
          {report.cautions.map((text) => (
            <li key={text} className="caution">
              <Info size={11} />
              {text}
            </li>
          ))}
          {report.strengths.map((text) => (
            <li key={text} className="strength">
              <Check size={11} />
              {text}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
function TeamPanel({
  team,
  draft,
  mine,
  onInspect,
  onRole,
}: {
  team: Team;
  draft: Draft;
  mine: boolean;
  onInspect: (id: string, team: Team) => void;
  onRole: (index: number, role: Role) => void;
}) {
  const picks = teamSelections(draft, team, "pick");
  const bans = teamSelections(draft, team, "ban");
  const turn = TURNS[draft.selections.length];
  const active = turn?.team === team;
  const remaining = ROLES.filter((r) => !picks.some((s) => s.role === r));
  return (
    <aside
      className={`team-panel ${team} ${active ? "team-active" : ""}`}
      aria-label={TEAM_NAMES[team]}
    >
      <div className="team-heading">
        <span className="team-dot" />
        <div>
          <span className="team-en">{team.toUpperCase()} SIDE</span>
          <h2>
            {TEAM_NAMES[team]}
            {mine && <span className="mine-badge">내 팀</span>}
          </h2>
        </div>
        <span className="pick-count">
          {picks.length}
          <i>/ 5</i>
        </span>
      </div>
      <div className={`team-status ${active ? "is-active" : ""}`}>
        <span className="status-dot" />
        {!turn
          ? "드래프트 완료"
          : active
            ? `${turn.action === "ban" ? "밴" : "픽"} 선택 중`
            : "상대 선택 대기"}
      </div>
      <div className="team-picks">
        {Array.from({ length: 5 }, (_, i) => {
          const pick = picks[i];
          const champion = pick && championMap.get(pick.championId);
          const role = pick?.role ?? remaining[i - picks.length] ?? ROLES[i];
          const isNext =
            active && turn?.action === "pick" && i === picks.length;
          return (
            <div
              className={`pick-slot ${champion ? "filled" : ""} ${isNext ? "next-slot" : ""}`}
              key={i}
            >
              {champion ? (
                <>
                  <button
                    className="picked-champion"
                    onClick={() => onInspect(champion.id, team)}
                    aria-label={`${TEAM_NAMES[team]} ${champion.name} 상대법 보기`}
                  >
                    <Portrait champion={champion} />
                    <span>
                      <strong>{champion.name}</strong>
                      <em className="pick-tags">
                        {ROLE_NAMES[role]} ·{" "}
                        {champion.tags
                          .map((t) => TAG_NAMES[t] ?? t)
                          .join("/")}
                      </em>
                      {threatFor(champion) && (
                        <em className="pick-key">
                          핵심 {threatFor(champion)!.key}
                        </em>
                      )}
                      <small>
                        상대법 보기 <ArrowUpRight size={11} />
                      </small>
                    </span>
                  </button>
                  <label className="slot-role">
                    <RoleIcon role={role} />
                    <select
                      aria-label={`${champion.name} 포지션`}
                      value={role}
                      onChange={(e) =>
                        onRole(pick.index, e.target.value as Role)
                      }
                    >
                      {ROLES.map((r) => (
                        <option key={r} value={r}>
                          {ROLE_NAMES[r]}
                        </option>
                      ))}
                    </select>
                    <ChevronDown size={11} />
                  </label>
                </>
              ) : (
                <>
                  <div className="empty-role">
                    <RoleIcon role={role} size={25} />
                  </div>
                  <div className="empty-copy">
                    <strong>
                      {isNext ? "챔피언을 선택하세요" : "선택 대기"}
                    </strong>
                    <small>{ROLE_NAMES[role]}</small>
                  </div>
                  <span className="slot-number">0{i + 1}</span>
                </>
              )}
            </div>
          );
        })}
      </div>
      <div className="ban-title">
        <ShieldBan size={13} />
        <span>챔피언 밴</span>
        <span>{bans.length} / 5</span>
      </div>
      <div className="ban-slots">
        {Array.from({ length: 5 }, (_, i) => {
          const champion = bans[i] && championMap.get(bans[i].championId);
          const isNext = active && turn?.action === "ban" && i === bans.length;
          return (
            <div
              className={`ban-slot ${champion ? "filled" : ""} ${isNext ? "next-ban" : ""}`}
              key={i}
            >
              {champion ? (
                <>
                  <Portrait champion={champion} />
                  <span className="ban-slash" />
                  <span className="ban-tooltip">{champion.name}</span>
                  <em className="ban-name" aria-hidden="true">
                    {champion.name}
                  </em>
                </>
              ) : (
                <span>{isNext ? <span className="status-dot" /> : "—"}</span>
              )}
            </div>
          );
        })}
      </div>
      {turn && picks.length > 0 && (
        <LiveComposition
          team={team}
          champions={picks.map((s) => championMap.get(s.championId)!)}
        />
      )}
      <div className="team-footer">
        <Flag size={12} />
        <span>
          {team === "blue"
            ? "선픽으로 주도권을 잡으세요"
            : "상대의 픽에 유연하게 대응하세요"}
        </span>
      </div>
    </aside>
  );
}
function MatchupModal({
  id,
  team,
  draft,
  onClose,
}: {
  id: string;
  team: Team;
  draft: Draft;
  onClose: () => void;
}) {
  const own = championMap.get(id)!;
  const enemies = teamSelections(draft, otherTeam(team), "pick").map(
    (s) => championMap.get(s.championId)!,
  );
  const [enemyId, setEnemyId] = useState(
    enemies.find((c) => c.roles.some((r) => own.roles.includes(r)))?.id ??
      enemies[0]?.id ??
      "",
  );
  const [tab, setTab] = useState<"matchup" | "team" | "skills">("matchup");
  const enemy = championMap.get(enemyId);
  const guide = enemy && matchup(own, enemy);
  const allyIds = teamSelections(draft, team, "pick").map((s) => s.championId);
  const allySynergies = SYNERGIES.filter(
    (s) => s.pair.includes(own.id) && s.pair.every((p) => allyIds.includes(p)),
  );
  const plan = enemy && phasePlan(own, enemy);
  const advice = enemy ? responseAdvice(enemy) : [];
  const enemyCounters = enemy
    ? countersTo(enemy.id)
        // 내 챔피언이 카운터인 경우는 위 요약에서 이미 안내합니다.
        .filter((c) => c.pick !== own.id)
        .map((c) => ({ champion: championMap.get(c.pick)!, reason: c.reason }))
    : [];
  const ownWeak = countersTo(own.id)
    .map((c) => ({
      champion: championMap.get(c.pick)!,
      reason: c.reason,
      picked: enemies.some((e) => e.id === c.pick),
    }))
    .sort((a, b) => Number(b.picked) - Number(a.picked));
  return (
    <Modal title="챔피언 리포트" onClose={onClose} className="matchup-modal">
      <div className="report-hero">
        <Portrait champion={own} />
        <div>
          <span className={`report-side ${team}`}>
            {TEAM_NAMES[team]} ·{" "}
            {own.roles.map((r) => ROLE_NAMES[r]).join(" / ")}
          </span>
          <h2>
            {own.name}
            <small>{own.title}</small>
          </h2>
        </div>
        <Shield className="report-watermark" size={90} />
      </div>
      <div className="report-tabs">
        <button
          className={tab === "matchup" ? "active" : ""}
          onClick={() => setTab("matchup")}
        >
          <Swords size={16} />
          상대법
        </button>
        <button
          className={tab === "skills" ? "active" : ""}
          onClick={() => setTab("skills")}
        >
          <BookOpen size={16} />내 챔피언 스킬
        </button>
        <button
          className={tab === "team" ? "active" : ""}
          onClick={() => setTab("team")}
        >
          <Target size={16} />
          상대 팀 전체
        </button>
      </div>
      {tab === "team" ? (
        <div className="team-brief">
          {enemies.length ? (
            <>
              <p className="team-brief-intro">
                상대 {enemies.length}명의 핵심 스킬과 교전에서 조심할 점을 한
                번에 확인하세요.
              </p>
              {enemies.map((c) => {
                const threat = threatFor(c);
                const profile = profileFor(c);
                return (
                  <article key={c.id}>
                    <Portrait champion={c} />
                    <div>
                      <h4>
                        {c.name}
                        {profile && (
                          <span className="timing">
                            {profile.timingName} 강세
                          </span>
                        )}
                      </h4>
                      {threat && (
                        <p>
                          <b>핵심 {threat.key}</b>
                          {threat.fight}
                        </p>
                      )}
                      {profile && (
                        <p className="weak">
                          <b>약점</b>
                          {profile.weakness}
                        </p>
                      )}
                      <div className="card-traits">
                        {responseAdvice(c).map((a) => (
                          <i key={a.label}>{a.label}</i>
                        ))}
                      </div>
                    </div>
                  </article>
                );
              })}
              <p className="source-note">
                꼬리표는 이 챔피언을 상대할 때 고려할 대응 방향이에요. 스킬
                구조 기준의 참고 정보이며 승률 통계가 아니에요.
              </p>
            </>
          ) : (
            <div className="no-opponent">
              <Target size={28} />
              <strong>상대 픽이 나오면 요약을 보여드려요</strong>
              <p>상대 팀이 챔피언을 선택한 뒤 다시 눌러보세요.</p>
            </div>
          )}
        </div>
      ) : tab === "skills" ? (
        <div className="skill-list">
          <SkillRow symbol="P" skill={own.passive} />
          {own.spells.map((s, i) => (
            <SkillRow key={s.name} symbol={"QWER"[i]} skill={s} />
          ))}
          <p className="source-note">
            스킬 설명: Riot Data Dragon {rawData.version}. 수치와 세부 판정은
            게임 내 정보를 확인하세요.
          </p>
        </div>
      ) : (
        <>
          <ProfileCard champion={own} heading={`${own.name} 운영 요약`} />
          {allySynergies.length > 0 && (
            <section className="counter-block synergy">
              <h4>
                <Sparkles size={15} />
                아군과의 연계
              </h4>
              <ul className="plain-list">
                {allySynergies.map((s) => (
                  <li key={s.pair.join()}>
                    <strong>
                      {s.pair.map((p) => championMap.get(p)?.name).join(" + ")}
                    </strong>
                    {s.reason}
                  </li>
                ))}
              </ul>
            </section>
          )}
          <div className="opponent-label">
            상대 챔피언 선택 <span>{enemies.length}명</span>
          </div>
          {enemies.length ? (
            <div className="opponent-list">
              {enemies.map((c) => (
                <button
                  key={c.id}
                  className={c.id === enemyId ? "selected" : ""}
                  onClick={() => setEnemyId(c.id)}
                >
                  <Portrait champion={c} />
                  <span>{c.name}</span>
                </button>
              ))}
            </div>
          ) : (
            <div className="no-opponent">
              <Target size={28} />
              <strong>상대 픽이 나오면 분석을 시작해요</strong>
              <p>상대 팀이 챔피언을 선택한 뒤 다시 눌러보세요.</p>
            </div>
          )}
          {enemy && guide && (
            <>
              <div className="matchup-heading">
                <span>{own.name}</span>
                <small>VS</small>
                <span>{enemy.name}</span>
                <span className="guide-type">
                  {guide.specific
                    ? "스킬 상호작용 가이드"
                    : "상대 챔피언 기본 가이드"}
                </span>
              </div>
              <div className="matchup-insight">
                <Sparkles size={18} />
                <p>{guide.headline}</p>
              </div>
              {guide.tips.length ? (
                <div className="tip-list">
                  {guide.tips.map((tip, i) => (
                    <div className="tip" key={tip}>
                      <span>0{i + 1}</span>
                      <div>
                        <h4>
                          {i === 0 ? "라인전 · 스킬 교환" : "교전 · 포지셔닝"}
                        </h4>
                        <p>{tip}</p>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="general-notice">
                  <Info size={17} />
                  <p>
                    이 챔피언의 개별 상대법은 아직 준비 중이에요. 아래 공식 스킬
                    설명을 확인하고, 외부 분석에서 라인별 상성을 함께
                    확인하세요.
                  </p>
                </div>
              )}
              {plan && (
                <section className="counter-block">
                  <h4>
                    <Flag size={15} />
                    경기 흐름
                  </h4>
                  <p className="plain-text">{plan}</p>
                </section>
              )}
              <ProfileCard
                champion={enemy}
                heading={`상대 ${enemy.name} 한눈에`}
              />
              {advice.length > 0 && (
                <section className="counter-block">
                  <h4>
                    <Shield size={15} />
                    {enemy.name} 대응 방향
                  </h4>
                  <ul className="advice-list">
                    {advice.map((a) => (
                      <li key={a.label}>
                        <b>{a.label}</b>
                        {a.text}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {enemyCounters.length > 0 && (
                <section className="counter-block">
                  <h4>
                    <Target size={15} />
                    {enemy.name} 상대로 고려할 픽
                  </h4>
                  <ul className="counter-list">
                    {enemyCounters.map((c) => (
                      <li key={c.champion.id}>
                        <Portrait champion={c.champion} />
                        <div>
                          <strong>
                            {c.champion.name}
                            <small>
                              {c.champion.roles
                                .map((r) => ROLE_NAMES[r])
                                .join(" / ")}
                            </small>
                          </strong>
                          <p>{c.reason}</p>
                        </div>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {ownWeak.length > 0 && (
                <section className="counter-block caution">
                  <h4>
                    <ShieldBan size={15} />
                    {own.name} 입장에서 조심할 상대
                  </h4>
                  <ul className="counter-list">
                    {ownWeak.map((c) => (
                      <li
                        key={c.champion.id}
                        className={c.picked ? "mine" : ""}
                      >
                        <Portrait champion={c.champion} />
                        <div>
                          <strong>
                            {c.champion.name}
                            {c.picked && <small>상대가 선택함</small>}
                          </strong>
                          <p>{c.reason}</p>
                        </div>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              <details className="enemy-skills">
                <summary>
                  <BookOpen size={15} />
                  {enemy.name}의 스킬 확인하기
                  <ChevronDown size={16} />
                </summary>
                <SkillRow symbol="P" skill={enemy.passive} />
                {enemy.spells.map((s, i) => (
                  <SkillRow key={s.name} symbol={"QWER"[i]} skill={s} />
                ))}
              </details>
              <div className="external-links">
                <a
                  href={`https://op.gg/lol/champions/${enemy.id === "MonkeyKing" ? "wukong" : enemy.id.toLowerCase()}/build`}
                  target="_blank"
                  rel="noreferrer"
                >
                  OP.GG에서 {enemy.name} 분석 <ExternalLink size={13} />
                </a>
                <a href="https://lol.ps/" target="_blank" rel="noreferrer">
                  LOL.PS에서 확인 <ExternalLink size={13} />
                </a>
              </div>
              <p className="source-note">
                상대법과 카운터 후보는 스킬 구조를 바탕으로 직접 작성한 참고
                가이드예요. 실시간 승률 통계나 외부 사이트 게시글을 옮긴 것이
                아니며, 패치·숙련도·라인 상황에 따라 달라질 수 있어요. 최신
                통계 상성은 위 링크에서 확인하세요.
              </p>
            </>
          )}
        </>
      )}
    </Modal>
  );
}
function SkillRow({
  symbol,
  skill,
}: {
  symbol: string;
  skill: { name: string; description: string };
}) {
  return (
    <div className="skill-row">
      <span>{symbol}</span>
      <div>
        <h4>{skill.name}</h4>
        <p>{skill.description}</p>
      </div>
    </div>
  );
}
// 완료 화면에서 두 팀의 조합 수치를 좌우로 나란히 비교합니다.
function CompositionCompare({ draft }: { draft: Draft }) {
  const [blue, red] = (["blue", "red"] as Team[]).map((team) => {
    const ids = teamSelections(draft, team, "pick").map((s) => s.championId);
    const report = analyzeComposition(ids.map((id) => championMap.get(id)!));
    return {
      magic: Math.round((report.magic / report.size) * 100),
      crowdControl: report.crowdControl.length,
      engage: report.engage.length,
      frontline: report.frontline.length,
      synergy: SYNERGIES.filter((s) => s.pair.every((id) => ids.includes(id)))
        .length,
    };
  });
  const rows: [string, number, number, number, string][] = [
    ["마법 피해 비율", blue.magic, red.magic, 100, "%"],
    ["군중 제어", blue.crowdControl, red.crowdControl, 5, "명"],
    ["진입 수단", blue.engage, red.engage, 5, "명"],
    ["전방 탱커", blue.frontline, red.frontline, 5, "명"],
    [
      "등록된 연계",
      blue.synergy,
      red.synergy,
      Math.max(3, blue.synergy, red.synergy),
      "개",
    ],
  ];
  return (
    <section className="composition-compare" aria-label="두 팀 조합 비교">
      <h3>
        <span className="blue">{TEAM_NAMES.blue}</span>
        조합 비교
        <span className="red">{TEAM_NAMES.red}</span>
      </h3>
      {rows.map(([label, b, r, max, unit]) => (
        <div className="compare-row" key={label}>
          <b>
            {b}
            {unit}
          </b>
          <span className="compare-bar blue">
            <i style={{ width: `${(b / max) * 100}%` }} />
          </span>
          <em>{label}</em>
          <span className="compare-bar red">
            <i style={{ width: `${(r / max) * 100}%` }} />
          </span>
          <b>
            {r}
            {unit}
          </b>
        </div>
      ))}
    </section>
  );
}
function Completion({
  draft,
  onInspect,
  actions,
}: {
  draft: Draft;
  onInspect: (id: string, team: Team) => void;
  actions: ReactNode;
}) {
  return (
    <section className="completion">
      <div className="completion-badge">
        <Check size={25} />
      </div>
      <span className="eyebrow">READY FOR THE RIFT</span>
      <h2>두 팀의 드래프트가 완성됐어요.</h2>
      <p>
        선택한 챔피언을 눌러 상대법을 확인하고, 마지막 게임 플랜을 세워보세요.
      </p>
      <div className="completion-actions">{actions}</div>
      <CompositionCompare draft={draft} />
      <p className="composition-note">
        조합 분석은 스킬 구조를 기준으로 한 참고 분류예요. 아이템 선택과
        숙련도에 따라 달라질 수 있고, 승률 통계가 아니에요.
      </p>
      <div className="composition-reports">
        {(["blue", "red"] as Team[]).map((team) => {
          const picks = teamSelections(draft, team, "pick");
          const ids = picks.map((s) => s.championId);
          const report = analyzeComposition(
            ids.map((id) => championMap.get(id)!),
          );
          const magicShare = Math.round((report.magic / report.size) * 100);
          const names = (list: Champion[]) =>
            list.length ? list.map((c) => c.name).join(", ") : "없음";
          return (
            <div key={team} className={team}>
              <h3>
                <span className="team-dot" />
                {TEAM_NAMES[team]}
              </h3>
              <div className="completion-portraits">
                {picks.map((p) => (
                  <button
                    key={p.championId}
                    onClick={() => onInspect(p.championId, team)}
                    title={`${championMap.get(p.championId)!.name} 상대법`}
                  >
                    <Portrait champion={championMap.get(p.championId)!} />
                  </button>
                ))}
              </div>
              <TeamReviewSection team={team} draft={draft} />
              <section
                className="composition-analysis"
                aria-label={`${TEAM_NAMES[team]} 조합 분석`}
              >
                <h4>조합 분석</h4>
                <div
                  className="damage-bar"
                  role="img"
                  aria-label={`물리 ${100 - magicShare}%, 마법 ${magicShare}%`}
                >
                  <span style={{ width: `${100 - magicShare}%` }} />
                </div>
                <div className="damage-legend">
                  <span>물리 {100 - magicShare}%</span>
                  <span>마법 {magicShare}%</span>
                </div>
                <dl>
                  <div>
                    <dt>군중 제어 {report.crowdControl.length}명</dt>
                    <dd>{names(report.crowdControl)}</dd>
                  </div>
                  <div>
                    <dt>진입 수단 {report.engage.length}명</dt>
                    <dd>{names(report.engage)}</dd>
                  </div>
                  <div>
                    <dt>전방 탱커 {report.frontline.length}명</dt>
                    <dd>{names(report.frontline)}</dd>
                  </div>
                </dl>
                <ul>
                  {report.strengths.map((text) => (
                    <li key={text} className="strength">
                      <Check size={12} />
                      {text}
                    </li>
                  ))}
                  {report.cautions.map((text) => (
                    <li key={text} className="caution">
                      <Info size={12} />
                      {text}
                    </li>
                  ))}
                </ul>
              </section>
            </div>
          );
        })}
      </div>
    </section>
  );
}
function CounterBoard({
  draft,
  turn,
  used,
  selectedId,
  onSelect,
}: {
  draft: Draft;
  turn: (typeof TURNS)[number];
  used: Set<string>;
  selectedId: string | null;
  onSelect: (c: Champion) => void;
}) {
  // 픽 차례에는 상대 픽의 카운터를, 밴 차례에는 우리 픽을 노리는 챔피언을 보여줍니다.
  const isPick = turn.action === "pick";
  const targets = teamSelections(
    draft,
    isPick ? otherTeam(turn.team) : turn.team,
    "pick",
  ).map((s) => championMap.get(s.championId)!);
  // 밴 차례에는 상대가 이미 채운 포지션 전용 챔피언을 후보에서 뺍니다.
  const enemyRoles = isPick
    ? []
    : teamSelections(draft, otherTeam(turn.team), "pick").flatMap(
        (s) => s.role ?? [],
      );
  const rows = targets
    .map((target) => ({
      target,
      counters: countersTo(target.id)
        .map((c) => ({ champion: championMap.get(c.pick)!, reason: c.reason }))
        .filter((c) => canStillBePicked(c.champion, enemyRoles))
        .sort(
          (a, b) =>
            Number(used.has(a.champion.id)) - Number(used.has(b.champion.id)),
        ),
    }))
    .filter((row) => row.counters.length);
  if (!rows.length) return null;
  return (
    <section className="counter-board" aria-label="카운터 후보">
      <div className="recommendation-heading">
        <div>
          <Target size={17} />
          <h3>{isPick ? "상대 픽 카운터" : "우리 픽을 노리는 챔피언"}</h3>
        </div>
        <span>{isPick ? "눌러서 픽 후보로 선택" : "눌러서 밴 후보로 선택"}</span>
      </div>
      {rows.map(({ target, counters }) => (
        <div className="counter-row" key={target.id}>
          <div className="counter-target">
            <Portrait champion={target} />
            <span>{target.name}</span>
          </div>
          <div className="counter-chips">
            {counters.map(({ champion, reason }) => {
              const taken = used.has(champion.id);
              return (
                <button
                  key={champion.id}
                  className={`counter-chip ${taken ? "taken" : ""} ${selectedId === champion.id ? "is-selected" : ""}`}
                  onClick={() => onSelect(champion)}
                  disabled={taken}
                  aria-label={`${target.name} 카운터 ${champion.name}${taken ? " 선택 불가" : " 고르기"}`}
                >
                  <Portrait champion={champion} />
                  <span>
                    <strong>
                      {champion.name}
                      {taken && <small>밴·픽됨</small>}
                    </strong>
                    <em>{reason}</em>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ))}
      <p className="recommendation-note">
        <Info size={11} />
        스킬 상호작용 기준의 후보예요. 실시간 승률 순위가 아니에요.
      </p>
    </section>
  );
}
export default function App() {
  const [draft, setDraft] = useState<Draft>(() => {
    // 공유 링크(#d=...)로 들어오면 그 밴픽을 먼저 보여 줍니다.
    const shared = /^#d=([0-9a-z-]+)$/.exec(window.location.hash);
    const fromLink = shared && decodeDraft(shared[1], champions);
    if (fromLink) return fromLink;
    return restoreDraft(readStorage(STORAGE_KEY), champions);
  });
  const [settings, setSettings] = useState<Settings>(() =>
    parseSettings(readStorage(SETTINGS_KEY)),
  );
  const [records, setRecords] = useState<DraftRecord[]>(() =>
    parseRecords(readStorage(RECORDS_KEY), champions),
  );
  const [series, setSeries] = useState<Draft[]>(() =>
    parseSeries(readStorage(SERIES_KEY), champions),
  );
  const [secondsLeft, setSecondsLeft] = useState(TURN_SECONDS);
  const [toast, setToast] = useState<string | null>(null);
  const [shareUrl, setShareUrl] = useState("");
  const [panelsCompact, setPanelsCompact] = useState(true);
  const searchRef = useRef<HTMLInputElement>(null);
  const trackRef = useRef<HTMLOListElement>(null);
  const [query, setQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<Role | "ALL">("ALL");
  const [onlySuggested, setOnlySuggested] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedRole, setSelectedRole] = useState<Role>("TOP");
  const [infoModal, setInfoModal] = useState<
    "guide" | "sources" | "reset" | "records" | "share" | null
  >(null);
  const [report, setReport] = useState<{ id: string; team: Team } | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  const gridRef = useRef<HTMLDivElement>(null);
  const turn = TURNS[draft.selections.length];
  const complete = !turn;
  // 피어리스: 이전 세트에서 픽한 챔피언은 이번 세트에서 고를 수 없습니다.
  const locked = settings.fearless
    ? lockedChampions(series)
    : new Set<string>();
  const used = new Set([...draft.selections.map((s) => s.championId), ...locked]);
  const available = champions.filter((c) => !locked.has(c.id));
  const selected = selectedId ? championMap.get(selectedId) : undefined;
  const enemyTurn = !!turn && !!settings.myTeam && turn.team !== settings.myTeam;
  const targetRole = nextRole(
    draft,
    champions,
    roleFilter === "ALL" ? undefined : roleFilter,
  );
  const ranked = recommend(
    draft,
    available,
    roleFilter === "ALL" ? undefined : roleFilter,
    "blue",
    9,
  );
  const recommendations = ranked.slice(0, 3);
  // 뚜렷한 이유(시너지·대응)가 있는 후보만 추가로 보여 줍니다.
  const moreCandidates = ranked.slice(3).filter((r) => r.score >= 80);
  // 격자에 표시할 추천·카운터 후보입니다.
  const recommendedIds = new Set(recommendations.map((r) => r.champion.id));
  const counterIds = new Set(
    turn
      ? teamSelections(
          draft,
          turn.action === "pick" ? otherTeam(turn.team) : turn.team,
          "pick",
        ).flatMap((s) => countersTo(s.championId).map((c) => c.pick))
      : [],
  );
  // ‘추천만’ 필터는 추천 순위에 든 후보와 카운터 후보를 함께 보여 줍니다.
  const suggestedIds = new Set([
    ...ranked.map((r) => r.champion.id),
    ...counterIds,
  ]);
  const visible = champions.filter(
    (c) =>
      (roleFilter === "ALL" || c.roles.includes(roleFilter)) &&
      matchesSearch(c, query) &&
      !(settings.hideTaken && used.has(c.id)) &&
      !(onlySuggested && (!suggestedIds.has(c.id) || used.has(c.id))),
  );
  const occupiedRoles = turn
    ? teamSelections(draft, turn.team, "pick").map((p) => p.role)
    : [];
  const paused = !!report || !!infoModal;
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(draft));
      setSaveFailed(false);
    } catch {
      setSaveFailed(true);
    }
  }, [draft]);
  useEffect(() => writeStorage(SETTINGS_KEY, settings), [settings]);
  useEffect(() => writeStorage(RECORDS_KEY, records), [records]);
  useEffect(
    () =>
      writeStorage(
        SERIES_KEY,
        series.map((game) => encodeDraft(game, champions)),
      ),
    [series],
  );
  useEffect(() => {
    // 공유 링크의 내용을 읽은 뒤에는 주소를 원래대로 되돌립니다.
    if (window.location.hash.startsWith("#d="))
      window.history.replaceState(
        null,
        "",
        window.location.pathname + window.location.search,
      );
  }, []);
  useEffect(() => {
    // 완료한 밴픽은 기록에 자동으로 남깁니다.
    if (draft.selections.length === TURNS.length)
      setRecords((list) =>
        addRecord(list, encodeDraft(draft, champions), Date.now()),
      );
  }, [draft]);
  useEffect(() => {
    gridRef.current?.scrollTo({ top: 0 });
  }, [query, roleFilter]);
  useEffect(() => {
    // 좁은 화면에서는 진행 막대가 가로로 넘치므로 현재 턴이 보이게 옮깁니다.
    const track = trackRef.current;
    const current = track?.querySelector<HTMLElement>(".current");
    if (track && current)
      track.scrollLeft =
        current.offsetLeft - track.offsetLeft - track.clientWidth / 2;
  }, [draft.selections.length]);
  useEffect(() => {
    setSecondsLeft(TURN_SECONDS);
  }, [draft.selections.length, settings.timer]);
  useEffect(() => {
    if (!settings.timer || complete || paused) return;
    const id = window.setInterval(
      () => setSecondsLeft((s) => Math.max(0, s - 1)),
      1000,
    );
    return () => window.clearInterval(id);
  }, [settings.timer, complete, paused, draft.selections.length]);
  useEffect(() => {
    // 시간 초과: 골라 둔 챔피언이 있으면 그대로, 없으면 추천 1순위를 자동 확정합니다.
    if (!settings.timer || !turn || secondsLeft > 0) return;
    const champion =
      selected ??
      recommendations[0]?.champion ??
      champions.find((c) => !used.has(c.id));
    if (!champion) return;
    setDraft((d) =>
      lockChampion(d, champion, selected ? selectedRole : targetRole),
    );
    setSelectedId(null);
    setToast(
      `시간 초과 · ${champion.name} 자동 ${turn.action === "ban" ? "밴" : "픽"}`,
    );
    // secondsLeft가 0이 된 순간에만 실행합니다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [secondsLeft]);
  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(id);
  }, [toast]);
  const selectChampion = (c: Champion, role?: Role) => {
    if (used.has(c.id) || complete) return;
    setSelectedId(c.id);
    setSelectedRole(
      role && !occupiedRoles.includes(role)
        ? role
        : (c.roles.find((r) => !occupiedRoles.includes(r)) ??
            ROLES.find((r) => !occupiedRoles.includes(r)) ??
            "TOP"),
    );
  };
  const confirm = () => {
    if (!selected || !turn) return;
    setDraft((d) => lockChampion(d, selected, selectedRole));
    setSelectedId(null);
    // 확정하면 검색어를 비워 다음 차례에 전체 목록이 다시 보이게 합니다.
    setQuery("");
  };
  const undo = () => {
    setDraft((d) => ({ selections: d.selections.slice(0, -1) }));
    setSelectedId(null);
  };
  const inspect = (id: string, team: Team) => setReport({ id, team });
  const toggle = (key: "timer" | "fearless" | "hideTaken") =>
    setSettings((s) => ({ ...s, [key]: !s[key] }));
  const share = async () => {
    const url = `${window.location.origin}${window.location.pathname}#d=${encodeDraft(draft, champions)}`;
    try {
      await navigator.clipboard.writeText(url);
      setToast("밴픽 링크를 복사했어요");
    } catch {
      // 복사가 막힌 브라우저에서는 주소를 직접 보여 줍니다.
      setShareUrl(url);
      setInfoModal("share");
    }
  };
  const startNextSet = () => {
    setSeries((games) => [...games, draft]);
    if (settings.swapSides && settings.myTeam) {
      const next = otherTeam(settings.myTeam);
      setSettings((s) => ({ ...s, myTeam: next }));
      setToast(`진영을 바꿨어요. 이번 세트의 내 팀은 ${TEAM_NAMES[next]}이에요`);
    }
    setDraft({ selections: [] });
    setSelectedId(null);
    setQuery("");
    setRoleFilter("ALL");
  };
  const openRecord = (record: DraftRecord) => {
    const saved = decodeDraft(record.code, champions);
    if (!saved) return;
    setDraft(saved);
    setSelectedId(null);
    setInfoModal(null);
  };
  useEffect(() => {
    // 단축키: / 검색, Enter 확정(검색 중에는 첫 결과 선택), Ctrl+Z 되돌리기
    const handler = (event: KeyboardEvent) => {
      if (paused || event.isComposing) return;
      const target = event.target as HTMLElement;
      const inSearch = target === searchRef.current;
      const typing = ["INPUT", "SELECT", "TEXTAREA"].includes(target.tagName);
      if (event.key === "/" && !typing) {
        event.preventDefault();
        searchRef.current?.focus();
      } else if (
        (event.ctrlKey || event.metaKey) &&
        event.key.toLowerCase() === "z" &&
        !(inSearch && query) &&
        draft.selections.length
      ) {
        event.preventDefault();
        undo();
      } else if (
        event.key === "Enter" &&
        (inSearch || target === document.body)
      ) {
        const first = visible.find((c) => !used.has(c.id));
        if (inSearch && query && first && first.id !== selectedId)
          selectChampion(first, roleFilter === "ALL" ? undefined : roleFilter);
        else if (selected) confirm();
      } else if (
        event.key === "Enter" &&
        selected &&
        target.closest?.(".champion-card.selected")
      ) {
        // 카드를 눌러 고른 직후에는 포커스가 카드에 남아 있으므로 여기서도 확정합니다.
        event.preventDefault();
        confirm();
      }
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  });
  return (
    <div className="app-shell">
      <header className="site-header">
        <div className="header-inner">
          <a className="brand" href="#" aria-label="Draft Lab 홈">
            <span className="brand-mark">
              <Layers3 size={23} strokeWidth={2.3} />
            </span>
            <span>
              DRAFT<span className="brand-light">LAB</span>
              <i />
            </span>
          </a>
          <nav aria-label="주 메뉴">
            <a className="nav-active" href="#simulator">
              밴픽 시뮬레이터
            </a>
            <button onClick={() => setInfoModal("guide")}>
              사용 가이드 <ArrowUpRight size={13} />
            </button>
          </nav>
          <div className="header-right">
            <span className="version-tag">
              <span />
              DATA {rawData.version}
            </span>
            <button
              className="icon-button"
              aria-label="데이터와 출처"
              onClick={() => setInfoModal("sources")}
            >
              <CircleHelp size={19} />
            </button>
          </div>
        </div>
      </header>
      <main className="page-container">
        <section
          className={`hero ${draft.selections.length ? "is-collapsed" : ""}`}
          aria-hidden={draft.selections.length > 0}
        >
          <div className="hero-art" />
          <div className="hero-lines" />
          <div className="hero-copy">
            <div className="hero-eyebrow">
              <span className="lime-line" />
              THE GAME STARTS IN THE DRAFT
            </div>
            <h1>
              승리를 설계하는
              <br />
              가장 확실한 <span>첫 수.</span>
            </h1>
            <p>
              상대의 픽을 읽고, 우리 팀의 시너지를 완성하세요.
              <br className="mobile-break" /> 당신의 다음 선택을 함께
              고민합니다.
            </p>
            <div className="hero-features">
              <span>
                <Swords size={13} />
                실전 밴픽
              </span>
              <span>
                <GitBranch size={13} />
                조합 시너지
              </span>
              <span>
                <Target size={13} />
                상대법 가이드
              </span>
            </div>
          </div>
          <div className="hero-label">
            <span>DRAFT SMART.</span>
            <span>PLAY TO WIN.</span>
            <small>SUMMONER'S RIFT / 5 V 5</small>
          </div>
        </section>
        <div className="workspace-heading" id="simulator">
          <div>
            <span className="workspace-square" />
            <h2>밴픽 시뮬레이터</h2>
            <span className="mode-tag">토너먼트 드래프트</span>
          </div>
          <div className="workspace-actions">
            <span className={`save-status ${saveFailed ? "failed" : ""}`}>
              <span />
              {saveFailed ? "자동 저장 불가" : "자동 저장됨"}
            </span>
            <button onClick={undo} disabled={!draft.selections.length}>
              <Undo2 size={14} />
              되돌리기
            </button>
            <button
              onClick={() => setInfoModal("reset")}
              disabled={!draft.selections.length}
              aria-label="초기화"
            >
              <RotateCcw size={14} />
              <span>초기화</span>
            </button>
          </div>
        </div>
        <section className="phase-bar" aria-label="드래프트 진행 상황">
          <div className="phase-steps">
            {PHASE_NAMES.map((name, i) => (
              <div
                className={`phase-step ${complete || (turn && turn.phase > i) ? "done" : ""} ${turn?.phase === i ? "current" : ""}`}
                key={name}
              >
                <span>
                  {complete || (turn && turn.phase > i) ? (
                    <Check size={12} />
                  ) : (
                    `0${i + 1}`
                  )}
                </span>
                <strong>{name}</strong>
                {i < 3 && <ChevronRight size={15} />}
              </div>
            ))}
          </div>
          <span className="phase-count">
            <b>{String(draft.selections.length).padStart(2, "0")}</b> / 20{" "}
            <span>선택 완료</span>
          </span>
        </section>
        <ol className="turn-track" ref={trackRef} aria-label="20턴 진행 순서">
          {TURNS.map((t, i) => {
            const picked = draft.selections[i];
            const champion = picked && championMap.get(picked.championId);
            return (
              <li
                key={i}
                className={`${t.team} ${t.action} ${champion ? "done" : ""} ${i === draft.selections.length ? "current" : ""} ${[6, 12, 16].includes(i) ? "phase-start" : ""}`}
                title={`${i + 1}턴 · ${TEAM_NAMES[t.team]} ${t.action === "ban" ? "밴" : "픽"}${champion ? ` · ${champion.name}` : ""}`}
                aria-current={i === draft.selections.length ? "step" : undefined}
              >
                {champion ? (
                  <Portrait champion={champion} />
                ) : (
                  <span>{t.action === "ban" ? "밴" : "픽"}</span>
                )}
              </li>
            );
          })}
        </ol>
        <div className="option-bar" role="group" aria-label="연습 설정">
          <button
            className={settings.timer ? "on" : ""}
            aria-pressed={settings.timer}
            onClick={() => toggle("timer")}
            title="턴마다 30초 제한. 시간이 끝나면 골라 둔 챔피언(없으면 추천 1순위)이 자동 확정돼요."
          >
            <Timer size={14} />턴 타이머 {TURN_SECONDS}초
          </button>
          <button
            className={settings.fearless ? "on" : ""}
            aria-pressed={settings.fearless}
            onClick={() => toggle("fearless")}
            title="다전제 연습. 이전 세트에서 픽한 챔피언은 다음 세트에서 고를 수 없어요."
          >
            <Lock size={14} />
            피어리스 다전제
          </button>
          <button
            className={settings.hideTaken ? "on" : ""}
            aria-pressed={settings.hideTaken}
            onClick={() => toggle("hideTaken")}
          >
            <EyeOff size={14} />
            밴·픽된 챔피언 숨기기
          </button>
          <div className="option-segment" role="group" aria-label="내 팀">
            <span>내 팀</span>
            {([null, "blue", "red"] as (Team | null)[]).map((team) => (
              <button
                key={team ?? "none"}
                className={`${settings.myTeam === team ? "on" : ""} ${team ?? ""}`}
                aria-pressed={settings.myTeam === team}
                aria-label={`내 팀 ${team ? TEAM_NAMES[team] : "지정 안 함"}`}
                onClick={() => setSettings((s) => ({ ...s, myTeam: team }))}
              >
                {team ? (team === "blue" ? "블루" : "레드") : "없음"}
              </button>
            ))}
          </div>
          <span className="option-spacer" />
          <button
            onClick={share}
            disabled={!draft.selections.length}
            title="현재 밴픽을 담은 주소를 복사해요"
          >
            <Link2 size={14} />
            링크 복사
          </button>
          <button onClick={() => setInfoModal("records")}>
            <History size={14} />
            지난 밴픽 {records.length > 0 && <b>{records.length}</b>}
          </button>
          <button
            className="compact-toggle"
            aria-pressed={!panelsCompact}
            onClick={() => setPanelsCompact((v) => !v)}
          >
            <Layers3 size={14} />
            {panelsCompact ? "팀 조합 분석 펼치기" : "팀 조합 분석 접기"}
          </button>
        </div>
        {settings.fearless && (
          <div className="series-strip">
            <strong>
              <Lock size={13} />
              피어리스 · {series.length + 1}세트
            </strong>
            <button
              className={`series-swap ${settings.swapSides ? "on" : ""}`}
              aria-pressed={settings.swapSides}
              disabled={!settings.myTeam}
              title={
                settings.myTeam
                  ? "다음 세트를 시작할 때 내 팀이 블루와 레드를 바꿔요"
                  : "먼저 위에서 내 팀을 블루나 레드로 지정하세요"
              }
              onClick={() =>
                setSettings((s) => ({ ...s, swapSides: !s.swapSides }))
              }
            >
              <Repeat size={12} />
              세트마다 진영 교대
            </button>
            {series.length ? (
              <>
                <span>이전 세트 사용 {locked.size}명</span>
                <div className="series-locked">
                  {[...locked].map((id) => (
                    <Portrait key={id} champion={championMap.get(id)!} />
                  ))}
                </div>
                <button
                  onClick={() => {
                    setSeries([]);
                    setToast("피어리스 시리즈를 1세트부터 다시 시작해요");
                  }}
                >
                  시리즈 처음부터
                </button>
              </>
            ) : (
              <span>
                밴픽을 마친 뒤 ‘다음 세트 시작’을 누르면, 이번 세트에서 픽한
                챔피언이 다음 세트에서 잠겨요.
              </span>
            )}
          </div>
        )}
        <div
          className={`draft-layout ${panelsCompact ? "panels-compact" : ""}`}
        >
          <TeamPanel
            team="blue"
            draft={draft}
            mine={settings.myTeam === "blue"}
            onInspect={inspect}
            onRole={(i, r) => setDraft((d) => changeRole(d, i, r))}
          />
          <div className="draft-center">
            {complete ? (
              <Completion
                draft={draft}
                onInspect={inspect}
                actions={
                  <>
                    <button onClick={share}>
                      <Link2 size={14} />
                      결과 링크 복사
                    </button>
                    {settings.fearless &&
                      (series.length < MAX_SERIES_GAMES - 1 ? (
                        <button className="primary" onClick={startNextSet}>
                          <SkipForward size={14} />
                          다음 세트 시작 ({series.length + 2}세트)
                        </button>
                      ) : (
                        <span>
                          {MAX_SERIES_GAMES}세트까지 모두 진행했어요.
                        </span>
                      ))}
                    <button onClick={() => setInfoModal("records")}>
                      <History size={14} />
                      지난 밴픽 보기
                    </button>
                  </>
                }
              />
            ) : (
              <section className="champion-panel" aria-label="챔피언 선택">
                <div className={`turn-banner ${turn.team}`} aria-live="polite">
                  <div className="turn-icon">
                    {turn.action === "ban" ? (
                      <ShieldBan size={18} />
                    ) : (
                      <Swords size={18} />
                    )}
                  </div>
                  <div>
                    <strong>
                      {TEAM_NAMES[turn.team]}의{" "}
                      {turn.action === "ban" ? "밴" : "픽"} 차례입니다
                    </strong>
                    <span>
                      {enemyTurn
                        ? "상대 팀 차례예요. 상대가 무엇을 고를지 예상해 보세요."
                        : turn.action === "ban"
                          ? "상대에게 내어주고 싶지 않은 챔피언을 선택하세요."
                          : "우리 팀의 다음 한 수를 선택하세요."}
                    </span>
                  </div>
                  {settings.timer ? (
                    <span
                      className={`turn-timer ${secondsLeft <= 10 ? "low" : ""}`}
                      role="timer"
                      aria-label={`남은 시간 ${secondsLeft}초`}
                    >
                      <Timer size={15} />
                      <b>{secondsLeft}</b>초
                    </span>
                  ) : (
                    <span className="turn-label">
                      {turn.team.toUpperCase()} TO {turn.action.toUpperCase()}
                    </span>
                  )}
                  {settings.timer && (
                    <i
                      className="timer-line"
                      style={{
                        width: `${(secondsLeft / TURN_SECONDS) * 100}%`,
                      }}
                    />
                  )}
                </div>
                <div className="champion-toolbar">
                  <div className="role-filters" aria-label="포지션 필터">
                    <button
                      className={roleFilter === "ALL" ? "active" : ""}
                      onClick={() => setRoleFilter("ALL")}
                      aria-pressed={roleFilter === "ALL"}
                      aria-label="전체 포지션"
                      title="전체 포지션"
                    >
                      <Layers3 size={16} />
                      <span>전체</span>
                    </button>
                    {ROLES.map((role) => (
                      <button
                        key={role}
                        className={roleFilter === role ? "active" : ""}
                        onClick={() => setRoleFilter(role)}
                        aria-pressed={roleFilter === role}
                        aria-label={ROLE_NAMES[role]}
                        title={ROLE_NAMES[role]}
                      >
                        <RoleIcon role={role} />
                        <span>{ROLE_NAMES[role]}</span>
                      </button>
                    ))}
                    <button
                      className={`suggested-filter ${onlySuggested ? "active" : ""}`}
                      onClick={() => setOnlySuggested((v) => !v)}
                      aria-pressed={onlySuggested}
                      title="추천 후보와 카운터 후보만 보여 줘요"
                    >
                      <Sparkles size={15} />
                      <span>추천만</span>
                    </button>
                  </div>
                  <label className="champion-search">
                    <Search size={15} />
                    <input
                      ref={searchRef}
                      aria-label="챔피언 검색"
                      placeholder="챔피언 검색"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                    />
                    {query && (
                      <button
                        onClick={() => setQuery("")}
                        aria-label="검색 지우기"
                      >
                        <X size={12} />
                      </button>
                    )}
                  </label>
                </div>
                <div className="roster-meta">
                  <span>
                    CHAMPION POOL <b>{visible.length}</b>
                  </span>
                  <span className="grid-legend">
                    <i className="rec">
                      <Sparkles size={10} />
                      추천
                    </i>
                    <i className="counter">
                      <Target size={10} />
                      카운터 후보
                    </i>
                    <kbd>/</kbd> 검색 <kbd>Enter</kbd>·더블클릭 확정{" "}
                    <kbd>Ctrl+Z</kbd>{" "}
                    되돌리기
                  </span>
                </div>
                <div className="champion-grid" ref={gridRef}>
                  {visible.map((c) => {
                    const taken = draft.selections.findIndex(
                      (s) => s.championId === c.id,
                    );
                    const isLocked = locked.has(c.id);
                    const isUsed = taken >= 0 || isLocked;
                    const isRecommended = !isUsed && recommendedIds.has(c.id);
                    const isCounter = !isUsed && counterIds.has(c.id);
                    return (
                      <button
                        key={c.id}
                        className={`champion-card ${selectedId === c.id ? "selected" : ""} ${isUsed ? "unavailable" : ""} ${isRecommended ? "is-recommended" : ""} ${isCounter ? "is-counter" : ""}`}
                        onClick={() =>
                          selectChampion(
                            c,
                            roleFilter === "ALL" ? undefined : roleFilter,
                          )
                        }
                        onDoubleClick={() => {
                          if (selectedId === c.id) confirm();
                        }}
                        disabled={isUsed}
                        aria-label={`${c.name}${isUsed ? " 선택됨" : " 선택"}`}
                        aria-pressed={selectedId === c.id}
                      >
                        <div className="champion-image">
                          <Portrait champion={c} />
                          {isUsed && (
                            <span
                              className={`used-overlay ${taken >= 0 ? TURNS[taken].action : "locked"}`}
                            >
                              {taken < 0 ? (
                                <Lock size={19} />
                              ) : TURNS[taken].action === "ban" ? (
                                <ShieldBan size={21} />
                              ) : (
                                <Check size={22} />
                              )}
                            </span>
                          )}
                          {(isRecommended || isCounter) && (
                            <span
                              className="grid-mark"
                              title={
                                isRecommended ? "추천 후보" : "카운터 후보"
                              }
                            >
                              {isRecommended ? (
                                <Sparkles size={10} />
                              ) : (
                                <Target size={10} />
                              )}
                            </span>
                          )}
                          {selectedId === c.id && (
                            <span className="selected-check">
                              <Check size={11} strokeWidth={3} />
                            </span>
                          )}
                        </div>
                        <span>{c.name}</span>
                      </button>
                    );
                  })}
                  {!visible.length && (
                    <div className="empty-search">
                      <Search size={27} />
                      <strong>검색 결과가 없어요</strong>
                      <p>다른 이름이나 포지션으로 찾아보세요.</p>
                      <button
                        onClick={() => {
                          setQuery("");
                          setRoleFilter("ALL");
                          setOnlySuggested(false);
                        }}
                      >
                        필터 초기화
                      </button>
                    </div>
                  )}
                </div>
                {selected && <ChampionBrief champion={selected} />}
                <div className="selection-bar">
                  <div className="selection-preview">
                    {selected ? (
                      <>
                        <Portrait champion={selected} />
                        <div>
                          <strong>{selected.name}</strong>
                          {turn.action === "pick" ? (
                            <label>
                              <select
                                aria-label="선택 챔피언 포지션"
                                value={selectedRole}
                                onChange={(e) =>
                                  setSelectedRole(e.target.value as Role)
                                }
                              >
                                {ROLES.filter(
                                  (r) => !occupiedRoles.includes(r),
                                ).map((r) => (
                                  <option key={r} value={r}>
                                    {ROLE_NAMES[r]}
                                  </option>
                                ))}
                              </select>
                              <ChevronDown size={12} />
                            </label>
                          ) : (
                            <span>상대의 선택지에서 제외</span>
                          )}
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="preview-placeholder">
                          {turn.action === "ban" ? (
                            <ShieldBan size={18} />
                          ) : (
                            <Swords size={18} />
                          )}
                        </div>
                        <div>
                          <strong>어떤 챔피언을 선택할까요?</strong>
                          <span>챔피언을 고른 뒤 확정해 주세요</span>
                        </div>
                      </>
                    )}
                  </div>
                  <button
                    className={`confirm-button ${turn.action}`}
                    onClick={confirm}
                    disabled={!selected}
                  >
                    {turn.action === "ban" ? "밴 확정" : "픽 확정"}
                    <ArrowRight size={15} />
                  </button>
                </div>
              </section>
            )}
            {!complete && (
              <section className="recommendation-section">
                <div className="recommendation-heading">
                  <div>
                    <Sparkles size={17} />
                    <h3>
                      {enemyTurn
                        ? turn.action === "ban"
                          ? "상대가 밴할 만한 챔피언"
                          : "상대가 고를 만한 챔피언"
                        : turn.action === "ban"
                          ? "밴, 이런 선택은 어때요?"
                          : "다음 픽, 이런 선택은 어때요?"}
                    </h3>
                  </div>
                  <span>
                    {turn.action === "pick"
                      ? `${ROLE_NAMES[targetRole]} 추천`
                      : "조합 기반 후보"}
                  </span>
                </div>
                <div className="recommendation-cards">
                  {recommendations.map((r, i) => (
                    <button
                      key={r.champion.id}
                      className={`recommendation-card ${selectedId === r.champion.id ? "is-selected" : ""}`}
                      onClick={() =>
                        selectChampion(
                          r.champion,
                          turn.action === "pick" ? targetRole : undefined,
                        )
                      }
                      aria-label={`${r.champion.name} 추천 선택`}
                    >
                      <div className="recommendation-card-top">
                        <Portrait champion={r.champion} />
                        <div>
                          <span className="recommendation-category">
                            {r.reasons[0].label}
                          </span>
                          <strong>{r.champion.name}</strong>
                        </div>
                        <span className="recommendation-rank">0{i + 1}</span>
                      </div>
                      <p>{r.reasons[0].text}</p>
                      {r.reasons.slice(1).map((reason) => (
                        <p className="second-reason" key={reason.label}>
                          <b>{reason.label}</b>
                          {reason.text}
                        </p>
                      ))}
                      {r.risks.map((risk) => (
                        <p className="card-risk" key={risk.name}>
                          <b>상대 {risk.name} 주의</b>
                          {risk.text}
                        </p>
                      ))}
                      <RecommendationProfile champion={r.champion} />
                      <span className="recommendation-bottom">
                        {r.champion.roles
                          .map((role) => ROLE_NAMES[role])
                          .join(" · ")}
                        <ArrowUpRight size={13} />
                      </span>
                    </button>
                  ))}
                </div>
                {moreCandidates.length > 0 && (
                  <div className="more-candidates" aria-label="다른 후보">
                    <h4>다른 후보</h4>
                    <ul>
                      {moreCandidates.map((r) => (
                        <li key={r.champion.id}>
                          <button
                            className={
                              selectedId === r.champion.id ? "is-selected" : ""
                            }
                            onClick={() =>
                              selectChampion(
                                r.champion,
                                turn.action === "pick" ? targetRole : undefined,
                              )
                            }
                            aria-label={`${r.champion.name} 후보 선택`}
                          >
                            <Portrait champion={r.champion} />
                            <span>
                              <strong>
                                {r.champion.name}
                                <small>{r.reasons[0].label}</small>
                              </strong>
                              <em>{r.reasons[0].text}</em>
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                <p className="recommendation-note">
                  <Info size={11} />
                  스킬 상호작용·포지션을 기준으로 한 참고 추천입니다. 실시간
                  승률 순위가 아니에요.
                </p>
              </section>
            )}
            {!complete && (
              <CounterBoard
                draft={draft}
                turn={turn}
                used={used}
                selectedId={selectedId}
                onSelect={(c) => selectChampion(c)}
              />
            )}
          </div>
          <TeamPanel
            team="red"
            draft={draft}
            mine={settings.myTeam === "red"}
            onInspect={inspect}
            onRole={(i, r) => setDraft((d) => changeRole(d, i, r))}
          />
        </div>
        <div className="bottom-guide">
          <span>
            <BookOpen size={15} />
            선택한 챔피언을 클릭하면 <strong>상대법과 스킬 정보</strong>를
            확인할 수 있어요.
          </span>
          <button onClick={() => setInfoModal("guide")}>
            처음이신가요? 사용 가이드 <ArrowUpRight size={13} />
          </button>
        </div>
      </main>
      <footer className="site-footer">
        <div>
          <span className="footer-brand">
            DRAFT LAB<span>.</span>
          </span>
          <span>좋은 게임은, 좋은 선택에서.</span>
        </div>
        <p>
          Riot Games의 공식 서비스가 아닙니다. 챔피언 및 이미지 © Riot Games.
        </p>
        <button onClick={() => setInfoModal("sources")}>
          데이터 및 출처 <ArrowUpRight size={12} />
        </button>
      </footer>
      {report && (
        <MatchupModal
          key={report.id}
          id={report.id}
          team={report.team}
          draft={draft}
          onClose={() => setReport(null)}
        />
      )}
      {infoModal === "reset" && (
        <Modal
          title="드래프트 초기화"
          onClose={() => setInfoModal(null)}
          className="small-modal"
        >
          <div className="dialog-symbol">
            <RotateCcw size={25} />
          </div>
          <h2>새로운 드래프트를 시작할까요?</h2>
          <p>현재 밴픽과 저장된 진행 상태가 초기화돼요.</p>
          <div className="dialog-actions">
            <button
              className="secondary-button"
              onClick={() => setInfoModal(null)}
            >
              이어서 진행
            </button>
            <button
              className="primary-button"
              onClick={() => {
                setDraft({ selections: [] });
                setSelectedId(null);
                setQuery("");
                setRoleFilter("ALL");
                setInfoModal(null);
              }}
            >
              초기화하기
              <ArrowRight size={15} />
            </button>
          </div>
        </Modal>
      )}
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
      {infoModal === "share" && (
        <Modal
          title="밴픽 링크"
          onClose={() => setInfoModal(null)}
          className="small-modal"
        >
          <h2>아래 주소를 복사해 보내세요</h2>
          <p>이 주소를 열면 같은 밴픽이 그대로 보여요.</p>
          <input
            className="share-input"
            aria-label="밴픽 링크"
            readOnly
            value={shareUrl}
            onFocus={(e) => e.target.select()}
          />
        </Modal>
      )}
      {infoModal === "records" && (
        <Modal title="지난 밴픽" onClose={() => setInfoModal(null)}>
          <h2>지난 밴픽 기록</h2>
          <p className="modal-lead">
            완료한 밴픽은 이 브라우저에 최근 20개까지 자동으로 남아요. 열면
            현재 화면의 밴픽이 그 기록으로 바뀌어요.
          </p>
          {records.length ? (
            <ul className="record-list">
              {records.map((record) => {
                const saved = decodeDraft(record.code, champions);
                if (!saved) return null;
                return (
                  <li key={record.code}>
                    <time>
                      {new Date(record.savedAt).toLocaleString("ko-KR", {
                        month: "long",
                        day: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </time>
                    <div className="record-teams">
                      {(["blue", "red"] as Team[]).map((team) => (
                        <div key={team} className={team}>
                          {teamSelections(saved, team, "pick").map((p) => (
                            <Portrait
                              key={p.championId}
                              champion={championMap.get(p.championId)!}
                            />
                          ))}
                        </div>
                      ))}
                    </div>
                    <div className="record-actions">
                      <button onClick={() => openRecord(record)}>열기</button>
                      <button
                        aria-label="기록 삭제"
                        onClick={() =>
                          setRecords((list) =>
                            list.filter((r) => r !== record),
                          )
                        }
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="record-empty">
              아직 기록이 없어요. 20턴을 모두 마치면 여기에 남아요.
            </p>
          )}
        </Modal>
      )}
      {infoModal === "guide" && (
        <Modal title="사용 가이드" onClose={() => setInfoModal(null)}>
          <h2>승리할 조합을 만드는 방법</h2>
          <p className="modal-lead">
            한 화면에서 양 팀을 번갈아 조작하는 밴픽 연습 도구예요.
          </p>
          <div className="guide-steps">
            {[
              {
                title: "실제 대회처럼 밴하고 픽하세요",
                text: "1차 밴 6개 → 1차 픽 6개 → 2차 밴 4개 → 2차 픽 4개. 완료하면 양 팀이 각각 5밴·5픽을 가져요. 같은 챔피언은 다시 고를 수 없어요.",
              },
              {
                title: "세 가지 추천에서 다음 수를 찾아보세요",
                text: "상대 픽 대응, 원딜–서포터·미드–정글·탑–정글 등 스킬 연계 시너지, 빈 포지션을 함께 고려해요. 포지션 필터로 원하는 추천 역할을 지정할 수도 있어요.",
              },
              {
                title: "포지션을 조정하고 상대법을 확인하세요",
                text: "선택 전 하단에서 포지션을 지정하고, 선택 후에는 팀 카드의 포지션을 바꿀 수 있어요. 이미 채운 포지션을 고르면 두 챔피언의 역할이 교환돼요. 팀 카드의 챔피언을 클릭하면 상대법과 공식 스킬 설명이 열려요.",
              },
              {
                title: "부담 없이 여러 조합을 실험하세요",
                text: "되돌리기로 직전 선택을 취소할 수 있어요. 진행 상태는 현재 브라우저에 자동 저장돼요. 다른 기기와 실시간으로 공유하는 멀티플레이 기능은 제공하지 않아요.",
              },
              {
                title: "실전처럼 연습하고 결과를 나누세요",
                text: "턴 타이머를 켜면 턴마다 30초 제한이 생기고, 시간이 끝나면 골라 둔 챔피언(없으면 추천 1순위)이 자동 확정돼요. 피어리스 다전제를 켜면 이전 세트에서 픽한 챔피언이 다음 세트에서 잠기고, 내 팀을 지정한 뒤 ‘세트마다 진영 교대’를 켜면 세트가 바뀔 때 블루와 레드를 바꿔요. 챔피언 목록의 ‘추천만’을 누르면 추천·카운터 후보만 볼 수 있어요. 링크 복사로 밴픽을 주소 한 줄로 보낼 수 있고, 완료한 밴픽은 ‘지난 밴픽’에 남아요.",
              },
            ].map((step, i) => (
              <div key={step.title}>
                <span>0{i + 1}</span>
                <div>
                  <h3>{step.title}</h3>
                  <p>{step.text}</p>
                </div>
              </div>
            ))}
          </div>
        </Modal>
      )}
      {infoModal === "sources" && (
        <Modal title="데이터 및 출처" onClose={() => setInfoModal(null)}>
          <h2>무엇을 바탕으로 추천하나요?</h2>
          <p className="modal-lead">
            출처와 추천의 기준을 투명하게 안내합니다.
          </p>
          <div className="source-block">
            <h3>
              <Layers3 size={17} />
              챔피언 · 이미지 · 스킬 설명
            </h3>
            <p>
              Riot Games Data Dragon {rawData.version}의 한국어 데이터와 기본
              초상화를 사용해요. Riot Data Dragon의 고정 버전에서 가져와
              사이트에 함께 저장했어요. 최신 패치 자동 동기화는 하지 않아요.
            </p>
            <a
              href="https://developer.riotgames.com/docs/lol#data-dragon"
              target="_blank"
              rel="noreferrer"
            >
              Riot Data Dragon 문서
              <ExternalLink size={13} />
            </a>
            <a
              href={rawData.url}
              target="_blank"
              rel="noreferrer"
            >
              원본 데이터 · 고정 버전 {rawData.version}
              <ExternalLink size={13} />
            </a>
          </div>
          <div className="source-block">
            <h3>
              <Sparkles size={17} />
              추천과 상대법
            </h3>
            <p>
              사전에 작성한 스킬 연계 규칙과 포지션 정보로 추천해요. 전용
              상호작용이 있으면 우선하고, 없으면 포지션과 조합 보완을 기준으로
              후보를 보여줘요. 모든 챔피언에 기본 상대법(핵심 스킬·라인전·교전)과
              카운터 후보를 직접 작성해 두었고, 챔피언 리포트에서 확인할 수
              있어요.
            </p>
            <p>
              실시간 승률 데이터가 아니고, 외부 사이트의 게시글을 옮겨 온
              것도 아니에요. 카운터와 시너지 후보 일부는 LOL.PS의 상성·듀오
              목록(2026년 12월, 16.24 패치)을 참고해 골랐고, 이유와 상대법은
              스킬 구조를 바탕으로 직접 썼어요. 승률 수치는 싣지 않아요. 최신
              통계는 챔피언 리포트의 외부 링크에서 확인해 주세요.
            </p>
          </div>
          <p className="source-note">
            DRAFT LAB은 Riot Games에서 보증하거나 승인한 서비스가 아닙니다.
            League of Legends 및 관련 자산은 Riot Games의 상표 또는
            등록상표입니다.
          </p>
        </Modal>
      )}
    </div>
  );
}
