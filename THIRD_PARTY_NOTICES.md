# 외부 코드 고지

## Knowns UI

`src/app.css`의 색 · 크기 토큰과 `src/lib/ui/`의 부품(카드, 배지, 세그먼트 버튼, 지표 카드)은 [Knowns UI](https://github.com/knowns-dev/knowns-ui) 무료 공개본의 구조와 값을 참고해 Svelte로 다시 썼습니다. Pro 항목, 로고, 이미지는 쓰지 않습니다.

```text
MIT License

Copyright (c) 2026 Knowns Lab

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

---

Trademarks and third-party logos

Third-party names and logos in registry/knowns/lib/knowns/icons are trademarks
of their owners. They are not licensed under MIT and are included only to
identify those products. The model and tool logos may not be used for commercial
purposes or to suggest endorsement. The sign-in provider marks may be used, in
commercial apps too, only to identify the provider (for example on a sign-in
button) and only by following that provider's brand guidelines.

Each logo's source and terms are listed in
registry/knowns/lib/knowns/icons/LICENSES.md.
```

## 기업 및 ETF 아이콘

`static/logos/`에 각 기업과 운용사의 공식 사이트 아이콘을 원본 형식으로 보관합니다. 관심종목과 검색 결과에서 기업 또는 ETF 운용사를 식별하기 위한 표시이며 각 상표는 해당 권리자에게 귀속됩니다.

| 파일 | 원본 |
| --- | --- |
| `samsung.png` | [삼성전자](https://www.samsung.com/etc.clientlibs/samsung/clientlibs/consumer/global/clientlib-common/resources/images/logo-square-letter.png) |
| `apple.png` | [Apple](https://www.apple.com/apple-touch-icon.png) |
| `sk-hynix.png` | [SK하이닉스](https://skhynix-prd-data.s3.ap-northeast-2.amazonaws.com/wp-content/uploads/2024/12/ico_favi-150x150.png) |
| `naver.png` | [NAVER](https://s.pstatic.net/static/www/nFavicon96.png) |
| `microsoft.ico` | [Microsoft](https://www.microsoft.com/favicon.ico?v2) |
| `nvidia.ico` | [NVIDIA](https://www.nvidia.com/favicon.ico) |
| `mirae-asset.ico` | [미래에셋자산운용](https://investments.miraeasset.com/favicon.ico) |
| `samsung-etf.png` | [Samsung ETF](https://www.samsungetfhk.com/img/favicon.ico) |
| `vanguard.ico` | [Vanguard](https://investor.vanguard.com/corporate-portal/assets/favicon.ico) |
| `ishares.ico` | [iShares](https://www.ishares.com/favicon.ico) |
| `ssga.gif` | [State Street](https://www.ssga.com/favicon.ico) |
| `invesco.png` | [Invesco](https://www.invesco.com/etc.clientlibs/invesco/clientlibs/main/resources/images/apple-touch-icon.png) |
