import { Agent } from "./personaGenerator"
import { ProductSignals } from "./perceptionParser"
import { MarketSegmentConfig, PersonaArchetype, BusinessModelDetail } from "./marketSegmentConfig"
import { getBehavioralDecisions, computeArchetypeMathProbability, ArchetypeMonthDecision } from "./behaviorEngine"

// ─────────────────────────────────────────────────────────────────────────────
// SIMULATION INPUT
// ─────────────────────────────────────────────────────────────────────────────

type SimulationInput = {
  agents: Agent[]
  price: number
  marketingReach: number
  months: number
  product: ProductSignals
  marketConfig: MarketSegmentConfig
  archetypes: PersonaArchetype[]
  category: string
  businessModel?: BusinessModelDetail
  // Required for LLM behavioral loop
  productName: string
  productDescription: string
  geography: string
  incomeSegment: string
  hfToken?: string               // if absent, pure math mode
  useLLMBehavior?: boolean       // toggle — default true if hfToken present
  existingAudience?: number      // warm contacts to pre-seed in month 1
  currentSolution?: string       // what buyer uses today — for switching cost multiplier
  brandAwarenessLevel?: string   // "None" | "Low" | "Medium" | "High" — cold launch suppressor
  // Cash runway inputs — for realistic P&L tracking
  startingCapital?: number       // total capital available ($)
  monthlyMarketingSpend?: number // actual marketing cash out per month ($)
  monthlyOpsSpend?: number       // ops/support overhead per month ($)
}

// ─────────────────────────────────────────────────────────────────────────────
// CATEGORY PRICE COGNITION — fallback when no BusinessModelDetail is provided
//
// Grounded in:
// - Thaler (1985): Mental accounting — consumers use category-specific budgets
// - Weber-Fechner law: perceived pain ∝ log(stimulus)
// - Tellis (1988): avg real-world elasticity -1.76 for consumer goods
// - Völckner & Hofmann (2007): FMCG elasticity -3 to -5
// - Wiedmann et al. (2009): Luxury elasticity -0.3 (Veblen effect)
// - Anderson & Narus (1998): B2B evaluated on ROI not personal income
// ─────────────────────────────────────────────────────────────────────────────

type CategoryCognition = {
  painThreshold: number
  maxPenaltyCap: number
  penaltyScale: number
  veblenFactor: number
}

const CATEGORY_COGNITION: Record<string, CategoryCognition> = {
  FMCG: { painThreshold: 0.005, maxPenaltyCap: 0.45, penaltyScale: 3.5, veblenFactor: 0 },
  Utility: { painThreshold: 0.04, maxPenaltyCap: 0.35, penaltyScale: 1.8, veblenFactor: 0 },
  Tech: { painThreshold: 0.15, maxPenaltyCap: 0.30, penaltyScale: 1.2, veblenFactor: 0.02 },
  Luxury: { painThreshold: 0.50, maxPenaltyCap: 0.12, penaltyScale: 0.4, veblenFactor: 0.08 },
  B2B: { painThreshold: 0.80, maxPenaltyCap: 0.20, penaltyScale: 0.6, veblenFactor: 0 },
  B2C: { painThreshold: 0.08, maxPenaltyCap: 0.35, penaltyScale: 1.5, veblenFactor: 0 },
}

// ─────────────────────────────────────────────────────────────────────────────
// DERIVE COGNITION FROM BUSINESS MODEL DETAIL
//
// LLM-set salesCycleMonths and churnRateMonthly are translated into
// simulation-compatible price cognition. No hardcoded business logic —
// the LLM already decided the values, we just translate them.
// ─────────────────────────────────────────────────────────────────────────────

function deriveCognitionFromModel(bm: BusinessModelDetail): CategoryCognition {
  // Sales cycle → pain threshold: longer cycle = higher ROI evaluation = higher income threshold
  const salesCycleThreshold = Math.min(0.02 + (bm.salesCycleMonths / 18) * 0.80, 0.90)

  // Churn rate → penalty steepness: high churn = price-sensitive buyers
  const churnPenaltyScale =
    bm.churnRateMonthly > 0.08 ? 2.0
    : bm.churnRateMonthly > 0.03 ? 1.4
    : bm.churnRateMonthly > 0 ? 0.9
    : 1.5

  // Veblen for luxury/franchise models only
  const veblenFactor = ["Luxury", "Franchise"].includes(bm.modelType) ? 0.04 : 0

  // B2B and long-cycle SaaS: ROI evaluated, lower price penalty cap
  const maxCap =
    bm.modelType === "B2B" || (bm.modelType === "SaaS" && bm.salesCycleMonths > 3) ? 0.20
    : bm.modelType === "Restaurant" || bm.modelType === "Offline_Retail" ? 0.40
    : 0.35

  return { painThreshold: salesCycleThreshold, maxPenaltyCap: maxCap, penaltyScale: churnPenaltyScale, veblenFactor }
}

// ─────────────────────────────────────────────────────────────────────────────
// LOG-SCALED PRICE PENALTY (Weber-Fechner Law)
// ─────────────────────────────────────────────────────────────────────────────

function computePricePenalty(
  price: number,
  monthlyIncome: number,
  cognition: CategoryCognition,
  pricePainWeight: number,
  agentPriceElasticity: number
): number {
  const ratio = price / Math.max(monthlyIncome, 1)

  if (cognition.veblenFactor > 0 && ratio > cognition.painThreshold * 2) {
    return -Math.min(cognition.veblenFactor * Math.log(ratio / cognition.painThreshold), 0.05)
  }
  if (ratio <= cognition.painThreshold) return 0

  const excess = (ratio - cognition.painThreshold) / cognition.painThreshold
  const rawPenalty = cognition.penaltyScale * Math.log(1 + excess) * pricePainWeight * agentPriceElasticity * 0.05
  return Math.min(rawPenalty, cognition.maxPenaltyCap)
}

// ─────────────────────────────────────────────────────────────────────────────
// COMPUTE REVENUE PER ADOPTER — model-specific, fixed LTV math
//
// KEY FIX: SaaS/subscription LTV is now capped at simulation window.
// We no longer extrapolate beyond `monthsActive` using geometric series —
// we use expected retention capped to actual remaining simulation time.
// Expansion revenue is capped at 20% of base to prevent compounding snowball.
// ─────────────────────────────────────────────────────────────────────────────

function computeRevenuePerAdopter(
  bm: BusinessModelDetail | undefined,
  price: number,
  monthsRemaining: number,
  totalMonths: number
): number {
  if (!bm) return price

  const monthsActive = Math.max(Math.min(monthsRemaining, totalMonths), 1)

  switch (bm.modelType) {
    case "SaaS":
    case "Subscription_Box": {
      // Expected retention = 1/churn BUT hard-capped at monthsActive (simulation window)
      // This prevents extrapolating LTV beyond what the sim actually measures
      const expectedRetention = bm.churnRateMonthly > 0
        ? Math.min(1 / bm.churnRateMonthly, monthsActive)
        : monthsActive
      const baseRevenue = bm.pricePerUnit * expectedRetention
      // Expansion revenue capped at 20% of base — no compounding
      const expansionRevenue = baseRevenue * Math.min(bm.expansionRevenueRate * 2, 0.20)
      return baseRevenue + expansionRevenue
    }

    case "B2B": {
      const acv = bm.avgContractValueAnnual ?? bm.pricePerUnit * 12
      // Contract months capped at monthsActive — don't book revenue outside sim window
      const contractMonths = Math.min(bm.contractLengthMonths ?? 12, monthsActive)
      const baseRevenue = acv * (contractMonths / 12)
      // Expansion capped at 15% of base
      const expansionRevenue = baseRevenue * Math.min(bm.expansionRevenueRate * (monthsActive / 12), 0.15)
      return baseRevenue + expansionRevenue
    }

    case "Restaurant":
    case "Offline_Retail": {
      const ats = bm.avgTransactionSize ?? bm.pricePerUnit
      const visitsPerMonth = Math.max(bm.revenueMultiplier, 0.5)
      const seasonality = Math.min(bm.seasonalityFactor ?? 1.0, 1.5)
      return ats * visitsPerMonth * monthsActive * seasonality
    }

    case "Marketplace": {
      const takeRate = Math.min((bm.takeRatePct ?? 15) / 100, 0.35)
      const transactionsPerMonth = Math.max(bm.revenueMultiplier, 0.5)
      return bm.pricePerUnit * transactionsPerMonth * takeRate * monthsActive
    }

    case "Franchise": {
      const upfront = bm.franchiseFeeUpfront ?? bm.pricePerUnit
      const monthlyRoyalty = (bm.avgUnitRevenue ?? bm.pricePerUnit * 10) * ((bm.royaltyRatePct ?? 6) / 100)
      return upfront + (monthlyRoyalty * monthsActive)
    }

    default: {
      // D2C, B2C, B2B2C — repeat purchase model
      const repeatPerMonth = bm.repeatPurchaseMonthly > 0 ? Math.min(bm.repeatPurchaseMonthly, 30) : 1
      return bm.pricePerUnit * repeatPerMonth * monthsActive
    }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// SALES CYCLE GATE — probabilistic early-conversion gating per LLM-set cycle length
// ─────────────────────────────────────────────────────────────────────────────

function passesSalesCycleGate(bm: BusinessModelDetail | undefined, currentMonth: number): boolean {
  if (!bm || bm.salesCycleMonths <= 1) return true
  const progressFraction = currentMonth / bm.salesCycleMonths
  if (progressFraction >= 1) return true
  return Math.random() < progressFraction * 0.7
}

// ─────────────────────────────────────────────────────────────────────────────
// COMPUTE AVERAGE MONTHLY INCOME from agent pool (used for math probability baseline)
// ─────────────────────────────────────────────────────────────────────────────

function computeAvgMonthlyIncome(agents: Agent[]): number {
  if (agents.length === 0) return 2000
  const total = agents.reduce((sum, a) => sum + a.income / 12, 0)
  return total / agents.length
}

// ─────────────────────────────────────────────────────────────────────────────
// VARIANCE BANDS — model-type-specific confidence intervals for output ranges
// B2B tighter (known buyer pool), FMCG/Restaurant wider (foot traffic noise)
// ─────────────────────────────────────────────────────────────────────────────

const MODEL_VARIANCE_BANDS: Record<string, number> = {
  B2B: 0.15,
  SaaS: 0.18,
  D2C: 0.18,
  B2C: 0.18,
  Subscription_Box: 0.18,
  B2B2C: 0.20,
  Marketplace: 0.20,
  Franchise: 0.20,
  Luxury: 0.20,
  Restaurant: 0.22,
  Offline_Retail: 0.22,
  FMCG: 0.22,
}

function getVarianceBand(modelType: string): number {
  return MODEL_VARIANCE_BANDS[modelType] ?? 0.20
}

// ─────────────────────────────────────────────────────────────────────────────
// SWITCHING COST MULTIPLIER — reduces base buy probability based on incumbent
// ─────────────────────────────────────────────────────────────────────────────

function getSwitchingCostMultiplier(currentSolution?: string): number {
  if (!currentSolution) return 1.0
  const s = currentSolution.toLowerCase()
  if (s.includes("sap") || s.includes("salesforce") || s.includes("oracle") || s.includes("enterprise")) return 0.65
  if (s.includes("paid") || s.includes("subscription") || s.includes("premium")) return 0.82
  if (s.includes("free") || s.includes("excel") || s.includes("spreadsheet") || s.includes("google sheets")) return 0.75
  if (s.includes("manual") || s.includes("nothing") || s.includes("none") || s.includes("don't")) return 1.10
  return 0.90  // generic named incumbent
}

// ─────────────────────────────────────────────────────────────────────────────
// MAIN SIMULATION ENGINE — now async to support LLM behavioral loop
// ─────────────────────────────────────────────────────────────────────────────

export async function runSimulation(input: SimulationInput) {
  const {
    agents, price, marketingReach, months, product, marketConfig,
    archetypes, category, businessModel,
    productName, productDescription, geography, incomeSegment,
    hfToken, useLLMBehavior = true,
    existingAudience = 0, currentSolution,
    brandAwarenessLevel = "None",
    startingCapital = 0,
    monthlyMarketingSpend = 0,
    monthlyOpsSpend = 0,
  } = input

  const adoptionCurve: number[] = []
  const revenueCurve: number[] = []
  // MRR tracking for subscription models (SaaS/B2B/Subscription_Box)
  // These reflect ACTUAL monthly subscription state, not LTV front-loading
  const mrrCurve: number[] = []
  const grossAddsCurve: number[] = []
  const churnedCurve: number[] = []
  const isSubscriptionModel = ["SaaS", "Subscription_Box", "B2B"].includes(businessModel?.modelType ?? "")
  // Track which month each agent subscribed — key = agent array index
  const subscriberAdoptionMonth: Map<number, number> = new Map()
  let cumulativeRevenue = 0
  let warmSeedCashRevenue = 0   // cash revenue from warm seeds — added to month 1 cash
  // ── CASH RUNWAY TRACKING ─────────────────────────────────────────────────
  // cashBalance[month] = actual cash on hand after that month
  // = startingCapital + all real cash revenue received - all real costs paid
  // This accounts for: revenue reinvested monthly, marketing burn, ops burn.
  // Unlike cumulativeRevenue (LTV-booked), this is actual cash accounting.
  const cashBalanceCurve: number[] = []
  const monthlyRevenueCashCurve: number[] = []  // real cash received each month
  const monthlyBurnCurve: number[] = []         // real cash spent each month

  const { pricePainWeight, socialBoostWeight, needMatchWeight } = marketConfig
  const cognition = businessModel
    ? deriveCognitionFromModel(businessModel)
    : (CATEGORY_COGNITION[category] ?? CATEGORY_COGNITION["B2C"])

  const effectivePrice = businessModel ? businessModel.pricePerUnit : price
  const avgMonthlyIncome = computeAvgMonthlyIncome(agents)
  const shouldUseLLM = useLLMBehavior && !!hfToken

  // ── SWITCHING COST MULTIPLIER ──────────────────────────────────────────────
  // Applied to baseBuyProbability of all agents before simulation starts.
  // Reflects friction from having an existing incumbent solution.
  const switchingCostMult = getSwitchingCostMultiplier(currentSolution)
  if (switchingCostMult !== 1.0) {
    console.log(`[SimEngine] Switching cost multiplier: ${switchingCostMult.toFixed(2)} (current solution: "${currentSolution ?? "none"}")`)
    for (const agent of agents) {
      agent.baseBuyProbability = Math.max(agent.baseBuyProbability * switchingCostMult, 0.005)
    }
  }

  // ── EXISTING AUDIENCE SEEDING ──────────────────────────────────────────────
  // ~35% of warm contacts are pre-seeded as adopters before month 1 runs.
  // Capped at 30% of agent pool to prevent unrealistic day-1 saturation.
  const warmToSeed = Math.min(
    Math.round((existingAudience > 0 ? existingAudience : 0) * 0.35),
    Math.round(agents.length * 0.30)
  )
  if (warmToSeed > 0) {
    console.log(`[SimEngine] Seeding ${warmToSeed} warm contacts as pre-adopters (${existingAudience} audience × 35%)`)
    let seeded = 0
    for (let wi = 0; wi < agents.length && seeded < warmToSeed; wi++) {
      const agent = agents[wi]
      if (!agent.adopted) {
        agent.adopted = true
        // For subscription models: warm audience subscribed at month 0 (before sim starts)
        // Revenue is NOT front-loaded here — we track subscriptions and compute MRR monthly
        if (!isSubscriptionModel) {
          // For non-subscription (D2C, B2C etc): warm seeds book ONE transaction only —
          // NOT full LTV. This prevents the day-0 profit illusion where 4 warm contacts
          // instantly make the company profitable before the simulation even starts.
          // Cash tracked separately — flows into month 1's cashRevenueThisMonth.
          const singleTxnValue = effectivePrice
          cumulativeRevenue += singleTxnValue
          warmSeedCashRevenue += singleTxnValue
        } else {
          // For subscription: mark them as subscribing at "month -1" (pre-sim)
          // Revenue will be counted in the monthly MRR loop below
          subscriberAdoptionMonth.set(wi, -1)
        }
        seeded++
      }
    }
  }

  console.log(
    `[SimEngine] Model: ${businessModel?.modelType ?? category} | ` +
    `Price: $${effectivePrice} | ` +
    `Threshold: ${(cognition.painThreshold * 100).toFixed(1)}% monthly income | ` +
    `PenaltyScale: ${cognition.penaltyScale.toFixed(2)} | ` +
    `SalesCycle: ${businessModel?.salesCycleMonths ?? 1}mo | ` +
    `LLM behavioral loop: ${shouldUseLLM ? "ON" : "OFF"}`
  )

  // ── LLM BEHAVIORAL LOOP ────────────────────────────────────────────────────
  // Pre-compute per-archetype behavioral decisions for each month.
  // This is the key architectural change: instead of pure Math.random() per agent,
  // the LLM evaluates each archetype's likelihood once per month,
  // then all agents of that archetype use the LLM-adjusted probability.
  //
  // Shape: behavioralMatrix[month][archetypeIndex] = ArchetypeMonthDecision
  const behavioralMatrix: ArchetypeMonthDecision[][] = []

  if (shouldUseLLM) {
    console.log(`[SimEngine] Running LLM behavioral loop: ${archetypes.length} archetypes × ${months} months`)

    // BUG 4 FIX: Three problems fixed here:
    // 1. Rate limiting: all 60 calls fired in parallel (5×12) was hitting HF limits after month 1.
    //    Fix: sequential per month with 200ms gap between months.
    // 2. Adoption context: behavioralMatrix was pre-computed with adoptionSoFar=0 for ALL months
    //    because agents haven't run yet. We now use a running estimate per month.
    // 3. LLM efficiency: months 4-12 behavioral decisions change slowly — skip LLM every other month
    //    in the late phase and reuse the previous month's decisions. This halves LLM calls.

    let simulatedAdoptionEstimate = 0  // rough estimate for context (no agents run yet)

    for (let month = 0; month < months; month++) {
      // Compute math baselines for all archetypes this month
      const mathProbabilities = archetypes.map(archetype =>
        computeArchetypeMathProbability(
          archetype,
          effectivePrice,
          avgMonthlyIncome,
          product,
          marketConfig,
          simulatedAdoptionEstimate / Math.max(agents.length, 1),
          cognition
        )
      )

      // Smart LLM sampling: always call months 1-3, then every 2nd month after that.
      // Reuse previous month's decisions for skipped months.
      const isLatePhase = month > Math.floor(months * 0.4)
      const skipThisMonth = isLatePhase && month % 2 !== 0 && behavioralMatrix.length > 0

      let decisions: ArchetypeMonthDecision[]

      if (skipThisMonth) {
        // Reuse last month's decisions but update probability with new math baseline
        const prevDecisions = behavioralMatrix[behavioralMatrix.length - 1]
        decisions = prevDecisions.map((prev, i) => ({
          ...prev,
          adjustedProbability: Math.min(
            Math.max(mathProbabilities[i], prev.adjustedProbability * 0.85),
            prev.adjustedProbability * 1.10
          )
        }))
      } else {
        // LLM call for this month — sequential, with delay to avoid rate limits
        if (month > 0) {
          await new Promise(resolve => setTimeout(resolve, 250))
        }

        decisions = await getBehavioralDecisions(
          archetypes,
          mathProbabilities,
          month + 1,
          months,
          simulatedAdoptionEstimate,
          agents.length,
          product,
          marketConfig,
          businessModel,
          { productName, productDescription, price: effectivePrice, geography, incomeSegment, currentSolution, brandAwarenessLevel },
          hfToken!
        )
      }

      behavioralMatrix.push(decisions)

      // Update adoption estimate: use weighted avg of archetype buy probs × reach approximation
      const avgBuyProb = decisions.reduce((s, d) => s + d.adjustedProbability, 0) / decisions.length
      const reachApprox = marketingReach
      simulatedAdoptionEstimate = Math.min(
        simulatedAdoptionEstimate + agents.length * reachApprox * avgBuyProb,
        agents.length * 0.95
      )

      console.log(`[SimEngine] Month ${month + 1}${skipThisMonth ? " (reused)" : ""} behavioral decisions:`,
        decisions.map((d, i) => `${archetypes[i].name}: ${(d.adjustedProbability * 100).toFixed(1)}% (${d.sentiment}, LLM:${d.llmUsed})`).join(" | ")
      )
    }
  }

  // ── MAIN SIMULATION LOOP ───────────────────────────────────────────────────
  // cashCrashedAt: month index when cash first hit zero — marketing stops working
  let cashCrashedAt: number | null = null

  for (let month = 0; month < months; month++) {
    const monthDecisions = shouldUseLLM ? behavioralMatrix[month] : null

    // ── CRASH CHECK: did cash run out last month? ───────────────────────────
    // If yes, marketing effectively stops — can't pay for ads.
    // Only organic word-of-mouth remains (tiny fraction of base reach).
    // This is what creates the visible cliff in the runway chart.
    const prevBalance = cashBalanceCurve.length > 0 ? cashBalanceCurve[cashBalanceCurve.length - 1] : startingCapital
    const hasCash = prevBalance > 0 || month === 0
    if (!hasCash && cashCrashedAt === null) {
      cashCrashedAt = month
      console.log(`[SimEngine] 💥 CASH CRASH at month ${month + 1} — marketing suspended, organic-only`)
    }
    // Effective reach: full if cash available, organic-only (5% of normal) if crashed
    const effectiveReach = hasCash ? marketingReach : marketingReach * 0.05
    // Effective marketing spend: $0 after crash (can't pay for ads)
    const effectiveMarketingSpend = hasCash ? monthlyMarketingSpend : 0

    for (const agent of agents) {
      if (agent.adopted) continue

      if (!passesSalesCycleGate(businessModel, month + 1)) continue

      // ── EXPOSURE ────────────────────────────────────────────────────────────
      const marketingExposure = Math.random() < effectiveReach
      const adoptedFriends = agent.connections.filter(id => agents[id]?.adopted).length
      const socialRatio = agent.connections.length > 0
        ? adoptedFriends / agent.connections.length
        : 0
      const socialExposure = socialRatio > 0.1 && Math.random() < socialRatio * 1.5
      if (!marketingExposure && !socialExposure) continue

      // ── BUY PROBABILITY ─────────────────────────────────────────────────────
      let buyProbability: number

      if (shouldUseLLM && monthDecisions) {
        // Use LLM-adjusted probability for this archetype this month
        // then apply individual agent variation (±10%) around the archetype decision
        const archetypeDecision = monthDecisions[agent.archetypeIndex]
        const individualVariation = (Math.random() - 0.5) * 0.10
        buyProbability = Math.min(
          Math.max(archetypeDecision.adjustedProbability + individualVariation, 0.005),
          0.92
        )
      } else {
        // Pure math mode (LLM unavailable or disabled)
        buyProbability = agent.baseBuyProbability

        // ── COLD LAUNCH / AWARENESS SUPPRESSION ─────────────────────────────
        // A cold launch (None/Low awareness) starts with near-zero trust and
        // no social proof. Buyers in month 1-3 are extremely unlikely to convert
        // even if they see the ad — they've never heard of this product.
        // This suppressor decays exponentially as months pass and word spreads.
        //
        // Awareness floor (fraction of base prob in month 1):
        // Awareness floor: suppresses conversion in early months for cold-start brands.
        // Calibrated by category — B2B/SaaS buyers research before buying (less impulse),
        // FMCG/Restaurant buyers can impulse-buy even unknown brands (but still suppressed).
        // None = completely unknown brand: only 4-8% of normal conversion rate in month 1.
        // These are intentionally harsh — cold launch reality is brutal.
        const catLow = (category ?? "").toLowerCase()
        const isImpulseCat = catLow.includes("fmcg") || catLow.includes("food") || catLow.includes("restaurant") || catLow.includes("retail")
        const isHighFrictionCat = catLow.includes("b2b") || catLow.includes("saas") || catLow.includes("enterprise") || catLow.includes("software")

        const awarenessFloor = brandAwarenessLevel === "None"
          ? (isImpulseCat ? 0.06 : isHighFrictionCat ? 0.02 : 0.04)
          : brandAwarenessLevel === "Low"
          ? (isImpulseCat ? 0.18 : isHighFrictionCat ? 0.08 : 0.12)
          : brandAwarenessLevel === "Medium"
          ? (isImpulseCat ? 0.50 : isHighFrictionCat ? 0.35 : 0.42)
          : (isImpulseCat ? 0.85 : isHighFrictionCat ? 0.70 : 0.78)  // High

        // Suppression decays: starts at awarenessFloor, reaches 1.0 by ~70% of simulation
        const t = (month + 1) / months  // 0→1
        const awarenessMult = Math.min(awarenessFloor + (1 - awarenessFloor) * (t / 0.7), 1.0)
        buyProbability = buyProbability * awarenessMult

        // Social lift
        const socialLift = socialRatio * agent.socialMultiplier * socialBoostWeight * 0.3
        buyProbability = Math.min(buyProbability + socialLift, 0.92)

        // Price penalty
        const monthlyIncome = agent.income / 12
        const pricePenalty = computePricePenalty(
          effectivePrice, monthlyIncome, cognition, pricePainWeight, agent.priceElasticity
        )
        if (pricePenalty >= 0) {
          buyProbability = Math.max(buyProbability - pricePenalty, agent.baseBuyProbability * 0.15)
        } else {
          buyProbability = Math.min(buyProbability - pricePenalty, 0.92)
        }

        // Trust penalty — stronger for cold launches (no reviews, no brand)
        const brandTrustFactor = brandAwarenessLevel === "None"
          ? (isHighFrictionCat ? 3.5 : isImpulseCat ? 2.2 : 2.8)
          : brandAwarenessLevel === "Low"
          ? (isHighFrictionCat ? 2.2 : isImpulseCat ? 1.5 : 1.8)
          : 1.0
        const trustPenalty = (1 - product.trustSignal) * agent.riskAversion * 0.05 * brandTrustFactor
        buyProbability = Math.max(buyProbability - trustPenalty, agent.baseBuyProbability * 0.15)

        // Need fit boost
        const needBoost = agent.needLevel * product.problemSeverity * needMatchWeight * 0.06
        buyProbability = Math.min(buyProbability + needBoost, 0.92)
      }

      // ── DECISION ────────────────────────────────────────────────────────────
      if (Math.random() < buyProbability) {
        agent.adopted = true
        const monthsRemaining = months - month
        if (!isSubscriptionModel) {
          // Non-subscription: book LTV upfront (D2C, B2C, Marketplace, Restaurant etc)
          cumulativeRevenue += computeRevenuePerAdopter(businessModel, effectivePrice, monthsRemaining, months)
        } else {
          // Subscription: just record adoption month — revenue computed monthly below
          subscriberAdoptionMonth.set(agents.indexOf(agent), month)
        }
      }
    }

    // ── MONTHLY MRR + CASH ACCOUNTING ──────────────────────────────────────
    // Two parallel systems:
    // 1. MRR tracking (subscription models): actual active × price
    // 2. Cash accounting (all models): real cash in/out each month
    //    Revenue reinvested: each month's cash revenue extends the runway

    let cashRevenueThisMonth = 0  // actual dollars received this month

    if (isSubscriptionModel && businessModel) {
      const churnRate = businessModel.churnRateMonthly ?? 0.05
      const monthlyPrice = businessModel.pricePerUnit

      let activeThisMonth = 0
      let churnedThisMonth = 0
      let grossAddsThisMonth = 0

      for (const [agentIdx, adoptedMonth] of subscriberAdoptionMonth.entries()) {
        const monthsSubscribed = month - adoptedMonth
        if (monthsSubscribed < 0) continue

        const isNewThisMonth = adoptedMonth === month
        if (isNewThisMonth) {
          grossAddsThisMonth++
          activeThisMonth++
          cumulativeRevenue += monthlyPrice
          cashRevenueThisMonth += monthlyPrice
        } else {
          if (Math.random() < churnRate) {
            subscriberAdoptionMonth.delete(agentIdx)
            churnedThisMonth++
          } else {
            activeThisMonth++
            cumulativeRevenue += monthlyPrice
            cashRevenueThisMonth += monthlyPrice
          }
        }
      }

      const netMRR = activeThisMonth * monthlyPrice
      mrrCurve.push(netMRR)
      grossAddsCurve.push(grossAddsThisMonth)
      churnedCurve.push(churnedThisMonth)
    } else {
      // Non-subscription: cash received this month = new adopters × price (one transaction each)
      // + repeat purchases from existing adopters (rate-based, not multiplier).
      //
      // IMPORTANT: repeatPurchaseMonthly is a probability (0-1), NOT a multiplier.
      //   - repeatPurchaseMonthly = 0.3 means 30% of existing customers repurchase this month
      //   - Fallback of 1 was wrong: treated every existing customer as buying EVERY month
      //   - This caused the $1000+ M1 revenue spike on $49 products with 20+ adopters
      const currentTotalAdopters = agents.filter(a => a.adopted).length
      const prevTotalAdopters = adoptionCurve.length > 0 ? adoptionCurve[adoptionCurve.length - 1] : 0
      const newAdoptersThisMonth = currentTotalAdopters - prevTotalAdopters
      const existingAdoptersCount = prevTotalAdopters

      // New adopters: each pays exactly once this month
      if (newAdoptersThisMonth > 0) {
        cashRevenueThisMonth += newAdoptersThisMonth * effectivePrice
      }
      // Existing adopters: apply repeat purchase RATE (0-1 probability), not as a multiplier
      // Only apply if there's a meaningful rate AND it's strictly < 1 (1 = fallback, skip it)
      if (businessModel && existingAdoptersCount > 0
        && businessModel.repeatPurchaseMonthly > 0
        && businessModel.repeatPurchaseMonthly < 0.95) {
        const expectedRepeatBuyers = existingAdoptersCount * businessModel.repeatPurchaseMonthly
        cashRevenueThisMonth += expectedRepeatBuyers * effectivePrice
      }
    }

    // ── CASH BALANCE (runway) ───────────────────────────────────────────────
    // Cash in hand = previous balance + this month's revenue - this month's burn
    // Month 1 gets warm seed cash revenue (non-sub warm adopters paid on day 0).
    // After cash crash: marketing spend = $0, ops still burns (can't turn off).
    // COGS only on revenue actually received.
    const cogsRate = businessModel?.modelType === "SaaS" ? 0.15
      : businessModel?.modelType === "B2B" ? 0.20
      : businessModel?.modelType === "D2C" ? 0.40
      : 0.30
    // Inject warm seed cash into month 1 only (one-time)
    const warmCashThisMonth = month === 0 ? warmSeedCashRevenue : 0
    const totalCashRevThisMonth = cashRevenueThisMonth + warmCashThisMonth
    const cogsThisMonth = totalCashRevThisMonth * cogsRate
    // After crash: marketing spend = 0 (no budget), ops/support still burns
    const totalBurnThisMonth = effectiveMarketingSpend + monthlyOpsSpend + cogsThisMonth
    const prevCashBalance = cashBalanceCurve.length > 0
      ? cashBalanceCurve[cashBalanceCurve.length - 1]
      : startingCapital  // start with full capital
    const cashThisMonth = prevCashBalance + totalCashRevThisMonth - totalBurnThisMonth

    cashBalanceCurve.push(Math.round(cashThisMonth))
    monthlyRevenueCashCurve.push(Math.round(totalCashRevThisMonth))
    monthlyBurnCurve.push(Math.round(totalBurnThisMonth))

    adoptionCurve.push(agents.filter(a => a.adopted).length)
    revenueCurve.push(cumulativeRevenue)
  }

  // ── ARCHETYPE STATS ─────────────────────────────────────────────────────────
  const archetypeStats = archetypes.map((archetype, idx) => {
    const archetypeAgents = agents.filter(a => a.archetypeIndex === idx)
    const adopted = archetypeAgents.filter(a => a.adopted).length
    // Attach final-month LLM reasoning if available
    const lastMonthDecision = behavioralMatrix.length > 0
      ? behavioralMatrix[behavioralMatrix.length - 1]?.[idx]
      : null
    return {
      name: archetype.name,
      total: archetypeAgents.length,
      adopted,
      rate: archetypeAgents.length > 0 ? Math.round((adopted / archetypeAgents.length) * 100) : 0,
      populationShare: Math.round(archetype.populationShare * 100),
      buyReason: archetype.buyReason,
      rejectReason: archetype.rejectReason,
      llmReasoning: lastMonthDecision?.reasoning ?? null,
      finalSentiment: lastMonthDecision?.sentiment ?? null,
    }
  })

  const totalAdoptersFinal = agents.filter(a => a.adopted).length
  const vBand = getVarianceBand(businessModel?.modelType ?? category)

  // Find the month cash runs out — prefer cashCrashedAt (set in loop) over findIndex
  const cashOutMonth = cashCrashedAt !== null ? cashCrashedAt : cashBalanceCurve.findIndex(b => b <= 0)

  return {
    adoptionCurve,
    revenueCurve,
    totalAdopters: totalAdoptersFinal,
    totalRevenue: Math.round(cumulativeRevenue),
    // Subscription-specific curves — empty arrays for non-subscription models
    mrrCurve,
    grossAddsCurve,
    churnedCurve,
    // Cash runway curves — all models
    cashBalanceCurve,
    monthlyRevenueCashCurve,
    monthlyBurnCurve,
    cashOutMonth,  // -1 if never runs out within simulation window
    archetypeStats,
    effectivePrice,
    cognitionUsed: cognition,
    llmBehaviorUsed: shouldUseLLM,
    varianceBand: vBand,
    adoptionLow: Math.max(0, Math.round(totalAdoptersFinal * (1 - vBand * 0.85))),
    adoptionHigh: Math.round(totalAdoptersFinal * (1 + vBand)),
    revenueLow: Math.max(0, Math.round(cumulativeRevenue * (1 - vBand * 0.85))),
    revenueHigh: Math.round(cumulativeRevenue * (1 + vBand)),
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// MULTI-MODEL RUNNER — runs simulation independently per business model
// Each model gets its OWN archetype set (per-model archetypes from server.ts)
// ─────────────────────────────────────────────────────────────────────────────

export async function runMultiModelSimulation(
  businessModels: BusinessModelDetail[],
  agentPool: Agent[],
  perModelArchetypes: PersonaArchetype[][],   // one archetype set per model
  marketingReach: number,
  months: number,
  product: ProductSignals,
  marketConfig: MarketSegmentConfig,
  category: string,
  productName: string,
  productDescription: string,
  geography: string,
  incomeSegment: string,
  hfToken?: string,
  existingAudience?: number,
  currentSolution?: string,
  startingCapital?: number,
  monthlyMarketingSpend?: number,
  monthlyOpsSpend?: number,
  brandAwarenessLevel?: string
) {
  const results = []
  for (let i = 0; i < businessModels.length; i++) {
    const bm = businessModels[i]
    const modelArchetypes = perModelArchetypes[i] ?? perModelArchetypes[0]

    // Rate-limit fix: give HF API breathing room between model runs.
    // Each model fires ~6-8 LLM calls (alternating real/reused months).
    // Without a gap, model 2 hits rate limits immediately → all math fallback.
    if (i > 0) {
      console.log(`[SimEngine] Waiting 800ms before model ${i + 1} to avoid rate limiting...`)
      await new Promise(resolve => setTimeout(resolve, 800))
    }

    const cloned: Agent[] = agentPool.map(a => ({
      ...a,
      adopted: false,
      connections: [...a.connections]
    }))

    const result = await runSimulation({
      agents: cloned,
      price: bm.pricePerUnit,
      marketingReach,
      months,
      product,
      marketConfig,
      archetypes: modelArchetypes,
      category,
      businessModel: bm,
      productName,
      productDescription,
      geography,
      incomeSegment,
      hfToken,
      useLLMBehavior: true,
      existingAudience,
      currentSolution,
      startingCapital,
      monthlyMarketingSpend,
      monthlyOpsSpend,
      brandAwarenessLevel,
    })

    results.push({
      modelType: bm.modelType,
      label: bm.modelType,
      keyMetricsLabel: bm.keyMetricsLabel,
      revenueFraming: bm.revenueFraming,
      unitEconLabel: bm.unitEconLabel,
      pricingStructure: bm.pricingStructure,
      llmSummary: bm.llmSummary,
      churnRateMonthly: bm.churnRateMonthly,
      salesCycleMonths: bm.salesCycleMonths,
      revenueMultiplier: bm.revenueMultiplier,
      ...result,
    })
  }
  return results
}