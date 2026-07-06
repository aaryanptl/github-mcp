/** Pure metric helpers shared by the scorecard and compare tools. */

export interface RepoCore {
  stargazers_count: number;
  open_issues_count: number;
  forks_count: number;
  pushed_at: string;
}

const DAY = 86_400_000;
export const daysSince = (iso: string | null | undefined): number =>
  iso ? (Date.now() - new Date(iso).getTime()) / DAY : Infinity;

const clamp = (n: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, n));

/**
 * Opinionated 0–100 health score. Weighs, out of 100:
 *   popularity 30 · push activity 30 · release recency 20 · issue load 20
 */
export function healthScore(repo: RepoCore, releaseDate: string | null): number {
  const popularity = Math.min(30, Math.log10(repo.stargazers_count + 1) * 6);

  const pushAge = daysSince(repo.pushed_at);
  const activity = Math.max(0, 30 * (1 - pushAge / 365));

  const relAge = daysSince(releaseDate);
  const release = releaseDate ? Math.max(0, 20 * (1 - relAge / 365)) : 0;

  // Fewer open issues relative to the audience is healthier.
  const denom = repo.stargazers_count + repo.open_issues_count || 1;
  const issueLoad = 20 * (1 - repo.open_issues_count / denom);

  return Math.round(clamp(popularity + activity + release + issueLoad));
}

/** Median of a numeric array (0 for empty). */
export function median(xs: number[]): number {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/**
 * Bus factor ≈ how many contributors it takes to cover 80% of commits.
 * A low number means the project leans on very few people.
 */
export function busFactor(contributions: number[]): number {
  const total = contributions.reduce((a, b) => a + b, 0);
  if (total === 0) return 0;
  const sorted = [...contributions].sort((a, b) => b - a);
  let running = 0;
  let count = 0;
  for (const c of sorted) {
    running += c;
    count++;
    if (running >= total * 0.8) break;
  }
  return count;
}

/**
 * Median time-to-close for recently closed issues, in days.
 * `issues` is the raw `/issues?state=closed` payload; PRs (which carry a
 * `pull_request` field) are filtered out so we measure issues only.
 */
export function medianIssueCloseDays(
  issues: Array<{ created_at: string; closed_at: string | null; pull_request?: unknown }>,
): number {
  const durations = issues
    .filter((i) => !i.pull_request && i.closed_at)
    .map((i) => (new Date(i.closed_at as string).getTime() - new Date(i.created_at).getTime()) / DAY);
  return Math.round(median(durations) * 10) / 10;
}
