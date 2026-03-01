import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";

const data = [
  { month: "M1", adoption: 2, revenue: 5 },
  { month: "M2", adoption: 5, revenue: 12 },
  { month: "M3", adoption: 12, revenue: 28 },
  { month: "M4", adoption: 22, revenue: 52 },
  { month: "M5", adoption: 35, revenue: 85 },
  { month: "M6", adoption: 48, revenue: 120 },
  { month: "M7", adoption: 58, revenue: 155 },
  { month: "M8", adoption: 65, revenue: 185 },
  { month: "M9", adoption: 70, revenue: 210 },
  { month: "M10", adoption: 74, revenue: 228 },
  { month: "M11", adoption: 77, revenue: 242 },
  { month: "M12", adoption: 79, revenue: 252 },
];

const CustomTooltip = ({ active, payload, label }: any) => {
  if (!active || !payload) return null;
  const isAdoption = payload[0]?.name === "Adoption";
  return (
    <div className="glass-strong rounded-md p-3 text-xs">
      <p className="font-semibold mb-1">{label}</p>
      {payload.map((p: any, i: number) => (
        <p key={i} style={{ color: p.color }}>
          {p.name}: {isAdoption ? `${p.value}%` : (p.value >= 1000 ? `$${(p.value / 1000).toFixed(1)}K` : `$${p.value}`)}
        </p>
      ))}
    </div>
  );
};

interface ChartDataPoint {
  month: string;
  adoption?: number;
  revenue?: number;
}

interface DashboardChartProps {
  type: "adoption" | "revenue";
  /** When provided, overrides default mock data (e.g. from simulation results). */
  data?: ChartDataPoint[];
}

const DashboardChart = ({ type, data: dataProp }: DashboardChartProps) => {
  const isAdoption = type === "adoption";
  const dataKey = isAdoption ? "adoption" : "revenue";
  const color = isAdoption ? "hsl(200, 100%, 55%)" : "hsl(155, 70%, 45%)";
  const title = isAdoption ? "Adoption Curve" : "Revenue Projection";
  const suffix = isAdoption ? "%" : "";

  const chartData = dataProp && dataProp.length > 0 ? dataProp : data;

  return (
    <div className="glass rounded-lg p-5">
      <h3 className="font-display text-sm font-semibold mb-4">{title}</h3>
      <ResponsiveContainer width="100%" height={240}>
        <AreaChart data={chartData}>
          <defs>
            <linearGradient id={`grad-${type}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.3} />
              <stop offset="100%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="hsl(225, 15%, 14%)" strokeDasharray="3 3" />
          <XAxis dataKey="month" tick={{ fill: "hsl(215, 20%, 55%)", fontSize: 11 }} axisLine={false} tickLine={false} />
          <YAxis tick={{ fill: "hsl(215, 20%, 55%)", fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={(v) => isAdoption ? `${v}%` : (v >= 1000 ? `${(v / 1000).toFixed(0)}K` : `$${v}`)} />
          <Tooltip content={<CustomTooltip />} />
          <Area
            type="monotone"
            dataKey={dataKey}
            name={title.split(" ")[0]}
            stroke={color}
            strokeWidth={2}
            fill={`url(#grad-${type})`}
            animationDuration={1500}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
};

export default DashboardChart;
