// 누적, 회비, 정모 탭
import { scene, logo, running, attend, absent, noPhoto, cap, shoeIcon } from './art.js';
import { GOAL, add, km, weekLabel, weekRange, won, rankAll } from './calc.js';
import { columns, totalCard, weekCard } from './card.js';

const money = (n) => Math.round(n).toLocaleString('ko-KR');
const DAYS = ['월요일', '화요일', '수요일', '목요일', '금요일', '토요일', '일요일'];
const at = (d) => new Date(d + 'T00:00:00Z');
const md = (d) => `${at(d).getUTCMonth() + 1}월 ${at(d).getUTCDate()}일`;
const dow = (d) => (at(d).getUTCDay() + 6) % 7;
const mondayOf = (d) => add(d, -dow(d));
const KINDS = { dues: '추가 회비', interest: '이자 입금', cost: '기타 비용', adjust: '잔액 맞추기' };
const digits = (v) => Number(String(v).replace(/[^0-9]/g, '')) || 0;

export function makeTabs({ s, keep, LAST, api, render, esc, say, nav, chevron, weekNav, hospital, $ }) {
  const st = { report: null, year: null, total: keep.get('total'), fund: keep.get('fund'), meet: keep.get('meet'), error: '', sheet: null, view: 'list', id: null, form: null, photo: 0, busy: false, note: '' };
  const call = (action, data) => api(action, data, 'crew');
  const page = (title, sub, body, extra = '') => `${scene}<header class="head">${logo}${title.startsWith('<') ? title : `<h1 class="tab">${title}</h1>`}<p>${sub}</p></header><main class="sheet">${st.error && !st.report && st[s.tab] ? `<p class="sample">${LAST}</p>` : ''}${body}</main>${nav()}${extra}`;
  const waiting = () => `<p class="wait">${esc(st.error || '불러오고 있어요')}</p>${st.error ? '<button class="big" data-again>다시 불러오기</button>' : ''}`;

  // --- 누적
  function totalView() {
    const t = st.total;
    if (!t) return page('누적 기록', '올해 함께 달린 기록', waiting());
    const list = rankAll(t.rows), top = Math.max(1, list[0].total), sum = list.reduce((a, r) => a + r.total, 0), paid = list.reduce((a, r) => a + r.reward, 0);
    const years = `<div class="years" role="group" aria-label="연도 고르기">${t.years.map((y) => `<button data-year="${y}" aria-pressed="${y === (st.year ?? t.year)}">${y}년</button>`).join('')}</div>`;
    if (t.year > t.now || t.today < t.from) return page('누적 기록', `${t.year}년`, `${years}<div class="next">${running}<h2>${t.year}년에도 함께 달려요!</h2><p>${md(t.from)}부터 기록이 쌓여요</p></div>`);
    return page('누적 기록', t.year === t.now ? `${t.year}년 ${weekLabel(t.current)}까지` : `${t.year}년 한 해 기록`, `${years}<p class="src">기록 출처: Garmin</p><div class="sum"><span>9명이 함께 ${(sum / 1000).toFixed(1)}km</span><span class="rust">누적 보상 ${won(paid)}</span></div>
<div class="tot th"><span></span><span></span><span></span><span class="r">달린<br>거리</span><span class="c">30km<br>(총 ${t.weeks}주)</span><span class="c">정모<br>(총 ${t.meets}회)</span><span class="r">받은<br>보상</span></div>
${list.map((r) => `<div class="tot td${r.id === t.me.id ? ' me' : ''}"><span class="n">${r.rank ?? '–'}</span><span class="nm">${esc(r.name)}${r.recovering ? hospital : ''}</span><span class="mini"><i style="width:${(r.total / top * 100).toFixed(1)}%"></i></span><span class="r">${km(r.total)}<small> km</small></span><span class="c">${r.weeks}주</span><span class="c">${r.meets}회</span><span class="r rust">${won(r.reward)}</span></div>`).join('')}
<p class="foot">${t.year === t.now ? '거리와 정모는 오늘까지, 30km와 보상은 끝난 주만 세요' : ''}${s.week?.samples && t.year === t.now ? '<br><span class="rust">지금은 예시 기록이 섞여 있어요</span>' : ''}</p>`);
  }

  // --- 회비
  const title = (e) => (e.kind === 'start' ? '시작 잔액' : e.kind === 'reward' ? `${weekLabel(e.week_start)} 보상` : KINDS[e.kind]) + (e.memo && e.kind !== 'reward' ? `, ${e.memo}` : '');
  function sheetView() {
    const h = st.sheet, n = digits(h.amount), b = st.fund.balance;
    const after = !n && h.kind !== 'adjust' ? b : h.kind === 'cost' ? b - n : h.kind === 'adjust' ? (h.amount === '' ? b : n) : b + n;
    return `<div class="dim"><div class="dialog" role="dialog" aria-modal="true" aria-label="회비 내역 추가"><div class="dt">회비 내역 추가</div>
<div class="two">${Object.entries(KINDS).map(([k, t]) => `<button class="pick" data-kind="${k}" aria-pressed="${h.kind === k}">${t}</button>`).join('')}</div>
<label class="f">${h.kind === 'adjust' ? '실제 통장 잔액 (원)' : '금액 (원)'}<input data-in="amount" inputmode="numeric" placeholder="0" value="${esc(h.amount)}" class="num"></label>
<label class="f">메모<input data-in="memo" maxlength="60" placeholder="${h.kind === 'cost' ? '예: 정모 음료' : '적지 않아도 돼요'}" value="${esc(h.memo)}"></label>
<p class="after">저장하면 잔액이 <span id="after">${money(after)}</span>원이 돼요</p><p class="msg" role="alert">${esc(st.note)}</p>
<div class="act"><button class="gray" data-close>취소</button><button class="go" data-savefund${st.busy ? ' disabled' : ''}>${st.busy ? '저장하고 있어요' : '저장'}</button></div></div></div>`;
  }
  function fundView() {
    const f = st.fund;
    if (!f) return page('회비', '함께 쓰는 돈', waiting());
    let run = 0;
    const rows = f.rows.map((e) => { run += e.amount; return { ...e, run }; }).reverse();
    return page('회비', '함께 쓰는 돈', `<p class="cap">현재 회비 잔액</p><div class="bal">${money(f.balance)}<small>원</small></div>${f.rows.some((e) => e.entry_on < '2027-01-01') ? '<p class="example">예시 내역이에요. 1월부터 새로 시작해요</p>' : ''}
<button class="go wide rp" data-report="last">주별 결산 보기</button>
<div class="lh"><span>입출금 내역</span>${f.admin ? '<button data-sheet>내역 추가</button>' : ''}</div>
${rows.length ? rows.map((e) => `<${e.week_start ? `button data-report="${e.week_start}"` : 'div'} class="le"><span>${esc(title(e))}<br><small>${md(e.entry_on)}${e.kind === 'reward' && e.memo ? `<br>${esc(e.memo)}` : ''}</small></span><span class="r${e.amount < 0 ? '' : ' plus'}">${e.amount < 0 ? '-' : '+'}${money(Math.abs(e.amount))}원<br><small>잔액 ${money(e.run)}원</small></span></${e.week_start ? 'button' : 'div'}>`).join('') : '<p class="wait">아직 내역이 없어요</p>'}`, st.sheet ? sheetView() : '');
  }

  // --- 주별 결산
  const STATE = { confirmed: '확정됐어요. 이 금액대로 보내주세요', planned: '정산 예정이에요. 확정하기 전이라 바뀔 수 있어요', running: '아직 달리는 중이에요. 일요일 밤 11시에 정산해요' };
  function reportView() {
    const p = st.report, r = p.data;
    if (!r) return page('주별 결산', '누구에게 얼마를 보내야 하나요?', waiting());
    const list = rankAll(r.rows), cols = columns(r), late = list.some((x) => x.late), pay = list.filter((x) => x.reward);
    const mark = (on, art) => `<span class="c">${on ? art : '<i>-</i>'}</span>`;
    return page(weekNav('rw', r, '지난주 결산', '다음 주 결산'), `${weekRange(r.start)}\n주별 결산`, `<div class="bar2"><button class="back" data-back2>${chevron('M15 5l-7 7 7 7')}돌아가기</button>${r.sample ? '<span class="tag ex">예시 기록</span>' : ''}</div>
<p class="state ${r.state}">${STATE[r.state]}</p>
<p class="src">기록 출처: Garmin</p><p class="cap">${r.state === 'running' ? '지금까지의 보상' : '보낼 보상'}</p><div class="bal">${money(r.sum)}<small>원</small></div>${r.treasurer && r.state === 'confirmed' ? `<p class="soft">${esc(r.treasurer)}님, 확인 후 송금 부탁드려요. 나중에는 이 기능도 AI로 구현해볼게요</p>` : ''}
<div class="rt th" style="--n:${cols.length + 1}"><span></span><span></span><span class="r">달린<br>거리</span><span class="c">30km<br><em>1만원</em></span>${cols.map((c) => `<span class="c${c.id ? '' : ' none'}">${c.name.replace(' ', '<br>')}<br><em>${c.pay}</em></span>`).join('')}<span class="r">받을<br>보상</span></div>
${list.map((x) => `<div class="rt td" style="--n:${cols.length + 1}"><span class="n">${x.rank ?? '–'}</span><span class="nm">${esc(x.name)}${x.recovering ? hospital : ''}</span><span class="r">${km(x.total)}<small> km</small></span>${mark(x.run > 0, cap)}${cols.map((c) => (c.id ? mark(x.met.includes(c.id), shoeIcon) : '<span></span>')).join('')}<span class="r ${x.reward ? 'rust' : 'zero'}">${won(x.reward)}${x.late ? `<small class="late">지난 정모 ${won(x.late)}</small>` : ''}</span></div>`).join('')}
<div class="rsum"><span>${pay.length}명에게 ${won(r.sum)}</span><span>${r.state === 'confirmed' ? '보낸 뒤 잔액' : '보내면 남는 돈'} ${money(r.balance)}원</span></div>${late ? '<p class="foot">확정한 뒤에 늦게 적은 정모의 보상을 더했어요</p>' : ''}
<p class="msg" role="status">${esc(st.note)}</p>
${r.state === 'running' ? '' : `<button class="go wide" data-share${st.busy ? ' disabled' : ''}>단톡방에 공유하기</button><button class="gray wide2" data-copypay>보낼 금액 글로 복사</button>`}
${!r.admin || r.state === 'running' ? '' : p.ask ? `<div class="ask"><p>${r.state === 'planned' ? `${weekLabel(r.start)} 보상 ${won(r.sum)}을 확정할까요?<br>회비에서 빠지고 금액이 고정돼요.` : '확정을 취소할까요?<br>회비 내역에서도 빠져요. 이미 보낸 돈이 있으면 취소하지 마세요.'}</p><div class="act"><button class="gray" data-askno>아니요</button><button class="go" data-settle${st.busy ? ' disabled' : ''}>${r.state === 'planned' ? '확정하기' : '확정 취소'}</button></div></div>` : `<button class="${r.state === 'planned' ? 'dark' : 'plain'} wide2" data-ask>${r.state === 'planned' ? '이 금액으로 확정하기' : '확정 취소하기'}</button>`}`);
  }
  async function openReport(week) {
    const p = st.report = { week, data: null, ask: false }; st.note = ''; st.error = ''; render();
    try { const r = await call('report', week ? { week } : {}); if (st.report === p) { p.data = r; p.week = r.start; } } catch (e) { st.error = say(e); }
    if (st.report === p) render();
  }
  const payText = (r) => `${weekLabel(r.start)} 보상${r.state === 'confirmed' ? '' : ' (확정 전)'}${r.sample ? ' (예시)' : ''}\n${weekRange(r.start)}\n\n${rankAll(r.rows).filter((x) => x.reward).map((x) => `${x.name} ${won(x.reward)}`).join('\n') || '보낼 보상이 없어요'}\n\n합계 ${won(r.sum)}`;
  async function copy(text) {
    try { await navigator.clipboard.writeText(text); } catch {
      const a = document.createElement('textarea'); a.value = text; a.style.position = 'fixed'; document.body.append(a); a.select();
      const ok = document.execCommand('copy'); a.remove(); if (!ok) throw new Error('server');
    }
  }
  async function share() {
    const r = st.report.data, label = weekLabel(r.start);
    st.busy = true; st.note = '카드를 만들고 있어요'; render();
    try {
      const cards = [await weekCard(r, label, weekRange(r.start)), await totalCard(r.totals, label, r.sample)], names = [`namrun-${r.start}-week.jpg`, `namrun-${r.start}-total.jpg`];
      const raw = cards.map((c) => c.split(',')[1]), N = window.NamrunApp;
      if (N?.shareImages) { if (!N.shareImages(JSON.stringify(raw))) throw new Error('server'); st.note = ''; }
      else if (N?.savePhoto) { if (!raw.every((c, i) => N.savePhoto(c, names[i]))) throw new Error('server'); st.note = '카드 두 장을 갤러리에 저장했어요. 앱을 새 버전으로 바꾸면 카카오톡으로 바로 보낼 수 있어요'; }
      else {
        const files = await Promise.all(cards.map(async (c, i) => new File([await (await fetch(c)).blob()], names[i], { type: 'image/jpeg' })));
        if (navigator.canShare?.({ files })) { await navigator.share({ files }); st.note = ''; }
        else { cards.forEach((c, i) => { const a = document.createElement('a'); a.href = c; a.download = names[i]; a.click(); }); st.note = '카드 두 장을 내려받았어요'; }
      }
    } catch (e) { st.note = e.name === 'AbortError' ? '' : say(e); }
    st.busy = false; if (st.report) render();
  }

  // --- 정모
  const names = (ids) => st.meet.members.filter((m) => ids.includes(m.id)).map((m) => esc(m.name)).join(', ');
  const cur = () => st.meet.list.find((m) => m.id === st.id);
  const mark = (m) => `${at(m.met_on).getUTCFullYear()}년 ${md(m.met_on)}, ${DAYS[dow(m.met_on)][0]}, ${m.place.split(/\s+/)[0]}, ${km(m.distance_m)}km`;
  const back = `<button class="back" data-back2>${chevron('M15 5l-7 7 7 7')}정모 목록</button>`;
  function listView() {
    const L = st.meet.list;
    return page('정모', L.length ? `지금까지 ${L.length}번 모였어요` : '첫 정모를 기록해 보세요', `<button class="go wide" data-new>정모 기록하기</button>
${L.map((m) => `<button class="mi" data-meet="${m.id}"><span class="th2">${m.photos[1] || m.photos[2] ? `<img src="${esc(m.photos[1] || m.photos[2])}" alt="" loading="lazy">` : noPhoto}</span><span class="mt"><b>${weekLabel(mondayOf(m.met_on))} ${DAYS[dow(m.met_on)]} 정모</b><span>${md(m.met_on)}, ${esc(m.place)}, ${km(m.distance_m)}km</span><em>${names(m.who)}</em></span></button>`).join('')}`);
  }
  const person = (art, label, who, cls) => `<div class="ps ${cls}">${art}<div><b>${label}</b><span>${who}</span></div></div>`;
  function detailView() {
    const m = cur(), out = st.meet.members.filter((x) => !m.who.includes(x.id)), by = st.meet.members.find((x) => x.id === (m.updated_by || m.created_by));
    const pics = [1, 2].filter((n) => m.photos[n]);
    return page(md(m.met_on), `${weekLabel(mondayOf(m.met_on))} ${DAYS[dow(m.met_on)]}`, `<div class="bar2">${back}<button class="edit" data-edit>수정</button></div>
${pics.length ? `<div class="pics">${pics.map((n) => `<button data-photo="${n}" aria-label="사진 #${n} 크게 보기"><img src="${esc(m.photos[n])}" alt=""><span>${esc(mark(m))}</span></button>`).join('')}</div>` : ''}
<div class="pl"><span>${esc(m.place)}</span><span class="rust">${km(m.distance_m)}<small> km</small></span></div>${m.note ? `<p class="memo">${esc(m.note)}</p>` : ''}
${person(attend, `참석 ${m.who.length}명`, names(m.who), 'in')}${out.length ? person(absent, `불참 ${out.length}명`, names(out.map((x) => x.id)), 'out') : ''}
<p class="by">${esc(by.name)}님이 ${m.updated_by ? '수정' : '기록'}했어요</p>`, st.photo ? viewer(m, pics) : '');
  }
  const viewer = (m, pics) => `<div class="viewer" role="dialog" aria-modal="true" aria-label="사진 크게 보기"><div class="vt"><span>사진 #${st.photo}</span><button data-close aria-label="닫기"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round"><path d="M5 5l14 14M19 5L5 19"/></svg></button></div><div class="vp"><div><img src="${esc(m.photos[st.photo])}" alt=""><span>${esc(mark(m))}</span></div></div><p class="vn" role="status">${esc(st.note)}</p><div class="act">${pics.length > 1 ? '<button class="dark" data-other>다른 사진</button>' : ''}<button class="go" data-savephoto>휴대폰에 저장</button></div></div>`;

  const found = (d) => st.meet.list.find((m) => m.met_on === d);
  async function openForm(week, day) {
    const on = add(week, day), old = found(on), keep = st.form;
    const f = st.form = { week, day, old, place: old?.place ?? '', km: old ? km(old.distance_m) : '', memo: old?.note ?? '', pay: old?.reward ?? 10000, typing: !!old && day < 5 && ![0, 10000, 20000].includes(old.reward), who: old ? [...old.who] : null, files: {}, ran: keep?.week === week ? keep.ran : null };
    st.view = 'form'; st.note = '';
    render();
    if (!f.ran) { try { f.ran = (await call('ran', { week })).days; } catch { f.ran = [[], [], [], [], [], [], []]; } }
    if (st.form !== f) return;
    if (!f.who) f.who = [...f.ran[day]];
    if (s.tab === 'meet') chips();
  }
  const chipHtml = () => st.meet.members.map((m) => `<button class="pick" data-who2="${m.id}" aria-pressed="${!!st.form.who?.includes(m.id)}">${esc(m.name)}</button>`).join('');
  const chips = () => { const el = $('.chips'); if (el) { el.innerHTML = chipHtml(); label(); } };
  const reward = (f) => (f.day === 5 ? 20000 : f.day === 6 ? 10000 : f.pay);
  const meters = (f) => Math.round(Number(f.km) * 1000) || 0;
  const saveLabel = () => {
    const f = st.form;
    if (st.busy) return st.note || '저장하고 있어요';
    if (add(f.week, f.day) > st.meet.today) return '아직 오지 않은 날이에요';
    if (!f.place.trim() || meters(f) <= 0) return '장소와 거리를 적어주세요';
    if (!f.who?.length) return '참석한 멤버를 골라주세요';
    if (add(f.week, f.day) < st.meet.start) return `${f.who.length}명 참석으로 ${f.old ? '수정' : '저장'} (보상 없음)`;
    return `${f.who.length}명 참석, ${reward(f) ? `한 명당 ${won(reward(f))}` : '보상 없음'}으로 ${f.old ? '수정' : '저장'}`;
  };
  const label = () => { const b = $('[data-savemeet]'); if (b) b.textContent = saveLabel(); };
  function formView() {
    const f = st.form, M = st.meet, wknd = [5, 6], other = f.day < 5;
    const tab = (d) => { const on = add(f.week, d); return `<button class="pick day" data-day="${d}" aria-pressed="${f.day === d}"${on > M.today ? ' disabled' : ''}>${md(on)}<small>${DAYS[d]}${found(on) ? ', 기록 있음' : ''}</small></button>`; };
    const slot = (n) => { const src = f.files[n]?.url || f.old?.photos[n]; return `<label class="slot">${src ? `<img src="${esc(src)}" alt="사진 #${n}">` : ''}<span${src ? ' class="on"' : ''}>사진 #${n}${src ? ' 바꾸기' : ''}</span><input type="file" accept="image/*" data-file="${n}"></label>`; };
    return page('정모 기록', '늦게 적어도 괜찮아요', `${back}<div class="q">언제 모였나요?</div>
<div class="wk"><button data-wk="-7" aria-label="이전 주"${f.week <= M.first ? ' disabled' : ''}>${chevron('M15 5l-7 7 7 7')}</button><span>${weekLabel(f.week)}</span><button data-wk="7" aria-label="다음 주"${f.week >= M.current ? ' disabled' : ''}>${chevron('M9 5l7 7-7 7')}</button></div>
<div class="three">${wknd.map(tab).join('')}<button class="pick day" data-day="other" aria-pressed="${other}">다른 날<small>공휴일 등</small></button></div>
${other ? `<div class="ob"><div>날짜</div><div class="five">${[0, 1, 2, 3, 4].map((d) => { const on = add(f.week, d); return `<button class="pick" data-day="${d}" aria-pressed="${f.day === d}"${on > M.today ? ' disabled' : ''}>${DAYS[d][0]}<b>${at(on).getUTCDate()}</b></button>`; }).join('')}</div>${f.old ? '<div class="rust">이날은 이미 기록이 있어요</div>' : ''}<div class="gap">참석 보상</div><div class="four">${[['없음', 0], ['1만원', 10000], ['2만원', 20000], ['직접 입력', -1]].map(([t, v]) => `<button class="pick" data-pay="${v}" aria-pressed="${v < 0 ? f.typing : !f.typing && f.pay === v}">${t}</button>`).join('')}</div>${f.typing ? `<label class="f">한 명당 금액 (원)<input data-in="pay" inputmode="numeric" placeholder="15,000" value="${f.pay ? money(f.pay) : ''}"></label>` : ''}</div>` : ''}
<div class="pk"><label class="f">장소<input data-in="place" maxlength="40" placeholder="예: 남산 북측순환로" value="${esc(f.place)}"></label><label class="f">거리 (km)<input data-in="km" inputmode="decimal" placeholder="16.9" value="${esc(f.km)}"></label></div>
<div class="q">누가 나왔나요?</div><p class="hint">${f.old ? '이미 적은 기록을 고치고 있어요' : '이날 달린 멤버를 미리 골라뒀어요'}</p><div class="three chips">${chipHtml()}</div>
<div class="q">사진</div><div class="two">${slot(1)}${slot(2)}</div>
<label class="f">한마디<input data-in="memo2" maxlength="100" placeholder="오늘 정모는 어땠나요?" value="${esc(f.memo)}"></label>
<p class="msg" role="alert">${esc(st.busy ? '' : st.note)}</p><button class="go wide" data-savemeet${st.busy ? ' disabled' : ''}>${esc(saveLabel())}</button>`);
  }
  function meetView() {
    if (!st.meet) return page('정모', '함께 달린 날', waiting());
    if (st.view === 'form') return formView();
    if (st.view === 'detail' && cur()) return detailView();
    return listView();
  }

  /** 사진을 줄이고 다시 그려서 위치 정보를 없앤다 */
  async function shrink(file) {
    const url = URL.createObjectURL(file), img = new Image();
    try { img.src = url; await img.decode(); } catch { URL.revokeObjectURL(url); throw new Error('photo'); }
    const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
    const data = c.toDataURL('image/jpeg', 0.82);
    return { url: data, data: data.split(',')[1] };
  }
  async function saveMeet() {
    const f = st.form;
    if (st.busy || add(f.week, f.day) > st.meet.today || !f.place.trim() || meters(f) <= 0 || !f.who?.length) return;
    st.busy = true; st.note = ''; render();
    let id = f.old?.id;
    try {
      id = (await call('meet_save', { id: id ?? null, met_on: add(f.week, f.day), place: f.place, distance_m: meters(f), note: f.memo, reward: reward(f), who: f.who })).id;
      for (const n of [1, 2]) if (f.files[n]) { st.note = `사진 #${n} 올리고 있어요`; render(); await call('meet_photo', { id, slot: n, data: f.files[n].data }); delete f.files[n]; }
      st.meet = await call('meets');
      st.id = id; st.view = 'detail'; st.form = null; st.note = '';
    } catch (e) {
      st.note = say(e);
      // 글은 저장됐는데 사진만 실패했으면, 다시 누를 때 수정으로 이어지게 한다.
      if (id && !f.old) { try { st.meet = await call('meets'); f.old = found(add(f.week, f.day)); st.note = '기록은 저장했고 사진은 못 올렸어요. 다시 눌러주세요'; } catch { /* 그대로 둔다 */ } }
    }
    st.busy = false; render(); $('.sheet').scrollTop = st.view === 'form' ? 1e6 : 0;
  }
  async function savePhoto() {
    const m = cur();
    st.note = '저장하고 있어요'; render();
    try {
      const url = URL.createObjectURL(await (await fetch(m.photos[st.photo])).blob()), img = new Image();
      img.src = url; await img.decode();
      const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = img.naturalWidth; c.height = img.naturalHeight;
      g.drawImage(img, 0, 0); URL.revokeObjectURL(url);
      const size = Math.round(c.width / 24), pad = Math.round(c.width / 32);
      g.font = `${size}px Jua, sans-serif`; g.textAlign = 'right'; g.fillStyle = '#fff'; g.shadowColor = 'rgba(0,0,0,.75)'; g.shadowBlur = size / 4; g.shadowOffsetY = size / 14;
      g.fillText(mark(m), c.width - pad, c.height - pad, c.width - pad * 2);
      const data = c.toDataURL('image/jpeg', 0.92), name = `namrun-${m.met_on}-${st.photo}.jpg`;
      if (window.NamrunApp) {
        if (!window.NamrunApp.savePhoto) throw new Error('update');
        if (!window.NamrunApp.savePhoto(data.split(',')[1], name)) throw new Error('server');
        st.note = '갤러리에 저장했어요';
      } else {
        const file = new File([await (await fetch(data)).blob()], name, { type: 'image/jpeg' });
        if (/iPhone|iPad/.test(navigator.userAgent) && navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file] }); st.note = ''; }
        else { const a = document.createElement('a'); a.href = data; a.download = name; a.click(); st.note = '내려받기에 저장했어요'; }
      }
    } catch (e) { st.note = e.name === 'AbortError' ? '' : say(e); }
    render();
  }

  // 휴대폰의 뒤로 가기로 한 단계씩 닫히게 한다
  const push = () => history.pushState({ namrun: 1 }, '');
  function pop() {
    st.note = '';
    if (st.photo) st.photo = 0; else if (st.report) { st.report = null; if (s.tab === 'fund') load('fund'); } else if (st.sheet) st.sheet = null;
    else if (s.tab === 'meet' && st.view === 'form') { st.view = st.form?.from === 'detail' ? 'detail' : 'list'; st.form = null; }
    else if (s.tab === 'meet' && st.view === 'detail') st.view = 'list';
    else return;
    render();
  }
  window.addEventListener('popstate', () => { if (!st.busy) pop(); });

  const ACT = { total: 'total', fund: 'fund', meet: 'meets' };
  async function load(tab) {
    st.error = '';
    const year = st.year;
    try {
      const got = await call(ACT[tab], tab === 'total' && year ? { year } : undefined);
      if (tab === 'total' && year !== st.year) return; // 그사이 다른 해를 골랐다
      st[tab] = got;
      // 사진 주소는 곧 만료되므로 빼고 기억한다.
      if (tab === 'meet') keep.set(tab, { ...got, list: got.list.map((m) => ({ ...m, photos: {} })) });
      else if (tab !== 'total' || got.year === got.now) keep.set(tab, got);
    } catch (e) { if (e.message === 'device') throw e; st.error = say(e); }
    if (s.tab === tab && !st.sheet && !st.form && !st.photo && !st.report) render();
  }
  return {
    has: (tab) => tab in ACT,
    forget: () => { st.total = st.fund = st.meet = null; },
    /** 상세, 기록 중, 창이 열린 상태. 이때는 옆으로 밀어도 탭을 옮기지 않는다. */
    writing: () => !!st.form || !!st.sheet,
    reporting: () => !!st.report,
    reportView,
    inside: () => !!st.report || st.view !== 'list' || !!st.sheet || !!st.photo,
    view: (tab) => ({ total: totalView, fund: fundView, meet: meetView }[tab]()),
    load,
    reset() { if (st.total && st.total.year !== st.total.now) st.total = null; Object.assign(st, { report: null, year: null, sheet: null, view: 'list', form: null, photo: 0, note: '', error: '' }); },
    input(el) {
      const k = el.dataset.in; if (!k) return;
      if (k === 'amount') {
        st.sheet.amount = el.value = digits(el.value) || /0/.test(el.value) ? money(digits(el.value)) : '';
        const n = digits(el.value), b = st.fund.balance, q = st.sheet.kind;
        $('#after').textContent = money(el.value === '' ? b : q === 'cost' ? b - n : q === 'adjust' ? n : b + n);
      } else if (k === 'memo') st.sheet.memo = el.value;
      else if (k === 'pay') { st.form.pay = Math.min(1000000, digits(el.value)); el.value = st.form.pay ? money(st.form.pay) : ''; label(); }
      else if (k === 'km') { st.form.km = el.value = el.value.replace(',', '.').replace(/[^0-9.]/g, ''); label(); }
      else if (k === 'place') { st.form.place = el.value; label(); }
      else if (k === 'memo2') st.form.memo = el.value;
    },
    async file(el) {
      const f = st.form, file = el.files[0]; if (!file || !f) return;
      try { f.files[el.dataset.file] = await shrink(file); st.note = ''; } catch (e) { st.note = say(e); }
      if (st.form === f) render();
    },
    /** 새 정모 알림을 눌렀을 때 그 정모를 바로 연다. */
    async openMeet(id) {
      await load('meet');
      if (s.tab !== 'meet' || st.view !== 'list' || !st.meet?.list.some((m) => m.id === id)) return;
      await this.click({ meet: id });
    },
    async click(d) {
      if ('again' in d) { if (st.report) openReport(st.report.week); else load(s.tab); }
      else if (d.report) { push(); await openReport(d.report === 'last' ? undefined : d.report); }
      else if (d.rw) await openReport(add(st.report.data.start, Number(d.rw)));
      else if ('share' in d) await share();
      else if ('copypay' in d) { try { await copy(payText(st.report.data)); st.note = '복사했어요. 카카오톡에 붙여 넣어주세요'; } catch (e) { st.note = say(e); } render(); }
      else if ('ask' in d) { st.report.ask = true; st.note = ''; render(); $('.sheet').scrollTop = 1e6; }
      else if ('askno' in d) { st.report.ask = false; render(); }
      else if ('settle' in d) {
        const p = st.report; st.busy = true; render();
        try { p.data = await call('settle', { week: p.data.start, undo: p.data.state === 'confirmed' }); st.note = p.data.state === 'confirmed' ? '확정했어요. 단톡방에 공유해 주세요' : '확정을 취소했어요'; } catch (e) { st.note = say(e); }
        p.ask = false; st.busy = false; if (st.report === p) render();
      }
      else if (d.year) { st.year = Number(d.year); render(); await load('total'); }
      else if ('sheet' in d) { st.sheet = { kind: 'dues', amount: '', memo: '' }; st.note = ''; push(); render(); }
      else if ('close' in d || 'back2' in d) history.back();
      else if (d.kind) { st.sheet.kind = d.kind; st.note = ''; render(); }
      else if ('savefund' in d) {
        const h = st.sheet;
        if (h.amount === '' || (!digits(h.amount) && h.kind !== 'adjust')) { st.note = '금액을 적어주세요'; return render(); }
        st.busy = true; st.note = ''; render();
        try { st.fund = await call('fund_add', { kind: h.kind, amount: digits(h.amount), memo: h.memo }); st.busy = false; history.back(); return; } catch (e) { st.note = say(e); }
        st.busy = false; render();
      } else if ('new' in d) {
        const M = st.meet, wd = dow(M.today); push();
        // 이번 주말이 아직 안 왔으면 지난 토요일부터 보여준다
        const w = wd >= 5 || M.current === M.first ? M.current : add(M.current, -7);
        await openForm(w, add(w, 5) <= M.today ? 5 : Math.min(4, wd));
      } else if (d.meet) { st.id = d.meet; st.view = 'detail'; push(); render(); $('.sheet').scrollTop = 0; }
      else if ('edit' in d) { const m = cur(); push(); const p = openForm(mondayOf(m.met_on), dow(m.met_on)); st.form.from = 'detail'; await p; }
      else if (d.wk) {
        const f = st.form, w = add(f.week, Number(d.wk)); let day = f.day; const from = f.from;
        if (add(w, day) > st.meet.today) day = Math.min(4, dow(st.meet.today));
        const p = openForm(w, day); st.form.from = from; await p;
      } else if (d.day) {
        const f = st.form, from = f.from; let day = Number(d.day);
        if (d.day === 'other') { if (f.day < 5) return; day = [0, 1, 2, 3, 4].find((x) => found(add(f.week, x))) ?? (add(f.week, 4) <= st.meet.today ? 4 : dow(st.meet.today)); }
        const p = openForm(f.week, day); st.form.from = from; await p;
      } else if (d.pay) { const f = st.form; f.typing = d.pay === '-1'; if (!f.typing) f.pay = Number(d.pay); render(); }
      else if (d.who2) { const f = st.form, id = Number(d.who2); f.who ??= []; f.who = f.who.includes(id) ? f.who.filter((x) => x !== id) : [...f.who, id]; chips(); }
      else if ('savemeet' in d) await saveMeet();
      else if (d.photo) { st.photo = Number(d.photo); st.note = ''; push(); render(); }
      else if ('other' in d) { st.photo = 3 - st.photo; st.note = ''; render(); }
      else if ('savephoto' in d) await savePhoto();
    },
  };
}
