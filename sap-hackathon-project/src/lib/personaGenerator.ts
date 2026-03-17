import { MarketSegmentConfig, PersonaArchetype } from "./marketSegmentConfig"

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
  archetypeIndex: number        // which archetype this agent belongs to
  baseBuyProbability: number    // inherited from archetype — the human decision floor
  socialMultiplier: number      // how much peer pressure moves them
  priceElasticity: number       // how price-sensitive they specifically are
}

function randomBetween(min: number, max: number) {
  return Math.random() * (max - min) + min
}

function generateIncome(logMin: number, logMax: number) {
  return Math.exp(randomBetween(logMin, logMax))
}

function pickArchetype(archetypes: PersonaArchetype[]): { index: number; archetype: PersonaArchetype } {
  const rand = Math.random()
  let cumulative = 0
  for (let i = 0; i < archetypes.length; i++) {
    cumulative += archetypes[i].populationShare
    if (rand <= cumulative) return { index: i, archetype: archetypes[i] }
  }
  return { index: archetypes.length - 1, archetype: archetypes[archetypes.length - 1] }
}

export function generateAgents(
  count: number,
  config: MarketSegmentConfig,
  archetypes: PersonaArchetype[]
): Agent[] {
  const agents: Agent[] = []

  for (let i = 0; i < count; i++) {
    const techAdoption = randomBetween(config.techAdoptionMin, config.techAdoptionMax)
    const riskTolerance = randomBetween(config.riskToleranceMin, config.riskToleranceMax)
    const { index, archetype } = pickArchetype(archetypes)

    // add small individual variation around archetype base (±15%)
    const individualVariation = randomBetween(-0.15, 0.15)
    const personalBuyProb = Math.min(Math.max(
      archetype.baseBuyProbability + individualVariation, 0.01
    ), 0.92)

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
      connections: [],
      archetypeIndex: index,
      baseBuyProbability: personalBuyProb,
      socialMultiplier: archetype.socialMultiplier,
      priceElasticity: archetype.priceElasticity
    })
  }

  // build social network
  for (const agent of agents) {
    const connections = new Set<number>()
    const targetConnections = Math.max(2, Math.round(config.avgConnectionsPerAgent))
    // bias connections slightly toward same archetype (people cluster with similar people)
    const sameArchetype = agents.filter(a => a.id !== agent.id && a.archetypeIndex === agent.archetypeIndex)
    const others = agents.filter(a => a.id !== agent.id && a.archetypeIndex !== agent.archetypeIndex)

    // 60% same archetype connections, 40% cross-archetype
    const sameCount = Math.min(Math.floor(targetConnections * 0.6), sameArchetype.length)
    const crossCount = targetConnections - sameCount

    for (let j = 0; j < sameCount && sameArchetype.length > 0; j++) {
      const pick = sameArchetype[Math.floor(Math.random() * sameArchetype.length)]
      connections.add(pick.id)
    }
    for (let j = 0; j < crossCount && others.length > 0; j++) {
      const pick = others[Math.floor(Math.random() * others.length)]
      connections.add(pick.id)
    }

    agent.connections = Array.from(connections)
  }

  return agents
}