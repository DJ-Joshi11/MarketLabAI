import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";

const DEFAULT_SEGMENT_DATA = [
  { segment: "Professionals", penetration: 68, fill: "hsl(200, 100%, 55%)" },
  { segment: "Premium", penetration: 52, fill: "hsl(155, 70%, 45%)" },
  { segment: "Early Adopters", penetration: 78, fill: "hsl(280, 70%, 60%)" },
  { segment: "Students", penetration: 41, fill: "hsl(45, 90%, 55%)" },
  { segment: "Budget", penetration: 35, fill: "hsl(20, 85%, 55%)" },
  { segment: "Late Majority", penetration: 28, fill: "hsl(215, 20%, 55%)" },
];

const SEGMENT_COLORS = ["hsl(200, 100%, 55%)", "hsl(155, 70%, 45%)", "hsl(280, 70%, 60%)"];

const CustomTooltip = ({ active, payload }: { active?: boolean; payload?: Array<{ value: number }> }) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="glass-strong rounded-md p-3 text-xs">
      <p className="font-semibold text-foreground">Penetration: {payload[0].value}%</p>
    </div>
  );
};

export interface SegmentPenetrationItem {
  segment: string;
  penetration: number;
  fill?: string;
}

interface SegmentPenetrationChartProps {
  /** When provided, uses simulation-derived data (e.g. Early / Mid / Late adopters). */
  data?: SegmentPenetrationItem[];
}

const SegmentPenetrationChart = ({ data }: SegmentPenetrationChartProps) => {
  const chartData = data?.length ? data.map((d, i) => ({ ...d, fill: d.fill ?? SEGMENT_COLORS[i % SEGMENT_COLORS.length] })) : DEFAULT_SEGMENT_DATA;
  return (
    <div className="glass rounded-lg p-5">
      <h3 className="font-display text-sm font-semibold mb-1">Segment Penetration</h3>
      <p className="text-xs text-muted-foreground mb-4">{data?.length ? "Adoption by phase (from simulation)" : "Adoption % by consumer segment"}</p>
      <ResponsiveContainer width="100%" height={240}>
        <BarChart data={chartData} layout="vertical" margin={{ left: 8, right: 8 }}>
          <CartesianGrid stroke="hsl(225, 15%, 14%)" strokeDasharray="3 3" horizontal={false} />
          <XAxis type="number" domain={[0, 100]} tick={{ fill: "hsl(215, 20%, 55%)", fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={(v) => `${v}%`} />
          <YAxis type="category" dataKey="segment" tick={{ fill: "hsl(215, 20%, 55%)", fontSize: 11 }} axisLine={false} tickLine={false} width={100} />
          <Tooltip content={<CustomTooltip />} />
          <Bar dataKey="penetration" radius={[0, 4, 4, 0]} maxBarSize={28}>
            {chartData.map((entry, i) => (
              <rect key={i} fill={entry.fill} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
};

export default SegmentPenetrationChart;
