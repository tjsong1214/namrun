import { logo, scene, running } from './art.js';
const $ = (id) => document.getElementById(id);
$('hero').insertAdjacentHTML('afterbegin', scene); $('logo').innerHTML = logo; $('run').innerHTML = running;
// 초대 코드는 주소의 # 뒤에만 있고 이 페이지에는 적지 않는다.
const code = new URLSearchParams(location.hash.slice(1)).get('i');
if (code && /^[\w-]{8,64}$/.test(code)) { $('join').href = `namrun://join?i=${code}`; $('join').hidden = false; $('nojoin').hidden = true; }
if (/KAKAOTALK/i.test(navigator.userAgent)) { $('external').href = `kakaotalk://web/openExternal?url=${encodeURIComponent(location.href)}`; $('kakao').hidden = false; }
