export const API_URL = (import.meta.env.VITE_API_URL as string) ?? "http://localhost:3000";

const TOKEN_KEY = "accessToken";
const REFRESH_KEY = "refreshToken";
const ORG_KEY = "orgId";

export const auth = {
  get token() {
    try { return localStorage.getItem(TOKEN_KEY); } catch { return null; }
  },
  get refresh() {
    try { return localStorage.getItem(REFRESH_KEY); } catch { return null; }
  },
  get orgId() {
    try { return localStorage.getItem(ORG_KEY); } catch { return null; }
  },
  setSession({ accessToken, refreshToken, orgId }: { accessToken: string; refreshToken?: string; orgId?: string | null }) {
    try {
      localStorage.setItem(TOKEN_KEY, accessToken);
      if (refreshToken) localStorage.setItem(REFRESH_KEY, refreshToken);
      if (orgId) localStorage.setItem(ORG_KEY, orgId);
    } catch {}
  },
  setOrg(orgId: string) {
    try { localStorage.setItem(ORG_KEY, orgId); } catch {}
  },
  clear() {
    try {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(REFRESH_KEY);
      localStorage.removeItem(ORG_KEY);
    } catch {}
  },
  isAuthed() {
    return !!this.token;
  },
};

export async function api<T = any>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (auth.token) headers.set("Authorization", `Bearer ${auth.token}`);
  if (auth.orgId) headers.set("X-Org-Id", auth.orgId);
  if (init.body && !headers.has("Content-Type") && !(init.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }
  const res = await fetch(`${API_URL}${path}`, { ...init, headers });
  if (!res.ok) {
    const text = await res.text().catch(() => res.statusText);
    throw new Error(text || `Request failed (${res.status})`);
  }
  if (res.status === 204) return undefined as T;
  const ct = res.headers.get("content-type") ?? "";
  return (ct.includes("application/json") ? await res.json() : (await res.text() as any)) as T;
}
