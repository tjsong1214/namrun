// 소개 페이지에 보여주는 화면용 가짜 자료. 이름과 숫자 모두 지어낸 것이다.
import { sample } from './preview.js';
const NAMES = ['민준', '서준', '도윤', '예준', '시우', '하준', '지호', '주원', '건우'];
const members = NAMES.map((name, i) => ({ id: i + 1, name }));
const cal = { first: '2027-01-04', current: '2027-01-11', today: '2027-01-16', me: { id: 9 } };
const meet = (id, met_on, place, distance_m, note, who, by) => ({ id, met_on, place, distance_m, note, reward: 20000, created_by: by, updated_by: null, who, photos: {} });
const API = 'https://tvipnuqykhlqhzkijhfo.supabase.co/functions/v1/crew';
export async function demoApi(action, data, invite) {
  // 초대받은 사람에게는 시험 기간 동안 지금 앱에 들어 있는 화면을 보여준다. 안 되면 지어낸 자료로 보여준다.
  if (invite) {
    try {
      const r = await fetch(API, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'intro', view: action, invite }) });
      if (r.ok) { window.parent?.postMessage?.({ namrun: 'real' }, location.origin); return await r.json(); }
    } catch { /* 아래의 지어낸 자료 */ }
  }
  if (action === 'week') return sample({ me: { id: 9 }, rows: members }, data.week ?? '2027-01-04');
  if (action === 'total') {
    const T = [[75600, 2, 3, 70000], [66400, 2, 3, 70000], [74200, 2, 3, 70000], [38000, 1, 2, 40000], [41900, 0, 2, 30000], [62900, 2, 3, 70000], [40500, 0, 2, 40000], [19400, 0, 1, 10000], [56500, 1, 2, 40000]];
    return { ...cal, year: 2027, years: [2027, 2028, 2029], now: 2027, from: cal.first, weeks: 2, meets: 3, rows: members.map((m, i) => ({ ...m, total: T[i][0], weeks: T[i][1], meets: T[i][2], reward: T[i][3] })) };
  }
  if (action === 'fund') {
    const rows = [['2027-01-04', 'start', 3270000, '', null], ['2027-01-10', 'reward', -270000, '30km 5명 5만원, 정모 15명 22만원', '2027-01-04'], ['2027-01-13', 'interest', 1200, '', null], ['2027-01-16', 'cost', -21200, '정모 음료', null]];
    return { admin: false, balance: 2980000, weeks: null, rows: rows.map(([entry_on, kind, amount, memo, week_start], id) => ({ id, entry_on, kind, amount, memo, week_start })) };
  }
  if (action === 'meets') return { ...cal, members, list: [meet('a', '2027-01-16', '남산 북측순환로', 16900, '춥지만 끝까지 함께 달렸어요', [1, 2, 3, 4, 6, 7], 2), meet('b', '2027-01-10', '한강공원', 10200, '올해 첫 일요일 정모', [1, 2, 3, 4, 5, 6, 8, 9], 8), meet('c', '2027-01-09', '남산 북측순환로', 12000, '2027년 첫 정모', [1, 2, 3, 5, 6, 7, 9], 9)] };
  if (action === 'report') {
    const w = sample({ me: { id: 9 }, rows: members }, '2027-01-04'), rows = w.rows.map((r) => ({ id: r.id, name: r.name, recovering: false, total: r.days.reduce((a, b) => a + b, 0), run: 0, late: 0, reward: r.reward, met: [r.days[5] && 's', r.days[6] && 'u'].filter(Boolean) }));
    for (const r of rows) r.run = r.total >= 30000 ? 10000 : 0;
    return { first: cal.first, current: cal.current, start: cal.first, state: 'confirmed', admin: false, treasurer: '주원', sample: false, meets: [{ id: 's', met_on: '2027-01-09', reward: 20000 }, { id: 'u', met_on: '2027-01-10', reward: 10000 }], rows, sum: 270000, balance: 3000000, totals: null };
  }
  throw new Error('server');
}
