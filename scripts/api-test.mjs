#!/usr/bin/env node
// Tests every API route against a throwaway dev server.
//
//   node scripts/api-test.mjs [report.md]
//
// It starts `npm run dev` itself with WD_STORE=memory, no database URL and test-only secrets, so
// nothing is written to data/db.json or to a real database. It never runs against another server.
// A FAIL row means the API did not do what the "expected" column says.
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";

const PORT = 3111;
const BASE = `http://127.0.0.1:${PORT}`;
const PASSWORD = "api-test-password";
const SECRET = "api-test-secret-0123456789abcdef";
const REPORT = process.argv[2] ?? "scripts/api-test-report.md";

// ---------- server ----------

const busy = await fetch(BASE).then(() => true, () => false);
if (busy) throw new Error(`Something is already listening on ${PORT}`);

const server = spawn("npm", ["run", "dev", "--", "-p", String(PORT), "-H", "127.0.0.1"], {
  env: { ...process.env, WD_STORE: "memory", DATABASE_URL: "", POSTGRES_URL: "", ADMIN_PASSWORD: PASSWORD, RUN_SECRET: SECRET, SHOW_RUN_COUNT: "true", MIN_ANSWERS: "17" },
  detached: true, // its own process group, so it can be stopped with its children
  stdio: ["ignore", "pipe", "pipe"],
});
let log = "";
server.stdout.on("data", (d) => (log += d));
server.stderr.on("data", (d) => (log += d));
const stop = () => {
  try {
    process.kill(-server.pid, "SIGTERM");
  } catch {}
};
process.on("exit", stop);

for (let i = 0; ; i++) {
  if (await fetch(`${BASE}/api/daily/today`).then((r) => r.ok, () => false)) break;
  if (i > 120 || server.exitCode !== null) throw new Error(`dev server did not start:\n${log}`);
  await new Promise((r) => setTimeout(r, 500));
}

// ---------- helpers ----------

let ipN = 0;
const freshIp = () => `10.${(++ipN >> 8) & 255}.${ipN & 255}.1`;

async function call(method, path, { body, raw, cookie, token, ip, headers = {} } = {}) {
  const h = { "x-forwarded-for": ip ?? freshIp(), ...headers };
  if (cookie) h.cookie = cookie;
  if (token) h["x-run-token"] = token;
  const payload = raw !== undefined ? raw : body !== undefined ? JSON.stringify(body) : undefined;
  if (payload !== undefined) h["content-type"] = "application/json";
  const res = await fetch(BASE + path, { method, headers: h, body: method === "GET" || method === "HEAD" ? undefined : payload });
  const text = await res.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {}
  return { status: res.status, data, text, headers: res.headers, setCookie: res.headers.getSetCookie() };
}

const rows = [];
const short = (r) => {
  const d = r.data ? (r.data.error ? r.data.error : JSON.stringify(r.data)) : r.text.startsWith("<") ? "(HTML page)" : r.text.replace(/\r?\n/g, " ");
  return `${r.status} ${d}`.slice(0, 90);
};

/** One table row. `want` is a status or list of statuses; `check` looks further at the response. */
function record(endpoint, method, test, expected, res, want, check) {
  const statusOk = [want].flat().includes(res.status);
  let ok = statusOk;
  if (ok && check) ok = !!check(res);
  rows.push({ endpoint, method, test, expected, actual: short(res), ok });
  return res;
}
const t = async (endpoint, method, test, expected, want, path, opts, check) => record(endpoint, method, test, expected, await call(method, path, opts), want, check);
/** A row whose result isn't a single response. */
const note = (endpoint, method, test, expected, actual, ok) => rows.push({ endpoint, method, test, expected, actual: String(actual).slice(0, 110), ok: !!ok });
const err = (code) => (r) => r.data?.error === code || r.data?.error?.startsWith(code);

const cookieFrom = (r, name) => r.setCookie.find((c) => c.startsWith(`${name}=`))?.split(";")[0];
const sign = (v) => crypto.createHmac("sha256", SECRET).update(v).digest("base64url");

// ---------- admin login ----------

const A = "/api/admin/login";
const login = await t(A, "POST", "correct password", "200 + HttpOnly SameSite=Strict cookie", 200, A, { body: { password: PASSWORD } }, (r) => /HttpOnly/i.test(r.setCookie[0]) && /SameSite=strict/i.test(r.setCookie[0]));
const admin = cookieFrom(login, "wd_admin");
if (!admin) throw new Error("no admin cookie; cannot go on");
await t(A, "POST", "wrong password", "401 wrong_password", 401, A, { body: { password: "nope" } }, err("wrong_password"));
await t(A, "POST", "no body", "400", 400, A, {});
await t(A, "POST", "body is not JSON", "400", 400, A, { raw: "{oops" });
await t(A, "POST", "empty object", "400 or 401", [400, 401], A, { body: {} });
await t(A, "POST", "password is a number", "400 or 401", [400, 401], A, { body: { password: 42 } });
await t(A, "POST", "password wrapped in an array (wrong type)", "400 or 401", [400, 401], A, { body: { password: [PASSWORD] } });

{
  const ip = freshIp();
  const got = [];
  for (let i = 0; i < 6; i++) got.push((await call("POST", A, { ip, body: { password: "bad" } })).status);
  note(A, "POST", "6 wrong tries in a minute, one IP", "401 x5 then 429", got.join(" "), got.join() === "401,401,401,401,401,429");
  await t(A, "POST", "right password while blocked", "429", 429, A, { ip, body: { password: PASSWORD } }, err("rate_limited"));
  const spoof = [];
  for (let i = 0; i < 12; i++) spoof.push((await call("POST", A, { ip: `203.0.113.${i}`, body: { password: "bad" } })).status);
  note(A, "POST", "12 wrong tries, new X-Forwarded-For each time", "429 after 5", spoof.join(" "), spoof.includes(429));
  const chain = [];
  for (let i = 0; i < 8; i++) chain.push((await call("POST", A, { ip: `198.51.100.${i}, 9.9.9.9`, body: { password: "bad" } })).status);
  note(A, "POST", "8 tries, forged first hop + same real hop", "429 after 5", chain.join(" "), chain.includes(429));
}

// ---------- every admin endpoint without a good cookie ----------

const past = Date.now() - 1000;
const badCookies = {
  "no cookie": undefined,
  "forged cookie": `wd_admin=${Date.now() + 1e9}.forged`,
  "garbage cookie": "wd_admin=garbage",
  "expired but signed cookie": `wd_admin=${past}.${sign(`admin:${past}:0:${sign(`pw:${PASSWORD}`)}`)}`,
};
const adminEndpoints = [
  ["GET", "/api/admin/session"],
  ["GET", "/api/admin/prompts"],
  ["GET", "/api/admin/review"],
  ["GET", "/api/admin/reports"],
  ["GET", "/api/admin/schedule"],
  ["GET", "/api/admin/stats"],
  ["GET", "/api/admin/stats/summary"],
  ["GET", "/api/admin/stats/answers"],
  ["GET", "/api/admin/stats/runs"],
  ["GET", "/api/admin/stats/run"],
  ["GET", "/api/admin/stats/player"],
  ["GET", "/api/admin/stats/export"],
  ["POST", "/api/admin/prompts/order"],
  ["POST", "/api/admin/schedule/next"],
  ["POST", "/api/admin/schedule/publish"],
  ["POST", "/api/admin/check"],
  ["POST", "/api/admin/prompts/x/aliases"],
  ["POST", "/api/admin/prompts/x/answers"],
  ["POST", "/api/admin/review"],
  ["POST", "/api/admin/reports"],
  ["POST", "/api/admin/import"],
  ["PATCH", "/api/admin/schedule/next"],
  ["PATCH", "/api/admin/prompts/x"],
  ["PATCH", "/api/admin/prompts/x/answers/y"],
  ["PUT", "/api/admin/schedule"],
  ["PUT", "/api/admin/prompts/x/guesses"],
  ["DELETE", "/api/admin/schedule/next"],
  ["DELETE", "/api/admin/prompts/x/answers/y"],
];
for (const [method, path] of adminEndpoints) {
  for (const [name, cookie] of Object.entries(badCookies)) await t(path, method, name, "401", 401, path, { cookie, body: {} }, err("unauthorized"));
}

const ad = (method, path, opts = {}) => call(method, path, { cookie: admin, ...opts });
const at = (endpoint, method, test, expected, want, path, opts = {}, check) => t(endpoint, method, test, expected, want, path, { cookie: admin, ...opts }, check);

// ---------- public endpoints before any dive ----------

await t("/api/daily/today", "GET", "no dive yet", "200 published:false", 200, "/api/daily/today", {}, (r) => r.data.published === false);
await t("/api/run/start", "POST", "no dive yet", "404 no_dive", 404, "/api/run/start", {}, err("no_dive"));
await t("/api/stats/public", "GET", "no dive yet", "200 zeros", 200, "/api/stats/public", {}, (r) => r.data.total === 0);
await t("/api/stats/me", "GET", "no dive yet", "200", 200, "/api/stats/me", {});
await at("/api/admin/stats/summary", "GET", "no dive yet", "404 no_dive", 404, "/api/admin/stats/summary", {}, err("no_dive"));

// ---------- admin: prompts, schedule, publishing ----------

await at("/api/admin/session", "GET", "valid", "200 configured", 200, "/api/admin/session", {}, (r) => r.data.configured === true);
const listed = await at("/api/admin/prompts", "GET", "valid", "200 list", 200, "/api/admin/prompts", {}, (r) => r.data.prompts.length >= 14);
let prompts = listed.data.prompts;
const byId = () => Object.fromEntries(prompts.map((p) => [p.id, p]));
const first7 = prompts.slice(0, 7).map((p) => p.id);
const next7 = prompts.slice(7, 14).map((p) => p.id);
const spare = prompts[14].id;

const S = "/api/admin/schedule";
await at(S, "GET", "valid", "200", 200, S, {}, (r) => Array.isArray(r.data.approved));
await at(S, "PUT", "empty object", "400", 400, S, { body: {} });
await at(S, "PUT", "number is a string", "400", 400, S, { body: { promptIds: first7, number: "1" } });
await at(S, "PUT", "only 3 prompts", "400 wrong_dive_size", 400, S, { body: { promptIds: first7.slice(0, 3), number: 1 } }, err("wrong_dive_size"));
await at(S, "PUT", "unknown prompt id", "400 not_approved", 400, S, { body: { promptIds: [...first7.slice(0, 6), "nope"], number: 1 } }, err("not_approved"));
await at(S, "PUT", "wrong dive number", "409 dive_changed", 409, S, { body: { promptIds: first7, number: 9 } }, err("dive_changed"));
await at(S, "PUT", "replace with no dive", "404", 404, S, { body: { promptIds: first7, number: 1, replace: true } });
await at(S, "PUT", "publish dive 1", "200", 200, S, { body: { promptIds: first7, number: 1 } }, (r) => r.data.daily.puzzleNumber === 1);

await t("/api/daily/today", "GET", "with a dive", "200 puzzleNumber 1, no prompt ids", 200, "/api/daily/today", {}, (r) => r.data.puzzleNumber === 1 && !r.data.promptIds);
const R = "/api/daily/{date}/reveal";
await t(R, "GET", "current dive", "403 not_available_yet", 403, "/api/daily/1/reveal", {}, err("not_available_yet"));
await t(R, "GET", "unknown dive", "404", 404, "/api/daily/99/reveal", {}, err("no_such_dive"));
await t(R, "GET", "junk id", "404", 404, "/api/daily/__proto__/reveal", {});

// ---------- players ----------

async function newRun(cookie, ip) {
  const r = await call("POST", "/api/run/start", { cookie, ip });
  if (r.status !== 200) throw new Error(`start failed: ${short(r)}`);
  return { ...r.data, cookie: cookie ?? cookieFrom(r, "wd_pid"), res: r };
}

await t("/api/run/start", "POST", "new player", "200 counted, runId, token, HttpOnly cookie", 200, "/api/run/start", {}, (r) => r.data.counted && r.data.token && /HttpOnly/i.test(r.setCookie[0]));
const p1 = await newRun();
const other = await newRun();
await t("/api/run/start", "POST", "same cookie again", "200 counted:false", 200, "/api/run/start", { cookie: p1.cookie }, (r) => r.data.counted === false);
await t("/api/run/start", "POST", "malformed player cookie", "200 new id issued", 200, "/api/run/start", { cookie: "wd_pid=<x>" }, (r) => !!cookieFrom(r, "wd_pid"));
await t("/api/run/start", "POST", "junk body is ignored", "200", 200, "/api/run/start", { raw: "{oops" });
{
  const ip = freshIp();
  const got = [];
  for (let i = 0; i < 11; i++) got.push((await call("POST", "/api/run/start", { ip })).status);
  note("/api/run/start", "POST", "11 starts in a minute, one IP", "200 x10 then 429", got.join(" "), got.at(-1) === 429 && got[9] === 200);
  const fresh = [];
  for (let i = 0; i < 4; i++) fresh.push((await call("POST", "/api/run/start", { ip: freshIp() })).data?.counted);
  note("/api/run/start", "POST", "same IP/person drops cookie: still one counted run?", "later runs counted:false", `counted: ${fresh.join(" ")}`, false);
  // replace the row above with a same-IP check
  rows.pop();
  const same = [];
  const one = freshIp();
  for (let i = 0; i < 4; i++) same.push((await call("POST", "/api/run/start", { ip: one })).data?.counted);
  note("/api/run/start", "POST", "4 starts, one IP, cookie dropped each time", "only the first counted", `counted: ${same.join(" ")}`, same.filter(Boolean).length <= 1);
}

// token checks on every run route
const runRoutes = [
  ["GET", ""],
  ["GET", "/prompt/0"],
  ["POST", "/answer"],
  ["POST", "/finish"],
  ["POST", "/quit"],
  ["GET", "/details"],
  ["GET", "/rank"],
  ["GET", "/rating"],
  ["POST", "/rating"],
  ["GET", "/report"],
  ["POST", "/report"],
];
const label = (suffix) => `/api/run/{runId}${suffix.replace("/0", "/{i}")}`;
for (const [method, suffix] of runRoutes) {
  const path = `/api/run/${p1.runId}${suffix}`;
  await t(label(suffix), method, "no token", "401 bad_token", 401, path, { body: {} }, err("bad_token"));
  await t(label(suffix), method, "another run's token", "401 bad_token", 401, path, { token: other.token, body: {} }, err("bad_token"));
  await t(label(suffix), method, "unknown run id", "401 or 404", [401, 404], `/api/run/nope${suffix}`, { token: p1.token, body: {} });
}

const run = (r, method, suffix, opts = {}) => call(method, `/api/run/${r.runId}${suffix}`, { token: r.token, ...opts });
const rt = (r, endpoint, method, test, expected, want, suffix, opts = {}, check) => t(label(endpoint), method, test, expected, want, `/api/run/${r.runId}${suffix}`, { token: r.token, ...opts }, check);

await rt(p1, "", "GET", "valid, not started", "200 nextIndex 0", 200, "", {}, (r) => r.data.nextIndex === 0 && !r.data.finished);
await rt(p1, "/answer", "POST", "before the prompt is opened", "409 prompt_not_started", 409, "/answer", { body: { index: 0, text: "x" } }, err("prompt_not_started"));
await rt(p1, "/finish", "POST", "too early", "409 run_not_complete", 409, "/finish", {}, err("run_not_complete"));
await rt(p1, "/details", "GET", "unfinished run", "409", 409, "/details", {}, err("run_not_finished"));
await rt(p1, "/rank", "GET", "unfinished run", "200 betterThan null", 200, "/rank", {}, (r) => r.data.betterThan === null);
for (const s of ["/rating", "/report"]) {
  await rt(p1, s, "GET", "unfinished run", "409", 409, s, {}, err("run_not_finished"));
  await rt(p1, s, "POST", "unfinished run", "409", 409, s, { body: {} }, err("run_not_finished"));
}
for (const [bad, name] of [["7", "past the end"], ["-1", "negative"], ["abc", "not a number"], ["1.5", "not whole"]]) {
  await rt(p1, "/prompt/0", "GET", `index ${name}`, "400 bad_index", 400, `/prompt/${bad}`, {}, err("bad_index"));
}
await rt(p1, "/prompt/0", "GET", "skipping ahead", "409 previous_prompt_open", 409, "/prompt/3", {}, err("previous_prompt_open"));
await rt(p1, "/prompt/0", "GET", "valid", "200 text + deadline, no answers", 200, "/prompt/0", {}, (r) => r.data.text && r.data.deadline && !r.data.answers);

await rt(p1, "/answer", "POST", "no body", "400 bad_body", 400, "/answer", {}, err("bad_body"));
await rt(p1, "/answer", "POST", "body is not JSON", "400", 400, "/answer", { raw: "{oops" });
await rt(p1, "/answer", "POST", "index is a string", "400", 400, "/answer", { body: { index: "0", text: "a" } });
await rt(p1, "/answer", "POST", "text is a number", "400", 400, "/answer", { body: { index: 0, text: 5 } });
await rt(p1, "/answer", "POST", "index out of range", "400 bad_index", 400, "/answer", { body: { index: 50, text: "a" } }, err("bad_index"));
await rt(p1, "/answer", "POST", "empty text", "200 valid:false", 200, "/answer", { body: { index: 0, text: "" } }, (r) => r.data.valid === false);
await rt(p1, "/answer", "POST", "20,000 characters", "200 valid:false (cut to 80)", 200, "/answer", { body: { index: 0, text: "z".repeat(20000) } }, (r) => r.data.valid === false);
await rt(p1, "/answer", "POST", "wrong answer", "200 valid:false, stays open", 200, "/answer", { body: { index: 0, text: "qqzzxx nothing" } }, (r) => r.data.valid === false && r.data.done === false);

const nameOf = (promptId, n = 0) => byId()[promptId].answers[n].canonical;
/** Opens and correctly answers every remaining prompt. */
async function play(r, ids, from = 0, typo) {
  for (let i = from; i < ids.length; i++) {
    await run(r, "GET", `/prompt/${i}`);
    if (typo) await run(r, "POST", "/answer", { body: { index: i, text: typo } });
    let res;
    for (let n = 0; n < 10; n++) {
      res = await run(r, "POST", "/answer", { body: { index: i, text: nameOf(ids[i], n) } });
      if (res.data?.valid) break;
    }
    if (!res.data?.valid) throw new Error(`could not answer prompt ${i}: ${short(res)}`);
  }
}

await rt(p1, "/answer", "POST", "correct answer", "200 valid:true with points", 200, "/answer", { body: { index: 0, text: nameOf(first7[0]) } }, (r) => r.data.valid && r.data.points > 0);
await rt(p1, "/answer", "POST", "answer the same prompt twice", "409 already_done", 409, "/answer", { body: { index: 0, text: nameOf(first7[0], 1) } }, err("already_done"));
await play(p1, first7, 1);
await rt(p1, "/finish", "POST", "valid", "200 total, 7 slots, share", 200, "/finish", {}, (r) => r.data.slots.length === 7 && r.data.share);
await rt(p1, "/finish", "POST", "called twice", "200 same result", 200, "/finish", {});
await rt(p1, "", "GET", "finished run", "200 finished:true", 200, "", {}, (r) => r.data.finished);
await rt(p1, "/details", "GET", "finished run", "200", 200, "/details", {}, (r) => r.data.slots.length === 7);
await rt(p1, "/rank", "GET", "finished, under 10 runs", "200 betterThan null", 200, "/rank", {}, (r) => r.data.betterThan === null);
await rt(p1, "/answer", "POST", "after finishing", "409 run_finished", 409, "/answer", { body: { index: 6, text: "a" } }, err("run_finished"));
await rt(p1, "/quit", "POST", "finished run", "200, stays finished", 200, "/quit");

await rt(p1, "/rating", "GET", "valid", "200 open, no rating", 200, "/rating", {}, (r) => r.data.open && r.data.rating === null);
await rt(p1, "/rating", "POST", "valid", "200", 200, "/rating", { body: { rating: 8, comment: "=HYPERLINK(1) fun" } }, (r) => r.data.rating === 8);
for (const [body, name] of [[undefined, "no body"], [{}, "empty object"], [{ rating: 0 }, "rating 0"], [{ rating: 11 }, "rating 11"], [{ rating: 5.5 }, "rating 5.5"], [{ rating: "8" }, "rating is a string"], [{ rating: 5, comment: 3 }, "comment is a number"], [{ rating: 5, comment: "c".repeat(201) }, "comment 201 chars"]]) {
  await rt(p1, "/rating", "POST", name, "400", 400, "/rating", { body });
}

await rt(p1, "/report", "GET", "valid", "200 7 prompts, no answer lists", 200, "/report", {}, (r) => r.data.prompts.length === 7 && !r.data.prompts[0].answers);
const rep = (o) => ({ promptId: first7[0], type: "alias", typed: "my spelling", suggested: nameOf(first7[0]), ...o });
for (const [body, name] of [[undefined, "no body"], [{}, "empty object"], [rep({ promptId: "nope" }), "unknown prompt"], [rep({ type: "zzz" }), "bad type"], [rep({ typed: 5 }), "typed is a number"], [rep({ suggested: "" }), "no suggestion"], [rep({ note: "n".repeat(201) }), "note 201 chars"]]) {
  await rt(p1, "/report", "POST", name, "400", 400, "/report", { body });
}
await rt(p1, "/report", "POST", "valid alias report", "200", 200, "/report", { body: rep() });
await rt(p1, "/report", "POST", "same prompt again", "409 already_reported", 409, "/report", { body: rep() }, err("already_reported"));
await rt(p1, "/report", "POST", "valid new-answer report", "200", 200, "/report", { body: rep({ promptId: first7[1], type: "new_answer", typed: "", suggested: "Totally New Thing" }) });
await rt(p1, "/report", "POST", "a third report (to dismiss)", "200", 200, "/report", { body: rep({ promptId: first7[2], typed: "dismiss me" }) });
{
  const got = [];
  for (let i = 0; i < 12; i++) got.push((await run(p1, "POST", "/report", { body: {} })).status);
  note(label("/report"), "POST", "more than 10 a minute by one player", "429", got.join(" "), got.includes(429));
  const ratings = [];
  for (let i = 0; i < 32; i++) ratings.push((await run(p1, "POST", "/rating", { body: { rating: 8 } })).status);
  note(label("/rating"), "POST", "more than 30 a minute by one player", "429", `...${ratings.slice(-6).join(" ")}`, ratings.includes(429));
}

// quit
await rt(other, "/quit", "POST", "valid", "200", 200, "/quit");
await rt(other, "/quit", "POST", "twice", "200", 200, "/quit");
await rt(other, "/prompt/0", "GET", "after quitting", "409 run_quit", 409, "/prompt/0", {}, err("run_quit"));
await rt(other, "/answer", "POST", "after quitting", "409 run_quit", 409, "/answer", { body: { index: 0, text: "a" } }, err("run_quit"));

// answer rate limit
{
  const r = await newRun();
  await run(r, "GET", "/prompt/0");
  const ip = freshIp();
  const got = [];
  for (let i = 0; i < 31; i++) got.push((await run(r, "POST", "/answer", { ip, body: { index: 0, text: "zzqqxx" } })).status);
  note(label("/answer"), "POST", "31 answers in a minute, one IP", "429 on the 31st", `...${got.slice(-4).join(" ")}`, got[29] === 200 && got[30] === 429);
}

// Parallel requests for one prompt: only one may be accepted.
{
  const r = await newRun();
  await run(r, "GET", "/prompt/0");
  const answers = byId()[first7[0]].answers.slice(0, 8);
  const res = await Promise.all(answers.map((a) => run(r, "POST", "/answer", { body: { index: 0, text: a.canonical } })));
  const accepted = res.filter((x) => x.data?.valid);
  const state = (await run(r, "GET", "")).data;
  note(label("/answer"), "POST", "8 different right answers at the same moment", "1 accepted, total = its points", `${accepted.length} accepted, total ${state.totalScore}, shown ${state.slots[0].result?.points}`, accepted.length === 1 && state.totalScore === state.slots[0].result?.points);
}

// ---------- all answers ----------

const L = "/api/answers";
let closer; // a finished dive 1 run whose rating limit is untouched
await t(L, "GET", "no parameters", "400", 400, L, {});
await t(L, "GET", "unknown dive", "404", 404, `${L}?dive=9&prompt=0`, {});
await t(L, "GET", "prompt not a number", "400", 400, `${L}?dive=1&prompt=abc`, {});
await t(L, "GET", "prompt out of range", "400", 400, `${L}?dive=1&prompt=20`, {});
await t(L, "GET", "prompt is blank space", "400", 400, `${L}?dive=1&prompt=%20`, {});
await t(L, "GET", "live dive, no cookie", "403 list_locked", 403, `${L}?dive=1&prompt=0`, {}, err("list_locked"));
await t(L, "GET", "live dive, player who quit", "403", 403, `${L}?dive=1&prompt=0`, { cookie: other.cookie });
await t(L, "GET", "live dive, finished player", "200 answers", 200, `${L}?dive=1&prompt=0`, { cookie: p1.cookie }, (r) => r.data.answers.length > 0);
{
  // peek with a throwaway cookie jar, then play the "real" counted run with another
  const throwaway = (closer = await newRun());
  await play(throwaway, first7);
  const peek = await call("GET", `${L}?dive=1&prompt=0`, { cookie: throwaway.cookie });
  const real = await newRun();
  note(L, "GET", "finish once, read lists, clear cookies, play again", "2nd run not counted", `list ${peek.status}; 2nd run counted:${real.counted}`, !(peek.status === 200 && real.counted));
}

// ---------- stats ----------

await t("/api/stats/me", "GET", "finished player", "200 dives 1", 200, "/api/stats/me", { cookie: p1.cookie }, (r) => r.data.dives === 1);
await t("/api/stats/me", "GET", "no cookie", "200 dives 0, sets no cookie", 200, "/api/stats/me", {}, (r) => r.data.dives === 0 && !r.setCookie.length);
await t("/api/stats/me", "GET", "junk cookie", "200 dives 0", 200, "/api/stats/me", { cookie: "wd_pid='%20or%201=1--" }, (r) => r.data.dives === 0);
await t("/api/stats/public", "GET", "valid", "200 totals only", 200, "/api/stats/public", {}, (r) => r.data.total > 0 && Object.keys(r.data).length === 2);

const ST = "/api/admin/stats";
await at(ST, "GET", "run totals", "200", 200, ST, {}, (r) => r.data.total > 0);
await at(`${ST}/summary`, "GET", "valid", "200 tiles", 200, `${ST}/summary`, {}, (r) => r.data.tiles.counted > 0);
await at(`${ST}/summary`, "GET", "unknown dive", "404", 404, `${ST}/summary?dive=abc`);
await at(`${ST}/answers`, "GET", "valid", "200", 200, `${ST}/answers?prompt=${first7[0]}`, {}, (r) => r.data.answers.length > 0);
await at(`${ST}/answers`, "GET", "no prompt", "404", 404, `${ST}/answers`);
const runs = await at(`${ST}/runs`, "GET", "valid", "200 runs, no player ids", 200, `${ST}/runs`, {}, (r) => r.data.runs.length && !r.data.runs[0].playerId);
await at(`${ST}/runs`, "GET", "page=abc", "200 page 1", 200, `${ST}/runs?page=abc`, {}, (r) => r.data.page === 1);
await at(`${ST}/runs`, "GET", "search is junk", "200 empty", 200, `${ST}/runs?player=%25`, {}, (r) => r.data.total === 0);
await at(`${ST}/run`, "GET", "valid", "200", 200, `${ST}/run?id=${runs.data.runs[0].id}`);
await at(`${ST}/run`, "GET", "no id", "404", 404, `${ST}/run`);
await at(`${ST}/run`, "GET", "id=constructor", "404", 404, `${ST}/run?id=constructor`);
await at(`${ST}/player`, "GET", "valid", "200", 200, `${ST}/player?run=${p1.runId}`, {}, (r) => r.data.runs.length > 0);
await at(`${ST}/player`, "GET", "unknown run", "404", 404, `${ST}/player?run=nope`);
await at(`${ST}/export`, "GET", "valid", "200 CSV, formulas defused", 200, `${ST}/export`, {}, (r) => r.headers.get("content-type").startsWith("text/csv") && r.text.includes(`"'=HYPERLINK`));
await at(`${ST}/export`, "GET", "unknown dive", "404", 404, `${ST}/export?dive=42`);
await at(`${ST}/nope`, "GET", "unknown view", "404", 404, `${ST}/nope`);
await at("/api/admin/nope", "GET", "unknown section", "404", 404, "/api/admin/nope");

// ---------- admin: reports ----------

const RP = "/api/admin/reports";
const open = await at(RP, "GET", "valid", "200 3 open", 200, RP, {}, (r) => r.data.count === 3);
const reportFor = (pid) => open.data.groups.find((g) => g.promptId === pid).reports[0].id;
await at(RP, "POST", "no body", "400", 400, RP);
await at(RP, "POST", "unknown report", "404", 404, RP, { body: { id: "nope", action: "dismiss" } });
await at(RP, "POST", "bad action", "400 bad_action", 400, RP, { body: { id: reportFor(first7[0]), action: "zzz" } }, err("bad_action"));
await at(RP, "POST", "alias to unknown answer", "404", 404, RP, { body: { id: reportFor(first7[0]), action: "alias", answerId: "nope" } });
await at(RP, "POST", "new answer, no tier", "400 bad_tier", 400, RP, { body: { id: reportFor(first7[1]), action: "new-answer" } }, err("bad_tier"));
await at(RP, "POST", "accept as alias", "200", 200, RP, { body: { id: reportFor(first7[0]), action: "alias", answerId: byId()[first7[0]].answers[0].id } });
await at(RP, "POST", "accept as new answer", "200", 200, RP, { body: { id: reportFor(first7[1]), action: "new-answer", tier: "Rare" } });
await at(RP, "POST", "dismiss", "200", 200, RP, { body: { id: reportFor(first7[2]), action: "dismiss" } });
await at(RP, "POST", "resolve twice", "409 already_resolved", 409, RP, { body: { id: reportFor(first7[2]), action: "dismiss" } }, err("already_resolved"));

// ---------- admin: review queue ----------

for (let i = 0; i < 2; i++) {
  const r = await newRun();
  await run(r, "GET", "/prompt/0");
  for (const text of ["flurble gadget", "wombat station", "mystery palace", "zebra lounge"]) await run(r, "POST", "/answer", { body: { index: 0, text } });
}
const V = "/api/admin/review";
const queue = await at(V, "GET", "valid", "200 open items", 200, V, {}, (r) => r.data.items.length >= 4);
await at(V, "GET", "other views", "200", 200, `${V}?view=filtered&all=1`);
await at(V, "GET", "unknown dive", "404", 404, `${V}?dive=abc`);
const item = (text) => queue.data.items.find((i) => i.example === text).id;
await at(V, "POST", "no body", "400", 400, V);
await at(V, "POST", "empty object", "400 bad_action", 400, V, { body: {} }, err("bad_action"));
await at(V, "POST", "dismiss with ids not an array", "400", 400, V, { body: { action: "dismiss", ids: "x" } });
await at(V, "POST", "alias, unknown item", "404", 404, V, { body: { action: "alias", id: "nope", answerId: "x" } });
await at(V, "POST", "alias, no answerId", "400", 400, V, { body: { action: "alias", id: item("flurble gadget") } });
await at(V, "POST", "add as alias", "200", 200, V, { body: { action: "alias", id: item("flurble gadget"), answerId: byId()[first7[0]].answers[1].id } });
await at(V, "POST", "add as new answer", "200", 200, V, { body: { action: "new-answer", id: item("wombat station") } });
await at(V, "POST", "dismiss", "200", 200, V, { body: { action: "dismiss", id: item("mystery palace") } });
await at(V, "POST", "undo dismissal", "200", 200, V, { body: { action: "undo", key: `${first7[0]}:mysterypalace` } });
await at(V, "POST", "dismiss everywhere", "200", 200, V, { body: { action: "dismiss-everywhere", id: item("zebra lounge") } });
await at(V, "POST", "dismiss one-offs", "200", 200, V, { body: { action: "dismiss-one-offs", dive: 1 } });
await at(V, "POST", "dismiss one-offs, dive is a string", "400 or 404", [400, 404], V, { body: { action: "dismiss-one-offs", dive: "1" } });
await at(V, "POST", "undo with no key", "400", 400, V, { body: { action: "undo" } });
await at(V, "POST", "restore with no ids", "400", 400, V, { body: { action: "restore" } });
await at(V, "POST", "undo unknown key (idempotent)", "200 or 404", [200, 404], V, { body: { action: "undo", key: "nope" } });

// ---------- admin: prompt editing ----------

const getPrompt = async (id) => (await ad("GET", "/api/admin/prompts")).data.prompts.find((p) => p.id === id);
const P = "/api/admin/prompts/{id}";
const sp = `/api/admin/prompts/${spare}`;
const spP = await getPrompt(spare);
await at(P, "PATCH", "unknown prompt", "404", 404, "/api/admin/prompts/nope", { body: {} });
await at(P, "PATCH", "no body", "400", 400, sp);
await at(P, "PATCH", "valid sourceNote", "200", 200, sp, { body: { sourceNote: "checked" } });
await at(P, "PATCH", "bad status", "400", 400, sp, { body: { status: "zzz" } }, err("bad_status"));
await at(P, "PATCH", "completeSet is a string", "400", 400, sp, { body: { completeSet: "yes" } });
await at(P, "PATCH", "blank text", "400", 400, sp, { body: { text: "  " } });
await at(P, "PATCH", "duplicate text", "409", 409, sp, { body: { text: prompts[0].text } });
await at(P, "PATCH", "bad date", "400 bad_date", 400, sp, { body: { asOf: "yesterday" } }, err("bad_date"));
await at(P, "PATCH", "impossible date 2026-02-31", "400 bad_date", 400, sp, { body: { asOf: "2026-02-31" } });
await at(P, "PATCH", "asOf is an array", "400", 400, sp, { body: { asOf: ["2026-01-01"] } });
await at(P, "PATCH", "sourceNote is a number", "400", 400, sp, { body: { sourceNote: 5 } });
await at(P, "PATCH", "fillers is a string", "400", 400, sp, { body: { fillers: "the" } });
await at(P, "PATCH", "unknown field only", "200 (ignored) or 400", [200, 400], sp, { body: { bogus: 1 } });
await at(P, "PATCH", "path with an extra segment", "404", 404, `${sp}/zzz`, { body: {} });

const AN = `${P}/answers`;
const many = () => `Probe ${crypto.randomBytes(6).toString("hex")}`;
await at(AN, "POST", "unknown prompt", "404", 404, "/api/admin/prompts/nope/answers", { body: { name: "x y" } });
await at(AN, "POST", "empty object", "400", 400, `${sp}/answers`, { body: {} });
await at(AN, "POST", "bad tier", "400 bad_tier", 400, `${sp}/answers`, { body: { name: many(), tier: "Mythic" } }, err("bad_tier"));
await at(AN, "POST", "name is an object", "400", 400, `${sp}/answers`, { body: { name: { a: 1 } } });
await at(AN, "POST", "name is 500 characters (players can type 80)", "400", 400, `${sp}/answers`, { body: { name: "long ".repeat(100) } });
const added = await at(AN, "POST", "valid", "200 answerId", 200, `${sp}/answers`, { body: { name: "Probe Answer Alpha" } }, (r) => r.data.answerId);
await at(AN, "POST", "same answer again", "409", 409, `${sp}/answers`, { body: { name: "Probe Answer Alpha" } });

const AL = `${P}/aliases`;
const aid = added.data.answerId;
await at(AL, "POST", "empty object", "400", 400, `${sp}/aliases`, { body: {} });
await at(AL, "POST", "alias is a number", "400", 400, `${sp}/aliases`, { body: { answerId: aid, alias: 123 } });
await at(AL, "POST", "unknown answer", "404", 404, `${sp}/aliases`, { body: { answerId: "nope", alias: "abc" } });
await at(AL, "POST", "too short", "400", 400, `${sp}/aliases`, { body: { answerId: aid, alias: "a" } });
await at(AL, "POST", "belongs to another answer", "409", 409, `${sp}/aliases`, { body: { answerId: aid, alias: spP.answers[0].canonical } });
await at(AL, "POST", "valid", "200", 200, `${sp}/aliases`, { body: { answerId: aid, alias: "probe alpha alias" } });
await at(AL, "POST", "same alias again", "409", 409, `${sp}/aliases`, { body: { answerId: aid, alias: "probe alpha alias" } });

const AE = `${AN}/{answerId}`;
await at(AE, "PATCH", "unknown answer", "404", 404, `${sp}/answers/nope`, { body: {} });
await at(AE, "PATCH", "no body", "400", 400, `${sp}/answers/${aid}`);
await at(AE, "PATCH", "valid tier", "200", 200, `${sp}/answers/${aid}`, { body: { tier: "Epic" } });
await at(AE, "PATCH", "bad tier", "400", 400, `${sp}/answers/${aid}`, { body: { tier: "Mythic" } });
await at(AE, "PATCH", "name is null", "400", 400, `${sp}/answers/${aid}`, { body: { name: null } });
await at(AE, "PATCH", "category is null", "400", 400, `${sp}/answers/${aid}`, { body: { category: null } });
await at(AE, "PATCH", "aliases hold objects", "400", 400, `${sp}/answers/${aid}`, { body: { aliases: [{ x: 1 }] } });
await at(AE, "DELETE", "unknown answer", "404", 404, `${sp}/answers/nope`);
await at(AE, "DELETE", "valid", "200", 200, `${sp}/answers/${aid}`);
await at(AE, "DELETE", "answer on the live dive, unconfirmed", "409 delete_warning or 400", [409, 400], `/api/admin/prompts/${first7[3]}/answers/${byId()[first7[3]].answers.at(-1).id}`);

const G = `${P}/guesses`;
await at(G, "PUT", "no body", "400", 400, `${sp}/guesses`);
await at(G, "PUT", "text is a number", "400", 400, `${sp}/guesses`, { body: { text: 1 } });
await at(G, "PUT", "over 20,000 chars", "400", 400, `${sp}/guesses`, { body: { text: "x".repeat(20001) } });
await at(G, "PUT", "bad line", "400", 400, `${sp}/guesses`, { body: { text: "no arrow" } });
await at(G, "PUT", "unknown prompt", "404", 404, "/api/admin/prompts/nope/guesses", { body: { text: "" } });
await at(G, "PUT", "valid", "200", 200, `${sp}/guesses`, { body: { text: "hello => none" } });

const O = "/api/admin/prompts/order";
const ids = prompts.map((p) => p.id);
await at(O, "POST", "no body", "400", 400, O);
await at(O, "POST", "missing ids", "400", 400, O, { body: { ids: ids.slice(1) } });
await at(O, "POST", "duplicate id", "400", 400, O, { body: { ids: [...ids.slice(1), ids[1]] } });
await at(O, "POST", "valid", "200", 200, O, { body: { ids: [...ids].reverse() } });

const C = "/api/admin/check";
await at(C, "POST", "no body", "400", 400, C);
await at(C, "POST", "8 ids", "400", 400, C, { body: { promptIds: ids.slice(0, 8) } });
await at(C, "POST", "unknown id", "404", 404, C, { body: { promptIds: ["nope"] } });
await at(C, "POST", "valid", "200 reports", 200, C, { body: { promptIds: first7 } }, (r) => r.data.reports.length === 7);

const I = "/api/admin/import";
const block = ["A probe import prompt", "Testing", "Alpha Hall,AH,rare", "Bravo Court,,"].join("\n");
await at(I, "POST", "no body", "400", 400, I);
await at(I, "POST", "text is a number", "400", 400, I, { body: { text: 4 } });
await at(I, "POST", "empty text", "200 preview listing problems", 200, I, { body: { text: "" } }, (r) => r.data.problems.length > 0);
await at(I, "POST", "preview", "200 rows, nothing saved", 200, I, { body: { text: block } }, (r) => r.data.rows.length === 2);
await at(I, "POST", "save with problems", "400 has_problems", 400, I, { body: { text: "", save: true } }, err("has_problems"));
const imported = await at(I, "POST", "save", "200 draft", 200, I, { body: { text: block, save: true } }, (r) => r.data.id);
await at(I, "POST", "save the same again", "400", 400, I, { body: { text: block, save: true } });
await at(P, "PATCH", "approve with 2 answers", "400 too_few_answers", 400, `/api/admin/prompts/${imported.data.id}`, { body: { status: "approved" } }, err("too_few_answers"));

// ---------- scheduling, second dive, reveal ----------

const N = `${S}/next`;
const later = "2027-06-01T09:00";
prompts = (await ad("GET", "/api/admin/prompts")).data.prompts;
await at(`${S}/publish`, "POST", "nothing scheduled", "409 not_scheduled", 409, `${S}/publish`, {}, err("not_scheduled"));
await at(N, "PATCH", "nothing scheduled", "409", 409, N, { body: { at: later } }, err("not_scheduled"));
await at(N, "DELETE", "nothing scheduled", "409", 409, N, {}, err("not_scheduled"));
await at(N, "POST", "no body", "400", 400, N);
await at(N, "POST", "time in the past", "400", 400, N, { body: { promptIds: next7, number: 2, at: "2020-01-01T09:00" } }, err("time_in_past"));
await at(N, "POST", "time is junk", "400", 400, N, { body: { promptIds: next7, number: 2, at: "soon" } }, err("bad_time"));
await at(N, "POST", "valid", "200", 200, N, { body: { promptIds: next7, number: 2, at: later } });
await at(N, "POST", "a second one", "409", 409, N, { body: { promptIds: next7, number: 2, at: later } }, err("already_scheduled"));
await at(P, "PATCH", "retire a prompt in the scheduled dive", "409", 409, `/api/admin/prompts/${next7[0]}`, { body: { status: "retired" } }, err("in_scheduled_dive"));
await at(N, "PATCH", "valid new time", "200", 200, N, { body: { at: "2027-07-01T09:00" } });
await at(N, "PATCH", "bad time", "400", 400, N, { body: { at: 5 } });
await at(N, "DELETE", "valid cancel", "200", 200, N);
await at(N, "PUT", "PUT on .../schedule/next (no such route)", "404 or 405, publishes nothing", [404, 405], N, { body: { promptIds: next7, number: 2 } });
const nowDive = (await call("GET", "/api/daily/today")).data.puzzleNumber;
const upcoming = nowDive + 1;
const scheduledIds = nowDive === 1 ? next7 : first7;
await at(N, "POST", "schedule again", "200", 200, N, { body: { promptIds: scheduledIds, number: upcoming, at: later } });
await at(S, "PUT", "publish by hand while one is scheduled", "409 already_scheduled", 409, S, { body: { promptIds: next7, number: upcoming } }, err("already_scheduled"));
await at(`${S}/publish`, "POST", "publish the scheduled dive now", "200", 200, `${S}/publish`, {}, (r) => r.data.daily.puzzleNumber === upcoming);
await t(R, "GET", "closed dive 1", "200 7 prompts", 200, "/api/daily/1/reveal", {}, (r) => r.data.prompts.length === 7);
await t(L, "GET", "closed dive not reused by the live one, anyone", "200", 200, `${L}?dive=${nowDive}&prompt=0`, {});
await rt(closer, "/rating", "POST", "after the next dive is out", "409 rating_closed", 409, "/rating", { body: { rating: 5 } }, err("rating_closed"));
await at(S, "PUT", "replace the current dive", "200 version 2", 200, S, { body: { promptIds: scheduledIds, number: upcoming, replace: true } }, (r) => r.data.daily.version === 2);

// ---------- wrong methods ----------

const methods = ["GET", "POST", "PUT", "PATCH", "DELETE"];
const allowed = {
  "/api/daily/today": ["GET"],
  "/api/daily/1/reveal": ["GET"],
  "/api/run/start": ["POST"],
  "/api/run/x": ["GET"],
  "/api/run/x/prompt/0": ["GET"],
  "/api/run/x/answer": ["POST"],
  "/api/run/x/finish": ["POST"],
  "/api/run/x/quit": ["POST"],
  "/api/run/x/details": ["GET"],
  "/api/run/x/rank": ["GET"],
  "/api/run/x/rating": ["GET", "POST"],
  "/api/run/x/report": ["GET", "POST"],
  "/api/answers": ["GET"],
  "/api/stats/public": ["GET"],
  "/api/stats/me": ["GET"],
};
for (const [path, ok] of Object.entries(allowed)) {
  const endpoint = path.replace("/x", "/{runId}").replace("/daily/1", "/daily/{date}").replace("/0", "/{i}");
  for (const m of methods.filter((m) => !ok.includes(m))) await t(endpoint, m, "wrong method", "405", 405, path, {});
}
// admin is one catch-all route exporting every method
for (const [m, path] of [["POST", "/api/admin/session"], ["GET", "/api/admin/login"], ["GET", "/api/admin/import"], ["PUT", "/api/admin/prompts"], ["DELETE", "/api/admin/reports"], ["PATCH", "/api/admin/stats"]]) {
  await at(path, m, "wrong method (with cookie)", "405 (404 also rejects)", [405, 404], path, { body: {} });
}

// ---------- logout ----------

const O2 = "/api/admin/logout";
await t(O2, "POST", "without a cookie", "200 or 401", [200, 401], O2, {});
await t(O2, "POST", "valid", "200 cookie cleared", 200, O2, { cookie: admin }, (r) => /wd_admin=;/.test(r.setCookie.join()));
await t(O2, "GET", "old cookie replayed after logout", "401", 401, "/api/admin/session", { cookie: admin });

// ---------- report ----------

stop();
const cell = (s) => String(s).replaceAll("|", "\\|").replace(/[\r\n]+/g, " ");
const failed = rows.filter((r) => !r.ok);
const table = (list) => ["| Endpoint | Method | Test | Expected | Actual | Result |", "|---|---|---|---|---|---|", ...list.map((r) => `| ${[r.endpoint, r.method, r.test, r.expected, r.actual, r.ok ? "PASS" : "**FAIL**"].map(cell).join(" | ")} |`)].join("\n");
fs.writeFileSync(REPORT, `# API test results\n\n${rows.length} tests, ${rows.length - failed.length} passed, ${failed.length} failed.\n\n## Failures\n\n${table(failed)}\n\n## All tests\n\n${table(rows)}\n`);
console.log(`${rows.length} tests, ${failed.length} failed. Table: ${REPORT}`);
for (const r of failed) console.log(`FAIL ${r.method} ${r.endpoint} | ${r.test} | want ${r.expected} | got ${r.actual}`);
const serverErrors = log.split("\n").filter((l) => /Error|⨯/.test(l));
console.log(`server log error lines: ${serverErrors.length}`);
console.log([...new Set(serverErrors)].slice(0, 15).join("\n"));
process.exit(0);
