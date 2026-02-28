export type MarketSegmentConfig = {
  // population parameters
  incomeLogMin: number
  incomeLogMax: number
  priceSensitivityMin: number
  priceSensitivityMax: number
  riskToleranceMin: number
  riskToleranceMax: number
  socialInfluenceMin: number
  socialInfluenceMax: number
  techAdoptionMin: number
  techAdoptionMax: number
  avgConnectionsPerAgent: number

  // formula weights — LLM decides these per scenario
  pricePainWeight: number       // how much price hurts in this market (1-5)
  socialBoostWeight: number     // how much word of mouth matters (0.1-1)
  trustWeight: number           // how much brand trust matters (0.1-1)
  needMatchWeight: number       // how much solving the problem matters (0.1-1)
  statusWeight: number          // how much status/prestige matters (0.1-1)
  adoptionSpeedFactor: number   // how fast this market adopts new things (0.5-2)
}

export type UserSimConfig = {
  productName: string
  productDescription: string
  price: number
  category: string
  geography: string
  ageRange: string
  incomeSegment: string
  monthlyMarketingBudget: number
  primaryChannel: string
  brandAwarenessLevel: string
  simulationMonths: number
  populationSize: number
  competitorCount: number
  competitorPriceLevel: string
}