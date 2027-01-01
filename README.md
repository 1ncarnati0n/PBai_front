# PBai_front

PBai의 프론트엔드입니다. PBai는 국내 트랙과 미국 트랙을 한 포트폴리오로 보고, 투자 에이전트와 함께 판단하는 읽기 전용 도구입니다.

- **이 저장소:** Svelte 5 SPA. 작업공간, 차트, 포트폴리오 구성, 퀀트 화면 같은 UI · UX만 맡습니다. 금융 계산은 하지 않습니다.
- **백엔드:** [PBai_backEnd](https://github.com/1ncarnati0n/PBai_backEnd). 계산 · 증권사 연동 · 에이전트 · 저장을 맡습니다. 전체 설계는 그 저장소의 [ARCHITECTURE.md](https://github.com/1ncarnati0n/PBai_backEnd/blob/main/ARCHITECTURE.md)에 있습니다.
- **두 저장소의 연결:** `contracts/openapi.json` 하나뿐입니다. 백엔드가 만든 계약의 복사본이고, 여기서 TypeScript 타입을 생성합니다.

지금 동작하는 것:

- 서버 연결 화면, dockview 작업공간, 레이아웃을 백엔드에 저장하고 복원하기
- **관심종목:** 종목 검색, 현재가와 등락
- **보유 목록:** 관심종목 패널 위쪽의 "보유". 종목 옆의 눈 아이콘을 누르거나 우클릭 메뉴에서 "숨기기"를 고르면 그 종목을 총자산 · 비중 · 목표 · 성과에서 빼고, 같은 방법으로 다시 포함합니다
- **차트:** 일봉, 이동평균, 거래량
- **보유:** 종목별, 자산별(같은 자산끼리 묶기와 집중 한도), 변화(지난 기록과 비교), 추이(날짜별 선 그래프)
- **투자 원칙:** 처음 켤 때 정합니다. 넣는 대로 위험자산 상한을 보여 줍니다
- **목표 비중:** 보유의 "목표" 보기. 자산마다 목표를 정하고, 벗어난 정도와 넣을 돈을 나눈 결과를 봅니다
- **백테스트:** 왼쪽 메뉴. 공개된 과거 자료를 내려받아 비중과 추세 규칙을 돌려 보고 단순한 대안과 견줍니다. 돌린 것은 모두 남습니다
- **전략:** 왼쪽 메뉴. 전략을 결과를 보기 전에 적고, 백테스트와 석 달 모의 운용을 거쳐 쓸지 직접 정합니다. 쓰는 전략은 되돌릴 수 있습니다
- **알림:** 위쪽 종 모양 단추. 서버가 스스로 살펴 목표 · 상한 · 집중 한도를 벗어나거나, 크게 내리거나, 자동 기록이 실패하면 알립니다. 보유의 "추이"에서 낙폭과 변동성을 봅니다
- **성과:** 보유의 "성과" 보기. 돈을 넣은 날을 반영한 수익률과, 같은 돈을 지수 ETF 하나에 넣었을 때를 견줍니다. "변화"의 나머지는 입출금 · 배당 · 비용으로 나눕니다
- **클라이언트 관리:** 유저 정보와 투자 원칙 고치기, 계좌와 거래(넣은 돈, 배당, 비용, 거래내역)
- **분류 · 가정:** 분류를 바꿔 보고 저장하기

모든 숫자는 백엔드가 계산한 문자열을 서식만 바꿔 보여 줍니다.

## 스택

- SvelteKit 3, Svelte 5, TypeScript 6
  - TS 7은 아직 쓰지 않습니다. openapi-typescript가 쓰는 TS JS API가 TS 7에는 없습니다.
- Tailwind 4, dockview-core 8.11
  - 스타일시트는 같은 버전의 `dockview` 패키지에서 가져옵니다.
- 화면 부품은 `src/lib/ui`, 색과 크기 토큰은 `src/app.css`에 있습니다. Knowns UI 무료 공개본(MIT)을 참고했습니다([고지](THIRD_PARTY_NOTICES.md)).
- 화면 밝기는 시스템 설정을 따르고, 위쪽 버튼으로 라이트나 다크를 고를 수 있습니다. 고른 값은 이 브라우저에 저장됩니다. 차트 캔버스의 색은 `src/lib/charts/colors.ts`에 따로 있습니다.
- openapi-fetch, Vitest, Playwright
- adapter-static으로 정적 SPA를 빌드합니다. 서버 렌더링은 없습니다.
- Kit 3 규칙을 따릅니다.
  - 설정은 `vite.config.ts`의 `sveltekit({...})`에 둡니다.
  - 내부 경로는 `#lib/...`(package.json `imports`)로 가져옵니다.

## 준비

pnpm 10.14 이상과, pnpm을 띄울 Node 22 이상이 필요합니다. 개발 서버 · 시험 · 빌드는 `pnpm install`이 이 저장소용으로 받는 Node 26에서 돕니다(`package.json`의 `devEngines`). `nvm use`는 필요 없고, 버전은 `pnpm update node`로 올립니다.

e2e를 돌리려면 백엔드 저장소를 **같은 부모 폴더에 나란히** 클론합니다.

```text
xDev/
  PBai_backEnd/
  PBai_front/
```

다른 위치에 있으면 `PBAI_BACKEND_DIR=/경로/PBai_backEnd`로 알려 줍니다.

```bash
pnpm install
pnpm exec playwright install chromium     # WSL은 이어서: pnpm exec playwright install-deps chromium
```

## 실행

```bash
pnpm dev                                   # 백엔드와 화면을 함께 띄웁니다: http://127.0.0.1:5173
```

백엔드(`127.0.0.1:8780`)가 이미 떠 있으면 그것을 쓰고, 없으면 함께 띄웁니다. 백엔드가 답할 때까지 기다렸다가 화면을 켭니다. `deno task dev`로 켜도 같습니다. 화면만 띄우려면 `pnpm exec vite dev`입니다.

처음 열면 연결 화면이 나옵니다. 서버 주소는 그대로 두고 백엔드의 `PBAI_API_TOKEN`을 넣습니다. 한 번 넣으면 다음부터는 바로 열립니다. 연결 정보는 이 브라우저의 `localStorage`에만 저장됩니다. 빌드에 서버 주소를 넣지 않기 때문에, 같은 빌드로 Mac · WSL · 상시 서버 어디에나 붙습니다.

실계좌(LIVE) 서버에는 `main`에서 띄운 화면만 연결됩니다. 다른 브랜치에서 `pnpm dev`를 하면 백엔드도 모의 자료로 뜹니다. 실계좌 서버가 이미 떠 있으면 먼저 끕니다. 브랜치는 `pnpm dev`나 빌드를 시작할 때 한 번 읽으므로, 브랜치를 바꾸면 다시 띄웁니다.

화면과 `/api`는 한 주소(:5173)에서 나옵니다. 두 번째 포트를 막는 내장 브라우저에서도 연결됩니다. 실제 배포처럼 출처가 다른 조건은 `pnpm e2e`가 확인합니다.

## 명령

| 명령 | 하는 일 |
|---|---|
| `pnpm dev` | 백엔드와 화면을 이 컴퓨터의 :5173에 띄웁니다. 두 저장소가 모두 `main`이면 `.env`대로(실계좌와 실제 AI), 하나라도 다른 브랜치면 MOCK입니다. `PBAI_SOURCE=mock pnpm dev`는 늘 MOCK입니다. 백엔드 위치가 다르면 `PBAI_BACKEND_DIR`로 알려 줍니다 |
| `pnpm dev:remote` | 테일스케일의 다른 기기에서 볼 때. `pnpm dev`와 같되 `http://<테일스케일 IP>:4400`에 띄웁니다. 둘 가운데 하나만 켤 수 있습니다 |
| `pnpm sync:api` | 백엔드의 `contracts/openapi.json`을 복사하고 TS 타입을 다시 만듭니다 |
| `pnpm gen:api` | 이 저장소의 계약 복사본으로 TS 타입을 다시 만듭니다 |
| `pnpm check` | svelte-check(경고도 실패로 침) |
| `pnpm test` | Vitest |
| `pnpm build` | `build/`에 정적 SPA |
| `pnpm preview` | 빌드 결과를 :4173에서 엽니다 |
| `pnpm e2e` | 빌드 결과와 임시 DB를 쓰는 백엔드로 Playwright를 돌립니다. 먼저 `pnpm build`를 합니다 |
| `pnpm verify` | 타입 생성물 확인, check, test, build, e2e |

백엔드 API가 바뀌면 `pnpm sync:api`를 돌리고 `contracts/openapi.json`과 `src/lib/api/schema.d.ts`를 함께 커밋합니다.
