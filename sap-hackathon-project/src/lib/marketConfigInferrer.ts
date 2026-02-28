import { MarketSegmentConfig, UserSimConfig } from "./marketSegmentConfig"

export async function inferMarketConfig(config: UserSimConfig): Promise<MarketSegmentConfig> {
  const prompt = `You are a quantitative market research analyst with deep expertise in consumer behavior across global markets.

Based on this market simulation setup, return ONLY a JSON object with realistic statistical ranges AND behavioral weights. Think carefully about the geography, income level, age group, and product category before assigning values.

IMPORTANT CALIBRATION RULES:
- Most real markets have adoption rates between 10% and 60% for new products. Your weights should reflect this.
- pricePainWeight should NEVER exceed 4.0 even for very poor markets — extreme values cause 0% adoption which is unrealistic.
- adoptionSpeedFactor should stay between 0.6 and 1.8 — no market adopts instantly or never.
- socialBoostWeight between 0.2 and 0.8 — even low social markets have some word of mouth.
- Always leave room for SOME adoption even in hard markets. A bad product in a bad market still gets 5-15% adoption from early risk takers.

Product: ${config.productName} — ${config.productDescription}
Category: ${config.category}
Price: ${config.price} USD
Geography: ${config.geography}
Age Range: ${config.ageRange}
Income Segment: ${config.incomeSegment}
Marketing Channel: ${config.primaryChannel}
Brand Awareness: ${config.brandAwarenessLevel}
Competitors: ${config.competitorCount} at ${config.competitorPriceLevel} price

Return ONLY this JSON, no explanation:
{
  "incomeLogMin": <log of minimum realistic annual income IN USD for this segment>,
  "incomeLogMax": <log of maximum realistic annual income IN USD for this segment>,
  "priceSensitivityMin": <0.2 to 0.9>,
  "priceSensitivityMax": <0.3 to 0.95>,
  "riskToleranceMin": <0.1 to 0.5>,
  "riskToleranceMax": <0.3 to 0.8>,
  "socialInfluenceMin": <0.2 to 0.6>,
  "socialInfluenceMax": <0.4 to 0.9>,
  "techAdoptionMin": <0.1 to 0.5>,
  "techAdoptionMax": <0.3 to 0.85>,
  "avgConnectionsPerAgent": <integer 3 to 12>,
  "pricePainWeight": <1.0 to 4.0>,
  "socialBoostWeight": <0.2 to 0.8>,
  "trustWeight": <0.1 to 0.8>,
  "needMatchWeight": <0.2 to 0.9>,
  "statusWeight": <0.1 to 0.7>,
  "adoptionSpeedFactor": <0.6 to 1.8>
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
          max_tokens: 500,
          temperature: 0.1
        })
      }
    )

    const data = await response.json()
    console.log("HF marketConfig text:", data.choices?.[0]?.message?.content)
    const rawText = data.choices?.[0]?.message?.content ?? ""
    const jsonMatch = rawText.match(/\{[\s\S]*?\}/)

    if (!jsonMatch) throw new Error("No JSON in response")

    const parsed = JSON.parse(jsonMatch[0]) as MarketSegmentConfig

    // safety clamps — prevent any single value from being extreme
    parsed.pricePainWeight = Math.min(Math.max(parsed.pricePainWeight, 1), 4)
    parsed.adoptionSpeedFactor = Math.min(Math.max(parsed.adoptionSpeedFactor, 0.6), 1.8)
    parsed.socialBoostWeight = Math.min(Math.max(parsed.socialBoostWeight, 0.2), 0.8)
    parsed.techAdoptionMin = Math.max(parsed.techAdoptionMin, 0.1)
    parsed.riskToleranceMin = Math.max(parsed.riskToleranceMin, 0.1)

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