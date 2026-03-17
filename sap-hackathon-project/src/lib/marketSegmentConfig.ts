export type MarketSegmentConfig = {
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
  pricePainWeight: number
  socialBoostWeight: number
  trustWeight: number
  needMatchWeight: number
  statusWeight: number
  adoptionSpeedFactor: number
}

export type PersonaArchetype = {
  name: string
  description: string
  populationShare: number
  baseBuyProbability: number
  buyReason: string
  rejectReason: string
  socialMultiplier: number
  priceElasticity: number
}

export type ArchetypeAnalysis = {
  archetypes: PersonaArchetype[]
  dominantBarrier: string
  dominantDriver: string
  overallSentiment: "positive" | "mixed" | "negative"
}

// ─────────────────────────────────────────────────────────────────────────────
// BUSINESS MODEL TYPES
// ─────────────────────────────────────────────────────────────────────────────

export type BusinessModelType =
  | "B2C"
  | "B2B"
  | "D2C"
  | "SaaS"
  | "Marketplace"
  | "B2B2C"
  | "Restaurant"
  | "Offline_Retail"
  | "Subscription_Box"
  | "Franchise"

export type BusinessModelDetail = {
  modelType: BusinessModelType

  // ── UNIVERSAL — every model must have these ────────────────────────────────
  primaryRevenueUnit: string
  pricePerUnit: number              // LLM-derived price for this specific model
  pricingStructure: string
  revenueMultiplier: number
  salesCycleMonths: number
  churnRateMonthly: number
  expansionRevenueRate: number
  repeatPurchaseMonthly: number

  // ── B2B ───────────────────────────────────────────────────────────────────
  avgContractValueAnnual?: number
  contractLengthMonths?: number
  dealInfluencers?: number

  // ── RESTAURANT / OFFLINE ──────────────────────────────────────────────────
  avgTransactionSize?: number
  coversPerDay?: number
  tableturnsPerDay?: number
  peakHourMultiplier?: number
  seasonalityFactor?: number

  // ── MARKETPLACE ───────────────────────────────────────────────────────────
  takeRatePct?: number
  sellerToUserRatio?: number
  liquidityThresholdUsers?: number

  // ── SAAS ──────────────────────────────────────────────────────────────────
  trialConversionRate?: number
  trialDays?: number
  annualBillingDiscountPct?: number

  // ── SUBSCRIPTION BOX ──────────────────────────────────────────────────────
  boxFrequency?: string
  avgBoxValue?: number
  cogsPct?: number

  // ── FRANCHISE ─────────────────────────────────────────────────────────────
  franchiseFeeUpfront?: number
  royaltyRatePct?: number
  avgUnitRevenue?: number

  // ── LLM UNDERSTANDING ────────────────────────────────────────────────────
  llmSummary: string
  keyMetricsLabel: string
  revenueFraming: string
  unitEconLabel: string

  // ── AGE TARGETING (LLM-decided, per model) ───────────────────────────────
  requiresAgeTargeting?: boolean
  targetAgeRange?: string
  ageTargetingReason?: string
}

// ─────────────────────────────────────────────────────────────────────────────
// BUSINESS MODEL ANALYSIS RESULT
// Returned after LLM analyses selected model types + user description
// Drives: final model list, whether age is needed, price hints per model
// ─────────────────────────────────────────────────────────────────────────────

export type BusinessModelAnalysisResult = {
  confirmedModels: BusinessModelType[]
  modelInteractions: string
  requiresAgeTargeting: boolean
  ageTargetingModels: BusinessModelType[]
  ageTargetingReason?: string
  perModelPriceHints: Partial<Record<BusinessModelType, number | null>>
  analysisNarrative: string
}

// ─────────────────────────────────────────────────────────────────────────────
// TOP-LEVEL CONFIG
//
// KEY CHANGES:
// - price is OPTIONAL — derived from LLM business model analysis
// - ageRange is OPTIONAL — only asked if LLM says a model needs it
// - primaryChannels replaces primaryChannel (multi-channel support)
// - primaryChannel kept for backward compat
// ─────────────────────────────────────────────────────────────────────────────

export type UserSimConfig = {
  productName: string
  productDescription: string
  price?: number                        // OPTIONAL — LLM derives per model
  category: string
  geography: string
  ageRange?: string                     // OPTIONAL — only if LLM says needed
  incomeSegment: string
  monthlyMarketingBudget: number
  primaryChannel?: string               // DEPRECATED — kept for backward compat
  primaryChannels?: string[]            // NEW: multi-channel support
  brandAwarenessLevel: string
  simulationMonths: number
  populationSize: number
  /** What does the buyer currently use to solve this problem? (replaces competitor count/price) */
  currentSolution?: string
  /** How many warm contacts / existing audience does the founder already have? */
  existingAudience?: number
  /** What has to be true for this to succeed? (founder's riskiest assumption — stress-test axis) */
  riskiestAssumption?: string
  businessModels?: BusinessModelDetail[]
  businessModelDescription?: string
  resolvedAgeRange?: string             // populated by server after LLM decides if needed
  /** Total capital available for the runway period (USD) — used for cash runway tracking */
  totalCapital?: number
  /** Runway target in months */
  runwayMonths?: number
  /** Capital allocation breakdown from AI allocator */
  capitalAllocation?: Record<string, number>
}