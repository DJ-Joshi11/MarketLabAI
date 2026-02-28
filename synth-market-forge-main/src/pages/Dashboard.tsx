import { Activity, DollarSign, TrendingUp, Users, AlertTriangle, Smile } from "lucide-react";
import StatCard from "@/components/dashboard/StatCard";
import DashboardChart from "@/components/dashboard/DashboardChart";
import AIInsightPanel from "@/components/dashboard/AIInsightPanel";

const Dashboard = () => {
  return (
    <div className="space-y-6 animate-fade-up">
      <div>
        <h1 className="font-display text-2xl font-bold">Dashboard Overview</h1>
        <p className="text-sm text-muted-foreground mt-1">Q2 Product Launch Simulation</p>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        <StatCard title="Active Sims" value="4" icon={Activity} change="+1 this week" changeType="positive" />
        <StatCard title="Revenue Forecast" value="$252K" icon={DollarSign} change="+18%" changeType="positive" subtitle="vs baseline" />
        <StatCard title="Peak Adoption" value="79%" icon={TrendingUp} change="+5.2%" changeType="positive" />
        <StatCard title="Best Segment" value="Professionals" icon={Users} subtitle="68% adoption" />
        <StatCard title="Risk Index" value="Medium" icon={AlertTriangle} change="3 risks" changeType="negative" />
        <StatCard title="Sentiment" value="Positive" icon={Smile} change="72/100" changeType="positive" />
      </div>

      {/* Charts + AI Panel */}
      <div className="grid lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <DashboardChart type="adoption" />
          <DashboardChart type="revenue" />
        </div>
        <AIInsightPanel />
      </div>
    </div>
  );
};

export default Dashboard;
