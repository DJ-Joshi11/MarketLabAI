import { Agent } from "./personaGenerator"
import { ProductSignals } from "./perceptionParser"
import { MarketSegmentConfig } from "./marketSegmentConfig"

type SimulationInput = {
  agents: Agent[]
  price: number
  marketingReach: number
  months: number
  product: ProductSignals
  marketConfig: MarketSegmentConfig
}

export function runSimulation(input: SimulationInput) {
  const { agents, price, marketingReach, months, product, marketConfig } = input

  const adoptionCurve: number[] = []
  const revenueCurve: number[] = []
  let cumulativeRevenue = 0

  const {
    pricePainWeight,
    socialBoostWeight,
    trustWeight,
    needMatchWeight,
    statusWeight,
    adoptionSpeedFactor
  } = marketConfig

  // normalize price pain — prevent extreme penalization
  // price pain is relative to income, capped so it can't completely block adoption
  const safePricePainWeight = Math.min(pricePainWeight, 3.5)

  for (let month = 0; month < months; month++) {
    for (const agent of agents) {
      if (agent.adopted) continue

      // marketing exposure with adoption speed influence
      const exposureChance = Math.min(marketingReach * (0.7 + adoptionSpeedFactor * 0.3), 0.95)
      if (Math.random() > exposureChance) continue

      // social pressure from friends
      const adoptedFriends = agent.connections.filter(
        id => agents[id].adopted
      ).length
      const socialRatio = adoptedFriends / agent.connections.length

      // --- POSITIVE SIGNALS ---
      const needMatch = agent.needLevel * product.problemSeverity * needMatchWeight * 0.35
      const socialBoost = agent.socialInfluence * socialRatio * socialBoostWeight * 0.25
      const statusBoost = agent.statusSeeking * product.statusSignal * statusWeight * 0.15
      const functionalScore = product.functionalBenefit * 0.2
      const trustScore = product.trustSignal * trustWeight * 0.15

      // base curiosity — every product gets a small floor of interest
      const baseCuriosity = 0.08 * adoptionSpeedFactor

      // --- NEGATIVE SIGNALS ---
      // price pain normalized against income — capped to prevent total blocking
      const rawPricePain = agent.priceSensitivity * (price / (agent.income / 12)) * safePricePainWeight
      const pricePain = Math.min(rawPricePain, 0.55) // hard cap so price alone can't block everyone

      const riskPenalty = agent.riskAversion * (1 - product.trustSignal) * trustWeight * 0.2
      const noveltyPenalty = (1 - product.noveltyLevel) * 0.08
      const competitorPenalty = Math.min(marketConfig.pricePainWeight * 0.03, 0.12)

      const perceivedValue =
        needMatch +
        socialBoost +
        statusBoost +
        functionalScore +
        trustScore +
        baseCuriosity -
        pricePain -
        riskPenalty -
        noveltyPenalty -
        competitorPenalty

      // threshold — agent specific
      if (perceivedValue > agent.adoptionThreshold * 0.45) {
        agent.adopted = true
        cumulativeRevenue += price
      }
    }

    adoptionCurve.push(agents.filter(a => a.adopted).length)
    revenueCurve.push(cumulativeRevenue)
  }

  return {
    adoptionCurve,
    revenueCurve,
    totalAdopters: agents.filter(a => a.adopted).length,
    totalRevenue: cumulativeRevenue
  }
}