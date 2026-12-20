# PBai_front

PBai의 Svelte SPA다. UI · UX만 맡고 금융 계산은 하지 않는다. 백엔드는 [PBai_backEnd](https://github.com/1ncarnati0n/PBai_backEnd)이고, 같은 부모 폴더에 나란히 클론한다(`../PBai_backEnd`).

- 시작 전에 백엔드 저장소의 `docs/history.md`(지금 상태, 결정, 함정, 다음 할 일)와 `ARCHITECTURE.md` §4를 읽는다.
- 응답과 문서는 한국어로 쓴다.
- API 타입은 `contracts/openapi.json`에서 만든다. 백엔드가 바뀌면 `pnpm sync:api`를 돌린다. 백엔드 폴더 위치가 다르면 `PBAI_BACKEND_DIR`로 알려 준다.
- SvelteKit 3 규칙을 따른다. 설정은 `vite.config.ts`에 두고, 내부 import는 `#lib/...`이며 `.ts`는 확장자까지 적는다. TypeScript는 6.x를 유지한다.
- 커밋과 push는 요청받았을 때만 한다. 끝났다고 말하기 전에 `pnpm verify`를 돌리고, e2e 스크린샷(`test-results/workspace.png`)을 직접 열어 본다.
