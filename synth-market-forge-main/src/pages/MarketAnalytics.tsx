import { BarChart3, TrendingUp, PieChart, Users, AlertTriangle, DollarSign } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import DashboardChart from "@/components/dashboard/DashboardChart";
import StatCard from "@/components/dashboard/StatCard";
import SegmentPenetrationChart from "@/components/analytics/SegmentPenetrationChart";
import ChurnRiskCard from "@/components/analytics/ChurnRiskCard";
import MarketingROICard from "@/components/analytics/MarketingROICard";
import StrategyRecommendations from "@/components/analytics/StrategyRecommendations";
import { useSimulationResult } from "@/context/SimulationResultContext";

const MarketAnalytics = () => {
  const navigate = useNavigate();
  const { lastRun } = useSimulationResult();

  if (!lastRun) {
    return (
      <div className="space-y-6 animate-fade-up">
        <div>
          <h1 className="font-display text-2xl font-bold">Market Analytics</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Time-series evolution, segment penetration, churn &amp; marketing ROI (Features 5 &amp; 6).
          </p>
        </div>
        <div className="glass rounded-xl p-12 flex flex-col items-center justify-center text-center max-w-md mx-auto border border-border/40">
          <p className="text-muted-foreground mb-2">No simulation results yet.</p>
          <p className="text-sm text-muted-foreground mb-6">Run a simulation from Create Simulation to see adoption, revenue, and strategy insights here.</p>
          <Button onClick={() => navigate("/create-simulation")}>Create Simulation</Button>
        </div>
      </div>
    );
  }

  const { results, config } = lastRun;
  const populationSize = config.populationSize;
  const months = config.simulationMonths;
  const adoptionRate = Math.round((results.totalAdopters / populationSize) * 100);
  const totalSpend = config.monthlyMarketingBudget * months;
  const marketingROI = totalSpend > 0 ? Math.round((results.totalRevenue / totalSpend) * 100) : 0;

  const adoptionChartData = results.adoptionCurve.map((value: number, i: number) => ({
    month: `M${i + 1}`,
    adoption: Math.round((value / populationSize) * 100),
    revenue: 0,
  }));
  const revenueChartData = results.revenueCurve.map((rev: number, i: number) => ({
    month: `M${i + 1}`,
    adoption: 0,
    revenue: Math.round(rev),
  }));

  const earlyMonths = Math.floor(months / 3);
  const lateStart = Math.floor((months * 2) / 3);
  const earlyAdopters = results.adoptionCurve[earlyMonths - 1] ?? 0;
  const midAdopters = (results.adoptionCurve[lateStart - 1] ?? 0) - earlyAdopters;
  const lateAdopters = results.totalAdopters - earlyAdopters - midAdopters;
  const segmentPenetrationData = [
    { segment: "Early", penetration: populationSize ? Math.round((earlyAdopters / populationSize) * 100) : 0, fill: "hsl(200, 100%, 55%)" },
    { segment: "Mid", penetration: populationSize ? Math.round((Math.max(0, midAdopters) / populationSize) * 100) : 0, fill: "hsl(155, 70%, 45%)" },
    { segment: "Late", penetration: populationSize ? Math.round((Math.max(0, lateAdopters) / populationSize) * 100) : 0, fill: "hsl(280, 70%, 60%)" },
  ];

  const growthRate = months > 1 && results.adoptionCurve[0] != null
    ? Math.round(((results.adoptionCurve[months - 1] - results.adoptionCurve[0]) / Math.max(1, results.adoptionCurve[0])) * 100)
    : 0;

  return (
    <div className="space-y-6 animate-fade-up">
      <div>
        <h1 className="font-display text-2xl font-bold">Market Analytics</h1>
        <p className="text-sm text-muted-foreground mt-1">
          From last run: {config.productName || "Simulation"} — {populationSize.toLocaleString()} agents, {months} mo
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        <StatCard title="Total Addressable Market" value={populationSize.toLocaleString()} icon={BarChart3} subtitle="agents" />
        <StatCard title="Market Growth Rate" value={growthRate > 0 ? `+${growthRate}%` : `${growthRate}%`} icon={TrendingUp} change="over run" changeType={growthRate >= 0 ? "positive" : "negative"} />
        <StatCard title="Market Share Projection" value={`${adoptionRate}%`} icon={PieChart} subtitle="adoption" />
        <StatCard title="Top Segment Penetration" value={`${Math.max(...segmentPenetrationData.map((s) => s.penetration))}%`} icon={Users} subtitle="Early/Mid/Late" change="from sim" changeType="positive" />
        <StatCard title="Churn Risk" value="—" icon={AlertTriangle} subtitle="see card" />
        <StatCard title="Marketing ROI" value={`${marketingROI}%`} icon={DollarSign} change="revenue vs spend" changeType={marketingROI > 100 ? "positive" : "neutral"} />
      </div>

      <div className="grid md:grid-cols-2 gap-6">
        <DashboardChart type="adoption" data={adoptionChartData} />
        <DashboardChart type="revenue" data={revenueChartData} />
      </div>

      <div className="grid md:grid-cols-3 gap-6">
        <div className="md:col-span-2">
          <SegmentPenetrationChart data={segmentPenetrationData} />
        </div>
        <div className="space-y-6">
          <ChurnRiskCard />
          <MarketingROICard overallROI={marketingROI} />
        </div>
      </div>

      <StrategyRecommendations strategicSummary={lastRun.strategicSummary} />
    </div>
  );
};

export default MarketAnalytics;
