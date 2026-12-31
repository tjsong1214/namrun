import { logo, scene, loginScene, head, running, cap } from './art.js';
import { makeTabs } from './tabs.js';
import { makeLink } from './link.js';
import { GOAL, add, board, km, weekLabel, weekRange, weekStatus, won } from './calc.js';

const API = 'https://tvipnuqykhlqhzkijhfo.supabase.co/functions/v1/';
const app = document.getElementById('app');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const store = {
  get(k) { try { return localStorage.getItem('namrun.' + k); } catch { return null; } },
  set(k, v) { try { v === null ? localStorage.removeItem('namrun.' + k) : localStorage.setItem('namrun.' + k, v); } catch { /* 저장이 막힌 브라우저 */ } },
};
// 초대 코드는 주소의 # 뒤에 있어 서버 기록에 남지 않는다.
const invited = new URLSearchParams(location.hash.slice(1)).get('i');
if (invited) store.set('invite', invited);
const fromAlarm = location.hash.match(/^#w=(\d{4}-\d{2}-\d{2})$/)?.[1];
const fromNews = location.hash.match(/^#m=([0-9a-f-]{36})$/)?.[1];
if (fromAlarm || fromNews) history.replaceState(null, '', location.pathname + location.search);
const preview = new URLSearchParams(location.search).has('preview'); // 예시 기록으로 화면만 보기

const demo = new URLSearchParams(location.search).get('demo'); // 소개 페이지용 화면. 로그인도 서버도 쓰지 않는다
const APK = 'https://github.com/tjsong1214/namrun/releases/latest/download/namrun.apk';
const s = { latest: 0, updating: '', token: demo ? 'demo' : store.get('token'), invite: invited || store.get('invite'), tab: ['total', 'meet', 'fund'].includes(demo) ? demo : 'week', names: null, who: null, pin: '', msg: '', busy: false, done: false, week: null, open: null, error: '', pull: '' };

/**
 * 마지막으로 본 화면을 휴대폰에 기억한다. 앱을 열면 이것부터 보여주고, 새로 받은 기록으로 바꾼다.
 * 주나 해가 바뀌었으면 쓰지 않는다. 로그아웃하면 지운다.
 */
const keep = {
  on: !demo && !preview,
  all() { try { return JSON.parse(store.get('last')) || {}; } catch { return {}; } },
  get(k) {
    if (!this.on || !s.token) return null;
    const v = this.all()[k], today = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
    if (!v || (k === 'week' && (today < v.current || today > add(v.current, 6))) || (k === 'total' && String(v.now) !== today.slice(0, 4))) return null;
    return v;
  },
  set(k, v) { if (this.on && s.token) store.set('last', JSON.stringify({ ...this.all(), [k]: v })); },
  clear() { store.set('last', null); },
};
s.week = keep.get('week');

/** 안드로이드 앱 안에서 열렸으면 기록을 보낼 수 있게 로그인 상태를 알린다. */
const tellApp = () => !demo && window.NamrunApp?.setToken(s.token || '');

/**
 * 휴대폰에 가민 기록을 다시 읽어 보내라고 한다. 앱은 로그인 상태가 바뀔 때 기록을 보내므로 다시 알려서 시킨다.
 * 다 보내면 앱이 namrunRefresh를 부른다. 오래 걸리면 기다리지 않는다.
 */
let synced = null;
const syncGarmin = () => new Promise((resolve) => {
  if (!window.NamrunApp || !s.token || preview || demo) return resolve();
  const end = () => { clearTimeout(timer); synced = null; resolve(); };
  const timer = setTimeout(end, 15000);
  synced = end;
  window.NamrunApp.setToken(''); tellApp();
});

async function api(action, data = {}, fn = 'api') {
  if (demo) return (await import('./demo.js')).demoApi(action, data);
  let r;
  try {
    r = await fetch(API + fn, { method: 'POST', headers: { 'content-type': 'application/json', ...(s.token ? { 'x-device-token': s.token } : {}) }, body: JSON.stringify({ action, ...data }) });
  } catch { throw new Error('offline'); }
  const body = await r.json().catch(() => ({ error: 'server' }));
  if (!r.ok) throw new Error(body.error || 'server');
  return body;
}

const icon = (p) => `<svg aria-hidden="true" width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
const chevron = (d) => `<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
/** 주 이름 양옆의 이동 버튼. 이번 주와 주별 결산이 같은 자리에 쓴다. */
const weekNav = (key, w, prev, next) => `<div class="wnav"><button data-${key}="-7" aria-label="${prev}"${w.start <= w.first ? ' disabled' : ''}>${chevron('M15 5l-7 7 7 7')}</button><h1>${weekLabel(w.start)}</h1><button data-${key}="7" aria-label="${next}"${w.start >= w.current ? ' disabled' : ''}>${chevron('M9 5l7 7-7 7')}</button></div>`;
const hospital = '<svg role="img" aria-label="부상 회복 중" width="19" height="18" viewBox="0 0 19 18"><path d="M1 17V7.500A1.500 1.500 0 0 1 2.500 6H4V2.500A1.500 1.500 0 0 1 5.500 1h8A1.500 1.500 0 0 1 15 2.500V6h1.500A1.500 1.500 0 0 1 18 7.500V17Z" fill="#fff" stroke="#143F33" stroke-width="1.800" stroke-linejoin="round"/><path d="M9.500 3.800v5.400M6.800 6.500h5.400" stroke="#FF7A45" stroke-width="2.200" stroke-linecap="round"/><path d="M8 17v-4h3v4" fill="#143F33"/></svg>';
const TABS = [
  ['total', '누적', icon('<path d="M4 20h16M6 20v-6h3v6M11 20V9h3v11M16 20V4h3v16"/>')],
  ['meet', '정모', icon('<circle cx="9" cy="8" r="3.500"/><path d="M2.500 20c0-4 3-6 6.500-6s6.500 2 6.500 6M15.500 4.800a3.500 3.500 0 0 1 0 6.400M18 14.500c2.200.8 3.500 2.600 3.500 5.500"/>')],
  ['week', '이번 주', `<span class="home">${head}</span>`],
  ['fund', '회비', icon('<path d="M4 7.5h14.5a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.500H5.500A1.500 1.500 0 0 1 4 18zM4 7.500L15.500 4v3.500M16 13.500h.01"/>')],
  ['race', '대회', icon('<circle cx="12" cy="15" r="5.500"/><path d="M8.500 10.500L5 3h4.500L12 8.500 14.500 3H19l-3.500 7.500"/>')],
];
const nav = () => `<nav aria-label="메뉴">${TABS.map(([id, t, i]) => `<button data-tab="${id}"${s.tab === id ? ' aria-current="page"' : ''}>${i}${t}</button>`).join('')}</nav>`;

const SOON = {
  race: ['대회', '함께 나갈 첫 대회는?', '대회 화면은 준비 중이에요', '첫 대회가 정해지면\n일정과 기록을 여기에 담을게요'],
};
const soon = ([title, sub, h, p]) => `${scene}<header class="head">${logo}<h1 class="tab">${title}</h1><p>${sub}</p></header><main class="sheet soon">${running}<h2>${h}</h2><p>${p}</p></main>${nav()}`;

function row(r, w) {
  const open = s.open === r.id, top = Math.max(...r.days, 1);
  const gap = Math.abs(r.total - GOAL), ended = w.today > add(w.start, 6);
  const note = r.resting ? '건강한 복귀를 기원합니다' : r.done ? `목표보다 ${km(gap)}km 더 달렸어요` : `30km${ended ? '에' : '까지'} ${km(Math.max(gap, 100))}km ${ended ? '모자랐어요' : '남았어요'}`;
  const more = !open ? '' : `<div class="more" id="more-${r.id}"><div class="days">${r.days.map((m, i) => `<div>${m ? `<span>${km(m)}</span>` : ''}<i${m ? '' : ' class="none"'} style="height:${m ? Math.max(6, Math.round(m / top * 38)) : 4}px"></i><b>${'월화수목금토일'[i]}</b></div>`).join('')}</div><div class="note"><span>${note}</span><span class="rust">보상 ${won(r.reward)}</span></div></div>`;
  return `<li class="row${r.done ? ' done' : ''}${r.id === w.me.id ? ' me' : ''}${open ? ' open' : ''}"><button data-open="${r.id}" aria-expanded="${open}"><span class="rank">${r.rank ?? '<span aria-label="순위 없음">–</span>'}</span><span class="body"><span class="line"><span class="who">${esc(r.name)}${r.recovering ? hospital : ''}${r.done ? cap : ''}${r.sample ? '<span class="tag">예시</span>' : ''}</span><span class="dist">${r.resting ? '<span class="rest">부상 회복 중</span>' : `<span>${km(r.total)}<small> km</small></span>`}<svg aria-hidden="true" width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="#7E978D" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="${open ? 'M2 8l4-4 4 4' : 'M2 4l4 4 4-4'}"/></svg></span></span>${r.resting ? '<span class="track wish">건강한 복귀를 기원합니다</span>' : `<span class="track"><span class="bar" style="width:${(r.width * 100).toFixed(2)}%"></span><span class="notch"></span></span>`}</span></button>${more}</li>`;
}
/** 앱이 옛 버전이면 이번 주 맨 위에 보인다. 버전을 모르는 앱은 이 기능이 없던 옛 앱이라 브라우저로 받는다. */
function updateBar() {
  const N = window.NamrunApp;
  if (!N || demo) return '';
  if (!N.version) return `<a class="upd" href="${APK}"><span>새 앱이 나왔어요<small>받은 파일을 누르면 업데이트돼요</small></span><b>받기</b></a>`;
  if (s.latest <= N.version()) return '';
  return `<button class="upd" data-update><span>새 앱이 나왔어요<small role="status">${esc(s.updating || '누르면 바로 업데이트할 수 있어요')}</small></span><b>업데이트</b></button>`;
}
const LAST = '새 기록을 받지 못해서 마지막으로 본 기록을 보여드려요';
function weekView() {
  const w = s.week;
  if (!w) return `${scene}<header class="head">${logo}<h1>이번 주</h1></header><main class="sheet soon"><p>${esc(s.error || '기록을 불러오고 있어요')}</p>${s.error ? '<button class="big" data-retry>다시 불러오기</button>' : ''}</main>${nav()}`;
  const b = board(w.rows), flip = b.goal > 0.88;
  return `${scene}<header class="head">${logo}${weekNav('week', w, '지난주 보기', '다음 주 보기')}<p>${weekRange(w.start)}${weekStatus(w) ? `\n${weekStatus(w)}` : ''}</p></header>
<main class="sheet"><p class="pull" role="status">${s.pull}</p>${s.error ? `<p class="sample">${LAST}</p>` : ''}${updateBar()}${link.bar()}<p class="src">기록 출처: Garmin</p>${w.rows.some((r) => r.sample) ? '<p class="sample">예시 기록이에요. 가민 기록이 들어오면 바뀌어요</p>' : ''}<div class="sum"><span>9명이 함께 ${(b.sum / 1000).toFixed(1)}km</span><span class="rust">${b.done}명 미션 달성</span></div>${w.start < w.current ? `<button class="rp slim" data-report="${w.start}">${weekLabel(w.start)} 결산 보기</button>` : ''}
<div class="board" style="--goal:${b.goal.toFixed(5)}"><div class="pole"></div><div class="flag${flip ? ' left' : ''}"><svg aria-hidden="true" width="56" height="23" viewBox="0 0 56 23"><path d="M1 3Q1 0 4 0H53Q57 0 54.500 3L49 11.500L54.500 20Q57 23 53 23H1Z" fill="#FF7A45"/></svg>30km</div><ol>${b.list.map((r) => row(r, w)).join('')}</ol></div>${w.start < w.current ? '' : `<button class="gray wide2" data-report="${w.start}">지금까지의 정산 보기</button>`}${link.foot()}</main>${nav()}`;
}

// 아이폰은 사파리와 홈 화면 앱의 로그인이 따로라서, 홈 화면에 추가한 다음에 로그인하게 한다.
const iosBrowser = /iPhone|iPad|iPod/.test(navigator.userAgent) && !navigator.standalone && !matchMedia('(display-mode: standalone)').matches;
const inviteLink = () => `${location.origin}${location.pathname}#i=${s.invite}`;
const iosGuide = () => {
  const talk = /KAKAOTALK/i.test(navigator.userAgent);
  const step = (h, p) => `<li><b>${h}</b><span>${p}</span></li>`;
  return `<h1>홈 화면에 먼저 추가해 주세요</h1><p class="sub">로그인은 홈 화면에 생긴 앱에서 해요</p><button class="big copy" data-copylink>${s.copied ? '복사했어요' : '1. 초대 링크 복사하기'}</button><p class="msg" role="status">${esc(s.msg)}</p><ol class="terms">
${talk ? step('2. 사파리에서 열기', '사파리 주소창에 복사한 링크를 붙여 넣어주세요. 그 화면에서 3번을 하면 돼요.') : ''}
${step(`${talk ? 3 : 2}. 홈 화면에 추가`, '사파리의 공유 버튼을 누르고 ‘홈 화면에 추가’를 눌러주세요. 공유 버튼이 안 보이면 ⋯ 안에 있어요.')}
${step(`${talk ? 4 : 3}. 새로 생긴 앱 열기`, '홈 화면의 男산 러닝클럽을 열고, 복사한 링크를 붙여 넣으면 로그인할 수 있어요.')}
</ol>`;
};

function loginView() {
  let main;
  if (!s.invite) main = '<h1>초대 링크로 들어와 주세요</h1><p class="sub">男山 Running Club 멤버만 들어올 수 있어요.<br>단톡방에서 받은 링크를 눌러주세요.</p><label class="paste">또는 받은 링크를 붙여 넣어주세요<input id="invite" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="https://"></label><p class="msg" role="alert"></p><button class="big" data-join>들어가기</button>';
  else if (iosBrowser) main = iosGuide();
  else if (s.done) main = `<div class="welcome"><h1>${esc(s.who.name)}님,<br>오늘도 함께 달려요!</h1><p class="sub">이제 이 휴대폰에서는 바로 열려요</p><button class="big" data-start>시작하기</button></div>`;
  else if (s.who) main = `<div class="hello"><h1>${esc(s.who.name)}님, 반가워요</h1><button data-back>이름 바꾸기</button></div><p class="sub">공유받은 비밀번호 여섯 자리를 눌러주세요</p><div class="dots" role="img" aria-label="여섯 자리 중 ${s.pin.length}자리 입력함">${[0, 1, 2, 3, 4, 5].map((i) => `<i${i < s.pin.length ? ' class="on"' : ''}></i>`).join('')}</div><p class="msg" role="alert">${esc(s.msg)}</p><div class="keys">${['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '지움'].map((k) => (k ? `<button data-key="${k}"${k === '지움' ? ' class="del"' : ''}${s.busy ? ' disabled' : ''}>${k}</button>` : '<span></span>')).join('')}</div>`;
  else main = `<h1>누구신가요?</h1><p class="sub">처음 한 번만 고르면 다음부터는 바로 열려요</p>${s.names ? `<div class="names">${s.names.map((n) => `<button data-who="${n.id}">${esc(n.name)}</button>`).join('')}</div>` : `<p class="msg" role="alert" style="margin-top:40px">${esc(s.msg || '불러오고 있어요')}</p>${s.msg ? '<button class="big" data-names>다시 불러오기</button>' : ''}`}`;
  return `<div class="login">${loginScene}${logo}<main>${main}</main></div>`;
}

function render() {
  const old = app.querySelector('.sheet'), y = old ? old.scrollTop : 0, tab = app.dataset.tab, here = s.tab + (link.opened() ? ' link' : tabs.reporting() ? ' report' : '');
  app.innerHTML = !s.token || s.done ? loginView() : link.opened() ? link.view() : tabs.reporting() ? tabs.reportView() : s.tab === 'week' ? weekView() : tabs.has(s.tab) ? tabs.view(s.tab) : soon(SOON[s.tab]);
  app.dataset.tab = here;
  const now = app.querySelector('.sheet');
  if (now && tab === here) now.scrollTop = y;
}

const SAY = { offline: '인터넷 연결을 확인해 주세요', invite: '초대 링크가 바뀌었어요. 새 링크를 받아주세요', pin: '비밀번호가 달라요. 다시 눌러주세요', wait: '여러 번 틀려서 잠시 막혔어요. 15분 뒤에 다시 해주세요', taken: '이미 다른 휴대폰에 등록된 이름이에요. 관리자에게 말해주세요', pin_not_set: '아직 비밀번호가 준비되지 않았어요', same: '지금 잔액과 같아요', admin: '관리자만 할 수 있어요', future: '아직 오지 않은 날이에요', exists: '방금 다른 멤버가 이날을 기록했어요. 목록에서 열어 수정해 주세요', photo: '이 사진은 열 수 없어요. 다른 사진을 골라주세요', early: '일요일 밤 11시부터 확정할 수 있어요', changed: '이미 바뀐 결산이에요. 다시 열어주세요', not_ready: '아직 가민 연결을 준비하고 있어요', update: '이 기능은 앱을 새 버전으로 바꾼 뒤에 쓸 수 있어요' };
const say = (e) => SAY[e.message] || '잠시 문제가 생겼어요. 다시 해주세요';

async function copyInvite() {
  try { await navigator.clipboard.writeText(inviteLink()); s.copied = true; s.msg = ''; } catch { s.msg = '복사하지 못했어요. 단톡방의 링크를 길게 눌러 복사해 주세요'; }
  render();
}
async function loadNames() {
  if (!s.invite || iosBrowser) return render();
  s.msg = ''; render();
  try { s.names = (await api('names', { invite: s.invite })).members; } catch (e) { if (e.message === 'invite') { store.set('invite', null); s.invite = null; } s.msg = say(e); }
  render();
}
async function login() {
  s.busy = true; s.msg = '확인하고 있어요'; render();
  try {
    const { token } = await api('login', { invite: s.invite, member_id: s.who.id, pin: s.pin });
    s.token = token; store.set('token', token); tellApp(); s.done = true; s.msg = '';
  } catch (e) { s.msg = say(e); }
  s.pin = ''; s.busy = false; render();
}
const tabs = makeTabs({ s, keep, LAST, api, render, esc, say, nav, chevron, weekNav, hospital, $: (q) => app.querySelector(q) });
const link = makeLink({ s, api, render, esc, say, chevron, logo, scene, nav, off: !!demo || preview });
const logout = () => { if (!demo) window.NamrunApp?.setReminder?.(false); store.set('token', null); keep.clear(); tabs.forget(); s.token = null; s.week = null; tellApp(); return loadNames(); };
const loadTab = (t) => (t === 'week' ? loadWeek() : tabs.has(t) ? tabs.load(t).catch(logout) : undefined);
const goTab = (id) => { link.close(); s.tab = id; tabs.reset(); render(); loadTab(id); };
let turn = 0;
async function loadWeek(start) {
  const mine = ++turn;
  s.error = '';
  try {
    const w = await api('week', !preview && start ? { week: start } : {});
    if (mine !== turn) return;
    if (!preview && !demo) window.NamrunApp?.setReminder?.(w.me.admin);
    s.week = preview ? (await import('./preview.js')).sample(w, start) : w;
    if (w.start === w.current) keep.set('week', w);
  } catch (e) {
    if (mine !== turn) return;
    if (e.message === 'device') return logout();
    s.error = say(e);
  }
  render();
}

app.addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b || b.disabled) return;
  const d = b.dataset;
  if (d.tab) goTab(d.tab);
  else if (d.link) link.click(d.link);
  else if ('copylink' in d) copyInvite();
  else if ('update' in d) window.NamrunApp.update();
  else if (d.open) { const id = Number(d.open); s.open = s.open === id ? null : id; render(); app.querySelector(`[data-open="${id}"]`)?.focus({ preventScroll: true }); }
  else if (d.week) { s.open = null; loadWeek(add(s.week.start, Number(d.week))); }
  else if (d.who) { s.who = s.names.find((n) => n.id === Number(d.who)); s.pin = ''; s.msg = ''; render(); }
  else if ('back' in d) { s.who = null; s.pin = ''; s.msg = ''; render(); }
  else if (d.key) {
    if (s.busy) return;
    s.pin = d.key === '지움' ? s.pin.slice(0, -1) : (s.pin + d.key).slice(0, 6); s.msg = '';
    if (s.pin.length === 6) login(); else render();
  } else if ('start' in d) { s.done = false; render(); loadWeek().then(() => link.load()); }
  else if ('retry' in d) loadWeek(); else if ('names' in d) loadNames();
  else if ('join' in d) {
    const code = app.querySelector('#invite').value.trim().match(/#i=([\w-]{8,64})$/);
    if (!code) { app.querySelector('.msg').textContent = '받은 링크 전체를 붙여 넣어주세요'; return; }
    s.invite = code[1]; store.set('invite', s.invite); loadNames();
  } else tabs.click(d);
});
app.addEventListener('input', (e) => tabs.input(e.target));
app.addEventListener('change', (e) => { if (e.target.dataset.file) tabs.file(e.target); });
const refresh = () => (s.token && !s.done && s.tab === 'week' && !tabs.inside() && !document.hidden ? loadWeek(s.week && s.week.start !== s.week.current ? s.week.start : undefined) : undefined);
document.addEventListener('visibilitychange', refresh);
// 가민에서 허용하고 돌아왔을 때 바로 알아본다.
document.addEventListener('visibilitychange', () => { if (!document.hidden) link.load(); });
window.addEventListener('pageshow', (e) => { if (e.persisted) link.load(); });
setInterval(refresh, 60000);
setInterval(() => { if (!document.hidden && !synced) syncGarmin(); }, 120000); // 켜 두기만 해도 새 달리기가 들어오게

// 아래로 당겨 새로고침: 가민 기록을 먼저 보내고 순위를 다시 받는다.
const PULL = 64;
let drag = null, pulling = false;
const showPull = (px, text, smooth) => {
  app.style.setProperty('--pull', `${px}px`); app.classList.toggle('settle', !!smooth);
  if (text !== undefined) { s.pull = text; const el = app.querySelector('.pull'); if (el) el.textContent = text; }
};
const mine = () => s.week?.rows.find((r) => r.id === s.week.me.id)?.days.join();
async function pullRefresh() {
  pulling = true;
  showPull(44, window.NamrunApp ? '가민 기록을 가져오고 있어요' : '새로고침하고 있어요', true);
  const before = mine(), week = s.week.start;
  await syncGarmin(); await refresh();
  if (s.week?.start === week) showPull(44, s.error || (mine() !== before ? '새 기록이 들어왔어요!' : '새로 들어온 내 기록은 없어요'));
  await new Promise((r) => setTimeout(r, 1800));
  showPull(0, '', true); pulling = false;
}
app.addEventListener('touchstart', (e) => {
  const sheet = app.querySelector('.sheet');
  drag = e.touches.length === 1 && !pulling && s.tab === 'week' && s.week && s.token && !s.done && !tabs.inside() && sheet.scrollTop <= 0 ? { y: e.touches[0].clientY, x: e.touches[0].clientX, d: 0 } : null;
}, { passive: true });
app.addEventListener('touchmove', (e) => {
  if (!drag) return;
  const dy = e.touches[0].clientY - drag.y, dx = Math.abs(e.touches[0].clientX - drag.x);
  if (!drag.d && (dy < 8 || dx > dy)) { if (dy < -8 || dx > 12) drag = null; return; }
  if (e.cancelable) e.preventDefault();
  drag.d = Math.max(1, Math.min(96, (dy - 8) * 0.5));
  showPull(drag.d, drag.d >= PULL ? '놓으면 새로고침해요' : '아래로 당겨 새로고침');
}, { passive: false });
const release = (e) => {
  const d = drag?.d; drag = null;
  if (!d || pulling) return;
  if (e.type === 'touchend' && d >= PULL) pullRefresh(); else showPull(0, '', true);
};
app.addEventListener('touchend', release);
app.addEventListener('touchcancel', release);

// 옆으로 밀어 탭 이동. 왼쪽으로 밀면 오른쪽 탭으로 가고, 양 끝에서는 더 가지 않는다.
let swipe = null;
app.addEventListener('touchstart', (e) => {
  const t = e.touches[0], edge = 24; // 화면 끝은 휴대폰의 '뒤로 가기' 동작에 양보한다
  swipe = e.touches.length === 1 && s.token && !s.done && !pulling && !e.target.closest('.pics, input')
    ? { x: t.clientX, y: t.clientY, at: e.timeStamp, go: !tabs.inside() && t.clientX > edge && t.clientX < innerWidth - edge } : null;
}, { passive: true });
// 옆으로 미는 중이면 화면 스크롤로 처리하지 않게 한다. 안 그러면 민 직후의 누르기가 무시된다.
app.addEventListener('touchmove', (e) => {
  if (!swipe) return;
  const dx = Math.abs(e.touches[0].clientX - swipe.x), dy = Math.abs(e.touches[0].clientY - swipe.y);
  if (!swipe.side && dy > 10 && dy > dx) { swipe = null; return; }
  if (dx > 6 && dx > dy) swipe.side = true;
  if (swipe.side && e.cancelable) e.preventDefault();
}, { passive: false });
app.addEventListener('touchcancel', () => { swipe = null; });
app.addEventListener('touchend', (e) => {
  const from = swipe, t = e.changedTouches[0]; swipe = null;
  if (!from?.go || pulling) return;
  const dx = t.clientX - from.x, dy = t.clientY - from.y;
  if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 2 || e.timeStamp - from.at > 700) return;
  const next = TABS[TABS.findIndex(([id]) => id === s.tab) - Math.sign(dx)];
  if (!next) return;
  goTab(next[0]);
  app.querySelector('.sheet')?.classList.add(dx > 0 ? 'in-right' : 'in-left');
});
// 앱이 열린 채로 초대 링크를 다시 누른 경우
window.addEventListener('hashchange', () => { if (!s.token) location.reload(); });

// 새 화면이 게시됐으면 바로 다시 연다. 글을 쓰거나 비밀번호를 누르는 중에는 기다린다.
const version = document.querySelector('meta[name=version]').content;
async function checkVersion() {
  if (version === 'dev' || demo || document.hidden || !s.token || s.done || pulling || tabs.inside()) return;
  try {
    const now = (await (await fetch('./version.json', { cache: 'no-store' })).json()).version;
    if (now === version || sessionStorage.getItem('namrun.reload') === now || tabs.inside()) return;
    sessionStorage.setItem('namrun.reload', now); location.reload();
  } catch { /* 다음에 다시 확인한다 */ }
}
document.addEventListener('visibilitychange', checkVersion);
setInterval(checkVersion, 60000);

// 앱 새 버전 확인. 휴대폰 앱이 대신 확인하고 namrunLatest로 알려준다.
let looked = 0;
const lookUpdate = () => { if (!demo && !document.hidden && Date.now() - looked > 1800000 && window.NamrunApp?.checkUpdate) { looked = Date.now(); window.NamrunApp.checkUpdate(); } };
const showUpdate = () => { if (s.token && !s.done && s.tab === 'week' && !tabs.inside() && !pulling) render(); };
window.namrunLatest = (n) => { s.latest = n; showUpdate(); };
window.namrunUpdate = (text) => { s.updating = text; showUpdate(); };
document.addEventListener('visibilitychange', lookUpdate);
setInterval(lookUpdate, 600000);
lookUpdate();

/** 일요일 밤 알림을 눌렀을 때 그 주의 결산을 연다. 쓰던 글이 있으면 그대로 둔다. */
window.namrunReport = (week) => {
  if (!s.token || s.done || tabs.writing()) return;
  goTab('week'); tabs.click({ report: week });
};

/** 새 정모 알림을 눌렀을 때 그 정모 기록을 연다. 정모를 쓰거나 고치는 중이면 그대로 둔다. */
window.namrunMeet = (id) => {
  if (!s.token || s.done || tabs.writing()) return;
  link.close(); s.tab = 'meet'; tabs.reset(); render(); tabs.openMeet(id).catch(logout);
};

window.namrunRefresh = () => { if (synced) synced(); refresh(); };

render();
if (s.token) { tellApp(); if (demo) loadTab(s.tab).then(() => { if (demo === 'week') { s.open = s.week.me.id || null; render(); } if (demo === 'report') tabs.click({ report: 'last' }); }); else { loadWeek().then(() => link.load()); if (fromAlarm) window.namrunReport(fromAlarm); if (fromNews) window.namrunMeet(fromNews); } checkVersion(); } else loadNames();
