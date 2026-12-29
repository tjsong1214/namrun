import http from 'node:http';
let n = 0;
http.createServer((q, r) => { let b = ''; q.on('data', (d) => b += d); q.on('end', () => {
  console.log(q.url, b.slice(0, 120)); r.setHeader('content-type', 'application/json');
  const after = q.url === '/news' ? JSON.parse(b).after : null;
  r.end(JSON.stringify(q.url === '/news' ? { after: '2026-12-29T14:00:0' + Math.min(9, ++n) + 'Z', meets: after && n === 3 ? [{ id: '11111111-2222-3333-4444-555555555555', met_on: '2026-12-27', place: '남산 북측순환로', distance_m: 10199, count: 5 }] : [] } : { saved: 0 }));
}); }).listen(8099);
