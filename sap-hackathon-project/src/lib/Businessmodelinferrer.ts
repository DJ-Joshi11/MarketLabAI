import { BusinessModelDetail, BusinessModelType } from "./marketSegmentConfig"

// ─────────────────────────────────────────────────────────────────────────────
// CURRENCY DETECTION — derives symbol + code from geography
// ─────────────────────────────────────────────────────────────────────────────
function detectCurrencyLocal(geography: string): { symbol: string; code: string; name: string } {
  const g = (geography ?? "").toLowerCase()
  if (g.includes("india") || g.includes("bangalore") || g.includes("bengaluru") ||
      g.includes("mumbai") || g.includes("delhi") || g.includes("chennai") ||
      g.includes("hyderabad") || g.includes("pune") || g.includes("kolkata"))
    return { symbol: "₹", code: "INR", name: "Indian Rupees" }
  if (g.includes("uk") || g.includes("united kingdom") || g.includes("london") ||
      g.includes("britain") || g.includes("england"))
    return { symbol: "£", code: "GBP", name: "British Pounds" }
  if (g.includes("europe") || g.includes("germany") || g.includes("france") ||
      g.includes("spain") || g.includes("italy") || g.includes("netherlands") ||
      g.includes("berlin") || g.includes("paris") || g.includes("amsterdam"))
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

// ─────────────────────────────────────────────────────────────────────────────
// SaaS MONTHLY PRICE NORMALISER
// The user may have entered an annual price (e.g. ₹18,000/year).
// For SaaS the MRR loop uses pricePerUnit as MONTHLY charge per subscriber.
// If the LLM returns a large annual-looking number, divide by 12.
// Heuristic: if resolved price is > 5× the monthly hint AND hint looks annual, normalise.
// ─────────────────────────────────────────────────────────────────────────────
function normaliseSaaSMonthlyPrice(resolvedPrice: number, priceHint: number, userDescription: string): number {
  const desc = userDescription.toLowerCase()
  const looksAnnual = desc.includes("/year") || desc.includes("per year") ||
    desc.includes("annual") || desc.includes("yearly") || desc.includes("/yr")
  if (looksAnnual && resolvedPrice > priceHint * 3) {
    // LLM likely returned annual value — convert to monthly
    const monthly = Math.round(resolvedPrice / 12)
    console.log("[BusinessModelInferrer] SaaS: detected annual price, converting to monthly:", resolvedPrice, "->", monthly)
    return monthly
  }
  return resolvedPrice
}

// ─────────────────────────────────────────────────────────────────────────────
// BUSINESS MODEL INFERRER
//
// Takes the user's free-text business model description and the model types
// they selected, and asks the LLM to extract all structured parameters.
//
// CRITICAL DESIGN PRINCIPLE:
// ALL numeric values are LLM-decided. We do NOT hardcode any business logic.
// Safety clamps only block physically impossible outputs:
//   - No negative prices
//   - No churn > 100%
//   - No take rates > 100%
//   - No sales cycle < 0 months
// Everything else: the LLM decides based on real-world knowledge of that
// business model type in that geography and market.
// ─────────────────────────────────────────────────────────────────────────────

async function callLLM(prompt: string, maxTokens: number = 1200): Promise<string> {
  const response = await fetch("https://router.huggingface.co/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.HF_API_TOKEN}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model: "meta-llama/Llama-3.1-8B-Instruct",
      messages: [{ role: "user", content: prompt }],
      max_tokens: maxTokens,
      temperature: 0.1
    })
  })
  const data = await response.json()
  if (!response.ok || data?.error) {
    throw new Error(`HF chat error: ${data?.error ?? response.status}`)
  }
  return data.choices?.[0]?.message?.content ?? ""
}

// ─────────────────────────────────────────────────────────────────────────────
// FALLBACK VALUES — used ONLY when LLM call fails entirely
// These are intentionally conservative and generic.
// ─────────────────────────────────────────────────────────────────────────────

function fallbackForModelType(
  modelType: BusinessModelType,
  price: number
): BusinessModelDetail {
  const base: BusinessModelDetail = {
    modelType,
    primaryRevenueUnit: "per sale",
    pricePerUnit: price,
    pricingStructure: `$${price} flat`,
    revenueMultiplier: 1,
    salesCycleMonths: 1,
    churnRateMonthly: 0,
    expansionRevenueRate: 0,
    repeatPurchaseMonthly: 1,
    llmSummary: `${modelType} business at $${price}`,
    keyMetricsLabel: "Market Penetration",
    revenueFraming: "Total Revenue",
    unitEconLabel: "per sale"
  }

  switch (modelType) {
    case "B2B":
      return {
        ...base,
        primaryRevenueUnit: "per contract/year",
        salesCycleMonths: 3,
        churnRateMonthly: 0.02,
        expansionRevenueRate: 0.05,
        repeatPurchaseMonthly: 0,
        avgContractValueAnnual: price * 12,
        contractLengthMonths: 12,
        dealInfluencers: 3,
        keyMetricsLabel: "Pipeline Conversion Rate",
        revenueFraming: "ARR (Annual Recurring Revenue)",
        unitEconLabel: "per contract"
      }
    case "SaaS":
      return {
        ...base,
        primaryRevenueUnit: "per seat/month",
        churnRateMonthly: 0.05,
        expansionRevenueRate: 0.08,
        salesCycleMonths: 1,
        trialConversionRate: 0.15,
        trialDays: 14,
        annualBillingDiscountPct: 20,
        keyMetricsLabel: "Trial-to-Paid Conversion",
        revenueFraming: "MRR (Monthly Recurring Revenue)",
        unitEconLabel: "per seat/month"
      }
    case "Restaurant":
      return {
        ...base,
        primaryRevenueUnit: "per cover",
        pricePerUnit: price,
        revenueMultiplier: 2,
        avgTransactionSize: price,
        coversPerDay: 60,
        tableturnsPerDay: 2.5,
        peakHourMultiplier: 1.4,
        seasonalityFactor: 1.1,
        keyMetricsLabel: "Regular Customer Capture Rate",
        revenueFraming: "Monthly Revenue (covers × ATS)",
        unitEconLabel: "per cover"
      }
    case "Marketplace":
      return {
        ...base,
        primaryRevenueUnit: "% of GMV",
        takeRatePct: 15,
        sellerToUserRatio: 0.1,
        liquidityThresholdUsers: 500,
        revenueMultiplier: 3,
        keyMetricsLabel: "Active User Adoption Rate",
        revenueFraming: "GMV and Net Revenue (take rate)",
        unitEconLabel: "per transaction"
      }
    case "Subscription_Box":
      return {
        ...base,
        primaryRevenueUnit: "per box/period",
        churnRateMonthly: 0.07,
        boxFrequency: "monthly",
        avgBoxValue: price * 1.5,
        cogsPct: 0.45,
        keyMetricsLabel: "Subscriber Retention Rate",
        revenueFraming: "MRR (box subscriptions)",
        unitEconLabel: "per box"
      }
    case "D2C":
      return {
        ...base,
        repeatPurchaseMonthly: 0.3,
        salesCycleMonths: 1,
        keyMetricsLabel: "Customer Acquisition Rate",
        revenueFraming: "Revenue (new + repeat purchases)",
        unitEconLabel: "per order"
      }
    case "Franchise":
      return {
        ...base,
        franchiseFeeUpfront: price,
        royaltyRatePct: 6,
        avgUnitRevenue: price * 10,
        salesCycleMonths: 4,
        keyMetricsLabel: "Franchise Conversion Rate",
        revenueFraming: "Upfront fees + Royalty stream",
        unitEconLabel: "per franchise unit"
      }
    default:
      return base
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// SAFETY CLAMPS — only physically impossible values are blocked
// The LLM sets all values; we only prevent nonsense like negative prices
// ─────────────────────────────────────────────────────────────────────────────

function applyPhysicalClamps(detail: BusinessModelDetail): BusinessModelDetail {
  return {
    ...detail,
    pricePerUnit: Math.max(detail.pricePerUnit, 0.01),
    revenueMultiplier: Math.max(detail.revenueMultiplier, 0.01),
    salesCycleMonths: Math.max(detail.salesCycleMonths, 0),
    churnRateMonthly: Math.min(Math.max(detail.churnRateMonthly, 0), 1),
    expansionRevenueRate: Math.min(Math.max(detail.expansionRevenueRate, 0), 1),
    repeatPurchaseMonthly: Math.max(detail.repeatPurchaseMonthly, 0),
    takeRatePct: detail.takeRatePct !== undefined
      ? Math.min(Math.max(detail.takeRatePct, 0), 100) : undefined,
    trialConversionRate: detail.trialConversionRate !== undefined
      ? Math.min(Math.max(detail.trialConversionRate, 0), 1) : undefined,
    seasonalityFactor: detail.seasonalityFactor !== undefined
      ? Math.max(detail.seasonalityFactor, 0) : undefined,
    cogsPct: detail.cogsPct !== undefined
      ? Math.min(Math.max(detail.cogsPct, 0), 1) : undefined,
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// ANALYZE BUSINESS MODELS — Stage 1 LLM call
//
// Takes the user's selected model types and description, returns:
// - confirmedModels: which models to actually simulate (LLM may consolidate)
// - requiresAgeTargeting: whether consumer age range is needed
// - ageTargetingModels: which specific models need age data
// - perModelPriceHints: LLM-suggested price per model (used as hint for Stage 2)
// - analysisNarrative: human-readable summary of what will be simulated
// ─────────────────────────────────────────────────────────────────────────────

export async function analyzeBusinessModels(
  modelTypes: BusinessModelType[],
  userDescription: string,
  productName: string,
  productDescription: string,
  category: string,
  geography: string,
  incomeSegment: string
): Promise<{
  confirmedModels: BusinessModelType[]
  modelInteractions: string
  requiresAgeTargeting: boolean
  ageTargetingModels: string[]
  ageTargetingReason?: string
  perModelPriceHints: Record<string, number>
  analysisNarrative: string
}> {
  const prompt = `You are a business model analyst. A founder is building "${productName}" — ${productDescription}.

Geography: ${geography}
Category: ${category}
Income Segment: ${incomeSegment}
Selected business model types: ${modelTypes.join(", ")}
Their description: "${userDescription || "No additional description provided."}"

Your job:
1. Confirm which of the selected models are actually relevant (remove any that don't fit the product)
2. Note how the models interact with each other if multiple are selected
3. Decide if consumer age targeting is needed (only for D2C, B2C, Restaurant, Subscription_Box, Luxury targeting specific age groups)
4. Suggest a realistic price per model type for this product in ${geography}
5. Write a 2-sentence narrative of what will be simulated

Return ONLY this JSON, no markdown:
{
  "confirmedModels": [<array of model types to simulate — only the ones that fit>],
  "modelInteractions": "<1 sentence: how these models interact if multiple, or 'Single model' if one>",
  "requiresAgeTargeting": <true only if the product targets a specific consumer age group like teens, seniors, young adults>,
  "ageTargetingModels": [<which of the confirmedModels need age data — empty array if none>],
  "ageTargetingReason": "<why age matters for this product, or null>",
  "perModelPriceHints": {<modelType>: <realistic price number in LOCAL CURRENCY for that model in ${geography} — use the local currency values, NOT USD conversions>},
  "analysisNarrative": "<2 sentences describing what the simulation will model>"
}`

  const defaultReturn = {
    confirmedModels: modelTypes,
    modelInteractions: "Models will be simulated independently",
    requiresAgeTargeting: false,
    ageTargetingModels: [] as string[],
    ageTargetingReason: undefined as string | undefined,
    perModelPriceHints: {} as Record<string, number>,
    analysisNarrative: `Simulating ${productName} across ${modelTypes.join(", ")} in ${geography}.`
  }

  try {
    const rawText = await callLLM(prompt, 600)
    console.log("[BusinessModelAnalysis] Raw:", rawText.slice(0, 300))

    const cleaned = rawText.replace(/```json|```/g, "").trim()
    const jsonMatch = cleaned.match(/\{[\s\S]*\}/)
    if (!jsonMatch) throw new Error("No JSON in response")

    const parsed = JSON.parse(jsonMatch[0])

    // Validate confirmedModels — must be subset of valid BusinessModelTypes
    const validTypes = ["B2B", "B2C", "D2C", "SaaS", "Marketplace", "Restaurant",
      "Offline_Retail", "Subscription_Box", "Franchise", "B2B2C", "Luxury", "FMCG", "Utility"]
    const confirmedModels: BusinessModelType[] = Array.isArray(parsed.confirmedModels)
      ? parsed.confirmedModels.filter((m: string) => validTypes.includes(m)) as BusinessModelType[]
      : modelTypes

    // Fallback: if LLM returned empty confirmed list, use original selection
    const finalConfirmed = confirmedModels.length > 0 ? confirmedModels : modelTypes

    // Parse price hints — strip $ signs just like in inferBusinessModelDetails
    const rawHints = parsed.perModelPriceHints ?? {}
    const perModelPriceHints: Record<string, number> = {}
    for (const [model, rawPrice] of Object.entries(rawHints)) {
      const p = typeof rawPrice === "number" ? rawPrice
        : Number(String(rawPrice).match(/[\d]+(?:\.\d+)?/)?.[0] ?? "0")
      if (p > 0) perModelPriceHints[model] = p
    }

    return {
      confirmedModels: finalConfirmed,
      modelInteractions: String(parsed.modelInteractions ?? ""),
      requiresAgeTargeting: Boolean(parsed.requiresAgeTargeting),
      ageTargetingModels: Array.isArray(parsed.ageTargetingModels) ? parsed.ageTargetingModels : [],
      ageTargetingReason: parsed.ageTargetingReason ?? undefined,
      perModelPriceHints,
      analysisNarrative: String(parsed.analysisNarrative ?? defaultReturn.analysisNarrative)
    }

  } catch (err) {
    console.log("[BusinessModelAnalysis] Failed, using defaults:", err)
    return defaultReturn
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// MODULE-LEVEL PRICE DEFAULTS — used when user price is null AND LLM fails
// ─────────────────────────────────────────────────────────────────────────────

const MODEL_PRICE_DEFAULTS_OUTER: Record<string, number> = {
  D2C: 49, B2C: 29, B2B: 199, SaaS: 99, Marketplace: 49,
  Restaurant: 15, Offline_Retail: 25, Subscription_Box: 39,
  Franchise: 5000, B2B2C: 49, Luxury: 199, FMCG: 5, Utility: 29
}

// ─────────────────────────────────────────────────────────────────────────────
// MAIN EXPORT — infer business model details from user description + model type
// ─────────────────────────────────────────────────────────────────────────────

export async function inferBusinessModelDetails(
  modelTypes: BusinessModelType[],
  userDescription: string,
  productName: string,
  productDescription: string,
  priceHints: Record<string, number>,   // per-model price hints from Stage 1 LLM
  geography: string,
  incomeSegment: string,
  ageRange?: string
): Promise<BusinessModelDetail[]> {

  const results: BusinessModelDetail[] = []

  for (const modelType of modelTypes) {
    // Pick the price hint for this specific model, fall back to model-type default
    const price = priceHints[modelType] || MODEL_PRICE_DEFAULTS_OUTER[modelType] || 49
    const modelSpecificFields = getModelSpecificPromptFields(modelType)

    const currency = detectCurrencyLocal(geography)
    const currencyNote = `All prices MUST be in ${currency.name} (${currency.symbol}). Do NOT convert to USD. Return raw local currency numbers only.`
    const saasMonthlyNote = modelType === "SaaS"
      ? `CRITICAL FOR SaaS: pricePerUnit MUST be the MONTHLY recurring charge per subscriber/license. If the product is priced annually (e.g. ${currency.symbol}18,000/year), divide by 12 to get the monthly figure (${currency.symbol}1,500/month). The MRR engine uses this as monthly revenue per active subscriber.`
      : ""

    const prompt = `You are a business model analyst with deep expertise in ${geography} markets.

The user is building a "${productName}" — ${productDescription}
Price point: ${currency.symbol}${price} (${currency.name})
${currencyNote}
${saasMonthlyNote}
Geography: ${geography}
Income Segment: ${incomeSegment}
Business Model Type: ${modelType}

User's description of their business model:
"${userDescription || "No additional description provided."}"

Based on this, extract ALL realistic parameters for a ${modelType} business in ${geography} at this price point.
Think carefully about real-world benchmarks for ${modelType} businesses in ${geography}.

${modelSpecificFields}

Return ONLY valid JSON. No explanation. No markdown. Every number must be a realistic estimate grounded in how ${modelType} businesses actually operate in ${geography}.
IMPORTANT: All monetary values must be in ${currency.name} (${currency.symbol}). Do NOT use USD.
{
  "primaryRevenueUnit": "<how revenue is generated per customer e.g. per sale, per seat/month, per cover, % GMV>",
  "pricePerUnit": <${modelType === "SaaS" ? "MONTHLY charge per subscriber in " + currency.name + " — annual price divided by 12" : "price per unit in " + currency.name}>,
  "pricingStructure": "<plain english description of the pricing using ${currency.symbol} e.g. flat ${currency.symbol}1,500/mo, tiered ${currency.symbol}999/${currency.symbol}2,999/${currency.symbol}9,999>",
  "revenueMultiplier": <how many revenue units per converted customer per month — e.g. restaurant customer visits 3x/mo = 3>,
  "salesCycleMonths": <months from awareness to first purchase — 0.5 for impulse, 1-2 for considered, 3-6 for B2B SMB, 6-18 for enterprise>,
  "churnRateMonthly": <0 to 1: monthly fraction of customers who stop — 0 for one-time, 0.03-0.08 for SaaS, 0.05-0.15 for subscriptions>,
  "expansionRevenueRate": <0 to 1: monthly upsell/cross-sell rate per existing customer>,
  "repeatPurchaseMonthly": <for non-subscription: avg purchases per customer per month>,
  ${getModelSpecificJsonFields(modelType)}
  "llmSummary": "<1-2 sentence summary of what you understood about this business model>",
  "keyMetricsLabel": "<what to call the adoption metric for this model — e.g. 'Table Fill Rate', 'Pipeline Conversion Rate', 'Trial-to-Paid Rate', 'Market Penetration'>",
  "revenueFraming": "<how to frame total revenue — e.g. 'MRR', 'ARR', 'GMV', 'covers per month', 'deal value'>",
  "unitEconLabel": "<label for per-unit economics — e.g. 'per cover', 'per seat/month', 'per sale', 'per contract'>"
}`

    try {
      const rawText = await callLLM(prompt, 1200)
      console.log(`[BusinessModelInferrer] ${modelType} raw:`, rawText)

      const cleaned = rawText.replace(/```json|```/g, "").trim()
      const jsonMatch = cleaned.match(/\{[\s\S]*\}/)
      if (!jsonMatch) throw new Error("No JSON in response")

      const parsed = JSON.parse(jsonMatch[0])

      // PRICE NULL FIX: LLM often returns "$69" or "$49-$99" (strings with $ or ranges).
      // Number("$69") = NaN, Number("$49-$99") = NaN.
      // Fix: strip all non-numeric chars except "." then parse. Also handle ranges by taking first number.
      // When price (user-provided hint) is null (removed from frontend), use per-model sensible defaults.
      const MODEL_PRICE_DEFAULTS: Record<string, number> = {
        D2C: 49, B2C: 29, B2B: 199, SaaS: 99, Marketplace: 49,
        Restaurant: 15, Offline_Retail: 25, Subscription_Box: 39,
        Franchise: 5000, B2B2C: 49, Luxury: 199, FMCG: 5, Utility: 29
      }
      const priceDefault = price || MODEL_PRICE_DEFAULTS[modelType] || 49

      function parsePrice(raw: any): number {
        if (typeof raw === "number" && !isNaN(raw) && raw > 0) return raw
        if (typeof raw === "string") {
          // Take first number found in string (handles "$69", "$49-$99", "49 USD", etc.)
          const match = raw.match(/[\d]+(?:\.\d+)?/)
          if (match) return Number(match[0])
        }
        return priceDefault
      }

      let resolvedPrice = parsePrice(parsed.pricePerUnit)

      // PRICE SANITY CLAMP: prevent LLM hallucinations like $150,000/month SaaS
      // Max allowed = 20× the hint price. Anything higher is almost certainly
      // a currency confusion or annual/monthly unit error.
      const maxAllowed = priceDefault * 20
      if (resolvedPrice > maxAllowed) {
        console.log("[BusinessModelInferrer] " + modelType + ": price " + resolvedPrice + " exceeds 20x hint (" + priceDefault + "), clamping to " + maxAllowed)
        resolvedPrice = priceDefault
      }

      // SaaS: if description mentions annual pricing, normalise to monthly
      if (modelType === "SaaS") {
        resolvedPrice = normaliseSaaSMonthlyPrice(resolvedPrice, priceDefault, userDescription)
      }

      const detail: BusinessModelDetail = {
        modelType,
        primaryRevenueUnit: parsed.primaryRevenueUnit ?? "per sale",
        pricePerUnit: resolvedPrice,
        pricingStructure: parsed.pricingStructure ?? `$${resolvedPrice}`,
        revenueMultiplier: Number(parsed.revenueMultiplier) || 1,
        salesCycleMonths: Number(parsed.salesCycleMonths) || 1,
        churnRateMonthly: Number(parsed.churnRateMonthly) || 0,
        expansionRevenueRate: Number(parsed.expansionRevenueRate) || 0,
        repeatPurchaseMonthly: Number(parsed.repeatPurchaseMonthly) || 1,
        // Model-specific optional fields
        avgContractValueAnnual: parsed.avgContractValueAnnual !== undefined ? Number(parsed.avgContractValueAnnual) : undefined,
        contractLengthMonths: parsed.contractLengthMonths !== undefined ? Number(parsed.contractLengthMonths) : undefined,
        dealInfluencers: parsed.dealInfluencers !== undefined ? Number(parsed.dealInfluencers) : undefined,
        avgTransactionSize: parsed.avgTransactionSize !== undefined ? Number(parsed.avgTransactionSize) : undefined,
        coversPerDay: parsed.coversPerDay !== undefined ? Number(parsed.coversPerDay) : undefined,
        tableturnsPerDay: parsed.tableturnsPerDay !== undefined ? Number(parsed.tableturnsPerDay) : undefined,
        peakHourMultiplier: parsed.peakHourMultiplier !== undefined ? Number(parsed.peakHourMultiplier) : undefined,
        seasonalityFactor: parsed.seasonalityFactor !== undefined ? Number(parsed.seasonalityFactor) : undefined,
        takeRatePct: parsed.takeRatePct !== undefined ? Number(parsed.takeRatePct) : undefined,
        sellerToUserRatio: parsed.sellerToUserRatio !== undefined ? Number(parsed.sellerToUserRatio) : undefined,
        liquidityThresholdUsers: parsed.liquidityThresholdUsers !== undefined ? Number(parsed.liquidityThresholdUsers) : undefined,
        trialConversionRate: parsed.trialConversionRate !== undefined ? Number(parsed.trialConversionRate) : undefined,
        trialDays: parsed.trialDays !== undefined ? Number(parsed.trialDays) : undefined,
        annualBillingDiscountPct: parsed.annualBillingDiscountPct !== undefined ? Number(parsed.annualBillingDiscountPct) : undefined,
        boxFrequency: parsed.boxFrequency,
        avgBoxValue: parsed.avgBoxValue !== undefined ? Number(parsed.avgBoxValue) : undefined,
        cogsPct: parsed.cogsPct !== undefined ? Number(parsed.cogsPct) : undefined,
        franchiseFeeUpfront: parsed.franchiseFeeUpfront !== undefined ? Number(parsed.franchiseFeeUpfront) : undefined,
        royaltyRatePct: parsed.royaltyRatePct !== undefined ? Number(parsed.royaltyRatePct) : undefined,
        avgUnitRevenue: parsed.avgUnitRevenue !== undefined ? Number(parsed.avgUnitRevenue) : undefined,
        llmSummary: parsed.llmSummary ?? `${modelType} at $${price}`,
        keyMetricsLabel: parsed.keyMetricsLabel ?? "Market Penetration",
        revenueFraming: parsed.revenueFraming ?? "Total Revenue",
        unitEconLabel: parsed.unitEconLabel ?? "per sale",
      }

      results.push(applyPhysicalClamps(detail))
      console.log(`[BusinessModelInferrer] ${modelType} OK: price=$${resolvedPrice}, summary=${detail.llmSummary}`)

    } catch (err) {
      console.log(`[BusinessModelInferrer] ${modelType} failed, using fallback:`, err)
      const priceDefault2 = priceHints[modelType] || MODEL_PRICE_DEFAULTS_OUTER[modelType] || 49
      results.push(fallbackForModelType(modelType, priceDefault2))
    }
  }

  // ── CROSS-MODEL PRICE CONSISTENCY ────────────────────────────────────────
  // When multiple models represent the SAME product, their prices should not
  // differ by more than 5x. If they do, use the median price across all models.
  if (results.length > 1) {
    const prices = results.map(r => r.pricePerUnit).sort((a, b) => a - b)
    const maxPrice = prices[prices.length - 1]
    const minPrice = prices[0]
    if (maxPrice / Math.max(minPrice, 0.01) > 5) {
      // Use median
      const medianPrice = prices[Math.floor(prices.length / 2)]
      console.log("[BusinessModelInferrer] Cross-model price inconsistency detected (min=" + minPrice + " max=" + maxPrice + "), normalising to median=" + medianPrice)
      for (const r of results) {
        // Only adjust the outlier, not all models
        if (r.pricePerUnit > medianPrice * 5 || r.pricePerUnit < medianPrice / 5) {
          r.pricePerUnit = medianPrice
        }
      }
    }
  }

  return results
}

// ─────────────────────────────────────────────────────────────────────────────
// PROMPT HELPERS — tell the LLM what extra fields to think about per model
// ─────────────────────────────────────────────────────────────────────────────

function getModelSpecificPromptFields(modelType: BusinessModelType): string {
  switch (modelType) {
    case "B2B":
      return `For B2B: Think about typical sales cycles, average contract values, number of decision makers involved, and expected annual churn for this type of B2B product in ${modelType} markets. How long does it take to close a deal? What is the typical ACV?`
    case "SaaS":
      return `For SaaS: Think about typical trial conversion rates, monthly churn for this category of SaaS, whether annual billing is common, and realistic expansion revenue from upsells. What is a realistic trial-to-paid conversion rate in this geography?`
    case "Restaurant":
      return `For Restaurant/F&B: Think about average transaction size (ATS), how many covers per day is realistic, typical table turns per day, peak hour revenue uplift (lunch/dinner rush), and whether this business type has strong seasonality. Think about casual dining vs fine dining vs QSR differences.`
    case "Marketplace":
      return `For Marketplace: Think about realistic take/commission rates for this category, how many sellers exist per buyer, what the minimum user threshold is before liquidity (the network effect kicks in), and how many transactions per user per month.`
    case "Subscription_Box":
      return `For Subscription Box: Think about typical churn for subscription boxes in this category, COGS as % of box value, frequency, and average box retail value vs cost to produce.`
    case "Franchise":
      return `For Franchise: Think about typical upfront franchise fees, ongoing royalty rates, how long it takes to sign a franchisee, and realistic average unit revenue for this type of franchise.`
    case "D2C":
      return `For D2C: Think about repeat purchase rates for this product category, return rates, and whether this is a consumable (high repeat) or durable (low repeat) product.`
    default:
      return `Think carefully about how ${modelType} businesses actually operate in ${modelType} markets at this price point.`
  }
}

function getModelSpecificJsonFields(modelType: BusinessModelType): string {
  switch (modelType) {
    case "B2B":
      return `"avgContractValueAnnual": <annual contract value in $>,
  "contractLengthMonths": <typical contract length in months>,
  "dealInfluencers": <number of stakeholders in buying decision>,`
    case "SaaS":
      return `"trialConversionRate": <0 to 1: fraction of trial users who convert to paid>,
  "trialDays": <length of free trial in days — 0 if no trial>,
  "annualBillingDiscountPct": <% discount for annual vs monthly billing>,`
    case "Restaurant":
      return `"avgTransactionSize": <average spend per visit per person in $>,
  "coversPerDay": <realistic daily cover count>,
  "tableturnsPerDay": <average seatings per table per day>,
  "peakHourMultiplier": <revenue multiplier during peak hours vs average — e.g. 1.4 means 40% higher>,
  "seasonalityFactor": <1.0 = flat year-round, >1 = seasonal peaks>,`
    case "Marketplace":
      return `"takeRatePct": <platform commission % of each transaction>,
  "sellerToUserRatio": <ratio of sellers to buyers on the platform>,
  "liquidityThresholdUsers": <min total users before network effects kick in>,`
    case "Subscription_Box":
      return `"boxFrequency": "<monthly|quarterly|bi-monthly>",
  "avgBoxValue": <retail value of box contents in $>,
  "cogsPct": <cost of goods as fraction of box value — e.g. 0.45 = 45%>,`
    case "Franchise":
      return `"franchiseFeeUpfront": <one-time franchise fee in $>,
  "royaltyRatePct": <ongoing royalty as % of unit revenue>,
  "avgUnitRevenue": <expected monthly revenue per franchise unit in $>,`
    default:
      return ""
  }
}