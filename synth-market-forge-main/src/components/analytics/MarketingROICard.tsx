import { DollarSign, TrendingUp } from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";

const ROI_BY_CHANNEL = [
  { channel: "LinkedIn", roi: 340, spend: 40 },
  { channel: "Social", roi: 220, spend: 35 },
  { channel: "Email", roi: 280, spend: 15 },
  { channel: "Search", roi: 180, spend: 25 },
  { channel: "Influencer", roi: 150, spend: 30 },
];

const CustomTooltip = ({ active, payload, label }: { active?: boolean; payload?: Array<{ value: number }>; label?: string }) => {
  if (!active || !payload?.length || !label) return null;
  return (
    <div className="glass-strong rounded-md p-3 text-xs">
      <p className="font-semibold mb-1">{label}</p>
      <p style={{ color: "hsl(155, 70%, 45%)" }}>ROI: {payload[0].value}%</p>
    </div>
  );
};

interface MarketingROICardProps {
  /** When provided (e.g. from simulation), shows this overall ROI and hides channel breakdown. */
  overallROI?: number;
}

const MarketingROICard = ({ overallROI: overallROIProp }: MarketingROICardProps) => {
  const overallROI = overallROIProp ?? 268;
  const bestChannel = ROI_BY_CHANNEL.reduce((a, b) => (a.roi > b.roi ? a : b));
  const useSimulationROI = overallROIProp != null;

  return (
    <div className="glass rounded-lg p-5">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-md bg-accent/10 flex items-center justify-center">
            <DollarSign className="h-4 w-4 text-accent" />
          </div>
          <div>
            <h3 className="font-display text-sm font-semibold">Marketing ROI</h3>
            <p className="text-xs text-muted-foreground">{useSimulationROI ? "From last simulation" : "Return by channel (simulation)"}</p>
          </div>
        </div>
        <div className="text-right">
          <p className="font-display text-xl font-bold text-accent">{overallROI}%</p>
          <p className="text-xs text-muted-foreground">overall</p>
        </div>
      </div>
      {!useSimulationROI && (
        <ResponsiveContainer width="100%" height={160}>
          <BarChart data={ROI_BY_CHANNEL} barGap={6}>
            <CartesianGrid stroke="hsl(225, 15%, 14%)" strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="channel" tick={{ fill: "hsl(215, 20%, 55%)", fontSize: 10 }} axisLine={false} tickLine={false} />
            <YAxis tick={{ fill: "hsl(215, 20%, 55%)", fontSize: 10 }} axisLine={false} tickLine={false} tickFormatter={(v) => `${v}%`} />
            <Tooltip content={<CustomTooltip />} />
            <Bar dataKey="roi" name="ROI %" fill="hsl(155, 70%, 45%)" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      )}
      <div className="flex items-center gap-1.5 text-xs text-muted-foreground mt-3">
        <TrendingUp className="h-3.5 w-3.5 text-accent" />
        <span>{useSimulationROI ? `Revenue vs marketing spend over simulation period.` : <>Best performer: <span className="text-foreground font-medium">{bestChannel.channel}</span> ({bestChannel.roi}% ROI).</>}</span>
      </div>
    </div>
  );
};

export default MarketingROICard;
