// ─────────────────────────────────────────────────────────────────────────────
// BEHAVIOR ENGINE — LLM-in-the-loop decision layer
//
// Key design:
// - 1 LLM call per archetype per month (5 × 12 = 60 calls max per model run)
// - LLM adjusts math-derived probability based on BEHAVIORAL context
// - Hallucination guard: output clamped to [mathProb × 0.4, mathProb × 1.8]
// - Any LLM failure silently falls back to math probability
// - Works identically across ALL business model types (B2B, SaaS, Restaurant, etc.)
// ─────────────────────────────────────────────────────────────────────────────

import { PersonaArchetype, BusinessModelDetail, MarketSegmentConfig } from "./marketSegmentConfig"
import { ProductSignals } from "./perceptionParser"

export type ArchetypeMonthDecision = {
  adjustedProbability: number
  sentiment: "warming" | "cooling" | "stable"
  reasoning: string
  llmUsed: boolean
}

// ─────────────────────────────────────────────────────────────────────────────
// MARKET PHASE CONTEXT
// ─────────────────────────────────────────────────────────────────────────────

function buildMonthContext(
  month: number,
  totalMonths: number,
  adoptionSoFar: number,
  populationSize: number,
  socialBoostWeight: number
): string {
  const penetrationPct = Math.round((adoptionSoFar / populationSize) * 100)
  const isEarly = month <= Math.floor(totalMonths * 0.25)
  const isMid = month > Math.floor(totalMonths * 0.25) && month <= Math.floor(totalMonths * 0.70)

  const phase = isEarly
    ? "early launch — product is new, minimal social proof, high friction"
    : isMid
    ? "growth phase — early reviews exist, some peer visibility building"
    : "late phase — most motivated buyers decided, remaining audience is skeptical or late"

  const socialSignal = penetrationPct > 15
    ? `${penetrationPct}% of market has adopted — social proof is visible`
    : penetrationPct > 5
    ? `${penetrationPct}% adoption so far — early signal, most market still unaware`
    : `Only ${penetrationPct}% adopted — almost no social signal yet`

  return `Month ${month}/${totalMonths}: ${phase}. ${socialSignal}. Social weight in this market: ${socialBoostWeight.toFixed(2)}/1.0.`
}

// ─────────────────────────────────────────────────────────────────────────────
// MODEL-SPECIFIC BUYING FRICTION — fed to LLM so it reasons about the RIGHT type of buyer
// ─────────────────────────────────────────────────────────────────────────────

function buildModelFrictionContext(bm: BusinessModelDetail | undefined): string {
  if (!bm) return ""

  switch (bm.modelType) {
    case "B2B":
      return `B2B FRICTION: Archetypes are COMPANIES/DECISION-MAKERS, not individual consumers. Buying = signing contract ~$${bm.avgContractValueAnnual ?? bm.pricePerUnit * 12}/year. ${bm.dealInfluencers ?? 3} stakeholders involved. Sales cycle ${bm.salesCycleMonths}mo. Churn ${(bm.churnRateMonthly * 100).toFixed(1)}%/mo. ROI evaluation, not impulse.`

    case "SaaS":
      return `SAAS FRICTION: Trial-to-paid ~${bm.trialConversionRate ? Math.round(bm.trialConversionRate * 100) + "%" : "15%"}. Monthly churn ${(bm.churnRateMonthly * 100).toFixed(1)}%. Urgency of problem is #1 driver. Annual billing discount ${bm.annualBillingDiscountPct ?? 0}% can help commitment. Buyers evaluate during trial — product must deliver fast.`

    case "Restaurant":
      return `RESTAURANT FRICTION: Discovery via social/delivery apps/WOM. Avg transaction $${bm.avgTransactionSize ?? bm.pricePerUnit}/visit. Table turns ${bm.tableturnsPerDay ?? 2.5}/day. Peak hours = 40–60% of revenue. Regulars are the target — occasional visitors = low value. Seasonality: ${bm.seasonalityFactor ?? 1.0}.`

    case "Marketplace":
      return `MARKETPLACE FRICTION: Network effect threshold ~${bm.liquidityThresholdUsers ?? 500} users. Before critical mass, buyers risk poor liquidity (no sellers). Take rate ${bm.takeRatePct ?? 15}%. Chicken-and-egg is real in early months — conversion is hardest at launch.`

    case "D2C":
      return `D2C FRICTION: Cold traffic conversion 0.5–2%. Repeat purchase ${(bm.repeatPurchaseMonthly * 100).toFixed(1)}%/mo for this product. First purchase is hardest — trust and social proof matter most. Returns signal misaligned expectations.`

    case "Subscription_Box":
      return `SUBSCRIPTION BOX FRICTION: Monthly churn ${(bm.churnRateMonthly * 100).toFixed(1)}% — subscribers cancel when perceived value drops. Box frequency ${bm.boxFrequency ?? "monthly"}. COGS ~${bm.cogsPct ? Math.round(bm.cogsPct * 100) : 45}%. Gift-giving occasions drive spikes.`

    case "Franchise":
      return `FRANCHISE FRICTION: Upfront fee $${bm.franchiseFeeUpfront ?? bm.pricePerUnit} is a high commitment decision. Sales cycle ${bm.salesCycleMonths}mo — franchisees do serious due diligence. Royalty ${bm.royaltyRatePct ?? 6}% ongoing. Territory exclusivity is a strong buyer motivator.`

    case "B2B2C":
      return `B2B2C FRICTION: Two-step conversion — must convince a business partner first, who then reaches consumers. Business partner evaluation = B2B logic. Consumer adoption follows if business deploys. Distribution partnership quality is the primary variable.`

    case "Offline_Retail":
      return `OFFLINE RETAIL FRICTION: Footfall-driven — location is critical. Impulse purchase potential depends on visibility and positioning. Competition from nearby retailers. Seasonal patterns matter. Avg transaction $${bm.avgTransactionSize ?? bm.pricePerUnit}.`

    default:
      return `Model: ${bm.modelType}. Sales cycle: ${bm.salesCycleMonths}mo. Monthly churn: ${(bm.churnRateMonthly * 100).toFixed(1)}%. Price: $${bm.pricePerUnit}.`
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// CORE LLM DECISION CALL — one archetype, one month
// ─────────────────────────────────────────────────────────────────────────────

async function getArchetypeDecision(
  archetype: PersonaArchetype,
  mathProbability: number,
  monthContext: string,
  productContext: string,
  modelFriction: string,
  marketContext: string,
  hfToken: string
): Promise<ArchetypeMonthDecision> {

  // Tighter hallucination bounds — LLM nudges, doesn't flip or amplify wildly
  // Old: [×0.4, ×1.8] — LLM could push 25% base all the way to 45%. Too much.
  // New: [×0.5, ×1.4] — LLM can move ±25-50% of math prob. Meaningful but bounded.
  const lowerBound = Math.max(mathProbability * 0.5, 0.005)
  const upperBound = Math.min(mathProbability * 1.4, 0.85)

  const prompt = `You are a consumer behavior analyst doing a granular simulation of real purchase behavior.

ARCHETYPE: "${archetype.name}"
Who they are: ${archetype.description}
Why they buy: ${archetype.buyReason}
Why they don't: ${archetype.rejectReason}
Social influence: ${archetype.socialMultiplier.toFixed(2)} (1.0=avg, >1.5=very peer-driven)
Price sensitivity: ${archetype.priceElasticity.toFixed(2)} (1.0=avg, >1.5=very sensitive)

PRODUCT: ${productContext}
MARKET: ${marketContext}
THIS MONTH: ${monthContext}
${modelFriction ? `BUYING CONTEXT:\n${modelFriction}` : ""}

The math model estimates a ${(mathProbability * 100).toFixed(1)}% conversion probability for this archetype this month.

Adjust this based on behavioral reality: would THIS type of person actually be more or less likely to convert THIS month, given where the market is? Think about their psychology, not the math.

IMPORTANT: Your probability MUST be between ${(lowerBound * 100).toFixed(1)}% and ${(upperBound * 100).toFixed(1)}%.

Return ONLY this JSON:
{
  "adjustedProbability": <number from ${lowerBound.toFixed(3)} to ${upperBound.toFixed(3)}>,
  "sentiment": "<warming|cooling|stable>",
  "reasoning": "<1 sentence: specific behavioral reason for your adjustment>"
}`

  try {
    const response = await fetch("https://router.huggingface.co/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${hfToken}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: "meta-llama/Llama-3.1-8B-Instruct",
        messages: [{ role: "user", content: prompt }],
        max_tokens: 120,
        temperature: 0.15
      })
    })

    const data = await response.json()
    if (!response.ok || data?.error) {
      throw new Error(`HF chat error: ${data?.error ?? response.status}`)
    }
    const rawText = data.choices?.[0]?.message?.content ?? ""
    const jsonMatch = rawText.match(/\{[\s\S]*?\}/)
    if (!jsonMatch) throw new Error("No JSON")

    const parsed = JSON.parse(jsonMatch[0])
    const rawProb = Number(parsed.adjustedProbability)
    if (isNaN(rawProb)) throw new Error("NaN probability")

    const validSentiments = ["warming", "cooling", "stable"]

    return {
      adjustedProbability: Math.min(Math.max(rawProb, lowerBound), upperBound),
      sentiment: validSentiments.includes(parsed.sentiment) ? parsed.sentiment : "stable",
      reasoning: String(parsed.reasoning ?? "").slice(0, 250),
      llmUsed: true
    }
  } catch {
    return {
      adjustedProbability: mathProbability,
      sentiment: "stable",
      reasoning: "Math fallback (LLM unavailable)",
      llmUsed: false
    }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// PUBLIC API — called once per month by simulationEngine
// Fires all archetype calls in parallel, returns decisions array indexed by archetypeIndex
// ─────────────────────────────────────────────────────────────────────────────

export async function getBehavioralDecisions(
  archetypes: PersonaArchetype[],
  mathProbabilities: number[],
  month: number,
  totalMonths: number,
  adoptionSoFar: number,
  populationSize: number,
  productSignals: ProductSignals,
  marketConfig: MarketSegmentConfig,
  businessModel: BusinessModelDetail | undefined,
  config: {
    productName: string
    productDescription: string
    price: number
    geography: string
    incomeSegment: string
    currentSolution?: string
    brandAwarenessLevel?: string
  },
  hfToken: string
): Promise<ArchetypeMonthDecision[]> {

  const monthContext = buildMonthContext(month, totalMonths, adoptionSoFar, populationSize, marketConfig.socialBoostWeight)
  const modelFriction = buildModelFrictionContext(businessModel)

  const switchingCostContext = config.currentSolution
    ? `Switching cost: buyers currently use "${config.currentSolution}" — ${
        config.currentSolution.toLowerCase().includes("sap") || config.currentSolution.toLowerCase().includes("enterprise") ? "very high lock-in, expect strong resistance" :
        config.currentSolution.toLowerCase().includes("paid") || config.currentSolution.toLowerCase().includes("subscription") ? "moderate switching cost, already paying for alternative" :
        config.currentSolution.toLowerCase().includes("free") || config.currentSolution.toLowerCase().includes("excel") || config.currentSolution.toLowerCase().includes("spreadsheet") ? "free incumbent creates high resistance to paid alternatives" :
        config.currentSolution.toLowerCase().includes("manual") || config.currentSolution.toLowerCase().includes("nothing") ? "no incumbent — low switching cost, category education needed" :
        "some switching friction present"
      }`
    : "Switching cost: unknown — assume category-typical friction"

  const marketContext = [
    config.geography,
    config.incomeSegment,
    `Trust weight: ${marketConfig.trustWeight.toFixed(2)}`,
    `Need match: ${marketConfig.needMatchWeight.toFixed(2)}`,
    `Adoption speed: ${marketConfig.adoptionSpeedFactor.toFixed(2)}`,
    switchingCostContext
  ].join(" | ")

  const productContext = [
    `${config.productName} — ${config.productDescription}`,
    `Price: $${businessModel?.pricePerUnit ?? config.price}`,
    `Functional benefit: ${Math.round(productSignals.functionalBenefit * 100)}%`,
    `Trust signal: ${Math.round(productSignals.trustSignal * 100)}%`,
    `Problem severity: ${Math.round(productSignals.problemSeverity * 100)}%`,
    `Novelty: ${Math.round(productSignals.noveltyLevel * 100)}%`
  ].join(". ")

  // RATE LIMIT FIX: was Promise.all (5 parallel calls) — blew through HF rate limit instantly.
  // Now sequential with 150ms gap between archetypes. One month = 5 calls × 150ms = ~0.75s total.
  // Combined with the 250ms inter-month delay in simulationEngine, this keeps calls well under HF limits.
  const decisions: ArchetypeMonthDecision[] = []
  for (let idx = 0; idx < archetypes.length; idx++) {
    if (idx > 0) await new Promise(resolve => setTimeout(resolve, 150))
    const decision = await getArchetypeDecision(
      archetypes[idx],
      mathProbabilities[idx],
      monthContext,
      productContext,
      modelFriction,
      marketContext,
      hfToken
    )
    decisions.push(decision)
  }
  return decisions
}

// ─────────────────────────────────────────────────────────────────────────────
// MATH PROBABILITY BASELINE
// Computes the pre-LLM probability for each archetype given market state.
// Used by simulationEngine before passing to getBehavioralDecisions.
// ─────────────────────────────────────────────────────────────────────────────

export function computeArchetypeMathProbability(
  archetype: PersonaArchetype,
  effectivePrice: number,
  avgMonthlyIncome: number,
  productSignals: ProductSignals,
  marketConfig: MarketSegmentConfig,
  adoptionRateSoFar: number,
  cognition: {
    painThreshold: number
    penaltyScale: number
    maxPenaltyCap: number
    veblenFactor: number
  }
): number {
  // BUG 2 FIX: baseBuyProbability is already ceiling-clamped by archetypeEngine.
  // But needBoost and socialLift were being added AFTER the ceiling, blowing past it.
  // Fix: apply a HARD CAP at the end equal to the model-category ceiling (baseBuyProbability × 1.2 max).
  // The LLM clamp bounds are also tightened: [×0.5, ×1.5] instead of [×0.4, ×1.8]
  // so the LLM can nudge but can't amplify by 80% in one direction.

  let prob = archetype.baseBuyProbability

  // Social lift from current market penetration — capped contribution
  const socialLift = Math.min(
    adoptionRateSoFar * archetype.socialMultiplier * marketConfig.socialBoostWeight * 0.20,
    archetype.baseBuyProbability * 0.3  // social lift capped at 30% of base
  )
  prob = Math.min(prob + socialLift, 0.92)

  // Price pain — Weber-Fechner log scaling
  const priceRatio = effectivePrice / Math.max(avgMonthlyIncome, 1)
  if (cognition.veblenFactor > 0 && priceRatio > cognition.painThreshold * 2) {
    prob = Math.min(prob + cognition.veblenFactor * Math.log(priceRatio / cognition.painThreshold), 0.92)
  } else if (priceRatio > cognition.painThreshold) {
    const excess = (priceRatio - cognition.painThreshold) / cognition.painThreshold
    const rawPenalty = cognition.penaltyScale * Math.log(1 + excess) * marketConfig.pricePainWeight * archetype.priceElasticity * 0.05
    prob = Math.max(prob - Math.min(rawPenalty, cognition.maxPenaltyCap), archetype.baseBuyProbability * 0.3)
  }

  // Trust penalty
  const avgRiskAversion = 0.5
  const trustPenalty = (1 - productSignals.trustSignal) * avgRiskAversion * marketConfig.trustWeight * 0.05
  prob = Math.max(prob - trustPenalty, archetype.baseBuyProbability * 0.3)

  // Need fit boost — capped contribution
  const needBoost = Math.min(
    0.5 * productSignals.problemSeverity * marketConfig.needMatchWeight * 0.05,
    archetype.baseBuyProbability * 0.25  // need boost capped at 25% of base
  )
  prob = Math.min(prob + needBoost, 0.92)

  // HARD CEILING: final math probability cannot exceed baseBuyProbability × 1.3
  // This ensures the ceiling set by archetypeEngine (via getModelCategoryCeiling) is respected
  // even after all boosts are applied.
  const hardCeiling = Math.min(archetype.baseBuyProbability * 1.3, 0.92)
  return Math.min(prob, hardCeiling)
}