import { cookies } from "next/headers";
import { MIN_ANSWERS_TO_APPROVE, MIN_COMPLETE_SET_ANSWERS, minAnswersFor } from "@/lib/approval";
import { GameError } from "@/lib/game";
import { handle, json, rateLimit, requireAdmin } from "@/lib/http";
import { parseImport, slug } from "@/lib/importAnswers";
import { addAlias, deleteAnswer, getPromptOr404, withEditedAnswer, withNewAnswer, type EditAnswerInput, type NewAnswerInput } from "@/lib/content";
import { compileMatcher } from "@/lib/matcher";
import { normalize } from "@/lib/normalize";
import { autoPublish, byPosition, editDive, lockReasons, planPrompts, playerCount, PROMPTS_PER_DAY, publishDive, replaceToday, unpublishDive } from "@/lib/schedule";
import { TIERS } from "@/lib/scoring";
import { ADMIN_COOKIE, adminConfigured, checkAdminPassword, makeAdminSession } from "@/lib/security";
import { openReports, resolveReport, type ReportAction } from "@/lib/reports";
import { getStore } from "@/lib/store";
import { addDays, isDateString, pacificDate } from "@/lib/time";
import { activeAnswers, type Answer, type Prompt, type PromptStatus } from "@/lib/types";

type Ctx = { params: Promise<{ path: string[] }> };

async function body<T>(req: Request): Promise<T> {
  const b = (await req.json().catch(() => null)) as T | null;
  if (!b || typeof b !== "object") throw new GameError("bad_body");
  return b;
}

async function GETx(_req: Request, ctx: Ctx) {
  const [section] = (await ctx.params).path;
  await requireAdmin();
  const store = getStore();

  if (section === "prompts") {
    const prompts = await store.listPrompts();
    return json({
      normalMin: MIN_ANSWERS_TO_APPROVE,
      prompts: prompts
        .sort(byPosition)
        .map((p) => ({ ...p, answers: activeAnswers(p), minAnswers: minAnswersFor(p), warnings: compileMatcher(p).warnings })),
    });
  }

  if (section === "review") {
    const prompts = new Map((await store.listPrompts()).map((p) => [p.id, p]));
    const items = (await store.listUnmatched())
      .filter((u) => !u.resolved)
      .sort((a, b) => b.count - a.count || b.date.localeCompare(a.date))
      .slice(0, 200)
      .map((u) => ({ ...u, promptText: prompts.get(u.promptId)?.text ?? u.promptId, promptCategory: prompts.get(u.promptId)?.category ?? "" }));
    const answers: Record<string, { id: string; canonical: string; aliases: string[]; tier?: string }[]> = {};
    for (const u of items) answers[u.promptId] ??= activeAnswers(prompts.get(u.promptId) ?? { answers: [] }).map((a) => ({ id: a.id, canonical: a.canonical, aliases: a.aliases.map((x) => x.text), tier: a.tier })).sort((a, b) => a.canonical.localeCompare(b.canonical));
    return json({ items, answers });
  }

  if (section === "reports") return json(await openReports());

  if (section === "stats") {
    const today = pacificDate();
    const totals = await store.getRunTotals(["all", today]);
    return json({ total: totals.all, today: totals[today] });
  }

  if (section === "schedule") {
    const today = pacificDate();
    // reading the schedule never publishes anything
    const published = [];
    const dailies = await store.listDailies();
    const runs = await store.getRunTotals(dailies.map((d) => d.date));
    for (const d of dailies) {
      published.push({ runs: runs[d.date], date: d.date, puzzleNumber: d.puzzleNumber, promptIds: d.promptIds, locked: await lockReasons(d.date), version: d.version ?? 1, players: await playerCount(d) });
    }
    const prompts = (await store.listPrompts()).sort(byPosition);
    const recent = dailies.slice(-3);
    const approved = prompts
      .filter((p) => p.status === "approved")
      .map((p) => ({
        id: p.id,
        text: p.text,
        category: p.category,
        answers: activeAnswers(p).length,
        completeSet: !!p.completeSet,
        lastDive: dailies.filter((d) => d.promptIds.includes(p.id)).at(-1)?.puzzleNumber ?? null,
        recent: recent.some((d) => d.promptIds.includes(p.id)),
      }));
    return json({
      today,
      tomorrow: addDays(today, 1),
      published,
      // only auto publish fills the draft in; by hand it starts blank
      next: autoPublish() ? await planPrompts((published.at(-1)?.puzzleNumber ?? 0) + 1) : [],
      approved,
      names: Object.fromEntries(prompts.map((p) => [p.id, p.text])),
      perDay: PROMPTS_PER_DAY,
      autoPublish: autoPublish(),
    });
  }

  if (section === "session") return json({ configured: adminConfigured() });
  throw new GameError("not_found", 404);
}

async function POSTx(req: Request, ctx: Ctx) {
  const path = (await ctx.params).path;
  const store = getStore();

  if (path[0] === "login") {
    await rateLimit("admin-login", 5);
    const { password } = await body<{ password?: string }>(req);
    if (!adminConfigured()) throw new GameError("admin_not_configured", 503);
    if (!password || !checkAdminPassword(password)) throw new GameError("wrong_password", 401);
    (await cookies()).set(ADMIN_COOKIE, makeAdminSession(), { httpOnly: true, sameSite: "strict", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 7 * 86400 });
    return json({ ok: true });
  }
  if (path[0] === "logout") {
    (await cookies()).delete(ADMIN_COOKIE);
    return json({ ok: true });
  }

  await requireAdmin();

  // POST /api/admin/prompts/order { ids }  (every prompt id, in the new order)
  if (path[0] === "prompts" && path[1] === "order" && path.length === 2) {
    const { ids } = await body<{ ids?: unknown }>(req);
    const prompts = new Map((await store.listPrompts()).map((p) => [p.id, p]));
    if (!Array.isArray(ids) || ids.length !== prompts.size || new Set(ids).size !== ids.length || !ids.every((id) => prompts.has(id))) {
      throw new GameError("need_every_prompt_once");
    }
    for (const [position, id] of (ids as string[]).entries()) await store.savePrompt({ ...prompts.get(id)!, position });
    return json({ ok: true });
  }

  // POST /api/admin/prompts/{id}/aliases  { answerId, alias }
  if (path[0] === "prompts" && path[2] === "aliases") {
    const p = await getPromptOr404(path[1]);
    const b = await body<{ answerId?: string; alias?: string }>(req);
    if (!b.answerId || !b.alias) throw new GameError("bad_body");
    await store.savePrompt(addAlias(p, b.answerId, b.alias));
    return json({ ok: true });
  }

  // POST /api/admin/prompts/{id}/answers  NewAnswerInput
  if (path[0] === "prompts" && path[2] === "answers" && path.length === 3) {
    const added = await withNewAnswer(await getPromptOr404(path[1]), await body<NewAnswerInput>(req));
    await store.savePrompt(added.prompt);
    return json({ ok: true, answerId: added.id });
  }

  // POST /api/admin/review { id, action: "alias" | "new-answer" | "dismiss", answerId? }
  if (path[0] === "review") {
    const b = await body<EditAnswerInput & { id: string; action: string; answerId?: string; keepTyped?: unknown }>(req);
    const item = (await store.listUnmatched()).find((u) => u.id === b.id);
    if (!item) throw new GameError("not_found", 404);
    if (b.action === "alias" || b.action === "new-answer") {
      const p = await getPromptOr404(item.promptId);
      if (b.action === "alias") {
        if (!b.answerId) throw new GameError("bad_body");
        // with a name, the answer is renamed in the same save
        const edited = b.name === undefined ? p : await withEditedAnswer(p, b.answerId, b);
        await store.savePrompt(addAlias(edited, b.answerId, item.example));
      } else {
        const added = await withNewAnswer(p, { ...b, name: b.name ?? item.example });
        await store.savePrompt(b.keepTyped === false ? added.prompt : addAlias(added.prompt, added.id, item.example));
      }
    }
    await store.resolveUnmatched(item.id);
    return json({ ok: true });
  }

  // POST /api/admin/reports { id, action: "alias" | "new-answer" | "dismiss", answerId?, name?, tier? }
  if (path[0] === "reports") {
    await resolveReport(await body<ReportAction>(req));
    return json({ ok: true });
  }

  // POST /api/admin/import { text, save?, completeSet? }  (completeSet overrides what the note says)
  // text: prompt, category, then canonical,alias1|alias2,tier lines. Without save it only previews.
  if (path[0] === "import") {
    const b = await body<{ text?: unknown; save?: unknown; completeSet?: unknown }>(req);
    if (typeof b.text !== "string") throw new GameError("missing_fields");
    const { answers, rows, problems, text, category, note, links, completeSet: noted } = parseImport(b.text);
    const completeSet = typeof b.completeSet === "boolean" ? b.completeSet : noted;
    const existing = await store.listPrompts();
    if (text && existing.some((p) => normalize(p.text) === normalize(text))) {
      problems.unshift({ line: 1, message: "A prompt with this text already exists" });
    }
    if (b.save !== true) return json({ text, category, note, links, completeSet, rows, problems, minAnswers: MIN_ANSWERS_TO_APPROVE, minCompleteSet: MIN_COMPLETE_SET_ANSWERS });
    if (problems.length) return json({ error: "has_problems", problems }, 400);
    let id = slug(text);
    while (existing.some((p) => p.id === id)) id += "x";
    const sourceNote = [note, links.length ? `Sources: ${links.join(" | ")}` : ""].filter(Boolean).join("\n");
    const prompt: Prompt = { id, text, category, sourceNote, asOf: pacificDate(), status: "draft", fillers: [], answers, ...(completeSet ? { completeSet } : {}) };
    await store.savePrompt(prompt);
    return json({ ok: true, id, answers: answers.length, warnings: compileMatcher(prompt).warnings });
  }

  throw new GameError("not_found", 404);
}

async function PATCHx(req: Request, ctx: Ctx) {
  const path = (await ctx.params).path;
  await requireAdmin();
  const store = getStore();
  // PATCH /api/admin/prompts/{id}/answers/{answerId} EditAnswerInput  ({ tier: null } clears it)
  if (path[0] === "prompts" && path[2] === "answers" && path.length === 4) {
    const p = await getPromptOr404(path[1]);
    await store.savePrompt(await withEditedAnswer(p, path[3], await body<EditAnswerInput>(req)));
    return json({ ok: true });
  }
  // PATCH /api/admin/prompts/{id} { status?, completeSet?, sourceNote?, text?, asOf?, fillers? }
  if (path[0] === "prompts" && path[1] && path.length === 2) {
    const p = await getPromptOr404(path[1]);
    const b = await body<{ status?: PromptStatus; completeSet?: unknown; sourceNote?: string; text?: string; asOf?: string; fillers?: string[] }>(req);
    if (b.status && !["draft", "approved", "retired"].includes(b.status)) throw new GameError("bad_status");
    if (b.completeSet !== undefined && typeof b.completeSet !== "boolean") throw new GameError("bad_body");
    // Approving, or unticking "complete set" on an approved prompt, must leave it within the rule.
    const next = { status: b.status ?? p.status, completeSet: b.completeSet ?? p.completeSet };
    const min = minAnswersFor(next);
    if (next.status === "approved" && (b.status === "approved" || b.completeSet === false) && activeAnswers(p).length < min) {
      throw new GameError("too_few_answers", 400, { count: activeAnswers(p).length, min });
    }
    if (b.asOf && !isDateString(b.asOf)) throw new GameError("bad_date");
    let text: string | undefined;
    if (b.text !== undefined) {
      text = typeof b.text === "string" ? b.text.trim() : "";
      if (!text) throw new GameError("empty_prompt_text");
      if ((await store.listPrompts()).some((o) => o.id !== p.id && normalize(o.text) === normalize(text!))) {
        throw new GameError("duplicate_prompt_text", 409);
      }
    }
    await store.savePrompt({
      ...p,
      ...(b.status ? { status: b.status } : {}),
      ...(typeof b.completeSet === "boolean" ? { completeSet: b.completeSet } : {}),
      ...(typeof b.sourceNote === "string" ? { sourceNote: b.sourceNote } : {}),
      ...(text ? { text } : {}),
      ...(b.asOf ? { asOf: b.asOf } : {}),
      ...(Array.isArray(b.fillers) ? { fillers: b.fillers.map(String) } : {}),
    });
    return json({ ok: true });
  }
  throw new GameError("not_found", 404);
}

async function PUTx(req: Request, ctx: Ctx) {
  const path = (await ctx.params).path;
  await requireAdmin();
  const store = getStore();
  // PUT /api/admin/schedule { date, promptIds, edit?, replace? }  publishes a dive; edit changes an
  // unplayed one; replace puts a new version up for today
  if (path[0] === "schedule") {
    const b = await body<{ date?: unknown; promptIds?: unknown; edit?: unknown; replace?: unknown }>(req);
    // replacing is only for today; a stale page asking for another day is refused
    if (b.replace === true && b.date !== pacificDate()) throw new GameError("replace_today_only");
    const daily = b.replace === true ? await replaceToday(b.promptIds) : b.edit === true ? await editDive(b.date, b.promptIds) : await publishDive(b.date, b.promptIds);
    return json({ ok: true, daily });
  }
  throw new GameError("not_found", 404);
}

async function DELETEx(req: Request, ctx: Ctx) {
  const path = (await ctx.params).path;
  await requireAdmin();
  // DELETE /api/admin/prompts/{id}/answers/{answerId}?confirmed=1
  if (path[0] === "prompts" && path[2] === "answers" && path.length === 4) {
    const confirmed = new URL(req.url).searchParams.get("confirmed") === "1";
    return json({ ok: true, ...(await deleteAnswer(await getPromptOr404(path[1]), path[3], confirmed)) });
  }
  // DELETE /api/admin/schedule/{date}  unpublishes a dive nobody has played
  if (path[0] === "schedule" && path.length === 2 && isDateString(path[1])) {
    await unpublishDive(path[1]);
    return json({ ok: true });
  }
  throw new GameError("not_found", 404);
}

export const GET = (req: Request, ctx: Ctx) => handle(() => GETx(req, ctx));
export const POST = (req: Request, ctx: Ctx) => handle(() => POSTx(req, ctx));
export const PATCH = (req: Request, ctx: Ctx) => handle(() => PATCHx(req, ctx));
export const PUT = (req: Request, ctx: Ctx) => handle(() => PUTx(req, ctx));
export const DELETE = (req: Request, ctx: Ctx) => handle(() => DELETEx(req, ctx));
