import { createClient } from "npm:@supabase/supabase-js@2";

// 누적, 회비, 정모
const keys = Deno.env.get("SUPABASE_SECRET_KEYS");
const key = (keys && JSON.parse(keys)["default"]) || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const db = createClient(Deno.env.get("SUPABASE_URL")!, key, { auth: { persistSession: false } });
const ORIGINS = ["https://tjsong1214.github.io", "http://localhost:8000"];
const DAY = 86400000, KST = 9 * 3600000;

class Fail extends Error {
  constructor(public status: number, public code: string) { super(code); }
}
type Body = Record<string, unknown>;
type User = { id: number; is_admin: boolean };
// deno-lint-ignore no-explicit-any
const ok = <T>(r: { data: T; error: any }): NonNullable<T> => {
  if (r.error) { console.error(r.error); throw new Fail(500, "server"); }
  return r.data as NonNullable<T>;
};
const hash = async (s: string) =>
  [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))]
    .map((b) => b.toString(16).padStart(2, "0")).join("");
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const parse = (d: string) => Date.parse(d + "T00:00:00Z");
const monday = (ms: number) => { const d = Math.floor(ms / DAY) * DAY; return d - ((new Date(d).getUTCDay() + 6) % 7) * DAY; };
const date = (v: unknown) => {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(parse(v)) || iso(parse(v)) !== v) throw new Fail(400, "input");
  return v;
};
const text = (v: unknown, max: number) => {
  if (typeof v !== "string" || v.trim().length > max) throw new Fail(400, "input");
  return v.trim();
};
const whole = (v: unknown, min: number, max: number) => {
  if (!Number.isInteger(v) || (v as number) < min || (v as number) > max) throw new Fail(400, "input");
  return v as number;
};

async function me(req: Request): Promise<User> {
  const token = req.headers.get("x-device-token");
  if (!token) throw new Fail(401, "device");
  const r = await db.from("devices").select("members!inner(id, is_admin)").eq("token_hash", await hash(token)).is("revoked_at", null).maybeSingle();
  if (r.error) throw new Fail(500, "server");
  if (!r.data) throw new Fail(401, "device");
  return r.data.members as unknown as User;
}
async function calendar() {
  const s = ok(await db.from("settings").select("start_on").single());
  const first = monday(parse(s.start_on)), today = Math.floor((Date.now() + KST) / DAY) * DAY;
  return { first: iso(first), today: iso(today), current: iso(Math.max(first, monday(today))) };
}
const people = async () => ok(await db.from("members").select("id, name, recovery_from, recovery_to, is_treasurer").order("sort_order"));

/** 주차와 같은 규칙: 목요일이 속한 해가 그 주의 해. 한 해는 1월 4일이 있는 주부터 시작한다. */
const yearOf = (week: string) => new Date(parse(week) + 3 * DAY).getUTCFullYear();
const yearStart = (y: number) => monday(Date.UTC(y, 0, 4));

async function total(b: Body, user: User) {
  const cal = await calendar(), now = yearOf(cal.current), y0 = yearOf(cal.first);
  const years = Array.from({ length: Math.max(3, now - y0 + 1) }, (_, i) => y0 + i);
  const year = b.year === undefined ? now : whole(b.year, y0, years[years.length - 1]);
  const from = Math.max(yearStart(year), parse(cal.first)), to = yearStart(year + 1);
  const [members, sums, meets] = await Promise.all([
    people(), db.rpc("member_totals_between", { p_today: cal.today, p_from: iso(from), p_to: iso(to) }).then(ok),
    db.from("meets").select("id", { count: "exact", head: true }).gte("met_on", iso(from)).lt("met_on", iso(to)),
  ]);
  if (meets.error) throw new Fail(500, "server");
  // deno-lint-ignore no-explicit-any
  const by = new Map((sums as any[]).map((x) => [x.member_id, x]));
  return {
    ...cal, me: { id: user.id }, year, years, now, from: iso(from),
    weeks: Math.max(0, (Math.min(parse(cal.current), to) - from) / (7 * DAY)), meets: meets.count ?? 0,
    rows: members.map((m) => ({
      id: m.id, name: m.name, total: by.get(m.id).distance_m, weeks: by.get(m.id).weeks, meets: by.get(m.id).meets, reward: by.get(m.id).reward,
      recovering: year === now && !!m.recovery_from && m.recovery_from <= cal.today && (!m.recovery_to || m.recovery_to >= cal.today),
    })),
  };
}

async function fund(_: Body, user: User) {
  const [rows, settled] = await Promise.all([
    db.from("ledger").select("id, entry_on, kind, amount, memo, week_start").order("entry_on").order("id").then(ok),
    db.from("ledger").select("amount").eq("kind", "reward").then(ok),
  ]);
  const balance = rows.reduce((a, r) => a + r.amount, 0);
  const mean = settled.length ? -settled.reduce((a, r) => a + r.amount, 0) / settled.length : 0;
  return { admin: user.is_admin, balance, weeks: mean > 0 ? Math.max(0, Math.floor(balance / mean)) : null, rows };
}
async function fund_add(b: Body, user: User) {
  if (!user.is_admin) throw new Fail(403, "admin");
  const kind = String(b.kind);
  if (!["dues", "interest", "cost", "adjust"].includes(kind)) throw new Fail(400, "input");
  const n = whole(b.amount, kind === "adjust" ? 0 : 1, 100000000), memo = text(b.memo, 60);
  let amount = kind === "cost" ? -n : n;
  if (kind === "adjust") {
    amount = n - ok(await db.from("ledger").select("amount")).reduce((a, r) => a + r.amount, 0);
    if (!amount) throw new Fail(400, "same");
  }
  ok(await db.from("ledger").insert({ entry_on: (await calendar()).today, kind, amount, memo, created_by: user.id }).select("id").single());
  return await fund(b, user);
}

async function meets(_: Body, user: User) {
  const [cal, members, list] = await Promise.all([
    calendar(), people(),
    db.from("meets").select("id, met_on, place, distance_m, note, reward, created_by, updated_by, meet_attendance(member_id), meet_photos(slot, path)").order("met_on", { ascending: false }).then(ok),
  ]);
  const paths = list.flatMap((m) => m.meet_photos.map((p) => p.path));
  const urls = new Map<string, string>();
  if (paths.length) for (const u of ok(await db.storage.from("meets").createSignedUrls(paths, 3600))) if (u.path && u.signedUrl) urls.set(u.path, u.signedUrl);
  return {
    ...cal, me: { id: user.id }, members: members.map((m) => ({ id: m.id, name: m.name })),
    list: list.map((m) => ({
      id: m.id, met_on: m.met_on, place: m.place, distance_m: m.distance_m, note: m.note, reward: m.reward, created_by: m.created_by, updated_by: m.updated_by,
      who: m.meet_attendance.map((a) => a.member_id), photos: Object.fromEntries(m.meet_photos.filter((p) => urls.has(p.path)).map((p) => [p.slot, urls.get(p.path)])),
    })),
  };
}
/** 그 주에 요일별로 누가 달렸는지. 참석자를 미리 고르는 데만 쓴다. */
async function ran(b: Body) {
  const start = monday(parse(date(b.week)));
  const rows = ok(await db.from("runs").select("member_id, started_at").is("deleted_at", null)
    .gte("started_at", new Date(start - KST).toISOString()).lt("started_at", new Date(start + 7 * DAY - KST).toISOString()));
  const days: number[][] = [[], [], [], [], [], [], []];
  for (const r of rows) { const d = days[Math.floor((Date.parse(r.started_at) + KST - start) / DAY)]; if (!d.includes(r.member_id)) d.push(r.member_id); }
  return { week: iso(start), days };
}
async function meet_save(b: Body, user: User) {
  const cal = await calendar(), on = date(b.met_on);
  if (on > cal.today) throw new Fail(400, "future");
  if (on < cal.first) throw new Fail(400, "input");
  const id = b.id == null ? null : text(b.id, 36);
  const place = text(b.place, 40), note = text(b.note, 100), distance = whole(b.distance_m, 1, 300000);
  if (!place || !Array.isArray(b.who) || !b.who.length || b.who.length > 9) throw new Fail(400, "input");
  const who = b.who.map((x) => whole(x, 1, 9));
  // 토요일 2만원, 일요일 1만원은 정해진 규칙이고 다른 날만 고를 수 있다.
  const dow = (new Date(parse(on)).getUTCDay() + 6) % 7;
  const reward = dow === 5 ? 20000 : dow === 6 ? 10000 : whole(b.reward, 0, 1000000);
  const r = await db.rpc("save_meet", { p_id: id, p_met_on: on, p_place: place, p_distance_m: distance, p_note: note, p_reward: reward, p_who: who, p_by: user.id });
  if (r.error) {
    if (r.error.code === "23505") throw new Fail(409, "exists");
    console.error(r.error); throw new Fail(500, "server");
  }
  return { id: r.data };
}
async function meet_photo(b: Body) {
  const id = text(b.id, 36), slot = whole(b.slot, 1, 2);
  if (typeof b.data !== "string" || b.data.length > 4000000) throw new Fail(400, "photo");
  let bytes: Uint8Array;
  try { bytes = Uint8Array.from(atob(b.data), (c) => c.charCodeAt(0)); } catch { throw new Fail(400, "photo"); }
  if (bytes.length > 3000000 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) throw new Fail(400, "photo");
  const meet = await db.from("meets").select("id, meet_photos(slot, path)").eq("id", id).maybeSingle();
  if (meet.error || !meet.data) throw new Fail(400, "input");
  const path = `${id}/${slot}-${crypto.randomUUID()}.jpg`, old = meet.data.meet_photos.find((p) => p.slot === slot)?.path;
  const up = await db.storage.from("meets").upload(path, bytes, { contentType: "image/jpeg" });
  if (up.error) { console.error(up.error); throw new Fail(500, "server"); }
  ok(await db.from("meet_photos").upsert({ meet_id: id, slot, path }).select("slot").single());
  if (old) await db.storage.from("meets").remove([old]);
  return { saved: true };
}

/** 한 주의 요일별 거리와 정모 */
async function weekData(start: number) {
  const [members, runs, meets, settled] = await Promise.all([
    people(),
    db.from("runs").select("member_id, started_at, distance_m, source").is("deleted_at", null)
      .gte("started_at", new Date(start - KST).toISOString()).lt("started_at", new Date(start + 7 * DAY - KST).toISOString()).then(ok),
    db.from("meets").select("id, met_on, reward, meet_attendance(member_id)").gte("met_on", iso(start)).lt("met_on", iso(start + 7 * DAY)).order("met_on").then(ok),
    db.from("settlements").select("status, settlement_items(member_id, distance_m, run_reward, meet_reward, late_meet_reward, total), settlement_meets(meet_id, member_id)").eq("week_start", iso(start)).maybeSingle(),
  ]);
  if (settled.error) throw new Fail(500, "server");
  const done = settled.data?.status === "confirmed" ? settled.data : null;
  const rows = members.map((m) => {
    const mine = runs.filter((r) => r.member_id === m.id), days = [0, 0, 0, 0, 0, 0, 0];
    for (const r of mine) days[Math.floor((Date.parse(r.started_at) + KST - start) / DAY)] += r.distance_m;
    return {
      id: m.id, name: m.name, days, sample: mine.some((r) => r.source === "sample"),
      recovering: !!m.recovery_from && m.recovery_from <= iso(start + 6 * DAY) && (!m.recovery_to || m.recovery_to >= iso(start)),
    };
  });
  return { members, rows, meets, done };
}
const pickWeek = (v: unknown, cal: { first: string; current: string }, fallback: string) => {
  const start = v === undefined ? fallback : iso(monday(parse(date(v))));
  if (start < cal.first || start > cal.current) throw new Fail(400, "input");
  return parse(start);
};
const lastEnded = (cal: { first: string; current: string }) => { const w = iso(parse(cal.current) - 7 * DAY); return w >= cal.first ? w : cal.current; };

/** 주별 결산. 확정한 주는 확정할 때의 금액을 그대로 보여준다. */
async function report(b: Body, user: User) {
  const cal = await calendar(), start = pickWeek(b.week, cal, lastEnded(cal)), week = iso(start);
  const [w, plan, ledger] = await Promise.all([
    weekData(start), db.rpc("settlement_preview", { p_week: week }).then(ok),
    db.from("ledger").select("amount, week_start").order("entry_on").order("id").then(ok),
  ]);
  const ended = Date.now() + KST >= start + 6 * DAY + 23 * 3600000;
  // deno-lint-ignore no-explicit-any
  const items = new Map((w.done ? w.done.settlement_items : plan as any[]).map((x) => [x.member_id, x]));
  const paid = new Set((w.done?.settlement_meets ?? []).map((x) => `${x.meet_id} ${x.member_id}`));
  const cols = w.done ? w.meets.filter((m) => m.meet_attendance.some((a) => paid.has(`${m.id} ${a.member_id}`))) : w.meets;
  const rows = w.rows.map((r) => {
    const i = items.get(r.id) ?? { distance_m: 0, run_reward: 0, meet_reward: 0, late_meet_reward: 0 };
    return {
      id: r.id, name: r.name, recovering: r.recovering, total: i.distance_m, run: i.run_reward, late: i.late_meet_reward, reward: i.run_reward + i.meet_reward + i.late_meet_reward,
      met: cols.filter((m) => w.done ? paid.has(`${m.id} ${r.id}`) : m.meet_attendance.some((a) => a.member_id === r.id)).map((m) => m.id),
    };
  });
  const sum = rows.reduce((a, r) => a + r.reward, 0);
  let balance = 0;
  for (const e of ledger) { balance += e.amount; if (w.done && e.week_start === week) break; }
  const from = Math.max(yearStart(yearOf(week)), parse(cal.first));
  let totals = null;
  if (ended) {
    const [t, n] = await Promise.all([
      db.rpc("member_totals_between", { p_today: iso(start + 7 * DAY), p_from: iso(from), p_to: iso(start + 7 * DAY) }).then(ok),
      db.from("meets").select("id", { count: "exact", head: true }).gte("met_on", iso(from)).lt("met_on", iso(start + 7 * DAY)),
    ]);
    if (n.error) throw new Fail(500, "server");
    // deno-lint-ignore no-explicit-any
    const by = new Map((t as any[]).map((x) => [x.member_id, x]));
    totals = { year: yearOf(week), from: iso(from), weeks: (start - from) / (7 * DAY) + 1, meets: n.count ?? 0, rows: w.rows.map((r) => ({ id: r.id, name: r.name, total: by.get(r.id).distance_m, weeks: by.get(r.id).weeks, meets: by.get(r.id).meets, reward: by.get(r.id).reward })) };
  }
  return {
    first: cal.first, current: cal.current, start: week, state: w.done ? "confirmed" : ended ? "planned" : "running", admin: user.is_admin,
    treasurer: w.members.find((m) => m.is_treasurer)?.name ?? null, sample: w.rows.some((r) => r.sample), meets: cols.map((m) => ({ id: m.id, met_on: m.met_on, reward: m.reward })),
    rows, sum, balance: w.done ? balance : balance - sum, totals,
  };
}
async function settle(b: Body, user: User) {
  if (!user.is_admin) throw new Fail(403, "admin");
  const cal = await calendar(), week = iso(pickWeek(b.week, cal, cal.current));
  const r = b.undo === true ? await db.rpc("reopen_week", { p_week: week }) : await db.rpc("confirm_week", { p_week: week, p_by: user.id });
  if (r.error) {
    if (r.error.code === "P0001") throw new Fail(409, r.error.message === "early" ? "early" : "changed");
    console.error(r.error); throw new Fail(500, "server");
  }
  return await report({ week }, user);
}

/** 초대받은 사람에게 소개 페이지에서 보여줄 화면. 정식 시작 전 시험 기간에만 열린다. */
async function intro(b: Body) {
  const s = ok(await db.from("settings").select("start_on, invite_hash").single());
  if (typeof b.invite !== "string" || !s.invite_hash || (await hash(b.invite)) !== s.invite_hash) throw new Fail(403, "invite");
  if (s.start_on >= "2027-01-04") throw new Fail(403, "closed");
  const guest = { id: 0, is_admin: false }, view = String(b.view);
  if (view === "total") return await total({}, guest);
  if (view === "fund") return await fund({}, guest);
  if (view === "meets") return await meets({}, guest);
  if (view === "report") return await report({}, guest);
  if (view !== "week") throw new Fail(400, "input");
  const cal = await calendar(), start = pickWeek(undefined, cal, lastEnded(cal)), w = await weekData(start);
  return { me: { id: 0 }, first: cal.first, current: cal.current, today: cal.today, start: iso(start), confirmed: !!w.done, samples: true, rows: w.rows.map((r) => ({ ...r, reward: w.done?.settlement_items.find((i) => i.member_id === r.id)?.total ?? 0 })) };
}

const ACTIONS: Record<string, (b: Body, u: User) => Promise<unknown>> = { total, fund, fund_add, meets, ran, meet_save, meet_photo, report, settle };
Deno.serve(async (req) => {
  const origin = req.headers.get("origin") ?? "";
  const headers: Record<string, string> = {
    "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "vary": "origin",
    "access-control-allow-origin": ORIGINS.includes(origin) ? origin : ORIGINS[0],
    "access-control-allow-headers": "content-type, x-device-token", "access-control-allow-methods": "POST, OPTIONS",
  };
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
  try {
    if (req.method !== "POST") throw new Fail(405, "method");
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") throw new Fail(400, "input");
    if (body.action === "intro") return new Response(JSON.stringify(await intro(body)), { headers });
    const user = await me(req);
    if (!Object.hasOwn(ACTIONS, String(body.action))) throw new Fail(404, "action");
    return new Response(JSON.stringify(await ACTIONS[String(body.action)](body, user)), { headers });
  } catch (e) {
    const f = e instanceof Fail ? e : new Fail(500, "server");
    if (!(e instanceof Fail)) console.error(e);
    return new Response(JSON.stringify({ error: f.code }), { status: f.status, headers });
  }
});
