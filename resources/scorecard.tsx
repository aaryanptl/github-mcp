import { McpUseProvider, useWidget, useWidgetTheme, type WidgetMetadata } from "mcp-use/react";
import { z } from "zod";

const propsSchema = z.object({
  repo: z.string(),
  description: z.string(),
  ownerAvatar: z.string(),
  stars: z.number(),
  forks: z.number(),
  issues: z.number(),
  watchers: z.number(),
  language: z.string(),
  health: z.number(),
  pushedDaysAgo: z.number(),
  url: z.string(),
  release: z
    .object({ name: z.string(), tag: z.string(), daysAgo: z.number(), url: z.string() })
    .nullable(),
  contributors: z.array(
    z.object({ login: z.string(), avatar: z.string(), contributions: z.number(), url: z.string() }),
  ),
});

export const widgetMetadata: WidgetMetadata = {
  description: "Repo health scorecard: stars, forks, issues, release, contributors, 0–100 health score",
  props: propsSchema,
  exposeAsTool: false,
  metadata: {
    autoResize: true,
    // Allow GitHub avatar images through the widget iframe's CSP (img-src).
    csp: {
      resourceDomains: [
        "https://avatars.githubusercontent.com",
        "https://*.githubusercontent.com",
        "https://secure.gravatar.com",
      ],
    },
  },
};

type Props = z.infer<typeof propsSchema>;

function fmt(n: number) {
  return n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : `${n}`;
}
function ago(d: number) {
  if (d <= 0) return "today";
  if (d === 1) return "yesterday";
  if (d < 30) return `${d}d ago`;
  if (d < 365) return `${Math.round(d / 30)}mo ago`;
  return `${(d / 365).toFixed(1)}y ago`;
}

export default function Scorecard() {
  const { props, isPending } = useWidget<Props>();
  const theme = useWidgetTheme();
  const dark = theme === "dark";

  const c = {
    bg: dark ? "#0d1117" : "#ffffff",
    card: dark ? "#161b22" : "#f6f8fa",
    text: dark ? "#e6edf3" : "#1f2328",
    dim: dark ? "#8b949e" : "#59636e",
    border: dark ? "#30363d" : "#d0d7de",
    accent: "#2f81f7",
  };

  if (isPending) {
    return (
      <McpUseProvider autoSize>
        <div style={{ padding: 24, color: c.dim, background: c.bg }}>Scoring repo…</div>
      </McpUseProvider>
    );
  }

  const p = props;
  const ringColor = p.health >= 75 ? "#3fb950" : p.health >= 50 ? "#d29922" : "#f85149";
  const R = 34;
  const CIRC = 2 * Math.PI * R;
  const dash = (p.health / 100) * CIRC;

  const stats = [
    { label: "Stars", value: fmt(p.stars), icon: "★" },
    { label: "Forks", value: fmt(p.forks), icon: "⑂" },
    { label: "Open issues", value: fmt(p.issues), icon: "◔" },
    { label: "Watchers", value: fmt(p.watchers), icon: "👁" },
  ];

  return (
    <McpUseProvider autoSize>
      <div
        style={{
          fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif",
          background: c.bg,
          color: c.text,
          padding: 20,
          borderRadius: 12,
        }}
      >
        {/* Header */}
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 18 }}>
          <img
            src={p.ownerAvatar}
            alt=""
            width={44}
            height={44}
            style={{ borderRadius: 10, border: `1px solid ${c.border}` }}
          />
          <div style={{ minWidth: 0, flex: 1 }}>
            <a
              href={p.url}
              target="_blank"
              rel="noreferrer"
              style={{ color: c.accent, fontWeight: 600, fontSize: 18, textDecoration: "none" }}
            >
              {p.repo}
            </a>
            {p.description && (
              <div
                style={{
                  color: c.dim,
                  fontSize: 13,
                  marginTop: 2,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {p.description}
              </div>
            )}
          </div>
          {/* Health ring */}
          <div style={{ position: "relative", width: 80, height: 80, flexShrink: 0 }}>
            <svg width={80} height={80}>
              <circle cx={40} cy={40} r={R} fill="none" stroke={c.border} strokeWidth={7} />
              <circle
                cx={40}
                cy={40}
                r={R}
                fill="none"
                stroke={ringColor}
                strokeWidth={7}
                strokeLinecap="round"
                strokeDasharray={`${dash} ${CIRC}`}
                transform="rotate(-90 40 40)"
              />
            </svg>
            <div
              style={{
                position: "absolute",
                inset: 0,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <span style={{ fontSize: 22, fontWeight: 700, color: ringColor }}>{p.health}</span>
              <span style={{ fontSize: 9, color: c.dim, letterSpacing: 0.5 }}>HEALTH</span>
            </div>
          </div>
        </div>

        {/* Stat grid */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 10, marginBottom: 16 }}>
          {stats.map((s) => (
            <div
              key={s.label}
              style={{
                background: c.card,
                border: `1px solid ${c.border}`,
                borderRadius: 10,
                padding: "12px 10px",
                textAlign: "center",
              }}
            >
              <div style={{ fontSize: 20, fontWeight: 700 }}>{s.value}</div>
              <div style={{ fontSize: 11, color: c.dim, marginTop: 2 }}>{s.label}</div>
            </div>
          ))}
        </div>

        {/* Meta row */}
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", marginBottom: 16 }}>
          {p.language !== "—" && (
            <span
              style={{
                fontSize: 12,
                padding: "4px 10px",
                borderRadius: 999,
                background: c.card,
                border: `1px solid ${c.border}`,
                color: c.dim,
              }}
            >
              ● {p.language}
            </span>
          )}
          <span style={{ fontSize: 12, color: c.dim }}>Last push {ago(p.pushedDaysAgo)}</span>
          {p.release && (
            <a
              href={p.release.url}
              target="_blank"
              rel="noreferrer"
              style={{
                fontSize: 12,
                padding: "4px 10px",
                borderRadius: 999,
                background: dark ? "#1f2d20" : "#dafbe1",
                color: "#3fb950",
                textDecoration: "none",
                border: `1px solid ${dark ? "#2ea04326" : "#3fb95044"}`,
              }}
            >
              🏷 {p.release.name} · {ago(p.release.daysAgo)}
            </a>
          )}
        </div>

        {/* Contributors */}
        {p.contributors.length > 0 && (
          <div>
            <div style={{ fontSize: 11, color: c.dim, marginBottom: 8, letterSpacing: 0.4 }}>
              TOP CONTRIBUTORS
            </div>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              {p.contributors.map((ct) => (
                <a
                  key={ct.login}
                  href={ct.url}
                  target="_blank"
                  rel="noreferrer"
                  title={`${ct.login} · ${ct.contributions.toLocaleString()} commits`}
                  style={{ display: "flex", alignItems: "center", gap: 6, textDecoration: "none", color: c.text }}
                >
                  <img
                    src={ct.avatar}
                    alt={ct.login}
                    width={28}
                    height={28}
                    style={{ borderRadius: "50%", border: `1px solid ${c.border}` }}
                  />
                  <span style={{ fontSize: 12 }}>{ct.login}</span>
                </a>
              ))}
            </div>
          </div>
        )}
      </div>
    </McpUseProvider>
  );
}
