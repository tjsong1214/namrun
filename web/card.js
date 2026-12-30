// 단톡방에 올리는 결과 카드 두 장. 확정한 시안(480x720)을 그대로 그린다.
import { cap, cardScene, logo, shoeIcon } from './art.js';
import { GOAL, km, rankAll, won } from './calc.js';
const W = 480, H = 720, K = 2.25, INK = '#143F33', RUST = '#B8430C', SOFT = '#5F7A6F';
export const dayOf = (d) => '월화수목금토일'[(new Date(d + 'T00:00:00Z').getUTCDay() + 6) % 7];

function picture(svg, w, h) {
  const img = new Image();
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg.replace(/^<svg[^>]*?viewBox="([^"]+)"[^>]*>/, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="$1" width="${w * K}" height="${h * K}">`).replace(/<text.*?<\/text>/g, ''));
  return img.decode().then(() => img);
}
async function base(title, sub, texts) {
  await Promise.all([document.fonts.load('18px Jua', texts + title + sub + '기록 출처: Garmin'), document.fonts.load('italic 800 18px Rubik', 'RUNNING CLUB')]);
  const c = document.createElement('canvas'); c.width = W * K; c.height = H * K;
  const g = c.getContext('2d'); g.scale(K, K); g.textBaseline = 'middle';
  const [scene, mark, hat, shoe] = await Promise.all([picture(cardScene, 480, 230), picture(logo, 2005 * 44 / 530, 44), picture(cap, 25, 16), picture(shoeIcon, 34, 21)]);
  g.fillStyle = '#CBE6F4'; g.fillRect(0, 0, W, H); g.drawImage(scene, 0, 0, 480, 230); g.drawImage(mark, 28, 22, 2005 * 44 / 530, 44);
  const u = 44 / 530; g.fillStyle = INK; g.textBaseline = 'alphabetic'; g.font = `italic 800 ${176 * u}px Rubik, sans-serif`; g.fillText('RUNNING', 28 + 1135 * u, 22 + 274 * u); g.fillText('CLUB', 28 + 1115 * u, 22 + 482 * u); g.textBaseline = 'middle';
  const T = (s, x, y, size, align = 'left', color = INK) => { g.font = `${size}px Jua, 'Noto Sans KR', sans-serif`; g.textAlign = align; g.fillStyle = color; g.fillText(s, x, y); return g.measureText(s).width; };
  T(title, 28, 104, 38); T(sub, 28, 137, 16); T('기록 출처: Garmin', 28, 160, 14);
  g.fillStyle = '#fff'; g.beginPath(); g.roundRect(0, 184, W, H, 28); g.fill();
  const line = (y, color, h) => { g.fillStyle = color; g.fillRect(28, y, 424, h); };
  const dist = (m, right, y) => { const w = T(' km', right, y + 2, 13, 'right'); T(km(m), right - w, y, 18, 'right'); };
  return { c, g, T, line, dist, hat, shoe };
}

/** 표에 넣을 정모 칸: 토요일과 일요일은 항상, 다른 날은 있을 때만 */
export function columns(r) {
  const at = (d) => r.meets.find((m) => dayOf(m.met_on) === d);
  const other = r.meets.filter((m) => !'토일'.includes(dayOf(m.met_on)));
  return [...other.map((m) => ({ id: m.id, name: `${dayOf(m.met_on)} 정모`, pay: won(m.reward) })), ...['토', '일'].map((d) => ({ id: at(d)?.id, name: `${d} 정모`, pay: at(d) ? won(at(d).reward) : '없는 주' }))];
}

export async function weekCard(r, label, range) {
  const list = rankAll(r.rows), cols = columns(r), n = cols.length + 1;
  const sub = range + (r.state === 'confirmed' ? '' : ', 확정 전') + (r.sample ? ', 예시 기록' : '');
  const b = await base(`${label} 결과`, sub, list.map((x) => x.name).join('') + '이번 주달린 거리30km 달성토일월화수목금정모없는 주만원보상총회비잔액0123456789.,-명이함께미션지난포함');
  const { g, T, line, dist, hat, shoe } = b, x0 = n > 3 ? 204 : 217, x1 = n > 3 ? 378 : 348, X = (i) => x0 + (x1 - x0) * i / (n - 1), small = n > 4 ? 11 : 13;
  T(`9명이 함께 ${(list.reduce((a, x) => a + x.total, 0) / 1000).toFixed(1)}km`, 28, 212, 18); T(`${list.filter((x) => x.total >= GOAL).length}명 미션 달성`, 452, 212, 18, 'right');
  T('이번 주', 180, 243, 13, 'right'); T('달린 거리', 180, 260, 13, 'right'); T(n > 3 ? '30km' : '30km 달성', X(0), 243, small, 'center'); T('1만원', X(0), 260, small, 'center', RUST);
  cols.forEach((c, i) => { T(c.name, X(i + 1), 243, small, 'center', c.id ? INK : SOFT); T(c.pay, X(i + 1), 260, small, 'center', c.id ? RUST : SOFT); });
  T('이번 주', 452, 243, 13, 'right'); T('보상', 452, 260, 13, 'right'); line(274, INK, 2);
  list.forEach((x, i) => {
    const y = 276 + 38 * i + 19;
    T(x.rank ?? '–', 28, y, 18); T(x.name, 55, y, 18); dist(x.total, 180, y);
    const mark = (on, k, img, w, h) => (on ? g.drawImage(img, X(k) - w / 2, y - h / 2, w, h) : T('-', X(k), y, 18, 'center', '#9DB5AA'));
    mark(x.run > 0, 0, hat, 25, 16); cols.forEach((c, k) => { if (c.id) mark(x.met.includes(c.id), k + 1, shoe, 34, 21); });
    T(won(x.reward), 452, y, 18, 'right', x.reward ? RUST : SOFT); line(276 + 38 * (i + 1) - 1, '#E3EDE8', 1);
  });
  T(`보상 총 ${won(r.sum)}`, 28, 645, 18); T(`회비 잔액 ${r.balance.toLocaleString('ko-KR')}원`, 452, 645, 18, 'right');
  const late = list.reduce((a, x) => a + x.late, 0); if (late) T(`지난 정모 보상 ${won(late)} 포함 (${list.filter((x) => x.late).map((x) => `${x.name} ${won(x.late)}`).join(', ')})`, 28, 675, 14, 'left', SOFT);
  return b.c.toDataURL('image/jpeg', 0.93);
}

export async function totalCard(t, label, sample) {
  const list = rankAll(t.rows), top = Math.max(1, list[0].total), md = `${Number(t.from.slice(5, 7))}월 ${Number(t.from.slice(8))}일`;
  const b = await base(`${t.year}년 누적`, `${label}까지${sample ? ', 예시 기록' : ''}`, list.map((x) => x.name).join('') + '누적거리보상정모총주회만원명이함께부터동안의기록이에요0123456789.,–()km');
  const { g, T, line, dist } = b, right = 278, C = [315, 381];
  T(`9명이 함께 ${(list.reduce((a, x) => a + x.total, 0) / 1000).toFixed(1)}km`, 28, 212, 18); T(`누적 보상 ${won(list.reduce((a, x) => a + x.reward, 0))}`, 452, 212, 18, 'right');
  T('누적', right, 243, 13, 'right'); T('거리', right, 260, 13, 'right'); T('30km', C[0], 243, 13, 'center'); T(`(총 ${t.weeks}주)`, C[0], 260, 13, 'center', '#4E6A60'); T('정모', C[1], 243, 13, 'center'); T(`(총 ${t.meets}회)`, C[1], 260, 13, 'center', '#4E6A60'); T('누적', 452, 243, 13, 'right'); T('보상', 452, 260, 13, 'right'); line(274, INK, 2);
  list.forEach((x, i) => {
    const y = 276 + 38 * i + 19;
    T(x.rank ?? '–', 28, y, 18); T(x.name, 56, y, 18);
    for (const [w, c] of [[88, '#EDF3EF'], [88 * x.total / top, '#74C3A0']]) if (w) { g.fillStyle = c; g.beginPath(); g.roundRect(104, y - 8, w, 16, Math.min(5, w / 2)); g.fill(); }
    dist(x.total, right, y); T(`${x.weeks}주`, C[0], y, 18, 'center'); T(`${x.meets}회`, C[1], y, 18, 'center'); T(won(x.reward), 452, y, 18, 'right', x.reward ? RUST : SOFT); line(276 + 38 * (i + 1) - 1, '#E3EDE8', 1);
  });
  T(`${md}부터 ${t.weeks}주 동안의 기록이에요`, 28, 645, 18);
  return b.c.toDataURL('image/jpeg', 0.93);
}
