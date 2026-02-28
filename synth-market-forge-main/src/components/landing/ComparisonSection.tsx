import { motion } from "framer-motion";
import { Check, X } from "lucide-react";

const rows = [
  { feature: "Time to insight", traditional: "6–12 weeks", marketlab: "Under 5 minutes" },
  { feature: "Cost", traditional: "$20K–$100K+", marketlab: "From $49/mo" },
  { feature: "Sample size", traditional: "200–500 respondents", marketlab: "10,000+ synthetic agents" },
  { feature: "Scenario testing", traditional: "Limited re-runs", marketlab: "Unlimited scenarios" },
  { feature: "Competitive modeling", traditional: false, marketlab: true },
  { feature: "Real-time adjustments", traditional: false, marketlab: true },
  { feature: "AI-driven insights", traditional: false, marketlab: true },
];

const ComparisonSection = () => {
  return (
    <section className="py-24 relative">
      <div className="container mx-auto px-6">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.6 }}
          className="text-center mb-16"
        >
          <h2 className="font-display text-3xl md:text-5xl font-bold mb-4">
            Why <span className="text-gradient">MarketLab AI</span>?
          </h2>
          <p className="text-muted-foreground text-lg max-w-xl mx-auto">
            Traditional market research is slow, expensive, and static. We changed that.
          </p>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.6, delay: 0.2 }}
          className="max-w-3xl mx-auto glass rounded-lg overflow-hidden"
        >
          <div className="grid grid-cols-3 text-sm font-display font-semibold border-b border-border/50">
            <div className="p-4 text-muted-foreground">Feature</div>
            <div className="p-4 text-center text-muted-foreground">Traditional</div>
            <div className="p-4 text-center text-primary">MarketLab AI</div>
          </div>
          {rows.map((row, i) => (
            <div key={i} className="grid grid-cols-3 text-sm border-b border-border/30 last:border-0">
              <div className="p-4 text-foreground/80">{row.feature}</div>
              <div className="p-4 text-center text-muted-foreground">
                {typeof row.traditional === "boolean" ? (
                  row.traditional ? <Check className="inline h-4 w-4 text-accent" /> : <X className="inline h-4 w-4 text-destructive/60" />
                ) : row.traditional}
              </div>
              <div className="p-4 text-center">
                {typeof row.marketlab === "boolean" ? (
                  row.marketlab ? <Check className="inline h-4 w-4 text-accent" /> : <X className="inline h-4 w-4 text-destructive/60" />
                ) : (
                  <span className="text-accent font-medium">{row.marketlab}</span>
                )}
              </div>
            </div>
          ))}
        </motion.div>
      </div>
    </section>
  );
};

export default ComparisonSection;
