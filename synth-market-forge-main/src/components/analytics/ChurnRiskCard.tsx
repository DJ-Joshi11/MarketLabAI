import { AlertTriangle, TrendingDown } from "lucide-react";
import { Progress } from "@/components/ui/progress";

const CHURN_BY_MONTH = [
  { month: "M1", churnRate: 2 },
  { month: "M2", churnRate: 3 },
  { month: "M3", churnRate: 5 },
  { month: "M4", churnRate: 4 },
  { month: "M5", churnRate: 6 },
  { month: "M6", churnRate: 5 },
  { month: "M7", churnRate: 7 },
  { month: "M8", churnRate: 6 },
  { month: "M9", churnRate: 8 },
  { month: "M10", churnRate: 7 },
  { month: "M11", churnRate: 9 },
  { month: "M12", churnRate: 8 },
];

const ChurnRiskCard = () => {
  const avgChurn = (CHURN_BY_MONTH.reduce((s, d) => s + d.churnRate, 0) / CHURN_BY_MONTH.length).toFixed(1);
  const riskLevel = Number(avgChurn) > 7 ? "High" : Number(avgChurn) > 5 ? "Medium" : "Low";

  return (
    <div className="glass rounded-lg p-5">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-md bg-destructive/10 flex items-center justify-center">
            <AlertTriangle className="h-4 w-4 text-destructive" />
          </div>
          <div>
            <h3 className="font-display text-sm font-semibold">Churn & Retention</h3>
            <p className="text-xs text-muted-foreground">Monthly churn probability</p>
          </div>
        </div>
        <div className="text-right">
          <p className="font-display text-lg font-bold">{avgChurn}%</p>
          <p className="text-xs text-muted-foreground">avg churn</p>
        </div>
      </div>
      <div className="space-y-2 mb-4">
        <div className="flex justify-between text-xs">
          <span className="text-muted-foreground">Risk level</span>
          <span className={riskLevel === "High" ? "text-destructive" : riskLevel === "Medium" ? "text-amber-500" : "text-accent"}>{riskLevel}</span>
        </div>
        <Progress value={riskLevel === "High" ? 75 : riskLevel === "Medium" ? 50 : 25} className="h-1.5" />
      </div>
      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <TrendingDown className="h-3.5 w-3.5" />
        <span>Budget & Late Majority segments show highest churn; consider retention offers.</span>
      </div>
    </div>
  );
};

export default ChurnRiskCard;
