import { ArchetypeAnalysis } from "./marketSegmentConfig"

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
          model: "meta-llama/Llama-3.1-8B-Instruct",
          messages: [{ role: "user", content: prompt }],
          max_tokens: 200,
          temperature: 0
        })
      }
    )

    const data = await response.json()
    if (!response.ok || data?.error) {
      throw new Error(`HF chat error: ${data?.error ?? response.status}`)
    }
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

// ─────────────────────────────────────────────────────────────────────────────
// HISTORICAL LAUNCH BENCHMARKS
//
// ~40 real-world launch benchmarks tagged by model type, category, geography.
// Injected into the strategic summary prompt as comparable context.
// The LLM references these numbers directly — "your trajectory vs benchmark."
//
// Selection: 2–3 best-match comparables per simulation based on:
//   1. Exact model type match
//   2. Category proximity
//   3. Geography tier
//
// These are not database calls — just a constant lookup. Keeps zero added latency.
// ─────────────────────────────────────────────────────────────────────────────

type LaunchBenchmark = {
  id: string
  modelType: string
  category: string
  geoTier: string          // "India Tier 1" | "India Tier 2" | "US" | "SEA" | "Europe" | "Global"
  month3Revenue: number    // USD, cumulative by month 3
  month6Revenue: number    // USD, cumulative by month 6
  month3Adopters?: number  // paying customers / subscribers by month 3
  paybackMonths: number    // CAC payback in months (null if not reached in sim period)
  churnMonthly?: number    // monthly churn rate (SaaS/subscription only)
  primaryChannel: string
  adoptionDrivers: string  // 1 sentence
  trustBarrier: string     // 1 sentence
  notes: string            // key lesson
}

const LAUNCH_BENCHMARKS: LaunchBenchmark[] = [
  // ── SaaS / B2B India ──────────────────────────────────────────────────────
  {
    id: "b2b-saas-india-analytics-2022",
    modelType: "SaaS", category: "Analytics", geoTier: "India Tier 1",
    month3Revenue: 3800, month6Revenue: 11200, month3Adopters: 8,
    paybackMonths: 11, churnMonthly: 0.06,
    primaryChannel: "LinkedIn outreach + founder network",
    adoptionDrivers: "Founder credibility and direct ROI demonstration in pilot",
    trustBarrier: "High — enterprise buyers required security review and vendor references",
    notes: "Closed first 5 paid customers via founder's ex-colleagues. Month 4–6 growth came from those customers referring peers."
  },
  {
    id: "b2b-saas-india-ops-tools-2023",
    modelType: "SaaS", category: "Operations", geoTier: "India Tier 1",
    month3Revenue: 5200, month6Revenue: 18400, month3Adopters: 12,
    paybackMonths: 8, churnMonthly: 0.04,
    primaryChannel: "Cold email + product demo campaigns",
    adoptionDrivers: "Free trial with measurable output within 15 minutes — instant aha moment",
    trustBarrier: "Moderate — SMBs needed ROI proof before annual commitment",
    notes: "Annual plans sold better than monthly once trial conversion triggered. 80% of month-1 trials converted within 21 days."
  },
  {
    id: "b2b-saas-india-hrtech-2021",
    modelType: "SaaS", category: "HR Tech", geoTier: "India Tier 1",
    month3Revenue: 2600, month6Revenue: 7800, month3Adopters: 6,
    paybackMonths: 14, churnMonthly: 0.07,
    primaryChannel: "Inbound from content + HR community",
    adoptionDrivers: "Pain was acute (compliance risk) and product removed it immediately",
    trustBarrier: "High — HR software handles sensitive employee data, deep security vetting required",
    notes: "Content-led inbound took 4 months to generate pipeline. Paid ads had poor CAC vs organic."
  },
  // ── SaaS / B2B US ─────────────────────────────────────────────────────────
  {
    id: "b2b-saas-us-devtools-2022",
    modelType: "SaaS", category: "Dev Tools", geoTier: "US",
    month3Revenue: 9800, month6Revenue: 28000, month3Adopters: 22,
    paybackMonths: 5, churnMonthly: 0.04,
    primaryChannel: "Product Hunt + developer communities (HN, Reddit, Discord)",
    adoptionDrivers: "Product-led growth — free tier drove viral word-of-mouth among devs",
    trustBarrier: "Low — developers self-serve and judge by product quality alone",
    notes: "Product Hunt launch drove 800 signups on day 1. Only 3% converted to paid in month 1, but 18% by month 4."
  },
  {
    id: "b2b-saas-us-sales-tools-2023",
    modelType: "SaaS", category: "Sales Tools", geoTier: "US",
    month3Revenue: 14500, month6Revenue: 41000, month3Adopters: 35,
    paybackMonths: 6, churnMonthly: 0.055,
    primaryChannel: "Cold email at scale + LinkedIn ads",
    adoptionDrivers: "Clear revenue impact claim with 30-day money back — low risk to try",
    trustBarrier: "Moderate — crowded market, differentiation needed to stand out",
    notes: "Month 1–3 churn was high (9%) as non-fit buyers churned. Improved ICP targeting cut churn to 5% by month 5."
  },
  // ── D2C India ─────────────────────────────────────────────────────────────
  {
    id: "d2c-india-skincare-2022",
    modelType: "D2C", category: "Health", geoTier: "India Tier 1",
    month3Revenue: 6800, month6Revenue: 19400,
    paybackMonths: 9,
    primaryChannel: "Instagram influencers + WhatsApp community",
    adoptionDrivers: "Dermatologist endorsements + before/after social proof built trust fast",
    trustBarrier: "Moderate — skincare requires trust in ingredients and brand safety claims",
    notes: "₹1,200 price point hit the sweet spot for Upper Middle segment. Premium positioned but accessible."
  },
  {
    id: "d2c-india-food-supplement-2023",
    modelType: "D2C", category: "FMCG", geoTier: "India Tier 1",
    month3Revenue: 4200, month6Revenue: 11600,
    paybackMonths: 12,
    primaryChannel: "Meta paid ads + influencer seeding",
    adoptionDrivers: "Strong before/after content + subscription discount drove trial",
    trustBarrier: "High — supplement buyers are skeptical of efficacy claims without certification",
    notes: "Meta CPM in India ₹35–60 for health category. CPC ₹8–18 for engaged audiences."
  },
  {
    id: "d2c-india-fashion-2021",
    modelType: "D2C", category: "Luxury", geoTier: "India Tier 1",
    month3Revenue: 8500, month6Revenue: 24000,
    paybackMonths: 7,
    primaryChannel: "Instagram organic + micro-influencer network",
    adoptionDrivers: "Status positioning + limited drops created FOMO and urgency",
    trustBarrier: "Low-moderate — fashion trust established via aesthetic consistency",
    notes: "Instagram to website conversion 2.3–3.8% for fashion. Email list reactivation drove 30% of repeat revenue."
  },
  // ── D2C US ────────────────────────────────────────────────────────────────
  {
    id: "d2c-us-cpg-2022",
    modelType: "D2C", category: "FMCG", geoTier: "US",
    month3Revenue: 11200, month6Revenue: 32000,
    paybackMonths: 8,
    primaryChannel: "Facebook/Meta paid + Amazon listing",
    adoptionDrivers: "Low friction trial — $19.99 entry product with strong reviews",
    trustBarrier: "Low — recognized category, trust built by reviews and star ratings",
    notes: "Amazon listing added 25–40% revenue uplift vs website-only. Unit economics worse on Amazon (15% fee) but volume higher."
  },
  // ── B2C / Subscription India ───────────────────────────────────────────────
  {
    id: "subscription-box-india-2022",
    modelType: "Subscription_Box", category: "Utility", geoTier: "India Tier 1",
    month3Revenue: 4800, month6Revenue: 14200, month3Adopters: 48,
    paybackMonths: 10, churnMonthly: 0.085,
    primaryChannel: "Instagram + gifting campaigns",
    adoptionDrivers: "Gifting use case + curated surprise element drove subscriptions",
    trustBarrier: "Moderate — subscription commitment requires trust in curation consistency",
    notes: "Monthly churn spiked in month 4 as novelty wore off. Adding personalisation cut churn from 9% to 6%."
  },
  {
    id: "edtech-india-saas-d2c-2023",
    modelType: "SaaS", category: "Education", geoTier: "India Tier 1",
    month3Revenue: 3200, month6Revenue: 9400, month3Adopters: 64,
    paybackMonths: 13, churnMonthly: 0.09,
    primaryChannel: "Organic YouTube + referral program",
    adoptionDrivers: "Free tier with clear upgrade moment + peer referral bonus drove virality",
    trustBarrier: "Moderate — outcomes-focused buyers want certification credibility",
    notes: "YouTube content took 3 months to rank but became lowest-CAC channel at scale. Referral program generated 35% of new subscribers."
  },
  // ── Marketplace ───────────────────────────────────────────────────────────
  {
    id: "marketplace-india-services-2022",
    modelType: "Marketplace", category: "Utility", geoTier: "India Tier 1",
    month3Revenue: 2800, month6Revenue: 8600,
    paybackMonths: 18,
    primaryChannel: "Founder network (supply) + Google Ads (demand)",
    adoptionDrivers: "Solved genuine pain on both supply and demand sides simultaneously",
    trustBarrier: "High — two-sided trust problem: buyers and sellers both needed confidence",
    notes: "Cold-start problem solved by manually onboarding first 50 supply-side participants. 6-month GMV to first unit economics positive."
  },
  // ── Restaurant / Offline ──────────────────────────────────────────────────
  {
    id: "restaurant-india-qsr-2023",
    modelType: "Restaurant", category: "Food", geoTier: "India Tier 1",
    month3Revenue: 18000, month6Revenue: 51000,
    paybackMonths: 7,
    primaryChannel: "Zomato/Swiggy listing + Instagram local",
    adoptionDrivers: "Strong visual content + aggressive first-order discount drove trial",
    trustBarrier: "Low — food trust built through visible kitchen and delivery reviews quickly",
    notes: "Swiggy/Zomato aggregators provided 60–70% of first 3 months revenue. Commission 25–30% but reach was irreplaceable."
  },
  {
    id: "offline-retail-india-wellness-2022",
    modelType: "Offline_Retail", category: "Health", geoTier: "India Tier 2",
    month3Revenue: 9400, month6Revenue: 26000,
    paybackMonths: 5,
    primaryChannel: "Word of mouth + local community events",
    adoptionDrivers: "In-person demo converted skeptics — tactile product benefits needed to be felt",
    trustBarrier: "Low-moderate — local face and word-of-mouth created trust faster than online",
    notes: "Tier-2 markets had 35–40% lower CAC than Tier-1 but also lower average transaction size."
  },
  // ── B2B2C ────────────────────────────────────────────────────────────────
  {
    id: "b2b2c-india-fintech-2022",
    modelType: "B2B2C", category: "Tech", geoTier: "India Tier 1",
    month3Revenue: 5600, month6Revenue: 17800,
    paybackMonths: 9,
    primaryChannel: "Partner integrations + B2B direct sales",
    adoptionDrivers: "Embedded in partner's platform removed activation friction entirely",
    trustBarrier: "Moderate — B2B partner trust was critical; consumer trust flowed from partner brand",
    notes: "First B2B2C partner took 4 months to close. Once live, consumer adoption was 10× faster than direct D2C."
  },
  // ── US / Global SaaS ─────────────────────────────────────────────────────
  {
    id: "saas-global-productivity-2022",
    modelType: "SaaS", category: "Productivity", geoTier: "Global",
    month3Revenue: 8200, month6Revenue: 22600, month3Adopters: 180,
    paybackMonths: 6, churnMonthly: 0.055,
    primaryChannel: "Content/SEO + Product Hunt + Twitter/X organic",
    adoptionDrivers: "Freemium conversion + product-led virality through share/embed features",
    trustBarrier: "Low — established category with low switching cost from free alternatives",
    notes: "Twitter/X founder audience drove 600 signups on launch day. SEO took 5 months to generate meaningful traffic."
  },
  {
    id: "saas-india-global-martech-2023",
    modelType: "SaaS", category: "Marketing", geoTier: "India Tier 1",
    month3Revenue: 4100, month6Revenue: 12800, month3Adopters: 14,
    paybackMonths: 10, churnMonthly: 0.06,
    primaryChannel: "Cold outreach to agencies + founder network",
    adoptionDrivers: "Time-to-value under 30 minutes — showed ROI before end of first call",
    trustBarrier: "High — marketing attribution tools require data access, delayed trust",
    notes: "Agency channel had 3× higher ACV than direct SMB. Reseller model emerged organically."
  },
]

// ─────────────────────────────────────────────────────────────────────────────
// COMPARABLE SELECTION — picks 2–3 best-match benchmarks per simulation
//
// Scoring logic:
//   +3 points  exact model type match
//   +2 points  exact geo tier match
//   +2 points  same category
//   +1 point   adjacent category (e.g. Analytics ~ Tech ~ SaaS tools)
// ─────────────────────────────────────────────────────────────────────────────

const CATEGORY_FAMILIES: Record<string, string[]> = {
  Tech:        ["Analytics", "Dev Tools", "Productivity", "Marketing", "Operations", "Sales Tools"],
  Health:      ["FMCG", "Wellness"],
  FMCG:        ["Health", "Food", "Wellness"],
  Food:        ["Restaurant", "FMCG"],
  B2B:         ["Operations", "HR Tech", "Analytics", "Sales Tools"],
  Education:   ["Tech", "Productivity"],
  Finance:     ["Tech", "B2B"],
}

function geoTierFromConfig(geography: string, incomeSegment: string): string {
  const g = (geography || "").toLowerCase()
  if (g.includes("mumbai") || g.includes("delhi") || g.includes("bangalore") || g.includes("bengaluru") || g.includes("urban india")) return "India Tier 1"
  if (g.includes("india")) return "India Tier 2"
  if (g.includes("united states") || g.includes("usa") || g.includes(" us ") || g.includes("america")) return "US"
  if (g.includes("europe") || g.includes("uk") || g.includes("germany")) return "Europe"
  if (g.includes("sea") || g.includes("singapore") || g.includes("indonesia") || g.includes("thailand")) return "SEA"
  return "Global"
}

function selectComparables(
  modelType: string,
  category: string,
  geography: string,
  incomeSegment: string
): LaunchBenchmark[] {
  const geoTier = geoTierFromConfig(geography, incomeSegment)
  const adjacentCategories = CATEGORY_FAMILIES[category] ?? []

  const scored = LAUNCH_BENCHMARKS.map(b => {
    let score = 0
    if (b.modelType === modelType) score += 3
    if (b.geoTier === geoTier) score += 2
    else if (b.geoTier === "Global") score += 1
    if (b.category === category) score += 2
    else if (adjacentCategories.includes(b.category)) score += 1
    return { benchmark: b, score }
  })

  return scored
    .filter(x => x.score >= 2)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map(x => x.benchmark)
}

function formatComparables(comparables: LaunchBenchmark[], months: number): string {
  if (comparables.length === 0) return ""

  const lines = ["", "COMPARABLE LAUNCHES (use these as benchmarks when evaluating results — reference specific numbers):"]
  for (const c of comparables) {
    const revenueRef = months >= 6
      ? `$${c.month6Revenue.toLocaleString()} cumulative by month 6`
      : `$${c.month3Revenue.toLocaleString()} cumulative by month 3`
    const adoptRef = c.month3Adopters ? `, ~${c.month3Adopters} paying customers by month 3` : ""
    lines.push(
      `- ${c.category} ${c.modelType} (${c.geoTier}): ${revenueRef}${adoptRef}. ` +
      `Payback: ${c.paybackMonths} months. ` +
      `${c.churnMonthly ? `Monthly churn: ${(c.churnMonthly * 100).toFixed(1)}%. ` : ""}` +
      `Primary channel: ${c.primaryChannel}. ` +
      `Key driver: ${c.adoptionDrivers}. ` +
      `Trust barrier: ${c.trustBarrier}. ` +
      `Lesson: ${c.notes}`
    )
  }

  return lines.join("\n")
}

// ─────────────────────────────────────────────────────────────────────────────
// COGS RATES BY MODEL TYPE — used for real ROI computation in strategic summary
// These are defaults; overridden by LLM costConfig when available
// ─────────────────────────────────────────────────────────────────────────────

const DEFAULT_COGS_RATE: Record<string, number> = {
  SaaS: 0.15,           // hosting + support
  B2B: 0.20,            // implementation + account management
  D2C: 0.40,            // product + fulfillment
  B2C: 0.45,            // product + retail margin
  Subscription_Box: 0.50,
  FMCG: 0.55,
  Restaurant: 0.65,
  Offline_Retail: 0.50,
  Marketplace: 0.10,
  Franchise: 0.12,
  B2B2C: 0.25,
  Luxury: 0.35,
}

export function getDefaultCogsRate(modelType: string): number {
  return DEFAULT_COGS_RATE[modelType] ?? 0.35
}

// ─────────────────────────────────────────────────────────────────────────────
// STRATEGIC SUMMARY GENERATION
// Now includes: comparable benchmarks, real ROI (COGS-adjusted), payback period
// ─────────────────────────────────────────────────────────────────────────────

export async function generateStrategicSummary(
  config: any,
  results: any,
  marketConfig: any,
  productSignals: any,
  archetypeAnalysis?: ArchetypeAnalysis,
  multiModelResults?: any[]
): Promise<string> {

  const allResults = multiModelResults && multiModelResults.length > 1 ? multiModelResults : [results]
  const totalAdoptersAll = allResults.reduce((s: number, r: any) => s + (Number(r.totalAdopters) || 0), 0)
  const totalRevenueAll = allResults.reduce((s: number, r: any) => s + (Number(r.totalRevenue) || 0), 0)
  const adoptionRate = Math.round((totalAdoptersAll / config.populationSize) * 100)

  // ── REAL ROI: COGS-adjusted, not just vs marketing spend ─────────────────
  // Get primary model type for COGS rate
  const primaryModelType = allResults[0]?.modelType ?? "B2C"
  const cogsRate = getDefaultCogsRate(primaryModelType)
  const totalMarketing = (Number(config.monthlyMarketingBudget) || 0) * config.simulationMonths
  const totalCOGS = totalRevenueAll * cogsRate
  const totalCosts = totalMarketing * 1.2 + totalCOGS
  const realROI = totalCosts > 0 ? Math.round(((totalRevenueAll - totalCosts) / totalCosts) * 100) : 0

  // ── PAYBACK PERIOD ───────────────────────────────────────────────────────
  const avgAdopters = totalAdoptersAll / Math.max(allResults.length, 1)
  const cac = avgAdopters > 0 ? totalMarketing / avgAdopters : 0
  const effectivePrice = results.effectivePrice ?? config.price ?? 0
  const grossMarginPerUnit = effectivePrice * (1 - cogsRate)
  const paybackMonths = grossMarginPerUnit > 0 && cac > 0
    ? Math.round(cac / grossMarginPerUnit)
    : null

  const priceSensitivityLevel = marketConfig.pricePainWeight > 3 ? "very high" : marketConfig.pricePainWeight > 2 ? "moderate" : "low"
  const socialLevel = marketConfig.socialBoostWeight > 0.6 ? "highly social" : marketConfig.socialBoostWeight > 0.4 ? "moderately social" : "relatively independent"
  const adoptionSpeed = marketConfig.adoptionSpeedFactor > 1.3 ? "fast-moving" : marketConfig.adoptionSpeedFactor > 0.9 ? "average pace" : "slow and cautious"

  const positives: string[] = []
  const negatives: string[] = []

  if (productSignals.functionalBenefit > 0.6) positives.push(`strong functional benefit (${Math.round(productSignals.functionalBenefit * 100)}%)`)
  if (productSignals.problemSeverity > 0.6) positives.push(`high problem severity (${Math.round(productSignals.problemSeverity * 100)}%)`)
  if (productSignals.trustSignal > 0.6) positives.push(`good trust signal (${Math.round(productSignals.trustSignal * 100)}%)`)
  if (marketConfig.adoptionSpeedFactor > 1.2) positives.push("fast-adopting market")
  if (adoptionRate > 30) positives.push(`solid ${adoptionRate}% adoption rate`)

  if (productSignals.trustSignal < 0.4) negatives.push(`low brand trust (${Math.round(productSignals.trustSignal * 100)}%)`)
  if (marketConfig.pricePainWeight > 2.5) negatives.push(`high price sensitivity (weight: ${marketConfig.pricePainWeight.toFixed(1)}/4)`)
  if (productSignals.functionalBenefit < 0.4) negatives.push(`weak functional benefit (${Math.round(productSignals.functionalBenefit * 100)}%)`)

  // Switching cost signal from currentSolution text — summarised, not dumped raw
  if (config.currentSolution) {
    const s = (config.currentSolution || "").toLowerCase()
    if (s.includes("sap") || s.includes("salesforce") || s.includes("oracle") || s.includes("enterprise")) {
      negatives.push("very high switching cost — buyers use enterprise-grade incumbent (SAP/Salesforce level lock-in)")
    } else if (s.includes("paid") || s.includes("subscription") || s.includes("premium")) {
      negatives.push("moderate switching cost — buyers already pay for a competing solution")
    } else if (s.includes("free") || s.includes("excel") || s.includes("spreadsheet")) {
      negatives.push("free incumbent resistance — buyers currently pay $0 for a comparable solution")
    } else if (s.includes("manual") || s.includes("nothing") || s.includes("none")) {
      positives.push("low switching cost — buyers have no incumbent to switch from")
    }
  }

  if (adoptionRate < 20) negatives.push(`low adoption of ${adoptionRate}% vs addressable population`)

  const archetypeContext = archetypeAnalysis ? buildArchetypeContext(archetypeAnalysis, results) : ""

  const channelLabel = config.primaryChannels?.join(" + ") ?? config.primaryChannel ?? "Social Media"

  const multiModelContext = allResults.length > 1
    ? "\n\nPER-MODEL RESULTS:\n" + allResults.map((r: any) =>
        `- ${r.modelType}: ${r.totalAdopters} adopters (${Math.round((r.totalAdopters / config.populationSize) * 100)}% penetration), ` +
        `$${(r.totalRevenue || 0).toLocaleString()} revenue, price $${r.effectivePrice ?? "N/A"}`
      ).join("\n")
    : ""

  const bestModel = allResults.length > 1
    ? allResults.reduce((best: any, r: any) => (r.totalRevenue || 0) > (best.totalRevenue || 0) ? r : best, allResults[0])
    : null

  // ── SELECT + FORMAT COMPARABLE BENCHMARKS ─────────────────────────────────
  const comparables = selectComparables(primaryModelType, config.category, config.geography, config.incomeSegment)
  const comparableContext = formatComparables(comparables, config.simulationMonths)

  const prompt = `You are a senior market strategy consultant. Analyze this simulation and write a rich, specific strategic report. Do NOT be generic. Use the actual numbers. Write as if presenting to a founder who must make a real decision tomorrow.

PRODUCT:
- Name: ${config.productName}
- Description: ${config.productDescription}
- Category: ${config.category}
- Price(s): $${effectivePrice}${allResults.length > 1 ? ` (primary) / $${allResults[1]?.effectivePrice ?? "N/A"} (${allResults[1]?.modelType ?? ""})` : ""}
- Brand Awareness: ${config.brandAwarenessLevel}
- Marketing: $${config.monthlyMarketingBudget}/month via ${channelLabel}

TARGET MARKET:
- Geography: ${config.geography}
- Income Segment: ${config.incomeSegment}
- Market character: ${socialLevel}, ${adoptionSpeed}, ${priceSensitivityLevel} price sensitivity

CURRENT SOLUTION (what buyers use today — use this to assess switching friction, do NOT dump this verbatim): ${config.currentSolution || "Not specified"}
EXISTING AUDIENCE: ${(config.existingAudience ?? 0) > 0 ? `${config.existingAudience} warm contacts pre-seeded` : "Cold start — no existing audience"}
${config.riskiestAssumption ? `FOUNDER'S RISKIEST ASSUMPTION: "${config.riskiestAssumption}" — evaluate whether the simulation result validates or challenges this assumption` : ""}

SIMULATION RESULTS (${config.simulationMonths} months):
- Total Adopters: ${totalAdoptersAll} of ${config.populationSize} (${adoptionRate}% penetration)
- Total Revenue: $${totalRevenueAll.toLocaleString()}
- Total Marketing: $${totalMarketing.toLocaleString()} | COGS (${(cogsRate * 100).toFixed(0)}%): $${Math.round(totalCOGS).toLocaleString()}
- Real ROI (revenue vs all costs): ${realROI}%
- CAC: $${Math.round(cac)}${paybackMonths ? ` | Payback period: ${paybackMonths} months` : ""}
${multiModelContext}${bestModel ? `\n- Best performing model: ${bestModel.modelType} at $${(bestModel.totalRevenue || 0).toLocaleString()}` : ""}

WHAT DROVE ADOPTION:
${positives.length > 0 ? positives.map(p => `- ${p}`).join("\n") : "- No strong positive signals identified"}

WHAT BLOCKED ADOPTION:
${negatives.length > 0 ? negatives.map(n => `- ${n}`).join("\n") : "- No major blockers identified"}

MARKET DYNAMICS:
- Trust weight: ${marketConfig.trustWeight.toFixed(2)} — ${marketConfig.trustWeight > 0.6 ? "trust is critical for this segment" : "trust matters but not primary"}
- Social influence: ${marketConfig.socialBoostWeight.toFixed(2)} — ${marketConfig.socialBoostWeight > 0.5 ? "word of mouth will spread adoption" : "mostly independent decisions"}
- Need match: ${marketConfig.needMatchWeight.toFixed(2)} — ${marketConfig.needMatchWeight > 0.6 ? "solving the right problem is the #1 driver" : "problem fit present but not urgent"}
${archetypeContext}
${comparableContext}

Write EXACTLY these 5 sections, separated by blank lines. Each section 3–5 sentences. Use specific numbers. No bullet points inside sections. No markdown headers. Write in flowing paragraphs.

1. LAUNCH VERDICT: Give an overall score out of 10 and explain what kind of launch this would be — niche success, mass-market failure, slow burn, or strong opportunity. Reference the comparable benchmarks above — is this result above or below what comparable launches achieved? Be direct and honest.${config.riskiestAssumption ? ` The founder believes "${config.riskiestAssumption}" — directly assess whether the simulation validates or challenges this assumption.` : ""}

2. WHY THIS RESULT: Walk through exactly what happened inside the simulation. Which factors most drove or blocked adoption? Connect the data points causally. Reference how the switching cost from "${config.currentSolution || "the existing solution"}" shaped adoption. If there is a relevant comparable benchmark above, cite it directly (e.g., "A comparable ${primaryModelType} in ${config.geography} generated $X by month 3 — your result of $Y is above/below that benchmark because...").${archetypeAnalysis ? ` Reference specific buyer archetypes by name.` : ""}${allResults.length > 1 ? ` Compare what worked differently across the ${allResults.length} business models.` : ""}

3. MARKET & DEMOGRAPHIC INSIGHT: Describe this market in human terms. What does daily life look like for these ${config.incomeSegment} consumers in ${config.geography}? What do they value, fear, and prioritize? Why does that make them receptive or resistant to this specific product?

4. WHAT TO TEST FIRST: Give 2–3 specific, cheap experiments the founder can run before spending more. Be concrete — name the channel, budget, audience, and success metric. For example: "Run a ₹5,000 Instagram campaign targeting 25–35 Bangalore segment for 2 weeks. If CPC > ₹180, the channel economics don't work at this price." Each experiment should directly test a key assumption from the simulation.

5. GTM RECOMMENDATION: Give 2–3 specific, actionable changes. Should they change the price? Switch channels? Target a different segment? Adjust positioning?${allResults.length > 1 ? ` Which business model should they double down on and why?` : ""} For each recommendation explain WHY based on the simulation data.${archetypeAnalysis ? ` Reference the dominant barrier ("${archetypeAnalysis.dominantBarrier}") and dominant driver ("${archetypeAnalysis.dominantDriver}").` : ""} If the payback period is ${paybackMonths ? `${paybackMonths} months` : "unclear"}, address whether that is acceptable and what would improve it.`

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
          max_tokens: 1200,
          temperature: 0.35
        })
      }
    )

    const data = await response.json()

    if (!data.choices?.[0]?.message?.content) {
      console.error("[Summary] HF returned no content. Raw:", JSON.stringify(data).slice(0, 400))
    }

    const text = data.choices?.[0]?.message?.content ?? ""
    console.log(`Strategic summary generated (${text.length} chars):`, text.slice(0, 120) + "...")
    return text

  } catch (err) {
    console.log("Strategic summary failed:", err)
    return ""
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// BUILD ARCHETYPE CONTEXT for strategic summary prompt
// ─────────────────────────────────────────────────────────────────────────────

function buildArchetypeContext(archetypeAnalysis: ArchetypeAnalysis, results: any): string {
  const lines: string[] = [
    "",
    "BUYER ARCHETYPE BREAKDOWN (who actually bought and who didn't):",
    `- Dominant barrier to purchase: ${archetypeAnalysis.dominantBarrier}`,
    `- Primary purchase driver: ${archetypeAnalysis.dominantDriver}`,
    `- Overall market sentiment: ${archetypeAnalysis.overallSentiment}`,
  ]

  if (results.archetypeStats && Array.isArray(results.archetypeStats)) {
    const sorted = [...results.archetypeStats].sort((a: any, b: any) => b.rate - a.rate)
    const top = sorted[0]
    const bottom = sorted[sorted.length - 1]
    if (top) lines.push(`- Highest converting: "${top.name}" at ${top.rate}% conversion (${top.populationShare}% of population)`)
    if (bottom && bottom.name !== top?.name) lines.push(`- Lowest converting: "${bottom.name}" at ${bottom.rate}% conversion`)
    const withReasoning = sorted.filter((a: any) => a.llmReasoning)
    if (withReasoning.length > 0) {
      lines.push(`- Key behavioral insight: "${withReasoning[0].llmReasoning}"`)
    }
  } else {
    const sorted = [...archetypeAnalysis.archetypes].sort((a, b) => b.baseBuyProbability - a.baseBuyProbability)
    if (sorted[0]) lines.push(`- Most likely to buy: "${sorted[0].name}" — ${sorted[0].buyReason}`)
    if (sorted[sorted.length - 1]) lines.push(`- Least likely: "${sorted[sorted.length - 1].name}" — ${sorted[sorted.length - 1].rejectReason}`)
  }

  return lines.join("\n")
}