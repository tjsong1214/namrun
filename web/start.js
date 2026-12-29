import { absent, cap, logo, running, scene, shoeIcon } from './art.js';
const $ = (id) => document.getElementById(id);
$('hero').insertAdjacentHTML('afterbegin', scene); $('logo').innerHTML = logo;
$('run').innerHTML = running; $('friend').innerHTML = running; $('hat').innerHTML = cap; $('shoe').innerHTML = shoeIcon; $('sleep').innerHTML = absent;
// 초대 코드는 주소의 # 뒤에만 있고 이 페이지에는 적지 않는다.
const found = new URLSearchParams(location.hash.slice(1)).get('i'), code = found && /^[\w-]{8,64}$/.test(found) ? found : '';
if (code) { $('join').href = `namrun://join?i=${code}`; $('join').hidden = false; $('nojoin').hidden = true; }
// 초대받은 사람에게는 지금 앱에 들어 있는 화면, 다른 사람에게는 지어낸 화면
window.addEventListener('message', (e) => { if (e.origin === location.origin && e.data?.namrun === 'real') $('note').textContent = '지금 앱에 들어 있는 12월 시험 화면이에요. 기록과 금액에는 예시가 섞여 있어요'; });
for (const f of document.querySelectorAll('iframe[data-screen]')) f.src = `./?demo=${f.dataset.screen}${code ? `#i=${code}` : ''}`;
if (/KAKAOTALK/i.test(navigator.userAgent)) { $('external').href = `kakaotalk://web/openExternal?url=${encodeURIComponent(location.href)}`; $('kakao').hidden = false; }
