import { MCPServer, widget, text, error } from "mcp-use/server";
import { z } from "zod";
import { gh, GitHubError } from "./src/github";
import {
  healthScore,
  busFactor,
  medianIssueCloseDays,
  daysSince,
  type RepoCore,
} from "./src/metrics";

const server = new MCPServer({
  name: "github-mcp",
  title: "GitHub MCP",
  version: "1.0.0",
  description: "Live GitHub superpowers: repo scorecards, comparisons, commit heatmaps, and trending MCP servers.",
  baseUrl: process.env.MCP_URL || "http://localhost:3000",
});

const READ_ONLY = { readOnlyHint: true, openWorldHint: true } as const;
const repoArg = z
  .string()
  .regex(/^[^/\s]+\/[^/\s]+$/, 'Use "owner/name", e.g. "vercel/next.js"')
  .describe('GitHub repo as "owner/name", e.g. "vercel/next.js"');

/** Turn any thrown GitHubError into a graceful error() response. */
function fail(err: unknown) {
  if (err instanceof GitHubError) return error(err.message);
  return error(`Unexpected error: ${err instanceof Error ? err.message : String(err)}`);
}

// ── shared GitHub shapes (only the fields we read) ──────────────────────────
interface Repo extends RepoCore {
  full_name: string;
  description: string | null;
  language: string | null;
  subscribers_count?: number;
  watchers_count: number;
  html_url: string;
  owner: { avatar_url: string };
}
interface Contributor { login: string; avatar_url: string; contributions: number; html_url: string }
interface Release { name: string | null; tag_name: string; published_at: string; html_url: string }

// ────────────────────────────────────────────────────────────────────────────
// 1) repo-scorecard
// ────────────────────────────────────────────────────────────────────────────
server.tool(
  {
    name: "repo-scorecard",
    description:
      "Live health scorecard for a GitHub repo: stars, forks, open issues, latest release, top contributors and an overall 0–100 health score.",
    schema: z.object({ repo: repoArg }),
    widget: { name: "scorecard", invoking: "Scoring repo…", invoked: "Scorecard ready" },
    annotations: READ_ONLY,
  },
  async ({ repo }) => {
    try {
      const r = await gh<Repo>(`/repos/${repo}`, 120_000);
      const contributors = await gh<Contributor[]>(`/repos/${repo}/contributors?per_page=5`, 120_000);

      // /releases/latest 404s for repos that have never cut a release.
      let release: Release | null = null;
      try {
        release = await gh<Release>(`/repos/${repo}/releases/latest`, 300_000);
      } catch (e) {
        if (!(e instanceof GitHubError && e.status === 404)) throw e;
      }

      const health = healthScore(r, release?.published_at ?? null);

      return widget({
        props: {
          repo: r.full_name,
          description: r.description ?? "",
          ownerAvatar: r.owner.avatar_url,
          stars: r.stargazers_count,
          forks: r.forks_count,
          issues: r.open_issues_count,
          watchers: r.watchers_count,
          language: r.language ?? "—",
          health,
          pushedDaysAgo: Math.round(daysSince(r.pushed_at)),
          url: r.html_url,
          release: release
            ? {
                name: release.name || release.tag_name,
                tag: release.tag_name,
                daysAgo: Math.round(daysSince(release.published_at)),
                url: release.html_url,
              }
            : null,
          contributors: (Array.isArray(contributors) ? contributors : []).map((c) => ({
            login: c.login,
            avatar: c.avatar_url,
            contributions: c.contributions,
            url: c.html_url,
          })),
        },
        output: text(`${r.full_name}: ${r.stargazers_count.toLocaleString()} stars, health ${health}/100.`),
      });
    } catch (err) {
      return fail(err);
    }
  },
);

// ────────────────────────────────────────────────────────────────────────────
// 2) compare-repos
// ────────────────────────────────────────────────────────────────────────────
async function repoSnapshot(repo: string) {
  const r = await gh<Repo>(`/repos/${repo}`, 120_000);

  let release: Release | null = null;
  try {
    release = await gh<Release>(`/repos/${repo}/releases/latest`, 300_000);
  } catch (e) {
    if (!(e instanceof GitHubError && e.status === 404)) throw e;
  }

  const contributors = await gh<Contributor[]>(`/repos/${repo}/contributors?per_page=100`, 300_000);
  const closedIssues = await gh<Array<{ created_at: string; closed_at: string | null; pull_request?: unknown }>>(
    `/repos/${repo}/issues?state=closed&per_page=100`,
    300_000,
  );

  return {
    repo: r.full_name,
    stars: r.stargazers_count,
    forks: r.forks_count,
    issues: r.open_issues_count,
    language: r.language ?? "—",
    pushedDaysAgo: Math.round(daysSince(r.pushed_at)),
    health: healthScore(r, release?.published_at ?? null),
    busFactor: busFactor((Array.isArray(contributors) ? contributors : []).map((c) => c.contributions)),
    medianCloseDays: medianIssueCloseDays(Array.isArray(closedIssues) ? closedIssues : []),
  };
}
type Snapshot = Awaited<ReturnType<typeof repoSnapshot>>;

server.tool(
  {
    name: "compare-repos",
    description:
      "Compare two GitHub repos side by side — stars, forks, health, bus factor and median issue-close time — with a winner marked per metric.",
    schema: z.object({ a: repoArg, b: repoArg }),
    widget: { name: "compare", invoking: "Comparing repos…", invoked: "Comparison ready" },
    annotations: READ_ONLY,
  },
  async ({ a, b }) => {
    try {
      const [sa, sb] = await Promise.all([repoSnapshot(a), repoSnapshot(b)]);

      // higherWins=true → bigger value is better; false → smaller value is better.
      const rowsSpec: Array<{ key: keyof Snapshot; label: string; higherWins: boolean; suffix?: string }> = [
        { key: "stars", label: "Stars", higherWins: true },
        { key: "forks", label: "Forks", higherWins: true },
        { key: "health", label: "Health /100", higherWins: true },
        { key: "issues", label: "Open issues", higherWins: false },
        { key: "busFactor", label: "Bus factor", higherWins: true },
        { key: "medianCloseDays", label: "Median close", higherWins: false, suffix: "d" },
        { key: "pushedDaysAgo", label: "Last push", higherWins: false, suffix: "d ago" },
      ];

      const rows = rowsSpec.map(({ key, label, higherWins, suffix }) => {
        const av = sa[key] as number;
        const bv = sb[key] as number;
        let winner: "a" | "b" | "tie" = "tie";
        if (av !== bv) winner = (higherWins ? av > bv : av < bv) ? "a" : "b";
        return { label, a: av, b: bv, winner, suffix: suffix ?? "" };
      });

      const aWins = rows.filter((r) => r.winner === "a").length;
      const bWins = rows.filter((r) => r.winner === "b").length;
      const overall = aWins === bWins ? "tie" : aWins > bWins ? "a" : "b";

      return widget({
        props: { a: sa, b: sb, rows, overall },
        output: text(
          `${sa.repo} vs ${sb.repo}: ${sa.repo} wins ${aWins}, ${sb.repo} wins ${bWins}` +
            (overall === "tie" ? " (tie)." : `. Overall edge: ${overall === "a" ? sa.repo : sb.repo}.`),
        ),
      });
    } catch (err) {
      return fail(err);
    }
  },
);

// ────────────────────────────────────────────────────────────────────────────
// 3) commit-heatmap
// ────────────────────────────────────────────────────────────────────────────
interface WeekActivity { total: number; week: number; days: number[] }

server.tool(
  {
    name: "commit-heatmap",
    description:
      "GitHub-style commit heatmap for the last year: a 52-week × 7-day grid of commit counts showing how actively a repo is maintained.",
    schema: z.object({ repo: repoArg }),
    widget: { name: "heatmap", invoking: "Building heatmap…", invoked: "Heatmap ready" },
    annotations: READ_ONLY,
  },
  async ({ repo }) => {
    try {
      // /stats/* returns 202 on first hit while GitHub computes; gh() retries.
      const weeks = await gh<WeekActivity[]>(`/repos/${repo}/stats/commit_activity`, 300_000);
      if (!Array.isArray(weeks) || weeks.length === 0) {
        return text(`No commit activity data available yet for ${repo}. GitHub may still be computing it — try again shortly.`);
      }

      const total = weeks.reduce((sum, w) => sum + w.total, 0);
      const max = Math.max(1, ...weeks.flatMap((w) => w.days));
      const busiest = weeks.reduce((m, w) => (w.total > m ? w.total : m), 0);

      return widget({
        props: {
          repo,
          max,
          total,
          busiestWeek: busiest,
          weeks: weeks.map((w) => ({ week: w.week, total: w.total, days: w.days })),
        },
        output: text(`${repo}: ${total.toLocaleString()} commits in the last 52 weeks (busiest week: ${busiest}).`),
      });
    } catch (err) {
      return fail(err);
    }
  },
);

// ────────────────────────────────────────────────────────────────────────────
// 4) trending-mcp
// ────────────────────────────────────────────────────────────────────────────
interface SearchItem {
  full_name: string;
  description: string | null;
  stargazers_count: number;
  language: string | null;
  html_url: string;
  owner: { avatar_url: string };
}
interface SearchResult { items: SearchItem[] }

// In-memory snapshot of stars per repo, so we can show movement between calls.
const starSnapshot = new Map<string, number>();
let snapshotAt: string | null = null;

server.tool(
  {
    name: "trending-mcp",
    description:
      "The hottest MCP-server repositories right now (GitHub topic:mcp, by stars), with the star change since the last check. Highlights mcp-use.",
    schema: z.object({
      limit: z.number().int().min(1).max(25).optional().describe("How many repos to show (default 10)"),
    }),
    widget: { name: "trending", invoking: "Finding trending MCP servers…", invoked: "Trending ready" },
    annotations: READ_ONLY,
  },
  async ({ limit = 10 }) => {
    try {
      // search has its own low rate limit (~30/min) — cache for an hour.
      const res = await gh<SearchResult>(
        `/search/repositories?q=topic:mcp&sort=stars&order=desc&per_page=${limit}`,
        60 * 60_000,
      );
      const items = res.items ?? [];
      const prevAt = snapshotAt;

      const repos = items.map((it) => {
        const prev = starSnapshot.get(it.full_name);
        return {
          fullName: it.full_name,
          description: it.description ?? "",
          stars: it.stargazers_count,
          delta: prev != null ? it.stargazers_count - prev : null,
          language: it.language ?? "—",
          avatar: it.owner.avatar_url,
          url: it.html_url,
          isMcpUse: it.full_name.toLowerCase() === "mcp-use/mcp-use",
        };
      });

      // Update the snapshot after computing deltas.
      for (const it of items) starSnapshot.set(it.full_name, it.stargazers_count);
      snapshotAt = new Date().toISOString();

      return widget({
        props: { repos, comparedTo: prevAt, count: repos.length },
        output: text(
          `Top ${repos.length} MCP servers by stars: ${repos.slice(0, 3).map((r) => r.fullName).join(", ")}…`,
        ),
      });
    } catch (err) {
      return fail(err);
    }
  },
);

const PORT = process.env.PORT ? parseInt(process.env.PORT) : 3000;
console.log(`github-mcp listening on port ${PORT}`);
server.listen(PORT);
