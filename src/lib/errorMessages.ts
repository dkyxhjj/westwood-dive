/** Turns API error codes into sentences. Admin never shows a raw code. */

const MESSAGES: Record<string, string> = {
  admin_not_configured: "Set ADMIN_PASSWORD on the server first.",
  already_done: "That prompt is already finished.",
  already_published: "That day already has a dive.",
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
  bad_tier: "Pick a tier from the list.",
  bad_token: "This game session is no longer valid. Reload the page.",
  bad_typed: "The typed answer must be text.",
  dive_played: "Locked: someone has already played this dive.",
  later_dive_played: "Can't unpublish: a later dive has been played, and its number would change.",
  delete_warning: "Players who already got this answer keep their points. Anyone typing it from now on won't match.",
  answer_collides: "That name or alias clashes with another answer in this prompt.",
  empty_category: "A prompt needs a category.",
  wording_seen: "Players already saw the old wording. Change it anyway?",
  dive_replaced: "This dive was replaced. Start the new one.",
  duplicate_prompt_text: "Another prompt already has that name.",
  empty_prompt_text: "A prompt needs a name.",
  has_problems: "Fix the problems listed below, then preview again.",
  missing_fields: "Some information is missing.",
  missing_note: "Add a note.",
  missing_suggested: "Enter what it should have counted as.",
  missing_typed: "Enter what was typed.",
  name_too_long: "That name is too long.",
  need_every_prompt_once: "The prompt list changed. Reload the page and try again.",
  network: "Couldn't reach the server. Check your connection and try again.",
  no_approved_prompts: "Approve at least one prompt before publishing.",
  no_dive_that_day: "There was no dive that day.",
  no_dive_today: "There's no dive today.",
  not_available_yet: "That isn't available yet.",
  not_found: "That item no longer exists. Reload the page.",
  note_too_long: "The note is too long.",
  not_published: "There's no published dive on that day.",
  only_today_or_later: "A dive can only be published for today or a later day.",
  previous_prompt_open: "Finish the previous prompt first.",
  prompt_missing: "A prompt in this dive is missing.",
  prompt_not_found: "That prompt no longer exists. Reload the page.",
  prompt_not_in_run: "That prompt wasn't part of this dive.",
  prompt_not_started: "That prompt hasn't started yet.",
  rate_limited: "Too many tries. Wait a minute and try again.",
  replace_today_only: "Only today's dive can be replaced. Reload the page.",
  run_finished: "This dive is already finished.",
  run_not_complete: "This dive isn't finished yet.",
  run_not_finished: "Finish the dive first.",
  run_not_found: "That dive wasn't found.",
  server_error: "Something went wrong on the server. Try again.",
  suggested_too_long: "The suggested answer is too long.",
  typed_too_long: "The typed answer is too long.",
  typed_too_short: "The typed answer is too short.",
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
  if (code === "wrong_dive_size") return `Pick ${count} different prompts.`;
  if (code === "alias_belongs_to") return `That alias already belongs to "${detail}".`;
  if (code === "already_matches") return `That already matches the answer "${detail}".`;
  if (code === "not_approved") return `The prompt "${detail}" isn't approved.`;
  return Object.hasOwn(MESSAGES, code) ? MESSAGES[code] : FALLBACK_MESSAGE;
}
