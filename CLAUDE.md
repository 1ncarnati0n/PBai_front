# PBai_front

PBai의 Svelte SPA다. UI · UX만 맡고 금융 계산은 하지 않는다. 백엔드는 [PBai_backEnd](https://github.com/1ncarnati0n/PBai_backEnd)이고, 같은 부모 폴더에 나란히 클론한다(`../PBai_backEnd`).

- 시작 전에 백엔드 저장소의 `docs/history.md`(지금 상태, 결정, 함정, 다음 할 일)와 `ARCHITECTURE.md` §4를 읽는다.
- 응답과 문서는 한국어로 쓴다.
- API 타입은 `contracts/openapi.json`에서 만든다. 백엔드가 바뀌면 `pnpm sync:api`를 돌린다. 백엔드 폴더 위치가 다르면 `PBAI_BACKEND_DIR`로 알려 준다.
- SvelteKit 3 규칙을 따른다. 설정은 `vite.config.ts`에 두고, 내부 import는 `#lib/...`이며 `.ts`는 확장자까지 적는다. TypeScript는 6.x를 유지한다.
- 커밋과 push는 아래 브랜치 규칙을 따른다. `main`에는 요청받았을 때만 올린다. 끝났다고 말하기 전에 `pnpm verify`를 돌리고, e2e 스크린샷(`test-results/workspace.png`)을 직접 열어 본다.

## 브랜치 (2026-12-31 결정)

작업 브랜치 → `stage` → `main`. 실계좌(LIVE)에는 `stage`와 `main`만 연결하고, 작업 브랜치는 모의 자료(MOCK)로만 돈다. 혼자 개발하므로 PR은 만들지 않는다. 두 저장소가 같다.

- **작업 브랜치:** `stage`에서 따서 고치고 커밋한다(이름은 자유). 화면은 실계좌 서버에 연결되지 않는다. 백엔드가 `stage`에 있으면 `make dev PBAI_SOURCE=mock`으로 띄운다(`PBAI_SOURCE=mock make dev`는 `.env`가 이겨 실계좌로 뜬다). `pnpm verify`를 통과하면 `git merge --ff-only`로 `stage`에 합쳐 push하고 브랜치를 지운다. 사용자가 `stage`를 띄워 보고 있으면 그 폴더의 브랜치를 바꾸지 말고 `git worktree`로 따로 연다.
- **`stage`:** 사용자가 실계좌로 보며 검토하는 버전이다. 여기서 바로 고치지 않는다.
- **`main`:** 믿고 쓰는 버전이다. 사용자가 올리자고 할 때만 `git merge --ff-only stage`로 올린다. 여기서 바로 고치지 않는다.
- **급한 버그:** 같은 길로 고친다.
- **API가 바뀔 때:** PBai_backEnd와 짝으로 올린다. 필드를 더할 때는 백엔드를 먼저, 지우거나 이름을 바꿀 때는 프론트를 먼저 올린다. `main`에도 같은 때에 올린다.
