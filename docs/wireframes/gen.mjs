// Generates the PBai wireframe canvas files under ./project
import { writeFileSync, mkdirSync } from 'node:fs';
const dir = new URL('./project/', import.meta.url).pathname;
mkdirSync(dir, { recursive: true });

const NAV = [
  ['Home', '오늘의 점검'],
  ['Research', '종목 리서치'],
  ['Inbox', '알림함', '2'],
  ['Notes', '근거 노트'],
  ['Automation', '자동화']
];

const HELMET = `<style>
body{margin:0;font-family:Inter,"Apple SD Gothic Neo","Noto Sans KR",system-ui,sans-serif;color:#1f2328;background:#fff}
a{color:#0b5cad}a:hover{color:#08417c}
.b{border:1px solid #c9d1d9;border-radius:6px;background:#f6f8fa;padding:12px;display:flex;flex-direction:column;gap:8px;min-width:0}
.ph{display:flex;align-items:center;justify-content:space-between;gap:8px;border-bottom:1px solid #d8dee4;padding-bottom:6px}
.t{font-size:13px;font-weight:600;margin:0}
.s{font-size:12px;color:#57606a;margin:0}
.n{font-size:13px;font-variant-numeric:tabular-nums;margin:0}
.ln{height:8px;border-radius:4px;background:#d8dee4}
.row{display:flex;justify-content:space-between;gap:12px;font-size:12px;font-variant-numeric:tabular-nums}
.nav a{display:flex;align-items:center;justify-content:space-between;min-height:40px;padding:0 12px;border-radius:6px;color:#1f2328;text-decoration:none;font-size:14px}
.nav a.on{background:#dbe9f9;font-weight:600}
.btn{min-height:36px;padding:0 12px;border:1px solid #8c959f;border-radius:6px;background:#fff;font:inherit;font-size:13px;color:#1f2328}
.btn.p{background:#1f2328;color:#fff;border-color:#1f2328}
.tag{font-size:11px;padding:2px 6px;border-radius:4px;background:#eaeef2;color:#424a53;white-space:nowrap}
.ann{font-size:12px;color:#0b5cad;margin:0;font-weight:600}
.warn{background:#fff4e5;border:1px solid #b35900;color:#6b3600}
.info{background:#eef5fd;border:1px solid #6e9fd6;color:#0a3f75}
.ai{border-left:0;background:#f3f0fb;border-color:#a99bd6}
.hatch{background:repeating-linear-gradient(45deg,#eaeef2 0 6px,#f6f8fa 6px 12px)}
</style>`;

const page = (title, body) => `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<title>${title}</title>
<script src="./support.js"></script>
</head>
<body>
<x-dc>
<helmet>
${HELMET}
</helmet>
${body}
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{"$preview":{"width":1440,"height":960}}'>
class Component extends DCLogic {
renderVals() {
return {};
}
}
</script>
</body>
</html>
`;

const topbar = (extra = '') => `<header style="display:flex;flex-wrap:wrap;align-items:center;gap:12px;min-height:52px;padding:0 16px;border-bottom:1px solid #c9d1d9">
<strong style="font-size:16px">PBai</strong>
<span class="tag">MOCK</span>
<span class="s">기준 2026-12-20 15:30</span>
${extra}
<div style="flex:1 1 40px"></div>
<label class="s" style="display:flex;align-items:center;gap:6px">찾기<input type="search" placeholder="화면 · 종목 찾기  ⌘K" style="width:220px;min-height:32px;border:1px solid #8c959f;border-radius:6px;padding:0 8px;font:inherit;font-size:13px"></label>
<span class="s">서버 연결됨</span>
</header>`;

const nav = (active, note = '') => `<nav class="nav" aria-label="화면" style="flex:0 0 200px;display:flex;flex-direction:column;gap:2px;padding:12px;border-right:1px solid #c9d1d9;box-sizing:border-box">
${NAV.map(([f, l, c]) => `<a href="${f}.dc.html" class="${f === active ? 'on' : ''}">${l}${c ? `<span class="tag">${c}</span>` : ''}</a>`).join('\n')}
${note}
</nav>`;

const panel = (title, inner, style = '', right = '') =>
  `<section class="b" style="${style}"><div class="ph"><h3 class="t">${title}</h3>${right}</div>${inner}</section>`;

const lines = (...w) => w.map((x) => `<div class="ln" style="width:${x}%"></div>`).join('');
const rows = (pairs) => pairs.map(([a, b]) => `<div class="row"><span>${a}</span><span>${b}</span></div>`).join('');

const dock = (inner, note = 'dockview 영역 · 이 화면의 패널을 옮기고, 나누고, 탭으로 묶을 수 있음', cols = 2) =>
  `<div style="border:2px dashed #8c959f;border-radius:8px;padding:12px;display:flex;flex-direction:column;gap:10px">
<p class="ann">${note}</p>
<div style="display:grid;grid-template-columns:repeat(${cols},minmax(0,1fr));gap:12px">${inner}</div>
</div>`;

const aside = (inner, note = '') => `<aside aria-label="근거" style="flex:1 1 300px;max-width:380px;display:flex;flex-direction:column;gap:12px;padding:16px;border-left:1px solid #c9d1d9;box-sizing:border-box">
${note}
<h2 style="margin:0;font-size:14px">근거</h2>
${inner}
</aside>`;

const shell = ({ title, active, h1, q, main, side, banner = '', navNote = '', asideNote = '', top = '' }) =>
  page(title, `<div style="min-height:960px;display:flex;flex-direction:column">
${topbar(top)}
<div style="flex:1;display:flex;flex-wrap:wrap">
${nav(active, navNote)}
<main style="flex:999 1 560px;min-width:0;display:flex;flex-direction:column;gap:12px;padding:16px;box-sizing:border-box">
<div><h1 style="margin:0;font-size:22px">${h1}</h1><p class="s" style="margin-top:4px">${q}</p></div>
${banner}
${main}
</main>
${aside(side, asideNote)}
</div>
</div>`);

// ---------- 오늘의 점검 부품 ----------
const trackCard = (partial = false) =>
  panel(
    '트랙 요약',
    `<div style="display:flex;gap:12px;flex-wrap:wrap">
<div style="flex:1 1 140px"><p class="s">총평가 ${partial ? '<span class="tag" style="background:#fff4e5;color:#6b3600">부분 합계</span>' : ''}</p><p class="n" style="font-size:20px;font-weight:600">6,500,000원</p></div>
<div style="flex:1 1 120px"><p class="s">국내 트랙</p><p class="n">3,000,000원 · 46.2%</p></div>
<div style="flex:1 1 120px"><p class="s">미국 트랙</p><p class="n">${partial ? '— · 예수금 미확인' : '3,500,000원 · 53.8%'}</p></div>
</div>`,
    '',
    '<span class="s">지금 만든 보유 패널</span>'
  );

const exposure = (hold = false) =>
  panel(
    '달러 노출',
    hold
      ? `<div class="hatch" style="height:96px;border-radius:4px;display:flex;align-items:center;justify-content:center"><p class="s" style="background:#f6f8fa;padding:2px 6px">계산 보류 · 달러 예수금이 없어 비교하지 않음</p></div>`
      : `${[['미국 직접투자', 45.7], ['+ 달러 예수금', 53.6], ['+ 원화 환노출 ETF', 70.6]]
          .map(([l, v]) => `<div style="display:flex;align-items:center;gap:8px;font-size:12px"><span style="flex:0 0 120px">${l}</span><div style="flex:1;height:14px;background:#eaeef2;border-radius:3px"><div style="width:${v}%;height:14px;background:#8c959f;border-radius:3px"></div></div><span class="n" style="flex:0 0 48px;text-align:right">${v}%</span></div>`)
          .join('')}<p class="s">막대를 누르면 오른쪽에 구성 행이 열림</p>`,
    '',
    '<span class="tag">원본</span>'
  );

const todo = panel(
  '다시 볼 일',
  `${rows([['360750 환헤지 여부 확인', '보류 중'], ['적립금 배분 재검토', '조건 미충족']])}<p class="s">지난 점검 이후 조건에 걸린 근거 노트</p>`
);

const holdings = panel(
  '보유',
  `<div class="row" style="color:#57606a"><span>종목</span><span>수량 · 평가액 · 비중</span></div>${rows([
    ['360750 · 원화 ETF', '320주 · 38,883,100원 · —'],
    ['VOO · 미국 ETF', '— · — · —'],
    ['원화 현금', '— · —']
  ])}${lines(90, 70)}`,
  'grid-column:span 2'
);

const homeSide = (extra = '') => `${extra}
${panel('선택한 원자료', `${rows([['종목', '360750'], ['수량', '320주'], ['평가액', '38,883,100원'], ['분류', '원화 환노출 ETF'], ['조회', '2026-12-20 15:30 · MOCK']])}`)}
${panel('가정 비교', `<label class="row" style="align-items:center"><span>환헤지로 가정</span><input type="checkbox"></label>${rows([['원본 노출', '70.6%'], ['가정 노출', '53.6%']])}<p class="s">가정은 저장 전까지 기본값에 반영하지 않음</p>`)}
<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn p">기록</button><button class="btn">판단 유지</button><button class="btn">점검 종료</button></div>`;

const homeMain = (opts = {}) =>
  dock(`${opts.track ?? trackCard()}${opts.exposure ?? exposure()}${opts.todo ?? todo}${holdings.replace('grid-column:span 2', 'grid-column:span 1')}`);

const status = `<div class="b" style="flex-direction:row;flex-wrap:wrap;align-items:center;gap:16px;background:#fff"><span class="n">지난 점검 12-13 이후</span><span class="tag">바뀐 수치 3</span><span class="tag">다시 볼 일 1</span><span class="tag">확인 안 한 항목 1</span></div>`;

// ---------- 파일들 ----------
const files = {};

// (가) 고정 화면
files['Main.dc.html'] = shell({
  title: '틀 비교 가 · 고정 화면',
  active: 'Home',
  h1: '오늘의 점검',
  q: '지난 점검 이후 무엇이 달라졌고, 내가 다시 볼 일은 무엇인가?',
  navNote: '<p class="ann" style="margin-top:12px">① 고정 탐색: 화면 5개</p>',
  asideNote: '<p class="ann">③ 고정 근거 영역</p>',
  main: `<p class="ann">② 화면마다 배치가 고정됨 · 질문 하나를 위에서 아래로 따라감</p>${status}
<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px">${trackCard()}${exposure()}${todo}${holdings.replace('grid-column:span 2', 'grid-column:span 1')}</div>`,
  side: homeSide()
});

// (나) dockview 작업공간
const tabs = (names, on = 0) =>
  `<div style="display:flex;gap:2px;border-bottom:1px solid #c9d1d9">${names.map((n, i) => `<span style="font-size:12px;padding:6px 10px;${i === on ? 'background:#f6f8fa;border:1px solid #c9d1d9;border-bottom:0;border-radius:6px 6px 0 0;font-weight:600' : 'color:#57606a'}">${n}</span>`).join('')}</div>`;
files['CompareDock.dc.html'] = page('틀 비교 나 · dockview 작업공간', `<div style="min-height:960px;display:flex;flex-direction:column">
${topbar('<label class="s" style="display:flex;align-items:center;gap:6px">작업공간<select style="min-height:32px;font:inherit;font-size:13px"><option>기본</option><option>리서치</option></select></label><button class="btn">패널 추가</button>')}
<div style="flex:1;display:flex;flex-direction:column;gap:10px;padding:16px">
<p class="ann">① 탐색 없음 · 모든 기능이 패널 · 배치와 흐름은 사용자가 만들고 레이아웃을 백엔드에 저장</p>
<div style="flex:1;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));grid-template-rows:minmax(0,1fr) minmax(0,1fr);gap:8px;min-height:760px">
<div style="grid-row:span 2;display:flex;flex-direction:column">${tabs(['관심종목'])}${panel('관심종목', `${rows([['VOO', '—'], ['SPY', '—'], ['360750', '—'], ['005930', '—']])}${lines(80, 60, 70)}`, 'flex:1;border-top:0;border-radius:0 0 6px 6px')}</div>
<div style="grid-column:span 2;display:flex;flex-direction:column">${tabs(['차트 · VOO', '차트 · SPY'])}${panel('차트', `<div class="hatch" style="flex:1;min-height:260px;border-radius:4px;display:flex;align-items:center;justify-content:center"><span class="s" style="background:#f6f8fa;padding:2px 6px">lightweight-charts 자리</span></div>`, 'flex:1;border-top:0;border-radius:0 0 6px 6px')}</div>
<div style="display:flex;flex-direction:column">${tabs(['보유', '구성'])}${panel('보유', `${rows([['총평가', '6,500,000원'], ['국내 트랙', '3,000,000원'], ['미국 트랙', '3,500,000원']])}${lines(90, 60)}`, 'flex:1;border-top:0;border-radius:0 0 6px 6px')}</div>
<div style="grid-column:span 2;display:flex;flex-direction:column">${tabs(['퀀트', '에이전트', '근거 노트'], 1)}${panel('에이전트', `<div class="b ai">${lines(80, 95, 60)}</div><label class="s">질문<textarea rows="2" style="display:block;width:100%;box-sizing:border-box;margin-top:4px;font:inherit"></textarea></label>`, 'flex:1;border-top:0;border-radius:0 0 6px 6px')}</div>
<div style="display:flex;flex-direction:column">${tabs(['트랙 · 환노출'])}${panel('트랙 · 환노출', exposure().replace(/^<section[^>]*>/, '<div>').replace(/<\/section>$/, '</div>'), 'flex:1;border-top:0;border-radius:0 0 6px 6px')}</div>
</div>
<p class="ann">② 강점: 숙련자에게 빠르고 자유로움 · 약점: "오늘 무엇을 다시 볼까"를 화면이 이끌지 않음, 빈 작업공간에서 시작이 막막함</p>
</div>
</div>`);

// 혼합안
files['CompareHybrid.dc.html'] = shell({
  title: '틀 비교 혼합안',
  active: 'Home',
  h1: '오늘의 점검',
  q: '지난 점검 이후 무엇이 달라졌고, 내가 다시 볼 일은 무엇인가?',
  navNote: '<p class="ann" style="margin-top:12px">① 고정: 화면 5개가 흐름을 이끔</p>',
  asideNote: '<p class="ann">③ 고정: 근거 영역은 어느 화면에서나 같은 자리 · 같은 규칙</p>',
  main: `${status}${dock(`${trackCard()}${exposure()}${todo}${holdings.replace('grid-column:span 2', 'grid-column:span 1')}`, '② 자유: 화면 안은 dockview · 화면마다 기본 배치가 있고 사용자가 바꾼 배치를 화면별로 저장')}`,
  side: homeSide()
});

// 혼합안 · 화면 5개
files['Home.dc.html'] = shell({
  title: '오늘의 점검',
  active: 'Home',
  h1: '오늘의 점검',
  q: '지난 점검 이후 무엇이 달라졌고, 내가 다시 볼 일은 무엇인가?',
  main: `${status}${homeMain()}`,
  side: homeSide()
});

files['Research.dc.html'] = shell({
  title: '종목 리서치',
  active: 'Research',
  h1: '종목 리서치',
  q: '이 두 종목을 같은 기준으로 비교했는가?',
  main: `<div class="b" style="flex-direction:row;flex-wrap:wrap;align-items:center;gap:12px;background:#fff"><span class="tag">VOO</span><span class="tag">SPY</span><button class="btn">종목 추가</button><label class="s" style="display:flex;gap:6px;align-items:center"><input type="checkbox">내 계좌와 함께 보기</label><span class="s">기간 2025-09-28 ~ 2026-12-19</span></div>
<div class="b warn" style="flex-direction:row;flex-wrap:wrap;align-items:center;gap:12px"><span style="font-size:13px">시작일이 다릅니다 · VOO 9월 28일, SPY 10월 8일</span><button class="btn">공통 기간으로 다시 계산</button><button class="btn">원래 비교 보기</button></div>
${dock(`${panel('비교 차트', `<div class="hatch" style="height:280px;border-radius:4px;display:flex;align-items:center;justify-content:center"><span class="s" style="background:#f6f8fa;padding:2px 6px">두 종목 선 · 불일치 구간 강조 · 실선/점선 + 범례</span></div><p class="s">TradingView 표기와 로고 자리</p>`, 'grid-column:span 2')}
${panel('기간별 변화율', `<div class="row" style="color:#57606a"><span>종목</span><span>원래 · 공통 기간</span></div>${rows([['VOO', '+9.90% · +5.77%'], ['SPY', '+4.89% · +4.89%']])}<p class="s">가격 변화와 배당 포함 성과를 구분</p>`)}
${panel('원자료', `${rows([['표본', '52개 · 공통'], ['조정 기준', '수정 종가'], ['출처', 'MOCK']])}${lines(70)}`)}`)}`,
  side: `${panel('리서치 담당 · 관찰', lines(90, 75, 60), '', '<span class="tag">AI 해석</span>').replace('class="b"', 'class="b ai"')}
${panel('검토 담당 · 이견', lines(85, 50), '', '<span class="tag">AI 해석</span>').replace('class="b"', 'class="b ai"')}
${panel('어드바이저 · 요약과 남은 질문', lines(95, 80, 40), '', '<span class="tag">AI 해석</span>').replace('class="b"', 'class="b ai"')}
<label class="s">이 근거에 질문<textarea rows="3" style="display:block;width:100%;box-sizing:border-box;margin-top:4px;font:inherit;font-size:13px"></textarea></label>
<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn p">기록</button><button class="btn">보류</button></div>`
});

files['Inbox.dc.html'] = shell({
  title: '알림함',
  active: 'Inbox',
  h1: '알림함',
  q: '감시 조건에 무엇이 걸렸고, 조회 실패와 실제 회복을 구분했는가?',
  main: dock(`${panel('알림', `<div class="row" style="color:#57606a"><span>내용</span><span>상태 · 시각</span></div>${rows([
    ['현금 비중이 하한 3% 아래', '미확인 · 12-20 09:00'],
    ['달러 예수금 조회 실패', '판단 보류 · 12-19 21:00'],
    ['현금 비중 하한 회복', '해소 · 12-18 09:00'],
    ['주간 계좌 점검 요약', '읽음 · 12-15 09:00']
  ])}`, 'grid-column:span 2')}
${panel('조회 이력 · 현금 비중', `<div style="display:flex;gap:6px;flex-wrap:wrap;font-size:12px">${['4%', '3%', '미확인', '5%', '4%'].map((v, i) => `<span class="tag" style="${v === '미확인' ? 'background:#fff4e5;color:#6b3600' : ''}">${i + 1}차 ${v}</span>`).join('')}</div><p class="s">미확인은 회복으로 세지 않음 · 하한 미만 알림 2건</p>`, 'grid-column:span 2')}`),
  side: `${panel('선택한 알림', `${rows([['규칙', '현금 하한 감시'], ['값', '2.8% · 하한 3%'], ['조회', '12-20 09:00 · MOCK'], ['이전', '12-19 21:00 조회 실패']])}`)}
<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn p">당시 자료 열기</button><button class="btn">확인 표시</button><button class="btn">기록</button></div>`
});

files['Notes.dc.html'] = shell({
  title: '근거 노트',
  active: 'Notes',
  h1: '근거 노트',
  q: '무엇을 왜 보류했고, 언제 다시 보기로 했는가?',
  main: `<div style="display:flex;gap:8px;flex-wrap:wrap"><span class="tag">전체 3</span><span class="tag">다시 볼 조건 충족 1</span><span class="tag">확인 완료 1</span></div>
${dock(panel('노트', `<div class="row" style="color:#57606a"><span>판단</span><span>다시 볼 조건 · 상태</span></div>${rows([
    ['360750 분류 변경 보류', '상품 설명 확인 시 · 보류 중'],
    ['VOO·SPY 공통 기간 비교만 저장', '배당 반영 확인 시 · 보류 중'],
    ['적립액 유지', '달러 예수금 정상 조회 시 · 조건 충족']
  ])}`, 'grid-column:span 2'), 'dockview 영역 · 목록 하나로 시작, 필요하면 표·차트 패널을 옆에 붙임')}`,
  side: `${panel('노트 상세', `<p class="s">당시 기준</p>${rows([['시각', '2026-12-13 10:12'], ['출처', 'MOCK · 계좌 0182'], ['가정', '360750 환헤지 안 함']])}<p class="s" style="margin-top:6px">내 판단</p><p class="n">상품 설명을 확인하기 전까지 기존 분류를 유지한다.</p><p class="s" style="margin-top:6px">다시 볼 조건</p><p class="n">360750의 환헤지 여부 확인</p>`)}
<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn p">당시 근거 열기</button><button class="btn">확인 완료</button><button class="btn">삭제</button></div>
<p class="s">확인 완료해도 당시 자료는 남음 · 삭제는 확인을 거침</p>`
});

files['Automation.dc.html'] = shell({
  title: '자동화',
  active: 'Automation',
  h1: '자동화',
  q: '무엇을 언제 확인하고, 비용은 어디서 멈추는가?',
  main: dock(`${panel('규칙', `${[['주간 계좌 점검', '매주 월 09:00'], ['현금 하한 감시', '앱 실행 중 30분마다 · 하한 3%']]
    .map(([a, b]) => `<label class="row" style="align-items:center;min-height:40px"><span><strong>${a}</strong> · ${b}</span><input type="checkbox" checked></label>`)
    .join('')}<button class="btn" style="align-self:flex-start">규칙 추가</button>`, 'grid-column:span 2')}
${panel('실행 미리보기', `${rows([['월 09:00', '두 규칙 → 조회 1회로 합침'], ['월 09:30', '현금 하한 감시'], ['월 10:00', '현금 하한 감시']])}<p class="s">같은 시점의 조회는 한 번만 함</p>`, 'grid-column:span 2')}`),
  side: `${panel('비용 한도', `${rows([['이번 달 분석', '— / 한도 —'], ['한도 도달 시', '멈추고 알림']])}${lines(40)}`)}
${panel('실행 기록', `${rows([['마지막 실행', '12-20 09:00 · 정상'], ['놓친 구간', '12-19 22:00 ~ 12-20 08:00']])}<p class="s">앱 종료로 확인하지 못함</p>`)}
<button class="btn p" style="align-self:flex-start">지금 점검</button>`
});

// 상태 예시
files['StateFirst.dc.html'] = shell({
  title: '상태 · 처음 조회',
  active: 'Home',
  h1: '오늘의 점검',
  q: '지난 점검 이후 무엇이 달라졌고, 내가 다시 볼 일은 무엇인가?',
  banner: `<div class="b info" style="flex-direction:row;flex-wrap:wrap;align-items:center;gap:12px"><span style="font-size:13px">처음 조회했습니다. 이전 자료가 없어 무엇이 달라졌는지는 아직 비교할 수 없습니다.</span><button class="btn">구성부터 보기</button></div>`,
  main: homeMain({
    todo: panel('다시 볼 일', `<p class="n">아직 남긴 판단이 없습니다.</p><p class="s">지금 구성을 확인하고 첫 판단을 기록하면, 다음 점검에서 그 조건부터 봅니다.</p><button class="btn p" style="align-self:flex-start">첫 판단 기록</button>`)
  }),
  side: homeSide()
});

files['StatePartial.dc.html'] = shell({
  title: '상태 · 일부 누락',
  active: 'Home',
  h1: '오늘의 점검',
  q: '지난 점검 이후 무엇이 달라졌고, 내가 다시 볼 일은 무엇인가?',
  banner: `<div class="b warn" style="flex-direction:row;flex-wrap:wrap;align-items:center;gap:12px"><span style="font-size:13px">달러 예수금을 조회하지 못했습니다 · 마지막 정상 조회 12-19 15:30 · 영향: 미국 트랙 합계, 달러 노출</span><button class="btn">다시 조회</button><button class="btn">당시 자료 열기</button></div>`,
  main: `${status}${homeMain({ track: trackCard(true), exposure: exposure(true) })}`,
  side: homeSide()
});

for (const [f, s] of Object.entries(files)) writeFileSync(dir + f, s);

// index
const W = 1440, H = 960, GX = 80, R = 120;
const boards = {};
const place = (f, title, col, y, extra = {}) => (boards[f] = { x: col * (W + GX), y, w: W, h: H, title, expand: 'fill', ...extra });
const y1 = 0, y2 = H + R + 300, y3 = y2 + H + R + 300;
place('Main.dc.html', '가 · 고정 화면', 0, y1);
place('CompareDock.dc.html', '나 · dockview 작업공간', 1, y1);
place('CompareHybrid.dc.html', '혼합안 (추천)', 2, y1);
['Home', 'Research', 'Inbox', 'Notes', 'Automation'].forEach((f, i) =>
  place(`${f}.dc.html`, NAV[i][1], i, y2, { is_interactive: true })
);
place('StateFirst.dc.html', '상태 · 처음 조회', 0, y3);
place('StatePartial.dc.html', '상태 · 일부 누락', 1, y3);

const canvas = {
  v: 3,
  createdOnFiles: { v: 1, at: new Date().toISOString().replace(/\.\d+Z$/, 'Z') },
  title: 'PBai 프론트 와이어프레임',
  launch: { view: 'canvas' },
  pages: [],
  boards,
  order: Object.keys(boards),
  notes: {
    t1: { x: 0, y: y1 - 300, text: '1 · 틀 비교', kind: 'title1', maxW: 3 * W + 2 * GX },
    t2: { x: 0, y: y2 - 300, text: '2 · 혼합안 화면 5개 (탐색 링크로 이동)', kind: 'title1', maxW: 5 * W + 4 * GX },
    t3: { x: 0, y: y3 - 300, text: '3 · 오늘의 점검의 상태', kind: 'title1', maxW: 2 * W + GX },
    q1: {
      x: 3 * (W + GX), y: y1, w: 420, fill: 'blue',
      text: '정할 것\n1. 바깥 틀: 가 · 나 · 혼합안 중 무엇?\n2. 근거 영역을 모든 화면에 고정할까?\n3. 첫 화면은 오늘의 점검으로?\n\n용어: 근거 노트, 오늘의 점검\n회색 = 자리, 파랑 글씨 = 설명, 보라 = AI 해석, 주황 = 주의'
    }
  },
  designSystems: []
};
writeFileSync(dir + 'canvas.json', JSON.stringify(canvas, null, 1));
console.log(Object.keys(files).map((f) => `${f} ${files[f].length}`).join('\n'));
