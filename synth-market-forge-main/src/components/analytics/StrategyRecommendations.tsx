import { Target, Zap, AlertTriangle, BarChart3 } from "lucide-react";

const RECOMMENDATIONS = {
  optimalPrice: {
    icon: Target,
    title: "Optimal Price",
    value: "$49",
    detail: "Current price sits in the sweet spot for Professionals and Premium. A $29 student tier could capture +15% segment share without cannibalizing core revenue.",
    type: "success" as const,
  },
  marketingMix: {
    icon: BarChart3,
    title: "Best Marketing Mix",
    value: "LinkedIn + Email",
    detail: "Allocate 45% LinkedIn, 25% Email, 20% Social, 10% Search. Influencer underperforms in this segment—reduce to test only.",
    type: "success" as const,
  },
  highPotentialSegments: {
    icon: Zap,
    title: "High-Potential Segments",
    value: "Professionals, Early Adopters",
    detail: "Professionals (68% penetration) and Early Adopters (78%) drive most revenue. Double down on quality and innovation signals.",
    type: "success" as const,
  },
  riskAreas: {
    icon: AlertTriangle,
    title: "Risk Areas",
    value: "Churn, Budget segment",
    detail: "Budget and Late Majority show 8–9% monthly churn. Price sensitivity and retention offers (e.g. annual discount) recommended.",
    type: "warning" as const,
  },
};

function parseSummary(text: string): { header: string | null; body: string }[] {
  if (!text?.trim()) return [];
  return text.split(/\n\n+/).filter((s) => s.trim()).map((section, i) => {
    const colonIdx = section.indexOf(":");
    if (colonIdx > -1 && colonIdx < 50) {
      return { header: section.substring(0, colonIdx).trim(), body: section.substring(colonIdx + 1).trim(), key: i };
    }
    return { header: null, body: section.trim(), key: i };
  });
}

interface StrategyRecommendationsProps {
  /** When provided (from simulation), shows AI strategic summary instead of static recommendations. */
  strategicSummary?: string;
}

const StrategyRecommendations = ({ strategicSummary }: StrategyRecommendationsProps) => {
  const useSimSummary = strategicSummary?.trim();
  const summaryParts = useSimSummary ? parseSummary(useSimSummary) : [];
  const items = Object.entries(RECOMMENDATIONS);

  return (
    <div className="glass rounded-lg p-5">
      <h3 className="font-display text-sm font-semibold mb-1">Strategy Recommendations</h3>
      <p className="text-xs text-muted-foreground mb-4">{useSimSummary ? "From last simulation (Feature 6)" : "Post-simulation insights (Feature 6)"}</p>
      {summaryParts.length > 0 ? (
        <div className="space-y-4 text-sm">
          {summaryParts.map((part) => (
            <div key={part.key} className="p-4 rounded-lg border bg-accent/5 border-accent/20">
              {part.header && <p className="text-xs font-semibold text-foreground uppercase tracking-wide mb-1.5">{part.header}</p>}
              <p className="text-muted-foreground leading-relaxed">{part.body}</p>
            </div>
          ))}
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 gap-4">
          {items.map(([key, r]) => {
            const Icon = r.icon;
            return (
              <div
                key={key}
                className={`p-4 rounded-lg border ${r.type === "success" ? "bg-accent/5 border-accent/20" : "bg-destructive/5 border-destructive/20"}`}
              >
                <div className="flex items-start gap-3">
                  <div className={`w-8 h-8 rounded-md flex items-center justify-center shrink-0 ${r.type === "success" ? "bg-accent/10" : "bg-destructive/10"}`}>
                    <Icon className={`h-4 w-4 ${r.type === "success" ? "text-accent" : "text-destructive"}`} />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-foreground">{r.title}</p>
                    <p className="text-sm font-display font-bold mt-0.5">{r.value}</p>
                    <p className="text-xs text-muted-foreground mt-1.5 leading-relaxed">{r.detail}</p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default StrategyRecommendations;
