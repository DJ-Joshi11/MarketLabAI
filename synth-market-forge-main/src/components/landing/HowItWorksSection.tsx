import { motion } from "framer-motion";
import { Settings2, Users, BarChart3 } from "lucide-react";

const steps = [
  {
    icon: Settings2,
    title: "Configure Product",
    description: "Set pricing, quality, channels, and competitive landscape for your product launch.",
    step: "01",
  },
  {
    icon: Users,
    title: "Generate Synthetic Market",
    description: "AI creates thousands of diverse consumer agents with realistic behavioral profiles.",
    step: "02",
  },
  {
    icon: BarChart3,
    title: "Analyze Results",
    description: "Get adoption curves, revenue forecasts, and AI-powered strategic recommendations.",
    step: "03",
  },
];

const HowItWorksSection = () => {
  return (
    <section className="py-24 relative network-bg">
      <div className="container mx-auto px-6">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.6 }}
          className="text-center mb-16"
        >
          <h2 className="font-display text-3xl md:text-5xl font-bold mb-4">
            How It Works
          </h2>
          <p className="text-muted-foreground text-lg max-w-xl mx-auto">
            Three steps from idea to market intelligence.
          </p>
        </motion.div>

        <div className="grid md:grid-cols-3 gap-8 max-w-5xl mx-auto">
          {steps.map((step, i) => (
            <motion.div
              key={i}
              initial={{ opacity: 0, y: 30 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.6, delay: i * 0.15 }}
              className="glass rounded-lg p-8 text-center relative group hover:border-primary/30 transition-colors"
            >
              <span className="absolute top-4 right-4 text-5xl font-display font-bold text-primary/10 group-hover:text-primary/20 transition-colors">
                {step.step}
              </span>
              <div className="w-14 h-14 rounded-lg bg-primary/10 flex items-center justify-center mx-auto mb-5">
                <step.icon className="h-7 w-7 text-primary" />
              </div>
              <h3 className="font-display text-xl font-semibold mb-3">{step.title}</h3>
              <p className="text-muted-foreground text-sm leading-relaxed">{step.description}</p>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
};

export default HowItWorksSection;
