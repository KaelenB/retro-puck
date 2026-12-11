/** The admin key (RETRO_PUCK_ADMIN_KEY) guards every API route except /api/health. The UI
 * asks for it once, keeps it in localStorage, and sends it as a bearer token. */

const KEY = "retropuck.adminKey";
export const UNAUTHORIZED_EVENT = "retropuck:unauthorized";

export class UnauthorizedError extends Error {}

export function savedKey(): string | null {
  return localStorage.getItem(KEY);
}

export function saveKey(key: string): void {
  localStorage.setItem(KEY, key);
}

export function forgetKey(): void {
  localStorage.removeItem(KEY);
}

/** fetch for /api routes with the admin key. A 401 forgets the key and tells the app to ask
 * for it again. */
export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${savedKey() ?? ""}`);
  const res = await fetch(path, { ...init, headers });
  if (res.status === 401) {
    forgetKey();
    window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
    throw new UnauthorizedError("the admin key was not accepted");
  }
  return res;
}

/** Checks a key against the API without saving it. */
export async function checkKey(key: string): Promise<boolean> {
  const res = await fetch("/api/auth", { headers: { Authorization: `Bearer ${key}` } });
  if (res.status === 401) return false;
  if (!res.ok) throw new Error(`sign-in failed: ${String(res.status)}`);
  return true;
}
