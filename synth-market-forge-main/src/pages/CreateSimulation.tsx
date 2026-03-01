import { useState } from "react"
import { motion, AnimatePresence } from "framer-motion"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Slider } from "@/components/ui/slider"
import { Package, Globe, Megaphone, Swords, Settings2, Zap, ArrowLeft, ArrowRight, Check } from "lucide-react"
import { useNavigate } from "react-router-dom"
import { useSimulationResult } from "@/context/SimulationResultContext"

const steps = [
  { id: 1, title: "Product", icon: Package },
  { id: 2, title: "Market", icon: Globe },
  { id: 3, title: "Marketing", icon: Megaphone },
  { id: 4, title: "Competition", icon: Swords },
  { id: 5, title: "Settings", icon: Settings2 },
]

const SliderField = ({ label, value, onChange, min = 0, max = 100, suffix = "" }: any) => (
  <div className="space-y-2">
    <div className="flex justify-between text-sm">
      <Label className="text-muted-foreground">{label}</Label>
      <span className="text-foreground font-medium">{value}{suffix}</span>
    </div>
    <Slider value={[value]} onValueChange={(v) => onChange(v[0])} min={min} max={max} step={1} />
  </div>
)

const InputField = ({ label, value, onChange, placeholder, type = "text", hint = "" }: any) => (
  <div className="space-y-2">
    <Label className="text-sm text-muted-foreground">{label}</Label>
    <input
      type={type}
      className="w-full bg-muted/30 border border-border/60 rounded-md px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary"
      value={value}
      onChange={(e) => onChange(type === "number" ? Number(e.target.value) : e.target.value)}
      placeholder={placeholder}
    />
    {hint && <p className="text-xs text-muted-foreground/60">{hint}</p>}
  </div>
)

const CreateSimulation = () => {
  const [step, setStep] = useState(1)
  const [loading, setLoading] = useState(false)
  const navigate = useNavigate()
  const { setLastRun } = useSimulationResult()

  const [config, setConfig] = useState({
    productName: "",
    productDescription: "",
    category: "Utility",
    price: 49,
    geography: "",
    ageRange: "",
    incomeSegment: "Middle Class",
    monthlyMarketingBudget: 500,
    primaryChannel: "Social Media",
    brandAwarenessLevel: "Low",
    competitorCount: 3,
    competitorPriceLevel: "Similar",
    populationSize: 1000,
    simulationMonths: 12,
  })

  const u = (key: string) => (val: any) => setConfig((p) => ({ ...p, [key]: val }))

  const runSimulation = async () => {
    setLoading(true)
    try {
      const response = await fetch(`http://localhost:3001/api/simulate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(config)
      })
      const data = await response.json()
      if (data.success) {
        const payload = {
          results: data.results,
          config,
          marketConfig: data.marketConfig,
          productSignals: data.productSignals,
          strategicSummary: data.strategicSummary
        }
        setLastRun(payload)
        navigate("/results", { state: payload })
      } else {
        alert("Simulation failed. Please try again.")
      }
    } catch (err) {
      alert("Could not connect to simulation server.")
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="max-w-3xl mx-auto animate-fade-up">
      <h1 className="font-display text-2xl font-bold mb-2">Create Simulation</h1>
      <p className="text-sm text-muted-foreground mb-8">Configure your product and market parameters.</p>

      <div className="flex items-center gap-2 mb-10 overflow-x-auto pb-2">
        {steps.map((s) => (
          <button
            key={s.id}
            onClick={() => setStep(s.id)}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              step === s.id ? "glass text-primary border-primary/30" : step > s.id ? "text-accent bg-accent/10" : "text-muted-foreground bg-muted/30"
            }`}
          >
            {step > s.id ? <Check className="h-3.5 w-3.5" /> : <s.icon className="h-3.5 w-3.5" />}
            {s.title}
          </button>
        ))}
      </div>

      <AnimatePresence mode="wait">
        <motion.div
          key={step}
          initial={{ opacity: 0, x: 20 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -20 }}
          transition={{ duration: 0.3 }}
          className="glass rounded-lg p-8 space-y-6"
        >
          {step === 1 && (
            <>
              <h2 className="font-display text-lg font-semibold">Product Configuration</h2>
              <InputField label="Product Name" value={config.productName} onChange={u("productName")} placeholder="e.g. EcoBottle" />
              <InputField label="Product Description" value={config.productDescription} onChange={u("productDescription")} placeholder="e.g. A smart reusable water bottle for health-conscious users" />
              <div className="space-y-2">
                <Label className="text-sm text-muted-foreground">Category</Label>
                <Select value={config.category} onValueChange={u("category")}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Utility">Utility</SelectItem>
                    <SelectItem value="Tech">Tech</SelectItem>
                    <SelectItem value="FMCG">FMCG</SelectItem>
                    <SelectItem value="Luxury">Luxury</SelectItem>
                    <SelectItem value="B2B">B2B</SelectItem>
                    <SelectItem value="B2C">B2C</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <SliderField label="Price Point" value={config.price} onChange={u("price")} min={5} max={500} suffix="$" />
            </>
          )}

          {step === 2 && (
            <>
              <h2 className="font-display text-lg font-semibold">Market Configuration</h2>
              <InputField label="Target Geography" value={config.geography} onChange={u("geography")} placeholder="e.g. Urban India, Rural US, Southeast Asia" />
              <InputField label="Target Age Range" value={config.ageRange} onChange={u("ageRange")} placeholder="e.g. 18-35, 25-45" />
              <div className="space-y-2">
                <Label className="text-sm text-muted-foreground">Income Segment</Label>
                <Select value={config.incomeSegment} onValueChange={u("incomeSegment")}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Budget">Budget</SelectItem>
                    <SelectItem value="Middle Class">Middle Class</SelectItem>
                    <SelectItem value="Upper Middle">Upper Middle</SelectItem>
                    <SelectItem value="HNI">HNI / 1% Club</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </>
          )}

          {step === 3 && (
            <>
              <h2 className="font-display text-lg font-semibold">Marketing Strategy</h2>
              <InputField
                label="Monthly Marketing Budget (USD)"
                value={config.monthlyMarketingBudget}
                onChange={u("monthlyMarketingBudget")}
                placeholder="e.g. 300"
                type="number"
                hint="Enter your realistic monthly spend. Early stage startups typically spend $100–$2,000/month."
              />
              <div className="space-y-2">
                <Label className="text-sm text-muted-foreground">Primary Channel</Label>
                <Select value={config.primaryChannel} onValueChange={u("primaryChannel")}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Social Media">Social Media</SelectItem>
                    <SelectItem value="Influencer">Influencer</SelectItem>
                    <SelectItem value="Paid Ads">Paid Ads</SelectItem>
                    <SelectItem value="Retail">Retail</SelectItem>
                    <SelectItem value="Word of Mouth">Word of Mouth</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label className="text-sm text-muted-foreground">Brand Awareness Level</Label>
                <Select value={config.brandAwarenessLevel} onValueChange={u("brandAwarenessLevel")}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="None">None</SelectItem>
                    <SelectItem value="Low">Low</SelectItem>
                    <SelectItem value="Medium">Medium</SelectItem>
                    <SelectItem value="Established">Established</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </>
          )}

          {step === 4 && (
            <>
              <h2 className="font-display text-lg font-semibold">Competitive Environment</h2>
              <SliderField label="Number of Competitors" value={config.competitorCount} onChange={u("competitorCount")} min={0} max={10} />
              <div className="space-y-2">
                <Label className="text-sm text-muted-foreground">Competitor Price Level</Label>
                <Select value={config.competitorPriceLevel} onValueChange={u("competitorPriceLevel")}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Lower">Lower than yours</SelectItem>
                    <SelectItem value="Similar">Similar to yours</SelectItem>
                    <SelectItem value="Higher">Higher than yours</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </>
          )}

          {step === 5 && (
            <>
              <h2 className="font-display text-lg font-semibold">Simulation Settings</h2>
              <SliderField label="Population Size" value={config.populationSize} onChange={u("populationSize")} min={500} max={10000} />
              <SliderField label="Simulation Duration" value={config.simulationMonths} onChange={u("simulationMonths")} min={1} max={36} suffix=" mo" />
            </>
          )}
        </motion.div>
      </AnimatePresence>

      <div className="flex justify-between mt-6">
        <Button
          variant="outline"
          onClick={() => setStep((s) => Math.max(1, s - 1))}
          disabled={step === 1}
          className="border-border/60"
        >
          <ArrowLeft className="mr-2 h-4 w-4" /> Back
        </Button>
        {step < 5 ? (
          <Button onClick={() => setStep((s) => s + 1)}>
            Next <ArrowRight className="ml-2 h-4 w-4" />
          </Button>
        ) : (
          <Button onClick={runSimulation} disabled={loading} className="glow-blue">
            <Zap className="mr-2 h-4 w-4" />
            {loading ? "Running Simulation..." : "Run Simulation"}
          </Button>
        )}
      </div>
    </div>
  )
}

export default CreateSimulation