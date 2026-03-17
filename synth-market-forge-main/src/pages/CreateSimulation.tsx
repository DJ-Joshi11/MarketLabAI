// ═══════════════════════════════════════════════════════════════════════════════
// CreateSimulation.tsx — MarketLab AI
// ═══════════════════════════════════════════════════════════════════════════════
//
// COMPLETE FIELD × LLM × MATH REFERENCE
// ──────────────────────────────────────
//
// STEP 1 — PRODUCT
//   productName          — plain string, no LLM at input time
//   productDescription   — plain string, no LLM at input time
//   category             — dropdown, no LLM at input time
//   targetDemographic    — FREE TEXT textarea
//                         ► LLM CALL A (Anthropic API, debounced 1400ms after typing stops)
//                           Deep demographic intelligence extraction:
//                           → psychographicProfile, priceAnchoring, switchingFriction,
//                             digitalMaturity, inferredIncomeRange, socialDynamics,
//                             keyBuyingTriggers[], keyRejectionReasons[]
//                           This object is stored in form.demographicIntel and forwarded
//                           to ALL backend LLM calls as enriched geography context.
//                           Math impact: inferredIncomeRange feeds incomeLogMin/Max in
//                           marketConfigInferrer; psychographicProfile feeds archetype
//                           persona generation.
//
// STEP 2 — BUSINESS MODELS
//   businessModels[]     — multi-select chips (no LLM yet)
//   businessModelDescription — textarea (no LLM yet)
//
//   "Analyze & Extract" button → TWO parallel LLM calls:
//   ► LLM CALL B: POST /api/analyze-business-model (existing backend)
//     Input: modelTypes, description, productName, productDescription,
//            category, geography=targetDemographic, incomeSegment
//     Output: confirmedModels, requiresAgeTargeting, ageTargetingModels,
//             perModelPriceHints, analysisNarrative, modelInteractions
//
//   ► LLM CALL C: Anthropic API (feature extraction + simulation count)
//     Input: all of above + demographicIntel summary
//     Output: keyFeatures[], simulationCount (LLM consolidates model combos),
//             simulationRationale, needsIncomeInput (bool),
//             derivedIncomeSegment (for B2B/Franchise/Marketplace),
//             incomeInputReason, priceInsight, mainRisk
//
//   simulationCount math: LLM decides based on model overlap
//     SaaS + D2C = 1 (consumer SaaS)        B2B + D2C = 2
//     B2B alone  = 1                          Restaurant + D2C = 2
//     B2B + SaaS = 2 (enterprise + consumer)
//
//   incomeSegment routing:
//     needsIncomeInput=true  → show segment picker (D2C, Restaurant, Sub_Box, Offline_Retail)
//     needsIncomeInput=false → use derivedIncomeSegment silently (B2B → "Business Decision-Maker",
//                              Franchise → "Franchisee Operator", Marketplace → "Platform User")
//
// STEP 3 — CAPITAL
//   totalCapital         — number input ($)
//   runwayMonths         — DUAL: slider 3–36 + free integer input (1–120)
//
//   ► LLM CALL D: POST /api/allocate-capital (debounced 800ms)
//     Input: totalCapital, runwayMonths, productName, productDescription,
//            category, selectedModels (confirmedModels), geography=targetDemographic,
//            incomeSegment, businessModelDescription, demographicIntel summary
//     Output: allocation{marketing,engineering,sales,ops,buffer} — NOT fixed %,
//             LLM reasons from model type + geography + income + runway
//             marketingMonthly = totalCapital × allocation.marketing / runwayMonths
//             totalPerMonth    = totalCapital / runwayMonths × (1 − buffer%)
//     Math bounds: all allocation fractions 0–1, sum = 1.0
//
// STEP 4 — MARKET CONTEXT
//   ageRange             — CONDITIONAL: shown only if analysisResult.requiresAgeTargeting=true
//                          OR server returns needsAgeRange=true on submit.
//                          LLM (call B) decides: true for D2C, Restaurant, Sub_Box
//                          targeting specific age groups; false for B2B, Franchise.
//                          When not shown: message confirms it's not needed with reason.
//   currentSolution      — free text → "what do your buyers use currently"
//                         ► LLM CALL E: Anthropic API (debounced 1200ms after typing)
//                           Input: all product + model + demographic context + currentSolution
//                           Output: competitors[] { name, size, pricing, matchReason }
//                           LLM researches REAL companies matching: same geo, same price tier,
//                           same category, same income segment
//   existingAudience     — DUAL: slider 0–10000 step 100 + free integer input (0–∞)
//                          Sent as config.existingAudience → seeds early adoption
//
// STEP 5 — LAUNCH STRATEGY
//   primaryChannels[]    — CARD-BASED grouped selector (3 groups × 4 channels)
//                          All selected → primaryChannels[] in payload
//                          Backend math in deriveMarketingReach():
//                            n=1: no bonus, ceiling by brandAwarenessLevel
//                            n=2: multiBoost ×1.20
//                            n>2: concentrationPenalty = (1−0.12)^(n−2) per extra channel
//                          WARNING shown if n>3 (budget dilution)
//   brandAwarenessLevel  — CARD selector (4 options with color + icon)
//                          Maps to hard ceiling in deriveMarketingReach():
//                            "None"        → coldStartCeiling 0.015/mo per agent
//                            "Low"         → 0.035/mo
//                            "Medium"      → 0.07/mo
//                            "Established" → 0.15/mo
//
// STEP 6 — REVIEW
//   populationSize — NOT user-input. Server auto-calculates (sent as 999 to trigger):
//                     geo heuristic: Tier1India=8000, Tier2India=5000, US=10000, other=6000
//                     × incomeMultiplier: HNI=0.3, UpperMiddle=0.7, Budget=1.2, else=1.0
//   simulationMonths — NOT user-input. Server auto-derives from salesCycle (sent as 11):
//                     salesCycle ≤1mo → 12mo | 2–3mo → 15mo | 4–6mo → 18mo | 6+mo → 24mo
//   All AI-inferred values shown clearly in the review panel.
//
// ═══════════════════════════════════════════════════════════════════════════════

import { useState, useEffect, useRef, useCallback } from "react"
import { motion, AnimatePresence } from "framer-motion"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Slider } from "@/components/ui/slider"
import {
  Package, Globe, Megaphone, Settings2, Zap, ArrowLeft, ArrowRight,
  Check, Layers, Wallet, AlertCircle, Sparkles, Loader2,
  TrendingUp, Users, Clock, BarChart2, Building2, ShoppingBag,
  Coffee, Store, Box, GitBranch, Search, WifiOff, Wifi, DollarSign,
  Activity, Brain, Target, ChevronDown
} from "lucide-react"
import { useNavigate } from "react-router-dom"

// ─── STEP CONFIG ──────────────────────────────────────────────────────────────

const steps = [
  { id: 1, title: "Product",  icon: Package  },
  { id: 2, title: "Models",   icon: Layers   },
  { id: 3, title: "Capital",  icon: Wallet   },
  { id: 4, title: "Market",   icon: Globe    },
  { id: 5, title: "Launch",   icon: Megaphone},
  { id: 6, title: "Review",   icon: Settings2},
]

// ─── BUSINESS MODELS ─────────────────────────────────────────────────────────

const BUSINESS_MODELS = [
  { value: "D2C",              label: "D2C",             icon: ShoppingBag, desc: "Direct-to-consumer product" },
  { value: "SaaS",             label: "SaaS",            icon: Activity,    desc: "Recurring software subscription" },
  { value: "B2B",              label: "B2B",             icon: Building2,   desc: "Business-to-business services" },
  { value: "Marketplace",      label: "Marketplace",     icon: Store,       desc: "Connects buyers & sellers" },
  { value: "B2B2C",            label: "B2B2C",           icon: GitBranch,   desc: "Through a business, to consumer" },
  { value: "Restaurant",       label: "Restaurant / F&B",icon: Coffee,      desc: "Food, beverage, dine-in / delivery" },
  { value: "Offline_Retail",   label: "Offline Retail",  icon: Store,       desc: "Physical retail or pop-up" },
  { value: "Subscription_Box", label: "Sub Box",         icon: Box,         desc: "Curated box, recurring billing" },
  { value: "Franchise",        label: "Franchise",       icon: TrendingUp,  desc: "Franchisee acquisition & royalty" },
]

// ─── MARKETING CHANNELS ───────────────────────────────────────────────────────

const CHANNEL_GROUPS = [
  {
    group: "Digital Paid",
    channels: [
      { value: "Instagram Ads",   icon: "📱", desc: "Feed, Reels & Stories" },
      { value: "Google Ads",      icon: "🔍", desc: "Search, Display, Shopping" },
      { value: "YouTube Ads",     icon: "▶️",  desc: "Pre-roll & in-feed video" },
      { value: "LinkedIn Ads",    icon: "💼", desc: "B2B targeting & sponsored posts" },
    ]
  },
  {
    group: "Organic & Content",
    channels: [
      { value: "Content / SEO",   icon: "✍️",  desc: "Blog, long-form, organic search" },
      { value: "WhatsApp",        icon: "💬", desc: "Broadcast & community groups" },
      { value: "Influencer",      icon: "⭐", desc: "Creator partnerships & seeding" },
      { value: "PR / Media",      icon: "📰", desc: "Press, media, earned coverage" },
    ]
  },
  {
    group: "Direct & Offline",
    channels: [
      { value: "Cold Outreach",       icon: "📧", desc: "Email / LinkedIn / calling" },
      { value: "Referral Program",    icon: "🔗", desc: "Word-of-mouth incentive loop" },
      { value: "Trade Shows / Events",icon: "🏛️", desc: "Expos, conferences, activations" },
      { value: "Direct Sales",        icon: "🤝", desc: "In-person or inside sales team" },
    ]
  },
]

// ─── CATEGORIES ──────────────────────────────────────────────────────────────

const CATEGORIES = [
  "Utility", "Tech / Software", "FMCG", "Luxury", "Health & Wellness",
  "EdTech", "Fintech", "Fashion & Apparel", "Food & Beverage",
  "Logistics", "Real Estate", "Media & Entertainment", "B2B Services", "Other",
]

// ─── BRAND AWARENESS ─────────────────────────────────────────────────────────

const AWARENESS_OPTIONS = [
  {
    value: "None",        label: "Zero",         sublabel: "Cold start",
    desc: "No one knows you yet. Every conversion earned purely on product merit.",
    icon: WifiOff, color: "hsl(0,65%,55%)"
  },
  {
    value: "Low",         label: "Emerging",     sublabel: "Niche aware",
    desc: "A small early community or press mention. Some word-of-mouth has begun.",
    icon: Wifi, color: "hsl(35,90%,55%)"
  },
  {
    value: "Medium",      label: "Growing",      sublabel: "Segment known",
    desc: "Moderate recognition in your target segment. Trust baseline established.",
    icon: TrendingUp, color: "hsl(200,100%,55%)"
  },
  {
    value: "Established", label: "Established",  sublabel: "Market presence",
    desc: "Well-known within your target market. Brand acts as a pull, not just push.",
    icon: BarChart2, color: "hsl(155,70%,45%)"
  },
]

// ─── TYPES ────────────────────────────────────────────────────────────────────

interface DemographicIntel {
  psychographicProfile: string
  priceAnchoring: string
  switchingFriction: string
  digitalMaturity: string
  inferredIncomeRange: string
  socialDynamics: string
  keyBuyingTriggers: string[]
  keyRejectionReasons: string[]
  summary: string
}

interface AnalysisResult {
  confirmedModels: string[]
  simulationCount: number
  modelInteractions: string
  keyFeatures: string[]
  priceHints: Record<string, number>
  narrative: string
  requiresAgeTargeting: boolean
  ageTargetingModels: string[]
  ageTargetingReason: string
  incomeSegment: string
  needsIncomeInput: boolean
  incomeInputReason: string
  simulationRationale: string
  priceInsight: string
  mainRisk: string
}

interface CapitalAlloc {
  allocation: Record<string, number>
  marketingMonthly: number
  totalPerMonth: number
  rationale: string
  topWarning: string
}

interface Competitor {
  name: string
  size: string
  pricing: string
  matchReason: string
}

interface FormState {
  // Step 1
  productName: string
  productDescription: string
  category: string
  targetDemographic: string
  demographicIntel: DemographicIntel | null
  demographicLoading: boolean
  // Step 2
  businessModels: string[]
  businessModelDescription: string
  incomeSegment: string
  needsIncomeInput: boolean
  incomeInputReason: string
  analysisResult: AnalysisResult | null
  // Step 3
  totalCapital: string
  runwayMonths: number
  monthlyMarketingBudget: number
  capitalAllocationData: CapitalAlloc | null
  // Step 4
  ageRange: string
  ageRangeNeeded: boolean
  ageRangeModels: string[]
  ageRangeReason: string
  currentSolution: string
  competitorAnalysis: Competitor[] | null
  competitorLoading: boolean
  existingAudience: number
  // Step 5
  primaryChannels: string[]
  brandAwarenessLevel: string
}

const INITIAL: FormState = {
  productName: "", productDescription: "", category: "", targetDemographic: "",
  demographicIntel: null, demographicLoading: false,
  businessModels: [], businessModelDescription: "",
  incomeSegment: "Middle Class", needsIncomeInput: false, incomeInputReason: "", analysisResult: null,
  totalCapital: "", runwayMonths: 12, monthlyMarketingBudget: 0, capitalAllocationData: null,
  ageRange: "", ageRangeNeeded: false, ageRangeModels: [], ageRangeReason: "",
  currentSolution: "", competitorAnalysis: null, competitorLoading: false, existingAudience: 0,
  primaryChannels: [], brandAwarenessLevel: "None",
}

// ─── TINY UI ATOMS ────────────────────────────────────────────────────────────

const FieldError = ({ msg }: { msg?: string }) =>
  msg ? (
    <p className="text-xs text-destructive mt-1 flex items-center gap-1.5">
      <AlertCircle className="h-3 w-3 shrink-0" />{msg}
    </p>
  ) : null

const SectionTitle = ({ title, sub }: { title: string; sub?: string }) => (
  <div className="mb-5">
    <h2 className="font-display text-lg font-semibold">{title}</h2>
    {sub && <p className="text-sm text-muted-foreground mt-0.5 leading-relaxed">{sub}</p>}
  </div>
)

// ─── STEP BAR ────────────────────────────────────────────────────────────────

const StepBar = ({ current, onJump }: { current: number; onJump: (n: number) => void }) => (
  <div className="flex items-center gap-0.5 mb-8 overflow-x-auto pb-1 select-none">
    {steps.map((s, i) => {
      const done = current > s.id
      const active = current === s.id
      return (
        <div key={s.id} className="flex items-center flex-1 min-w-0">
          <button
            onClick={() => done && onJump(s.id)}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium transition-all whitespace-nowrap
              ${active  ? "glass text-primary border border-primary/30 shadow-[0_0_12px_hsl(var(--primary)/0.2)]"
              : done    ? "text-accent bg-accent/10 cursor-pointer hover:bg-accent/15"
              :           "text-muted-foreground/40 bg-muted/10 cursor-default"}`}
          >
            {done ? <Check className="h-3 w-3 shrink-0 text-accent" /> : <s.icon className="h-3 w-3 shrink-0" />}
            <span className="hidden sm:inline">{s.title}</span>
          </button>
          {i < steps.length - 1 && (
            <div className={`h-px flex-1 mx-1 transition-colors ${done ? "bg-accent/30" : "bg-border/15"}`} />
          )}
        </div>
      )
    })}
  </div>
)

// ─── ALLOCATION BAR ──────────────────────────────────────────────────────────

const ALLOC_SLICES = [
  { key: "marketing",   label: "Marketing",    color: "hsl(200,100%,55%)" },
  { key: "engineering", label: "Eng / Product",color: "hsl(155,70%,45%)"  },
  { key: "sales",       label: "Sales / BD",   color: "hsl(280,70%,60%)"  },
  { key: "ops",         label: "Ops",          color: "hsl(35,90%,55%)"   },
  { key: "buffer",      label: "Buffer",       color: "hsl(215,20%,50%)"  },
]

// ─── MAIN COMPONENT ───────────────────────────────────────────────────────────

const CreateSimulation = () => {
  const navigate = useNavigate()
  const [step, setStep] = useState(1)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(false)
  const [analyzing, setAnalyzing] = useState(false)
  const [form, setForm] = useState<FormState>(INITIAL)

  const set = useCallback(<K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm(p => ({ ...p, [key]: value }))
    setErrors(p => { const n = { ...p }; delete n[key as string]; return n })
  }, [])

  const toggleModel = (v: string) => {
    setForm(p => ({
      ...p,
      businessModels: p.businessModels.includes(v) ? p.businessModels.filter(x => x !== v) : [...p.businessModels, v],
      analysisResult: null,
    }))
    setErrors(p => { const n = { ...p }; delete n.businessModels; delete n.analysisResult; return n })
  }

  const toggleChannel = (v: string) => {
    setForm(p => ({
      ...p,
      primaryChannels: p.primaryChannels.includes(v) ? p.primaryChannels.filter(x => x !== v) : [...p.primaryChannels, v],
    }))
    setErrors(p => { const n = { ...p }; delete n.primaryChannels; return n })
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // LLM CALL A — DEEP DEMOGRAPHIC INTELLIGENCE
  // Triggered: debounced 1400ms after user stops typing in targetDemographic
  // API: Anthropic /v1/messages (client-side call)
  // Input: targetDemographic text, productName, category
  // Output: DemographicIntel object stored in form.demographicIntel
  // Forwarded to: ALL backend LLM prompts as enriched geography context
  //
  // What the LLM extracts:
  //   psychographicProfile  — values, aspirations, lifestyle markers
  //   priceAnchoring        — what price range feels normal to this demographic
  //   switchingFriction     — how hard is it to change their existing habit
  //   digitalMaturity       — online vs offline behaviour, trust in digital payments
  //   inferredIncomeRange   — annual income range inferred from demographic description
  //   socialDynamics        — how WoM spreads, influencer trust, community structure
  //   keyBuyingTriggers[]   — top 3 reasons they would buy
  //   keyRejectionReasons[] — top 3 reasons they would NOT buy
  //   summary               — 2-sentence synthesis for display
  // ═══════════════════════════════════════════════════════════════════════════

  const demoDebounce = useRef<any>(null)

  const analyzeDemographic = useCallback(async (text: string) => {
    if (text.trim().length < 20) return
    setForm(p => ({ ...p, demographicLoading: true }))
    try {
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "claude-sonnet-4-20250514",
          max_tokens: 1000,
          messages: [{
            role: "user",
            content: `You are a consumer psychology and market research expert. Perform a deep analysis of this target demographic for a startup simulation.

Product: "${form.productName || "not yet specified"}"
Category: "${form.category || "not yet specified"}"
Demographic description: "${text}"

Extract detailed consumer intelligence. Think deeply about:
- Their actual buying psychology for products in this category
- What price range feels "normal" vs "premium" vs "too expensive" to them
- How they discover new products (social, word-of-mouth, search, etc.)
- How long it takes them to decide and commit to a purchase
- What makes them trust or distrust a new brand
- The social structure of their peer group and how purchases spread
- Their existing alternatives and switching cost psychology

Return ONLY this JSON (no markdown, no extra text):
{
  "psychographicProfile": "<2 sentences: core values, lifestyle markers, aspirations>",
  "priceAnchoring": "<1-2 sentences: what price range feels normal/premium/expensive to them, with actual numbers if possible>",
  "switchingFriction": "<1 sentence: how hard is it to change their current behaviour or product>",
  "digitalMaturity": "<1 sentence: online behaviour, trust in digital purchases, preferred platforms>",
  "inferredIncomeRange": "<specific annual income range e.g. '₹12–30 LPA' or '$40k–$85k'>",
  "socialDynamics": "<1 sentence: how word-of-mouth spreads in this group, influencer trust>",
  "keyBuyingTriggers": ["<trigger 1>", "<trigger 2>", "<trigger 3>"],
  "keyRejectionReasons": ["<reason 1>", "<reason 2>", "<reason 3>"],
  "summary": "<2-sentence synthesis of the most important things a product founder must understand about this buyer>"
}`
          }]
        })
      })
      const data = await res.json()
      const text2 = data.content?.[0]?.text ?? "{}"
      const match = text2.replace(/```json|```/g, "").trim().match(/\{[\s\S]*\}/)
      if (match) {
        const intel = JSON.parse(match[0]) as DemographicIntel
        setForm(p => ({ ...p, demographicIntel: intel, demographicLoading: false }))
      } else {
        setForm(p => ({ ...p, demographicLoading: false }))
      }
    } catch {
      setForm(p => ({ ...p, demographicLoading: false }))
    }
  }, [form.productName, form.category])

  const handleDemographicChange = (v: string) => {
    set("targetDemographic", v)
    setForm(p => ({ ...p, demographicIntel: null }))
    clearTimeout(demoDebounce.current)
    if (v.trim().length >= 20) {
      demoDebounce.current = setTimeout(() => analyzeDemographic(v), 1400)
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // LLM CALLS B + C — BUSINESS MODEL ANALYSIS (triggered by "Analyze" button)
  // See full comment block in STEP 2 render below
  // ═══════════════════════════════════════════════════════════════════════════

  const runModelAnalysis = async () => {
    if (form.businessModels.length === 0) {
      setErrors({ businessModels: "Select at least one model first" })
      return
    }
    setAnalyzing(true)
    setErrors({})
    try {
      const demoSummary = form.demographicIntel
        ? `Demographic intel: ${form.demographicIntel.summary}. Price anchoring: ${form.demographicIntel.priceAnchoring}. Income: ${form.demographicIntel.inferredIncomeRange}.`
        : `Demographic: ${form.targetDemographic}`

      // Call B — existing backend endpoint
      const [backendRes, featureRes] = await Promise.all([
        fetch("http://localhost:3001/api/analyze-business-model", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            modelTypes: form.businessModels,
            description: form.businessModelDescription,
            productName: form.productName,
            productDescription: form.productDescription,
            category: form.category,
            geography: form.targetDemographic,
            incomeSegment: form.incomeSegment,
          }),
        }),
        // Call C — Anthropic feature extraction
        fetch("https://api.anthropic.com/v1/messages", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            model: "claude-sonnet-4-20250514",
            max_tokens: 1000,
            messages: [{
              role: "user",
              content: `You are a business model analyst. Analyse this startup's model combination and extract key features.

Product: "${form.productName}" — ${form.productDescription}
Category: ${form.category}
${demoSummary}
Business Models Selected: ${form.businessModels.join(", ")}
Pricing Description: "${form.businessModelDescription || "Not provided"}"

Your tasks:
1. Extract 5–8 specific, non-generic insights about WHAT you understood about this model combination (e.g. "₹299/month SaaS with 14-day trial implies a 3-5% trial-to-paid conversion benchmark")
2. Determine the MINIMUM distinct simulations needed — consolidate overlapping models (SaaS+D2C=1, B2B+D2C=2, B2B alone=1, Restaurant+D2C=2)
3. Decide if income segment input is needed FROM the user:
   - true: D2C, Restaurant, Subscription_Box, Offline_Retail (buyer income matters)
   - false: B2B, Franchise, Marketplace (derive it yourself — e.g. B2B → "Business Decision-Maker")
4. If not needed, derive the income segment label yourself
5. Write a 1-sentence rationale for the simulation count decision
6. Note the biggest market risk for this combo in this demographic

Return ONLY this JSON, no markdown:
{
  "keyFeatures": ["<specific insight 1>", "<specific insight 2>", ...],
  "simulationCount": <integer 1–3>,
  "simulationRationale": "<1 sentence>",
  "needsIncomeInput": <boolean>,
  "incomeInputReason": "<why the user needs to select income, or null>",
  "derivedIncomeSegment": "<income segment label if needsIncomeInput=false, else null>",
  "priceInsight": "<1 sentence about the pricing structure>",
  "mainRisk": "<1 sentence about the biggest market risk>"
}`
            }]
          }),
        })
      ])

      const backendData = await backendRes.json()
      const featureData = await featureRes.json()
      const featureText = featureData.content?.[0]?.text ?? "{}"
      const featureMatch = featureText.replace(/```json|```/g, "").trim().match(/\{[\s\S]*\}/)
      const featureJson = featureMatch ? JSON.parse(featureMatch[0]) : {}

      const result: AnalysisResult = {
        confirmedModels: backendData.analysis?.confirmedModels ?? backendData.confirmedModels ?? form.businessModels,
        simulationCount: featureJson.simulationCount ?? 1,
        modelInteractions: backendData.analysis?.modelInteractions ?? "",
        keyFeatures: featureJson.keyFeatures ?? [],
        priceHints: backendData.priceHints ?? backendData.analysis?.perModelPriceHints ?? {},
        narrative: backendData.summary ?? backendData.analysis?.analysisNarrative ?? "",
        requiresAgeTargeting: backendData.analysis?.requiresAgeTargeting ?? backendData.needsAgeRange ?? false,
        ageTargetingModels: backendData.analysis?.ageTargetingModels ?? [],
        ageTargetingReason: backendData.analysis?.ageTargetingReason ?? "",
        incomeSegment: featureJson.needsIncomeInput === false && featureJson.derivedIncomeSegment
          ? featureJson.derivedIncomeSegment
          : form.incomeSegment,
        needsIncomeInput: featureJson.needsIncomeInput ?? true,
        incomeInputReason: featureJson.incomeInputReason ?? "",
        simulationRationale: featureJson.simulationRationale ?? "",
        priceInsight: featureJson.priceInsight ?? "",
        mainRisk: featureJson.mainRisk ?? "",
      }

      setForm(p => ({
        ...p,
        analysisResult: result,
        needsIncomeInput: result.needsIncomeInput,
        incomeInputReason: result.incomeInputReason,
        ageRangeNeeded: result.requiresAgeTargeting,
        ageRangeModels: result.ageTargetingModels,
        ageRangeReason: result.ageTargetingReason,
        // If LLM derives income, apply it; if user needs to select, keep existing selection
        incomeSegment: result.needsIncomeInput ? p.incomeSegment : result.incomeSegment,
      }))
    } catch (err) {
      // Graceful fallback — allow user to proceed
      setForm(p => ({
        ...p,
        analysisResult: {
          confirmedModels: p.businessModels,
          simulationCount: p.businessModels.length,
          modelInteractions: "Models will be simulated based on your selection",
          keyFeatures: [`${p.businessModels.join(" + ")} model combination`, `Pricing description: ${p.businessModelDescription || "LLM will derive from product context"}`],
          priceHints: {},
          narrative: `Will simulate ${p.productName} across selected models.`,
          requiresAgeTargeting: false, ageTargetingModels: [], ageTargetingReason: "",
          incomeSegment: p.incomeSegment, needsIncomeInput: true, incomeInputReason: "",
          simulationRationale: "", priceInsight: "", mainRisk: "",
        },
        needsIncomeInput: true,
      }))
    } finally {
      setAnalyzing(false)
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // LLM CALL D — CAPITAL ALLOCATION (debounced, on totalCapital/runway change)
  // ═══════════════════════════════════════════════════════════════════════════

  const capitalPrevKey = useRef("")
  useEffect(() => {
    const cap = Number(form.totalCapital)
    if (cap < 100) return
    const key = `${cap}-${form.runwayMonths}-${form.businessModels.join(",")}-${form.incomeSegment}`
    if (key === capitalPrevKey.current) return
    capitalPrevKey.current = key

    const timer = setTimeout(async () => {
      try {
        const res = await fetch("http://localhost:3001/api/allocate-capital", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            totalCapital: cap,
            runwayMonths: form.runwayMonths,
            productName: form.productName,
            productDescription: form.productDescription,
            category: form.category,
            selectedModels: form.analysisResult?.confirmedModels ?? form.businessModels,
            geography: form.demographicIntel
              ? `${form.targetDemographic}. ${form.demographicIntel.summary} Income: ${form.demographicIntel.inferredIncomeRange}.`
              : form.targetDemographic,
            incomeSegment: form.incomeSegment,
            businessModelDescription: form.businessModelDescription,
          }),
        })
        const d = await res.json()
        if (d.success) {
          setForm(p => ({
            ...p,
            capitalAllocationData: {
              allocation: d.allocation,
              marketingMonthly: d.marketingMonthly,
              totalPerMonth: d.totalPerMonth,
              rationale: d.rationale ?? "",
              topWarning: d.topWarning ?? "",
            },
            monthlyMarketingBudget: d.marketingMonthly,
          }))
        }
      } catch {
        const fallback = Math.round((Number(form.totalCapital) * 0.35) / form.runwayMonths)
        setForm(p => ({ ...p, monthlyMarketingBudget: fallback }))
      }
    }, 800)
    return () => clearTimeout(timer)
  }, [form.totalCapital, form.runwayMonths, form.businessModels.join(","), form.incomeSegment])

  // ═══════════════════════════════════════════════════════════════════════════
  // LLM CALL E — COMPETITOR ANALYSIS (debounced 1200ms on currentSolution)
  // ═══════════════════════════════════════════════════════════════════════════

  const competitorDebounce = useRef<any>(null)

  const runCompetitorAnalysis = useCallback(async (currentSol: string) => {
    setForm(p => ({ ...p, competitorLoading: true, competitorAnalysis: null }))
    try {
      const enrichedContext = form.demographicIntel
        ? `Demographic: ${form.targetDemographic}. ${form.demographicIntel.psychographicProfile} Income range: ${form.demographicIntel.inferredIncomeRange}. Price anchoring: ${form.demographicIntel.priceAnchoring}.`
        : `Demographic: ${form.targetDemographic}`

      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "claude-sonnet-4-20250514",
          max_tokens: 900,
          messages: [{
            role: "user",
            content: `You are a competitive intelligence analyst. Research the REAL competitive landscape for this startup.

Product: "${form.productName}" — ${form.productDescription}
Category: ${form.category}
Business Model(s): ${form.businessModels.join(", ")}
${enrichedContext}
Income Segment: ${form.incomeSegment}
What buyers currently use: "${currentSol}"

Find 4–6 REAL, SPECIFIC companies that compete for the same buyer:
- Match the geography (local or regionally relevant companies first)
- Match the price tier appropriate for the income segment
- Match the same or adjacent product category
- Size match: compare startups to startups, enterprise to enterprise

For each competitor, provide real company name, realistic pricing for THIS geography and income segment, and a specific reason they compete for the SAME buyer.

Return ONLY this JSON, no markdown:
{
  "competitors": [
    {
      "name": "<real company name>",
      "size": "<startup|SMB|mid-market|large|enterprise>",
      "pricing": "<actual pricing for this market e.g. '₹299/mo', '$49 one-time', 'Free + ₹999 premium'>",
      "matchReason": "<1 specific sentence: why they compete for this exact buyer>"
    }
  ]
}`
          }]
        })
      })
      const data = await res.json()
      const text = data.content?.[0]?.text ?? "{}"
      const match = text.replace(/```json|```/g, "").trim().match(/\{[\s\S]*\}/)
      const json = match ? JSON.parse(match[0]) : {}
      setForm(p => ({ ...p, competitorAnalysis: json.competitors ?? [], competitorLoading: false }))
    } catch {
      setForm(p => ({ ...p, competitorLoading: false }))
    }
  }, [form.productName, form.productDescription, form.category, form.targetDemographic, form.businessModels.join(","), form.incomeSegment, form.demographicIntel])

  const handleCurrentSolutionChange = (v: string) => {
    set("currentSolution", v)
    clearTimeout(competitorDebounce.current)
    if (v.trim().length > 3) {
      competitorDebounce.current = setTimeout(() => runCompetitorAnalysis(v), 1200)
    }
  }

  // ─── VALIDATION ─────────────────────────────────────────────────────────────

  const validate = (s: number): boolean => {
    const e: Record<string, string> = {}
    if (s === 1) {
      if (!form.productName.trim())                         e.productName = "Required"
      if (form.productDescription.trim().length < 20)      e.productDescription = "Describe in at least 20 characters"
      if (!form.category)                                   e.category = "Select a category"
      if (form.targetDemographic.trim().length < 10)       e.targetDemographic = "Be more specific — at least 10 characters"
    }
    if (s === 2) {
      if (form.businessModels.length === 0)                 e.businessModels = "Select at least one model"
      if (!form.analysisResult)                             e.analysisResult = "Run 'Analyze & Extract' first"
      if (form.needsIncomeInput && !form.incomeSegment)     e.incomeSegment = "Required for this model combination"
    }
    if (s === 3) {
      if (!form.totalCapital || Number(form.totalCapital) < 100) e.totalCapital = "Enter capital ≥ $100"
    }
    if (s === 5) {
      if (form.primaryChannels.length === 0)                e.primaryChannels = "Select at least one channel"
    }
    setErrors(e)
    return Object.keys(e).length === 0
  }

  // ─── NAVIGATION ─────────────────────────────────────────────────────────────

  const tryNext = () => {
    if (!validate(step)) return
    setErrors({})
    setStep(s => Math.min(s + 1, 6))
  }

  // ─── SUBMIT ──────────────────────────────────────────────────────────────────

  const runSimulation = async () => {
    if (!validate(step)) return
    setLoading(true)
    try {
      // Enrich geography with demographic intel if available
      const enrichedGeography = form.demographicIntel
        ? `${form.targetDemographic}. Psychographic: ${form.demographicIntel.psychographicProfile} Price anchoring: ${form.demographicIntel.priceAnchoring} Income: ${form.demographicIntel.inferredIncomeRange}`
        : form.targetDemographic

      const payload = {
        productName: form.productName.trim(),
        productDescription: form.productDescription.trim(),
        category: form.category,
        geography: enrichedGeography,
        incomeSegment: form.incomeSegment,
        businessModels: form.analysisResult?.confirmedModels ?? form.businessModels,
        businessModelDescription: form.businessModelDescription.trim(),
        totalCapital: Number(form.totalCapital) || 0,
        runwayMonths: form.runwayMonths,
        monthlyMarketingBudget: form.monthlyMarketingBudget || Math.round((Number(form.totalCapital) * 0.35) / form.runwayMonths),
        primaryChannels: form.primaryChannels,
        primaryChannel: form.primaryChannels[0] ?? "Social Media",
        brandAwarenessLevel: form.brandAwarenessLevel,
        ageRange: form.ageRange || undefined,
        currentSolution: form.currentSolution.trim(),
        existingAudience: Number(form.existingAudience) || 0,
        populationSize: 999,      // ≤1000 triggers server auto-calculate
        simulationMonths: 11,     // ≤12 triggers server auto-derive from sales cycle
      }

      const res = await fetch("http://localhost:3001/api/simulate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
      const data = await res.json()

      if (!data.success && data.needsAgeRange) {
        setForm(p => ({ ...p, ageRangeNeeded: true, ageRangeReason: data.ageTargetingReason ?? "Age range needed." }))
        setStep(4)
        setLoading(false)
        return
      }
      if (!data.success) {
        setErrors({ submit: data.error ?? "Simulation failed. Please try again." })
        setLoading(false)
        return
      }

      navigate("/results", {
        state: {
          results: data.results,
          multiModelResults: data.multiModelResults,
          marketConfig: data.marketConfig,
          productSignals: data.productSignals,
          strategicSummary: data.strategicSummary,
          config: {
            ...payload,
            populationSize: data.resolvedPopulationSize,
            simulationMonths: data.resolvedSimulationMonths,
          },
          resolvedChannels: data.resolvedChannels,
          resolvedPrice: data.resolvedPrice,
          analysisResult: form.analysisResult,
          capitalAllocationData: form.capitalAllocationData,
          competitorAnalysis: form.competitorAnalysis,
          demographicIntel: form.demographicIntel,
        },
      })
    } catch {
      setErrors({ submit: "Could not connect to simulation server." })
    } finally {
      setLoading(false)
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // STEP RENDERS
  // ═══════════════════════════════════════════════════════════════════════════

  const renderStep = () => {
    switch (step) {

      // ────────────────────────────────────────────────────────────────────────
      // STEP 1 — PRODUCT
      // Fields: productName, productDescription, category, targetDemographic
      //
      // NOTE: incomeSegment is NOT here. It is derived in step 2 by LLM.
      //
      // targetDemographic → LLM CALL A fires 1400ms after typing stops.
      // The demographicIntel panel appears beneath the textarea showing
      // all extracted intelligence. No user action required — purely reactive.
      // ────────────────────────────────────────────────────────────────────────
      case 1:
        return (
          <div className="space-y-5">
            <SectionTitle
              title="Your product"
              sub="Be as specific as possible everywhere. The AI uses every word to build your simulation."
            />

            <div className="space-y-1.5">
              <Label className="text-sm text-muted-foreground">Product name</Label>
              <input
                className="w-full bg-muted/30 border border-border/60 rounded-md px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground/50 focus:outline-none focus:ring-1 focus:ring-primary transition-colors"
                value={form.productName}
                onChange={e => set("productName", e.target.value)}
                placeholder="e.g. EcoBottle, BuildFlow, PranaCare"
              />
              <FieldError msg={errors.productName} />
            </div>

            <div className="space-y-1.5">
              <Label className="text-sm text-muted-foreground">What does it do? Who is it for?</Label>
              <textarea
                rows={4}
                className="w-full bg-muted/30 border border-border/60 rounded-md px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground/50 focus:outline-none focus:ring-1 focus:ring-primary resize-none transition-colors"
                value={form.productDescription}
                onChange={e => set("productDescription", e.target.value)}
                placeholder="Describe the product, the problem it solves, who buys it, and what makes it different. More detail = better simulation accuracy."
              />
              <FieldError msg={errors.productDescription} />
            </div>

            <div className="space-y-1.5">
              <Label className="text-sm text-muted-foreground">Category</Label>
              <Select value={form.category} onValueChange={v => set("category", v)}>
                <SelectTrigger className={errors.category ? "border-destructive/60" : ""}>
                  <SelectValue placeholder="Select a category…" />
                </SelectTrigger>
                <SelectContent>
                  {CATEGORIES.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                </SelectContent>
              </Select>
              <FieldError msg={errors.category} />
            </div>

            {/* TARGET DEMOGRAPHIC — triggers LLM Call A reactively */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-sm text-muted-foreground">Target demographic & geography</Label>
                {form.demographicLoading && (
                  <div className="flex items-center gap-1.5 text-xs text-primary/70">
                    <Brain className="h-3 w-3 animate-pulse" />
                    <span>Analysing…</span>
                  </div>
                )}
                {form.demographicIntel && !form.demographicLoading && (
                  <div className="flex items-center gap-1.5 text-xs text-accent">
                    <Check className="h-3 w-3" />
                    <span>Intelligence ready</span>
                  </div>
                )}
              </div>
              <textarea
                rows={3}
                className="w-full bg-muted/30 border border-border/60 rounded-md px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground/50 focus:outline-none focus:ring-1 focus:ring-primary resize-none transition-colors"
                value={form.targetDemographic}
                onChange={e => handleDemographicChange(e.target.value)}
                placeholder={`e.g. "Urban Indian professionals aged 28–40 in Bangalore and Mumbai, earning ₹15–50L/year, health-conscious, digitally native, buying premium wellness products online"`}
              />
              <p className="text-xs text-muted-foreground/50">
                The more specific — city, age, income, lifestyle — the more accurately the AI models their buying psychology, price sensitivity, and social behaviour.
              </p>
              <FieldError msg={errors.targetDemographic} />

              {/* DEMOGRAPHIC INTELLIGENCE PANEL */}
              <AnimatePresence>
                {form.demographicIntel && !form.demographicLoading && (
                  <motion.div
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    className="rounded-xl border border-border/30 bg-muted/8 overflow-hidden mt-2"
                  >
                    <div className="flex items-center gap-2 px-4 py-3 border-b border-border/15 bg-muted/10">
                      <Brain className="h-3.5 w-3.5 text-primary/70" />
                      <p className="text-xs font-semibold text-foreground">AI Demographic Intelligence</p>
                      <span className="ml-auto text-[10px] text-muted-foreground/40">feeds all downstream models</span>
                    </div>
                    <div className="p-4 space-y-3">
                      {/* Summary */}
                      <p className="text-xs text-muted-foreground leading-relaxed border-b border-border/15 pb-3">
                        {form.demographicIntel.summary}
                      </p>

                      <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                          <p className="text-[10px] font-semibold text-muted-foreground/50 uppercase tracking-wider">Price anchoring</p>
                          <p className="text-xs text-foreground leading-relaxed">{form.demographicIntel.priceAnchoring}</p>
                        </div>
                        <div className="space-y-1.5">
                          <p className="text-[10px] font-semibold text-muted-foreground/50 uppercase tracking-wider">Inferred income</p>
                          <p className="text-xs text-primary font-semibold">{form.demographicIntel.inferredIncomeRange}</p>
                        </div>
                        <div className="space-y-1.5">
                          <p className="text-[10px] font-semibold text-muted-foreground/50 uppercase tracking-wider">Switching friction</p>
                          <p className="text-xs text-foreground leading-relaxed">{form.demographicIntel.switchingFriction}</p>
                        </div>
                        <div className="space-y-1.5">
                          <p className="text-[10px] font-semibold text-muted-foreground/50 uppercase tracking-wider">Digital maturity</p>
                          <p className="text-xs text-foreground leading-relaxed">{form.demographicIntel.digitalMaturity}</p>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-3 pt-1">
                        <div className="space-y-2">
                          <p className="text-[10px] font-semibold text-accent/70 uppercase tracking-wider">Will buy because</p>
                          <ul className="space-y-1">
                            {form.demographicIntel.keyBuyingTriggers.map((t, i) => (
                              <li key={i} className="flex items-start gap-2">
                                <div className="w-1 h-1 rounded-full bg-accent/60 mt-1.5 shrink-0" />
                                <span className="text-[11px] text-muted-foreground leading-relaxed">{t}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                        <div className="space-y-2">
                          <p className="text-[10px] font-semibold text-destructive/70 uppercase tracking-wider">Won't buy because</p>
                          <ul className="space-y-1">
                            {form.demographicIntel.keyRejectionReasons.map((r, i) => (
                              <li key={i} className="flex items-start gap-2">
                                <div className="w-1 h-1 rounded-full bg-destructive/60 mt-1.5 shrink-0" />
                                <span className="text-[11px] text-muted-foreground leading-relaxed">{r}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        )

      // ────────────────────────────────────────────────────────────────────────
      // STEP 2 — BUSINESS MODELS
      // Fields: businessModels[], businessModelDescription, incomeSegment (conditional)
      //
      // Models shown as 3-column icon cards.
      // "Analyze & Extract" button fires BOTH LLM Call B (backend) and
      // LLM Call C (Anthropic) in parallel.
      //
      // After analysis:
      //   - keyFeatures[] printed as non-editable bullet list
      //   - simulationCount shown with rationale
      //   - incomeSegment picker shown ONLY if needsIncomeInput=true
      //     (D2C, Restaurant, Sub_Box, Offline_Retail)
      //   - age targeting notice shown if requiresAgeTargeting=true
      //
      // incomeSegment NOT shown if needsIncomeInput=false (B2B, Franchise, Marketplace)
      // ────────────────────────────────────────────────────────────────────────
      case 2:
        return (
          <div className="space-y-5">
            <SectionTitle
              title="Business model"
              sub="Select your model(s), describe pricing, then analyze. The AI extracts what it needs and decides how many simulations to run."
            />

            <FieldError msg={errors.businessModels} />

            {/* 3-COLUMN MODEL CARDS */}
            <div className="grid grid-cols-3 gap-2">
              {BUSINESS_MODELS.map(m => {
                const Icon = m.icon
                const selected = form.businessModels.includes(m.value)
                return (
                  <button
                    key={m.value}
                    type="button"
                    onClick={() => toggleModel(m.value)}
                    className={`relative flex flex-col gap-2.5 p-3.5 rounded-xl border text-left transition-all
                      ${selected
                        ? "bg-primary/10 border-primary/40 shadow-[0_0_10px_hsl(var(--primary)/0.12)]"
                        : "bg-muted/15 border-border/35 hover:border-border/60 hover:bg-muted/25"}`}
                  >
                    <div className={`p-1.5 rounded-lg w-fit ${selected ? "bg-primary/20" : "bg-muted/30"}`}>
                      <Icon className={`h-3.5 w-3.5 ${selected ? "text-primary" : "text-muted-foreground"}`} />
                    </div>
                    <div>
                      <p className={`text-[11px] font-semibold leading-tight ${selected ? "text-primary" : "text-foreground"}`}>{m.label}</p>
                      <p className="text-[10px] text-muted-foreground/60 mt-0.5 leading-snug">{m.desc}</p>
                    </div>
                    {selected && (
                      <div className="absolute top-2 right-2 w-4 h-4 rounded-full bg-primary flex items-center justify-center">
                        <Check className="h-2.5 w-2.5 text-white" />
                      </div>
                    )}
                  </button>
                )
              })}
            </div>

            {/* PRICING DESCRIPTION */}
            <div className="space-y-1.5">
              <Label className="text-sm text-muted-foreground">
                Describe your pricing
                <span className="ml-1.5 text-xs text-muted-foreground/40">(optional but significantly improves accuracy)</span>
              </Label>
              <textarea
                rows={2}
                className="w-full bg-muted/30 border border-border/60 rounded-md px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground/50 focus:outline-none focus:ring-1 focus:ring-primary resize-none transition-colors"
                value={form.businessModelDescription}
                onChange={e => { set("businessModelDescription", e.target.value); set("analysisResult", null as any) }}
                placeholder={`e.g. "₹299/month subscription + ₹1,499 one-time onboarding. Enterprise at ₹2,999/month. Annual plans 20% off."`}
              />
            </div>

            {/* ANALYZE BUTTON */}
            <button
              type="button"
              onClick={runModelAnalysis}
              disabled={analyzing || form.businessModels.length === 0}
              className={`w-full h-11 flex items-center justify-center gap-2.5 rounded-xl border font-semibold text-sm transition-all
                ${form.analysisResult
                  ? "bg-accent/10 border-accent/30 text-accent hover:bg-accent/15"
                  : analyzing
                  ? "bg-muted/20 border-border/30 text-muted-foreground cursor-not-allowed"
                  : form.businessModels.length === 0
                  ? "bg-muted/10 border-border/20 text-muted-foreground/40 cursor-not-allowed"
                  : "bg-primary/10 border-primary/30 text-primary hover:bg-primary/15 hover:shadow-[0_0_12px_hsl(var(--primary)/0.2)]"}`}
            >
              {analyzing ? (
                <><Loader2 className="h-4 w-4 animate-spin" /> Analyzing model combination…</>
              ) : form.analysisResult ? (
                <><Check className="h-4 w-4" /> Analysis complete — click to re-run</>
              ) : (
                <><Sparkles className="h-4 w-4" /> Analyze &amp; Extract Key Features</>
              )}
            </button>

            <FieldError msg={errors.analysisResult} />

            {/* ANALYSIS RESULTS PANEL */}
            <AnimatePresence>
              {form.analysisResult && (
                <motion.div
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  className="space-y-3"
                >
                  {/* KEY FEATURES */}
                  <div className="rounded-xl border border-border/25 bg-muted/8 overflow-hidden">
                    <div className="flex items-center gap-2 px-4 py-3 border-b border-border/15 bg-muted/10">
                      <Sparkles className="h-3.5 w-3.5 text-primary/70" />
                      <p className="text-xs font-semibold text-foreground">What the AI understood about your model</p>
                    </div>
                    <div className="p-4 space-y-2">
                      {form.analysisResult.keyFeatures.map((f, i) => (
                        <div key={i} className="flex items-start gap-2.5">
                          <div className="w-1.5 h-1.5 rounded-full bg-primary/50 mt-1.5 shrink-0" />
                          <p className="text-xs text-muted-foreground leading-relaxed">{f}</p>
                        </div>
                      ))}
                      {form.analysisResult.priceInsight && (
                        <div className="flex items-start gap-2.5 pt-1 mt-1 border-t border-border/15">
                          <DollarSign className="h-3 w-3 text-accent/70 mt-0.5 shrink-0" />
                          <p className="text-xs text-muted-foreground leading-relaxed">{form.analysisResult.priceInsight}</p>
                        </div>
                      )}
                      {form.analysisResult.mainRisk && (
                        <div className="flex items-start gap-2.5">
                          <AlertCircle className="h-3 w-3 text-yellow-400/70 mt-0.5 shrink-0" />
                          <p className="text-xs text-muted-foreground leading-relaxed">{form.analysisResult.mainRisk}</p>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* SIMULATION COUNT DECISION */}
                  <div className="flex items-center gap-3 p-4 rounded-xl border border-primary/20 bg-primary/5">
                    <div className="flex items-center justify-center w-9 h-9 rounded-full bg-primary/15 border border-primary/25 shrink-0">
                      <span className="text-base font-bold text-primary font-display">{form.analysisResult.simulationCount}</span>
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-foreground">
                        {form.analysisResult.simulationCount === 1 ? "1 simulation" : `${form.analysisResult.simulationCount} simulations`} will run
                      </p>
                      <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
                        {form.analysisResult.simulationRationale || form.analysisResult.modelInteractions}
                      </p>
                    </div>
                  </div>

                  {/* NARRATIVE */}
                  {form.analysisResult.narrative && (
                    <p className="text-xs text-muted-foreground/70 leading-relaxed px-0.5">{form.analysisResult.narrative}</p>
                  )}

                  {/* AGE TARGETING NOTICE */}
                  {form.analysisResult.requiresAgeTargeting && (
                    <div className="flex items-start gap-2.5 p-3.5 rounded-xl border border-yellow-500/25 bg-yellow-500/5">
                      <AlertCircle className="h-3.5 w-3.5 text-yellow-400 mt-0.5 shrink-0" />
                      <div>
                        <p className="text-xs font-semibold text-yellow-400">Age range will be requested in Step 4</p>
                        <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
                          Needed for: {form.analysisResult.ageTargetingModels.join(", ")}.{" "}
                          {form.analysisResult.ageTargetingReason}
                        </p>
                      </div>
                    </div>
                  )}

                  {/* INCOME SEGMENT — only shown if LLM says user needs to input it */}
                  {form.needsIncomeInput && (
                    <div className="p-4 rounded-xl border border-border/30 bg-muted/8 space-y-3">
                      <div>
                        <Label className="text-sm text-muted-foreground">Income segment</Label>
                        {form.incomeInputReason && (
                          <p className="text-xs text-muted-foreground/60 mt-0.5">{form.incomeInputReason}</p>
                        )}
                      </div>
                      <div className="grid grid-cols-5 gap-1.5">
                        {["Budget", "Lower Middle", "Middle Class", "Upper Middle", "HNI"].map(seg => (
                          <button
                            key={seg}
                            type="button"
                            onClick={() => set("incomeSegment", seg)}
                            className={`px-1.5 py-2.5 rounded-lg border text-center transition-all
                              ${form.incomeSegment === seg
                                ? "bg-primary/15 border-primary/40 text-primary"
                                : "bg-muted/15 border-border/25 text-muted-foreground hover:border-border/50"}`}
                          >
                            <p className="text-[10px] font-medium leading-tight">{seg}</p>
                          </button>
                        ))}
                      </div>
                      <FieldError msg={errors.incomeSegment} />
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )

      // ────────────────────────────────────────────────────────────────────────
      // STEP 3 — CAPITAL & RUNWAY
      // Fields: totalCapital ($), runwayMonths (slider 3–36 + free integer input)
      //
      // LLM Call D fires debounced 800ms after any of these change.
      // NOT fixed percentages — LLM reasons from model + geo + income + runway.
      // Math: marketingMonthly = totalCapital × allocation.marketing / runwayMonths
      //
      // Allocation bar: 5 color-coded slices with % + $/mo per category.
      // ────────────────────────────────────────────────────────────────────────
      case 3:
        const alloc = form.capitalAllocationData
        const capNum = Number(form.totalCapital)
        return (
          <div className="space-y-6">
            <SectionTitle
              title="Capital & runway"
              sub="The AI allocates your budget across spend categories based on your specific model combination, market, and growth stage — not fixed percentages."
            />

            <div className="grid grid-cols-2 gap-4">
              {/* TOTAL CAPITAL */}
              <div className="space-y-1.5">
                <Label className="text-sm text-muted-foreground">Total available capital</Label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm">$</span>
                  <input
                    type="number"
                    min="100"
                    className={`w-full bg-muted/30 border rounded-md pl-7 pr-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground/50 focus:outline-none focus:ring-1 focus:ring-primary transition-colors ${errors.totalCapital ? "border-destructive/60" : "border-border/60"}`}
                    value={form.totalCapital}
                    onChange={e => set("totalCapital", e.target.value)}
                    placeholder="e.g. 50000"
                  />
                </div>
                <FieldError msg={errors.totalCapital} />
              </div>

              {/* RUNWAY — dual: slider + integer input */}
              <div className="space-y-1.5">
                <Label className="text-sm text-muted-foreground">
                  Runway target
                </Label>
                <div className="flex items-center gap-2">
                  <div className="flex-1">
                    <Slider
                      value={[Math.min(form.runwayMonths, 36)]}
                      onValueChange={v => set("runwayMonths", v[0])}
                      min={3} max={36} step={1}
                    />
                  </div>
                  <div className="relative w-20 shrink-0">
                    <input
                      type="number"
                      min="1"
                      max="120"
                      className="w-full bg-muted/30 border border-border/60 rounded-lg px-2 py-2 text-sm text-center text-foreground focus:outline-none focus:ring-1 focus:ring-primary transition-colors"
                      value={form.runwayMonths}
                      onChange={e => set("runwayMonths", Math.max(1, parseInt(e.target.value) || 1))}
                    />
                    <span className="absolute right-1.5 bottom-1 text-[9px] text-muted-foreground/40 leading-none">mo</span>
                  </div>
                </div>
                <div className="flex justify-between text-[10px] text-muted-foreground/35 px-0.5">
                  <span>3 mo</span><span>36 mo (slider max)</span>
                </div>
              </div>
            </div>

            {/* ALLOCATION PANEL — appears when capital ≥ 100 */}
            <AnimatePresence>
              {capNum >= 100 && (
                <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
                  className="rounded-xl border border-border/30 bg-muted/8 overflow-hidden"
                >
                  <div className="flex items-center justify-between px-5 pt-5 pb-4">
                    <div className="flex items-center gap-2">
                      <Sparkles className="h-3.5 w-3.5 text-primary/70" />
                      <p className="text-xs font-semibold text-foreground">AI Capital Allocation</p>
                      {!alloc && <Loader2 className="h-3 w-3 animate-spin text-muted-foreground ml-1" />}
                    </div>
                    {alloc && (
                      <p className="text-[10px] text-muted-foreground/40">
                        ${capNum.toLocaleString()} over {form.runwayMonths} months
                      </p>
                    )}
                  </div>

                  {alloc ? (
                    <div className="px-5 pb-6 space-y-5">
                      {/* STACKED BAR */}
                      <div>
                        <div className="h-4 rounded-full overflow-hidden flex">
                          {ALLOC_SLICES.map(s => (
                            <div
                              key={s.key}
                              style={{ width: `${(alloc.allocation[s.key] ?? 0) * 100}%`, backgroundColor: s.color }}
                              className="transition-all duration-700 first:rounded-l-full last:rounded-r-full"
                            />
                          ))}
                        </div>
                        {/* LEGEND GRID */}
                        <div className="grid grid-cols-5 gap-1.5 mt-3">
                          {ALLOC_SLICES.map(s => {
                            const pct = Math.round((alloc.allocation[s.key] ?? 0) * 100)
                            const monthly = Math.round((capNum * (alloc.allocation[s.key] ?? 0)) / form.runwayMonths)
                            return (
                              <div key={s.key} className="text-center space-y-1.5">
                                <div className="w-3 h-3 rounded-full mx-auto" style={{ backgroundColor: s.color }} />
                                <p className="text-[9px] text-muted-foreground/60 leading-tight">{s.label}</p>
                                <p className="text-xs font-bold text-foreground">{pct}%</p>
                                <p className="text-[9px] text-muted-foreground/50">${monthly.toLocaleString()}/mo</p>
                              </div>
                            )
                          })}
                        </div>
                      </div>

                      {/* KEY NUMBERS */}
                      <div className="grid grid-cols-2 gap-3">
                        <div className="bg-primary/8 border border-primary/20 rounded-xl p-4">
                          <p className="text-[10px] text-muted-foreground mb-1">Marketing / month</p>
                          <p className="text-xl font-bold text-primary font-display">${alloc.marketingMonthly.toLocaleString()}</p>
                          <p className="text-[9px] text-muted-foreground/50 mt-0.5">feeds simulation reach engine</p>
                        </div>
                        <div className="bg-muted/15 border border-border/25 rounded-xl p-4">
                          <p className="text-[10px] text-muted-foreground mb-1">Total burn / month</p>
                          <p className="text-xl font-bold font-display">${alloc.totalPerMonth.toLocaleString()}</p>
                          <p className="text-[9px] text-muted-foreground/50 mt-0.5">{form.runwayMonths}mo runway</p>
                        </div>
                      </div>

                      {alloc.rationale && (
                        <p className="text-xs text-muted-foreground leading-relaxed">{alloc.rationale}</p>
                      )}

                      {alloc.topWarning && (
                        <div className="flex items-start gap-2.5 p-3.5 rounded-xl border border-yellow-500/20 bg-yellow-500/5">
                          <AlertCircle className="h-3.5 w-3.5 text-yellow-400/80 mt-0.5 shrink-0" />
                          <p className="text-xs text-yellow-400/80">{alloc.topWarning}</p>
                        </div>
                      )}

                      {/* MANUAL OVERRIDE */}
                      <details className="group">
                        <summary className="flex items-center gap-1.5 text-xs text-muted-foreground/50 hover:text-muted-foreground cursor-pointer list-none transition-colors">
                          <ChevronDown className="h-3 w-3 group-open:rotate-180 transition-transform" />
                          Override marketing budget manually
                        </summary>
                        <div className="mt-3 flex items-center gap-3">
                          <div className="flex-1">
                            <Slider
                              value={[form.monthlyMarketingBudget]}
                              onValueChange={v => set("monthlyMarketingBudget", v[0])}
                              min={50} max={Math.max(20000, Math.round(capNum / 3))} step={50}
                            />
                          </div>
                          <div className="relative w-24 shrink-0">
                            <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground text-xs">$</span>
                            <input
                              type="number"
                              className="w-full bg-muted/30 border border-border/60 rounded-md pl-5 pr-2 py-1.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                              value={form.monthlyMarketingBudget}
                              onChange={e => set("monthlyMarketingBudget", Number(e.target.value))}
                            />
                          </div>
                        </div>
                      </details>
                    </div>
                  ) : (
                    <div className="px-5 pb-5">
                      <p className="text-xs text-muted-foreground/40">Analysing your model combination, market, and runway…</p>
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )

      // ────────────────────────────────────────────────────────────────────────
      // STEP 4 — MARKET CONTEXT
      // Fields: ageRange (conditional), currentSolution, existingAudience
      //
      // ageRange:
      //   Shown ONLY if form.ageRangeNeeded = true (set by LLM Call C result)
      //   OR if server returns needsAgeRange during submit (edge case).
      //   When not needed: shows a green confirmation with reason.
      //
      // currentSolution:
      //   "What do your buyers use currently?" — triggers LLM Call E (1200ms debounce)
      //   which researches REAL competitors matching size/price/geo.
      //   Sent to backend as config.currentSolution.
      //
      // existingAudience:
      //   DUAL: Slider 0–10000 step 100 + free integer input (0–∞).
      //   Sent to backend as config.existingAudience.
      // ────────────────────────────────────────────────────────────────────────
      case 4:
        return (
          <div className="space-y-6">
            <SectionTitle
              title="Market context"
              sub="Help the simulation understand your buyers' existing habits and your existing relationships."
            />

            {/* AGE RANGE — CONDITIONAL */}
            {form.ageRangeNeeded ? (
              <div className="space-y-3 p-4 rounded-xl border border-yellow-500/25 bg-yellow-500/5">
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="h-4 w-4 text-yellow-400 mt-0.5 shrink-0" />
                  <div>
                    <p className="text-xs font-semibold text-yellow-400">Age range required for this simulation</p>
                    <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
                      {form.ageRangeReason || "This model type benefits from age-specific consumer behaviour modelling."}
                    </p>
                    {form.ageRangeModels.length > 0 && (
                      <p className="text-[10px] text-muted-foreground/60 mt-0.5">
                        Required for: {form.ageRangeModels.join(", ")}
                      </p>
                    )}
                  </div>
                </div>
                <input
                  className="w-full bg-muted/30 border border-yellow-500/30 rounded-lg px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground/50 focus:outline-none focus:ring-1 focus:ring-yellow-400/50 transition-colors"
                  value={form.ageRange}
                  onChange={e => set("ageRange", e.target.value)}
                  placeholder='e.g. "22–38", "35–55", "18–28"'
                />
              </div>
            ) : form.analysisResult ? (
              <div className="flex items-center gap-2.5 p-3.5 rounded-xl border border-accent/20 bg-accent/5">
                <Check className="h-3.5 w-3.5 text-accent shrink-0" />
                <p className="text-xs text-muted-foreground">
                  <span className="text-foreground font-medium">Age range not required</span> for {form.analysisResult.confirmedModels.join(" + ")} — consumer behaviour will be modelled from your demographic description.
                </p>
              </div>
            ) : null}

            {/* CURRENT SOLUTION → triggers competitor LLM analysis */}
            <div className="space-y-2">
              <Label className="text-sm text-muted-foreground">What do your buyers use currently?</Label>
              <p className="text-xs text-muted-foreground/50 leading-relaxed">
                Enter what they use today — the AI will research real competing companies in your market, matching size, price tier, and geography.
              </p>
              <input
                className="w-full bg-muted/30 border border-border/60 rounded-lg px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground/50 focus:outline-none focus:ring-1 focus:ring-primary transition-colors"
                value={form.currentSolution}
                onChange={e => handleCurrentSolutionChange(e.target.value)}
                placeholder={`e.g. "Excel spreadsheets", "WhatsApp groups", "Zoho CRM", "nothing structured yet"`}
              />
            </div>

            {/* COMPETITOR RESULTS */}
            <AnimatePresence>
              {form.competitorLoading && (
                <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                  className="flex items-center gap-2.5 p-4 rounded-xl border border-border/25 bg-muted/8"
                >
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-primary/60 shrink-0" />
                  <p className="text-xs text-muted-foreground">Researching competitive landscape for {form.category} in your market…</p>
                </motion.div>
              )}

              {!form.competitorLoading && form.competitorAnalysis && form.competitorAnalysis.length > 0 && (
                <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}
                  className="rounded-xl border border-border/25 bg-muted/8 overflow-hidden"
                >
                  <div className="flex items-center gap-2 px-4 py-3 border-b border-border/15 bg-muted/10">
                    <Search className="h-3.5 w-3.5 text-primary/70" />
                    <p className="text-xs font-semibold text-foreground">Competitive landscape (AI analysis)</p>
                    <span className="ml-auto text-[10px] text-muted-foreground/40">real companies, matched to your market</span>
                  </div>
                  <div className="divide-y divide-border/10">
                    {form.competitorAnalysis.map((c, i) => (
                      <div key={i} className="px-4 py-3 flex items-start justify-between gap-3">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-0.5">
                            <p className="text-xs font-semibold text-foreground">{c.name}</p>
                            <span className={`px-1.5 py-0.5 rounded text-[9px] font-medium border
                              ${c.size === "startup" ? "bg-blue-500/10 border-blue-500/25 text-blue-400"
                              : c.size === "enterprise" || c.size === "large" ? "bg-purple-500/10 border-purple-500/25 text-purple-400"
                              : "bg-muted/30 border-border/25 text-muted-foreground"}`}
                            >{c.size}</span>
                          </div>
                          <p className="text-[10px] text-muted-foreground leading-relaxed">{c.matchReason}</p>
                        </div>
                        <p className="text-xs font-mono text-primary shrink-0">{c.pricing}</p>
                      </div>
                    ))}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* EXISTING AUDIENCE — dual: slider + free integer */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-sm text-muted-foreground">Existing warm audience</Label>
                <span className="text-xs text-muted-foreground/40">emails / followers / contacts</span>
              </div>
              <div className="flex items-center gap-3">
                <div className="flex-1">
                  <Slider
                    value={[Math.min(form.existingAudience, 10000)]}
                    onValueChange={v => set("existingAudience", v[0])}
                    min={0} max={10000} step={100}
                  />
                </div>
                <input
                  type="number"
                  min="0"
                  className="w-20 shrink-0 bg-muted/30 border border-border/60 rounded-lg px-2 py-2 text-sm text-center text-foreground focus:outline-none focus:ring-1 focus:ring-primary transition-colors"
                  value={form.existingAudience}
                  onChange={e => set("existingAudience", Math.max(0, parseInt(e.target.value) || 0))}
                />
              </div>
              <div className="flex justify-between text-[10px] text-muted-foreground/35 px-0.5">
                <span>Cold start (0)</span>
                <span>{form.existingAudience > 0 ? `${form.existingAudience.toLocaleString()} contacts` : "10,000+"}</span>
              </div>
            </div>
          </div>
        )

      // ────────────────────────────────────────────────────────────────────────
      // STEP 5 — LAUNCH STRATEGY
      // Fields: primaryChannels[], brandAwarenessLevel
      //
      // Channels: CARD-BASED, grouped into 3 sections × 4 channels each (2-col grid).
      // Math in deriveMarketingReach():
      //   n=1: no bonus
      //   n=2: multiBoost ×1.20
      //   n>2: concentrationPenalty = (0.88)^(n−2) per extra channel above 2
      //   All constrained by brandAwarenessLevel ceiling
      //
      // Brand awareness: 2×2 card grid, each with colored icon and hard ceiling note.
      //   None → 0.015/mo | Low → 0.035/mo | Medium → 0.07/mo | Established → 0.15/mo
      // ────────────────────────────────────────────────────────────────────────
      case 5:
        return (
          <div className="space-y-7">
            <SectionTitle
              title="Launch strategy"
              sub="Your channels and brand awareness directly set the mathematical ceiling on how many agents your budget can reach each month."
            />

            {/* CHANNEL SELECTION — grouped cards */}
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <Label className="text-sm text-muted-foreground">Marketing channels</Label>
                {form.primaryChannels.length > 0 && (
                  <p className="text-xs text-muted-foreground/50">
                    {form.primaryChannels.length} selected
                    {form.primaryChannels.length === 2 && " · 1.20× reach boost"}
                    {form.primaryChannels.length > 2 && ` · ${(Math.pow(0.88, form.primaryChannels.length - 2) * 100).toFixed(0)}% reach multiplier`}
                  </p>
                )}
              </div>
              <FieldError msg={errors.primaryChannels} />

              <div className="space-y-4">
                {CHANNEL_GROUPS.map(group => (
                  <div key={group.group}>
                    <p className="text-[10px] font-bold text-muted-foreground/40 uppercase tracking-widest mb-2">{group.group}</p>
                    <div className="grid grid-cols-2 gap-2">
                      {group.channels.map(ch => {
                        const selected = form.primaryChannels.includes(ch.value)
                        return (
                          <button
                            key={ch.value}
                            type="button"
                            onClick={() => toggleChannel(ch.value)}
                            className={`flex items-center gap-3 p-3.5 rounded-xl border text-left transition-all
                              ${selected
                                ? "bg-primary/10 border-primary/35 shadow-[0_0_8px_hsl(var(--primary)/0.1)]"
                                : "bg-muted/12 border-border/25 hover:border-border/50 hover:bg-muted/20"}`}
                          >
                            <span className="text-base leading-none">{ch.icon}</span>
                            <div className="flex-1 min-w-0">
                              <p className={`text-xs font-semibold ${selected ? "text-primary" : "text-foreground"}`}>{ch.value}</p>
                              <p className="text-[10px] text-muted-foreground/60 mt-0.5 leading-tight truncate">{ch.desc}</p>
                            </div>
                            {selected && (
                              <div className="w-4 h-4 rounded-full bg-primary flex items-center justify-center shrink-0">
                                <Check className="h-2.5 w-2.5 text-white" />
                              </div>
                            )}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                ))}
              </div>

              {form.primaryChannels.length > 3 && (
                <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}
                  className="flex items-start gap-2.5 p-3.5 rounded-xl border border-yellow-500/20 bg-yellow-500/5"
                >
                  <AlertCircle className="h-3.5 w-3.5 text-yellow-400/80 mt-0.5 shrink-0" />
                  <p className="text-xs text-yellow-400/80">
                    {form.primaryChannels.length} channels — the simulation applies a <span className="font-semibold">{(Math.pow(0.88, form.primaryChannels.length - 2) * 100).toFixed(0)}% reach multiplier</span> to account for budget dilution across too many channels. Focus typically wins at early stage.
                  </p>
                </motion.div>
              )}
            </div>

            {/* BRAND AWARENESS — 2×2 large cards with color */}
            <div className="space-y-3">
              <Label className="text-sm text-muted-foreground">Brand awareness level</Label>
              <div className="grid grid-cols-2 gap-3">
                {AWARENESS_OPTIONS.map(opt => {
                  const Icon = opt.icon
                  const selected = form.brandAwarenessLevel === opt.value
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => set("brandAwarenessLevel", opt.value)}
                      className={`relative text-left p-4 rounded-xl border transition-all
                        ${selected ? "bg-muted/10" : "bg-muted/8 hover:border-border/60"}`}
                      style={selected
                        ? { borderColor: opt.color, borderWidth: "1.5px", boxShadow: `0 0 14px ${opt.color}20` }
                        : { borderColor: "hsl(var(--border) / 0.3)" }
                      }
                    >
                      <div className="flex items-start justify-between mb-3">
                        <div className="p-2 rounded-lg" style={{ backgroundColor: `${opt.color}18` }}>
                          <Icon className="h-4 w-4" style={{ color: opt.color }} />
                        </div>
                        {selected && (
                          <div className="w-5 h-5 rounded-full flex items-center justify-center" style={{ backgroundColor: opt.color }}>
                            <Check className="h-3 w-3 text-black" />
                          </div>
                        )}
                      </div>
                      <p className="text-sm font-semibold text-foreground">{opt.label}</p>
                      <p className="text-[10px] font-medium mt-0.5" style={{ color: opt.color }}>{opt.sublabel}</p>
                      <p className="text-[10px] text-muted-foreground/65 mt-2 leading-relaxed">{opt.desc}</p>
                    </button>
                  )
                })}
              </div>
              <div className="grid grid-cols-4 gap-1 mt-1">
                {AWARENESS_OPTIONS.map(opt => (
                  <div key={opt.value} className="text-center">
                    <p className="text-[9px] text-muted-foreground/40 font-medium">{opt.label}</p>
                    <p className="text-[9px] font-mono" style={{ color: `${opt.color}90` }}>
                      {opt.value === "None" ? "≤1.5%" : opt.value === "Low" ? "≤3.5%" : opt.value === "Medium" ? "≤7%" : "≤15%"}/mo
                    </p>
                  </div>
                ))}
              </div>
              <p className="text-[10px] text-muted-foreground/40">Reach ceiling per agent per month (budget further constrains actual reach)</p>
            </div>
          </div>
        )

      // ────────────────────────────────────────────────────────────────────────
      // STEP 6 — REVIEW & LAUNCH
      // populationSize and simulationMonths are NOT user inputs.
      // Server auto-derives both (payload sends 999 and 11 to trigger auto-calc).
      // This page shows all AI-inferred parameters clearly and neatly.
      // ────────────────────────────────────────────────────────────────────────
      case 6:
        const ar = form.analysisResult
        // Estimated population (mirrors server heuristic for display)
        const estimatedPop = (() => {
          const g = form.targetDemographic.toLowerCase()
          const tier1 = ["mumbai","bangalore","bengaluru","delhi","hyderabad","chennai"].some(c => g.includes(c))
          const india = g.includes("india") && !tier1
          const us = g.includes("united states") || g.includes("usa") || g.includes("us ")
          const base = tier1 ? 8000 : india ? 5000 : us ? 10000 : 6000
          const mult = form.incomeSegment === "HNI" ? 0.3 : form.incomeSegment === "Upper Middle" ? 0.7 : form.incomeSegment === "Budget" ? 1.2 : 1.0
          return Math.round(base * mult)
        })()

        // Estimated sim months (mirrors server logic)
        const estMonthsLabel = (() => {
          if (!ar) return "12–15"
          const hasBB = ar.confirmedModels.includes("B2B")
          const hasSaaS = ar.confirmedModels.includes("SaaS")
          const hasFranchise = ar.confirmedModels.includes("Franchise")
          if (hasBB || hasFranchise) return "18–24"
          if (hasSaaS) return "15–18"
          return "12–15"
        })()

        // Reach multiplier
        const reachMult = form.primaryChannels.length === 2
          ? "×1.20 (multi-channel boost)"
          : form.primaryChannels.length > 2
          ? `×${(Math.pow(0.88, form.primaryChannels.length - 2)).toFixed(2)} (concentration penalty)`
          : "×1.00 (single channel)"

        const awarenessOpt = AWARENESS_OPTIONS.find(a => a.value === form.brandAwarenessLevel)

        return (
          <div className="space-y-5">
            <SectionTitle
              title="Review & launch"
              sub="Everything the AI has understood and will use. Market size and simulation duration are fully auto-derived."
            />

            {/* PRODUCT */}
            <ReviewCard title="Product" icon={Package}>
              <Row label="Name" value={form.productName} />
              <Row label="Category" value={form.category} />
              <Row label="Description" value={form.productDescription.slice(0, 80) + (form.productDescription.length > 80 ? "…" : "")} />
              <Row
                label="Demographic"
                value={form.targetDemographic.slice(0, 90) + (form.targetDemographic.length > 90 ? "…" : "")}
              />
              {form.demographicIntel && (
                <Row label="Inferred income" value={form.demographicIntel.inferredIncomeRange} highlight />
              )}
            </ReviewCard>

            {/* MODELS */}
            <ReviewCard title="Business models" icon={Layers}>
              <Row label="Selected" value={form.businessModels.join(", ")} />
              {ar && <Row label="Confirmed by AI" value={ar.confirmedModels.join(", ")} highlight />}
              {ar && (
                <Row
                  label="Simulations"
                  value={`${ar.simulationCount} × independent run${ar.simulationCount > 1 ? "s" : ""}`}
                  highlight
                />
              )}
              <Row label="Income segment" value={`${form.incomeSegment}${!form.needsIncomeInput ? " (AI-derived)" : ""}`} />
              {form.ageRange && <Row label="Age range" value={form.ageRange} />}
            </ReviewCard>

            {/* CAPITAL */}
            <ReviewCard title="Capital allocation" icon={Wallet}>
              <Row label="Total" value={`$${Number(form.totalCapital).toLocaleString()}`} />
              <Row label="Runway" value={`${form.runwayMonths} months`} />
              <Row label="Marketing / month" value={`$${form.monthlyMarketingBudget.toLocaleString()}`} highlight />
              {form.capitalAllocationData && (
                <div className="col-span-full pt-2 mt-1 border-t border-border/10">
                  <div className="h-2 rounded-full overflow-hidden flex">
                    {ALLOC_SLICES.map(s => (
                      <div key={s.key} style={{ width: `${(form.capitalAllocationData!.allocation[s.key] ?? 0) * 100}%`, backgroundColor: s.color }} />
                    ))}
                  </div>
                  <div className="flex justify-between text-[9px] text-muted-foreground/40 mt-1">
                    {ALLOC_SLICES.map(s => (
                      <span key={s.key}>{s.label.split("/")[0]} {Math.round((form.capitalAllocationData!.allocation[s.key] ?? 0) * 100)}%</span>
                    ))}
                  </div>
                </div>
              )}
            </ReviewCard>

            {/* AI-DERIVED SIMULATION PARAMETERS */}
            <ReviewCard title="AI-derived simulation parameters" icon={Sparkles} accent>
              <div className="col-span-full mb-1">
                <p className="text-[10px] text-muted-foreground/40">These are calculated by the server. Not user-editable. Final values resolved at runtime.</p>
              </div>
              <Row label="Market size (agents)" value={`~${estimatedPop.toLocaleString()}`} detail="geo × income heuristic" highlight />
              <Row label="Simulation duration" value={`~${estMonthsLabel} months`} detail="derived from sales cycle" highlight />
              <Row
                label="Reach ceiling / month"
                value={`${form.brandAwarenessLevel === "None" ? "≤1.5%" : form.brandAwarenessLevel === "Low" ? "≤3.5%" : form.brandAwarenessLevel === "Medium" ? "≤7%" : "≤15%"} per agent`}
                detail={`${awarenessOpt?.label} awareness`}
              />
              <Row label="Channel multiplier" value={reachMult} detail={`${form.primaryChannels.length} channel${form.primaryChannels.length !== 1 ? "s" : ""}`} />
              {form.currentSolution && <Row label="Current solution" value={form.currentSolution} />}
              {form.existingAudience > 0 && <Row label="Warm audience" value={form.existingAudience.toLocaleString()} detail="seeds early adoption" />}
            </ReviewCard>

            {/* LAUNCH */}
            <ReviewCard title="Launch strategy" icon={Megaphone}>
              <div className="col-span-full">
                <div className="flex flex-wrap gap-1.5">
                  {form.primaryChannels.map(ch => (
                    <span key={ch} className="px-2.5 py-1 rounded-full bg-primary/10 border border-primary/20 text-[10px] text-primary font-medium">{ch}</span>
                  ))}
                </div>
              </div>
              {awarenessOpt && (
                <div className="col-span-full flex items-center gap-2.5 mt-1">
                  <div className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: awarenessOpt.color }} />
                  <p className="text-xs text-foreground">{awarenessOpt.label} awareness <span className="text-muted-foreground">— {awarenessOpt.sublabel}</span></p>
                </div>
              )}
            </ReviewCard>

            {errors.submit && (
              <div className="flex items-start gap-2.5 p-4 rounded-xl border border-destructive/30 bg-destructive/5">
                <AlertCircle className="h-4 w-4 text-destructive mt-0.5 shrink-0" />
                <p className="text-xs text-destructive">{errors.submit}</p>
              </div>
            )}
          </div>
        )
    }
  }

  const isLast = step === 6

  return (
    <div className="max-w-2xl mx-auto animate-fade-up">
      <div className="mb-6">
        <h1 className="font-display text-2xl font-bold">Create Simulation</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Configure your product and market. The AI handles price discovery, demographic modelling, agent generation, and behavioral simulation.
        </p>
      </div>

      <StepBar current={step} onJump={setStep} />

      <AnimatePresence mode="wait">
        <motion.div
          key={step}
          initial={{ opacity: 0, x: 20 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -20 }}
          transition={{ duration: 0.22 }}
          className="glass rounded-xl p-8"
        >
          {renderStep()}
        </motion.div>
      </AnimatePresence>

      <div className="flex justify-between mt-6">
        <Button
          variant="outline"
          onClick={() => { setErrors({}); setStep(s => Math.max(1, s - 1)) }}
          disabled={step === 1 || loading}
          className="border-border/60"
        >
          <ArrowLeft className="mr-2 h-4 w-4" /> Back
        </Button>

        {isLast ? (
          <Button onClick={runSimulation} disabled={loading} className="glow-blue min-w-[170px]">
            {loading
              ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Simulating…</>
              : <><Zap className="mr-2 h-4 w-4" /> Run Simulation</>}
          </Button>
        ) : (
          <Button onClick={tryNext} disabled={analyzing} className="min-w-[120px]">
            {analyzing
              ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Analyzing…</>
              : <>Next <ArrowRight className="ml-2 h-4 w-4" /></>}
          </Button>
        )}
      </div>

      {loading && (
        <div className="mt-8 text-center space-y-3">
          <div className="flex justify-center gap-1.5">
            {[0,1,2,3,4].map(i => (
              <motion.div
                key={i}
                className="w-1.5 h-1.5 rounded-full bg-primary"
                animate={{ y: [0, -6, 0] }}
                transition={{ duration: 0.8, repeat: Infinity, delay: i * 0.1 }}
              />
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            Spawning {form.analysisResult?.simulationCount ?? 1} simulation{(form.analysisResult?.simulationCount ?? 1) > 1 ? "s" : ""} · Generating synthetic agents · Running LLM behavioral engine
          </p>
          <p className="text-xs text-muted-foreground/35">Typically 45–120 seconds depending on model count</p>
        </div>
      )}
    </div>
  )
}

// ─── REVIEW CARD COMPONENTS ───────────────────────────────────────────────────

function ReviewCard({ title, icon: Icon, children, accent = false }: {
  title: string
  icon: any
  children: React.ReactNode
  accent?: boolean
}) {
  return (
    <div className={`rounded-xl border overflow-hidden ${accent ? "border-primary/20 bg-primary/4" : "border-border/25 bg-muted/8"}`}>
      <div className={`flex items-center gap-2 px-4 py-3 border-b ${accent ? "border-primary/15 bg-primary/8" : "border-border/15 bg-muted/10"}`}>
        <Icon className={`h-3.5 w-3.5 ${accent ? "text-primary/70" : "text-muted-foreground"}`} />
        <p className="text-xs font-semibold text-foreground">{title}</p>
      </div>
      <div className="p-4 grid grid-cols-2 gap-x-6 gap-y-2.5">
        {children}
      </div>
    </div>
  )
}

function Row({ label, value, highlight = false, detail }: {
  label: string
  value: string
  highlight?: boolean
  detail?: string
}) {
  return (
    <div className="flex flex-col gap-0.5 min-w-0">
      <p className="text-[10px] text-muted-foreground/50 font-medium uppercase tracking-wide">{label}</p>
      <p className={`text-xs leading-snug ${highlight ? "text-primary font-semibold" : "text-foreground"}`}>{value}</p>
      {detail && <p className="text-[9px] text-muted-foreground/40">{detail}</p>}
    </div>
  )
}

export default CreateSimulation