import { motion } from "framer-motion";
import { Link } from "react-router-dom";
import { Play, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import NetworkGraph from "./NetworkGraph";

const HeroSection = () => {
  return (
    <section className="relative min-h-screen flex items-center justify-center overflow-hidden bg-gradient-hero network-bg">
      <NetworkGraph />
      <div className="relative z-10 container mx-auto px-6 text-center">
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8, ease: "easeOut" }}
        >
          <span className="inline-block px-4 py-1.5 mb-6 text-xs font-medium tracking-widest uppercase rounded-full border border-primary/30 text-primary bg-primary/5">
            AI-Powered Market Simulation
          </span>
        </motion.div>

        <motion.h1
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8, delay: 0.15, ease: "easeOut" }}
          className="font-display text-5xl md:text-7xl lg:text-8xl font-bold leading-tight tracking-tight mb-6"
        >
          Simulate Your Market
          <br />
          <span className="text-gradient">Before You Launch.</span>
        </motion.h1>

        <motion.p
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8, delay: 0.3 }}
          className="text-lg md:text-xl text-muted-foreground max-w-2xl mx-auto mb-10 leading-relaxed"
        >
          Generate thousands of synthetic consumers, simulate adoption curves, and predict market outcomes — all before spending a dollar on launch.
        </motion.p>

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8, delay: 0.45 }}
          className="flex flex-col sm:flex-row gap-4 justify-center"
        >
          <Button asChild size="lg" className="text-base px-8 py-6 glow-blue font-display font-semibold">
            <Link to="/dashboard">
              <Zap className="mr-2 h-5 w-5" />
              Run Simulation
            </Link>
          </Button>
          <Button variant="outline" size="lg" className="text-base px-8 py-6 border-border/60 font-display">
            <Play className="mr-2 h-5 w-5" />
            Watch Demo
          </Button>
        </motion.div>
      </div>

      {/* Bottom gradient fade */}
      <div className="absolute bottom-0 left-0 right-0 h-32 bg-gradient-to-t from-background to-transparent" />
    </section>
  );
};

export default HeroSection;
