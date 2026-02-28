import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from "recharts";

const comparisonData = [
  { metric: "Adoption", A: 79, B: 62 },
  { metric: "Revenue", A: 252, B: 185 },
  { metric: "ROI", A: 340, B: 220 },
  { metric: "Students", A: 62, B: 71 },
  { metric: "Professionals", A: 79, B: 58 },
  { metric: "Premium", A: 85, B: 45 },
];

const ScenarioComparison = () => {
  return (
    <div className="space-y-6 animate-fade-up">
      <div>
        <h1 className="font-display text-2xl font-bold">Scenario Comparison</h1>
        <p className="text-sm text-muted-foreground mt-1">Compare two simulation scenarios side by side.</p>
      </div>

      <div className="grid md:grid-cols-2 gap-4">
        <div className="glass rounded-lg p-5 border-primary/20">
          <h3 className="font-display font-semibold text-primary mb-2">Scenario A — Premium Launch</h3>
          <p className="text-xs text-muted-foreground">Price: $49 · Quality: 85% · Full marketing budget</p>
        </div>
        <div className="glass rounded-lg p-5 border-secondary/20">
          <h3 className="font-display font-semibold text-secondary mb-2">Scenario B — Budget Launch</h3>
          <p className="text-xs text-muted-foreground">Price: $19 · Quality: 60% · Reduced marketing budget</p>
        </div>
      </div>

      <div className="glass rounded-lg p-5">
        <h3 className="font-display text-sm font-semibold mb-4">Metric Comparison</h3>
        <ResponsiveContainer width="100%" height={320}>
          <BarChart data={comparisonData} barGap={4}>
            <CartesianGrid stroke="hsl(225, 15%, 14%)" strokeDasharray="3 3" />
            <XAxis dataKey="metric" tick={{ fill: "hsl(215, 20%, 55%)", fontSize: 11 }} axisLine={false} tickLine={false} />
            <YAxis tick={{ fill: "hsl(215, 20%, 55%)", fontSize: 11 }} axisLine={false} tickLine={false} />
            <Tooltip contentStyle={{ background: "hsl(225, 25%, 9%)", border: "1px solid hsl(225, 15%, 16%)", borderRadius: 8, fontSize: 12 }} />
            <Legend />
            <Bar dataKey="A" name="Scenario A" fill="hsl(200, 100%, 55%)" radius={[4, 4, 0, 0]} />
            <Bar dataKey="B" name="Scenario B" fill="hsl(270, 80%, 62%)" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>

      {/* Heatmap table */}
      <div className="glass rounded-lg overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border/40">
              <th className="p-4 text-left text-muted-foreground font-medium">Segment</th>
              <th className="p-4 text-center text-primary">Scenario A</th>
              <th className="p-4 text-center text-secondary">Scenario B</th>
              <th className="p-4 text-center text-muted-foreground">Delta</th>
            </tr>
          </thead>
          <tbody>
            {[
              { seg: "Students", a: 62, b: 71 },
              { seg: "Professionals", a: 79, b: 58 },
              { seg: "Premium Buyers", a: 85, b: 45 },
              { seg: "Budget Buyers", a: 45, b: 72 },
            ].map((r) => (
              <tr key={r.seg} className="border-b border-border/20">
                <td className="p-4">{r.seg}</td>
                <td className="p-4 text-center font-medium">{r.a}%</td>
                <td className="p-4 text-center font-medium">{r.b}%</td>
                <td className={`p-4 text-center font-medium ${r.a > r.b ? "text-accent" : "text-destructive"}`}>
                  {r.a > r.b ? "+" : ""}{r.a - r.b}%
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default ScenarioComparison;
