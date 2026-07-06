import { McpUseProvider, useWidget, useWidgetTheme, type WidgetMetadata } from "mcp-use/react";
import { z } from "zod";

const propsSchema = z.object({
  repo: z.string(),
  max: z.number(),
  total: z.number(),
  busiestWeek: z.number(),
  weeks: z.array(z.object({ week: z.number(), total: z.number(), days: z.array(z.number()) })),
});

export const widgetMetadata: WidgetMetadata = {
  description: "GitHub-style 52-week commit heatmap for a repo",
  props: propsSchema,
  exposeAsTool: false,
};

type Props = z.infer<typeof propsSchema>;

export default function Heatmap() {
  const { props, isPending } = useWidget<Props>();
  const theme = useWidgetTheme();
  const dark = theme === "dark";

  const c = {
    bg: dark ? "#0d1117" : "#ffffff",
    text: dark ? "#e6edf3" : "#1f2328",
    dim: dark ? "#8b949e" : "#59636e",
    border: dark ? "#30363d" : "#d0d7de",
    empty: dark ? "#161b22" : "#ebedf0",
  };

  if (isPending) {
    return (
      <McpUseProvider autoSize>
        <div style={{ padding: 24, color: c.dim, background: c.bg }}>Building heatmap…</div>
      </McpUseProvider>
    );
  }

  const p = props;
  // GitHub-style green ramp; index 0 = empty.
  const ramp = dark
    ? [c.empty, "#0e4429", "#006d32", "#26a641", "#39d353"]
    : [c.empty, "#9be9a8", "#40c463", "#30a14e", "#216e39"];

  const level = (count: number) => {
    if (count <= 0) return 0;
    const r = count / p.max;
    if (r > 0.66) return 4;
    if (r > 0.33) return 3;
    if (r > 0.1) return 2;
    return 1;
  };

  const CELL = 11;
  const GAP = 2.5;
  const monthLabels = ["", "3mo", "", "6mo", "", "9mo", "", "12mo"];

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
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 4 }}>
          <span style={{ fontWeight: 600, fontSize: 15 }}>{p.repo}</span>
          <span style={{ fontSize: 12, color: c.dim }}>{p.total.toLocaleString()} commits · last 52 weeks</span>
        </div>
        <div style={{ fontSize: 12, color: c.dim, marginBottom: 12 }}>Busiest week: {p.busiestWeek} commits</div>

        <div style={{ overflowX: "auto", paddingBottom: 4 }}>
          <div style={{ display: "inline-block" }}>
            {/* week columns */}
            <div style={{ display: "flex", gap: GAP }}>
              {p.weeks.map((w, wi) => (
                <div key={wi} style={{ display: "flex", flexDirection: "column", gap: GAP }}>
                  {w.days.map((d, di) => (
                    <div
                      key={di}
                      title={`${d} commit${d === 1 ? "" : "s"}`}
                      style={{
                        width: CELL,
                        height: CELL,
                        borderRadius: 2,
                        background: ramp[level(d)],
                        outline: dark ? "1px solid #ffffff08" : "1px solid #1b1f2308",
                      }}
                    />
                  ))}
                </div>
              ))}
            </div>
            {/* month scale */}
            <div style={{ display: "flex", justifyContent: "space-between", marginTop: 6, fontSize: 10, color: c.dim }}>
              {monthLabels.map((m, i) => (
                <span key={i}>{m}</span>
              ))}
            </div>
          </div>
        </div>

        {/* legend */}
        <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 12, fontSize: 11, color: c.dim }}>
          <span>Less</span>
          {ramp.map((col, i) => (
            <div key={i} style={{ width: CELL, height: CELL, borderRadius: 2, background: col }} />
          ))}
          <span>More</span>
        </div>
      </div>
    </McpUseProvider>
  );
}
