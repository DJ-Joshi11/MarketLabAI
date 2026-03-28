export type MarketingBenchmarks = {
  avgMonthlySpendInMarket: number
  channelResponseRate: number
  brandAwarenessMultiplier: number
  estimatedCPM: number
  organicReachMultiplier: number
  monthlyReachPerDollar: number
  benchmarkContext: string
  channelsAnalyzed: string[]       // NEW: which channels were analyzed
  isMultiChannel: boolean          // NEW: whether multi-channel blending was applied
}

export async function researchMarketingBenchmarks(
  config: any
): Promise<MarketingBenchmarks> {

  // Support both single and multi-channel
  const channels: string[] = config.primaryChannels ?? (config.primaryChannel ? [config.primaryChannel] : ["Social Media"])
  const isMultiChannel = channels.length > 1
  const channelLabel = channels.join(", ")

  const channelBlendNote = isMultiChannel
    ? `\nMULTI-CHANNEL CONTEXT: The brand is running ${channels.length} channels simultaneously: ${channelLabel}. Return BLENDED metrics that reflect the combined effect of running all these channels together. Multi-channel typically improves response rate by 15–35% vs single channel due to frequency and reach overlap. The CPM should be a blended average. Organic multiplier should reflect combined WOM from all channels.`
    : ""

  const prompt = `You are a digital marketing analyst with deep expertise in performance marketing across global markets.

CONTEXT:
- Geography: ${config.geography}
- Age Range: ${config.ageRange || config.resolvedAgeRange || "All adults"}
- Income Segment: ${config.incomeSegment}
- Channel(s): ${channelLabel}
- Product Category: ${config.category}
- Brand Awareness Level: ${config.brandAwarenessLevel}
- Monthly Budget: $${config.monthlyMarketingBudget}
${channelBlendNote}

Think carefully about marketing in ${config.geography}:
- What do CPMs actually cost in this market on ${channelLabel}?
- What is the typical response/engagement rate for ${channelLabel} in this geography for ${config.category}?
- What does an average early-stage startup spend on marketing here?
- How does a ${config.brandAwarenessLevel} awareness brand perform vs established ones?
- How much organic amplification does ${channelLabel} generate in this market?

Return ONLY this JSON:
{
  "avgMonthlySpendInMarket": <typical monthly spend in USD for early-stage startups in this category and geography>,
  "channelResponseRate": <0 to 1, realistic % of people who engage with ${channelLabel} ads in this market>,
  "brandAwarenessMultiplier": <0.3 to 1.0, how much ${config.brandAwarenessLevel} awareness affects reach vs established brand>,
  "estimatedCPM": <blended cost in USD per 1000 impressions for ${channelLabel} in ${config.geography}>,
  "organicReachMultiplier": <1.0 to 3.0, how much organic/WOM amplifies paid reach for this channel mix>,
  "monthlyReachPerDollar": <how many unique people $1 of budget reaches per month in this market/channel combo>,
  "benchmarkContext": "<2 sentences explaining what these benchmarks mean for this specific budget vs market norms>"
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
          model: "meta-llama/Llama-3.1-8B-Instruct",
          messages: [{ role: "user", content: prompt }],
          max_tokens: 400,
          temperature: 0.1
        })
      }
    )

    const data = await response.json()
    if (!response.ok || data?.error) {
      throw new Error(`HF chat error: ${data?.error ?? response.status}`)
    }
    const rawText = data.choices?.[0]?.message?.content ?? ""
    console.log("Marketing benchmarks raw:", rawText)

    const jsonMatch = rawText.match(/\{[\s\S]*?\}/)
    if (!jsonMatch) throw new Error("No JSON in marketing benchmarks response")

    const parsed = JSON.parse(jsonMatch[0]) as MarketingBenchmarks

    // Safety clamps
    parsed.channelResponseRate = Math.min(Math.max(parsed.channelResponseRate, 0.01), 0.30)
    parsed.brandAwarenessMultiplier = Math.min(Math.max(parsed.brandAwarenessMultiplier, 0.2), 1.0)
    parsed.organicReachMultiplier = Math.min(Math.max(parsed.organicReachMultiplier, 1.0), 3.5)
    // monthlyReachPerDollar: realistic clamp by channel type
    // B2B LinkedIn/cold email: 1-10 unique decision-makers per dollar
    // B2C Social: 20-100 people per dollar
    // FMCG/mass market: up to 500 per dollar
    // The LLM returned 500 for B2B LinkedIn — completely wrong (it costs $5-15 CPC)
    const isB2BChannel = channels.some(ch =>
      ch.toLowerCase().includes("linkedin") ||
      ch.toLowerCase().includes("cold") ||
      ch.toLowerCase().includes("email") ||
      ch.toLowerCase().includes("outreach")
    )
    const reachCap = isB2BChannel ? 15 : 200
    parsed.monthlyReachPerDollar = Math.min(Math.max(parsed.monthlyReachPerDollar, 0.1), reachCap)

    parsed.channelsAnalyzed = channels
    parsed.isMultiChannel = isMultiChannel

    console.log("Marketing benchmarks parsed:", JSON.stringify(parsed))
    return parsed

  } catch (err) {
    console.log("Marketing benchmarks failed, using fallback:", err)

    // Multi-channel blended fallbacks
    const channelFallback: Record<string, number> = {
      "Social Media": 0.08,
      "Influencer": 0.07,
      "Paid Ads": 0.10,
      "Retail": 0.05,
      "Word of Mouth": 0.04,
      "Email": 0.09,
      "SEO/Content": 0.06
    }
    const awarenessMultiplier: Record<string, number> = {
      "None": 0.4,
      "Low": 0.6,
      "Medium": 0.8,
      "Established": 1.0
    }

    // Blended response rate for multi-channel
    const avgResponseRate = channels.reduce((sum, ch) => sum + (channelFallback[ch] ?? 0.06), 0) / channels.length
    const multiChannelBoost = isMultiChannel ? 1.2 : 1.0

    return {
      avgMonthlySpendInMarket: 800,
      channelResponseRate: Math.min(avgResponseRate * multiChannelBoost, 0.28),
      brandAwarenessMultiplier: awarenessMultiplier[config.brandAwarenessLevel] ?? 0.6,
      estimatedCPM: 2.5,
      organicReachMultiplier: isMultiChannel ? 1.6 : 1.4,
      monthlyReachPerDollar: isMultiChannel ? 12 : 10,
      benchmarkContext: `Using conservative fallback benchmarks for ${channelLabel}. Multi-channel reach is estimated with a modest blending bonus.`,
      channelsAnalyzed: channels,
      isMultiChannel
    }
  }
}