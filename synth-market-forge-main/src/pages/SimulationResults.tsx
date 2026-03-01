import { useState } from "react"
import { useLocation, useNavigate } from "react-router-dom"
import { useSimulationResult } from "@/context/SimulationResultContext"
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, LineChart, Line, Legend, BarChart, Bar
} from "recharts"
import { Sparkles, ArrowLeft, Info, X, TrendingUp, TrendingDown } from "lucide-react"
import { Button } from "@/components/ui/button"

const MiniChart = ({ data, color, title, suffix }: { data: any[]; color: string; title: string; suffix: string }) => (
  <div className="glass rounded-lg p-5">
    <h3 className="font-display text-sm font-semibold mb-3">{title}</h3>
    <ResponsiveContainer width="100%" height={180}>
      <AreaChart data={data}>
        <defs>
          <linearGradient id={`g-${title}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.3} />
            <stop offset="100%" stopColor={color} stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke="hsl(225, 15%, 14%)" strokeDasharray="3 3" />
        <XAxis dataKey="month" tick={{ fill: "hsl(215, 20%, 55%)", fontSize: 10 }} axisLine={false} tickLine={false} />
        <YAxis tick={{ fill: "hsl(215, 20%, 55%)", fontSize: 10 }} axisLine={false} tickLine={false} tickFormatter={(v) => `${v}${suffix}`} />
        <Tooltip contentStyle={{ backgroundColor: "hsl(225, 15%, 10%)", border: "1px solid hsl(225, 15%, 20%)", borderRadius: "8px", fontSize: "11px" }} />
        <Area type="monotone" dataKey="value" stroke={color} strokeWidth={2} fill={`url(#g-${title})`} animationDuration={1500} />
      </AreaChart>
    </ResponsiveContainer>
  </div>
)

const SimulationResults = () => {
  const location = useLocation()
  const navigate = useNavigate()
  const { lastRun } = useSimulationResult()
  const state = location.state || (lastRun ? { results: lastRun.results, marketConfig: lastRun.marketConfig, productSignals: lastRun.productSignals, strategicSummary: lastRun.strategicSummary, config: lastRun.config } : null)
  const { results, marketConfig, productSignals, config, strategicSummary } = state || {}
  const [showUnitEcon, setShowUnitEcon] = useState(false)
  const [unitEconData, setUnitEconData] = useState<string | null>(null)
  const [loadingUnitEcon, setLoadingUnitEcon] = useState(false)

  if (!results || !config) {
    return (
      <div className="flex flex-col items-center justify-center h-96 space-y-4">
        <p className="text-muted-foreground">No simulation results found.</p>
        <Button onClick={() => navigate("/create-simulation")}>Run a Simulation</Button>
      </div>
    )
  }

  const adoptionRate = Math.round((results.totalAdopters / config.populationSize) * 100)
  const months = config.simulationMonths

  // adoption curve
  const adoptionData = results.adoptionCurve.map((value: number, i: number) => ({
    month: `M${i + 1}`,
    value: Math.round((value / config.populationSize) * 100)
  }))

  // early vs late adopter breakdown
  // early = first third of months, late = last third
  const earlyMonths = Math.floor(months / 3)
  const lateStart = Math.floor((months * 2) / 3)
  const earlyAdopters = results.adoptionCurve[earlyMonths - 1] ?? 0
  const midAdopters = (results.adoptionCurve[lateStart - 1] ?? 0) - earlyAdopters
  const lateAdopters = results.totalAdopters - earlyAdopters - midAdopters

  const adopterBreakdownData = [
    { segment: "Early", count: earlyAdopters, fill: "hsl(200, 100%, 55%)" },
    { segment: "Mid", count: Math.max(0, midAdopters), fill: "hsl(155, 70%, 45%)" },
    { segment: "Late", count: Math.max(0, lateAdopters), fill: "hsl(280, 70%, 60%)" },
  ]

  // unit economics — realistic cost model
  // marketing reach cost (what they actually spend) + estimated ops overhead (20% of budget, min $50)
  const monthlyMarketingActual = Number(config.monthlyMarketingBudget)
  const monthlyOpsOverhead = Math.max(50, monthlyMarketingActual * 0.2)
  const estimatedCOGSPerUnit = config.price * 0.3 // 30% COGS — slightly generous
  const fixedMonthlyOverhead = monthlyMarketingActual + monthlyOpsOverhead

  const unitEconChartData = results.revenueCurve.map((rev: number, i: number) => {
    const monthlyRevenue = i === 0 ? rev : rev - results.revenueCurve[i - 1]
    const monthlyNewAdopters = i === 0
      ? results.adoptionCurve[0]
      : results.adoptionCurve[i] - results.adoptionCurve[i - 1]
    const monthlyCOGS = monthlyNewAdopters * estimatedCOGSPerUnit
    const totalMonthlyCost = fixedMonthlyOverhead + monthlyCOGS
    const profit = monthlyRevenue - totalMonthlyCost

    return {
      month: `M${i + 1}`,
      revenue: Math.round(monthlyRevenue),
      costs: Math.round(totalMonthlyCost),
      profit: Math.round(profit)
    }
  })

  const totalRevenue = results.totalRevenue
  const totalCosts = unitEconChartData.reduce((sum: number, d: any) => sum + d.costs, 0)
  const totalProfit = totalRevenue - totalCosts
  const isProfitable = totalProfit > 0

  const fetchUnitEcon = async () => {
    if (unitEconData) { setShowUnitEcon(true); return }
    setLoadingUnitEcon(true)
    setShowUnitEcon(true)
    try {
      const response = await fetch("http://localhost:3001/api/unit-economics", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          config,
          results,
          marketConfig,
          productSignals,
          totalRevenue,
          totalCosts,
          totalProfit,
          estimatedCOGSPerUnit,
          fixedMonthlyOverhead,
          monthlyMarketingActual
        })
      })
      const data = await response.json()
      setUnitEconData(data.analysis)
    } catch {
      setUnitEconData("Unable to generate unit economics analysis at this time.")
    } finally {
      setLoadingUnitEcon(false)
    }
  }

  // parse strategic summary
  const parseSummary = (text: string) => {
    if (!text) return null
    const sections = text.split(/\n\n+/).filter(s => s.trim())
    return sections.map((section, i) => {
      const colonIdx = section.indexOf(":")
      if (colonIdx > -1 && colonIdx < 50) {
        const header = section.substring(0, colonIdx).trim()
        const body = section.substring(colonIdx + 1).trim()
        return { header, body, key: i }
      }
      return { header: null, body: section.trim(), key: i }
    })
  }

  const summaryParts = parseSummary(strategicSummary)

  return (
    <div className="space-y-6 animate-fade-up">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold">Simulation Results</h1>
          <p className="text-sm text-muted-foreground mt-1">
            {config.productName} — {config.populationSize.toLocaleString()} agents, {config.simulationMonths} months
          </p>
        </div>
        <Button variant="outline" onClick={() => navigate("/create")} className="border-border/60">
          <ArrowLeft className="mr-2 h-4 w-4" /> New Simulation
        </Button>
      </div>

      {/* Stat Cards */}
      <div className="grid grid-cols-4 gap-4">
        <div className="glass rounded-lg p-5">
          <p className="text-xs text-muted-foreground mb-1">Total Adopters</p>
          <p className="font-display text-2xl font-bold text-primary">{results.totalAdopters.toLocaleString()}</p>
          <p className="text-xs text-muted-foreground mt-1">{adoptionRate}% of population</p>
        </div>
        <div className="glass rounded-lg p-5">
          <p className="text-xs text-muted-foreground mb-1">Total Revenue</p>
          <p className="font-display text-2xl font-bold text-accent">${results.totalRevenue.toLocaleString()}</p>
          <p className="text-xs text-muted-foreground mt-1">over {config.simulationMonths} months</p>
        </div>
        <div className="glass rounded-lg p-5">
          <p className="text-xs text-muted-foreground mb-1">Total Costs</p>
          <p className="font-display text-2xl font-bold text-destructive">${totalCosts.toLocaleString()}</p>
          <p className="text-xs text-muted-foreground mt-1">marketing + ops + COGS</p>
        </div>
        <div className="glass rounded-lg p-5">
          <p className="text-xs text-muted-foreground mb-1">Net {isProfitable ? "Profit" : "Loss"}</p>
          <p className={`font-display text-2xl font-bold ${isProfitable ? "text-accent" : "text-destructive"}`}>
            {isProfitable ? "+" : "-"}${Math.abs(totalProfit).toLocaleString()}
          </p>
          <p className="text-xs text-muted-foreground mt-1">over {config.simulationMonths} months</p>
        </div>
      </div>

      {/* Charts Row 1 — Adoption + Unit Economics */}
      <div className="grid md:grid-cols-2 gap-4">
        <MiniChart data={adoptionData} color="hsl(200, 100%, 55%)" title="Adoption Curve" suffix="%" />

        <div className="glass rounded-lg p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-display text-sm font-semibold">Revenue vs Costs</h3>
            <button
              onClick={fetchUnitEcon}
              className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
            >
              <Info className="h-3.5 w-3.5" />
              <span>Full breakdown</span>
            </button>
          </div>
          <ResponsiveContainer width="100%" height={180}>
            <LineChart data={unitEconChartData}>
              <CartesianGrid stroke="hsl(225, 15%, 14%)" strokeDasharray="3 3" />
              <XAxis dataKey="month" tick={{ fill: "hsl(215, 20%, 55%)", fontSize: 10 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fill: "hsl(215, 20%, 55%)", fontSize: 10 }} axisLine={false} tickLine={false} tickFormatter={(v) => `$${v}`} />
              <Tooltip
                contentStyle={{ backgroundColor: "hsl(225, 15%, 10%)", border: "1px solid hsl(225, 15%, 20%)", borderRadius: "8px", fontSize: "11px" }}
                formatter={(value: any, name: string) => [`$${Number(value).toLocaleString()}`, name]}
              />
              <Legend wrapperStyle={{ fontSize: "10px", paddingTop: "8px" }} />
              <Line type="monotone" dataKey="revenue" stroke="hsl(155, 70%, 45%)" strokeWidth={2} dot={false} name="Revenue" animationDuration={1500} />
              <Line type="monotone" dataKey="costs" stroke="hsl(0, 80%, 55%)" strokeWidth={2} dot={false} name="Costs" animationDuration={1500} />
              <Line type="monotone" dataKey="profit" stroke="hsl(200, 100%, 55%)" strokeWidth={1.5} dot={false} strokeDasharray="4 2" name="Profit/Loss" animationDuration={1500} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Charts Row 2 — Early vs Late Adopters + Product Perception */}
      <div className="grid md:grid-cols-2 gap-4">
        {/* Early vs Late Adopter Breakdown */}
        <div className="glass rounded-lg p-5">
          <h3 className="font-display text-sm font-semibold mb-1">Adopter Breakdown</h3>
          <p className="text-xs text-muted-foreground mb-3">When did consumers adopt across the simulation</p>
          <ResponsiveContainer width="100%" height={160}>
            <BarChart data={adopterBreakdownData} barSize={40}>
              <CartesianGrid stroke="hsl(225, 15%, 14%)" strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="segment" tick={{ fill: "hsl(215, 20%, 55%)", fontSize: 11 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fill: "hsl(215, 20%, 55%)", fontSize: 10 }} axisLine={false} tickLine={false} />
              <Tooltip
                contentStyle={{ backgroundColor: "hsl(225, 15%, 10%)", border: "1px solid hsl(225, 15%, 20%)", borderRadius: "8px", fontSize: "11px" }}
                formatter={(value: any) => [`${value} adopters`, ""]}
              />
              <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                {adopterBreakdownData.map((entry, index) => (
                  <rect key={index} fill={entry.fill} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
          <div className="flex justify-between text-xs text-muted-foreground mt-3 px-1">
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-primary inline-block" />
              Early (M1–M{earlyMonths}): {earlyAdopters}
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-accent inline-block" />
              Mid (M{earlyMonths + 1}–M{lateStart}): {Math.max(0, midAdopters)}
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: "hsl(280, 70%, 60%)" }} />
              Late (M{lateStart + 1}–M{months}): {Math.max(0, lateAdopters)}
            </span>
          </div>
        </div>

        {/* AI Product Perception */}
        <div className="glass rounded-lg p-5">
          <h3 className="font-display text-sm font-semibold mb-4">AI Product Perception</h3>
          <div className="space-y-3">
            {[
              { label: "Functional Benefit", value: productSignals.functionalBenefit, good: productSignals.functionalBenefit > 0.5 },
              { label: "Status Signal", value: productSignals.statusSignal, good: productSignals.statusSignal > 0.4 },
              { label: "Trust Signal", value: productSignals.trustSignal, good: productSignals.trustSignal > 0.5 },
              { label: "Novelty Level", value: productSignals.noveltyLevel, good: productSignals.noveltyLevel > 0.4 },
              { label: "Problem Severity", value: productSignals.problemSeverity, good: productSignals.problemSeverity > 0.5 },
            ].map((item) => (
              <div key={item.label}>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-muted-foreground flex items-center gap-1">
                    {item.label}
                    {item.good
                      ? <TrendingUp className="h-3 w-3 text-accent" />
                      : <TrendingDown className="h-3 w-3 text-destructive" />
                    }
                  </span>
                  <span>{Math.round(item.value * 100)}%</span>
                </div>
                <div className="w-full bg-muted/30 rounded-full h-1.5">
                  <div
                    className={`h-1.5 rounded-full transition-all duration-1000 ${item.good ? "bg-primary" : "bg-destructive/70"}`}
                    style={{ width: `${item.value * 100}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Strategic Summary — full width */}
      <div className="glass rounded-lg p-6">
        <div className="flex items-center gap-2 mb-4">
          <Sparkles className="h-4 w-4 text-secondary" />
          <h3 className="font-display text-sm font-semibold">Strategic Summary</h3>
          <span className="text-xs text-muted-foreground ml-auto">AI-generated analysis based on your simulation</span>
        </div>
        <div className="overflow-y-auto max-h-80 pr-2 space-y-4 text-xs text-muted-foreground leading-relaxed scrollbar-thin">
          {summaryParts ? (
            summaryParts.map((part) => (
              <div key={part.key}>
                {part.header && (
                  <p className="text-foreground font-semibold text-xs mb-1.5 uppercase tracking-wide">{part.header}</p>
                )}
                <p>{part.body}</p>
              </div>
            ))
          ) : (
            <>
              <p>
                Your product <span className="text-foreground font-medium">{config.productName}</span> achieved{" "}
                <span className="text-accent font-medium">{adoptionRate}% adoption</span> among {config.incomeSegment} consumers in {config.geography}.
              </p>
              <p>
                At ${config.price} price point with {config.primaryChannel} as the primary channel,
                the simulation generated <span className="text-accent font-medium">${results.totalRevenue.toLocaleString()}</span> in projected revenue.
              </p>
            </>
          )}
        </div>
      </div>

      {/* Unit Economics Modal */}
      {showUnitEcon && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <div className="glass rounded-xl p-6 max-w-lg w-full mx-4 space-y-4 border border-border/40 max-h-[85vh] overflow-y-auto">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="font-display text-base font-semibold">Unit Economics Breakdown</h2>
                <p className="text-xs text-muted-foreground mt-0.5">{config.productName} — {config.simulationMonths} month projection</p>
              </div>
              <button onClick={() => setShowUnitEcon(false)} className="text-muted-foreground hover:text-foreground transition-colors ml-4">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="bg-muted/20 rounded-lg p-3">
                <p className="text-xs text-muted-foreground">Total Revenue</p>
                <p className="font-display text-sm font-bold text-accent">${totalRevenue.toLocaleString()}</p>
              </div>
              <div className="bg-muted/20 rounded-lg p-3">
                <p className="text-xs text-muted-foreground">Total Costs</p>
                <p className="font-display text-sm font-bold text-destructive">${totalCosts.toLocaleString()}</p>
              </div>
              <div className="bg-muted/20 rounded-lg p-3">
                <p className="text-xs text-muted-foreground">Net {isProfitable ? "Profit" : "Loss"}</p>
                <p className={`font-display text-sm font-bold ${isProfitable ? "text-accent" : "text-destructive"}`}>
                  {isProfitable ? "+" : "-"}${Math.abs(totalProfit).toLocaleString()}
                </p>
              </div>
            </div>

            <div className="bg-muted/10 rounded-lg p-4 space-y-2">
              <p className="text-xs font-medium text-foreground mb-2">Cost Structure</p>
              <div className="flex justify-between text-xs">
                <span className="text-muted-foreground">Monthly Marketing Spend</span>
                <span>${monthlyMarketingActual.toLocaleString()}/mo</span>
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-muted-foreground">Estimated Ops Overhead (20%)</span>
                <span>${Math.round(monthlyOpsOverhead).toLocaleString()}/mo</span>
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-muted-foreground">Est. COGS per unit (30% of price)</span>
                <span>${estimatedCOGSPerUnit.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-muted-foreground">Total units sold</span>
                <span>{results.totalAdopters.toLocaleString()}</span>
              </div>
              <div className="border-t border-border/30 pt-2 flex justify-between text-xs font-medium">
                <span>Total Cost over {config.simulationMonths} months</span>
                <span className="text-destructive">${totalCosts.toLocaleString()}</span>
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-medium text-foreground">AI Analysis</p>
              {loadingUnitEcon ? (
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <div className="h-3 w-3 rounded-full border border-primary border-t-transparent animate-spin" />
                  Generating analysis...
                </div>
              ) : (
                <p className="text-xs text-muted-foreground leading-relaxed">{unitEconData}</p>
              )}
            </div>

            <div className="flex items-start gap-2 bg-muted/10 rounded-lg p-3 border border-border/20">
              <Info className="h-3.5 w-3.5 text-muted-foreground mt-0.5 shrink-0" />
              <p className="text-xs text-muted-foreground leading-relaxed">
                This is a rough estimate based on average market trends and standard industry cost ratios. COGS assumes 30% of price, ops overhead assumes 20% of marketing spend. Actual costs vary significantly. Use as a directional guide only.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default SimulationResults