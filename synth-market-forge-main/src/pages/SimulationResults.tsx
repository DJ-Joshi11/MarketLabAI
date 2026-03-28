import { useState } from "react"
import { useLocation, useNavigate } from "react-router-dom"
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, LineChart, Line, Legend, BarChart, Bar, ReferenceLine, ReferenceArea
} from "recharts"
import { Sparkles, ArrowLeft, Info, X, TrendingUp, TrendingDown, ChevronDown, ChevronUp } from "lucide-react"
import { Button } from "@/components/ui/button"

// ─── TYPES ────────────────────────────────────────────────────────────────────

type CostConfig = {
  cogsRate: number
  cogsRationale: string
  cogsComponents: string
  fulfillmentPerUnit: number
  fulfillmentRationale: string
  requiresColdChain: boolean
  coldChainAdditionalCostPerUnit: number
  coldChainRationale: string
  returnRate: number
  returnRationale: string
  warehouseMonthly: number
  warehouseRationale: string
  supportMonthly: number
  supportRationale: string
  paymentFeeRate: number
  paymentFeeLabel: string
  additionalOverheads: Array<{ label: string; monthlyAmount: number; rationale: string }>
  benchmarkSummary: string
}

type SingleModelResult = {
  modelType: string
  label: string
  keyMetricsLabel: string
  revenueFraming: string
  unitEconLabel: string
  pricingStructure: string
  llmSummary: string
  churnRateMonthly: number
  salesCycleMonths: number
  revenueMultiplier: number
  effectivePrice: number
  adoptionCurve: number[]
  revenueCurve: number[]
  totalAdopters: number
  totalRevenue: number
  varianceBand?: number
  adoptionLow?: number
  adoptionHigh?: number
  revenueLow?: number
  revenueHigh?: number
  archetypeStats: {
    name: string
    total: number
    adopted: number
    rate: number
    populationShare: number
    buyReason: string
    rejectReason: string
  }[]
}

const MODEL_COLORS = [
  "hsl(200, 100%, 55%)",
  "hsl(155, 70%, 45%)",
  "hsl(280, 70%, 60%)",
  "hsl(35, 90%, 55%)",
  "hsl(0, 80%, 60%)",
]

// ─── HELPERS ──────────────────────────────────────────────────────────────────

// ─────────────────────────────────────────────────────────────────────────────
// CURRENCY DETECTION — derives symbol from geography. Used by all components.
// ─────────────────────────────────────────────────────────────────────────────
function detectCurrency(geography: string): { symbol: string; code: string; name: string } {
  const g = (geography ?? "").toLowerCase()
  if (g.includes("india") || g.includes("bangalore") || g.includes("bengaluru") ||
      g.includes("mumbai") || g.includes("delhi") || g.includes("chennai") ||
      g.includes("hyderabad") || g.includes("pune") || g.includes("kolkata"))
    return { symbol: "₹", code: "INR", name: "Indian Rupees" }
  if (g.includes("uk") || g.includes("united kingdom") || g.includes("london") ||
      g.includes("britain") || g.includes("england"))
    return { symbol: "£", code: "GBP", name: "British Pounds" }
  if (g.includes("europe") || g.includes("germany") || g.includes("france") ||
      g.includes("spain") || g.includes("italy") || g.includes("netherlands"))
    return { symbol: "€", code: "EUR", name: "Euros" }
  if (g.includes("australia") || g.includes("sydney") || g.includes("melbourne"))
    return { symbol: "A$", code: "AUD", name: "Australian Dollars" }
  if (g.includes("canada") || g.includes("toronto") || g.includes("vancouver"))
    return { symbol: "C$", code: "CAD", name: "Canadian Dollars" }
  if (g.includes("singapore")) return { symbol: "S$", code: "SGD", name: "Singapore Dollars" }
  if (g.includes("japan") || g.includes("tokyo")) return { symbol: "¥", code: "JPY", name: "Japanese Yen" }
  if (g.includes("uae") || g.includes("dubai") || g.includes("abu dhabi"))
    return { symbol: "AED", code: "AED", name: "UAE Dirhams" }
  return { symbol: "$", code: "USD", name: "US Dollars" }
}

// Safe fmt — never crashes on null/undefined/NaN
const fmt = (n: number | null | undefined): string => {
  const safe = Number(n)
  return isNaN(safe) ? "0" : safe.toLocaleString()
}
const pct = (n: number | null | undefined, total: number): number => {
  const safe = Number(n)
  return total > 0 && !isNaN(safe) ? Math.round((safe / total) * 100) : 0
}
// Safe price — coerce null/undefined to 0, prevent .toFixed crash
const safePrice = (p: number | null | undefined): number => {
  const n = Number(p)
  return isNaN(n) ? 0 : n
}

// ─── VERDICT COMPUTATION ──────────────────────────────────────────────────────
// 7-dimension weighted composite score → green/yellow/red verdict
//
// FIXES vs prior version:
// 1. ROI is now real ROI = (revenue - marketing - COGS) / (marketing + COGS)
//    Not just revenue / marketing. COGS rates are model-specific.
// 2. ROI scoring uses logistic curve: 100% ROI → 0.60 score (not 1.0).
//    No more $350/month budget inflating ROI to perfect score.
// 3. Penetration benchmark is model-specific (B2B=8%, SaaS=15%, D2C=18%, FMCG=25%)
// 4. HARD FLOOR rules:
//    - Penetration score < 0.30 → verdict capped at yellow, never green
//    - Trust < 0.25 AND model is B2B or SaaS → verdict capped at yellow

// Model-specific COGS rates (consistent with perceptionParser defaults)
const VERDICT_COGS_RATES: Record<string, number> = {
  SaaS: 0.15, B2B: 0.20, D2C: 0.40, B2C: 0.45,
  Subscription_Box: 0.50, FMCG: 0.55, Restaurant: 0.65,
  Offline_Retail: 0.50, Marketplace: 0.10, Franchise: 0.12,
  B2B2C: 0.25, Luxury: 0.35,
}

// Model-specific penetration benchmarks (realistic market standards)
const PENETRATION_BENCHMARKS: Record<string, number> = {
  B2B: 0.08, SaaS: 0.15, D2C: 0.18, B2C: 0.20,
  Subscription_Box: 0.12, FMCG: 0.25, Restaurant: 0.35,
  Offline_Retail: 0.30, Marketplace: 0.10, Franchise: 0.05,
  B2B2C: 0.15, Luxury: 0.08,
}

function computeVerdict(
  modelResults: SingleModelResult[],
  productSignals: any,
  marketConfig: any,
  config: any
): { score: number; tier: "green" | "yellow" | "red"; label: string; explanation: string; dimensions: { name: string; score: number; weight: number }[]; paybackMonths: number | null; cac: number; realROI: number } {
  // Same agent pool across models — use MAX not SUM to avoid double-counting
  const totalAdopters = Math.max(...modelResults.map(r => Number(r.totalAdopters) || 0))
  const totalRevenue = modelResults.reduce((s, r) => s + (Number(r.totalRevenue) || 0), 0)
  const pop = config.populationSize ?? 1000
  const months = config.simulationMonths ?? 12
  const monthlyBudget = Number(config.monthlyMarketingBudget) || 0
  const totalMarketing = monthlyBudget * months

  // Determine primary model type for COGS rate + penetration benchmark
  const primaryModelType = modelResults[0]?.modelType ?? "B2C"
  const cogsRate = VERDICT_COGS_RATES[primaryModelType] ?? 0.35
  const penetrationBenchmark = PENETRATION_BENCHMARKS[primaryModelType] ?? 0.20

  const penetration = pop > 0 ? totalAdopters / pop : 0
  const totalCOGS = totalRevenue * cogsRate

  // Fixed overhead estimate: marketing ops multiplier (1.2×) + support + infra floor
  // Support/infra floor is proportional to budget — a $100/mo founder has minimal overhead,
  // a $5,000/mo operation has proportionally more. Minimum $50/mo regardless.
  const supportAndInfraMonthly = Math.max(monthlyBudget * 0.30, 50)
  const totalFixedOverhead = (monthlyBudget * 1.2 + supportAndInfraMonthly) * months
  const totalCosts = totalFixedOverhead + totalCOGS

  // Real ROI: (revenue - all costs) / all costs
  const realROI = totalCosts > 0 ? (totalRevenue - totalCosts) / totalCosts : 0

  // ROI scoring: logistic sigmoid curve
  // Inflection at 100% ROI (k=1.8) — calibrated so that:
  //   ROI -100% → ~3%  | ROI 0% → 13%  | ROI 50% → 27%
  //   ROI 100% → 48%   | ROI 200% → 82% | ROI 400% → 95%
  // This ensures a tiny-budget 400% ROI doesn't score 95% on its own —
  // the penetration hard floor (< 0.30 → capped at yellow) handles scale reality.
  const roiScore = Math.min(0.95 / (1 + Math.exp(-1.8 * (realROI - 1.0))), 0.95)

  // Penetration score: relative to model-specific benchmark
  // At benchmark → 0.50 | At 2× benchmark → 1.0 | Below 50% of benchmark → 0.0
  const penetrationScore = Math.min(penetration / (penetrationBenchmark * 2), 1)

  // CAC and payback
  const cac = totalAdopters > 0 ? totalMarketing / totalAdopters : 0
  const effectivePrice = modelResults[0]?.effectivePrice ?? 0
  const grossMarginPerUnit = effectivePrice * (1 - cogsRate)
  const paybackMonths = grossMarginPerUnit > 0 && cac > 0
    ? Math.round(cac / grossMarginPerUnit)
    : null

  const dims = [
    { name: "Market Penetration",    weight: 0.25, score: penetrationScore },
    { name: "ROI Health",             weight: 0.20, score: roiScore },
    { name: "Problem Severity",      weight: 0.15, score: Number(productSignals?.problemSeverity) || 0.5 },
    { name: "Functional Benefit",    weight: 0.15, score: Number(productSignals?.functionalBenefit) || 0.5 },
    { name: "Brand Trust Signal",    weight: 0.10, score: Number(productSignals?.trustSignal) || 0.5 },
    { name: "Price Friction",        weight: 0.10, score: Math.max(0, 1 - (Number(marketConfig?.pricePainWeight) || 2) / 4) },
    { name: "Market Adoption Speed", weight: 0.05, score: Math.min((Number(marketConfig?.adoptionSpeedFactor) || 1) / 1.5, 1) },
  ]

  let composite = dims.reduce((s, d) => s + d.score * d.weight, 0)

  // HARD FLOORS — penetration or trust deficiency overrides composite
  const trustSignal = Number(productSignals?.trustSignal) || 0.5
  const isTrustDependent = ["B2B", "SaaS", "B2B2C"].includes(primaryModelType)
  const hasTrustFloor = isTrustDependent && trustSignal < 0.25
  const hasPenetrationFloor = penetrationScore < 0.30

  let tier: "green" | "yellow" | "red"
  if (composite >= 0.65 && !hasPenetrationFloor && !hasTrustFloor) {
    tier = "green"
  } else if (composite >= 0.45 || (composite >= 0.35 && !hasPenetrationFloor)) {
    tier = "yellow"
  } else {
    tier = "red"
  }

  const score = Math.round(composite * 100)
  const penetrationPct = Math.round(penetration * 100)

  const label = tier === "green"
    ? "🟢 Strong Launch Signal"
    : tier === "yellow"
    ? "🟡 Proceed with Caution"
    : "🔴 Rethink Before Spending"

  // Model-specific benchmark in explanation
  const benchmarkPct = Math.round(penetrationBenchmark * 100)
  const penetrationVsBenchmark = penetration >= penetrationBenchmark
    ? `${penetrationPct}% penetration exceeds the ${benchmarkPct}% benchmark for ${primaryModelType}`
    : `${penetrationPct}% penetration is below the ${benchmarkPct}% typical for ${primaryModelType} launches`

  const floorNote = hasPenetrationFloor
    ? ` Penetration is below the floor needed for a green signal regardless of ROI.`
    : hasTrustFloor
    ? ` Trust signal is critically low for a ${primaryModelType} product — buyers won't commit without credibility.`
    : ""

  const explanation = tier === "green"
    ? `${penetrationVsBenchmark}. Real ROI of ${(realROI).toFixed(2)}× (${Math.round(realROI * 100)}% return on spend after COGS + marketing) confirms the economics work. The fundamentals support moving forward — validate with a small paid experiment before scaling.`
    : tier === "yellow"
    ? `Mixed signals: ${penetrationVsBenchmark}. ${dims.filter(d => d.score < 0.45).map(d => d.name).slice(0, 2).join(" and ") || "Key dimensions"} are holding adoption back.${floorNote} De-risk with cheap experiments before scaling spend.`
    : `Critical risks across multiple dimensions. ${penetrationVsBenchmark}.${floorNote} Spending money before addressing core friction points is likely to burn budget without results.`

  return { score, tier, label, explanation, dimensions: dims, paybackMonths, cac: Math.round(cac), realROI: Math.round(realROI * 100) }
}

// ─── RISK DETECTION ───────────────────────────────────────────────────────────
// Purely deterministic — reads simulation data and flags top 3 risks with numbers

function computeTopRisks(
  modelResults: SingleModelResult[],
  productSignals: any,
  marketConfig: any,
  config: any
): { severity: "red" | "yellow"; title: string; detail: string }[] {
  const risks: { severity: "red" | "yellow"; score: number; title: string; detail: string }[] = []

  const pop = config.populationSize ?? 1000
  const budget = Number(config.monthlyMarketingBudget) || 0
  const months = config.simulationMonths ?? 12
  const totalRevenue = modelResults.reduce((s, r) => s + (Number(r.totalRevenue) || 0), 0)
  const totalAdopters = modelResults.reduce((s, r) => s + (Number(r.totalAdopters) || 0), 0)
  const primaryModel = modelResults[0]
  const effectivePrice = safePrice(primaryModel?.effectivePrice)
  const channelCount = config.primaryChannels?.length ?? 1
  const incomeSegment = config.incomeSegment ?? ""
  const avgMonthlyIncome = incomeSegment === "Budget" ? 500 : incomeSegment === "Middle Class" ? 1500 : incomeSegment === "Upper Middle" ? 4000 : 15000

  // Price-to-income mismatch
  const priceToIncomeRatio = effectivePrice > 0 && avgMonthlyIncome > 0 ? effectivePrice / avgMonthlyIncome : 0
  if (priceToIncomeRatio > 0.12) {
    risks.push({ severity: "red", score: priceToIncomeRatio, title: "Price-to-income mismatch", detail: `₹${effectivePrice > 0 ? Math.round(effectivePrice).toLocaleString() : "derived"}/mo is ~${Math.round(priceToIncomeRatio * 100)}% of your ${incomeSegment} segment's monthly income. Buyers in this segment resist spending more than 5–8%.` })
  }

  // Channel dilution
  if (channelCount > 3) {
    const budgetPerChannel = budget / channelCount
    risks.push({ severity: "yellow", score: channelCount / 10, title: "Channel dilution", detail: `$${budget}/mo split across ${channelCount} channels = $${Math.round(budgetPerChannel)}/channel — below critical mass for any single channel. Concentrated spend on 1–2 channels would reach more qualified buyers.` })
  }

  // B2B sales cycle cash gap
  if (primaryModel?.salesCycleMonths && primaryModel.salesCycleMonths > 3) {
    risks.push({ severity: "yellow", score: primaryModel.salesCycleMonths / 12, title: `${primaryModel.modelType} sales cycle — cash gap`, detail: `${primaryModel.salesCycleMonths}-month sales cycle means no meaningful revenue until month ${primaryModel.salesCycleMonths + 1}. Plan cash runway accordingly.` })
  }

  // Low trust signal
  if ((Number(productSignals?.trustSignal) || 0) < 0.4) {
    risks.push({ severity: "red", score: 1 - (Number(productSignals?.trustSignal) || 0), title: "Low brand trust", detail: `Trust signal is ${Math.round((Number(productSignals?.trustSignal) || 0) * 100)}% — new brand with no credibility signals. Buyers in this market are skeptical of unknown products. Social proof or media coverage is a prerequisite.` })
  }

  // Low adoption
  const penetrationRate = pop > 0 ? (totalAdopters / pop) * 100 : 0
  if (penetrationRate < 10) {
    risks.push({ severity: "red", score: (10 - penetrationRate) / 10, title: "Low market penetration", detail: `${Math.round(penetrationRate)}% penetration is below the 10% early-stage threshold. At this rate, revenue won't sustain operations. The simulation suggests a positioning or channel problem.` })
  }

  // High price pain weight
  if ((Number(marketConfig?.pricePainWeight) || 2) > 2.8) {
    risks.push({ severity: "yellow", score: (Number(marketConfig?.pricePainWeight) || 2) / 4, title: "High price sensitivity in target segment", detail: `Price pain weight ${(Number(marketConfig?.pricePainWeight) || 2).toFixed(1)}/4.0 — this market evaluates price very critically. Every 10% price increase materially reduces conversion. Consider freemium or trial-first pricing.` })
  }

  // Switching cost — summarise, never dump raw currentSolution text
  if (config.currentSolution) {
    const s = (config.currentSolution || "").toLowerCase()
    if (s.includes("sap") || s.includes("salesforce") || s.includes("oracle") || s.includes("enterprise")) {
      risks.push({ severity: "red", score: 0.85, title: "Enterprise incumbent lock-in", detail: "Buyers are using an entrenched enterprise platform. Switching requires procurement sign-off, data migration, and retraining — expect 6–12 months to displace even for buyers who want to switch." })
    } else if (s.includes("free") || s.includes("excel") || s.includes("spreadsheet") || s.includes("google")) {
      risks.push({ severity: "yellow", score: 0.65, title: "Free incumbent — high value hurdle", detail: "Buyers currently pay $0 for their existing solution. Your product must demonstrate 10× value improvement over the free alternative, not just feature parity, to justify switching costs." })
    } else if (s.includes("paid") || s.includes("subscription") || s.includes("premium")) {
      risks.push({ severity: "yellow", score: 0.55, title: "Paid incumbent — competing subscription", detail: "Buyers already have budget committed to a competing paid product. You need to beat the incumbent on ROI before they'll consider switching, and time the pitch near renewal." })
    } else if (!s.includes("manual") && !s.includes("nothing") && !s.includes("none")) {
      // Named incumbent — generic signal
      risks.push({ severity: "yellow", score: 0.50, title: "Existing incumbent to displace", detail: "Buyers have an established solution today. Positioning needs to lead with specific gaps in the incumbent's offering, not general capability claims." })
    }
  }

  return risks.sort((a, b) => b.score - a.score).slice(0, 3).map(r => ({ severity: r.severity, title: r.title, detail: r.detail }))
}

// ─── VERDICT CARD COMPONENT ───────────────────────────────────────────────────

const VerdictCard = ({ modelResults, productSignals, marketConfig, config }: {
  modelResults: SingleModelResult[], productSignals: any, marketConfig: any, config: any
}) => {
  const [expanded, setExpanded] = useState(false)
  const verdict = computeVerdict(modelResults, productSignals, marketConfig, config)
  const risks = computeTopRisks(modelResults, productSignals, marketConfig, config)

  // Strongest signal
  const strongest = verdict.dimensions.reduce((best, d) => d.score * d.weight > best.score * best.weight ? d : best, verdict.dimensions[0])

  const tierColor = verdict.tier === "green" ? "text-accent border-accent/30 bg-accent/5"
    : verdict.tier === "yellow" ? "text-yellow-400 border-yellow-500/30 bg-yellow-500/5"
    : "text-destructive border-destructive/30 bg-destructive/5"
  const barColor = verdict.tier === "green" ? "bg-accent" : verdict.tier === "yellow" ? "bg-yellow-400" : "bg-destructive"

  return (
    <div className={`glass rounded-lg p-5 border ${tierColor} space-y-4`}>
      {/* Verdict header */}
      <div className="flex items-start justify-between gap-4">
        <div className="flex-1">
          <p className="text-xs text-muted-foreground mb-1 uppercase tracking-wide font-medium">Launch Signal</p>
          <p className="font-display text-base font-bold">{verdict.label}</p>
          <p className="text-xs text-muted-foreground mt-2 leading-relaxed">{verdict.explanation}</p>
        </div>
        <div className="text-right shrink-0">
          <p className="font-display text-3xl font-bold">{verdict.score}</p>
          <p className="text-xs text-muted-foreground">/100</p>
        </div>
      </div>

      {/* Key economics summary bar */}
      <div className="grid grid-cols-3 gap-2">
        <div className="bg-muted/10 rounded-lg p-2.5 text-center">
          <p className="text-xs text-muted-foreground">Real ROI</p>
          <p className={`font-display text-sm font-bold ${verdict.realROI > 0 ? "text-accent" : "text-destructive"}`}>
            {verdict.realROI > 0 ? "+" : ""}{(verdict.realROI / 100).toFixed(2)}×
          </p>
          <p className="text-xs text-muted-foreground/60">return on spend</p>
        </div>
        <div className="bg-muted/10 rounded-lg p-2.5 text-center">
          <p className="text-xs text-muted-foreground">CAC</p>
          <p className="font-display text-sm font-bold text-primary">${verdict.cac}</p>
          <p className="text-xs text-muted-foreground/60">per customer</p>
        </div>
        <div className="bg-muted/10 rounded-lg p-2.5 text-center">
          <p className="text-xs text-muted-foreground">Payback</p>
          <p className={`font-display text-sm font-bold ${verdict.paybackMonths && verdict.paybackMonths <= 12 ? "text-accent" : "text-yellow-400"}`}>
            {verdict.paybackMonths ? `${verdict.paybackMonths}mo` : "—"}
          </p>
          <p className="text-xs text-muted-foreground/60">to break even</p>
        </div>
      </div>

      {/* Strongest signal callout */}
      <div className="p-3 bg-muted/10 rounded-lg border border-border/20">
        <p className="text-xs font-medium text-foreground mb-0.5">✦ Strongest Signal</p>
        <p className="text-xs text-muted-foreground">
          <span className="text-foreground font-medium">{strongest.name}</span> ({Math.round(strongest.score * 100)}%) —
          {strongest.name === "Market Penetration" && ` your adoption rate is in the top percentile for this market type.`}
          {strongest.name === "Problem Severity" && ` buyers experience this problem acutely. Distribution is your constraint, not product.`}
          {strongest.name === "Functional Benefit" && ` the product clearly solves a real need. Trust and reach are the remaining barriers.`}
          {strongest.name === "ROI on Marketing" && ` strong revenue return on marketing spend — scale this channel.`}
          {strongest.name === "Brand Trust Signal" && ` trust is unusually high for an early-stage product — use this as a conversion lever.`}
          {strongest.name === "Price Friction" && ` low price friction means buyers don't hesitate on cost — qualify on value instead.`}
          {strongest.name === "Market Adoption Speed" && ` this market moves fast — first-mover timing matters.`}
        </p>
      </div>

      {/* 3 Biggest Risks */}
      {risks.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-medium text-foreground">3 Biggest Risks</p>
          {risks.map((risk, i) => (
            <div key={i} className="flex items-start gap-2 text-xs">
              <span className="shrink-0 mt-0.5">{risk.severity === "red" ? "🔴" : "🟡"}</span>
              <div>
                <span className="font-medium text-foreground">{risk.title}</span>
                <span className="text-muted-foreground"> — {risk.detail}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Expandable dimension breakdown */}
      <button
        onClick={() => setExpanded(e => !e)}
        className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
      >
        {expanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
        {expanded ? "Hide" : "Show"} 7-dimension breakdown
      </button>
      {expanded && (
        <div className="space-y-2 pt-1">
          {verdict.dimensions.map(d => (
            <div key={d.name}>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-muted-foreground">{d.name} <span className="text-muted-foreground/50">(weight: {Math.round(d.weight * 100)}%)</span></span>
                <span className="font-medium">{Math.round(d.score * 100)}<span className="text-muted-foreground/60 text-xs">/100</span></span>
              </div>
              <div className="w-full bg-muted/30 rounded-full h-1">
                <div className={`h-1 rounded-full ${barColor}`} style={{ width: `${d.score * 100}%` }} />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// ─── MINI CHART ───────────────────────────────────────────────────────────────

const MiniChart = ({ data, color, title, suffix }: {
  data: any[]; color: string; title: string; suffix: string
}) => (
  <div className="glass rounded-lg p-5">
    <h3 className="font-display text-sm font-semibold mb-3">{title}</h3>
    <ResponsiveContainer width="100%" height={180}>
      <AreaChart data={data}>
        <defs>
          <linearGradient id={`g-${title.replace(/\W/g, "")}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.3} />
            <stop offset="100%" stopColor={color} stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke="hsl(225, 15%, 14%)" strokeDasharray="3 3" />
        <XAxis dataKey="month" tick={{ fill: "hsl(215, 20%, 55%)", fontSize: 10 }} axisLine={false} tickLine={false} />
        <YAxis tick={{ fill: "hsl(215, 20%, 55%)", fontSize: 10 }} axisLine={false} tickLine={false}
          tickFormatter={(v) => `${v}${suffix}`} />
        <Tooltip contentStyle={{ backgroundColor: "hsl(225, 15%, 10%)", border: "1px solid hsl(225, 15%, 20%)", borderRadius: "8px", fontSize: "11px" }} />
        <Area type="monotone" dataKey="value" stroke={color} strokeWidth={2}
          fill={`url(#g-${title.replace(/\W/g, "")})`} animationDuration={1500} />
      </AreaChart>
    </ResponsiveContainer>
  </div>
)

// ─── BLENDED TOP CHART ────────────────────────────────────────────────────────

const BlendedChart = ({
  modelResults, populationSize, type, geography
}: {
  modelResults: SingleModelResult[]
  populationSize: number
  type: "adoption" | "revenue"
  geography?: string
}) => {
  const sym = detectCurrency(geography ?? "").symbol
  const months = modelResults[0]?.adoptionCurve?.length ?? 0
  const data = Array.from({ length: months }, (_, i) => {
    const point: any = { month: `M${i + 1}` }
    let total = 0
    modelResults.forEach((r) => {
      const curve = type === "adoption" ? r.adoptionCurve : r.revenueCurve
      const raw = curve?.[i] ?? 0
      const prev = curve?.[i - 1] ?? 0
      const val = type === "adoption"
        ? pct(raw, populationSize)
        : i === 0 ? raw : raw - prev
      point[r.label] = val
      total += val
    })
    if (modelResults.length > 1) point["Combined"] = type === "adoption"
      ? Math.round(total / modelResults.length)
      : total
    return point
  })

  return (
    <div className="glass rounded-lg p-5">
      <h3 className="font-display text-sm font-semibold mb-3">
        {type === "adoption" ? "Market Penetration" : "Revenue"} — All Models Combined
      </h3>
      <ResponsiveContainer width="100%" height={200}>
        <LineChart data={data}>
          <CartesianGrid stroke="hsl(225, 15%, 14%)" strokeDasharray="3 3" />
          <XAxis dataKey="month" tick={{ fill: "hsl(215, 20%, 55%)", fontSize: 10 }} axisLine={false} tickLine={false} />
          <YAxis tick={{ fill: "hsl(215, 20%, 55%)", fontSize: 10 }} axisLine={false} tickLine={false}
            tickFormatter={(v) => type === "adoption" ? `${v}%` : (sym + (v / 1000).toFixed(0) + "k")} />
          <Tooltip
            contentStyle={{ backgroundColor: "hsl(225, 15%, 10%)", border: "1px solid hsl(225, 15%, 20%)", borderRadius: "8px", fontSize: "11px" }}
            formatter={(value: any, name: string) => [
              type === "adoption" ? `${value}%` : (sym + Number(value).toLocaleString()), name
            ]}
          />
          <Legend wrapperStyle={{ fontSize: "10px", paddingTop: "8px" }} />
          {modelResults.map((r, idx) => (
            <Line key={r.label} type="monotone" dataKey={r.label}
              stroke={MODEL_COLORS[idx % MODEL_COLORS.length]}
              strokeWidth={1.5} dot={false} strokeDasharray="4 2" animationDuration={1500} />
          ))}
          {modelResults.length > 1 && (
            <Line type="monotone" dataKey="Combined"
              stroke="hsl(200, 100%, 70%)" strokeWidth={2.5} dot={false} animationDuration={1500} />
          )}
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}

// ─── BLENDED UNIT ECONOMICS ───────────────────────────────────────────────────

const BlendedUnitEcon = ({
  modelResults, config
}: {
  modelResults: SingleModelResult[]
  config: any
}) => {
  // Derive currency from config — BlendedUnitEcon is outside SimulationResults scope
  const sym = detectCurrency(config.geography ?? "").symbol
  // CRASH FIX: coerce all revenue values to numbers before any math
  const totalRevenue = modelResults.reduce((s, r) => s + (Number(r.totalRevenue) || 0), 0)
  const months = config.simulationMonths
  const monthlyMarketing = Number(config.monthlyMarketingBudget) || 0

  const modelGrossMargins: Record<string, number> = {
    SaaS: 0.80, B2B: 0.75, Marketplace: 0.85, D2C: 0.45,
    B2C: 0.40, Utility: 0.45, FMCG: 0.35, Luxury: 0.65,
    Health: 0.55, Education: 0.70,
    Restaurant: 0.28, Offline_Retail: 0.38, Subscription_Box: 0.40, Franchise: 0.60, B2B2C: 0.55
  }

  const blendedGrossMarginPct = modelResults.reduce((sum, r) => {
    const rev = Number(r.totalRevenue) || 0
    const weight = totalRevenue > 0 ? rev / totalRevenue : 1 / modelResults.length
    const gm = modelGrossMargins[r.modelType] ?? 0.45
    return sum + (gm * weight)
  }, 0)

  const estimatedGrossProfit = totalRevenue * blendedGrossMarginPct
  const totalMarketingCost = monthlyMarketing * months
  const estimatedNetProfit = estimatedGrossProfit - totalMarketingCost
  const isProfitable = estimatedNetProfit > 0

  return (
    <div className="glass rounded-lg p-5">
      <h3 className="font-display text-sm font-semibold mb-4">Blended Unit Economics</h3>
      <div className="grid grid-cols-4 gap-3 mb-4">
        <div className="bg-muted/20 rounded-lg p-3">
          <p className="text-xs text-muted-foreground">Total Revenue</p>
          <p className="font-display text-sm font-bold text-accent">${fmt(totalRevenue)}</p>
        </div>
        <div className="bg-muted/20 rounded-lg p-3">
          <p className="text-xs text-muted-foreground">Blended Gross Margin</p>
          <p className="font-display text-sm font-bold text-primary">{Math.round(blendedGrossMarginPct * 100)}%</p>
        </div>
        <div className="bg-muted/20 rounded-lg p-3">
          <p className="text-xs text-muted-foreground">Marketing Spend</p>
          <p className="font-display text-sm font-bold text-destructive">${fmt(totalMarketingCost)}</p>
        </div>
        <div className="bg-muted/20 rounded-lg p-3">
          <p className="text-xs text-muted-foreground">Est. Net {isProfitable ? "Profit" : "Loss"}</p>
          <p className={`font-display text-sm font-bold ${isProfitable ? "text-accent" : "text-destructive"}`}>
            {isProfitable ? "+" : "−"}${fmt(Math.abs(Math.round(estimatedNetProfit)))}
          </p>
        </div>
      </div>
      <div className="space-y-2">
        <p className="text-xs font-medium text-foreground">Revenue by Model</p>
        {modelResults.map((r, idx) => {
          const rev = Number(r.totalRevenue) || 0
          const contribution = totalRevenue > 0 ? (rev / totalRevenue) * 100 : 0
          return (
            <div key={r.label}>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-muted-foreground">{r.label}</span>
                <span style={{ color: MODEL_COLORS[idx % MODEL_COLORS.length] }}>
                  ${fmt(rev)} ({Math.round(contribution)}%)
                </span>
              </div>
              <div className="w-full bg-muted/30 rounded-full h-1.5">
                <div className="h-1.5 rounded-full" style={{
                  width: `${contribution}%`,
                  backgroundColor: MODEL_COLORS[idx % MODEL_COLORS.length]
                }} />
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

// ─── PER-MODEL SECTION ────────────────────────────────────────────────────────

const ModelSection = ({
  result, index, totalModels, config, marketConfig, productSignals
}: {
  result: SingleModelResult
  index: number
  totalModels: number
  config: any
  marketConfig: any
  productSignals: any
}) => {
  const color = MODEL_COLORS[index % MODEL_COLORS.length]
  const sym = detectCurrency(config.geography ?? "").symbol
  const [expanded, setExpanded] = useState(true)
  const [showUnitEcon, setShowUnitEcon] = useState(false)
  const [unitEconData, setUnitEconData] = useState<string | null>(null)
  const [loadingUnitEcon, setLoadingUnitEcon] = useState(false)
  const [costConfig, setCostConfig] = useState<CostConfig | null>(null)
  const [loadingCostConfig, setLoadingCostConfig] = useState(false)

  const months = config.simulationMonths
  const populationSize = config.populationSize
  const monthlyMarketing = Number(config.monthlyMarketingBudget) || 0

  // CRASH FIX: always coerce effectivePrice to a safe number
  const effectivePrice = safePrice(result.effectivePrice)

  // CRASH FIX: ensure curves are arrays
  const adoptionCurve: number[] = Array.isArray(result.adoptionCurve) ? result.adoptionCurve : []
  const revenueCurve: number[] = Array.isArray(result.revenueCurve) ? result.revenueCurve : []
  const totalAdopters = Number(result.totalAdopters) || 0
  const totalRevenue = Number(result.totalRevenue) || 0

  // CRASH FIX: ensure archetypeStats is always an array
  const archetypeStats = Array.isArray(result.archetypeStats) ? result.archetypeStats : []

  const penetrationRate = pct(totalAdopters, populationSize)

  const adoptionData = adoptionCurve.map((val, i) => ({
    month: `M${i + 1}`,
    value: pct(val, populationSize),
  }))

  const earlyMonths = Math.floor(months / 3)
  const lateStart = Math.floor((months * 2) / 3)
  const earlyAdopters = adoptionCurve[earlyMonths - 1] ?? 0
  const midAdopters = Math.max(0, (adoptionCurve[lateStart - 1] ?? 0) - earlyAdopters)
  const lateAdopters = Math.max(0, totalAdopters - earlyAdopters - midAdopters)

  const adopterBreakdownData = [
    { segment: "Early", count: earlyAdopters, fill: color },
    { segment: "Mid",   count: midAdopters,   fill: "hsl(155, 70%, 45%)" },
    { segment: "Late",  count: lateAdopters,  fill: "hsl(280, 70%, 60%)" },
  ]

  const activeCostConfig: CostConfig = costConfig ?? {
    cogsRate: 0.30,
    cogsRationale: "Estimating...",
    cogsComponents: "Loading cost analysis...",
    fulfillmentPerUnit: result.modelType === "SaaS" || result.modelType === "B2B" ? 0 : 1.50,
    fulfillmentRationale: "Estimating...",
    requiresColdChain: false,
    coldChainAdditionalCostPerUnit: 0,
    coldChainRationale: "",
    returnRate: result.modelType === "SaaS" || result.modelType === "B2B" ? 0 : 0.05,
    returnRationale: "Estimating...",
    warehouseMonthly: result.modelType === "SaaS" || result.modelType === "B2B" ? 0 : 100,
    warehouseRationale: "Estimating...",
    // Bug 3 fix: support overhead should scale with budget, not be a flat $200.
    // A bootstrapped founder on $100/month total doesn't have $200/month support staff.
    // Scale: $50/mo minimum, up to 30% of monthly marketing budget (capped at $500).
    supportMonthly: Math.max(50, Math.min(monthlyMarketing * 0.30, 500)),
    supportRationale: "Estimating...",
    paymentFeeRate: 0.02,
    paymentFeeLabel: "Payment gateway",
    additionalOverheads: [],
    benchmarkSummary: "Loading..."
  }

  const cogsPerUnit = effectivePrice * activeCostConfig.cogsRate
  const fulfillmentPerUnit = activeCostConfig.fulfillmentPerUnit
  const coldChainPerUnit = activeCostConfig.coldChainAdditionalCostPerUnit || 0
  const returnProvisionPerUnit = effectivePrice * activeCostConfig.returnRate
  const totalVariablePerUnit = cogsPerUnit + fulfillmentPerUnit + coldChainPerUnit + returnProvisionPerUnit
  const grossMarginPerUnit = effectivePrice - totalVariablePerUnit
  const grossMarginPct = effectivePrice > 0 ? (grossMarginPerUnit / effectivePrice) * 100 : 0

  const additionalOverheadMonthly = (activeCostConfig.additionalOverheads ?? []).reduce((s, o) => s + (o.monthlyAmount || 0), 0)
  const fixedMonthlyOverhead = monthlyMarketing + (activeCostConfig.warehouseMonthly || 0) + (activeCostConfig.supportMonthly || 0) + additionalOverheadMonthly

  // ── Use CASH-BASED monthly revenue for P&L chart ─────────────────────────
  // monthlyRevenueCashCurve = actual cash received each month from the engine.
  // This prevents the LTV front-loading illusion where month 1 shows a massive
  // spike (all future LTV booked at once) making break-even appear instant.
  // For subscription models: equals MRR. For non-sub: single transactions only.
  const cashRevCurve: number[] = Array.isArray((result as any).monthlyRevenueCashCurve)
    ? (result as any).monthlyRevenueCashCurve
    : []
  const burnCurve: number[] = Array.isArray((result as any).monthlyBurnCurve)
    ? (result as any).monthlyBurnCurve
    : []

  const unitEconChartData = revenueCurve.map((_, i) => {
    // Use cash revenue if available, fall back to LTV delta only as last resort
    const cashRev = cashRevCurve[i]
    const ltvDelta = i === 0 ? revenueCurve[0] : (revenueCurve[i] ?? 0) - (revenueCurve[i - 1] ?? 0)
    const monthlyRevenue = cashRev !== undefined ? cashRev : ltvDelta

    const monthlyNewAdopters = i === 0
      ? (adoptionCurve[0] ?? 0)
      : (adoptionCurve[i] ?? 0) - (adoptionCurve[i - 1] ?? 0)
    const monthlyCOGS = monthlyNewAdopters * totalVariablePerUnit
    const paymentFees = monthlyRevenue * activeCostConfig.paymentFeeRate
    // Use engine burn curve when it contains real data (marketing + ops + COGS).
    // Guard: burnCurve[i] must be > 0 — a zero means cash params weren't passed
    // to the engine (old server.ts bug), so fall back to locally computed overhead.
    const totalMonthlyCost = (burnCurve[i] !== undefined && burnCurve[i] > 0)
      ? burnCurve[i]
      : fixedMonthlyOverhead + monthlyCOGS + paymentFees
    return {
      month: `M${i + 1}`,
      revenue: Math.round(monthlyRevenue),
      costs: Math.round(totalMonthlyCost),
      profit: Math.round(monthlyRevenue - totalMonthlyCost),
    }
  })

  // totalCosts = sum of monthly costs from chart (each month already includes
  // fixed overhead + variable COGS + payment fees, sourced from engine burn curve
  // or locally computed fixedMonthlyOverhead + monthlyCOGS + paymentFees).
  // This is the correct all-in cost figure for the P&L summary cards.
  const totalCosts = unitEconChartData.reduce((s, d) => s + d.costs, 0)
  const totalProfit = totalRevenue - totalCosts
  const isProfitable = totalProfit > 0

  const fetchUnitEcon = async () => {
    setShowUnitEcon(true)
    let resolvedCostConfig = costConfig

    if (!resolvedCostConfig) {
      setLoadingCostConfig(true)
      try {
        const res = await fetch("http://localhost:3001/api/unit-economics-config", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ config: { ...config, category: result.modelType, price: effectivePrice } })
        })
        const d = await res.json()
        if (d.success && d.costConfig) {
          resolvedCostConfig = d.costConfig
          setCostConfig(d.costConfig)
        }
      } catch (e) {
        console.error("Cost config failed:", e)
      } finally {
        setLoadingCostConfig(false)
      }
    }

    if (!unitEconData && resolvedCostConfig) {
      setLoadingUnitEcon(true)
      const realCogsPerUnit = effectivePrice * resolvedCostConfig.cogsRate
      const realFulfillment = resolvedCostConfig.fulfillmentPerUnit
      const realColdChain = resolvedCostConfig.coldChainAdditionalCostPerUnit || 0
      const realReturnProvision = effectivePrice * resolvedCostConfig.returnRate
      const realTotalVariable = realCogsPerUnit + realFulfillment + realColdChain + realReturnProvision
      const realGrossMargin = effectivePrice - realTotalVariable
      const realGrossMarginPct = effectivePrice > 0 ? ((realGrossMargin / effectivePrice) * 100).toFixed(0) : "0"
      const realAdditionalMonthly = (resolvedCostConfig.additionalOverheads ?? []).reduce((s: number, o: any) => s + (o.monthlyAmount || 0), 0)
      const realFixedMonthly = monthlyMarketing + resolvedCostConfig.warehouseMonthly + resolvedCostConfig.supportMonthly + realAdditionalMonthly

      try {
        const res = await fetch("http://localhost:3001/api/unit-economics", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            config: { ...config, category: result.modelType, price: effectivePrice },
            results: { totalAdopters, totalRevenue, adoptionCurve, revenueCurve },
            marketConfig, productSignals, totalRevenue, totalCosts, totalProfit,
            costConfig: resolvedCostConfig, monthlyMarketingActual: monthlyMarketing,
            cogsBreakdown: `COGS: $${realCogsPerUnit.toFixed(2)}/unit (${(resolvedCostConfig.cogsRate * 100).toFixed(0)}%) | Gross margin: $${realGrossMargin.toFixed(2)} (${realGrossMarginPct}%)`,
            overheadBreakdown: `Marketing: $${monthlyMarketing}/mo | Total fixed: $${realFixedMonthly}/mo`,
          })
        })
        const d = await res.json()
        setUnitEconData(d.analysis)
      } catch {
        setUnitEconData("Unable to generate analysis at this time.")
      } finally {
        setLoadingUnitEcon(false)
      }
    }
  }

  return (
    <div className="rounded-xl border overflow-hidden" style={{ borderColor: color + "30" }}>

      {/* Model header */}
      <div
        className="flex items-center justify-between px-6 py-4 cursor-pointer"
        style={{ background: `linear-gradient(135deg, ${color}12, ${color}05)` }}
        onClick={() => setExpanded(e => !e)}
      >
        <div className="flex items-center gap-3">
          <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: color }} />
          <div>
            <h2 className="font-display text-base font-semibold">{result.label}</h2>
            <p className="text-xs text-muted-foreground">
              {result.pricingStructure || (effectivePrice > 0 ? `$${effectivePrice.toFixed(2)}` : "Price TBD")}
              {" · "}{result.revenueFraming || "Revenue"}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-6">
          <div className="text-right">
            <p className="font-display text-lg font-bold" style={{ color }}>
                {penetrationRate < 1 && penetrationRate > 0 ? penetrationRate.toFixed(1) : Math.round(penetrationRate)}%
              </p>
            <p className="text-xs text-muted-foreground">{result.keyMetricsLabel || "Penetration"}</p>
          </div>
          <div className="text-right">
            <p className="font-display text-lg font-bold text-accent">${fmt(totalRevenue)}</p>
            <p className="text-xs text-muted-foreground">{result.revenueFraming || "Revenue"}</p>
          </div>
          {expanded ? <ChevronUp className="h-4 w-4 text-muted-foreground" /> : <ChevronDown className="h-4 w-4 text-muted-foreground" />}
        </div>
      </div>

      {expanded && (
        <div className="p-6 space-y-6">

          {/* Stat cards — row 1: core metrics */}
          <div className="grid grid-cols-4 gap-4">
            <div className="glass rounded-lg p-5">
              <p className="text-xs text-muted-foreground mb-1">{result.keyMetricsLabel || "Penetration"}</p>
              <p className="font-display text-2xl font-bold" style={{ color }}>
                {penetrationRate < 1 && penetrationRate > 0
                  ? penetrationRate.toFixed(1)
                  : Math.round(penetrationRate)}%
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                of simulated addressable market
                <span className="ml-1 cursor-help" title={`${totalAdopters} of ${populationSize} synthetic personas in your target segment showed buying intent under these conditions.`}>ⓘ</span>
              </p>
            </div>
            <div className="glass rounded-lg p-5">
              {/* For subscription models: show latest MRR from actual tracking curve */}
              {(() => {
                const mrrArr: number[] = Array.isArray((result as any).mrrCurve) ? (result as any).mrrCurve : []
                const latestMRR = mrrArr.length > 0 ? mrrArr[mrrArr.length - 1] : null
                const isSubModel = ["SaaS", "Subscription_Box", "B2B"].includes(result.modelType)
                if (isSubModel && latestMRR !== null && latestMRR > 0) {
                  return (
                    <>
                      <p className="text-xs text-muted-foreground mb-1">MRR (Month {months})</p>
                      <p className="font-display text-2xl font-bold text-accent">${fmt(latestMRR)}</p>
                      <p className="text-xs text-muted-foreground mt-1">
                        <span className="text-foreground/70">${fmt(totalRevenue)}</span> total over {months}mo
                      </p>
                    </>
                  )
                }
                return (
                  <>
                    <p className="text-xs text-muted-foreground mb-1">{result.revenueFraming || "Revenue"}</p>
                    <p className="font-display text-2xl font-bold text-accent">${fmt(totalRevenue)}</p>
                    <p className="text-xs text-muted-foreground mt-1">over {months} months</p>
                  </>
                )
              })()}
            </div>
            <div className="glass rounded-lg p-5">
              <p className="text-xs text-muted-foreground mb-1">Total Costs (est.)</p>
              <p className="font-display text-2xl font-bold text-destructive">${fmt(totalCosts)}</p>
              <p className="text-xs text-muted-foreground mt-1">marketing + ops + COGS</p>
            </div>
            <div className="glass rounded-lg p-5">
              <p className="text-xs text-muted-foreground mb-1">Net {isProfitable ? "Profit" : "Loss"}</p>
              <p className={`font-display text-2xl font-bold ${isProfitable ? "text-accent" : "text-destructive"}`}>
                {isProfitable ? "+" : "−"}${fmt(Math.abs(totalProfit))}
              </p>
              <p className="text-xs text-muted-foreground mt-1">over {months} months</p>
            </div>
          </div>

          {/* Stat cards — row 2: unit economics metrics */}
          {(() => {
            // Compute per-model payback and CAC
            // Bug 2 fix: use config.monthlyMarketingBudget coerced to a proper number,
            // and multiply by months for total marketing spend before dividing by adopters.
            const modelCogsRate = VERDICT_COGS_RATES[result.modelType] ?? 0.35
            const modelGrossMargin = effectivePrice * (1 - modelCogsRate)
            // Ensure monthlyMarketing is the actual dollar amount, never a fraction
            const safeMonthlyMarketing = Number(config.monthlyMarketingBudget) || 0
            const perModelMonthlyBudget = safeMonthlyMarketing / Math.max(totalModels, 1)
            const totalModelMarketing = perModelMonthlyBudget * months
            const modelCAC = totalAdopters > 0 && totalModelMarketing > 0
              ? totalModelMarketing / totalAdopters
              : 0
            const modelPayback = modelGrossMargin > 0 && modelCAC > 0
              ? Math.round(modelCAC / modelGrossMargin)
              : null
            const modelChurn = result.churnRateMonthly ?? 0
            const mrrArr: number[] = Array.isArray((result as any).mrrCurve) ? (result as any).mrrCurve : []
            const latestMRR = mrrArr.length > 0 ? mrrArr[mrrArr.length - 1] : null
            const avgMonthlyRevenue = months > 0 ? Math.round(totalRevenue / months) : 0

            // CAC display: show "< $1" if non-zero but rounds to 0, show "N/A" if truly 0 marketing
            const cacDisplay = safeMonthlyMarketing === 0
              ? "N/A"
              : modelCAC < 1 && modelCAC > 0
              ? "< $1"
              : `$${Math.round(modelCAC)}`

            return (
              <div className="grid grid-cols-4 gap-3">
                <div className="bg-muted/20 rounded-lg p-3">
                  <p className="text-xs text-muted-foreground">CAC</p>
                  <p className="font-display text-base font-bold text-primary">{cacDisplay}</p>
                  <p className="text-xs text-muted-foreground/60">per customer</p>
                </div>
                <div className="bg-muted/20 rounded-lg p-3">
                  <p className="text-xs text-muted-foreground">Payback Period</p>
                  <p className={`font-display text-base font-bold ${modelPayback && modelPayback <= 12 ? "text-accent" : "text-yellow-400"}`}>
                    {modelPayback ? `${modelPayback} mo` : "—"}
                  </p>
                  <p className="text-xs text-muted-foreground/60">at ${effectivePrice.toFixed(0)}/unit</p>
                </div>
                <div className="bg-muted/20 rounded-lg p-3">
                  <p className="text-xs text-muted-foreground">Avg Monthly Rev</p>
                  <p className="font-display text-base font-bold text-accent">${fmt(avgMonthlyRevenue)}</p>
                  <p className="text-xs text-muted-foreground/60">over {months}mo</p>
                </div>
                <div className="bg-muted/20 rounded-lg p-3">
                  <p className="text-xs text-muted-foreground">Monthly Churn</p>
                  <p className={`font-display text-base font-bold ${modelChurn > 0.08 ? "text-destructive" : modelChurn > 0 ? "text-yellow-400" : "text-muted-foreground"}`}>
                    {modelChurn > 0 ? `${(modelChurn * 100).toFixed(1)}%` : "N/A"}
                  </p>
                  <p className="text-xs text-muted-foreground/60">LLM-derived</p>
                </div>
              </div>
            )
          })()}

          {/* LLM-resolved price badge */}
          {effectivePrice > 0 && (
            <div className="flex items-center gap-2 px-3 py-2 bg-muted/10 border border-border/20 rounded-lg">
              <Sparkles className="h-3.5 w-3.5 text-accent/70 shrink-0" />
              <p className="text-xs text-muted-foreground">
                <span className="text-foreground font-medium">AI-derived price:</span>{" "}
                ${effectivePrice.toFixed(2)} per {result.unitEconLabel ?? "unit"} — set by the simulation engine based on your product, model type, and market context.
              </p>
            </div>
          )}

          {/* Charts Row 1 */}
          <div className="grid md:grid-cols-2 gap-4">
            <MiniChart
              data={adoptionData}
              color={color}
              title={`${result.keyMetricsLabel ?? "Penetration"} Curve`}
              suffix="%"
            />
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
              {/* Break-even + crash detection — uses REAL CASH data, not LTV */}
              {(() => {
                const cashArr: number[] = Array.isArray((result as any).cashBalanceCurve)
                  ? (result as any).cashBalanceCurve : []
                const burnArr: number[] = Array.isArray((result as any).monthlyBurnCurve)
                  ? (result as any).monthlyBurnCurve : []
                const cashRevArr: number[] = Array.isArray((result as any).monthlyRevenueCashCurve)
                  ? (result as any).monthlyRevenueCashCurve : []
                const cashCrashMonth: number = (result as any).cashOutMonth ?? -1
                const hasCrash = cashCrashMonth >= 0

                // Real break-even: first month where monthly cash revenue >= monthly burn
                // (the company can sustain itself on revenue alone that month)
                let monthlyBreakEven = -1
                for (let bi = 0; bi < burnArr.length; bi++) {
                  if (cashRevArr[bi] >= burnArr[bi]) {
                    monthlyBreakEven = bi
                    break
                  }
                }

                if (hasCrash) {
                  const deficit = cashArr[cashArr.length - 1] ?? 0
                  return (
                    <div className="mb-2 space-y-0.5">
                      <p className="text-xs text-destructive font-semibold">
                        💥 Cash depleted at month {cashCrashMonth + 1} — marketing stops, growth collapses
                      </p>
                      {monthlyBreakEven >= 0 && monthlyBreakEven < cashCrashMonth ? (
                        <p className="text-xs text-amber-400/80">
                          ⚠ Monthly break-even reached at M{monthlyBreakEven + 1}, but too late — capital ran out first
                        </p>
                      ) : (
                        <p className="text-xs text-destructive/70">
                          ✗ Revenue never covered monthly burn before crash — needs bridge funding
                        </p>
                      )}
                      {deficit < 0 && (
                        <p className="text-xs text-destructive/60">
                          Total deficit at end: ${Math.abs(deficit).toLocaleString()} in the red
                        </p>
                      )}
                    </div>
                  )
                }
                return monthlyBreakEven >= 0 ? (
                  <p className="text-xs text-accent/80 mb-2 font-medium">
                    ✓ Cash break-even at month {monthlyBreakEven + 1} — revenue covers monthly burn from here
                  </p>
                ) : (
                  <p className="text-xs text-destructive/80 mb-2">
                    ✗ Revenue never covers monthly burn within {months} months — operating at a loss throughout
                  </p>
                )
              })()}
              <ResponsiveContainer width="100%" height={160}>
                <LineChart data={unitEconChartData}>
                  <CartesianGrid stroke="hsl(225, 15%, 14%)" strokeDasharray="3 3" />
                  <XAxis dataKey="month" tick={{ fill: "hsl(215, 20%, 55%)", fontSize: 10 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: "hsl(215, 20%, 55%)", fontSize: 10 }} axisLine={false} tickLine={false}
                    tickFormatter={(v) => `$${v}`} />
                  <Tooltip
                    contentStyle={{ backgroundColor: "hsl(225, 15%, 10%)", border: "1px solid hsl(225, 15%, 20%)", borderRadius: "8px", fontSize: "11px" }}
                    formatter={(value: any, name: string) => [`$${Number(value).toLocaleString()}`, name]}
                  />
                  <Legend wrapperStyle={{ fontSize: "10px", paddingTop: "8px" }} />
                  <Line type="monotone" dataKey="revenue" stroke="hsl(155, 70%, 45%)" strokeWidth={2} dot={false} name="Revenue" animationDuration={1500} />
                  <Line type="monotone" dataKey="costs" stroke="hsl(0, 80%, 55%)" strokeWidth={2} dot={false} name="Costs" animationDuration={1500} />
                  <Line type="monotone" dataKey="profit" stroke="hsl(200, 100%, 55%)" strokeWidth={1.5} dot={false} strokeDasharray="4 2" name="Profit/Loss" animationDuration={1500} />
                  {/* Crash marker — vertical line at cash-out month */}
                  {(() => {
                    const cm: number = (result as any).cashOutMonth ?? -1
                    if (cm < 0) return null
                    return <ReferenceLine x={`M${cm + 1}`} stroke="hsl(0, 80%, 55%)" strokeWidth={2} strokeDasharray="6 3" label={{ value: "💥 Cash out", position: "top", fontSize: 9, fill: "hsl(0, 80%, 55%)" }} />
                  })()}
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Charts Row 1b — MRR / Gross Adds / Churn (subscription models only) */}
          {(() => {
            const mrrArr: number[] = Array.isArray((result as any).mrrCurve) ? (result as any).mrrCurve : []
            const grossArr: number[] = Array.isArray((result as any).grossAddsCurve) ? (result as any).grossAddsCurve : []
            const churnArr: number[] = Array.isArray((result as any).churnedCurve) ? (result as any).churnedCurve : []
            const hasChurnData = churnArr.some(v => v > 0)
            const isSubModel = ["SaaS", "Subscription_Box", "B2B"].includes(result.modelType)

            if (!isSubModel || mrrArr.length === 0) return null

            const mrrData = mrrArr.map((v, i) => ({
              month: `M${i + 1}`,
              netMRR: v,
              grossAdds: grossArr[i] ?? 0,
              churned: -(churnArr[i] ?? 0),
            }))

            return (
              <div className="grid md:grid-cols-2 gap-4">
                {/* Net MRR curve */}
                <div className="glass rounded-lg p-5">
                  <h3 className="font-display text-sm font-semibold mb-1">MRR Trajectory</h3>
                  <p className="text-xs text-muted-foreground mb-3">Monthly recurring revenue from active subscribers — this is your actual MRR each month, not a cumulative total</p>
                  <ResponsiveContainer width="100%" height={150}>
                    <BarChart data={mrrData}>
                      <CartesianGrid stroke="hsl(225, 15%, 14%)" strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="month" tick={{ fill: "hsl(215, 20%, 55%)", fontSize: 10 }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fill: "hsl(215, 20%, 55%)", fontSize: 10 }} axisLine={false} tickLine={false}
                        tickFormatter={(v) => `$${v}`} />
                      <Tooltip
                        contentStyle={{ backgroundColor: "hsl(225, 15%, 10%)", border: "1px solid hsl(225, 15%, 20%)", borderRadius: "8px", fontSize: "11px" }}
                        formatter={(value: any) => [`$${Number(value).toLocaleString()}`, "MRR"]}
                      />
                      <Bar dataKey="netMRR" radius={[3, 3, 0, 0]}
                        fill="hsl(155, 70%, 45%)"
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>

                {/* Gross adds vs churned */}
                {hasChurnData && (
                  <div className="glass rounded-lg p-5">
                    <h3 className="font-display text-sm font-semibold mb-1">Gross Adds vs Churn</h3>
                    <p className="text-xs text-muted-foreground mb-3">New customers each month vs customers lost — the gap is net growth</p>
                    <ResponsiveContainer width="100%" height={150}>
                      <BarChart data={mrrData}>
                        <CartesianGrid stroke="hsl(225, 15%, 14%)" strokeDasharray="3 3" vertical={false} />
                        <XAxis dataKey="month" tick={{ fill: "hsl(215, 20%, 55%)", fontSize: 10 }} axisLine={false} tickLine={false} />
                        <YAxis tick={{ fill: "hsl(215, 20%, 55%)", fontSize: 10 }} axisLine={false} tickLine={false} />
                        <Tooltip
                          contentStyle={{ backgroundColor: "hsl(225, 15%, 10%)", border: "1px solid hsl(225, 15%, 20%)", borderRadius: "8px", fontSize: "11px" }}
                          formatter={(value: any, name: string) => [`${Math.abs(Number(value))} customers`, name]}
                        />
                        <Legend wrapperStyle={{ fontSize: "10px", paddingTop: "8px" }} />
                        <Bar dataKey="grossAdds" fill="hsl(155, 70%, 45%)" name="New Customers" radius={[3, 3, 0, 0]} />
                        <Bar dataKey="churned" fill="hsl(0, 80%, 55%)" name="Churned" radius={[3, 3, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>
            )
          })()}
          {/* ── CASH RUNWAY TRACKER ──────────────────────────────────────────── */}
          {(() => {
            const cashArr: number[] = Array.isArray((result as any).cashBalanceCurve)
              ? (result as any).cashBalanceCurve : []
            const burnArr: number[] = Array.isArray((result as any).monthlyBurnCurve)
              ? (result as any).monthlyBurnCurve : []
            const cashRevArr: number[] = Array.isArray((result as any).monthlyRevenueCashCurve)
              ? (result as any).monthlyRevenueCashCurve : []
            const cashOutMonth: number = (result as any).cashOutMonth ?? -1
            const hasCashData = cashArr.length > 0 && (cashArr[0] > 0 || cashArr.some(v => v !== 0))

            if (!hasCashData) return null

            const cashChartData = cashArr.map((bal, i) => ({
              month: `M${i + 1}`,
              balance: bal,
              burn: burnArr[i] ?? 0,
              cashRev: cashRevArr[i] ?? 0,
            }))

            const finalBalance = cashArr[cashArr.length - 1] ?? 0
            const peakBalance = Math.max(...cashArr)
            const isRunningOut = cashOutMonth >= 0
            const totalCashIn = cashRevArr.reduce((s, v) => s + v, 0)
            const totalCashBurn = burnArr.reduce((s, v) => s + v, 0)
            const startingCap = config.totalCapital ?? 0

            return (
              <div className="glass rounded-lg p-5 mt-4">
                <div className="flex items-start justify-between mb-1">
                  <h3 className="font-display text-sm font-semibold">Cash Runway Tracker</h3>
                  <div className="flex gap-4 text-right">
                    <div>
                      <p className="text-xs text-muted-foreground">Start</p>
                      <p className="text-xs font-medium text-foreground">${fmt(startingCap)}</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">End Balance</p>
                      <p className={`text-xs font-medium ${finalBalance >= 0 ? "text-accent" : "text-destructive"}`}>
                        {finalBalance >= 0 ? "+" : ""}{fmt(finalBalance) === "0" ? "$0" : `$${fmt(Math.abs(finalBalance))}`}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Revenue reinvested</p>
                      <p className="text-xs font-medium text-accent">+${fmt(totalCashIn)}</p>
                    </div>
                  </div>
                </div>
                <p className="text-xs text-muted-foreground mb-2">
                  Real cash on hand each month — starting capital + monthly revenue received − burn rate.
                  Revenue is reinvested monthly and extends your runway.
                </p>
                {isRunningOut ? (
                  <div className="mb-2 p-2 rounded border border-destructive/50 bg-destructive/10">
                    <p className="text-xs text-destructive font-bold mb-0.5">
                      💥 BUSINESS CRASHES — Month {cashOutMonth + 1} of {cashArr.length}
                    </p>
                    <p className="text-xs text-destructive/85">
                      Capital fully depleted. Marketing suspended. Reach drops to ~5% of normal (organic only).
                      The chart below shows the company going negative — this is debt/losses territory.
                      Without bridge funding or a sudden revenue spike, operations would cease at month {cashOutMonth + 1}.
                    </p>
                    {finalBalance < 0 && (
                      <p className="text-xs text-destructive font-semibold mt-1">
                        Total deficit by month {cashArr.length}: <span className="font-bold">${Math.abs(finalBalance).toLocaleString()}</span> in the red
                      </p>
                    )}
                    {totalCashIn > 0 && (
                      <p className="text-xs text-muted-foreground/60 mt-0.5">
                        Revenue reinvestment contributed ${totalCashIn.toLocaleString()} — extended runway by ~{Math.max(1, Math.round(totalCashIn / Math.max(totalCashBurn / cashArr.length, 1)))} months vs spending alone.
                      </p>
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-accent/80 mb-2">
                    ✓ Cash positive through all {cashArr.length} months — revenue reinvestment is sustaining operations.
                    Total cash generated: ${totalCashIn.toLocaleString()} reinvested back into the business.
                  </p>
                )}
                <ResponsiveContainer width="100%" height={160}>
                  <AreaChart data={cashChartData}>
                    <defs>
                      <linearGradient id={`cashGrad-${result.modelType}`} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={isRunningOut ? "hsl(0, 72%, 51%)" : "hsl(155, 70%, 45%)"} stopOpacity={0.35} />
                        <stop offset="95%" stopColor={isRunningOut ? "hsl(0, 72%, 51%)" : "hsl(155, 70%, 45%)"} stopOpacity={0} />
                      </linearGradient>
                      {/* Horizontal gradient: green → red at crash point for timeline clarity */}
                      <linearGradient id={`cashLine-${result.modelType}`} x1="0" y1="0" x2="1" y2="0">
                        {isRunningOut && cashOutMonth >= 0 ? (
                          <>
                            <stop offset={`${Math.round((cashOutMonth / Math.max(cashArr.length - 1, 1)) * 100)}%`} stopColor="hsl(155, 70%, 45%)" />
                            <stop offset={`${Math.round((cashOutMonth / Math.max(cashArr.length - 1, 1)) * 100)}%`} stopColor="hsl(0, 72%, 51%)" />
                            <stop offset="100%" stopColor="hsl(0, 72%, 51%)" />
                          </>
                        ) : (
                          <stop offset="100%" stopColor="hsl(155, 70%, 45%)" />
                        )}
                      </linearGradient>
                    </defs>
                    <CartesianGrid stroke="hsl(225, 15%, 14%)" strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="month" tick={{ fill: "hsl(215, 20%, 55%)", fontSize: 10 }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fill: "hsl(215, 20%, 55%)", fontSize: 10 }} axisLine={false} tickLine={false}
                      tickFormatter={(v) => v >= 1000 ? `$${Math.round(v/1000)}k` : `$${v}`} />
                    <Tooltip
                      contentStyle={{ backgroundColor: "hsl(225, 15%, 10%)", border: "1px solid hsl(225, 15%, 20%)", borderRadius: "8px", fontSize: "11px" }}
                      formatter={(value: any, name: string) => [
                        `$${Number(value).toLocaleString()}`,
                        name === "balance" ? "Cash on hand" : name === "burn" ? "Monthly burn" : "Cash revenue in"
                      ]}
                    />
                    {/* Zero line — running out of cash */}
                    <ReferenceLine y={0} stroke="hsl(0, 72%, 51%)" strokeDasharray="4 2" strokeWidth={2}
                      label={{ value: "ZERO", position: "right", fontSize: 8, fill: "hsl(0, 72%, 51%)" }} />
                    {/* Red danger zone shading — the negative crash area below zero */}
                    {isRunningOut && (() => {
                      const minBal = Math.min(...cashChartData.map(d => d.balance))
                      return minBal < 0 ? (
                        <ReferenceArea y1={minBal} y2={0} fill="hsl(0, 72%, 51%)" fillOpacity={0.10} stroke="none" />
                      ) : null
                    })()}
                    <Area type="monotone" dataKey="balance"
                      stroke={`url(#cashLine-${result.modelType})`}
                      strokeWidth={2.5} fill={`url(#cashGrad-${result.modelType})`} dot={false} />
                    {/* Crash vertical marker */}
                    {isRunningOut && cashOutMonth >= 0 && (
                      <ReferenceLine x={`M${cashOutMonth + 1}`} stroke="hsl(0, 72%, 51%)" strokeWidth={2}
                        strokeDasharray="5 3"
                        label={{ value: "💥 CRASH", position: "insideTopRight", fontSize: 9, fill: "hsl(0, 72%, 51%)" }} />
                    )}
                    <Line type="monotone" dataKey="burn" stroke="hsl(0, 72%, 51%)" strokeWidth={1}
                      strokeDasharray="3 3" dot={false} />
                  </AreaChart>
                </ResponsiveContainer>
                <div className="flex gap-4 mt-2 text-xs text-muted-foreground/60">
                  <span className="flex items-center gap-1"><span className="w-3 h-0.5 bg-accent inline-block rounded"></span> Cash balance</span>
                  <span className="flex items-center gap-1"><span className="w-3 h-0.5 bg-destructive inline-block rounded" style={{backgroundImage:'repeating-linear-gradient(90deg,currentColor 0,currentColor 3px,transparent 3px,transparent 6px)'}}></span> Monthly burn</span>
                  <span className="text-muted-foreground/40">Reinvestment keeps cash balance positive longer than spending alone</span>
                </div>
              </div>
            )
          })()}

          <div className="grid md:grid-cols-2 gap-4">
            <div className="glass rounded-lg p-5">
              <h3 className="font-display text-sm font-semibold mb-1">Adopter Breakdown</h3>
              <p className="text-xs text-muted-foreground mb-3">When did customers convert across the simulation</p>
              <ResponsiveContainer width="100%" height={160}>
                <BarChart data={adopterBreakdownData} barSize={40}>
                  <CartesianGrid stroke="hsl(225, 15%, 14%)" strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="segment" tick={{ fill: "hsl(215, 20%, 55%)", fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: "hsl(215, 20%, 55%)", fontSize: 10 }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{ backgroundColor: "hsl(225, 15%, 10%)", border: "1px solid hsl(225, 15%, 20%)", borderRadius: "8px", fontSize: "11px" }}
                    formatter={(value: any) => [`${value} ${result.unitEconLabel ?? "adopters"}`, ""]}
                  />
                  <Bar dataKey="count" radius={[4, 4, 0, 0]} fill={color} />
                </BarChart>
              </ResponsiveContainer>
              <div className="flex justify-between text-xs text-muted-foreground mt-3 px-1">
                <span>Early (M1–M{earlyMonths}): {fmt(earlyAdopters)}</span>
                <span>Mid: {fmt(midAdopters)}</span>
                <span>Late: {fmt(lateAdopters)}</span>
              </div>
            </div>

            {/* Archetype breakdown per model — safe guard on empty array */}
            <div className="glass rounded-lg p-5">
              <h3 className="font-display text-sm font-semibold mb-4">Segment Conversion</h3>
              {archetypeStats.length === 0 ? (
                <p className="text-xs text-muted-foreground">Archetype data not available for this model.</p>
              ) : (
                <div className="space-y-3 overflow-y-auto max-h-48">
                  {archetypeStats.map((arch) => (
                    <div key={arch.name}>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="text-muted-foreground">{arch.name} ({arch.populationShare}%)</span>
                        <span style={{ color }}>{arch.rate}% converted</span>
                      </div>
                      <div className="w-full bg-muted/30 rounded-full h-1.5">
                        <div className="h-1.5 rounded-full transition-all duration-1000"
                          style={{ width: `${Math.min(arch.rate, 100)}%`, backgroundColor: color }} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* LLM summary note for this model */}
          {result.llmSummary && (
            <div className="flex items-start gap-2 bg-muted/10 rounded-lg p-3 border border-border/20">
              <Info className="h-3.5 w-3.5 text-muted-foreground mt-0.5 shrink-0" />
              <p className="text-xs text-muted-foreground leading-relaxed">
                <span className="text-foreground font-medium">Model context: </span>
                {result.llmSummary}
              </p>
            </div>
          )}
        </div>
      )}

      {/* Unit Economics Modal */}
      {showUnitEcon && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <div className="glass rounded-xl p-6 max-w-lg w-full mx-4 space-y-4 border border-border/40 max-h-[85vh] overflow-y-auto">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="font-display text-base font-semibold">Unit Economics — {result.label}</h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {result.pricingStructure} · {result.unitEconLabel}
                </p>
              </div>
              <button onClick={() => setShowUnitEcon(false)} className="text-muted-foreground hover:text-foreground ml-4">
                <X className="h-4 w-4" />
              </button>
            </div>

            {loadingCostConfig && (
              <div className="flex items-center gap-2 text-xs text-muted-foreground bg-muted/10 rounded-lg p-3">
                <div className="h-3 w-3 rounded-full border border-primary border-t-transparent animate-spin" />
                Researching cost structure for {result.modelType}...
              </div>
            )}

            <div className="grid grid-cols-3 gap-3">
              <div className="bg-muted/20 rounded-lg p-3">
                <p className="text-xs text-muted-foreground">Total Revenue</p>
                <p className="font-display text-sm font-bold text-accent">${fmt(totalRevenue)}</p>
              </div>
              <div className="bg-muted/20 rounded-lg p-3">
                <p className="text-xs text-muted-foreground">Total Costs</p>
                <p className="font-display text-sm font-bold text-destructive">${fmt(totalCosts)}</p>
              </div>
              <div className="bg-muted/20 rounded-lg p-3">
                <p className="text-xs text-muted-foreground">Net {isProfitable ? "Profit" : "Loss"}</p>
                <p className={`font-display text-sm font-bold ${isProfitable ? "text-accent" : "text-destructive"}`}>
                  {isProfitable ? "+" : "−"}${fmt(Math.abs(totalProfit))}
                </p>
              </div>
            </div>

            <div className="bg-muted/10 rounded-lg p-4 space-y-2">
              <p className="text-xs font-medium text-foreground mb-2">
                Per-Unit Economics ({result.unitEconLabel ?? "per unit"} at ${effectivePrice.toFixed(2)})
              </p>
              <div className="flex justify-between text-xs">
                <span className="text-muted-foreground">Selling price (AI-derived)</span>
                <span>${effectivePrice.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-muted-foreground">
                  COGS ({(activeCostConfig.cogsRate * 100).toFixed(0)}%)
                  {!loadingCostConfig && costConfig && (
                    <span className="text-muted-foreground/60 ml-1">— {costConfig.cogsRationale}</span>
                  )}
                </span>
                <span className="text-destructive">−${cogsPerUnit.toFixed(2)}</span>
              </div>
              {fulfillmentPerUnit > 0 && (
                <div className="flex justify-between text-xs">
                  <span className="text-muted-foreground">Fulfillment/last-mile</span>
                  <span className="text-destructive">−${fulfillmentPerUnit.toFixed(2)}</span>
                </div>
              )}
              {coldChainPerUnit > 0 && (
                <div className="flex justify-between text-xs">
                  <span className="text-muted-foreground">Cold chain</span>
                  <span className="text-destructive">−${coldChainPerUnit.toFixed(2)}</span>
                </div>
              )}
              {returnProvisionPerUnit > 0 && (
                <div className="flex justify-between text-xs">
                  <span className="text-muted-foreground">Returns ({(activeCostConfig.returnRate * 100).toFixed(0)}%)</span>
                  <span className="text-destructive">−${returnProvisionPerUnit.toFixed(2)}</span>
                </div>
              )}
              <div className="border-t border-border/30 pt-2 flex justify-between text-xs font-medium">
                <span>Gross margin {result.unitEconLabel ?? "per unit"}</span>
                <span className={grossMarginPerUnit > 0 ? "text-accent" : "text-destructive"}>
                  ${grossMarginPerUnit.toFixed(2)} ({grossMarginPct.toFixed(0)}%)
                </span>
              </div>
            </div>

            <div className="bg-muted/10 rounded-lg p-4 space-y-2">
              <p className="text-xs font-medium text-foreground mb-2">Monthly Fixed Overhead</p>
              <div className="flex justify-between text-xs">
                <span className="text-muted-foreground">Marketing spend</span>
                <span>${monthlyMarketing.toLocaleString()}/mo</span>
              </div>
              {activeCostConfig.warehouseMonthly > 0 && (
                <div className="flex justify-between text-xs">
                  <span className="text-muted-foreground">Warehousing/storage</span>
                  <span>${activeCostConfig.warehouseMonthly}/mo</span>
                </div>
              )}
              {activeCostConfig.supportMonthly > 0 && (
                <div className="flex justify-between text-xs">
                  <span className="text-muted-foreground">Customer support</span>
                  <span>${activeCostConfig.supportMonthly}/mo</span>
                </div>
              )}
              {(activeCostConfig.additionalOverheads ?? []).map((o, i) => (
                <div key={i} className="flex justify-between text-xs">
                  <span className="text-muted-foreground">{o.label}</span>
                  <span>${o.monthlyAmount}/mo</span>
                </div>
              ))}
              <div className="border-t border-border/30 pt-2 flex justify-between text-xs font-medium">
                <span>Total fixed monthly overhead</span>
                <span className="text-destructive">${fixedMonthlyOverhead.toLocaleString()}/mo</span>
              </div>
            </div>

            {costConfig && (
              <div className="flex items-start gap-2 bg-muted/10 rounded-lg p-3 border border-border/20">
                <Info className="h-3.5 w-3.5 text-muted-foreground mt-0.5 shrink-0" />
                <p className="text-xs text-muted-foreground leading-relaxed">
                  <span className="text-foreground font-medium">Benchmark basis: </span>
                  {costConfig.benchmarkSummary} Figures are directional estimates — actual costs vary by supplier, volume, and negotiated terms.
                </p>
              </div>
            )}

            <div className="space-y-2">
              <p className="text-xs font-medium text-foreground">AI Analysis</p>
              {loadingUnitEcon ? (
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <div className="h-3 w-3 rounded-full border border-primary border-t-transparent animate-spin" />
                  Generating analysis...
                </div>
              ) : unitEconData ? (
                <p className="text-xs text-muted-foreground leading-relaxed">{unitEconData}</p>
              ) : loadingCostConfig ? (
                <p className="text-xs text-muted-foreground">Waiting for cost research to complete...</p>
              ) : null}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// ─── MAIN COMPONENT ───────────────────────────────────────────────────────────

const SimulationResults = () => {
  const location = useLocation()
  const navigate = useNavigate()
  const {
    results,
    multiModelResults,
    marketConfig,
    productSignals,
    config,
    strategicSummary,
    modelAnalysis,
    resolvedChannels,
    resolvedPrice,
  } = location.state || {}

  if (!results) {
    return (
      <div className="flex flex-col items-center justify-center h-96 space-y-4">
        <p className="text-muted-foreground">No simulation results found.</p>
        <Button onClick={() => navigate("/create-simulation")}>Run a Simulation</Button>
      </div>
    )
  }

  const months = config.simulationMonths
  const populationSize = config.populationSize
  const monthlyMarketingActual = Number(config.monthlyMarketingBudget) || 0

  // Currency — derived from geography, overridden by server if provided
  const _resolvedCurrency = (location.state as any)?.resolvedCurrency
  const sym = _resolvedCurrency?.symbol ?? detectCurrency(config.geography ?? "").symbol

  // Resolve model results — multi-model or single wrapped consistently
  // CRASH FIX: effectivePrice in single-model fallback — use resolvedPrice or 0, never config.price (removed)
  const modelResults: SingleModelResult[] = multiModelResults && multiModelResults.length > 0
    ? multiModelResults.map((r: any) => ({
        ...r,
        totalRevenue: Number(r.totalRevenue) || 0,
        totalAdopters: Number(r.totalAdopters) || 0,
        effectivePrice: safePrice(r.effectivePrice ?? resolvedPrice),
        archetypeStats: Array.isArray(r.archetypeStats) ? r.archetypeStats : [],
        adoptionCurve: Array.isArray(r.adoptionCurve) ? r.adoptionCurve : [],
        revenueCurve: Array.isArray(r.revenueCurve) ? r.revenueCurve : [],
      }))
    : [{
        modelType: config.category ?? "B2C",
        label: config.category ?? "Primary",
        keyMetricsLabel: "Market Penetration",
        revenueFraming: "Total Revenue",
        unitEconLabel: "per sale",
        pricingStructure: resolvedPrice ? `$${safePrice(resolvedPrice).toFixed(2)}` : "AI-derived",
        llmSummary: "",
        churnRateMonthly: 0,
        salesCycleMonths: 1,
        revenueMultiplier: 1,
        effectivePrice: safePrice(resolvedPrice ?? results.effectivePrice),
        adoptionCurve: Array.isArray(results.adoptionCurve) ? results.adoptionCurve : [],
        revenueCurve: Array.isArray(results.revenueCurve) ? results.revenueCurve : [],
        totalAdopters: Number(results.totalAdopters) || 0,
        totalRevenue: Number(results.totalRevenue) || 0,
        archetypeStats: Array.isArray(results.archetypeStats) ? results.archetypeStats : [],
        ...results,
      }]

  const isMultiModel = modelResults.length > 1

  const totalRevenueAll = modelResults.reduce((s, r) => s + (Number(r.totalRevenue) || 0), 0)
  const avgPenetration = Math.round(
    modelResults.reduce((s, r) => s + pct(r.totalAdopters, populationSize), 0) / modelResults.length
  )
  const totalMarketingCost = monthlyMarketingActual * months
  const bestModel = modelResults.reduce((best, r) =>
    (Number(r.totalRevenue) || 0) > (Number(best.totalRevenue) || 0) ? r : best,
    modelResults[0]
  )

  const parseSummary = (text: string) => {
    if (!text) return null
    const sections = text.split(/\n\n+/).filter(s => s.trim())
    return sections.map((section, i) => {
      const colonIdx = section.indexOf(":")
      if (colonIdx > -1 && colonIdx < 50) {
        return { header: section.substring(0, colonIdx).trim(), body: section.substring(colonIdx + 1).trim(), key: i }
      }
      return { header: null, body: section.trim(), key: i }
    })
  }

  const summaryParts = parseSummary(strategicSummary)

  // Channels display
  const channelDisplay = resolvedChannels?.join(" + ") ?? config.primaryChannel ?? "Social Media"

  return (
    <div className="space-y-6 animate-fade-up">

      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold">Simulation Results</h1>
          <p className="text-sm text-muted-foreground mt-1">
            {config.productName} — {populationSize.toLocaleString()} agents, {months} months
            {isMultiModel && ` · ${modelResults.length} business models`}
            {" · "}{channelDisplay}
          </p>
        </div>
        <Button variant="outline" onClick={() => navigate("/create-simulation")} className="border-border/60">
          <ArrowLeft className="mr-2 h-4 w-4" /> New Simulation
        </Button>
      </div>

      {/* Model analysis narrative — shown if LLM produced one */}
      {modelAnalysis?.analysisNarrative && (
        <div className="flex items-start gap-2 p-4 bg-accent/8 border border-accent/20 rounded-lg">
          <Sparkles className="h-3.5 w-3.5 text-accent/70 mt-0.5 shrink-0" />
          <div>
            <p className="text-xs font-medium text-accent mb-1">Model Analysis</p>
            <p className="text-xs text-muted-foreground leading-relaxed">{modelAnalysis.analysisNarrative}</p>
          </div>
        </div>
      )}

      {/* ── VERDICT CARD — leads the results ─────────────────────────────── */}
      <VerdictCard
        modelResults={modelResults}
        productSignals={productSignals}
        marketConfig={marketConfig}
        config={config}
      />

      {/* Top stat cards — with adoption and revenue ranges */}
      <div className="grid grid-cols-4 gap-4">
        <div className="glass rounded-lg p-5">
          <p className="text-xs text-muted-foreground mb-1">
            {isMultiModel ? "Avg. Market Penetration" : modelResults[0].keyMetricsLabel}
          </p>
          <p className="font-display text-2xl font-bold text-primary">{avgPenetration}%</p>
          <p className="text-xs text-muted-foreground mt-1">of simulated addressable market</p>
          {/* Range */}
          {(() => {
            const r0 = modelResults[0]
            const band = r0.varianceBand ?? 0.20
            const low = r0.adoptionLow ?? Math.round(r0.totalAdopters * (1 - band * 0.85))
            const high = r0.adoptionHigh ?? Math.round(r0.totalAdopters * (1 + band))
            const lowPct = populationSize > 0 ? Math.round((low / populationSize) * 100) : 0
            const highPct = populationSize > 0 ? Math.round((high / populationSize) * 100) : 0
            return <p className="text-xs text-muted-foreground/60 mt-1">Range: {lowPct}%–{highPct}%</p>
          })()}
        </div>
        <div className="glass rounded-lg p-5">
          <p className="text-xs text-muted-foreground mb-1">
            {isMultiModel ? "Total Revenue — All Models" : modelResults[0].revenueFraming}
          </p>
          <p className="font-display text-2xl font-bold text-accent">${fmt(totalRevenueAll)}</p>
          <p className="text-xs text-muted-foreground mt-1">over {months} months</p>
          {/* Revenue range */}
          {(() => {
            const r0 = modelResults[0]
            const band = r0.varianceBand ?? 0.20
            const low = r0.revenueLow ?? Math.round(totalRevenueAll * (1 - band * 0.85))
            const high = r0.revenueHigh ?? Math.round(totalRevenueAll * (1 + band))
            return <p className="text-xs text-muted-foreground/60 mt-1">Range: ${fmt(low)}–${fmt(high)}</p>
          })()}
        </div>
        <div className="glass rounded-lg p-5">
          <p className="text-xs text-muted-foreground mb-1">Marketing Spend</p>
          <p className="font-display text-2xl font-bold text-destructive">${fmt(totalMarketingCost)}</p>
          <p className="text-xs text-muted-foreground mt-1">${monthlyMarketingActual}/mo × {months} months</p>
        </div>
        <div className="glass rounded-lg p-5">
          <p className="text-xs text-muted-foreground mb-1">
            {isMultiModel ? "Best Performing Model" : "Simulation Duration"}
          </p>
          <p className="font-display text-2xl font-bold">
            {isMultiModel ? bestModel.label : `${months} mo`}
          </p>
          <p className="text-xs text-muted-foreground mt-1">
            {isMultiModel ? `$${fmt(bestModel.totalRevenue)} revenue` : `${populationSize.toLocaleString()} synthetic agents`}
          </p>
        </div>
      </div>

      {/* Blended charts */}
      <div className="grid md:grid-cols-2 gap-4">
        <BlendedChart modelResults={modelResults} populationSize={populationSize} type="adoption" geography={config.geography} />
        <BlendedChart modelResults={modelResults} populationSize={populationSize} type="revenue" geography={config.geography} />
      </div>

      {/* Blended unit economics */}
      <BlendedUnitEcon modelResults={modelResults} config={config} />

      {/* AI Product Perception */}
      {productSignals && (
        <div className="glass rounded-lg p-5">
          <h3 className="font-display text-sm font-semibold mb-4">AI Product Perception</h3>
          <div className="space-y-3">
            {[
              { label: "Functional Benefit", value: productSignals.functionalBenefit, good: productSignals.functionalBenefit > 0.5 },
              { label: "Status Signal",      value: productSignals.statusSignal,      good: productSignals.statusSignal > 0.4 },
              { label: "Trust Signal",       value: productSignals.trustSignal,       good: productSignals.trustSignal > 0.5 },
              { label: "Novelty Level",      value: productSignals.noveltyLevel,      good: productSignals.noveltyLevel > 0.4 },
              { label: "Problem Severity",   value: productSignals.problemSeverity,   good: productSignals.problemSeverity > 0.5 },
            ].map((item) => (
              <div key={item.label}>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-muted-foreground flex items-center gap-1">
                    {item.label}
                    {item.good
                      ? <TrendingUp className="h-3 w-3 text-accent" />
                      : <TrendingDown className="h-3 w-3 text-destructive" />}
                  </span>
                  <span>{Math.round((Number(item.value) || 0) * 100)}%</span>
                </div>
                <div className="w-full bg-muted/30 rounded-full h-1.5">
                  <div
                    className={`h-1.5 rounded-full transition-all duration-1000 ${item.good ? "bg-primary" : "bg-destructive/70"}`}
                    style={{ width: `${(Number(item.value) || 0) * 100}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Per-model sections */}
      {isMultiModel && (
        <h2 className="font-display text-base font-semibold">Per-Model Breakdown</h2>
      )}
      <div className="space-y-4">
        {modelResults.map((result, idx) => (
          <ModelSection
            key={result.modelType + idx}
            result={result}
            index={idx}
            totalModels={modelResults.length}
            config={config}
            marketConfig={marketConfig}
            productSignals={productSignals}
          />
        ))}
      </div>

      {/* Strategic Analysis */}
      <div className="glass rounded-lg p-6">
        <div className="flex items-center gap-2 mb-2">
          <Sparkles className="h-4 w-4 text-secondary" />
          <h3 className="font-display text-sm font-semibold">Strategic Analysis</h3>
          <span className="text-xs text-muted-foreground ml-auto">AI-generated analysis based on your simulation</span>
        </div>
        <p className="text-xs text-muted-foreground/60 italic mb-4">
          This analysis is directional — use it to identify risks to investigate and hypotheses to test, not to forecast exact revenue or adoption.
        </p>
        <div className="overflow-y-auto max-h-96 pr-2 space-y-4 text-xs text-muted-foreground leading-relaxed scrollbar-thin">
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
                <span className="text-accent font-medium">{avgPenetration}% penetration</span> within the simulated addressable market across {modelResults.length} business model{modelResults.length > 1 ? "s" : ""} in {config.geography || "your target market"}.
              </p>
              <p>
                Total projected revenue: <span className="text-accent font-medium">${fmt(totalRevenueAll)}</span> over {months} months
                {(() => {
                  const r0 = modelResults[0]
                  const band = r0.varianceBand ?? 0.20
                  const low = r0.revenueLow ?? Math.round(totalRevenueAll * (1 - band * 0.85))
                  const high = r0.revenueHigh ?? Math.round(totalRevenueAll * (1 + band))
                  return ` (directional range: $${fmt(low)}–$${fmt(high)})`
                })()}.
                {isMultiModel && ` Best performing: ${bestModel.label} at $${fmt(bestModel.totalRevenue)}.`}
              </p>
            </>
          )}
        </div>
      </div>

    </div>
  )
}

export default SimulationResults