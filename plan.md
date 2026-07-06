# plan.md — `github-mcp`: a 5-tool MCP App on Manufact

Build a single MCP App that gives Claude/ChatGPT five GitHub "superpowers," each a **tool + React widget in one file**, using the [mcp-use](https://github.com/mcp-use/mcp-use) SDK and deployed on [Manufact](https://manufact.com). Target: **one focused build day.** Output doubles as (a) the BFWAI demo/tweet, (b) a free sample for Manufact, (c) reusable `devrel-delivery` skill material.

---

## 0. Scope

Five tools, one repo, one deploy:

| Tool | Chat prompt | GitHub endpoint(s) | Compute needed | Widget |
|---|---|---|---|---|
| `repo-scorecard` | "how healthy is vercel/next.js?" | `/repos/{o}/{r}`, `/releases/latest`, `/contributors` | health score (own formula) | scorecard |
| `compare-repos` | "next.js vs remix?" | 2× the above | issue-close median, bus factor | compare |
| `commit-heatmap` | "how active is langchain?" | `/stats/commit_activity` | none (52×7 grid returned) | heatmap |
| `star-growth` | "is mcp-use trending?" | paginated `/stargazers` (star+json) | bucket `starred_at` by week | growth |
| `trending-mcp` | "hottest MCP servers this week?" | `/search/repositories?q=topic:mcp` | delta vs cached snapshot | trending |

Four are trivial REST calls. Two (`star-growth`, `trending-mcp`) need pagination + caching — build those last.

---

## 1. Prerequisites

- **Node.js 20+** and npm/pnpm.
- **A GitHub token** — a fine-grained PAT (read-only, public repos) is enough. Lifts rate limit from 60/hr → 5,000/hr. Store as `GITHUB_TOKEN`.
- **A Manufact account** — sign up at manufact.com, connect the GitHub App (used later for deploy).
- The existing HTML mockup (`mcp-github-app-demo.html`) as the visual spec for the five widgets.

---

## 2. Scaffold

```bash
npx create-mcp-use-app github-mcp
cd github-mcp
npm run dev          # MCP server on :3000, Inspector auto-opens
```

`npm run dev` gives hot reload for both server and widgets, plus the built-in Inspector to call tools without wiring up a client.

---

## 3. Project structure

```
github-mcp/
├── src/
│   ├── index.ts            # MCPServer + all 5 server.tool(...) definitions
│   └── github.ts           # shared GitHub client: auth, cache, rate-limit, 202 retry
├── resources/              # widgets — auto-discovered, no manual registration
│   ├── scorecard/widget.tsx
│   ├── compare/widget.tsx
│   ├── heatmap/widget.tsx
│   ├── growth/widget.tsx
│   └── trending/widget.tsx
├── .env                    # GITHUB_TOKEN=...
└── package.json
```

---

## 4. Shared infra — `src/github.ts`

One thin client that every tool uses. Handles auth, a TTL cache (critical for the two heavy tools), and the `commit_activity` `202` quirk.

```ts
const BASE = "https://api.github.com";
const cache = new Map<string, { at: number; data: unknown }>();

export async function gh<T>(path: string, ttlMs = 60_000): Promise<T> {
  const hit = cache.get(path);
  if (hit && Date.now() - hit.at < ttlMs) return hit.data as T;

  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(BASE + path, {
      headers: {
        Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
        Accept: "application/vnd.github+json",
      },
    });
    // /stats/* can return 202 while GitHub computes — back off and retry
    if (res.status === 202) { await new Promise(r => setTimeout(r, 1200)); continue; }
    if (!res.ok) throw new Error(`GitHub ${res.status} on ${path}`);
    const data = (await res.json()) as T;
    cache.set(path, { at: Date.now(), data });
    return data;
  }
  throw new Error(`GitHub stats not ready for ${path}`);
}
```

**Cache TTLs:** scorecard/compare/heatmap ~1–5 min; `star-growth` 6–24 h; `trending-mcp` ~1 h. These two are the only ones that can burn rate limit, so cache them hard.

---

## 5. The tools — `src/index.ts`

Pattern for every tool (real mcp-use API):

```ts
import { MCPServer, widget } from "mcp-use/server";
import { z } from "zod";
import { gh } from "./github";

const server = new MCPServer({ name: "github-mcp", version: "1.0.0" });

// 1) repo-scorecard
server.tool(
  {
    name: "repo-scorecard",
    description: "Live health scorecard for a GitHub repo: stars, issues, releases, contributors.",
    schema: z.object({ repo: z.string().describe('owner/name, e.g. "vercel/next.js"') }),
    widget: { name: "scorecard", invoking: "Scoring repo…", invoked: "Scorecard ready" },
  },
  async ({ repo }) => {
    const r: any = await gh(`/repos/${repo}`);
    const contributors: any[] = await gh(`/repos/${repo}/contributors?per_page=5`);
    const health = score(r); // your own weighting of issues ratio, release recency, activity
    return widget({
      props: {
        repo, stars: r.stargazers_count, issues: r.open_issues_count,
        forks: r.forks_count, language: r.language, health,
        contributors: contributors.map(c => ({ login: c.login, avatar: c.avatar_url })),
      },
      message: `${repo}: ${r.stargazers_count} stars, health ${health}/100`,
    });
  }
);

// 2) compare-repos, 3) commit-heatmap, 4) star-growth, 5) trending-mcp
// ...same shape, different endpoint + widget name...

await server.listen(3000);
```

Per-tool notes:

- **compare-repos** — `schema: z.object({ a: z.string(), b: z.string() })`. Fetch both, normalize each metric to 0–100, mark a winner per row. Median issue-close = pull `/repos/{r}/issues?state=closed&per_page=100`, take `closed_at − created_at` median. Bus factor ≈ count of contributors covering 80% of commits.
- **commit-heatmap** — `gh('/repos/{r}/stats/commit_activity')` returns 52 weeks, each with a `days[7]` array. Pass straight to the widget. (This is the tool that hits the `202` retry.)
- **star-growth** — paginate `/repos/{r}/stargazers` with `Accept: application/vnd.github.star+json` to get `starred_at`; bucket by week into a cumulative series. Cap pages for huge repos (or sample) and cache 6–24 h.
- **trending-mcp** — `/search/repositories?q=topic:mcp&sort=stars&order=desc&per_page=10`. "This week" delta = compare against a cached snapshot from ~7 days ago (store `{repo: stars}` in the cache layer). Flag `mcp-use/mcp-use` in the results.

---

## 6. Widgets — `resources/<name>/widget.tsx`

Auto-discovered; each reads its props via the `useWidget` hook. Port the visuals straight from the mockup.

```tsx
import { useWidget, type WidgetMetadata } from "mcp-use/react";
import { z } from "zod";

const propSchema = z.object({
  repo: z.string(), stars: z.number(), issues: z.number(),
  forks: z.number(), language: z.string(), health: z.number(),
  contributors: z.array(z.object({ login: z.string(), avatar: z.string() })),
});
export const widgetMetadata: WidgetMetadata = {
  description: "Repo health scorecard",
  props: propSchema,
  metadata: { prefersBorder: true, autoResize: true },
};

export default function Scorecard() {
  const { props, theme } = useWidget<z.infer<typeof propSchema>>();
  // reuse the card markup + palette from mcp-github-app-demo.html
  return (/* stars, health ring, stat grid, contributor avatars */);
}
```

Do all five widgets by lifting the corresponding block from the mockup and swapping hard-coded data for `props`. `theme` from `useWidget` gives you light/dark so it matches whatever host it renders in.

---

## 7. Test locally

```bash
npm run dev
```

In the Inspector: call each tool with sample args (`{ "repo": "vercel/next.js" }`, etc.), confirm the widget renders and the props are wired. Fix the `202` retry and cache behavior here before deploying.

---

## 8. Deploy on Manufact

1. Push `github-mcp` to a GitHub repo.
2. On manufact.com, **connect the repo** via the Manufact GitHub App.
3. Set the `GITHUB_TOKEN` env var in the Manufact project settings.
4. Every push now auto-deploys; you get a **preview URL per branch** with SSL, plus observability, logs, and metrics.

---

## 9. Publish

From Manufact, publish the app to **Claude Connectors** and the **ChatGPT Apps Store** — same codebase, no host-specific changes. For the demo you don't strictly need store approval; a connector URL is enough to add it to Claude and record.

---

## 10. Record the demo (the actual point)

Once it's live in Claude:

- **Tweet A video (15–20s):** run all five prompts in sequence, ~3–4s each, so viewers watch Claude reach for a different tool each time. End on the trending panel.
- **Tweet B still:** one clean screenshot of a widget rendering inside Claude, then the same in ChatGPT for the "write once, render everywhere" frame.
- Note every rough edge in mcp-use / Manufact docs while building → straight into the **teardown doc** for the pitch.

---

## 11. One-day checklist

- [ ] Scaffold + `npm run dev` running
- [ ] `github.ts` client with auth + cache + 202 retry
- [ ] `repo-scorecard` tool + widget (proves the loop end-to-end)
- [ ] `compare-repos`
- [ ] `commit-heatmap`
- [ ] `star-growth` (pagination + heavy cache)
- [ ] `trending-mcp` (search + snapshot delta)
- [ ] All five widgets ported from the mockup
- [ ] Push → connect on Manufact → env var → auto-deploy
- [ ] Add connector to Claude, verify all five render
- [ ] Record video + stills

**Protect-Noah rule:** if this build day collides with a Noah 2.0 crunch, ship `repo-scorecard` + `trending-mcp` only (enough for the tweet) and let the other three slip.

---

### Endpoint cheat-sheet

```
GET /repos/{owner}/{repo}
GET /repos/{owner}/{repo}/releases/latest
GET /repos/{owner}/{repo}/contributors?per_page=5
GET /repos/{owner}/{repo}/issues?state=closed&per_page=100
GET /repos/{owner}/{repo}/stats/commit_activity        # may 202 then retry
GET /repos/{owner}/{repo}/stargazers                   # Accept: application/vnd.github.star+json
GET /search/repositories?q=topic:mcp&sort=stars&order=desc
```

### Gotchas
- Unauthenticated = 60 req/hr. Always ship the token → 5,000/hr.
- `/stats/*` returns `202` on first hit while GitHub computes; retry.
- `/stargazers` timestamps need the `star+json` Accept header, and paginate — cache aggressively.
- `search` has its own lower rate limit (~30/min); cache `trending-mcp`.
