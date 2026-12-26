export async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = (data as { error?: string }).error;
    if (msg) throw new Error(msg);
    if (res.status === 401) throw new Error("Sign-in needed: reload the page and enter the app password.");
    if (res.status === 502 || res.status === 504)
      throw new Error(`The server stopped before finishing (${res.status}). Hosted apps cap each request at about 60 seconds; try again, or work with fewer posts at a time.`);
    throw new Error(`Request failed (${res.status})`);
  }
  return data as T;
}

export const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

export function ago(iso: string) {
  const s = (Date.now() - Date.parse(iso)) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(iso).toLocaleDateString();
}
