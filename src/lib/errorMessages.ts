/** Turns API error codes into sentences. Admin never shows a raw code. */

const MESSAGES: Record<string, string> = {
  admin_not_configured: "Set ADMIN_PASSWORD on the server first.",
  already_done: "That prompt is already finished.",
  already_reported: "That answer has already been reported.",
  already_resolved: "That report has already been dealt with.",
  alias_too_short: "An alias needs at least 2 characters.",
  answer_not_found: "That answer no longer exists. Reload the page.",
  answer_too_short: "An answer needs at least 2 characters.",
  bad_action: "That action isn't available.",
  bad_body: "The request was incomplete. Reload the page and try again.",
  bad_date: "That date isn't valid.",
  bad_index: "That prompt number isn't valid.",
  bad_note: "The note must be text.",
  bad_status: "Status must be draft, approved or retired.",
  bad_suggested: "The suggested answer must be text.",
  bad_theme: "That tier theme doesn't exist.",
  bad_tier: "Pick a tier from the list.",
  bad_token: "This game session is no longer valid. Reload the page.",
  bad_type: "Pick what kind of miss this was.",
  bad_typed: "The typed answer must be text.",
  delete_warning: "Players who already got this answer keep their points. Anyone typing it from now on won't match.",
  answer_collides: "That name or alias clashes with another answer in this prompt.",
  empty_category: "A prompt needs a category.",
  wording_seen: "Players already saw the old wording. Change it anyway?",
  dive_changed: "The current dive changed since this page loaded. Reload and try again.",
  dive_replaced: "This dive was replaced. Start the new one.",
  duplicate_prompt_text: "Another prompt already has that name.",
  empty_prompt_text: "A prompt needs a name.",
  list_locked: "Finish a run on this dive to see its answers.",
  has_problems: "Fix the problems listed below, then preview again.",
  missing_fields: "Some information is missing.",
  missing_note: "Add a note.",
  missing_suggested: "Enter what it should have counted as.",
  missing_type: "Pick what kind of miss this was.",
  missing_typed: "Enter what was typed.",
  name_too_long: "That name is too long.",
  need_every_prompt_once: "The prompt list changed. Reload the page and try again.",
  network: "Couldn't reach the server. Check your connection and try again.",
  no_approved_prompts: "Approve at least one prompt before publishing.",
  no_dive: "No dive has been published yet.",
  no_such_dive: "There's no dive with that number.",
  not_available_yet: "That isn't available yet.",
  not_found: "That item no longer exists. Reload the page.",
  note_too_long: "The note is too long.",
  not_published: "No dive has been published yet.",
  previous_prompt_open: "Finish the previous prompt first.",
  prompt_missing: "A prompt in this dive is missing.",
  prompt_not_found: "That prompt no longer exists. Reload the page.",
  prompt_not_in_run: "That prompt wasn't part of this dive.",
  prompt_not_started: "That prompt hasn't started yet.",
  rate_limited: "Too many tries. Wait a minute and try again.",
  run_finished: "This dive is already finished.",
  run_not_complete: "This dive isn't finished yet.",
  run_not_finished: "Finish the dive first.",
  run_not_found: "That dive wasn't found.",
  run_quit: "You quit this dive.",
  reminders_off: "Reminders are switched off.",
  server_error: "Something went wrong on the server. Try again.",
  suggested_too_long: "The suggested answer is too long.",
  typed_too_long: "The typed answer is too long.",
  typed_too_short: "The typed answer is too short.",
  not_archived: "That prompt isn't archived.",
  overwrite_archived: "That prompt is archived. Restore it on the Prompts tab, then import again.",
  prompt_changed: "That prompt changed since the preview. Here's a fresh one: check it, then overwrite again.",
  bad_color: "That color doesn't exist.",
  color_locked: "That color isn't unlocked yet.",
  referrals_off: "Referrals are turned off.",
  unauthorized: "Your admin session has ended. Reload the page and sign in again.",
  wrong_password: "Wrong password.",
};

export const FALLBACK_MESSAGE = "Something went wrong. Please try again.";

export interface ErrorBody {
  error?: string;
  count?: number;
  min?: number;
}

export function errorMessage({ error = "", count, min }: ErrorBody): string {
  // some codes carry a value after a colon
  const [code, ...rest] = error.split(":");
  const detail = rest.join(":");
  if (code === "too_few_answers") {
    return `This prompt has ${count} ${count === 1 ? "answer" : "answers"}. It needs ${min} to be approved.`;
  }
  if (code === "drop_below_min") {
    return `This prompt would drop to ${count} ${count === 1 ? "answer" : "answers"}. Add one first or mark it as a complete set.`;
  }
  if (code === "overwrite_too_few") {
    return `After this import the prompt would have ${count} ${count === 1 ? "answer" : "answers"}. An approved prompt needs ${min}.`;
  }
  if (code === "wrong_dive_size") return `Pick ${count} different prompts.`;
  if (code === "alias_belongs_to") return `That alias already belongs to "${detail}".`;
  if (code === "already_scheduled") return "Dives are queued, and the first of them holds the next number. Use Publish now on it instead.";
  if (code === "not_scheduled") return "Nothing is queued any more. It may have just gone live; reload.";
  if (code === "in_scheduled_dive") return `This prompt is in the queued Dive #${detail}. Swap it out of that dive first.`;
  if (code === "queue_changed") return "The queue changed since this page loaded (a dive may have just gone live). Reload and try again.";
  if (code === "queue_busy") return "The queue kept changing while saving. Reload and try again.";
  if (code === "prompt_queued") return `A prompt here is already in the queued Dive #${detail}. A prompt can only be in one queued dive.`;
  if (code === "bad_rating") return "A rating is a whole number from 1 to 10.";
  if (code === "comment_too_long") return "A comment can be 200 characters at most.";
  if (code === "rating_closed") return "Ratings for that dive closed when the next one was published.";
  if (code === "bad_guess_lines") return `Couldn't read line ${detail}. Use "input => expected answer" or "input => none", with an answer on this prompt.`;
  if (code === "alias_adds_nothing") return `That already matches ${detail}.`;
  if (code === "already_matches") return `That already matches the answer "${detail}".`;
  if (code === "not_approved") return `The prompt "${detail}" isn't approved.`;
  if (code === "prompt_archived") return `The prompt "${detail}" is archived. Restore it first.`;
  if (code === "prompt_in_live_dive") return `This prompt is in the live Dive #${detail}. Swap it out first.`;
  if (code === "overwrite_in_live_dive") return `This prompt is in the live Dive #${detail}, so players are scored on its list. Wait until the next dive is out, then import again.`;
  if (code === "prompt_in_scheduled_dive") return `This prompt is in the queued Dive #${detail}. Swap it out first.`;
  return Object.hasOwn(MESSAGES, code) ? MESSAGES[code] : FALLBACK_MESSAGE;
}
