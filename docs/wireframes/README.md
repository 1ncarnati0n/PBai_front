# UX 와이어프레임 생성기

프론트의 기본 틀을 정하려고 만든 시안의 생성 스크립트다. 원본은 Claude Design 캔버스 **[PBai 프론트 와이어프레임](https://claude.ai/artifact/Ry7SAqqVwYb5hTDM2WKYvr)**(소유자만 열림)이고, 이 폴더는 캔버스를 다시 만들거나 고칠 때 쓴다.

| 파일 | 하는 일 |
|---|---|
| `gen.mjs` | 1안 · 흐름 화면(회색 와이어프레임 10장)과 `project/canvas.json`을 만든다 |
| `gen2.mjs` | 2안 · 차트 터미널(다크, 6장)을 만들고 `canvas.json`에 페이지와 메모를 더한다. `gen.mjs` 다음에 돌린다 |
| `mkpreview.mjs` | `project/*.dc.html`을 일반 HTML로 바꿔 `preview/`에 둔다. 브라우저로 1440×900에서 확인할 때 쓴다 |

```bash
node gen.mjs && node gen2.mjs && node mkpreview.mjs
python3 -m http.server 8791 -d preview      # http://127.0.0.1:8791/Check.html
```

- `project/`와 `preview/`는 생성물이라 git에서 뺐다.
- 캔버스에 올릴 때는 `project/` 안의 파일을 그대로 올린다. 캔버스에서 손으로 고친 것이 있으면 생성기를 다시 돌리기 전에 캔버스에서 먼저 읽어 와 비교한다.
- 차트 모양은 그리기용 가짜 데이터다(시드 고정). 화면의 숫자는 모두 그 데이터에서 계산해 서로 맞춘다.
