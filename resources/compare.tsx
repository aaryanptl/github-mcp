import { McpUseProvider, useWidget, useWidgetTheme, type WidgetMetadata } from "mcp-use/react";
import { z } from "zod";

const sideSchema = z.object({
  repo: z.string(),
  stars: z.number(),
  forks: z.number(),
  issues: z.number(),
  language: z.string(),
  pushedDaysAgo: z.number(),
  health: z.number(),
  busFactor: z.number(),
  medianCloseDays: z.number(),
});

const propsSchema = z.object({
  a: sideSchema,
  b: sideSchema,
  rows: z.array(
    z.object({
      label: z.string(),
      a: z.number(),
      b: z.number(),
      winner: z.enum(["a", "b", "tie"]),
      suffix: z.string(),
    }),
  ),
  overall: z.enum(["a", "b", "tie"]),
});

export const widgetMetadata: WidgetMetadata = {
  description: "Side-by-side comparison of two repos with a winner marked per metric",
  props: propsSchema,
  exposeAsTool: false,
};

type Props = z.infer<typeof propsSchema>;

const fmt = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : `${n}`);

export default function Compare() {
  const { props, isPending } = useWidget<Props>();
  const theme = useWidgetTheme();
  const dark = theme === "dark";

  const c = {
    bg: dark ? "#0d1117" : "#ffffff",
    card: dark ? "#161b22" : "#f6f8fa",
    text: dark ? "#e6edf3" : "#1f2328",
    dim: dark ? "#8b949e" : "#59636e",
    border: dark ? "#30363d" : "#d0d7de",
    win: dark ? "#1f2d20" : "#dafbe1",
    winText: "#3fb950",
    accent: "#2f81f7",
  };

  if (isPending) {
    return (
      <McpUseProvider autoSize>
        <div style={{ padding: 24, color: c.dim, background: c.bg }}>Comparing repos…</div>
      </McpUseProvider>
    );
  }

  const { a, b, rows, overall } = props;

  const Header = ({ s, side }: { s: Props["a"]; side: "a" | "b" }) => {
    const wins = overall === side;
    return (
      <div
        style={{
          flex: 1,
          textAlign: "center",
          padding: "14px 10px",
          borderRadius: 10,
          background: wins ? c.win : c.card,
          border: `1px solid ${wins ? c.winText + "55" : c.border}`,
        }}
      >
        <div style={{ fontWeight: 700, fontSize: 15, color: wins ? c.winText : c.text, wordBreak: "break-all" }}>
          {s.repo}
        </div>
        <div style={{ fontSize: 11, color: c.dim, marginTop: 4 }}>
          {s.language} · {fmt(s.stars)}★
        </div>
        {wins && <div style={{ fontSize: 11, color: c.winText, marginTop: 4, fontWeight: 600 }}>🏆 Overall</div>}
      </div>
    );
  };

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
        <div style={{ display: "flex", gap: 12, alignItems: "stretch", marginBottom: 16 }}>
          <Header s={a} side="a" />
          <div style={{ display: "flex", alignItems: "center", color: c.dim, fontSize: 13, fontWeight: 600 }}>vs</div>
          <Header s={b} side="b" />
        </div>

        <div style={{ border: `1px solid ${c.border}`, borderRadius: 10, overflow: "hidden" }}>
          {rows.map((r, i) => {
            const cell = (val: number, side: "a" | "b") => {
              const wins = r.winner === side;
              return (
                <div
                  style={{
                    flex: 1,
                    textAlign: "center",
                    fontWeight: wins ? 700 : 500,
                    color: wins ? c.winText : c.text,
                    fontSize: 14,
                  }}
                >
                  {fmt(val)}
                  <span style={{ fontSize: 11, color: c.dim }}>{r.suffix}</span>
                  {wins && <span style={{ marginLeft: 4 }}>▲</span>}
                </div>
              );
            };
            return (
              <div
                key={r.label}
                style={{
                  display: "flex",
                  alignItems: "center",
                  padding: "11px 14px",
                  background: i % 2 ? (dark ? "#0f141a" : "#fbfcfd") : "transparent",
                  borderTop: i ? `1px solid ${c.border}` : "none",
                }}
              >
                {cell(r.a, "a")}
                <div style={{ flex: "0 0 120px", textAlign: "center", fontSize: 11, color: c.dim, letterSpacing: 0.3 }}>
                  {r.label}
                </div>
                {cell(r.b, "b")}
              </div>
            );
          })}
        </div>

        <div style={{ fontSize: 11, color: c.dim, marginTop: 10, textAlign: "center" }}>
          ▲ marks the better value per metric · lower is better for issues, median-close and last-push
        </div>
      </div>
    </McpUseProvider>
  );
}
