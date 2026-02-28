import { NextRequest, NextResponse } from "next/server"
import { inferMarketConfig } from "@/lib/marketConfigInferrer"
import { parseProductDescription } from "@/lib/perceptionParser"
import { generateAgents } from "@/lib/personaGenerator"
import { runSimulation } from "@/lib/simulationEngine"
import { UserSimConfig } from "@/lib/marketSegmentConfig"

function deriveMarketingReach(config: UserSimConfig): number {
  const budgetScore = Math.min(config.monthlyMarketingBudget / 10000, 1)
  const channelBoost: Record<string, number> = {
    "Social Media": 0.7,
    "Influencer": 0.65,
    "Paid Ads": 0.8,
    "Retail": 0.5,
    "Word of Mouth": 0.4
  }
  const channel = channelBoost[config.primaryChannel] ?? 0.5
  return Math.min(budgetScore * 0.5 + channel * 0.5, 1)
}

// Damp overly generous product signals so generic products don't look "perfect"
function calibrateProductSignals(
  config: UserSimConfig,
  signals: Awaited<ReturnType<typeof parseProductDescription>>
) {
  const awareness = config.brandAwarenessLevel
  const awarenessFactor =
    awareness === "High" ? 1 : awareness === "Medium" ? 0.85 : 0.7

  const lowerCategory = config.category.toLowerCase()
  const isEverydayUtility =
    lowerCategory.includes("utility") ||
    lowerCategory.includes("tool") ||
    lowerCategory.includes("productivity")

  // Functional benefit: keep reasonable ceiling and tie to awareness
  const functionalCap = isEverydayUtility ? 0.8 : 0.7
  const functionalBenefit = Math.min(
    signals.functionalBenefit * awarenessFactor,
    functionalCap
  )

  // Problem severity: many consumer problems are "nice to solve", not existential
  const severityBaseCap =
    lowerCategory.includes("health") || lowerCategory.includes("finance")
      ? 0.85
      : 0.65
  const problemSeverity = Math.min(
    signals.problemSeverity * awarenessFactor,
    severityBaseCap
  )

  return {
    ...signals,
    functionalBenefit,
    problemSeverity
  }
}

export async function POST(req: NextRequest) {
  try {
    const config: UserSimConfig = await req.json()

    const [marketConfig, rawProductSignals] = await Promise.all([
      inferMarketConfig(config),
      parseProductDescription(
        config.productName,
        config.productDescription,
        config.category,
        config.brandAwarenessLevel
      )
    ])

    const productSignals = calibrateProductSignals(config, rawProductSignals)

    const agents = generateAgents(config.populationSize, marketConfig)

    const results = runSimulation({
      agents,
      price: config.price,
      marketingReach: deriveMarketingReach(config),
      months: config.simulationMonths,
      product: productSignals
    })

    return NextResponse.json({ success: true, results, marketConfig, productSignals })
  } catch (err) {
    console.error(err)
    return NextResponse.json({ success: false, error: "Simulation failed" }, { status: 500 })
  }
}
```

---

**Last step — add your HF token to `.env.local`:**
```
HF_API_TOKEN=hf_xxxxxxxxxxxxxxxx