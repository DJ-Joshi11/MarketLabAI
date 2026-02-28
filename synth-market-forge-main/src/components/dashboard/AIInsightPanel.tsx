import { Sparkles } from "lucide-react";

const insights = [
  {
    title: "Price Sensitivity Alert",
    text: "Students segment shows 40% higher price sensitivity. Consider tiered pricing to capture this market.",
    type: "warning" as const,
  },
  {
    title: "Growth Opportunity",
    text: "Professional segment projected to reach 68% adoption by month 6. Increase LinkedIn ad spend.",
    type: "success" as const,
  },
  {
    title: "Competitive Risk",
    text: "If Competitor A drops price by 15%, your adoption drops 22%. Prepare contingency pricing.",
    type: "risk" as const,
  },
];

const AIInsightPanel = () => {
  return (
    <div className="glass rounded-lg p-5 h-full">
      <div className="flex items-center gap-2 mb-5">
        <Sparkles className="h-4 w-4 text-secondary" />
        <h3 className="font-display text-sm font-semibold">AI Insights</h3>
      </div>
      <div className="space-y-4">
        {insights.map((insight, i) => (
          <div key={i} className="p-3 rounded-md bg-muted/40 border border-border/30">
            <h4 className="text-xs font-semibold mb-1.5 text-foreground/90">{insight.title}</h4>
            <p className="text-xs text-muted-foreground leading-relaxed">{insight.text}</p>
          </div>
        ))}
      </div>
    </div>
  );
};

export default AIInsightPanel;
