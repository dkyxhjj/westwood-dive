import { errorMessage, type ErrorBody } from "@/lib/errorMessages";

/** The message is a readable sentence; `code` is for the code paths that branch on it. */
export class ApiError extends Error {
  constructor(
    public code: string,
    body: ErrorBody = { error: code },
  ) {
    super(errorMessage(body));
  }
}

export async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { "content-type": "application/json", ...(init?.headers ?? {}) } }).catch(() => {
    throw new ApiError("network");
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError((data as ErrorBody).error ?? `http_${res.status}`, data as ErrorBody);
  return data as T;
}

const seen = new Map<string, unknown>();
/**
 * What `load` last answered for this address, if anything, kept while the page is open: a tab opened
 * again shows it at once while the newest loads. Only ever something to look at meanwhile; the
 * server checks every change against what is there now.
 */
export const last = <T>(url: string) => seen.get(url) as T | undefined;
export async function load<T>(url: string): Promise<T> {
  const data = await call<T>(url);
  seen.set(url, data);
  return data;
}
/** On signing out. */
export const forget = () => seen.clear();

/** Posts an admin action; resolves to a sentence to show when it worked but there's something to say. */
export async function post(url: string, body: object): Promise<string | undefined> {
  const { notice } = await call<{ notice?: string }>(url, { method: "POST", body: JSON.stringify(body) });
  return notice && errorMessage({ error: notice });
}

const small = "chunk px-3 py-1 text-xs font-semibold disabled:opacity-40";
/** Secondary, main and destructive buttons. */
export const btn = `${small} bg-cream`;
export const primary = `${small} bg-gold text-navy`;
export const danger = `${small} danger`;
export const dangerOutline = `${small} danger-outline`;
export const card = "paper p-4";
