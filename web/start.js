import { absent, cap, logo, running, scene, shoeIcon } from './art.js';
const $ = (id) => document.getElementById(id);
$('hero').insertAdjacentHTML('afterbegin', scene); $('logo').innerHTML = logo;
$('run').innerHTML = running; $('friend').innerHTML = running; $('hat').innerHTML = cap; $('shoe').innerHTML = shoeIcon; $('sleep').innerHTML = absent;
// 초대 코드는 주소의 # 뒤에만 있고 이 페이지에는 적지 않는다.
const found = new URLSearchParams(location.hash.slice(1)).get('i'), code = found && /^[\w-]{8,64}$/.test(found) ? found : '';
if (code) { $('join').href = `namrun://join?i=${code}`; $('join').hidden = false; $('nojoin').hidden = true; $('ios').href = `./#i=${code}`; $('ios').hidden = false; $('noios').hidden = true; }
for (const f of document.querySelectorAll('iframe[data-screen]')) f.src = `./?demo=${f.dataset.screen}`;
if (/KAKAOTALK/i.test(navigator.userAgent)) { $('external').href = `kakaotalk://web/openExternal?url=${encodeURIComponent(location.href)}`; $('kakao').hidden = false; }

// 아이폰으로 보면 아이폰 순서를 먼저 보여준다.
if (/iPhone|iPad|iPod/.test(navigator.userAgent)) $('android').before($('iphone'));
