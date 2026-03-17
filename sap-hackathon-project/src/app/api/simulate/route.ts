import { NextRequest, NextResponse } from "next/server"
import { inferMarketConfig } from "@/lib/marketConfigInferrer"
import { parseProductDescription } from "@/lib/perceptionParser"
import { generateAgents } from "@/lib/personaGenerator"
import { runSimulation, runMultiModelSimulation } from "@/lib/simulationEngine" // BUG 5 FIX: added runMultiModelSimulation
import { analyzeBusinessModels, inferBusinessModelDetails } from "@/lib/Businessmodelinferrer"
import { generateArchetypesForModel } from "@/lib/archetypeEngine"
import { researchMarketingBenchmarks } from "@/lib/marketingBenchmarker"
import { UserSimConfig, BusinessModelDetail, BusinessModelType, ArchetypeAnalysis } from "@/lib/marketSegmentConfig"

// ─────────────────────────────────────────────────────────────────────────────
// MARKETING REACH — multi-channel aware, cold-start ceiling
// ─────────────────────────────────────────────────────────────────────────────

// BUG 3 FIX: Replaced old naive reach function (ceilings were 0.08/0.12/0.22/0.35 — 5-10x too optimistic).
// Now matches server.ts exactly: budget-reachable universe cap + proper cold-start ceilings (0.015/0.035/0.07/0.15).
function deriveMarketingReach(config: UserSimConfig, benchmarks: any): number {
  const monthlyBudget = Number(config.monthlyMarketingBudget)
  const months = config.simulationMonths ?? 12
  const popSize = config.populationSize

  const sanitizedReachPerDollar = Math.min(Math.max(benchmarks.monthlyReachPerDollar, 1), 60)

  const rawMonthlyReach = (monthlyBudget * sanitizedReachPerDollar) / popSize
  const awarenessAdjusted = rawMonthlyReach * Math.min(benchmarks.brandAwarenessMultiplier, 1.0)
  const withOrganic = awarenessAdjusted * Math.min(benchmarks.organicReachMultiplier, 1.3)
  const channelAdjusted = withOrganic * (Math.min(benchmarks.channelResponseRate, 0.08) / 0.05)

  const coldStartCeiling = config.brandAwarenessLevel === "None" ? 0.015
    : config.brandAwarenessLevel === "Low" ? 0.035
    : config.brandAwarenessLevel === "Medium" ? 0.07
    : 0.15

  const channelCount = config.primaryChannels?.length ?? 1
  const concentrationPenalty = channelCount > 2 ? Math.pow(1 - 0.12, channelCount - 2) : 1.0
  const concentrationAdjusted = channelAdjusted * concentrationPenalty

  const isMultiChannel = channelCount > 1
  const multiBoost = (isMultiChannel && channelCount <= 2) ? 1.20 : 1.0
  const finalCeiling = (isMultiChannel && channelCount <= 2)
    ? Math.min(coldStartCeiling * 1.25, 0.20)
    : coldStartCeiling

  const preBudgetReach = Math.min(Math.max(concentrationAdjusted * multiBoost, 0.003), finalCeiling)

  const totalBudget = monthlyBudget * months
  const awarenessMultiplier = Math.min(benchmarks.brandAwarenessMultiplier, 1.0)
  const rawMaxReachable = totalBudget * sanitizedReachPerDollar * awarenessMultiplier
  const uniqueMaxReachable = rawMaxReachable / 3
  const budgetLifetimeCap = Math.min(uniqueMaxReachable / popSize, 0.95)

  const budgetImpliedMonthlyReach = months > 0
    ? 1 - Math.pow(Math.max(1 - budgetLifetimeCap, 0.0001), 1 / months)
    : preBudgetReach

  return Math.min(
    Math.max(Math.min(preBudgetReach, budgetImpliedMonthlyReach), 0.003),
    finalCeiling
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// PRODUCT SIGNAL CALIBRATION
// ─────────────────────────────────────────────────────────────────────────────

function calibrateProductSignals(
  config: UserSimConfig,
  signals: Awaited<ReturnType<typeof parseProductDescription>>
) {
  const awareness = config.brandAwarenessLevel
  const awarenessFactor =
    awareness === "High" || awareness === "Established" ? 1
    : awareness === "Medium" ? 0.85
    : 0.7

  const lowerCategory = config.category.toLowerCase()
  const isEverydayUtility = lowerCategory.includes("utility") || lowerCategory.includes("tool") || lowerCategory.includes("productivity")

  const functionalCap = isEverydayUtility ? 0.8 : 0.7
  const functionalBenefit = Math.min(signals.functionalBenefit * awarenessFactor, functionalCap)

  const severityBaseCap = lowerCategory.includes("health") || lowerCategory.includes("finance") ? 0.85 : 0.65
  const problemSeverity = Math.min(signals.problemSeverity * awarenessFactor, severityBaseCap)

  return { ...signals, functionalBenefit, problemSeverity }
}

// ─────────────────────────────────────────────────────────────────────────────
// FALLBACK ARCHETYPES
// ─────────────────────────────────────────────────────────────────────────────

function getFallbackArchetype(): ArchetypeAnalysis {
  return {
    archetypes: [
      { name: "Early Enthusiast", description: "Problem-aware buyer who acts quickly", populationShare: 0.10, baseBuyProbability: 0.22, buyReason: "Excited by solving the problem, has budget", rejectReason: "May churn if product disappoints", socialMultiplier: 1.5, priceElasticity: 0.8 },
      { name: "Pragmatic Buyer", description: "Buys only if it clearly solves their problem", populationShare: 0.25, baseBuyProbability: 0.14, buyReason: "Good value if price is justified", rejectReason: "Needs social proof first", socialMultiplier: 1.2, priceElasticity: 1.2 },
      { name: "Social Follower", description: "Waits for peers to adopt first", populationShare: 0.30, baseBuyProbability: 0.08, buyReason: "Friends are using and recommending it", rejectReason: "No social proof yet", socialMultiplier: 1.9, priceElasticity: 1.0 },
      { name: "Cautious Skeptic", description: "Distrusts new brands, needs evidence", populationShare: 0.25, baseBuyProbability: 0.04, buyReason: "Strong reviews over time build trust", rejectReason: "Unknown brand is a hard no", socialMultiplier: 1.1, priceElasticity: 1.8 },
      { name: "Price Avoider", description: "Seeks free or cheaper alternatives", populationShare: 0.10, baseBuyProbability: 0.02, buyReason: "No cheaper alternative exists", rejectReason: "Will always find cheaper option", socialMultiplier: 0.9, priceElasticity: 2.8 }
    ],
    dominantBarrier: "High price vs alternatives and low brand trust",
    dominantDriver: "Functional value and peer adoption",
    overallSentiment: "mixed"
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// POST handler
// ─────────────────────────────────────────────────────────────────────────────

export async function POST(req: NextRequest) {
  try {
    const config: UserSimConfig = await req.json()

    // Normalize channels
    if (!config.primaryChannels && config.primaryChannel) {
      config.primaryChannels = [config.primaryChannel]
    } else if (!config.primaryChannels) {
      config.primaryChannels = ["Social Media"]
    }

    const selectedModelTypes: BusinessModelType[] = Array.isArray(config.businessModels)
      ? config.businessModels as unknown as BusinessModelType[]
      : []

    // ── STAGE 1: ANALYZE BUSINESS MODELS ───────────────────────────────────
    const modelAnalysis = selectedModelTypes.length > 0
      ? await analyzeBusinessModels(
          selectedModelTypes,
          config.businessModelDescription ?? "",
          config.productName,
          config.productDescription,
          config.category,
          config.geography,
          config.incomeSegment
        )
      : {
          confirmedModels: [] as BusinessModelType[],
          modelInteractions: "No models selected",
          requiresAgeTargeting: false,
          ageTargetingModels: [],
          ageTargetingReason: undefined,
          perModelPriceHints: {},
          analysisNarrative: "Generic simulation."
        }

    // AGE CHECK: if needed and not provided, return early for frontend to ask
    if (modelAnalysis.requiresAgeTargeting && !config.ageRange && !config.resolvedAgeRange) {
      return NextResponse.json({
        success: false,
        needsAgeRange: true,
        ageTargetingModels: modelAnalysis.ageTargetingModels,
        ageTargetingReason: modelAnalysis.ageTargetingReason,
        modelAnalysis,
        message: "This simulation requires age range input for accurate results."
      })
    }

    if (modelAnalysis.requiresAgeTargeting && (config.ageRange || config.resolvedAgeRange)) {
      config.resolvedAgeRange = config.ageRange || config.resolvedAgeRange
    }

    // ── STEP 1: Market config, product signals, marketing benchmarks ─────────
    const [marketConfig, rawProductSignals, marketingBenchmarks] = await Promise.all([
      inferMarketConfig(config),
      parseProductDescription(
        config.productName,
        config.productDescription,
        config.category,
        config.brandAwarenessLevel
      ),
      researchMarketingBenchmarks(config)
    ])

    const productSignals = calibrateProductSignals(config, rawProductSignals)

    // ── STEP 2: Infer business model details with LLM price hints ───────────
    let businessModelDetails: BusinessModelDetail[] = []
    const confirmedModels = modelAnalysis.confirmedModels.length > 0
      ? modelAnalysis.confirmedModels
      : selectedModelTypes

    if (confirmedModels.length > 0) {
      businessModelDetails = await inferBusinessModelDetails(
        confirmedModels,
        config.businessModelDescription ?? "",
        config.productName,
        config.productDescription,
        modelAnalysis.perModelPriceHints,
        config.geography,
        config.incomeSegment,
        config.resolvedAgeRange || config.ageRange
      )
      config.businessModels = businessModelDetails as any
    }

    const representativePrice = businessModelDetails[0]?.pricePerUnit ?? config.price ?? 50
    config.price = representativePrice

    // ── STEP 3: Per-model archetypes (all models) — BUG 5 FIX ─────────────────
    // Previously: only generated archetypes for businessModelDetails[0], ran runSimulation (1 model).
    // Fixed: loop ALL businessModelDetails, generate per-model archetype arrays, call runMultiModelSimulation.
    const perModelArchetypes: ArchetypeAnalysis[] = []

    if (businessModelDetails.length > 0) {
      const archetypePromises = businessModelDetails.map(bm => {
        const modelConfig = { ...config }
        if (bm.requiresAgeTargeting && bm.targetAgeRange) {
          modelConfig.resolvedAgeRange = bm.targetAgeRange
        }
        return generateArchetypesForModel(modelConfig, marketConfig, productSignals, bm)
          .then(result => (!result?.archetypes || result.archetypes.length === 0) ? getFallbackArchetype() : result)
      })
      perModelArchetypes.push(...await Promise.all(archetypePromises))
    } else {
      const result = await generateArchetypesForModel(config, marketConfig, productSignals, undefined)
      perModelArchetypes.push(!result?.archetypes || result.archetypes.length === 0 ? getFallbackArchetype() : result)
    }

    // ── STEP 4: Agents + simulation ──────────────────────────────────────────
    const agents = generateAgents(config.populationSize, marketConfig, perModelArchetypes[0].archetypes)
    const marketingReach = deriveMarketingReach(config, marketingBenchmarks)

    const modelsToRun = businessModelDetails.length > 0 ? businessModelDetails : [{
      modelType: "B2C" as any,
      pricePerUnit: representativePrice,
      keyMetricsLabel: "Market Penetration",
      revenueFraming: "Total Revenue",
      unitEconLabel: "per sale",
      pricingStructure: `$${representativePrice}`,
      llmSummary: "",
      churnRateMonthly: 0.05,
      salesCycleMonths: 1,
      revenueMultiplier: 1,
      expansionRevenueRate: 0,
      repeatPurchaseMonthly: 0.3,
    } as any]

    const monthlyMarketingSpend = Number(config.monthlyMarketingBudget) || 0
    const totalCapital = Number(config.totalCapital) || 0
    const monthlyOpsSpend = Math.max(50, Math.min(monthlyMarketingSpend * 0.30, 500))

    const multiModelResults = await runMultiModelSimulation(
      modelsToRun,
      agents,
      perModelArchetypes.map(a => a.archetypes),
      marketingReach,
      config.simulationMonths,
      productSignals,
      marketConfig,
      config.category,
      config.productName,
      config.productDescription,
      config.geography,
      config.incomeSegment ?? "",
      process.env.HF_API_TOKEN,
      config.existingAudience ?? 0,
      config.currentSolution ?? "",
      totalCapital,
      monthlyMarketingSpend,
      monthlyOpsSpend,
      config.brandAwarenessLevel  // BUG 1 parity: pass brandAwarenessLevel here too
    )

    const results = multiModelResults[0]

    return NextResponse.json({
      success: true,
      results,
      multiModelResults,
      marketConfig,
      productSignals,
      archetypeAnalysis: perModelArchetypes[0],
      perModelArchetypes,
      modelAnalysis,
      resolvedAgeRange: config.resolvedAgeRange ?? null,
      resolvedChannels: config.primaryChannels,
      resolvedPrice: representativePrice,
    })

  } catch (err) {
    console.error(err)
    return NextResponse.json({ success: false, error: "Simulation failed" }, { status: 500 })
  }
}