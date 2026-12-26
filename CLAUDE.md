# PBai_front

PBai의 Svelte SPA다. UI · UX만 맡고 금융 계산은 하지 않는다. 백엔드는 [PBai_backEnd](https://github.com/1ncarnati0n/PBai_backEnd)이고, 같은 부모 폴더에 나란히 클론한다(`../PBai_backEnd`).

- 시작 전에 백엔드 저장소의 `docs/history.md`(지금 상태, 결정, 함정, 다음 할 일)와 `ARCHITECTURE.md` §4를 읽는다.
- 응답과 문서는 한국어로 쓴다.
- API 타입은 `contracts/openapi.json`에서 만든다. 백엔드가 바뀌면 `pnpm sync:api`를 돌린다. 백엔드 폴더 위치가 다르면 `PBAI_BACKEND_DIR`로 알려 준다.
- SvelteKit 3 규칙을 따른다. 설정은 `vite.config.ts`에 두고, 내부 import는 `#lib/...`이며 `.ts`는 확장자까지 적는다. TypeScript는 6.x를 유지한다.
- 커밋과 push는 요청받았을 때만 한다. 끝났다고 말하기 전에 `pnpm verify`를 돌리고, e2e 스크린샷(`test-results/workspace.png`)을 직접 열어 본다.

## 브랜치 (2026-12-26 결정)

개발 브랜치(`feat/...` · `fix/...`) → `stage` → `main`. 두 저장소가 같다. `stage`는 전의 `rev`다. 커밋과 push를 요청받았을 때 이 순서를 따른다.

- **개발 브랜치:** `stage`에서 따고 작업 하나만 담는다. `pnpm verify`를 통과하면 PR 없이 `stage`에 바로 push하고, 개발 브랜치는 지운다.
- **`stage`:** 모의 자료로 며칠 써 보는 버전이다. 1~2주 안에 `main`으로 보낸다.
- **`main`:** 믿고 쓰는 버전이다. 실계좌(LIVE)에는 이것만 연결한다. 사용자가 요청하면 `stage`에서 PR을 만들고 merge commit으로 합친다. squash하면 두 브랜치의 기록이 갈라진다.
- `stage`와 `main`에서 바로 고치거나 커밋하지 않는다. 작은 설정도 개발 브랜치에서 고친다.
- **급한 버그:** `main`에서 `fix/...`를 따서 `main`으로 PR을 만들고, 합친 뒤 곧바로 `stage`에도 합친다.
- **API가 바뀔 때:** PBai_backEnd와 짝으로 올린다. 필드를 더할 때는 백엔드를 먼저, 지우거나 이름을 바꿀 때는 프론트를 먼저 올린다. `main`으로 가는 PR도 같은 때에 만든다.
