const l = await (await fetch('http://127.0.0.1:9222/json')).json().catch(() => []);
const w = new WebSocket(l.find((x) => x.type === 'page').webSocketDebuggerUrl);
w.onopen = () => w.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: process.argv[2] } }));
w.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id === 1) { console.log(m.result.result?.value ?? JSON.stringify(m.result)); process.exit(0); } };
setTimeout(() => { console.log('응답 없음'); process.exit(0); }, 8000);
