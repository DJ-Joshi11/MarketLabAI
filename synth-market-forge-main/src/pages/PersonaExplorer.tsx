import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";

const personas = [
  { id: 1, segment: "Students", income: "$15K–$35K", risk: "Medium", social: "High", threshold: "Low Price", marketing: "Social Media" },
  { id: 2, segment: "Professionals", income: "$60K–$120K", risk: "Low", social: "Medium", threshold: "Quality", marketing: "LinkedIn, Email" },
  { id: 3, segment: "Premium Buyers", income: "$120K+", risk: "Very Low", social: "Low", threshold: "Brand", marketing: "Direct, Events" },
  { id: 4, segment: "Budget Buyers", income: "$25K–$50K", risk: "High", social: "High", threshold: "Price Only", marketing: "Search, Deals" },
  { id: 5, segment: "Early Adopters", income: "$50K–$90K", risk: "Very Low", social: "Very High", threshold: "Innovation", marketing: "Product Hunt, Twitter" },
  { id: 6, segment: "Late Majority", income: "$40K–$80K", risk: "High", social: "Medium", threshold: "Social Proof", marketing: "TV, Reviews" },
];

const PersonaExplorer = () => {
  const [selected, setSelected] = useState<number | null>(null);
  const active = personas.find((p) => p.id === selected);

  return (
    <div className="space-y-6 animate-fade-up">
      <div>
        <h1 className="font-display text-2xl font-bold">Persona Explorer</h1>
        <p className="text-sm text-muted-foreground mt-1">Explore synthetic consumer segments and their behavioral profiles.</p>
      </div>

      <div className="grid lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 glass rounded-lg overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border/40">
                <th className="p-4 text-left text-muted-foreground font-medium">Segment</th>
                <th className="p-4 text-left text-muted-foreground font-medium">Income</th>
                <th className="p-4 text-left text-muted-foreground font-medium">Risk Profile</th>
                <th className="p-4 text-left text-muted-foreground font-medium">Social Influence</th>
              </tr>
            </thead>
            <tbody>
              {personas.map((p) => (
                <tr
                  key={p.id}
                  onClick={() => setSelected(p.id)}
                  className={`border-b border-border/20 cursor-pointer transition-colors ${
                    selected === p.id ? "bg-primary/5" : "hover:bg-muted/30"
                  }`}
                >
                  <td className="p-4 font-medium">{p.segment}</td>
                  <td className="p-4 text-muted-foreground">{p.income}</td>
                  <td className="p-4 text-muted-foreground">{p.risk}</td>
                  <td className="p-4 text-muted-foreground">{p.social}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <AnimatePresence mode="wait">
          {active ? (
            <motion.div
              key={active.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="glass rounded-lg p-6"
            >
              <h3 className="font-display text-lg font-semibold mb-4 text-primary">{active.segment}</h3>
              <div className="space-y-3 text-sm">
                {([
                  ["Income Range", active.income],
                  ["Risk Profile", active.risk],
                  ["Social Influence", active.social],
                  ["Adoption Threshold", active.threshold],
                  ["Marketing Response", active.marketing],
                ] as const).map(([label, value]) => (
                  <div key={label} className="flex justify-between">
                    <span className="text-muted-foreground">{label}</span>
                    <span className="font-medium">{value}</span>
                  </div>
                ))}
              </div>
            </motion.div>
          ) : (
            <div className="glass rounded-lg p-6 flex items-center justify-center text-sm text-muted-foreground">
              Select a segment to view details
            </div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};

export default PersonaExplorer;
