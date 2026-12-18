# DRAFT LAB

리그 오브 레전드 토너먼트 밴픽을 연습하고 조합 시너지·스킬 상호작용을 확인하는 한국어 웹사이트입니다. React, TypeScript, Vite로 만들었으며 별도 API 키나 데이터베이스가 필요하지 않습니다.

## 시작하기

Node.js 22.12 이상(이 환경에서는 24.19로 검증)을 사용합니다.

```bash
cd /workspace/LOL
npm ci
npm run dev
```

배포 파일은 `npm run build`로 생성되는 `dist/`입니다. 정적 호스팅 서비스에서 제공할 수 있습니다. `npm run preview`로 빌드 결과를 확인할 수 있습니다.

## GitHub Pages 공개 배포

`.github/workflows/deploy-pages.yml`은 `Main` 브랜치 푸시 또는 Actions의 수동 실행으로 단위 테스트와 빌드를 수행한 뒤 GitHub Pages에 배포합니다. 저장소의 **Settings → Pages → Build and deployment → Source**를 **GitHub Actions**로 설정해야 합니다. GitHub 요금제와 저장소 공개 여부에 따라 Pages 사용 가능 여부가 다릅니다.

이 저장소의 프로젝트 경로 `/LOL/`에 맞춰 빌드하며, 챔피언 이미지에도 Vite의 기본 경로를 적용합니다. 루트 경로를 사용하는 다른 호스팅 서비스에서는 기본 `npm run build`를 사용하세요. 저장소 이름을 바꾸거나 사용자 지정 도메인을 연결하면 워크플로의 `--base`도 해당 경로에 맞춰 수정하세요.

배포 성공 여부와 실제 공개 주소는 GitHub Actions의 `deploy` 작업과 Pages 설정에서 확인하세요. 클라우드 개발 환경의 설정 저장·게시 또는 로컬 미리보기 실행만으로 홈페이지가 공개되지는 않습니다.

배포 경로를 내부에서 검증하려면 다음 명령을 사용합니다. 미리보기 서버는 공개 호스팅이 아닙니다.

```bash
npm run build -- --base=/LOL/
npm run preview -- --base=/LOL/ --port 4174 --strictPort
```

이 클라우드 환경에서 npm 기본 캐시 경로를 쓸 수 없다면 `npm --cache /workspace/.npm-cache ci`를 사용하세요.

## 설치 없이 열 수 있는 홈페이지 파일

```bash
npm run export:html
npm run test:html
```

`artifacts/draft-lab.html`은 챔피언 173명의 이미지, 한국어 글꼴, 스크립트와 추천 데이터를 모두 포함한 단일 HTML 파일입니다. 파일을 내려받아 Chrome 또는 Edge에서 열면 서버나 인터넷 연결 없이 밴픽을 진행할 수 있습니다. 외부 분석 링크를 누를 때는 인터넷이 필요합니다. 브라우저 설정에 따라 파일의 진행 상태 저장이 제한될 수 있습니다.

`test:html`은 내보낸 HTML 하나만 로컬 HTTP로 제공하고, 다른 네트워크 요청을 차단한 상태에서 20턴 밴픽·대응 추천·상대법·저장 복원·모바일 화면을 검증합니다. 검증 브라우저의 관리 정책이 `file://` 접근을 차단하므로 파일 직접 열기와 해당 환경의 파일별 저장 동작은 별도로 검증하지 못했습니다. 결과 화면은 `artifacts/homepage.png`와 `artifacts/homepage-mobile.png`에 저장됩니다. 이 HTML 내보내기는 공개 호스팅 배포와는 별개입니다.

## 제공 기능

- 실제 토너먼트 순서의 총 20턴 드래프트: 양 팀 각각 5밴·5픽
- 같은 챔피언 중복 밴·픽 방지, 되돌리기, 초기화
- 한국어 이름, 영문 ID, 초성 검색과 포지션 필터
- 한 번에 3명의 챔피언 추천 및 이유: 상대 픽 대응, 원딜–서포터·미드–정글·탑–정글과 한타 연계 시너지(`src/data/synergies.ts` 포함 150쌍 이상), 포지션·탱커 보완
- 밴픽 화면의 카운터 보드: 픽 차례에는 상대 픽의 카운터 후보, 밴 차례에는 우리 픽을 노리는 챔피언을 보여주고 눌러서 바로 선택
- 포지션 선택 및 같은 팀 내 역할 교환
- 선택한 챔피언별 상대 픽 전환, 173명 전원의 기본 상대법(핵심 스킬·라인전·교전), 카운터 후보와 조심할 상대, 한국어 공식 스킬 설명
- 추천 카드 상세: 모든 추천 이유, 상대 픽에게 약한 경우의 주의, 강한 시점·강점·약점, 조합에 더하는 요소, 추가 후보 목록
- 챔피언 리포트: 173명 전원의 운영 프로필(`src/data/profiles.ts`), 경기 흐름, 대응 방향(방어 유형·치유 감소·시야 등), 아군과의 연계, 상대 팀 전체 요약 탭
- 밴픽 진행 중 팀 패널의 현재 조합 분석(첫 픽부터 피해 비율·군중 제어·진입·탱커 수, 3픽부터 강점·주의점)
- 완료한 두 팀의 조합 연계 요약과 조합 분석(물리·마법 비율, 군중 제어, 진입 수단, 전방 탱커, 강점·주의점). 분류는 `src/lib/composition.ts`에 직접 정리한 참고 기준
- 브라우저 localStorage 진행 저장 및 잘못된 저장 데이터 검증
- 반응형 화면, 키보드 조작과 대화상자 포커스 관리

추천은 `src/data/strategy.ts`(세부 상대법)와 `src/data/guides.ts`(전 챔피언 기본 상대법·카운터 후보)에 작성된 연계·대응 규칙과 `src/lib/recommend.ts`의 점수 규칙으로 계산합니다. 승률 통계, 현재 티어 순위, 생성형 AI 응답이 아닙니다. 포지션 역시 편집한 참고 분류이며 여러 역할을 직접 지정할 수 있습니다. 숙련도·라인 상황·현재 패치에 따른 통계 상성을 보장하지 않습니다.

세부 상대법이 없는 조합은 상대 챔피언의 기본 상대법으로 채웁니다. 카운터 후보는 통계 순위가 아니라 스킬 상호작용 기준입니다. OP.GG와 LOL.PS는 사용자가 직접 추가 분석을 확인하는 외부 링크입니다. 해당 사이트의 콘텐츠를 수집하거나 사이트의 분석을 인용한 것처럼 표시하지 않습니다.

현재는 한 브라우저에서 양 팀을 조작합니다. 온라인 방 생성, 기기 간 공유, 실시간 멀티플레이는 구현하지 않았습니다.

## 데이터와 이미지

현재 포함된 Riot Data Dragon 버전은 **16.24.1**이며, 한국어 챔피언 173명의 기본 초상화·패시브·QWER 설명을 제공합니다. 이미지와 글꼴을 로컬로 제공하므로 실행 중 외부 CDN 요청이 필요하지 않습니다. 실제 게임의 스킬 수치와 세부 판정은 게임 내 정보를 우선하세요.

데이터는 Riot Data Dragon CDN(`ddragon.leagueoflegends.com`)의 고정 버전에서 받아 저장소에 함께 넣었습니다. 원본 자산은 Riot Games 소유입니다. 데이터 출처와 고정 버전은 사이트의 ‘데이터 및 출처’에서도 확인할 수 있습니다.

```bash
npm run sync:data                      # 스크립트에 적힌 고정 버전
npm run sync:data -- 16.24.1           # 버전 지정
npm run sync:data -- --refresh-images  # 초상화를 모두 다시 받기
```

위 명령은 고정 버전의 데이터를 다시 생성하며, 이미 있는 초상화는 재사용합니다(Node만 있으면 되고 API 키는 필요 없습니다). 새로운 패치로 올리려면 `scripts/sync-champions.mjs`의 `VERSION`과 챔피언별 포지션(`ROLES`)을 고치고, 스킬이 바뀐 챔피언의 상대법·시너지 문구를 함께 검토한 뒤 테스트하세요. 포지션이 없는 새 챔피언이 있으면 스크립트가 파일을 쓰지 않고 멈춥니다. 새 패치가 자동 적용되지는 않습니다.

글꼴은 `@fontsource-variable/noto-sans-kr` 패키지의 Noto Sans KR(SIL Open Font License)을 사용합니다. 아이콘은 lucide-react(ISC)입니다. League of Legends 및 관련 자산은 Riot Games의 상표 또는 등록상표이며 이 프로젝트는 Riot Games의 공식 서비스가 아닙니다.

## 검증

```bash
npm test
npm run build
```

단위 테스트는 순서·중복·종료 조건·포지션 교환·저장 복원·검색·4방향 시너지·대응 추천·전략 데이터 무결성(전 챔피언 상대법 보유, 카운터 중복·상호 모순 없음)을 검증합니다.

```bash
# 이 클라우드에는 시스템 Chromium이 설치되어 있습니다.
PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium npm run test:e2e
```

다른 환경에서는 `npx playwright install chromium`으로 브라우저를 준비한 뒤 `npm run test:e2e`를 실행하세요. E2E 테스트는 실제 20턴 진행, 상대법 대화상자, 새로고침 복원, 되돌리기·초기화, 검색·필터, 이미지, 키보드 접근성, 모바일 조작을 확인합니다. 테스트 실행 시 개발 서버가 자동 시작됩니다.

## 주요 파일

- `src/App.tsx`: 드래프트 화면, 팀 패널, 챔피언 리포트
- `src/lib/draft.ts`: 20턴 상태 전이와 저장 검증
- `src/lib/recommend.ts`: 추천 및 상대법 선택
- `src/data/strategy.ts`: 편집 가능한 시너지·세부 상대법
- `src/data/guides.ts`: 전 챔피언 기본 상대법과 카운터 후보
- `src/data/matchupTips.ts`, `matchupTipsTopJungle.ts`, `matchupTipsLanes.ts`: 모든 카운터 쌍의 조합별 세부 팁 (키: `고를 챔피언>상대 챔피언`)
- `src/data/champions.json`: 고정 버전의 한국어 챔피언 정보
- `scripts/sync-champions.mjs`: 데이터와 이미지 재생성 (`npm run sync:data`)
