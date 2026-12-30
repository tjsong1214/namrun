// 가민 계정 연결: 버튼, 동의 화면, 연결 끊기
const CONSENT = '2026-12-30'; // 동의 내용을 바꾸면 서버와 함께 올린다
const check = '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.500l5 5L19.500 7"/></svg>';

export function makeLink({ s, api, render, esc, say, chevron, logo, scene, nav, off }) {
  const st = { ready: false, connected: false, open: false, agreed: false, busy: false, msg: '', cut: false };
  // 안드로이드 앱은 이미 기록을 보내므로 관리자가 시험할 때만 보인다.
  const show = () => !off && st.ready && s.week && (!window.NamrunApp || s.week.me.admin);
  const item = (h, p) => `<li><b>${h}</b><span>${p}</span></li>`;
  return {
    opened: () => st.open,
    close() { st.open = false; st.agreed = false; st.msg = ''; },
    async load() {
      if (off || !s.token) return;
      try {
        const r = await api('status', {}, 'garmin');
        const changed = st.ready !== r.ready || st.connected !== r.connected || st.busy;
        Object.assign(st, { ready: r.ready, connected: r.connected, busy: false });
        if (r.connected && st.open) this.close();
        if (changed && s.tab === 'week' && !s.done) render();
      } catch { /* 연결 기능이 없어도 다른 화면은 그대로 쓴다 */ }
    },
    bar: () => (show() && !st.connected ? '<button class="upd" data-link="open"><span>가민 연결하기<small>한 번만 연결하면 기록이 저절로 들어와요</small></span><b>연결</b></button>' : ''),
    foot: () => (show() && st.connected ? `<p class="lk">${st.cut ? '끊으면 새 기록이 들어오지 않아요' : '가민과 연결되어 있어요'}<button data-link="${st.cut ? 'cut' : 'ask'}">${st.cut ? '그래도 끊기' : '연결 끊기'}</button></p>` : ''),
    view: () => `${scene}<header class="head">${logo}<h1 class="tab">가민 연결</h1><p>연결하기 전에 확인해 주세요</p></header><main class="sheet"><button class="back" data-link="close">${chevron('M15 5l-7 7 7 7')}돌아가기</button>
<ul class="terms">
${item('무엇을 받나요?', '달리기, 트레드밀, 하이킹의 시작 시각, 운동 시간, 거리만 저장해요. 위치나 심박 등 다른 내용은 저장하지 않아요.')}
${item('어디에 쓰나요?', '거리 순위와 주 30km 달성, 보상을 계산해요. 이름과 거리, 보상은 크루 멤버만 볼 수 있어요.')}
${item('인공지능을 쓰나요?', '가민이 보낸 기록은 인공지능으로 처리하지 않고, 학습에도 쓰지 않아요.')}
${item('그만두고 싶으면?', '이번 주 화면 맨 아래나 가민 커넥트에서 언제든 연결을 끊을 수 있어요. 지난 기록 삭제는 관리자에게 말해주세요.')}
${item('꼭 알아두세요', '이 앱은 크루가 친목으로 만든 앱이고 가민이 만들거나 보증하지 않아요. 기록이 빠지거나 틀려도 가민에 책임을 묻지 않아요.')}
</ul>
<a class="plink" href="./privacy.html#ko" target="_blank" rel="noopener">개인정보 처리방침 보기</a>
<button class="agree" role="checkbox" aria-checked="${st.agreed}" data-link="agree"><i>${st.agreed ? check : ''}</i>위 내용을 읽었고 동의해요</button>
<p class="msg" role="alert">${esc(st.msg)}</p>
<button class="big" data-link="start"${st.busy ? ' disabled' : ''}>${st.busy ? '가민으로 가고 있어요' : '동의하고 가민으로 가기'}</button>
<p class="soft after">가민 화면에 ‘검증되지 않은 앱’이라는 말이 나올 수 있어요. 앱 이름이 Namsan Running Club인지 확인해 주세요.</p></main>${nav()}`,
    async click(what) {
      if (what === 'open') { st.open = true; st.agreed = false; st.msg = ''; }
      else if (what === 'close') this.close();
      else if (what === 'agree') { st.agreed = !st.agreed; st.msg = ''; }
      else if (what === 'ask') { st.cut = true; setTimeout(() => { if (st.cut) { st.cut = false; if (s.tab === 'week' && !st.open) render(); } }, 6000); }
      else if (what === 'cut') { st.cut = false; try { st.connected = (await api('unlink', {}, 'garmin')).connected; } catch { /* 그대로 둔다 */ } }
      else if (what === 'start') {
        if (!st.agreed) st.msg = '읽어보고 동의 칸을 눌러주세요';
        else {
          st.busy = true; st.msg = ''; render();
          try {
            const { url } = await api('start', { consent: CONSENT }, 'garmin');
            if (!url.startsWith('https://connect.garmin.com/')) throw new Error('server');
            location.href = url;
            setTimeout(() => { st.busy = false; if (st.open) render(); }, 8000);
            // 아이폰은 가민 창이 앱 위에 따로 열려서, 돌아온 것을 알 수 없다. 10분 동안 확인한다.
            const until = Date.now() + 600000, timer = setInterval(() => { if (!st.open || Date.now() > until) clearInterval(timer); else if (!document.hidden) this.load(); }, 5000);
            return;
          } catch (e) { st.busy = false; st.msg = say(e); }
        }
      }
      render();
    },
  };
}
