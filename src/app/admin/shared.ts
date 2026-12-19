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

export const btn = "chunk bg-cream px-3 py-1 text-xs font-semibold disabled:opacity-40";
export const card = "paper p-4";
