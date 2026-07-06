import { McpUseProvider, useWidget, useWidgetTheme, type WidgetMetadata } from "mcp-use/react";
import { z } from "zod";

const propsSchema = z.object({
  count: z.number(),
  comparedTo: z.string().nullable(),
  repos: z.array(
    z.object({
      fullName: z.string(),
      description: z.string(),
      stars: z.number(),
      delta: z.number().nullable(),
      language: z.string(),
      avatar: z.string(),
      url: z.string(),
      isMcpUse: z.boolean(),
    }),
  ),
});

export const widgetMetadata: WidgetMetadata = {
  description: "Trending MCP-server repositories by stars, with movement since the last check",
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
const fmt = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : `${n}`);

export default function Trending() {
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
    up: "#3fb950",
    highlight: dark ? "#1c2b3a" : "#ddf4ff",
  };

  if (isPending) {
    return (
      <McpUseProvider autoSize>
        <div style={{ padding: 24, color: c.dim, background: c.bg }}>Finding trending MCP servers…</div>
      </McpUseProvider>
    );
  }

  const p = props;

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
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 14 }}>
          <span style={{ fontWeight: 700, fontSize: 16 }}>🔥 Trending MCP servers</span>
          <span style={{ fontSize: 12, color: c.dim }}>topic:mcp · by stars</span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {p.repos.map((r, i) => (
            <a
              key={r.fullName}
              href={r.url}
              target="_blank"
              rel="noreferrer"
              style={{
                display: "flex",
                alignItems: "center",
                gap: 12,
                padding: "10px 12px",
                borderRadius: 10,
                textDecoration: "none",
                color: c.text,
                background: r.isMcpUse ? c.highlight : c.card,
                border: `1px solid ${r.isMcpUse ? c.accent + "77" : c.border}`,
              }}
            >
              <span style={{ width: 20, textAlign: "center", fontSize: 13, fontWeight: 700, color: c.dim }}>
                {i + 1}
              </span>
              <img
                src={r.avatar}
                alt=""
                width={32}
                height={32}
                style={{ borderRadius: 8, border: `1px solid ${c.border}`, flexShrink: 0 }}
              />
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <span style={{ fontWeight: 600, fontSize: 14, color: c.accent }}>{r.fullName}</span>
                  {r.isMcpUse && (
                    <span
                      style={{
                        fontSize: 10,
                        fontWeight: 700,
                        color: "#fff",
                        background: c.accent,
                        borderRadius: 999,
                        padding: "1px 7px",
                      }}
                    >
                      mcp-use
                    </span>
                  )}
                </div>
                <div
                  style={{
                    fontSize: 12,
                    color: c.dim,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {r.description || "—"}
                </div>
              </div>
              <div style={{ textAlign: "right", flexShrink: 0 }}>
                <div style={{ fontSize: 14, fontWeight: 700 }}>★ {fmt(r.stars)}</div>
                {r.delta != null && r.delta > 0 ? (
                  <div style={{ fontSize: 11, color: c.up, fontWeight: 600 }}>+{fmt(r.delta)}</div>
                ) : (
                  <div style={{ fontSize: 11, color: c.dim }}>{r.language}</div>
                )}
              </div>
            </a>
          ))}
        </div>

        <div style={{ fontSize: 11, color: c.dim, marginTop: 12, textAlign: "center" }}>
          {p.comparedTo
            ? `Δ since last check at ${new Date(p.comparedTo).toLocaleString()}`
            : "First snapshot — star deltas appear on the next call"}
        </div>
      </div>
    </McpUseProvider>
  );
}
