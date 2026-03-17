import express from "express"
import cors from "cors"
import dotenv from "dotenv"
import { inferMarketConfig } from "./src/lib/marketConfigInferrer"
import { parseProductDescription, generateStrategicSummary, getDefaultCogsRate } from "./src/lib/perceptionParser"
import { generateAgents } from "./src/lib/personaGenerator"
import { generateArchetypesForModel } from "./src/lib/archetypeEngine"
import { researchMarketingBenchmarks } from "./src/lib/marketingBenchmarker"
import { runSimulation, runMultiModelSimulation } from "./src/lib/simulationEngine"
import { analyzeBusinessModels, inferBusinessModelDetails } from "./src/lib/Businessmodelinferrer"
import { UserSimConfig, BusinessModelDetail, BusinessModelType, ArchetypeAnalysis } from "./src/lib/marketSegmentConfig"

dotenv.config()

console.log("HF Token loaded:", !!process.env.HF_API_TOKEN)

const app = express()
app.use(cors())
app.use(express.json())

// ─────────────────────────────────────────────────────────────────────────────
// MARKETING REACH — fully wired to LLM benchmarks + cold-start penalty
// Supports multi-channel config
// ─────────────────────────────────────────────────────────────────────────────

// ─────────────────────────────────────────────────────────────────────────────
// BUDGET-REACHABLE UNIVERSE CAP
//
// ROOT CAUSE FIX (Bug 1):
// The simulation runs on a geographic population of 8,000–10,000 agents, but a
// $100/month budget can realistically reach only a tiny fraction of that market.
// Previously, even with $2/month marketing, 200+ agents could convert because
// the population pool was huge and unconstrained by budget reality.
//
// Fix: compute the maximum number of *unique people* the total budget can ever
// reach over the full runway. This becomes a hard ceiling on the effective
// population that participates in the simulation's reach/exposure logic.
//
// Formula:
//   totalBudget = monthlyBudget × months
//   maxReachableUnique = totalBudget × reachPerDollar × awarenessMultiplier
//
// The reach probability per agent is then scaled DOWN so that the total
// expected exposures across all agents never exceed maxReachableUnique.
// This means a $100/month B2B product with 10 months runway can realistically
// reach ~500–2,000 unique people from a pool of 8,000 — not all 8,000.
// ─────────────────────────────────────────────────────────────────────────────

function deriveMarketingReach(config: UserSimConfig, benchmarks: any): number {
  const monthlyBudget = Number(config.monthlyMarketingBudget)
  const months = config.simulationMonths ?? 12
  const popSize = config.populationSize

  const sanitizedReachPerDollar = Math.min(Math.max(benchmarks.monthlyReachPerDollar, 1), 60)

  // ── STEP 1: Raw monthly reach fraction ────────────────────────────────────
  const rawMonthlyReach = (monthlyBudget * sanitizedReachPerDollar) / popSize

  // ── STEP 2: Awareness + organic + channel adjustments ────────────────────
  const awarenessAdjusted = rawMonthlyReach * Math.min(benchmarks.brandAwarenessMultiplier, 1.0)
  const withOrganic = awarenessAdjusted * Math.min(benchmarks.organicReachMultiplier, 1.3)
  const channelAdjusted = withOrganic * (Math.min(benchmarks.channelResponseRate, 0.08) / 0.05)

  // ── STEP 3: Awareness-based monthly per-agent ceilings ────────────────────
  const coldStartCeiling = config.brandAwarenessLevel === "None" ? 0.015
    : config.brandAwarenessLevel === "Low" ? 0.035
    : config.brandAwarenessLevel === "Medium" ? 0.07
    : 0.15

  // ── STEP 4: Channel concentration penalty ────────────────────────────────
  const channelCount = config.primaryChannels?.length ?? 1
  const concentrationPenalty = channelCount > 2 ? Math.pow(1 - 0.12, channelCount - 2) : 1.0
  const concentrationAdjusted = channelAdjusted * concentrationPenalty

  const isMultiChannel = channelCount > 1
  const multiBoost = (isMultiChannel && channelCount <= 2) ? 1.20 : 1.0
  const finalCeiling = (isMultiChannel && channelCount <= 2)
    ? Math.min(coldStartCeiling * 1.25, 0.20)
    : coldStartCeiling

  // ── STEP 5: Pre-budget reach (awareness + organic + channel capped) ───────
  const preBudgetReach = Math.min(Math.max(concentrationAdjusted * multiBoost, 0.003), finalCeiling)

  // ── STEP 6: BUDGET-REACHABLE UNIVERSE CAP (Bug 1 core fix) ───────────────
  // Maximum unique people reachable with total budget over the entire runway.
  // reachPerDollar is "unique people per $1 of budget per month" from the LLM.
  // Over N months, total unique reach ≈ totalBudget × reachPerDollar × awareness
  // (capped because there's diminishing returns — same people see the same ads).
  const totalBudget = monthlyBudget * months
  const awarenessMultiplier = Math.min(benchmarks.brandAwarenessMultiplier, 1.0)
  // Unique people reachable: budget-driven, with diminishing returns after 3× exposure
  const rawMaxReachable = totalBudget * sanitizedReachPerDollar * awarenessMultiplier
  // Assume average 3 exposures needed before someone "counts" as reached
  const uniqueMaxReachable = rawMaxReachable / 3
  // As a fraction of population — this is the ceiling on lifetime exposure
  const budgetLifetimeCap = Math.min(uniqueMaxReachable / popSize, 0.95)

  // Convert lifetime cap back to equivalent monthly reach probability:
  //   lifetimeCap = 1 - (1 - monthlyReach)^months
  //   monthlyReach = 1 - (1 - lifetimeCap)^(1/months)
  const budgetImpliedMonthlyReach = months > 0
    ? 1 - Math.pow(Math.max(1 - budgetLifetimeCap, 0.0001), 1 / months)
    : preBudgetReach

  // Final reach = minimum of (what awareness/channel allows) and (what budget can actually fund)
  // Floor: 0.3% per month minimum so simulation doesn't completely stall
  const finalReach = Math.min(
    Math.max(Math.min(preBudgetReach, budgetImpliedMonthlyReach), 0.003),
    finalCeiling
  )

  const lifetimeExposure = 1 - Math.pow(1 - finalReach, months)
  const expectedUniqueReached = Math.round(popSize * lifetimeExposure)
  const channelLabel = config.primaryChannels?.join(", ") ?? config.primaryChannel ?? "Social Media"

  console.log(`Marketing reach (monthly per-agent probability):
    Budget: $${monthlyBudget}/mo × ${months}mo = $${totalBudget} total | Awareness: ${config.brandAwarenessLevel} | Channel(s): ${channelLabel}
    Raw monthly: ${(rawMonthlyReach * 100).toFixed(2)}% → awareness adj: ${(awarenessAdjusted * 100).toFixed(2)}%
    Pre-budget reach (awareness ceiling): ${(preBudgetReach * 100).toFixed(2)}%
    Budget lifetime cap: ${(budgetLifetimeCap * 100).toFixed(1)}% of pop (${Math.round(uniqueMaxReachable)} unique people max)
    Budget-implied monthly: ${(budgetImpliedMonthlyReach * 100).toFixed(2)}%
    FINAL monthly reach: ${(finalReach * 100).toFixed(2)}% → lifetime exposure: ~${(lifetimeExposure * 100).toFixed(0)}% (~${expectedUniqueReached} of ${popSize} agents ever exposed)`)

  return finalReach
}

// ─────────────────────────────────────────────────────────────────────────────
// FALLBACK ARCHETYPES
// ─────────────────────────────────────────────────────────────────────────────


// ─────────────────────────────────────────────────────────────────────────────
// PRODUCT SIGNAL CALIBRATION — BUG 4 FIX
// server.ts was using raw productSignals directly. route.ts had calibrateProductSignals
// which caps functionalBenefit and problemSeverity based on brandAwarenessLevel.
// Adding it here so both backends produce the same signals for identical input.
// ─────────────────────────────────────────────────────────────────────────────

function calibrateProductSignals(config: UserSimConfig, signals: any) {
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

const FALLBACK_ARCHETYPES: Record<string, ArchetypeAnalysis> = {
  B2B: {
    archetypes: [
      { name: "Champion SMB", description: "Small business owner seeking this solution", populationShare: 0.15, baseBuyProbability: 0.18, buyReason: "Clear ROI, solves operational pain", rejectReason: "Needs proof before budget commitment", socialMultiplier: 1.3, priceElasticity: 0.9 },
      { name: "Cautious Decision Maker", description: "Manager needing approval from above", populationShare: 0.25, baseBuyProbability: 0.10, buyReason: "Good fit but requires internal process", rejectReason: "Procurement chain slows everything", socialMultiplier: 1.1, priceElasticity: 1.2 },
      { name: "Budget-Constrained Founder", description: "Bootstrapped founder watching burn", populationShare: 0.30, baseBuyProbability: 0.05, buyReason: "Would buy if trial proves ROI fast", rejectReason: "Too expensive vs alternatives", socialMultiplier: 1.0, priceElasticity: 2.0 },
      { name: "Enterprise Evaluator", description: "Formal procurement process underway", populationShare: 0.20, baseBuyProbability: 0.04, buyReason: "Strong fit after security and RFP review", rejectReason: "Long cycle, may choose incumbent", socialMultiplier: 0.9, priceElasticity: 0.7 },
      { name: "Not a Fit", description: "Companies where product is irrelevant", populationShare: 0.10, baseBuyProbability: 0.01, buyReason: "Only if product pivots", rejectReason: "Wrong use case entirely", socialMultiplier: 0.8, priceElasticity: 2.5 }
    ],
    dominantBarrier: "Sales cycle length and procurement complexity",
    dominantDriver: "Clear ROI and problem severity",
    overallSentiment: "mixed"
  },
  default: {
    archetypes: [
      { name: "Early Enthusiast", description: "Problem-aware buyer who acts quickly", populationShare: 0.10, baseBuyProbability: 0.22, buyReason: "Excited by solving the problem, has budget", rejectReason: "May churn if product disappoints fast", socialMultiplier: 1.5, priceElasticity: 0.8 },
      { name: "Pragmatic Buyer", description: "Buys only if it clearly solves their problem", populationShare: 0.25, baseBuyProbability: 0.14, buyReason: "Good value if price is justified", rejectReason: "Needs social proof first", socialMultiplier: 1.2, priceElasticity: 1.2 },
      { name: "Social Follower", description: "Waits for peers to adopt first", populationShare: 0.30, baseBuyProbability: 0.08, buyReason: "Friends are using and recommending it", rejectReason: "No social proof at this price yet", socialMultiplier: 1.9, priceElasticity: 1.0 },
      { name: "Cautious Skeptic", description: "Distrusts new brands, needs evidence", populationShare: 0.25, baseBuyProbability: 0.04, buyReason: "Strong reviews over time build trust", rejectReason: "Unknown brand at this price is a hard no", socialMultiplier: 1.1, priceElasticity: 1.8 },
      { name: "Price Avoider", description: "Seeks free or cheaper alternatives", populationShare: 0.10, baseBuyProbability: 0.02, buyReason: "No cheaper alternative exists", rejectReason: "Will always find a cheaper option", socialMultiplier: 0.9, priceElasticity: 2.8 }
    ],
    dominantBarrier: "High price vs alternatives and low brand trust",
    dominantDriver: "Functional value and peer adoption",
    overallSentiment: "mixed"
  }
}

function getFallback(modelType: string): ArchetypeAnalysis {
  return FALLBACK_ARCHETYPES[modelType] ?? FALLBACK_ARCHETYPES.default
}

// ─────────────────────────────────────────────────────────────────────────────
// /api/simulate — MAIN SIMULATION ENDPOINT
//
// NEW FLOW:
// 1. Client sends config WITHOUT price (or with a rough price hint)
//    and WITHOUT ageRange (may be absent)
// 2. Stage 1: analyzeBusinessModels() → LLM decides:
//    - Which models to confirm
//    - Whether age targeting is needed (and for which models)
//    - Price hints per model
// 3. [If age targeting needed] → server returns { needsAgeRange: true, reason, models }
//    to prompt the frontend to ask for age range
//    OR if ageRange is already provided, continues
// 4. Stage 2: inferBusinessModelDetails() with LLM-derived price hints
// 5. Generate archetypes per model (category × model aware)
// 6. Run simulation(s)
// ─────────────────────────────────────────────────────────────────────────────

app.post("/api/simulate", async (req, res) => {
  try {
    const config: UserSimConfig = req.body
    const hfToken = process.env.HF_API_TOKEN ?? ""

    // Normalize channels
    if (!config.primaryChannels && config.primaryChannel) {
      config.primaryChannels = [config.primaryChannel]
    } else if (!config.primaryChannels) {
      config.primaryChannels = ["Social Media"]
    }

    const selectedModelTypes: BusinessModelType[] = Array.isArray(config.businessModels)
      ? config.businessModels as unknown as BusinessModelType[]
      : []

    // ── STAGE 1: ANALYZE BUSINESS MODELS ────────────────────────────────────
    // LLM decides: confirmed models, age targeting need, price hints per model
    console.log(`[Stage 1] Analyzing ${selectedModelTypes.length} selected model types`)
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
          analysisNarrative: "Generic simulation without business model."
        }

    console.log("[Stage 1] Model analysis:", JSON.stringify({
      confirmed: modelAnalysis.confirmedModels,
      requiresAge: modelAnalysis.requiresAgeTargeting,
      ageModels: modelAnalysis.ageTargetingModels,
      narrative: modelAnalysis.analysisNarrative
    }))

    // ── AGE TARGETING CHECK ──────────────────────────────────────────────────
    // If LLM says age is needed AND client didn't provide ageRange, ask frontend
    if (modelAnalysis.requiresAgeTargeting && !config.ageRange && !config.resolvedAgeRange) {
      return res.json({
        success: false,
        needsAgeRange: true,
        ageTargetingModels: modelAnalysis.ageTargetingModels,
        ageTargetingReason: modelAnalysis.ageTargetingReason,
        modelAnalysis,
        message: "This simulation requires age range input for accurate results."
      })
    }

    // Populate resolvedAgeRange if LLM said it's needed
    if (modelAnalysis.requiresAgeTargeting && (config.ageRange || config.resolvedAgeRange)) {
      config.resolvedAgeRange = config.ageRange || config.resolvedAgeRange
    }

    // ── STEP 1: Parallel — market config, product signals, marketing benchmarks ──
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

    // BUG 4 FIX: apply calibrateProductSignals (was missing in server.ts, only existed in route.ts)
    const productSignals = calibrateProductSignals(config, rawProductSignals)

    console.log("marketConfig:", JSON.stringify(marketConfig))
    console.log("productSignals:", JSON.stringify(productSignals))

    // ── STEP 2: Infer business model details with LLM price hints ────────────
    let businessModelDetails: BusinessModelDetail[] = []
    const confirmedModels = modelAnalysis.confirmedModels.length > 0
      ? modelAnalysis.confirmedModels
      : selectedModelTypes

    if (confirmedModels.length > 0) {
      console.log(`[Stage 2] Inferring details for: ${confirmedModels.join(", ")}`)
      businessModelDetails = await inferBusinessModelDetails(
        confirmedModels,
        config.businessModelDescription ?? "",
        config.productName,
        config.productDescription,
        modelAnalysis.perModelPriceHints,   // per-model price hints from Stage 1 LLM
        config.geography,
        config.incomeSegment,
        config.resolvedAgeRange || config.ageRange
      )
      config.businessModels = businessModelDetails as any
    }

    // Derive a representative price from model details for backward compat
    const representativePrice = businessModelDetails[0]?.pricePerUnit ?? config.price ?? 50
    config.price = representativePrice

    console.log("Business models:", JSON.stringify(businessModelDetails.map(m => ({
      type: m.modelType,
      price: m.pricePerUnit,
      pricing: m.pricingStructure,
      salesCycle: m.salesCycleMonths,
      summary: m.llmSummary,
      requiresAge: m.requiresAgeTargeting
    }))))

    // ── STEP 3: Generate archetypes PER MODEL (category × model aware) ───────
    const perModelArchetypes: ArchetypeAnalysis[] = []

    if (businessModelDetails.length > 0) {
      const archetypePromises = businessModelDetails.map(bm => {
        const modelConfig = { ...config }
        // Use model's specific age targeting if set
        if (bm.requiresAgeTargeting && bm.targetAgeRange) {
          modelConfig.resolvedAgeRange = bm.targetAgeRange
        }
        return generateArchetypesForModel(modelConfig, marketConfig, productSignals, bm)
          .then(analysis => {
            if (!analysis?.archetypes || analysis.archetypes.length === 0) {
              console.log(`[Server] ${bm.modelType} archetype fallback triggered`)
              return getFallback(bm.modelType)
            }
            return analysis
          })
      })
      const results = await Promise.all(archetypePromises)
      perModelArchetypes.push(...results)
    } else {
      // No business model — generate generic archetypes (category-aware)
      const generic = await generateArchetypesForModel(config, marketConfig, productSignals, undefined)
      perModelArchetypes.push(
        !generic?.archetypes || generic.archetypes.length === 0
          ? getFallback("default")
          : generic
      )
    }

    perModelArchetypes.forEach((a, i) => {
      const modelType = businessModelDetails[i]?.modelType ?? "default"
      console.log(`[Server] ${modelType} archetypes:`,
        JSON.stringify(a.archetypes.map(arch => ({
          name: arch.name,
          share: Math.round(arch.populationShare * 100) + "%",
          buyProb: Math.round(arch.baseBuyProbability * 100) + "%"
        })))
      )
    })

    // ── AUTO-DERIVE POPULATION SIZE ───────────────────────────────────────────
    // If not provided or set to default (<=1000), auto-calculate from geography + income + market signals
    // Simple heuristic: use marketConfig income range + geography tier to estimate addressable market
    if (!config.populationSize || config.populationSize <= 1000) {
      const geoLower = (config.geography || "").toLowerCase()
      const isTier1India = geoLower.includes("mumbai") || geoLower.includes("bangalore") || geoLower.includes("delhi") || geoLower.includes("bengaluru") || geoLower.includes("urban india")
      const isTier2India = geoLower.includes("india") && !isTier1India
      const isUS = geoLower.includes("united states") || geoLower.includes("usa") || geoLower.includes("us ")
      const incomeMultiplier = config.incomeSegment === "HNI" ? 0.3 : config.incomeSegment === "Upper Middle" ? 0.7 : config.incomeSegment === "Budget" ? 1.2 : 1.0
      const basePopulation = isTier1India ? 8000 : isTier2India ? 5000 : isUS ? 10000 : 6000
      config.populationSize = Math.round(basePopulation * incomeMultiplier)
      console.log(`[Server] Auto-calculated population: ${config.populationSize} (${config.geography}, ${config.incomeSegment})`)
    }

    // ── AUTO-DERIVE SIMULATION DURATION ──────────────────────────────────────
    // Derive from sales cycle of primary business model — no manual slider needed
    if (!config.simulationMonths || config.simulationMonths <= 12) {
      const primaryModel = businessModelDetails[0]
      if (primaryModel) {
        const salesCycle = primaryModel.salesCycleMonths ?? 1
        // Sales cycle ≤1mo: 12mo sim | 2–3mo: 15mo | 4–6mo: 18mo | 6+mo: 24mo
        config.simulationMonths = salesCycle <= 1 ? 12 : salesCycle <= 3 ? 15 : salesCycle <= 6 ? 18 : 24
        console.log(`[Server] Auto-derived simulation duration: ${config.simulationMonths}mo (sales cycle: ${salesCycle}mo, model: ${primaryModel.modelType})`)
      }
    }

    // ── STEP 4: Generate shared agent pool ────────────────────────────────────
    const primaryArchetypes = perModelArchetypes[0].archetypes
    const agents = generateAgents(config.populationSize, marketConfig, primaryArchetypes)
    const marketingReach = deriveMarketingReach(config, marketingBenchmarks)

    console.log(`Marketing reach: ${(marketingReach * 100).toFixed(1)}%`)

    // ── STEP 5: Run simulation(s) ─────────────────────────────────────────────
    // BUG 3 FIX: ONE code path only — always runMultiModelSimulation (handles 1 or N models).
    // Previous code ran runSimulation() first AND then runMultiModelSimulation(), causing
    // the first model (D2C) to simulate twice. Now eliminated.

    const modelsToRun: BusinessModelDetail[] = businessModelDetails.length > 0
      ? businessModelDetails
      : [{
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

    // Derive cash inputs for runway tracking
    const monthlyMarketingSpend = Number(config.monthlyMarketingBudget) || 0
    const totalCapital = Number(config.totalCapital) || 0
    // Ops/support overhead: min $50/mo or 30% of marketing, capped at $500/mo
    const monthlyOpsSpend = Math.max(50, Math.min(monthlyMarketingSpend * 0.30, 500))

    const multiModelResultsRaw = await runMultiModelSimulation(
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
      hfToken,
      config.existingAudience ?? 0,
      config.currentSolution ?? "",
      totalCapital,
      monthlyMarketingSpend,
      monthlyOpsSpend,
      config.brandAwarenessLevel  // BUG 1 FIX: was missing — caused every sim to default to "None" awareness
    )

    console.log("Simulation results:", JSON.stringify(multiModelResultsRaw.map((r: any) => ({
      model: r.modelType, adopters: r.totalAdopters, revenue: r.totalRevenue, price: r.effectivePrice
    }))))

    // results = first model (for backward compat with unit econ + strategic summary)
    const results = multiModelResultsRaw[0]
    const multiModelResults = multiModelResultsRaw

    // ── STEP 6: Strategic summary ─────────────────────────────────────────────
    // Rate-limit fix: with serialized archetype calls (5 per month × 1-3 months LLM active),
    // the sim fires ~15 LLM calls total. HF cerebras needs significant cooldown after that.
    // Wait 8s before first attempt, then retry at 12s and 18s intervals.
    const primaryArchetypeAnalysis = perModelArchetypes[0]

    console.log("[Server] Waiting 8s before strategic summary to allow HF rate limit to recover...")
    await new Promise(resolve => setTimeout(resolve, 8000))

    let strategicSummary = ""
    const summaryAttempts = [8000, 12000, 18000]  // wait before each retry
    for (let attempt = 0; attempt < summaryAttempts.length; attempt++) {
      strategicSummary = await generateStrategicSummary(
        config, results, marketConfig, productSignals, primaryArchetypeAnalysis, multiModelResults
      )
      if (strategicSummary && strategicSummary.trim().length > 80) break
      if (attempt < summaryAttempts.length - 1) {
        console.log(`[Server] Strategic summary attempt ${attempt + 1} empty/short (${strategicSummary.length} chars) — retrying after ${summaryAttempts[attempt + 1] / 1000}s...`)
        await new Promise(resolve => setTimeout(resolve, summaryAttempts[attempt + 1]))
      }
    }

    console.log("[Server] Strategic summary final length:", strategicSummary?.length ?? 0)

    res.json({
      success: true,
      results,
      multiModelResults,
      marketConfig,
      productSignals,
      strategicSummary,
      archetypeAnalysis: primaryArchetypeAnalysis,
      perModelArchetypes,
      marketingBenchmarks,
      modelAnalysis,
      resolvedAgeRange: config.resolvedAgeRange ?? null,
      resolvedChannels: config.primaryChannels,
      resolvedPrice: representativePrice,
      resolvedPopulationSize: config.populationSize,     // auto-calculated if not provided
      resolvedSimulationMonths: config.simulationMonths, // auto-derived from sales cycle
    })

  } catch (err) {
    console.error(err)
    res.status(500).json({ success: false, error: "Simulation failed" })
  }
})

// ─────────────────────────────────────────────────────────────────────────────
// /api/analyze-business-model — pre-simulation model analysis check
// Used by frontend after category + model selection, BEFORE asking for price
// Returns: needsAgeRange, price hints, model interaction summary
// ─────────────────────────────────────────────────────────────────────────────

app.post("/api/analyze-business-model", async (req, res) => {
  try {
    const { modelTypes, description, productName, productDescription, category, geography, incomeSegment } = req.body

    // Full analysis
    const analysis = await analyzeBusinessModels(
      modelTypes as BusinessModelType[],
      description ?? "",
      productName,
      productDescription,
      category,
      geography,
      incomeSegment
    )

    // Also get a human-readable confirmation summary
    const response = await fetch("https://router.huggingface.co/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.HF_API_TOKEN}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: "meta-llama/Llama-3.1-8B-Instruct:cerebras",
        messages: [{ role: "user", content: `You are a business model analyst. A founder is building "${productName}" — ${productDescription} at an estimated price point in ${geography}.

They selected: ${(modelTypes as string[]).join(", ")}
They described: "${description}"

Analysis found: ${analysis.analysisNarrative}
${analysis.requiresAgeTargeting ? `Age targeting needed for: ${analysis.ageTargetingModels.join(", ")} — ${analysis.ageTargetingReason}` : "No age targeting needed."}

In 2–3 sentences, confirm back what you'll simulate. Start with "Got it —". Be specific about pricing structure and models.` }],
        max_tokens: 200,
        temperature: 0.2
      })
    })

    const data = await response.json()
    const summary = data.choices?.[0]?.message?.content ?? analysis.analysisNarrative

    res.json({
      summary,
      analysis,
      needsAgeRange: analysis.requiresAgeTargeting,
      ageTargetingModels: analysis.ageTargetingModels,
      ageTargetingReason: analysis.ageTargetingReason,
      priceHints: analysis.perModelPriceHints,
    })

  } catch (err) {
    console.error("Business model analysis failed:", err)
    res.json({
      summary: "Understood your business model — it will be used to configure the simulation.",
      analysis: null,
      needsAgeRange: false,
      ageTargetingModels: [],
      priceHints: {}
    })
  }
})

// ─────────────────────────────────────────────────────────────────────────────
// /api/unit-economics-config — unchanged except multi-channel support
// ─────────────────────────────────────────────────────────────────────────────

app.post("/api/unit-economics-config", async (req, res) => {
  try {
    const { config } = req.body

    const geo = (config.geography || "").toLowerCase()
    const isIndia = geo.includes("india") || geo.includes("bangalore") || geo.includes("bengaluru") ||
      geo.includes("mumbai") || geo.includes("delhi") || geo.includes("pune") ||
      geo.includes("hyderabad") || geo.includes("chennai") || geo.includes("kolkata")
    const isUS = geo.includes("united states") || geo.includes("usa") || geo.includes("america") ||
      geo.includes("new york") || geo.includes("california")
    const isEurope = geo.includes("europe") || geo.includes("uk") || geo.includes("germany") ||
      geo.includes("france") || geo.includes("london")

    const geoContext = isIndia
      ? `India (Tier-1 city). Logistics: Delhivery/Shiprocket ₹65–110/shipment ($0.75–1.30). Warehousing: ₹8–18/sqft/mo. Support: outsourced ₹8,000–18,000/mo. Payment: Razorpay 2%.`
      : isUS
      ? `United States. Logistics: UPS/FedEx D2C $5–9/package. Warehousing: small 3PL $200–500/mo. Support: part-time $800–1,500/mo. Payment: Stripe 2.9%.`
      : isEurope
      ? `Europe. Logistics: DHL/DPD €6–10/package. Warehousing: small 3PL €250–600/mo. Support: €700–1,200/mo. Payment: Adyen/Stripe 2.5%.`
      : `Emerging market. Logistics 4–7% of revenue. Payment ~2.5%.`

    const effectivePrice = config.price ?? config.businessModels?.[0]?.pricePerUnit ?? 50
    const primaryChannel = config.primaryChannels?.join(", ") ?? config.primaryChannel ?? "Social Media"

    const prompt = `You are a startup cost structure analyst specializing in ${config.geography}. Return realistic, honest, slightly pessimistic cost estimates.

PRODUCT: ${config.productName}
DESCRIPTION: ${config.productDescription}
CATEGORY: ${config.category}
SELLING PRICE: $${effectivePrice}
GEOGRAPHY: ${config.geography}
INCOME SEGMENT: ${config.incomeSegment}
CHANNEL: ${primaryChannel}
BRAND AWARENESS: ${config.brandAwarenessLevel}
MONTHLY UNITS EXPECTED: ~10–50 units/mo at early stage

GEOGRAPHY COST ANCHORS:
${geoContext}

Return ONLY this JSON — no markdown:
{
  "cogsRate": <fraction of selling price>,
  "cogsRationale": "<1 sentence>",
  "cogsComponents": "<2 sentences: actual BOM components>",
  "fulfillmentPerUnit": <USD per unit>,
  "fulfillmentRationale": "<1 sentence>",
  "requiresColdChain": <true only for food/pharma>,
  "coldChainAdditionalCostPerUnit": <0 if false>,
  "coldChainRationale": "<1 sentence>",
  "returnRate": <0.04–0.12>,
  "returnRationale": "<1 sentence>",
  "warehouseMonthly": <USD/mo>,
  "warehouseRationale": "<1 sentence>",
  "supportMonthly": <USD/mo>,
  "supportRationale": "<1 sentence>",
  "paymentFeeRate": <0.02–0.03>,
  "paymentFeeLabel": "<gateway name>",
  "additionalOverheads": [
    { "label": "<name>", "monthlyAmount": <USD>, "rationale": "<1 sentence>" }
  ],
  "benchmarkSummary": "<2 sentences>"
}`

    const response = await fetch("https://router.huggingface.co/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.HF_API_TOKEN}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: "meta-llama/Llama-3.1-8B-Instruct:cerebras",
        messages: [{ role: "user", content: prompt }],
        max_tokens: 800,
        temperature: 0.1
      })
    })

    const data = await response.json()
    const rawText = data.choices?.[0]?.message?.content ?? ""
    const jsonMatch = rawText.match(/\{[\s\S]*\}/)
    if (!jsonMatch) throw new Error("No JSON in unit econ config response")

    const parsed = JSON.parse(jsonMatch[0])

    parsed.cogsRate = Math.min(Math.max(parsed.cogsRate, 0.05), 0.65)
    parsed.fulfillmentPerUnit = isIndia
      ? Math.min(Math.max(parsed.fulfillmentPerUnit, 0.50), 3.00)
      : isUS ? Math.min(Math.max(parsed.fulfillmentPerUnit, 3.00), 12.00)
      : Math.min(Math.max(parsed.fulfillmentPerUnit, 0), 20.00)
    parsed.coldChainAdditionalCostPerUnit = Math.min(Math.max(parsed.coldChainAdditionalCostPerUnit || 0, 0), 15)
    parsed.returnRate = Math.min(Math.max(parsed.returnRate, 0.02), 0.18)
    parsed.warehouseMonthly = isIndia
      ? Math.min(Math.max(parsed.warehouseMonthly, 10), 80)
      : isUS ? Math.min(Math.max(parsed.warehouseMonthly, 100), 800)
      : Math.min(Math.max(parsed.warehouseMonthly, 80), 700)
    parsed.supportMonthly = isIndia
      ? Math.min(Math.max(parsed.supportMonthly, 50), 220)
      : isUS ? Math.min(Math.max(parsed.supportMonthly, 400), 2000)
      : Math.min(Math.max(parsed.supportMonthly, 300), 1800)
    parsed.paymentFeeRate = Math.min(Math.max(parsed.paymentFeeRate, 0.015), 0.035)
    if (!Array.isArray(parsed.additionalOverheads)) parsed.additionalOverheads = []
    parsed.additionalOverheads = parsed.additionalOverheads.slice(0, 5).map((o: any) => ({
      ...o,
      monthlyAmount: isIndia
        ? Math.min(Math.max(Number(o.monthlyAmount) || 0, 0), 80)
        : Math.min(Math.max(Number(o.monthlyAmount) || 0, 0), 300)
    }))

    res.json({ success: true, costConfig: parsed })

  } catch (err) {
    console.error("Unit econ config failed:", err)
    res.json({
      success: false,
      costConfig: {
        cogsRate: 0.18, cogsRationale: "Fallback estimate.",
        cogsComponents: "Physical components and contract manufacturing.",
        fulfillmentPerUnit: 1.10, fulfillmentRationale: "Standard India rate.",
        requiresColdChain: false, coldChainAdditionalCostPerUnit: 0, coldChainRationale: "No cold chain.",
        returnRate: 0.06, returnRationale: "Average D2C return rate.",
        warehouseMonthly: 30, warehouseRationale: "Small 3PL early stage India.",
        supportMonthly: 150, supportRationale: "Part-time outsourced support.",
        paymentFeeRate: 0.02, paymentFeeLabel: "Razorpay",
        additionalOverheads: [],
        benchmarkSummary: "Using conservative fallback estimates."
      }
    })
  }
})

// ─────────────────────────────────────────────────────────────────────────────
// /api/unit-economics — unchanged
// ─────────────────────────────────────────────────────────────────────────────

app.post("/api/unit-economics", async (req, res) => {
  try {
    const { config, results, totalRevenue, totalCosts, totalProfit, costConfig, cogsBreakdown, overheadBreakdown, monthlyMarketingActual } = req.body
    const adoptionRate = Math.round((results.totalAdopters / config.populationSize) * 100)
    const isProfitable = totalProfit > 0
    const geo = (config.geography || "").toLowerCase()
    const geoTier = geo.includes("india") ? "India" : geo.includes("us") || geo.includes("united states") ? "US" : "Europe"
    const effectivePrice = config.price ?? results.effectivePrice ?? 50

    const prompt = `You are a startup unit economics analyst. Give a precise, honest, benchmark-grounded assessment.

PRODUCT: ${config.productName} — ${config.productDescription}
CATEGORY: ${config.category} | PRICE: $${effectivePrice}
GEOGRAPHY: ${config.geography} (${geoTier}) | INCOME: ${config.incomeSegment}

SIMULATION RESULTS:
- Units sold: ${results.totalAdopters} over ${config.simulationMonths} months
- Adoption rate: ${adoptionRate}%
- Total Revenue: $${totalRevenue.toLocaleString()}
- Total Costs: $${totalCosts.toLocaleString()}
- Net ${isProfitable ? "Profit" : "Loss"}: $${Math.abs(totalProfit).toLocaleString()}

COST STRUCTURE: ${cogsBreakdown}
MONTHLY OVERHEAD: ${overheadBreakdown}
BENCHMARK CONTEXT: ${costConfig?.benchmarkSummary || ""}

Write EXACTLY 4 paragraphs. Max 3 sentences each. Use actual dollar numbers. No bullet points.

PARAGRAPH 1 — COGS HEALTH
PARAGRAPH 2 — OVERHEAD REALITY
PARAGRAPH 3 — MARKETING EFFICIENCY
PARAGRAPH 4 — VIABILITY VERDICT`

    const response = await fetch("https://router.huggingface.co/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.HF_API_TOKEN}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: "meta-llama/Llama-3.1-8B-Instruct:cerebras",
        messages: [{ role: "user", content: prompt }],
        max_tokens: 500,
        temperature: 0.2
      })
    })

    const data = await response.json()
    const analysis = data.choices?.[0]?.message?.content ?? "Analysis unavailable."
    res.json({ analysis })

  } catch (err) {
    console.error(err)
    res.status(500).json({ analysis: "Unable to generate analysis." })
  }
})

// ─────────────────────────────────────────────────────────────────────────────
// /api/allocate-capital — LLM-driven capital allocation across spend categories
//
// WHAT THIS REPLACES: the raw "monthly marketing budget" slider.
// INPUT: total capital available + runway target + product type
// OUTPUT: per-month allocation breakdown across marketing, engineering, sales, ops, buffer
//
// For now this is a planning tool — it shows the RECOMMENDED allocation.
// The monthlyMarketingBudget fed to the sim is the marketing slice of this allocation.
// In a future release, actual spend data will update allocations month-by-month.
//
// Model-type defaults (before LLM override):
//   SaaS:    35% engineering, 25% marketing, 20% sales, 10% ops, 10% buffer
//   D2C:     15% engineering, 50% marketing/inventory, 20% ops/fulfillment, 15% buffer
//   B2B:     20% engineering, 20% marketing, 40% sales/BD, 10% ops, 10% buffer
//   FMCG:    10% engineering, 55% marketing/distribution, 25% ops, 10% buffer
// ─────────────────────────────────────────────────────────────────────────────

app.post("/api/allocate-capital", async (req, res) => {
  try {
    const {
      totalCapital,
      runwayMonths,
      productName,
      productDescription,
      category,
      selectedModels,
      geography,
      incomeSegment,
      businessModelDescription
    } = req.body

    if (!totalCapital || totalCapital <= 0) {
      return res.json({ success: false, error: "totalCapital must be > 0" })
    }

    const months = Math.max(Math.min(Number(runwayMonths) || 12, 36), 3)
    const primaryModel = Array.isArray(selectedModels) ? selectedModels[0] : "B2C"
    const cogsRate = getDefaultCogsRate(primaryModel)

    // ── DEFAULT ALLOCATIONS BY MODEL TYPE ──────────────────────────────────
    const DEFAULT_ALLOCATIONS: Record<string, Record<string, number>> = {
      SaaS:             { marketing: 0.25, engineering: 0.35, sales: 0.20, ops: 0.10, buffer: 0.10 },
      B2B:              { marketing: 0.20, engineering: 0.20, sales: 0.40, ops: 0.10, buffer: 0.10 },
      D2C:              { marketing: 0.45, engineering: 0.15, sales: 0.05, ops: 0.25, buffer: 0.10 },
      B2C:              { marketing: 0.45, engineering: 0.15, sales: 0.05, ops: 0.25, buffer: 0.10 },
      FMCG:             { marketing: 0.50, engineering: 0.05, sales: 0.10, ops: 0.25, buffer: 0.10 },
      Subscription_Box: { marketing: 0.40, engineering: 0.10, sales: 0.10, ops: 0.30, buffer: 0.10 },
      Restaurant:       { marketing: 0.20, engineering: 0.05, sales: 0.05, ops: 0.60, buffer: 0.10 },
      Offline_Retail:   { marketing: 0.25, engineering: 0.05, sales: 0.10, ops: 0.50, buffer: 0.10 },
      Marketplace:      { marketing: 0.30, engineering: 0.35, sales: 0.15, ops: 0.10, buffer: 0.10 },
      Franchise:        { marketing: 0.20, engineering: 0.10, sales: 0.40, ops: 0.20, buffer: 0.10 },
      B2B2C:            { marketing: 0.25, engineering: 0.25, sales: 0.30, ops: 0.10, buffer: 0.10 },
    }

    const defaultAlloc = DEFAULT_ALLOCATIONS[primaryModel] ?? DEFAULT_ALLOCATIONS["B2C"]

    // Use LLM to refine the allocation based on product specifics
    const prompt = `You are a startup capital allocation advisor. A founder is planning their capital deployment.

PRODUCT: ${productName} — ${productDescription}
CATEGORY: ${category}
BUSINESS MODELS: ${Array.isArray(selectedModels) ? selectedModels.join(" + ") : selectedModels}
${businessModelDescription ? `MODEL DETAIL: ${businessModelDescription}` : ""}
GEOGRAPHY: ${geography}
INCOME SEGMENT: ${incomeSegment}
TOTAL CAPITAL: $${Number(totalCapital).toLocaleString()}
RUNWAY TARGET: ${months} months

DEFAULT ALLOCATION FOR ${primaryModel}:
- Marketing: ${Math.round(defaultAlloc.marketing * 100)}%
- Engineering/Product: ${Math.round(defaultAlloc.engineering * 100)}%
- Sales/BD: ${Math.round(defaultAlloc.sales * 100)}%
- Ops/Fulfillment: ${Math.round(defaultAlloc.ops * 100)}%
- Buffer/Contingency: ${Math.round(defaultAlloc.buffer * 100)}%

Adjust this allocation based on the specific product and market. Consider:
- For high-trust markets, increase sales/BD at the expense of marketing
- For product-led growth SaaS, increase engineering at the expense of sales
- For physical products, ops/fulfillment may need to be higher
- For cold-start markets, buffer should be higher (15-20%)

Return ONLY this JSON (no markdown, no extra text):
{
  "marketing": <fraction 0-1>,
  "engineering": <fraction 0-1>,
  "sales": <fraction 0-1>,
  "ops": <fraction 0-1>,
  "buffer": <fraction 0-1>,
  "marketingMonthly": <USD per month>,
  "rationale": "<2 sentences explaining the key allocation decision>",
  "topWarning": "<1 sentence: the biggest capital risk for this type of launch>"
}`

    let allocationResult: any = null

    try {
      const response = await fetch("https://router.huggingface.co/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.HF_API_TOKEN}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          model: "meta-llama/Llama-3.1-8B-Instruct:cerebras",
          messages: [{ role: "user", content: prompt }],
          max_tokens: 400,
          temperature: 0.1
        })
      })

      const data = await response.json()
      const rawText = data.choices?.[0]?.message?.content ?? ""
      const jsonMatch = rawText.match(/\{[\s\S]*\}/)
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0])
        // Normalise fractions to sum to 1.0
        const total = (parsed.marketing || 0) + (parsed.engineering || 0) + (parsed.sales || 0) + (parsed.ops || 0) + (parsed.buffer || 0)
        if (total > 0) {
          allocationResult = {
            marketing:   parsed.marketing / total,
            engineering: parsed.engineering / total,
            sales:       parsed.sales / total,
            ops:         parsed.ops / total,
            buffer:      parsed.buffer / total,
            rationale:   parsed.rationale ?? "",
            topWarning:  parsed.topWarning ?? "",
          }
        }
      }
    } catch (llmErr) {
      console.log("Capital allocation LLM failed, using defaults:", llmErr)
    }

    // Fall back to model defaults if LLM failed
    const rawAlloc = allocationResult ?? defaultAlloc

    // ── RUNWAY ADJUSTMENT — deterministic modifier on top of LLM/defaults ──
    // Short runway = more aggressive marketing spend (need revenue fast)
    // Long runway  = more engineering investment (build sustainable product)
    // This ALWAYS runs to ensure runway slider has visible, predictable effect.
    const applyRunwayMod = (alloc: Record<string, number>, runway: number): Record<string, number> => {
      const adj = { ...alloc }
      if (runway <= 8) {
        // Aggressive: push marketing up hard, cut engineering
        adj.marketing    = Math.min((alloc.marketing    ?? 0.20) + 0.10, 0.65)
        adj.engineering  = Math.max((alloc.engineering  ?? 0.25) - 0.06, 0.05)
        adj.sales        = Math.min((alloc.sales        ?? 0.20) + 0.03, 0.50)
        adj.buffer       = Math.max((alloc.buffer       ?? 0.10) - 0.07, 0.03)
      } else if (runway <= 16) {
        // Moderate: slight marketing lean, normal engineering
        adj.marketing    = Math.min((alloc.marketing    ?? 0.20) + 0.04, 0.55)
        adj.engineering  = (alloc.engineering ?? 0.25)  // no change
        adj.buffer       = Math.max((alloc.buffer       ?? 0.10) - 0.02, 0.05)
      } else if (runway >= 24) {
        // Patient: build first, market later
        adj.engineering  = Math.min((alloc.engineering  ?? 0.25) + 0.10, 0.55)
        adj.marketing    = Math.max((alloc.marketing    ?? 0.20) - 0.06, 0.08)
        adj.sales        = Math.max((alloc.sales        ?? 0.20) - 0.03, 0.05)
        adj.buffer       = Math.min((alloc.buffer       ?? 0.10) + 0.02, 0.20)
      }
      // Renormalise to sum to 1.0
      const total = (adj.marketing ?? 0) + (adj.engineering ?? 0) + (adj.sales ?? 0) + (adj.ops ?? 0) + (adj.buffer ?? 0)
      if (total > 0) {
        Object.keys(adj).forEach(k => { adj[k] = (adj[k] ?? 0) / total })
      }
      return adj
    }

    const finalAlloc = applyRunwayMod(rawAlloc, months)

    const marketingMonthly = Math.round((Number(totalCapital) * finalAlloc.marketing) / months)
    const totalPerMonth = Math.round(Number(totalCapital) / months)

    // Build per-month breakdown (constant for now — future: variable by phase)
    const monthlyBreakdown = Array.from({ length: months }, (_, i) => ({
      month: i + 1,
      marketing:   Math.round(Number(totalCapital) * finalAlloc.marketing / months),
      engineering: Math.round(Number(totalCapital) * finalAlloc.engineering / months),
      sales:       Math.round(Number(totalCapital) * finalAlloc.sales / months),
      ops:         Math.round(Number(totalCapital) * finalAlloc.ops / months),
      buffer:      Math.round(Number(totalCapital) * finalAlloc.buffer / months),
    }))

    console.log(`[Capital Allocation] $${totalCapital} over ${months}mo | ${primaryModel} | marketing/mo: $${marketingMonthly}`)

    res.json({
      success: true,
      allocation: finalAlloc,
      marketingMonthly,
      totalPerMonth,
      totalCapital: Number(totalCapital),
      runwayMonths: months,
      monthlyBreakdown,
      rationale: allocationResult?.rationale ?? `Default allocation for ${primaryModel} model type. ${months <= 8 ? 'Aggressive marketing spend prioritised for short runway.' : months >= 24 ? 'Engineering-led build-first approach for long runway.' : 'Balanced allocation for medium runway.'}`,
      topWarning: allocationResult?.topWarning ?? "Ensure buffer is preserved for unexpected costs in the first 3 months.",
    })

  } catch (err) {
    console.error("Capital allocation failed:", err)
    res.status(500).json({ success: false, error: "Capital allocation failed" })
  }
})

app.listen(3001, () => {
  console.log("MarketLab backend running on http://localhost:3001")
})