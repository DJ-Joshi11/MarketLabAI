import { UserSimConfig, MarketSegmentConfig, PersonaArchetype, ArchetypeAnalysis, BusinessModelDetail } from "./marketSegmentConfig"
import { ProductSignals } from "./perceptionParser"

// ─────────────────────────────────────────────────────────────────────────────
// ARCHETYPE ENGINE — Per-model, per-category behavioral archetype generation
//
// Architecture:
// - Each business model × category combination gets a UNIQUE archetype prompt
// - The LLM is given rich category context (FMCG psychology ≠ SaaS psychology)
// - Model context explains WHO the archetypes ARE (companies vs consumers vs diners)
// - Conversion anchors calibrate realistic buy probability ranges per model type
// - Reality ceiling prevents LLM optimism from inflating numbers
// ─────────────────────────────────────────────────────────────────────────────

export async function generateArchetypesForModel(
  config: UserSimConfig,
  marketConfig: MarketSegmentConfig,
  productSignals: ProductSignals,
  businessModel?: BusinessModelDetail
): Promise<ArchetypeAnalysis> {

  const priceSensitivityLevel = marketConfig.pricePainWeight > 3 ? "very high" : marketConfig.pricePainWeight > 2 ? "moderate" : "low"
  const socialLevel = marketConfig.socialBoostWeight > 0.5 ? "highly social and peer-driven" : "relatively independent"

  // Geography income context
  const geo = (config.geography || "").toLowerCase()
  const isIndia = geo.includes("india") || geo.includes("bangalore") || geo.includes("bengaluru") ||
    geo.includes("mumbai") || geo.includes("delhi") || geo.includes("pune") || geo.includes("hyderabad") || geo.includes("chennai")
  const isUS = geo.includes("united states") || geo.includes("usa") || geo.includes("america")
  const isEurope = geo.includes("europe") || geo.includes("uk") || geo.includes("germany")

  const effectivePrice = businessModel?.pricePerUnit ?? config.price ?? 50

  const incomeContext = isIndia
    ? `Middle Class India monthly household income: ₹40,000–120,000/mo (~$480–1,440/mo). Product/service at $${effectivePrice} = ₹${Math.round(effectivePrice * 84)} = ${Math.round((effectivePrice * 84) / 60000 * 100)}% of median monthly income.`
    : isUS
    ? `US middle class monthly income: $4,000–8,000/mo. Product at $${effectivePrice} = ${Math.round(effectivePrice / 60 * 100)}% of median monthly income.`
    : isEurope
    ? `European middle class monthly income: €2,500–5,000/mo. Product at $${effectivePrice} is a moderate discretionary spend.`
    : `Typical monthly income for ${config.incomeSegment} in ${config.geography}. Evaluate $${effectivePrice} as a fraction of that income.`

  const modelType = businessModel?.modelType ?? "B2C"

  // Multi-channel context
  const channels = config.primaryChannels ?? (config.primaryChannel ? [config.primaryChannel] : ["Social Media"])
  const channelContext = channels.length > 1
    ? `Marketing channels: ${channels.join(", ")} — multi-channel reach affects discovery patterns`
    : `Primary channel: ${channels[0]}`

  // Age targeting context
  const ageContext = config.resolvedAgeRange || config.ageRange
    ? `Target Age Range: ${config.resolvedAgeRange || config.ageRange} — factor this into archetype demographics and buying psychology`
    : "Age range not specified — cover the full likely demographic for this product and market"

  const modelContext = businessModel ? buildModelContext(businessModel, effectivePrice) : ""
  const conversionAnchor = buildConversionAnchor(config, businessModel)
  const archetypePersonaDefinition = getArchetypePersonaDefinition(modelType, config.geography)
  const categoryPsychologyContext = getCategoryPsychologyContext(config.category, modelType)

  const prompt = `You are a consumer/buyer behavior researcher with deep expertise in ${config.geography} markets.
Define exactly 5 realistic ${modelType} archetypes for this SPECIFIC product in this SPECIFIC market.

${archetypePersonaDefinition}

MARKET: ${config.geography} | Income: ${config.incomeSegment}
Market traits: ${socialLevel}, price sensitivity is ${priceSensitivityLevel}
${channelContext}
${ageContext}

INCOME REALITY CHECK:
${incomeContext}

PRODUCT: ${config.productName} — ${config.productDescription}
Category: ${config.category} | ${businessModel ? `Model price: $${effectivePrice}` : `Price: $${effectivePrice}`}
Brand Awareness: ${config.brandAwarenessLevel} | Current solution buyers use: "${config.currentSolution ?? "Not specified"}"

PRODUCT PERCEPTION (AI-scored):
- Functional Benefit: ${Math.round(productSignals.functionalBenefit * 100)}%
- Trust Signal: ${Math.round(productSignals.trustSignal * 100)}%
- Problem Severity: ${Math.round(productSignals.problemSeverity * 100)}%
- Status Signal: ${Math.round(productSignals.statusSignal * 100)}%
- Novelty: ${Math.round(productSignals.noveltyLevel * 100)}%

CATEGORY PSYCHOLOGY:
${categoryPsychologyContext}

${modelContext}

${conversionAnchor}

For each archetype be brutally honest — answer these before assigning probabilities:
1. Does this archetype actually have budget for $${effectivePrice} in ${config.geography}?
2. Is their problem urgent enough to act THIS month, not "someday"?
3. Does a ${config.brandAwarenessLevel}-awareness brand pass their trust filter?
4. Is there a cheaper/easier alternative they already use daily?
5. Would they complete the full purchase/signup/contract, or just browse?

Name archetypes SPECIFICALLY for this category + model combination.
DO NOT use generic names like "Early Adopter" or "Laggard".
Use real buyer type names: "Bangalore IT Professional", "Budget-First Startup Founder", "Food Explorer Who Reviews on Instagram", etc.

Return ONLY this JSON — no explanation, no markdown:
{
  "archetypes": [
    {
      "name": "<specific, descriptive name for this exact buyer type in ${config.geography}>",
      "description": "<1 sentence: who they are, their relationship to this product category>",
      "populationShare": <0 to 1, must sum to 1 across all 5>,
      "baseBuyProbability": <CAREFULLY CALIBRATED per conversion rules below — be realistic and grounded>,
      "buyReason": "<specific reason referencing actual price/income/use-case/competitor gap>",
      "rejectReason": "<honest barrier: price vs income, brand trust, alternatives, urgency>",
      "socialMultiplier": <peer influence amplification — 0.8 to 2.0>,
      "priceElasticity": <price sensitivity for this specific buyer — 0.5 to 3.0>
    }
  ],
  "dominantBarrier": "<the single biggest friction preventing purchase for this ${modelType} in ${config.geography}>",
  "dominantDriver": "<the single strongest purchase trigger for this ${modelType} in ${config.geography}>",
  "overallSentiment": "<positive|mixed|negative>"
}`

  try {
    const response = await fetch("https://router.huggingface.co/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.HF_API_TOKEN}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: "meta-llama/Llama-3.1-8B-Instruct",
        messages: [{ role: "user", content: prompt }],
        max_tokens: 1200,
        temperature: 0.2
      })
    })

    const data = await response.json()
    if (!response.ok || data?.error) {
      throw new Error(`HF chat error: ${data?.error ?? response.status}`)
    }
    const rawText = data.choices?.[0]?.message?.content ?? ""
    console.log(`[ArchetypeEngine] ${modelType}/${config.category} raw:`, rawText.slice(0, 200))

    const cleaned = rawText.replace(/```json|```/g, "").trim()
    const jsonMatch = cleaned.match(/\{[\s\S]*\}/)
    if (!jsonMatch) throw new Error("No JSON in archetype response")

    const parsed = JSON.parse(jsonMatch[0]) as ArchetypeAnalysis

    // Normalize population shares to sum to 1
    const totalShare = parsed.archetypes.reduce((sum, a) => sum + a.populationShare, 0)
    parsed.archetypes = parsed.archetypes.map(a => ({
      ...a,
      populationShare: a.populationShare / totalShare,
      // Physical clamps only
      baseBuyProbability: Math.min(Math.max(a.baseBuyProbability, 0.005), 0.95),
      socialMultiplier: Math.min(Math.max(a.socialMultiplier, 0.1), 3.0),
      priceElasticity: Math.min(Math.max(a.priceElasticity, 0.1), 4.0)
    }))

    // Weighted avg check
    const weightedAvgProb = parsed.archetypes.reduce(
      (sum, a) => sum + a.baseBuyProbability * a.populationShare, 0
    )
    console.log(`[ArchetypeEngine] ${modelType}/${config.category} weighted avg buy prob: ${(weightedAvgProb * 100).toFixed(1)}%`)

    // Per-model + per-category reality ceiling — further reduced for cold/low awareness
    const baseCeiling = getModelCategoryCeiling(modelType, config.category)
    const awarenessReduction = config.brandAwarenessLevel === "None" ? 0.35
      : config.brandAwarenessLevel === "Low" ? 0.55
      : config.brandAwarenessLevel === "Medium" ? 0.80
      : 1.0
    const realityCeiling = baseCeiling * awarenessReduction
    if (weightedAvgProb > realityCeiling) {
      const scaleFactor = realityCeiling / weightedAvgProb
      console.log(`[ArchetypeEngine] ${modelType}: scaling down by ${scaleFactor.toFixed(2)}x (ceiling ${(realityCeiling * 100).toFixed(0)}%)`)
      parsed.archetypes = parsed.archetypes.map(a => ({
        ...a,
        baseBuyProbability: Math.max(a.baseBuyProbability * scaleFactor, 0.005)
      }))
    }

    return parsed

  } catch (err) {
    console.log(`[ArchetypeEngine] ${modelType}/${config.category} failed, using fallback:`, err)
    return buildFallback(modelType, config)
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// CATEGORY PSYCHOLOGY CONTEXT
//
// This is the core of Fix #5 — each category gets psychologically accurate
// buying behavior context so archetypes are grounded in real consumer science.
// ─────────────────────────────────────────────────────────────────────────────

function getCategoryPsychologyContext(category: string, modelType: string): string {
  const cat = category.toLowerCase()

  // FMCG / Consumer Packaged Goods
  if (cat.includes("fmcg") || cat.includes("consumer goods") || cat.includes("cpg") || cat.includes("packaged")) {
    return `FMCG PSYCHOLOGY: Purchase decisions are habitual and low-involvement (Ehrenberg-Bass, 1988). Brand switching happens at ~20% per quarter. Price elasticity is high (-2.5 to -4.5 for commodities, Völckner & Hofmann 2007). Loyalty is category-driven, not brand-driven for most segments. Discovery happens at point of sale — shelf visibility matters more than advertising in established categories. For D2C FMCG in India/emerging markets, trial is the biggest hurdle — once trialed, repeat is high if quality holds.`
  }

  // Restaurant / Food & Beverage
  if (cat.includes("restaurant") || cat.includes("food") || cat.includes("f&b") || cat.includes("cafe") || cat.includes("beverage")) {
    return `RESTAURANT/F&B PSYCHOLOGY: Discovery is highly WOM-driven in Indian cities (Zomato/Swiggy ratings + Instagram + friend referrals). Trial barrier is lower than most categories — food purchase is low-commitment ($5–30). Repeat is conditional on experience quality. Regular diners form habits within 3 visits. Premium dining: occasion-driven with higher average ticket. QSR/casual: convenience and value-for-money dominate. Gen Z over-indexes on aesthetics and Instagram-worthiness. Office lunch crowd is high-frequency but price-sensitive. Weekend family dining has higher ATS but lower frequency.`
  }

  // Tech / Software / Hardware
  if (cat.includes("tech") || cat.includes("software") || cat.includes("hardware") || cat.includes("app") || cat.includes("saas")) {
    return `TECH PSYCHOLOGY: Early adopters (Rogers, 1962) represent ~13.5% in tech — higher in metro markets. Trust in unknown tech brands is critically low — users rely heavily on review sites (G2, Capterra, Reddit) and peer recommendations. Switching costs matter — once integrated into workflow, churn is low. Free tier / trial dramatically reduces barrier. Feature-to-price evaluation is explicit, not emotional. In B2B tech: procurement is committee-driven with economic buyer ≠ technical evaluator. In India: strong preference for freemium models before paid commitment.`
  }

  // Luxury / Premium / Fashion
  if (cat.includes("luxury") || cat.includes("premium") || cat.includes("fashion") || cat.includes("lifestyle")) {
    return `LUXURY PSYCHOLOGY: Veblen goods — price signals quality and exclusivity (Leibenstein, 1950). Status display drives purchase far more than functional utility. Brand heritage and aspirational identity are primary buying triggers. Price sensitivity is NEGATIVE for core luxury buyers (higher price = more desirable). However, accessible luxury (₹3,000–15,000 segment in India) has strong aspirational but price-bounded buyers. Social proof from visible influencers and celebrities is the primary discovery mechanism. Gifting occasions (Diwali, birthdays) spike purchase events significantly.`
  }

  // Health / Wellness / Fitness
  if (cat.includes("health") || cat.includes("wellness") || cat.includes("fitness") || cat.includes("medical")) {
    return `HEALTH/WELLNESS PSYCHOLOGY: Problem severity drives urgency — health buyers act faster when pain is acute vs chronic. Trust and credibility are paramount (Fogg, 2003) — doctor endorsements, clinical proof, and certifications reduce perceived risk significantly. Subscription churn is high if results aren't felt within 30 days. Price sensitivity varies by problem severity: pain relief has low elasticity, beauty/wellness supplements have moderate. Health anxiety creates strong consideration triggers but buyer remorse and skepticism are also higher. In India: Ayurvedic/natural positioning outperforms pharma framing for preventive wellness.`
  }

  // Education / EdTech
  if (cat.includes("education") || cat.includes("edtech") || cat.includes("learning") || cat.includes("course") || cat.includes("training")) {
    return `EDTECH PSYCHOLOGY: Aspirational purchases — buyers invest in future outcomes, not present features. Intent-to-completion gap is severe: online course completion rates are 5–15% (MIT OpenCourseWare data). Job outcomes and salary improvement are the #1 stated motivation. Price sensitivity is high for self-paid individual learners; lower when employer pays. Social proof (alumni testimonials, placement records) is the dominant trust signal. In India: certificate/degree credentialing from recognizable institutions dramatically increases conversion. Exam-prep and job-linked courses have near-zero elasticity. Hobby/interest courses have very high elasticity.`
  }

  // B2B / Enterprise / Professional Services
  if (cat.includes("b2b") || cat.includes("enterprise") || cat.includes("professional") || modelType === "B2B") {
    return `B2B PSYCHOLOGY: Rational ROI evaluation dominates over emotional buying (Anderson & Narus, 1998). Multiple stakeholders mean consensus building is as important as product fit. Champion + economic buyer + end user = separate personas with different objections. Sales cycle length is determined by deal size and organizational complexity. Trust is built through case studies, references, and security certifications — not ads. Risk aversion is high: "no one gets fired for buying IBM" still applies. Trial/POC dramatically reduces perceived risk. Price is evaluated vs cost of alternative (build vs buy, current vendor, manual process).`
  }

  // Marketplace / Platform
  if (cat.includes("marketplace") || cat.includes("platform")) {
    return `MARKETPLACE PSYCHOLOGY: Chicken-and-egg problem dominates early stage — buyers won't come without sellers and vice versa. Network effects create exponential value after critical mass (Rochet & Tirole, 2003). Trust between strangers requires strong platform guarantees (reviews, escrow, identity verification). Price sensitivity on transaction fees is real for high-volume sellers. Liquidity is the product — a marketplace with 10 sellers in your city is worthless, one with 500 is transformative. Acquisition is primarily SEO + word of mouth in category once established.`
  }

  // Default / General
  return `GENERAL CONSUMER PSYCHOLOGY: Purchase decisions follow Howard-Sheth model — problem recognition → information search → evaluation → purchase. Brand awareness and trust are the primary barriers for new entrants. Social proof (reviews, ratings) reduces perceived risk significantly. Price-to-value perception is category-relative, not absolute. Habit formation takes 3–5 repeat purchases. Marketing channel effectiveness varies sharply by demographic and geography.`
}

// ─────────────────────────────────────────────────────────────────────────────
// PER-MODEL + PER-CATEGORY REALITY CEILING
//
// More granular than before — FMCG B2C has different ceiling than B2B SaaS
// ─────────────────────────────────────────────────────────────────────────────

function getModelCategoryCeiling(modelType: string, category: string): number {
  const cat = category.toLowerCase()

  // Special high-frequency categories can have higher ceilings
  const isFMCG = cat.includes("fmcg") || cat.includes("food") || cat.includes("consumer goods")
  const isImpulse = cat.includes("restaurant") || cat.includes("cafe") || cat.includes("retail")

  switch (modelType) {
    case "B2B":        return 0.18   // 10–25% of pipeline converts
    case "SaaS":       return 0.22   // 15–25% trial-to-paid
    case "Restaurant": return isImpulse ? 0.28 : 0.20   // high foot traffic converts higher
    case "Marketplace":return 0.16   // early stage: 8–18%
    case "D2C":        return isFMCG ? 0.30 : 0.25
    case "Franchise":  return 0.12   // high commitment: 5–15%
    case "B2B2C":      return 0.20
    case "Offline_Retail": return isImpulse ? 0.30 : 0.22
    case "Subscription_Box": return 0.20
    case "B2C":        return isFMCG ? 0.35 : 0.25
    default:           return 0.25
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// ARCHETYPE PERSONA DEFINITION — what KIND of entity the archetype is per model
// ─────────────────────────────────────────────────────────────────────────────

function getArchetypePersonaDefinition(modelType: string, geography: string): string {
  switch (modelType) {
    case "B2B":
      return `IMPORTANT: Archetypes are COMPANIES or BUSINESS DECISION-MAKERS in ${geography}, NOT individual consumers.
Each archetype = a type of business/role: "Champion SMB Owner", "Cautious IT Manager", "Budget-Constrained Startup Founder", "Enterprise Procurement Team", "Not-a-Fit Company".
Think: company size, budget authority, procurement complexity, stakeholder count, urgency of the business problem.`

    case "SaaS":
      return `Archetypes are INDIVIDUAL USERS or TEAMS evaluating a software product in ${geography}.
Each archetype = a type of SaaS evaluator: "Power User", "Pragmatic Team Lead", "Free-Tier Maximizer", "Trial Abandoner", "ROI-Focused Buyer".
Think: their daily workflow, how they discover tools, what their trial looks like, what makes them hit "upgrade".`

    case "Restaurant":
      return `Archetypes are DINING CONSUMERS in ${geography}.
Each archetype = a real type of restaurant customer in this specific city: "Instagram Foodie", "Office Lunch Regular", "Weekend Family Diner", "Budget-First Student", "Delivery-Only User".
Think: dining frequency, how they discover new restaurants, price per cover tolerance, what drives repeat visits vs one-time.`

    case "Marketplace":
      return `Archetypes are PLATFORM PARTICIPANTS (buyers AND/OR sellers) in ${geography}.
Each archetype = a type of marketplace user: "Active Transactor", "Browse-Never-Buy", "Power Seller", "Trust-Seeker", "Casual Browser".
Think: network effect dependency, liquidity risk perception, transaction frequency, what makes them complete a deal vs abandon.`

    case "Franchise":
      return `Archetypes are POTENTIAL FRANCHISEES in ${geography} — investors/entrepreneurs evaluating buying a franchise.
Each archetype: "Entrepreneurial First-Timer", "Experienced Multi-Unit Operator", "Corporate Employee Going Independent", "Capital-Heavy Passive Investor", "Unsuitable Candidate".
Think: available capital, risk appetite, operational hands-on-ness, expected payback period.`

    case "D2C":
      return `Archetypes are DIRECT-TO-CONSUMER buyers in ${geography} for this specific product.
Each archetype = a real type of online/D2C buyer: use actual demographic names like "Bangalore Millennial Professional", "Price-Comparing Housewife", "First-Time Online Buyer", "Brand-Loyal Repeat Customer".
Think: how they discover D2C brands, what convinces them to buy from an unknown brand, return behavior, repeat rate.`

    default:
      return `Archetypes are CONSUMERS in ${geography} for this specific ${modelType} product.
Use real, specific persona names relevant to this product and geography — not generic "Early Adopter" labels.
Think: their daily life, how they'd encounter this product, what would convince or deter them.`
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// MODEL CONTEXT — tells LLM what "buying" means in this specific model
// ─────────────────────────────────────────────────────────────────────────────

function buildModelContext(bm: BusinessModelDetail, price: number): string {
  const lines = [
    `BUSINESS MODEL: ${bm.modelType}`,
    `Pricing: ${bm.pricingStructure}`,
    `Revenue unit: ${bm.primaryRevenueUnit}`,
    `Sales cycle: ${bm.salesCycleMonths} months from awareness to purchase`,
    `Monthly churn: ${(bm.churnRateMonthly * 100).toFixed(1)}%`,
    `LLM summary: ${bm.llmSummary}`,
    ``
  ]

  if (bm.modelType === "B2B") {
    lines.push(`B2B SPECIFICS: A "buy" = signing a contract worth ~$${bm.avgContractValueAnnual ?? price * 12}/year.`)
    lines.push(`${bm.dealInfluencers ?? 3} stakeholders involved. Sales cycle ${bm.salesCycleMonths}mo.`)
    lines.push(`baseBuyProbability = % of companies that sign a contract (NOT individual consumer logic).`)
  } else if (bm.modelType === "SaaS") {
    lines.push(`SAAS: A "buy" = converting from trial/awareness to paid subscriber.`)
    lines.push(`Trial conversion: ~${bm.trialConversionRate ? Math.round(bm.trialConversionRate * 100) + "%" : "15%"}. Churn ${(bm.churnRateMonthly * 100).toFixed(1)}%/mo.`)
  } else if (bm.modelType === "Restaurant") {
    lines.push(`RESTAURANT: A "buy" = becoming a regular customer (~${bm.revenueMultiplier ?? 2}x visits/month).`)
    lines.push(`Avg transaction: $${bm.avgTransactionSize ?? price}/visit. Table turns: ${bm.tableturnsPerDay ?? 2.5}/day.`)
    lines.push(`baseBuyProbability = % of nearby population who become regulars (NOT trial visitors).`)
  } else if (bm.modelType === "Marketplace") {
    lines.push(`MARKETPLACE: A "buy" = becoming an active transacting user.`)
    lines.push(`Take rate: ${bm.takeRatePct ?? 15}%. Network threshold: ~${bm.liquidityThresholdUsers ?? 500} users.`)
  } else if (bm.modelType === "Franchise") {
    lines.push(`FRANCHISE: A "buy" = committing to upfront fee of $${bm.franchiseFeeUpfront ?? price}.`)
    lines.push(`Royalty: ${bm.royaltyRatePct ?? 6}%. Expected unit revenue: ~$${bm.avgUnitRevenue ?? price * 10}/month.`)
  } else if (bm.modelType === "D2C") {
    lines.push(`D2C: A "buy" = completing first purchase online, then repeat ${(bm.repeatPurchaseMonthly * 100).toFixed(0)}% chance/month.`)
    lines.push(`Cold traffic conversion 0.5–2%. Trust and social proof are the biggest barriers for new D2C brands.`)
  }

  return lines.join("\n")
}

// ─────────────────────────────────────────────────────────────────────────────
// CONVERSION ANCHOR — model-specific probability calibration rules for LLM
// ─────────────────────────────────────────────────────────────────────────────

function buildConversionAnchor(config: UserSimConfig, bm?: BusinessModelDetail): string {
  const modelType = bm?.modelType ?? "B2C"
  const price = bm?.pricePerUnit ?? config.price ?? 50

  switch (modelType) {
    case "B2B":
      return `PROBABILITY CALIBRATION FOR B2B:
- Cold outreach to meeting: 1–5% of companies
- SMB trial to paid: 15–25% | Enterprise: 8–15%
- baseBuyProbability = % of companies in this segment that SIGN A CONTRACT
- SMB B2B realistic range: 10–25%. Enterprise: 5–15%.
- Never apply consumer impulse logic. Buying here = ROI calculation + approval process.`

    case "SaaS":
      return `PROBABILITY CALIBRATION FOR SAAS:
- Organic/content to trial: 2–8%
- Free trial to paid: 15–25% SMB tools, 8–15% enterprise
- baseBuyProbability = % of aware users who become PAYING customers (not trial signups)
- Monthly churn eats into LTV — factor urgency of problem into first conversion
- Realistic weighted avg: 10–22%`

    case "Restaurant":
      return `PROBABILITY CALIBRATION FOR RESTAURANT:
- % of local population TRYING a new restaurant year 1: 5–20%
- % becoming REGULARS (3+ visits/year): 2–10% of local population
- baseBuyProbability = becoming a regular, not a one-time visitor
- Strong WOM in urban India can push trial to 15–25%
- Realistic weighted avg: 8–20% for new urban restaurant`

    case "Marketplace":
      return `PROBABILITY CALIBRATION FOR MARKETPLACE:
- % of target users REGISTERING: 5–20%
- % who transact at least once: 30–60% of registered
- baseBuyProbability = % of target segment who become ACTIVE transacting users
- Early stage: chicken-and-egg creates extra friction
- Realistic weighted avg: 8–18%`

    case "Franchise":
      return `PROBABILITY CALIBRATION FOR FRANCHISE:
- Inquiry to signed agreement: 5–20%
- Most leads lack capital or operational commitment
- baseBuyProbability = chance this investor type SIGNS franchise agreement
- Realistic weighted avg: 5–15%`

    case "D2C":
      return `PROBABILITY CALIBRATION FOR D2C:
- Cold traffic to purchase (completely unknown brand): 0.3–1.5% — this is reality
- Warm audience (existing followers/email): 2–6%
- Strong need + social proof + affordable price: 4–12%
- baseBuyProbability = % who make a FIRST purchase from an unknown brand (not just visit)
- CRITICAL: If brandAwarenessLevel is "None" or "Low", the weighted avg MUST stay 2–8%
- Only reach 10–18% if brand has Medium/High awareness AND strong social proof
- Realistic weighted avg for cold-start unknown brand: 2–8%`

    default:
      return `PROBABILITY CALIBRATION FOR ${modelType}:
- Cold traffic to purchase (unknown brand, None/Low awareness): 0.5–3%
- Moderate awareness + strong need: 5–12%
- High awareness + strong need + affordable: 12–22%
- Only exceed 20% if archetype has urgent need AND brand has Medium/High awareness
- Realistic weighted avg for cold-start brand: 3–10%`
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// FALLBACKS — used only when LLM fails entirely
// ─────────────────────────────────────────────────────────────────────────────

function buildFallback(modelType: string, config: UserSimConfig): ArchetypeAnalysis {
  switch (modelType) {
    case "B2B":
      return {
        archetypes: [
          { name: "Champion SMB", description: "Small business owner actively seeking this solution", populationShare: 0.15, baseBuyProbability: 0.20, buyReason: "Clear ROI, solves a daily operational pain", rejectReason: "Needs proof of concept before committing budget", socialMultiplier: 1.3, priceElasticity: 0.9 },
          { name: "Cautious Decision Maker", description: "Mid-level manager needing leadership approval", populationShare: 0.25, baseBuyProbability: 0.10, buyReason: "Good fit but requires internal justification process", rejectReason: "Procurement cycle and approval chain slows everything", socialMultiplier: 1.1, priceElasticity: 1.2 },
          { name: "Budget-Constrained Founder", description: "Bootstrapped startup founder watching every dollar", populationShare: 0.30, baseBuyProbability: 0.06, buyReason: "Would buy if free trial or strong ROI case exists", rejectReason: "Too expensive vs alternatives at current burn", socialMultiplier: 1.0, priceElasticity: 1.9 },
          { name: "Enterprise Evaluator", description: "Enterprise procurement team running formal evaluation", populationShare: 0.20, baseBuyProbability: 0.04, buyReason: "Strong product-market fit after RFP and security review", rejectReason: "Long procurement cycle, may choose incumbent vendor", socialMultiplier: 0.9, priceElasticity: 0.7 },
          { name: "Not a Fit", description: "Companies for whom the product is not relevant", populationShare: 0.10, baseBuyProbability: 0.01, buyReason: "Extremely unlikely unless product pivots", rejectReason: "Wrong use case or already solved internally", socialMultiplier: 0.8, priceElasticity: 2.5 }
        ],
        dominantBarrier: "Sales cycle length and procurement complexity",
        dominantDriver: "Clear ROI demonstration and operational problem severity",
        overallSentiment: "mixed"
      }

    case "SaaS":
      return {
        archetypes: [
          { name: "Power User Convert", description: "Developer or power user who immediately sees value in trial", populationShare: 0.10, baseBuyProbability: 0.22, buyReason: "Product fits workflow perfectly, trial convinced them", rejectReason: "Only if a full-featured free tier exists", socialMultiplier: 1.4, priceElasticity: 0.7 },
          { name: "Pragmatic Trialist", description: "Professional who evaluates tools methodically before paying", populationShare: 0.25, baseBuyProbability: 0.15, buyReason: "Trial proved clear time savings or workflow improvement", rejectReason: "Alternatives exist at lower price or already in stack", socialMultiplier: 1.2, priceElasticity: 1.2 },
          { name: "Budget Watcher", description: "Team lead monitoring SaaS spend carefully", populationShare: 0.30, baseBuyProbability: 0.08, buyReason: "Would pay if ROI is quantifiable in first 30 days", rejectReason: "Price not justified vs current workflow", socialMultiplier: 1.1, priceElasticity: 1.8 },
          { name: "Passive Trialist", description: "Signs up out of curiosity, rarely converts to paid", populationShare: 0.25, baseBuyProbability: 0.03, buyReason: "Converts only if product solves an immediate pain point", rejectReason: "Never reaches aha moment, account goes cold", socialMultiplier: 0.9, priceElasticity: 2.2 },
          { name: "Price Avoider", description: "Seeks free alternatives at all costs", populationShare: 0.10, baseBuyProbability: 0.01, buyReason: "No free alternative exists in this exact niche", rejectReason: "Will always find a free or open-source substitute", socialMultiplier: 0.8, priceElasticity: 3.0 }
        ],
        dominantBarrier: "Price vs free alternatives and trial-to-paid friction",
        dominantDriver: "Clear workflow improvement proven during trial",
        overallSentiment: "mixed"
      }

    case "Restaurant":
      return {
        archetypes: [
          { name: "Food Explorer", description: "Active foodie who tries new restaurants regularly and reviews online", populationShare: 0.15, baseBuyProbability: 0.32, buyReason: "Loves trying new places, shares on social media", rejectReason: "Only if location is truly inconvenient", socialMultiplier: 1.8, priceElasticity: 0.7 },
          { name: "Regular Diner", description: "Working professional who eats out 2–3x/week", populationShare: 0.30, baseBuyProbability: 0.16, buyReason: "Convenient location and reliable quality becomes a habit", rejectReason: "Sticks to favorites unless strongly recommended", socialMultiplier: 1.4, priceElasticity: 1.1 },
          { name: "Occasion Visitor", description: "Visits restaurants primarily for special occasions", populationShare: 0.25, baseBuyProbability: 0.09, buyReason: "Good for client dinners or birthday celebrations", rejectReason: "Not in regular weekly dining rotation", socialMultiplier: 1.2, priceElasticity: 0.8 },
          { name: "Budget Diner", description: "Price-first diner who compares value carefully", populationShare: 0.20, baseBuyProbability: 0.05, buyReason: "Would come for a lunch special or Zomato deal", rejectReason: "Price per cover doesn't fit regular budget", socialMultiplier: 1.0, priceElasticity: 2.1 },
          { name: "Home Cook / Delivery Only", description: "Prefers cooking at home or ordering delivery exclusively", populationShare: 0.10, baseBuyProbability: 0.02, buyReason: "Only for a very special occasion with others", rejectReason: "Doesn't dine out regardless of quality", socialMultiplier: 0.8, priceElasticity: 2.5 }
        ],
        dominantBarrier: "Competition from established dining options and delivery apps",
        dominantDriver: "Food quality and word-of-mouth from food explorers",
        overallSentiment: "mixed"
      }

    default:
      return {
        archetypes: [
          { name: "Early Enthusiast", description: "Problem-aware buyer who acts quickly when solution appears", populationShare: 0.10, baseBuyProbability: 0.24, buyReason: "Excited by solving the problem, has disposable income", rejectReason: "May churn if product doesn't deliver immediately", socialMultiplier: 1.5, priceElasticity: 0.8 },
          { name: "Pragmatic Buyer", description: "Buys only if it clearly solves their problem better than alternatives", populationShare: 0.25, baseBuyProbability: 0.15, buyReason: "Good functional value if price is justified by outcome", rejectReason: "Needs more social proof or comparison before committing", socialMultiplier: 1.2, priceElasticity: 1.2 },
          { name: "Social Follower", description: "Waits to see if peers and influencers adopt first", populationShare: 0.30, baseBuyProbability: 0.09, buyReason: "Friends are using it and vouching for its quality", rejectReason: "No social proof at this price for an unknown brand", socialMultiplier: 1.9, priceElasticity: 1.0 },
          { name: "Cautious Skeptic", description: "Distrusts new brands, needs strong evidence and reviews", populationShare: 0.25, baseBuyProbability: 0.04, buyReason: "Strong reviews accumulated over time build enough trust", rejectReason: "Unknown brand at this price is a hard no right now", socialMultiplier: 1.1, priceElasticity: 1.8 },
          { name: "Price Avoider", description: "Actively seeks free or cheaper alternatives", populationShare: 0.10, baseBuyProbability: 0.02, buyReason: "Absolutely no cheaper alternative exists in the market", rejectReason: "Will always find a cheaper or free option", socialMultiplier: 0.9, priceElasticity: 2.8 }
        ],
        dominantBarrier: "High price vs alternatives and low brand trust",
        dominantDriver: "Functional benefit and peer adoption",
        overallSentiment: "mixed"
      }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// LEGACY WRAPPER — kept for backward compat
// ─────────────────────────────────────────────────────────────────────────────

export async function generateArchetypes(
  config: UserSimConfig,
  marketConfig: MarketSegmentConfig,
  productSignals: ProductSignals
): Promise<ArchetypeAnalysis> {
  const primaryModel = Array.isArray(config.businessModels) && config.businessModels.length > 0
    ? config.businessModels[0] as any as BusinessModelDetail
    : undefined
  return generateArchetypesForModel(config, marketConfig, productSignals, primaryModel)
}