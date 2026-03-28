import express from "express"
import cors from "cors"
import dotenv from "dotenv"
import { inferMarketConfig } from "./src/lib/marketConfigInferrer"
import { parseProductDescription, generateStrategicSummary } from "./src/lib/perceptionParser"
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

function deriveMarketingReach(config: UserSimConfig, benchmarks: any): number {
  const monthlyBudget = Number(config.monthlyMarketingBudget)

  // ── BUG 1 + 5 FIX ──────────────────────────────────────────────────────────
  // marketingReach is used as Math.random() < reach PER AGENT PER MONTH in the sim.
  // Over 12 months, lifetime exposure = 1 - (1-r)^12.
  // Old ceiling of 8% per month → 67% lifetime exposure for "None" awareness. WRONG.
  // Fix: ceilings are now MONTHLY per-agent fractions — realistic cold-start reach.
  //
  // Calibration (monthly per-agent):
  //   None    = max 1.5% per month → ~17% lifetime exposure over 12mo ✓
  //   Low     = max 3.5% per month → ~35% lifetime exposure ✓
  //   Medium  = max 7%   per month → ~57% lifetime exposure ✓
  //   Established = max 15% per month → ~87% lifetime exposure ✓
  // ───────────────────────────────────────────────────────────────────────────

  const sanitizedReachPerDollar = Math.min(Math.max(benchmarks.monthlyReachPerDollar, 1), 60)

  // Raw monthly reach fraction = (people reached per month) / population
  const rawMonthlyReach = (monthlyBudget * sanitizedReachPerDollar) / config.populationSize

  // Awareness multiplier — low-awareness brands get less cut-through per dollar
  const awarenessAdjusted = rawMonthlyReach * Math.min(benchmarks.brandAwarenessMultiplier, 1.0)

  // Organic cap reduced — organic amplification is slower and not instant
  const withOrganic = awarenessAdjusted * Math.min(benchmarks.organicReachMultiplier, 1.3)

  // Channel response rate adjustment (relative to 5% baseline)
  const channelAdjusted = withOrganic * (Math.min(benchmarks.channelResponseRate, 0.08) / 0.05)

  // MONTHLY per-agent ceilings (hard reality check)
  const coldStartCeiling = config.brandAwarenessLevel === "None" ? 0.015
    : config.brandAwarenessLevel === "Low" ? 0.035
    : config.brandAwarenessLevel === "Medium" ? 0.07
    : 0.15

  // Channel concentration penalty — budget spread too thin across many channels
  const channelCount = config.primaryChannels?.length ?? 1
  const concentrationPenalty = channelCount > 2 ? Math.pow(1 - 0.12, channelCount - 2) : 1.0
  const concentrationAdjusted = channelAdjusted * concentrationPenalty

  // Multi-channel: focused (<=2) gets uplift; 3+ gets penalty only
  const isMultiChannel = channelCount > 1
  const multiBoost = (isMultiChannel && channelCount <= 2) ? 1.20 : 1.0
  const finalCeiling = (isMultiChannel && channelCount <= 2)
    ? Math.min(coldStartCeiling * 1.25, 0.20)
    : coldStartCeiling

  // Floor: 0.3% per month minimum
  const finalReach = Math.min(Math.max(concentrationAdjusted * multiBoost, 0.003), finalCeiling)

  const lifetimeExposure = 1 - Math.pow(1 - finalReach, config.simulationMonths ?? 12)
  const channelLabel = config.primaryChannels?.join(", ") ?? config.primaryChannel ?? "Social Media"
  console.log(`Marketing reach (monthly per-agent probability):
    Budget: $${monthlyBudget}/mo | Awareness: ${config.brandAwarenessLevel} | Channel(s): ${channelLabel}
    Raw monthly: ${(rawMonthlyReach * 100).toFixed(2)}% → after awareness: ${(awarenessAdjusted * 100).toFixed(2)}%
    After organic (1.3x cap): ${(withOrganic * 100).toFixed(2)}% → channel adj: ${(channelAdjusted * 100).toFixed(2)}%
    Monthly ceiling (${config.brandAwarenessLevel}): ${(finalCeiling * 100).toFixed(1)}%
    FINAL monthly reach: ${(finalReach * 100).toFixed(2)}% → lifetime exposure: ~${(lifetimeExposure * 100).toFixed(0)}%`)

  return finalReach
}

// ─────────────────────────────────────────────────────────────────────────────
// FALLBACK ARCHETYPES
// ─────────────────────────────────────────────────────────────────────────────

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
    const [marketConfig, productSignals, marketingBenchmarks] = await Promise.all([
      inferMarketConfig(config),
      parseProductDescription(
        config.productName,
        config.productDescription,
        config.category,
        config.brandAwarenessLevel
      ),
      researchMarketingBenchmarks(config)
    ])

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
      config.currentSolution ?? ""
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
// ANTHROPIC PROXY ENDPOINTS
// These replace direct browser→Anthropic calls (which are blocked by CORS).
// Frontend calls localhost:3001, server calls Anthropic server-side.
// ─────────────────────────────────────────────────────────────────────────────

const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY ?? ""

async function callAnthropic(prompt: string, maxTokens = 1000): Promise<string> {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": ANTHROPIC_API_KEY,
      "anthropic-version": "2023-06-01"
    },
    body: JSON.stringify({
      model: "claude-sonnet-4-20250514",
      max_tokens: maxTokens,
      messages: [{ role: "user", content: prompt }]
    })
  })
  const data = await res.json()
  return data.content?.[0]?.text ?? "{}"
}

// ENDPOINT A — Demographic Intelligence
app.post("/api/analyze-demographic", async (req, res) => {
  try {
    const { targetDemographic, productName, category } = req.body
    const prompt = `You are a consumer psychology and market research expert. Perform a deep analysis of this target demographic for a startup simulation.

Product: "${productName || "not yet specified"}"
Category: "${category || "not yet specified"}"
Demographic description: "${targetDemographic}"

Extract detailed consumer intelligence. Think deeply about:
- Their actual buying psychology for products in this category
- What price range feels "normal" vs "premium" vs "too expensive" to them
- How they discover new products (social, word-of-mouth, search, etc.)
- How long it takes them to decide and commit to a purchase
- What makes them trust or distrust a new brand
- The social structure of their peer group and how purchases spread
- Their existing alternatives and switching cost psychology

Return ONLY this JSON (no markdown, no extra text):
{
  "psychographicProfile": "<2 sentences: core values, lifestyle markers, aspirations>",
  "priceAnchoring": "<1-2 sentences: what price range feels normal/premium/expensive to them, with actual numbers if possible>",
  "switchingFriction": "<1 sentence: how hard is it to change their current behaviour or product>",
  "digitalMaturity": "<1 sentence: online behaviour, trust in digital purchases, preferred platforms>",
  "inferredIncomeRange": "<specific annual income range e.g. '₹12–30 LPA' or '$40k–$85k'>",
  "socialDynamics": "<1 sentence: how word-of-mouth spreads in this group, influencer trust>",
  "keyBuyingTriggers": ["<trigger 1>", "<trigger 2>", "<trigger 3>"],
  "keyRejectionReasons": ["<reason 1>", "<reason 2>", "<reason 3>"],
  "summary": "<2-sentence synthesis of the most important things a product founder must understand about this buyer>"
}`
    const text = await callAnthropic(prompt, 1000)
    const match = text.replace(/```json|```/g, "").trim().match(/\{[\s\S]*\}/)
    const intel = match ? JSON.parse(match[0]) : {}
    res.json(intel)
  } catch (err) {
    console.error("[/api/analyze-demographic]", err)
    res.status(500).json({})
  }
})

// ENDPOINT C — Business Model Feature Extraction
app.post("/api/analyze-model-features", async (req, res) => {
  try {
    const { productName, productDescription, category, businessModels, businessModelDescription, targetDemographic, demographicIntel, incomeSegment } = req.body
    const demoSummary = demographicIntel
      ? `Demographic intel: ${demographicIntel.summary}. Price anchoring: ${demographicIntel.priceAnchoring}. Income: ${demographicIntel.inferredIncomeRange}.`
      : `Demographic: ${targetDemographic}`

    const prompt = `You are a business model analyst. Analyse this startup's model combination and extract key features.

Product: "${productName}" — ${productDescription}
Category: ${category}
${demoSummary}
Business Models Selected: ${businessModels.join(", ")}
Pricing Description: "${businessModelDescription || "Not provided"}"

Your tasks:
1. Extract 5–8 specific, non-generic insights about WHAT you understood about this model combination
2. Determine the MINIMUM distinct simulations needed — consolidate overlapping models (SaaS+D2C=1, B2B+D2C=2, B2B alone=1, Restaurant+D2C=2)
3. Decide if income segment input is needed FROM the user:
   - true: D2C, Restaurant, Subscription_Box, Offline_Retail (buyer income matters)
   - false: B2B, Franchise, Marketplace (derive it yourself)
4. If not needed, derive the income segment label yourself
5. Write a 1-sentence rationale for the simulation count decision
6. Note the biggest market risk for this combo in this demographic

Return ONLY this JSON, no markdown:
{
  "keyFeatures": ["<specific insight 1>", "<specific insight 2>"],
  "simulationCount": <integer 1–3>,
  "simulationRationale": "<1 sentence>",
  "needsIncomeInput": <boolean>,
  "incomeInputReason": "<why the user needs to select income, or null>",
  "derivedIncomeSegment": "<income segment label if needsIncomeInput=false, else null>",
  "priceInsight": "<1 sentence about the pricing structure>",
  "mainRisk": "<1 sentence about the biggest market risk>"
}`
    const text = await callAnthropic(prompt, 1000)
    const match = text.replace(/```json|```/g, "").trim().match(/\{[\s\S]*\}/)
    const json = match ? JSON.parse(match[0]) : {}
    res.json(json)
  } catch (err) {
    console.error("[/api/analyze-model-features]", err)
    res.status(500).json({})
  }
})

// ENDPOINT E — Competitor Analysis
app.post("/api/analyze-competitors", async (req, res) => {
  try {
    const { productName, productDescription, category, businessModels, targetDemographic, demographicIntel, incomeSegment, currentSolution } = req.body
    const enrichedContext = demographicIntel
      ? `Demographic: ${targetDemographic}. ${demographicIntel.psychographicProfile} Income range: ${demographicIntel.inferredIncomeRange}. Price anchoring: ${demographicIntel.priceAnchoring}.`
      : `Demographic: ${targetDemographic}`

    const prompt = `You are a competitive intelligence analyst. Research the REAL competitive landscape for this startup.

Product: "${productName}" — ${productDescription}
Category: ${category}
Business Model(s): ${businessModels.join(", ")}
${enrichedContext}
Income Segment: ${incomeSegment}
What buyers currently use: "${currentSolution}"

Find 4–6 REAL, SPECIFIC companies that compete for the same buyer:
- Match the geography (local or regionally relevant companies first)
- Match the price tier appropriate for the income segment
- Match the same or adjacent product category
- Size match: compare startups to startups, enterprise to enterprise

Return ONLY this JSON, no markdown:
{
  "competitors": [
    {
      "name": "<real company name>",
      "size": "<startup|SMB|mid-market|large|enterprise>",
      "pricing": "<actual pricing for this market>",
      "matchReason": "<1 specific sentence: why they compete for this exact buyer>"
    }
  ]
}`
    const text = await callAnthropic(prompt, 900)
    const match = text.replace(/```json|```/g, "").trim().match(/\{[\s\S]*\}/)
    const json = match ? JSON.parse(match[0]) : {}
    res.json(json)
  } catch (err) {
    console.error("[/api/analyze-competitors]", err)
    res.status(500).json({ competitors: [] })
  }
})

// ─────────────────────────────────────────────────────────────────────────────
// /api/allocate-capital — AI-powered capital allocation across budget categories
// Called from CreateSimulation Step 3 (Capital & Runway) debounced on input
// ─────────────────────────────────────────────────────────────────────────────

app.post("/api/allocate-capital", async (req, res) => {
  try {
    const { totalCapital, runwayMonths, productName, productDescription,
            category, selectedModels, geography, incomeSegment, businessModelDescription } = req.body

    const monthlyBudget = totalCapital / Math.max(runwayMonths, 1)
    const curr = detectCurrency(geography ?? "")

    const prompt = `You are a startup financial advisor. Allocate a ${curr.symbol}${totalCapital} capital budget across ${runwayMonths} months for this startup.

Product: "${productName}" — ${productDescription}
Category: ${category}
Business Models: ${(selectedModels ?? []).join(", ")}
Geography: ${geography}
Income Segment: ${incomeSegment}
Business Model Description: "${businessModelDescription || "Not provided"}"
Monthly budget: ${curr.symbol}${Math.round(monthlyBudget)}/mo

Allocate the monthly budget across these categories. Be realistic and slightly conservative.
For B2B/enterprise models: weight sales/outreach heavily, less on ads.
For D2C/consumer: weight digital marketing heavily.
For SaaS: weight product/engineering and trial acquisition.

Return ONLY this JSON, no markdown:
{
  "allocation": {
    "marketing": <% of monthly budget for marketing/ads>,
    "sales": <% for sales/outreach/SDR>,
    "product": <% for product/engineering>,
    "operations": <% for ops/support/infrastructure>,
    "reserve": <% held as reserve/contingency>
  },
  "marketingMonthly": <actual ${curr.symbol} amount for marketing per month>,
  "totalPerMonth": <total ${curr.symbol} monthly burn>,
  "rationale": "<2 sentences explaining the allocation logic for this specific model>",
  "topWarning": "<1 sentence: the single biggest financial risk given this runway and budget>"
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
        max_tokens: 400,
        temperature: 0.1
      })
    })

    const data = await response.json()
    const rawText = data.choices?.[0]?.message?.content ?? ""
    const match = rawText.replace(/```json|```/g, "").trim().match(/\{[\s\S]*\}/)

    if (!match) throw new Error("No JSON in allocate-capital response")
    const parsed = JSON.parse(match[0])

    // Validate and clamp allocation percentages sum to ~100
    const alloc = parsed.allocation ?? {}
    const total = Object.values(alloc).reduce((s: number, v: any) => s + (Number(v) || 0), 0)
    if (total > 0) {
      for (const key of Object.keys(alloc)) {
        alloc[key] = Math.round((Number(alloc[key]) / total) * 100)
      }
    }

    const marketingMonthly = parsed.marketingMonthly
      ? Math.round(Number(parsed.marketingMonthly))
      : Math.round(monthlyBudget * ((Number(alloc.marketing) || 40) / 100))

    res.json({
      success: true,
      allocation: alloc,
      marketingMonthly,
      totalPerMonth: Math.round(monthlyBudget),
      rationale: parsed.rationale ?? "Allocation based on model type and runway.",
      topWarning: parsed.topWarning ?? "Monitor burn rate closely against revenue milestones.",
    })

  } catch (err) {
    console.error("[/api/allocate-capital]", err)
    // Fallback: simple heuristic allocation
    const { totalCapital, runwayMonths } = req.body
    const monthly = Math.round((Number(totalCapital) || 10000) / Math.max(Number(runwayMonths) || 12, 1))
    res.json({
      success: true,
      allocation: { marketing: 40, sales: 20, product: 25, operations: 10, reserve: 5 },
      marketingMonthly: Math.round(monthly * 0.40),
      totalPerMonth: monthly,
      rationale: "Default allocation: 40% marketing, 20% sales, 25% product, 10% ops, 5% reserve.",
      topWarning: "Runway is tight — ensure revenue milestones are hit by month 3–4.",
    })
  }
})

app.listen(3001, () => {
  console.log("MarketLab backend running on http://localhost:3001")
})