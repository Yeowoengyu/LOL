// Riot Data Dragon의 고정 버전에서 한국어 챔피언 데이터와 초상화를 받아 저장합니다.
// API 키가 필요 없습니다. 사용법:
//   npm run sync:data                  (아래 VERSION 사용)
//   npm run sync:data -- 16.24.1       (버전 지정)
//   npm run sync:data -- --refresh-images   (초상화를 모두 다시 받기)
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const VERSION = args.find((a) => /^\d+\.\d+\.\d+$/.test(a)) ?? "16.24.1";
const REFRESH_IMAGES = args.includes("--refresh-images");
const CDN = "https://ddragon.leagueoflegends.com";
const BASE = `${CDN}/cdn/${VERSION}`;

// 편집한 참고 포지션입니다. 새 챔피언이 나오면 여기에 추가해야 합니다.
const ROLES = {
  TOP: "Aatrox Ambessa Aurora Camille Chogath Darius DrMundo Fiora Gangplank Garen Gnar Gragas Gwen Heimerdinger Illaoi Irelia Jax Jayce Kayle Kennen Kled KSante Malphite Mordekaiser Nasus Olaf Ornn Pantheon Poppy Quinn Renekton Riven Rumble Sett Shen Singed Sion TahmKench Teemo Trundle Tryndamere Urgot Vayne Vladimir Volibear Warwick Yasuo Yone Yorick Zaahen",
  JUNGLE:
    "Amumu Belveth Brand Briar Diana Ekko Elise Evelynn Fiddlesticks Gragas Graves Gwen Hecarim Ivern JarvanIV Jax Karthus Kayn Khazix Kindred LeeSin Lillia Maokai MasterYi MonkeyKing Morgana Naafiri Nidalee Nocturne Nunu Pantheon Poppy Rammus RekSai Rengar Sejuani Shaco Shyvana Skarner Taliyah Talon Trundle Udyr Vi Viego Volibear Warwick XinZhao Zac Zaahen",
  MID: "Ahri Akali Akshan Anivia Annie AurelionSol Aurora Azir Brand Cassiopeia Corki Diana Ekko Fizz Galio Heimerdinger Hwei Irelia Jayce Kassadin Katarina Kennen Leblanc Lissandra Locke Lux Malzahar Mel Naafiri Neeko Orianna Pantheon Qiyana Ryze Smolder Swain Sylas Syndra Taliyah Talon Tristana TwistedFate Veigar Velkoz Vex Viktor Vladimir Xerath Yasuo Yone Zed Ziggs Zilean Zoe",
  ADC: "Aphelios Ashe Caitlyn Corki Draven Ezreal Jhin Jinx Kaisa Kalista KogMaw Lucian MissFortune Nilah Samira Senna Sivir Smolder Tristana Twitch Varus Vayne Xayah Yasuo Yunara Zeri Ziggs",
  SUPPORT:
    "Alistar Bard Blitzcrank Brand Braum Galio Heimerdinger Janna Karma Leona Lulu Lux Maokai Milio Morgana Nami Nautilus Neeko Pantheon Poppy Pyke Rakan Rell Renata Senna Seraphine Shaco Sona Soraka Swain TahmKench Taric Thresh Velkoz Xerath Yuumi Zilean Zyra",
};
const PRIMARY = {
  Yasuo: "MID", Akali: "MID", Aurora: "MID", Yone: "MID", Vayne: "ADC",
  Senna: "SUPPORT", Brand: "SUPPORT", Swain: "MID", Gragas: "JUNGLE",
  Diana: "JUNGLE", Ekko: "JUNGLE", Gwen: "TOP", Corki: "ADC",
  Smolder: "ADC", Ziggs: "MID",
};
const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

async function fetchBytes(file) {
  const response = await fetch(`${BASE}/${file}`, {
    signal: AbortSignal.timeout(45_000),
  });
  if (!response.ok) throw new Error(`${response.status} ${BASE}/${file}`);
  return Buffer.from(await response.arrayBuffer());
}

// 태그를 공백으로 바꾸고 HTML 엔티티를 풉니다 (이전 Python 스크립트와 같은 규칙).
function clean(text) {
  return text
    .replace(/<[^>]+>/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&(\w+);/g, (m, name) => ENTITIES[name] ?? m)
    .trim();
}

const data = JSON.parse(
  (await fetchBytes("data/ko_KR/championFull.json")).toString("utf8"),
);
const roleSets = Object.entries(ROLES).map(([role, ids]) => [
  role,
  new Set(ids.split(" ")),
]);
const missing = [];
const champions = Object.values(data.data).map((c) => {
  const roles = roleSets.filter(([, ids]) => ids.has(c.id)).map(([r]) => r);
  if (!roles.length) missing.push(`${c.id}(${c.name})`);
  if (PRIMARY[c.id])
    roles.sort((a, b) => Number(a !== PRIMARY[c.id]) - Number(b !== PRIMARY[c.id]));
  return {
    id: c.id,
    key: c.key,
    name: c.name,
    title: c.title,
    tags: c.tags,
    roles,
    blurb: clean(c.blurb),
    spells: c.spells.map((s) => ({
      name: s.name,
      description: clean(s.description),
    })),
    passive: {
      name: c.passive.name,
      description: clean(c.passive.description),
    },
  };
});
if (missing.length)
  throw new Error(
    `포지션이 지정되지 않은 챔피언: ${missing.join(", ")}. ROLES에 추가한 뒤 다시 실행하세요.`,
  );

const target = path.join(ROOT, "public/champions");
await fs.mkdir(target, { recursive: true });
let downloaded = 0;
const queue = [...champions];
await Promise.all(
  Array.from({ length: 8 }, async () => {
    for (let c = queue.pop(); c; c = queue.pop()) {
      const file = path.join(target, `${c.id}.png`);
      const exists = await fs.access(file).then(
        () => true,
        () => false,
      );
      if (exists && !REFRESH_IMAGES) continue;
      const content = await fetchBytes(`img/champion/${c.id}.png`);
      if (!content.subarray(0, 8).equals(Buffer.from("\x89PNG\r\n\x1a\n", "latin1")))
        throw new Error(`Invalid PNG: ${c.id}`);
      await fs.writeFile(file, content);
      downloaded += 1;
    }
  }),
);

// 이전 스크립트와 같은 순서(이름의 코드 포인트 순)를 유지합니다.
champions.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
const output = {
  version: data.version,
  source: "Riot Games Data Dragon",
  url: `${BASE}/data/ko_KR/championFull.json`,
  champions,
};
await fs.writeFile(
  path.join(ROOT, "src/data/champions.json"),
  // tags·roles 같은 짧은 문자열 배열은 한 줄로 적어 기존 파일 형식을 유지합니다.
  JSON.stringify(output, null, 2).replace(
    /"(tags|roles)": \[([^\]]*)\]/g,
    (_, key, body) => `"${key}": [${body.trim().replace(/\s*\n\s*/g, " ")}]`,
  ) + "\n",
);
console.log(
  `Cached ${champions.length} champions (Data Dragon ${data.version}), ${downloaded} portraits downloaded.`,
);
