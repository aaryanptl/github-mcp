/**
 * Shared GitHub REST client used by every tool.
 *
 * Handles:
 *  - auth (Bearer token from GITHUB_TOKEN, 60/hr -> 5,000/hr)
 *  - a TTL cache (critical for the two heavy tools: star-growth, trending)
 *  - the `/stats/*` `202 Accepted` quirk (GitHub computes async; back off + retry)
 *  - Link-header pagination
 */

const BASE = "https://api.github.com";

type CacheEntry = { at: number; data: unknown };
const cache = new Map<string, CacheEntry>();

function headers(accept = "application/vnd.github+json"): Record<string, string> {
  const h: Record<string, string> = {
    Accept: accept,
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "github-mcp",
  };
  const token = process.env.GITHUB_TOKEN?.trim();
  if (token) h.Authorization = `Bearer ${token}`;
  return h;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class GitHubError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly path: string,
  ) {
    super(message);
    this.name = "GitHubError";
  }
}

/** Human-friendly message for a failed GitHub response. */
async function describeFailure(res: Response, path: string): Promise<string> {
  if (res.status === 404) return `Not found: ${path}. Check the owner/repo spelling.`;
  if (res.status === 401) return "GitHub rejected the token (401). Check GITHUB_TOKEN.";
  if (res.status === 403 || res.status === 429) {
    const remaining = res.headers.get("x-ratelimit-remaining");
    if (remaining === "0") {
      const reset = Number(res.headers.get("x-ratelimit-reset")) * 1000;
      const mins = reset ? Math.max(0, Math.ceil((reset - Date.now()) / 60000)) : null;
      return `GitHub rate limit hit${mins != null ? ` — resets in ~${mins} min` : ""}. Set GITHUB_TOKEN to raise it to 5,000/hr.`;
    }
    return `GitHub refused the request (${res.status}) on ${path}.`;
  }
  return `GitHub ${res.status} on ${path}`;
}

/**
 * GET a JSON body from the GitHub API with caching + 202 retry.
 * @param path   API path beginning with "/", e.g. "/repos/vercel/next.js"
 * @param ttlMs  cache lifetime; tune per tool (light tools ~1min, heavy tools hours)
 * @param accept override Accept header (e.g. star+json for stargazer timestamps)
 */
export async function gh<T>(path: string, ttlMs = 60_000, accept?: string): Promise<T> {
  const key = `${accept ?? ""}${path}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.data as T;

  // /stats/* can return 202 while GitHub computes the numbers — back off and retry.
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(BASE + path, { headers: headers(accept) });

    if (res.status === 202) {
      await sleep(1200 * (attempt + 1));
      continue;
    }
    if (!res.ok) {
      throw new GitHubError(await describeFailure(res, path), res.status, path);
    }

    const data = (await res.json()) as T;
    cache.set(key, { at: Date.now(), data });
    return data;
  }

  throw new GitHubError(`GitHub stats not ready yet for ${path} (try again shortly)`, 202, path);
}
