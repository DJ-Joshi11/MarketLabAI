import { MarketSegmentConfig, UserSimConfig } from "./marketSegmentConfig"

// Helper to get primary channel string from config (supports both single and multi)
function getPrimaryChannelLabel(config: UserSimConfig): string {
  if (config.primaryChannels && config.primaryChannels.length > 0) {
    return config.primaryChannels.join(", ")
  }
  return config.primaryChannel ?? "Social Media"
}

export async function inferMarketConfig(config: UserSimConfig): Promise<MarketSegmentConfig> {

  const channelLabel = getPrimaryChannelLabel(config)
  const isMultiChannel = (config.primaryChannels?.length ?? 0) > 1

  // Build business model context for the LLM
  const modelContext = config.businessModels && config.businessModels.length > 0
    ? `Business Models: ${config.businessModels.map(m => m.modelType).join(", ")}
Model Details: ${config.businessModels.map(m => m.llmSummary).join(" | ")}
Sales Cycles: ${config.businessModels.map(m => `${m.modelType}: ${m.salesCycleMonths} months`).join(", ")}
Churn Rates: ${config.businessModels.map(m => `${m.modelType}: ${(m.churnRateMonthly * 100).toFixed(1)}%/mo`).join(", ")}`
    : `Business Model: Single model — ${config.category}`

  const ageContext = config.resolvedAgeRange || config.ageRange
    ? `Target Age Range: ${config.resolvedAgeRange || config.ageRange}`
    : "Age range not specified"

  const existingAudience = config.existingAudience ?? 0
  const currentSolutionContext = config.currentSolution
    ? `Current Solution: Buyers currently use "${config.currentSolution}" — model switching cost and price anchoring accordingly`
    : `Current Solution: Not specified — assume category-typical friction`
  const audienceContext = existingAudience > 0
    ? `Existing Audience: ${existingAudience} warm contacts (pre-seeded early adoption expected)`
    : `Existing Audience: Cold start — no existing audience`

  const prompt = `Based on this market simulation setup, return ONLY a JSON object with realistic statistical ranges AND behavioral weights. Think carefully about the geography, income level, age group, product category, AND the specific business model(s) before assigning values.

IMPORTANT: All values must reflect reality for this specific combination of market + product + business model.
The weights you produce directly drive agent behavior in a simulation engine. Get them right.

Product: ${config.productName} — ${config.productDescription}
Category: ${config.category}
Geography: ${config.geography}
${ageContext}
Income Segment: ${config.incomeSegment}
Marketing Channel(s): ${channelLabel}${isMultiChannel ? " (multi-channel — consider blended reach and engagement)" : ""}
Brand Awareness: ${config.brandAwarenessLevel}
${currentSolutionContext}
${audienceContext}
${modelContext}
${config.businessModelDescription ? `User's own description: "${config.businessModelDescription}"` : ""}

Think through:
- How price-sensitive is this exact income segment in this geography for this category?
- How social/word-of-mouth-driven is this market?
- How fast do markets like this typically adopt new products?
- What is the realistic income distribution for this segment in this geography?
- For B2B: pricePainWeight should be lower (ROI-evaluated), adoptionSpeedFactor should be slower
- For Restaurant: socialBoostWeight should be higher (word of mouth drives foot traffic)
- For SaaS: trustWeight should be higher (people are cautious about new software)
- For Marketplace: needMatchWeight should be highest (liquidity is everything)
- For multi-channel marketing: socialBoostWeight may be slightly elevated (more touchpoints)

Return ONLY this JSON, no explanation, no markdown:
{
  "incomeLogMin": <natural log of minimum realistic ANNUAL income in USD for this segment in this geography>,
  "incomeLogMax": <natural log of maximum realistic ANNUAL income in USD for this segment in this geography>,
  "priceSensitivityMin": <realistically calibrated for this market>,
  "priceSensitivityMax": <realistically calibrated for this market>,
  "riskToleranceMin": <realistically calibrated>,
  "riskToleranceMax": <realistically calibrated>,
  "socialInfluenceMin": <realistically calibrated>,
  "socialInfluenceMax": <realistically calibrated>,
  "techAdoptionMin": <realistically calibrated>,
  "techAdoptionMax": <realistically calibrated>,
  "avgConnectionsPerAgent": <integer: how many peers does a typical person in this market influence>,
  "pricePainWeight": <how much price hurts — lower for B2B/Luxury, higher for FMCG/Budget>,
  "socialBoostWeight": <how much word-of-mouth drives adoption>,
  "trustWeight": <how important is brand trust>,
  "needMatchWeight": <how critical is solving the exact problem>,
  "statusWeight": <how much status/prestige drives purchase>,
  "adoptionSpeedFactor": <how fast this market moves>
}`

  try {
    const response = await fetch(
      "https://router.huggingface.co/v1/chat/completions",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.HF_API_TOKEN}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          model: "meta-llama/Llama-3.1-8B-Instruct:cerebras",
          messages: [{ role: "user", content: prompt }],
          max_tokens: 600,
          temperature: 0.1
        })
      }
    )

    const data = await response.json()
    console.log("HF marketConfig text:", data.choices?.[0]?.message?.content)
    const rawText = data.choices?.[0]?.message?.content ?? ""
    const cleaned = rawText.replace(/```json|```/g, "").trim()
    const jsonMatch = cleaned.match(/\{[\s\S]*?\}/)
    if (!jsonMatch) throw new Error("No JSON in response")

    const parsed = JSON.parse(jsonMatch[0]) as MarketSegmentConfig

    // Physical clamps only
    parsed.pricePainWeight = Math.max(parsed.pricePainWeight, 0.1)
    parsed.adoptionSpeedFactor = Math.max(parsed.adoptionSpeedFactor, 0.1)
    parsed.socialBoostWeight = Math.max(parsed.socialBoostWeight, 0.05)
    parsed.techAdoptionMin = Math.max(parsed.techAdoptionMin, 0.01)
    parsed.riskToleranceMin = Math.max(parsed.riskToleranceMin, 0.01)
    parsed.incomeLogMin = Math.max(parsed.incomeLogMin, 5)

    return parsed

  } catch (err) {
    console.log("HF marketConfig failed, using fallback:", err)
    return {
      incomeLogMin: 7.5,
      incomeLogMax: 9.5,
      priceSensitivityMin: 0.4,
      priceSensitivityMax: 0.75,
      riskToleranceMin: 0.2,
      riskToleranceMax: 0.5,
      socialInfluenceMin: 0.3,
      socialInfluenceMax: 0.6,
      techAdoptionMin: 0.2,
      techAdoptionMax: 0.5,
      avgConnectionsPerAgent: 5,
      pricePainWeight: 2.5,
      socialBoostWeight: 0.5,
      trustWeight: 0.5,
      needMatchWeight: 0.5,
      statusWeight: 0.3,
      adoptionSpeedFactor: 1.0
    }
  }
}