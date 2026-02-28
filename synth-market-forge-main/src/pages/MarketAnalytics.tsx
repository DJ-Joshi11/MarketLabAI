import { BarChart3, TrendingUp, PieChart } from "lucide-react";
import DashboardChart from "@/components/dashboard/DashboardChart";

const MarketAnalytics = () => {
  return (
    <div className="space-y-6 animate-fade-up">
      <div>
        <h1 className="font-display text-2xl font-bold">Market Analytics</h1>
        <p className="text-sm text-muted-foreground mt-1">Deep-dive into market dynamics and trends.</p>
      </div>

      <div className="grid md:grid-cols-3 gap-4">
        {[
          { icon: BarChart3, label: "Total Addressable Market", value: "45,000 agents" },
          { icon: TrendingUp, label: "Market Growth Rate", value: "+12.4% / mo" },
          { icon: PieChart, label: "Market Share Projection", value: "18.2%" },
        ].map((item, i) => (
          <div key={i} className="glass rounded-lg p-5 flex items-center gap-4">
            <div className="w-10 h-10 rounded-md bg-primary/10 flex items-center justify-center shrink-0">
              <item.icon className="h-5 w-5 text-primary" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground">{item.label}</p>
              <p className="font-display text-lg font-bold">{item.value}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="grid md:grid-cols-2 gap-6">
        <DashboardChart type="adoption" />
        <DashboardChart type="revenue" />
      </div>
    </div>
  );
};

export default MarketAnalytics;
