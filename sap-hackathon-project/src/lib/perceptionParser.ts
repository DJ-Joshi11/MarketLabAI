export type ProductSignals = {
  functionalBenefit: number
  statusSignal: number
  trustSignal: number
  noveltyLevel: number
  problemSeverity: number
}

export async function parseProductDescription(
  productName: string,
  productDescription: string,
  category: string,
  brandAwarenessLevel: string
): Promise<ProductSignals> {

  const prompt = `You are a consumer psychology analyst. Analyze this product and return ONLY a JSON object representing its market perception signals scored from 0 to 1. Be realistic and grounded, not aspirational. Assume you are describing the TYPICAL perception in the target segment, not the best-case fan. No explanation, no extra text.

Product: ${productName}
Description: ${productDescription}
Category: ${category}
Brand Awareness: ${brandAwarenessLevel}

Return ONLY this JSON:
{
  "functionalBenefit": <0 to 1, how well it solves a real problem for the AVERAGE target user>,
  "statusSignal": <0 to 1, how much owning it signals status>,
  "trustSignal": <0 to 1, how trustworthy or established it feels>,
  "noveltyLevel": <0 to 1, how new or innovative it is>,
  "problemSeverity": <0 to 1, how painful the problem it solves is in daily life>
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
          max_tokens: 200,
          temperature: 0
        })
      }
    )

    const data = await response.json()
    console.log("HF productSignals raw response:", JSON.stringify(data))
    const rawText = data.choices?.[0]?.message?.content ?? ""
    console.log("HF productSignals text:", rawText)
    const jsonMatch = rawText.match(/\{[\s\S]*?\}/)

    if (!jsonMatch) throw new Error("No JSON in response")

    return JSON.parse(jsonMatch[0]) as ProductSignals

  } catch (err) {
    console.log("HF failed, using fallback:", err)
    return {
      functionalBenefit: 0.6,
      statusSignal: 0.4,
      trustSignal: 0.5,
      noveltyLevel: 0.5,
      problemSeverity: 0.6
    }
  }
}

export async function generateStrategicSummary(
  config: any,
  results: any,
  marketConfig: any,
  productSignals: any
): Promise<string> {

  const adoptionRate = Math.round((results.totalAdopters / config.populationSize) * 100)
  const totalCostEstimate = config.monthlyMarketingBudget * config.simulationMonths * 1.2
  const roi = totalCostEstimate > 0 ? Math.round(((results.totalRevenue - totalCostEstimate) / totalCostEstimate) * 100) : 0

  // translate weights into plain english for the LLM
  const priceSensitivityLevel = marketConfig.pricePainWeight > 3 ? "very high" : marketConfig.pricePainWeight > 2 ? "moderate" : "low"
  const socialLevel = marketConfig.socialBoostWeight > 0.6 ? "highly social" : marketConfig.socialBoostWeight > 0.4 ? "moderately social" : "relatively independent"
  const adoptionSpeed = marketConfig.adoptionSpeedFactor > 1.3 ? "fast-moving" : marketConfig.adoptionSpeedFactor > 0.9 ? "average pace" : "slow and cautious"

  // identify top positive and negative factors
  const positives = []
  const negatives = []

  if (productSignals.functionalBenefit > 0.6) positives.push(`strong functional benefit (${Math.round(productSignals.functionalBenefit * 100)}%)`)
  if (productSignals.problemSeverity > 0.6) positives.push(`high problem severity (${Math.round(productSignals.problemSeverity * 100)}%)`)
  if (productSignals.trustSignal > 0.6) positives.push(`good trust signal (${Math.round(productSignals.trustSignal * 100)}%)`)
  if (marketConfig.adoptionSpeedFactor > 1.2) positives.push("fast-adopting market")
  if (adoptionRate > 30) positives.push(`solid ${adoptionRate}% adoption rate`)

  if (productSignals.trustSignal < 0.4) negatives.push(`low brand trust (${Math.round(productSignals.trustSignal * 100)}%)`)
  if (marketConfig.pricePainWeight > 2.5) negatives.push(`high price sensitivity in this market (weight: ${marketConfig.pricePainWeight.toFixed(1)}/4)`)
  if (productSignals.functionalBenefit < 0.4) negatives.push(`weak functional benefit (${Math.round(productSignals.functionalBenefit * 100)}%)`)
  if (config.competitorCount > 4) negatives.push(`heavy competition (${config.competitorCount} competitors)`)
  if (adoptionRate < 20) negatives.push(`low adoption of ${adoptionRate}%`)

  const prompt = `You are a senior market strategy consultant with deep expertise in go-to-market planning across global markets. Analyze this simulation and write a rich, insightful, and specific strategic report. Do NOT be generic. Reference the actual data points provided.

PRODUCT:
- Name: ${config.productName}
- Description: ${config.productDescription}
- Category: ${config.category}
- Price: $${config.price}
- Brand Awareness: ${config.brandAwarenessLevel}

TARGET MARKET:
- Geography: ${config.geography}
- Age Range: ${config.ageRange}
- Income Segment: ${config.incomeSegment}
- This market is ${socialLevel} and ${adoptionSpeed}
- Price sensitivity level: ${priceSensitivityLevel}

MARKETING:
- Budget: $${config.monthlyMarketingBudget}/month via ${config.primaryChannel}
- ${config.competitorCount} competitors at ${config.competitorPriceLevel} price

SIMULATION RESULTS:
- Adoption Rate: ${adoptionRate}% (${results.totalAdopters} out of ${config.populationSize} synthetic consumers)
- Total Revenue: $${results.totalRevenue.toLocaleString()} over ${config.simulationMonths} months
- Estimated ROI: ${roi}%

WHAT IS WORKING (driving adoption UP):
${positives.length > 0 ? positives.map(p => `- ${p}`).join("\n") : "- No strong positive signals identified"}

WHAT IS HURTING (driving adoption DOWN):
${negatives.length > 0 ? negatives.map(n => `- ${n}`).join("\n") : "- No major blockers identified"}

SYNTHETIC POPULATION BEHAVIOR:
- Trust weight in this market: ${marketConfig.trustWeight.toFixed(2)} — ${marketConfig.trustWeight > 0.6 ? "trust is critical for this segment" : "trust matters but is not the primary driver"}
- Social influence: ${marketConfig.socialBoostWeight.toFixed(2)} — ${marketConfig.socialBoostWeight > 0.5 ? "word of mouth will spread adoption meaningfully" : "consumers largely make independent decisions"}
- Need match weight: ${marketConfig.needMatchWeight.toFixed(2)} — ${marketConfig.needMatchWeight > 0.6 ? "solving the right problem is the #1 driver here" : "the problem fit is present but not urgent enough to force quick decisions"}

Write EXACTLY these 4 sections. Each section must be 3-5 sentences minimum. Be specific, use the actual numbers, explain causality not just correlation. Write as if presenting to a founder who needs to make a real decision:

1. LAUNCH VERDICT: Give an overall score out of 10 and explain what kind of launch this would be — is it a niche success, a mass market failure, a slow burn, or a strong opportunity? Be direct.

2. WHY THIS RESULT: Walk through exactly what happened inside the simulation. Which factors most drove or blocked adoption? How did the synthetic consumers collectively behave and why? Connect the data points — for example "the ${priceSensitivityLevel} price sensitivity combined with a $${config.price} price point created significant friction for ${config.incomeSegment} consumers."

3. MARKET & DEMOGRAPHIC INSIGHT: Describe this market segment in human terms. What does daily life look like for these consumers? What do they value, fear, and prioritize? Why does that make them receptive or resistant to this product specifically?

4. GTM RECOMMENDATION: Give 2-3 specific, actionable changes this founder should make. Should they change the price? Switch channels? Target a different segment? Adjust the product positioning? For each recommendation explain WHY based on the simulation data.

Use plain english. No bullet points inside sections. No markdown. Write in flowing paragraphs.`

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
          max_tokens: 900,
          temperature: 0.4
        })
      }
    )

    const data = await response.json()
    const text = data.choices?.[0]?.message?.content ?? ""
    console.log("Strategic summary generated:", text)
    return text

  } catch (err) {
    console.log("Strategic summary failed:", err)
    return ""
  }
}