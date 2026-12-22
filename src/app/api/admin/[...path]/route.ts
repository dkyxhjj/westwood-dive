import { cookies } from "next/headers";
import { MIN_ANSWERS_TO_APPROVE, MIN_COMPLETE_SET_ANSWERS, minAnswersFor } from "@/lib/approval";
import { currentDive, GameError, goLive } from "@/lib/game";
import { handle, hasAdminSession, json, rateLimit, requireAdmin } from "@/lib/http";
import { checkPrompt, parseGuesses } from "@/lib/promptCheck";
import { parseImport, slug } from "@/lib/importAnswers";
import { addAlias, deleteAnswer, getPromptOr404, withEditedAnswer, withNewAnswer, type EditAnswerInput, type NewAnswerInput } from "@/lib/content";
import { compileMatcher } from "@/lib/matcher";
import { normalize } from "@/lib/normalize";
import { byUse, pickable, playerCount, PROMPTS_PER_DIVE, cancelScheduledDive, publishNewDive, publishScheduledNow, removePrompt, replaceCurrentDive, rescheduleDive, restorePrompt, scheduleDive, useCounts } from "@/lib/schedule";
import { TIERS } from "@/lib/scoring";
import { savedTheme, THEME_SETTING } from "@/lib/activeTheme";
import { TIER_THEMES } from "@/lib/tierThemes";
import { referralReport, REFERRALS_SETTING, referralsOn } from "@/lib/referrals";
import { ADMIN_COOKIE, adminConfigured, checkAdminPassword, makeAdminSession } from "@/lib/security";
import { dismissEverywhere, dismissInputs, dismissOneOffs, restoreInputs, reviewItem, reviewQueue, undoDismissal } from "@/lib/review";
import { openReports, resolveReport, type ReportAction } from "@/lib/reports";
import { diveRunPage, diveSummary, exportRuns, playerHistory, promptMisses, promptPicks, runDetail } from "@/lib/stats";
import { getStore } from "@/lib/store";
import { isDateString, pacificDate } from "@/lib/time";
import { activeAnswers, type Answer, type Prompt, type PromptStatus } from "@/lib/types";

type Ctx = { params: Promise<{ path: string[] }> };

async function body<T>(req: Request): Promise<T> {
  const b = (await req.json().catch(() => null)) as T | null;
  if (!b || typeof b !== "object") throw new GameError("bad_body");
  return b;
}

/** Streamed, so a big export isn't held to a response size limit. */
function csv({ filename, lines }: Awaited<ReturnType<typeof exportRuns>>): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async pull(controller) {
      const { value, done } = await lines.next();
      if (done) controller.close();
      else controller.enqueue(encoder.encode(value));
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${filename}"`, "Cache-Control": "no-store" },
  });
}

async function GETx(req: Request, ctx: Ctx) {
  const path = (await ctx.params).path;
  const [section, view] = path;
  await requireAdmin();
  await goLive();
  const store = getStore();

  // GET /api/admin/prompts/{id}/misses  what players typed on it and had turned down
  if (section === "prompts" && path[2] === "misses" && path.length === 3) return json(await promptMisses(path[1]));
  // GET /api/admin/prompts/{id}/usage  what Delete would do to it (see PromptUsage)
  if (section === "prompts" && path[2] === "usage" && path.length === 3) {
    const p = await getPromptOr404(path[1]);
    return json({ ...(await store.promptUsage(p.id)), answers: activeAnswers(p).length });
  }

  if (section === "prompts") {
    const prompts = await store.listPrompts();
    const uses = useCounts(await store.listDailies());
    return json({
      normalMin: MIN_ANSWERS_TO_APPROVE,
      prompts: prompts
        .sort(byUse(uses))
        .map((p) => ({ ...p, answers: activeAnswers(p), minAnswers: minAnswersFor(p), timesUsed: uses.get(p.id) ?? 0, warnings: compileMatcher(p).warnings })),
    });
  }

  // GET /api/admin/review?dive=N&view=open|filtered|archived|dismissed&all=1
  if (section === "review") {
    const query = new URL(req.url).searchParams;
    return json(await reviewQueue({ dive: query.get("dive"), view: query.get("view"), all: query.get("all") === "1" }));
  }

  if (section === "reports") return json(await openReports());

  // GET /api/admin/stats/{summary|answers|runs|run|player|export}  (dive is a number; default current)
  if (section === "stats" && view) {
    const query = new URL(req.url).searchParams;
    const dive = query.get("dive");
    const filter = { dive, countedOnly: query.get("counted") === "1", search: query.get("player") ?? "" };
    if (view === "summary") return json(await diveSummary(dive));
    if (view === "answers") return json(await promptPicks(dive, query.get("prompt")));
    if (view === "runs") return json(await diveRunPage(filter, Number(query.get("page") ?? 1)));
    if (view === "run") return json(await runDetail(query.get("id")));
    if (view === "player") return json(await playerHistory(query.get("run")));
    if (view === "export") return csv(await exportRuns(filter));
    throw new GameError("not_found", 404);
  }

  if (section === "stats") {
    const id = (await currentDive())?.date;
    const totals = await store.getRunTotals(id ? ["all", id] : ["all"]);
    return json({ total: totals.all, dive: id ? totals[id] : 0 });
  }

  if (section === "schedule") {
    const published = [];
    const dailies = await store.listDailies();
    const runs = await store.getRunTotals(dailies.map((d) => d.date));
    for (const d of dailies) {
      published.push({ runs: runs[d.date], puzzleNumber: d.puzzleNumber, promptIds: d.promptIds, version: d.version ?? 1, players: await playerCount(d) });
    }
    const prompts = (await store.listPrompts()).sort(byUse(useCounts(dailies)));
    const recent = dailies.slice(-3);
    const approved = prompts
      .filter(pickable)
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
      published,
      scheduled: (await store.getScheduled()) ?? null,
      approved,
      names: Object.fromEntries(prompts.map((p) => [p.id, p.text])),
      perDive: PROMPTS_PER_DIVE,
    });
  }

  // GET /api/admin/theme  the preset players see, and the ones there are
  if (section === "theme" && path.length === 1) return json({ theme: (await savedTheme()).id, themes: TIER_THEMES.map(({ id, name }) => ({ id, name })) });

  // GET /api/admin/referrals  whether players see the referral screens
  if (section === "referrals" && path.length === 1) return json({ enabled: await referralsOn() });
  // GET /api/admin/referrals/stats  all-time numbers and the top 10 codes (codes only, never players)
  if (section === "referrals" && path[1] === "stats" && path.length === 2) return json(await referralReport());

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
    (await cookies()).set(ADMIN_COOKIE, makeAdminSession(await store.getAdminEpoch()), { httpOnly: true, sameSite: "strict", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 7 * 86400 });
    return json({ ok: true });
  }
  if (path[0] === "logout") {
    // ends every admin session, copies of this cookie included; only a signed-in admin can
    if (await hasAdminSession()) await store.bumpAdminEpoch();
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

  // POST /api/admin/schedule/next { promptIds, number, at }  at: Pacific "YYYY-MM-DDTHH:MM"
  if (path[0] === "schedule" && path[1] === "next") {
    const b = await body<{ promptIds?: unknown; number?: unknown; at?: unknown }>(req);
    if (typeof b.number !== "number") throw new GameError("bad_body");
    return json({ ok: true, scheduled: await scheduleDive(b.promptIds, b.at, b.number) });
  }
  // POST /api/admin/schedule/publish  puts the scheduled dive up now
  if (path[0] === "schedule" && path[1] === "publish") return json({ ok: true, daily: await publishScheduledNow() });

  // POST /api/admin/check { promptIds }  tries each prompt's matcher; changes nothing
  if (path[0] === "check") {
    const { promptIds } = await body<{ promptIds?: unknown }>(req);
    if (!Array.isArray(promptIds) || promptIds.length === 0 || promptIds.length > PROMPTS_PER_DIVE) throw new GameError("bad_body");
    const all = await store.listPrompts();
    const reports = promptIds.map((id) => {
      const p = all.find((x) => x.id === id);
      if (!p) throw new GameError("prompt_not_found", 404);
      return checkPrompt(p, all);
    });
    return json({ reports });
  }

  // POST /api/admin/prompts/{id}/restore  brings an archived prompt back
  if (path[0] === "prompts" && path[2] === "restore" && path.length === 3) {
    await restorePrompt(path[1]);
    return json({ ok: true });
  }

  // POST /api/admin/prompts/{id}/aliases  { answerId, alias }
  if (path[0] === "prompts" && path[2] === "aliases") {
    const p = await getPromptOr404(path[1]);
    const b = await body<{ answerId?: unknown; alias?: unknown }>(req);
    if (typeof b.answerId !== "string" || typeof b.alias !== "string" || !b.answerId || !b.alias) throw new GameError("bad_body");
    const { prompt, already } = addAlias(p, b.answerId, b.alias);
    if (already) throw new GameError(`alias_adds_nothing:${already}`, 409);
    await store.savePrompt(prompt);
    return json({ ok: true });
  }

  // POST /api/admin/prompts/{id}/answers  NewAnswerInput
  if (path[0] === "prompts" && path[2] === "answers" && path.length === 3) {
    const added = await withNewAnswer(await getPromptOr404(path[1]), await body<NewAnswerInput>(req));
    await store.savePrompt(added.prompt);
    return json({ ok: true, answerId: added.id });
  }

  // POST /api/admin/review { action: "alias" | "new-answer", id, answerId? }, or to clear inputs away:
  // { action: "dismiss", id | ids }, "dismiss-everywhere" { id }, "dismiss-one-offs" { dive },
  // "restore" { ids }, "undo" { key }
  if (path[0] === "review") {
    let notice: string | undefined;
    const b = await body<EditAnswerInput & { id: string; ids?: unknown; key?: unknown; dive?: unknown; action: string; answerId?: string; keepTyped?: unknown }>(req);
    if (b.action === "dismiss") await dismissInputs(b.ids ?? [(await reviewItem(b.id)).id]);
    else if (b.action === "dismiss-everywhere") await dismissEverywhere(b.id);
    else if (b.action === "dismiss-one-offs") return json({ ok: true, ...(await dismissOneOffs(b.dive)) });
    else if (b.action === "restore") await restoreInputs(b.ids);
    else if (b.action === "undo") await undoDismissal(b.key);
    else if (b.action === "alias" || b.action === "new-answer") {
      const item = await reviewItem(b.id);
      const p = await getPromptOr404(item.promptId);
      if (b.action === "alias") {
        if (!b.answerId) throw new GameError("bad_body");
        // with a name, the answer is renamed in the same save
        const edited = b.name === undefined ? p : await withEditedAnswer(p, b.answerId, b);
        const { prompt, already } = addAlias(edited, b.answerId, item.example);
        await store.savePrompt(prompt);
        // a rename saved something, so only a plain "add alias" has nothing to show for itself
        if (already && b.name === undefined) notice = `alias_adds_nothing:${already}`;
      } else {
        const added = await withNewAnswer(p, { ...b, name: b.name ?? item.example });
        await store.savePrompt(b.keepTyped === false ? added.prompt : addAlias(added.prompt, added.id, item.example).prompt);
      }
      // matching inputs leave the queue by themselves; this also covers a typed text not kept
      await store.resolveUnmatched(item.id);
    } else throw new GameError("bad_action");
    return json({ ok: true, notice });
  }

  // POST /api/admin/reports { id, action: "alias" | "new-answer" | "dismiss", answerId?, name?, tier? }
  if (path[0] === "reports") {
    return json({ ok: true, ...(await resolveReport(await body<ReportAction>(req))) });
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
  // PATCH /api/admin/schedule/next { at }
  if (path[0] === "schedule" && path[1] === "next") {
    await rescheduleDive((await body<{ at?: unknown }>(req)).at);
    return json({ ok: true });
  }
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
    if (next.status !== "approved" && (await store.getScheduled())?.promptIds.includes(p.id)) throw new GameError("in_scheduled_dive", 409);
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
  // PUT /api/admin/theme { theme }  what every player sees from their next page load
  if (path[0] === "theme" && path.length === 1) {
    const { theme } = await body<{ theme?: unknown }>(req);
    if (!TIER_THEMES.some((t) => t.id === theme)) throw new GameError("bad_theme");
    await getStore().setSetting(THEME_SETTING, theme as string);
    return json({ ok: true });
  }
  // PUT /api/admin/referrals { enabled }  off hides the invite card, tally, colours and the invited line, and stops counting
  if (path[0] === "referrals" && path.length === 1) {
    const { enabled } = await body<{ enabled?: unknown }>(req);
    if (typeof enabled !== "boolean") throw new GameError("bad_body");
    await getStore().setSetting(REFERRALS_SETTING, enabled ? "on" : "off");
    return json({ ok: true });
  }
  // PUT /api/admin/prompts/{id}/guesses { text }  replaces the prompt's extra test inputs
  if (path[0] === "prompts" && path[2] === "guesses" && path.length === 3) {
    const prompt = await getPromptOr404(path[1]);
    const { text } = await body<{ text?: unknown }>(req);
    if (typeof text !== "string" || text.length > 20_000) throw new GameError("bad_body");
    const { guesses, errors } = parseGuesses(prompt, text);
    if (errors.length) throw new GameError(`bad_guess_lines:${errors.join(", ")}`);
    await getStore().savePrompt({ ...prompt, guesses });
    return json({ ok: true });
  }
  // PUT /api/admin/schedule { promptIds, number, replace? }  publishes dive `number`, or with
  // replace puts a new version up on it, which must be the current one
  // that exact path only: publishing can't be undone, so a mistyped one must not do it
  if (path[0] === "schedule" && path.length === 1) {
    const b = await body<{ promptIds?: unknown; number?: unknown; replace?: unknown }>(req);
    if (typeof b.number !== "number") throw new GameError("bad_body");
    const daily = b.replace === true ? await replaceCurrentDive(b.promptIds, b.number) : await publishNewDive(b.promptIds, b.number);
    return json({ ok: true, daily });
  }
  throw new GameError("not_found", 404);
}

async function DELETEx(req: Request, ctx: Ctx) {
  const path = (await ctx.params).path;
  await requireAdmin();
  // DELETE /api/admin/schedule/next
  if (path[0] === "schedule" && path[1] === "next") {
    await cancelScheduledDive();
    return json({ ok: true });
  }
  // DELETE /api/admin/prompts/{id}  deletes it if never used, archives it if used before
  if (path[0] === "prompts" && path[1] && path.length === 2) return json({ ok: true, ...(await removePrompt(path[1])) });
  // DELETE /api/admin/prompts/{id}/answers/{answerId}?confirmed=1
  if (path[0] === "prompts" && path[2] === "answers" && path.length === 4) {
    const confirmed = new URL(req.url).searchParams.get("confirmed") === "1";
    return json({ ok: true, ...(await deleteAnswer(await getPromptOr404(path[1]), path[3], confirmed)) });
  }
  throw new GameError("not_found", 404);
}

export const GET = (req: Request, ctx: Ctx) => handle(() => GETx(req, ctx));
export const POST = (req: Request, ctx: Ctx) => handle(() => POSTx(req, ctx));
export const PATCH = (req: Request, ctx: Ctx) => handle(() => PATCHx(req, ctx));
export const PUT = (req: Request, ctx: Ctx) => handle(() => PUTx(req, ctx));
export const DELETE = (req: Request, ctx: Ctx) => handle(() => DELETEx(req, ctx));
