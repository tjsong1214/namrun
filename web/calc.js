// 확정한 계산 규칙. 거리는 미터, 날짜는 'YYYY-MM-DD'(한국 시간).
export const GOAL = 30000;
const DAY = 86400000;
const at = (d) => new Date(d + 'T00:00:00Z');
export const add = (d, n) => new Date(at(d).getTime() + n * DAY).toISOString().slice(0, 10);

/** 그 주 목요일이 속한 달의 주차 */
export function weekLabel(start) {
  const t = at(add(start, 3));
  return `${t.getUTCMonth() + 1}월 ${Math.ceil(t.getUTCDate() / 7)}주`;
}
export function weekRange(start) {
  const a = at(start), b = at(add(start, 6)), m = b.getUTCMonth();
  return `${a.getUTCMonth() + 1}월 ${a.getUTCDate()}일~${m === a.getUTCMonth() ? '' : m + 1 + '월 '}${b.getUTCDate()}일`;
}
export function weekStatus({ start, today, first, confirmed }) {
  if (today < first) return `${at(first).getUTCMonth() + 1}월 ${at(first).getUTCDate()}일에 출발해요`;
  if (confirmed) return '결과가 확정됐어요';
  const left = Math.round((at(add(start, 6)) - at(today)) / DAY);
  if (left < 0) return '정산을 기다리고 있어요';
  return left === 0 ? '오늘이 마지막 날이에요' : left === 1 ? '하루 남았어요' : `${left}일 남았어요`;
}
/** 30km가 안 됐는데 반올림해서 30.0으로 보이지 않게 한다 */
export function km(m) {
  const v = (m / 1000).toFixed(1);
  return m < GOAL && v === '30.0' ? '29.9' : v;
}
export const won = (n) => (n && n % 10000 === 0 ? `${n / 10000}만원` : `${n.toLocaleString('ko-KR')}원`);

/** 순위표. 거리가 같으면 멤버 순서(서버가 준 순서)를 따른다. */
export function board(rows) {
  const list = rows.map((r) => ({ ...r, total: r.days.reduce((a, b) => a + b, 0) })).sort((a, b) => b.total - a.total);
  const full = Math.max(GOAL, list[0]?.total ?? 0);
  return {
    goal: GOAL / full, sum: list.reduce((a, r) => a + r.total, 0), done: list.filter((r) => r.total >= GOAL).length,
    list: list.map((r, i) => ({ ...r, rank: i + 1, done: r.total >= GOAL, width: r.total / full })),
  };
}
