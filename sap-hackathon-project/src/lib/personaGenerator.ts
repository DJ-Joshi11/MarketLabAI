import { MarketSegmentConfig } from "./marketSegmentConfig"

export type Agent = {
  id: number
  income: number
  needLevel: number
  priceSensitivity: number
  riskAversion: number
  socialInfluence: number
  statusSeeking: number
  adoptionThreshold: number
  adopted: boolean
  connections: number[]
}

function randomBetween(min: number, max: number) {
  return Math.random() * (max - min) + min
}

function generateIncome(logMin: number, logMax: number) {
  return Math.exp(randomBetween(logMin, logMax))
}

export function generateAgents(count: number, config: MarketSegmentConfig): Agent[] {
  const agents: Agent[] = []

  for (let i = 0; i < count; i++) {
    const techAdoption = randomBetween(config.techAdoptionMin, config.techAdoptionMax)
    const riskTolerance = randomBetween(config.riskToleranceMin, config.riskToleranceMax)

    agents.push({
      id: i,
      income: generateIncome(config.incomeLogMin, config.incomeLogMax),
      needLevel: randomBetween(0, 1),
      priceSensitivity: randomBetween(config.priceSensitivityMin, config.priceSensitivityMax),
      riskAversion: 1 - riskTolerance,
      socialInfluence: randomBetween(config.socialInfluenceMin, config.socialInfluenceMax),
      statusSeeking: randomBetween(0, 1),
      adoptionThreshold: 1 - techAdoption,
      adopted: false,
      connections: []
    })
  }

  for (const agent of agents) {
    const connections = new Set<number>()
    const targetConnections = Math.max(2, Math.round(config.avgConnectionsPerAgent))
    while (connections.size < targetConnections) {
      const other = Math.floor(Math.random() * count)
      if (other !== agent.id) connections.add(other)
    }
    agent.connections = Array.from(connections)
  }

  return agents
}