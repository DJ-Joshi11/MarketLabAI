import express from "express"
import cors from "cors"
import dotenv from "dotenv"
import { inferMarketConfig } from "./src/lib/marketConfigInferrer"
import { parseProductDescription, generateStrategicSummary } from "./src/lib/perceptionParser"
import { generateAgents } from "./src/lib/personaGenerator"
import { runSimulation } from "./src/lib/simulationEngine"
import { UserSimConfig } from "./src/lib/marketSegmentConfig"

dotenv.config()

console.log("HF Token loaded:", !!process.env.HF_API_TOKEN)

const app = express()
app.use(cors())
app.use(express.json())

function deriveMarketingReach(config: UserSimConfig): number {
  const budgetScore = Math.min(config.monthlyMarketingBudget / 10000, 1)
  const channelBoost: Record<string, number> = {
    "Social Media": 0.7,
    "Influencer": 0.65,
    "Paid Ads": 0.8,
    "Retail": 0.5,
    "Word of Mouth": 0.4
  }
  const channel = channelBoost[config.primaryChannel] ?? 0.5
  return Math.min(budgetScore * 0.5 + channel * 0.5, 1)
}

app.post("/api/simulate", async (req, res) => {
  try {
    const config: UserSimConfig = req.body

    const [marketConfig, productSignals] = await Promise.all([
      inferMarketConfig(config),
      parseProductDescription(
        config.productName,
        config.productDescription,
        config.category,
        config.brandAwarenessLevel
      )
    ])

    console.log("marketConfig:", JSON.stringify(marketConfig))
    console.log("productSignals:", JSON.stringify(productSignals))

    const agents = generateAgents(config.populationSize, marketConfig)

    const results = runSimulation({
      agents,
      price: config.price,
      marketingReach: deriveMarketingReach(config),
      months: config.simulationMonths,
      product: productSignals,
      marketConfig
    })

    const strategicSummary = await generateStrategicSummary(
      config,
      results,
      marketConfig,
      productSignals
    )

    res.json({ success: true, results, marketConfig, productSignals, strategicSummary })
  } catch (err) {
    console.error(err)
    res.status(500).json({ success: false, error: "Simulation failed" })
  }
})

app.post("/api/unit-economics", async (req, res) => {
  try {
    const {
      config,
      results,
      totalRevenue,
      totalCosts,
      totalProfit,
      estimatedCOGSPerUnit,
      fixedMonthlyOverhead
    } = req.body

    const adoptionRate = Math.round((results.totalAdopters / config.populationSize) * 100)
    const isProfitable = totalProfit > 0

    const prompt = `You are a startup financial analyst. Give a brief but insightful unit economics assessment for this product launch. Be slightly generous but realistic.

Product: ${config.productName} at $${config.price}
Market: ${config.geography}, ${config.incomeSegment}, Age ${config.ageRange}
Adoption: ${adoptionRate}% (${results.totalAdopters} units sold over ${config.simulationMonths} months)
Revenue: $${totalRevenue.toLocaleString()}
Estimated Costs: $${totalCosts.toLocaleString()} (includes $${fixedMonthlyOverhead}/month overhead + $${estimatedCOGSPerUnit.toFixed(2)} COGS per unit)
Net Result: ${isProfitable ? "Profit" : "Loss"} of $${Math.abs(totalProfit).toLocaleString()}

In 3-4 sentences: assess the unit economics health, explain the key cost drivers, and give one specific suggestion to improve margins. Be direct and practical.`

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
          max_tokens: 300,
          temperature: 0.3
        })
      }
    )

    const data = await response.json()
    const analysis = data.choices?.[0]?.message?.content ?? "Analysis unavailable."
    res.json({ analysis })

  } catch (err) {
    console.error(err)
    res.status(500).json({ analysis: "Unable to generate analysis." })
  }
})

app.listen(3001, () => {
  console.log("MarketLab backend running on http://localhost:3001")
})