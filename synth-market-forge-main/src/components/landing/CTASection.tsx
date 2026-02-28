import { motion } from "framer-motion";
import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";

const CTASection = () => {
  return (
    <section className="py-32 relative">
      <div className="container mx-auto px-6 text-center">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.6 }}
        >
          <h2 className="font-display text-4xl md:text-6xl font-bold mb-6">
            Launch with data.
            <br />
            <span className="text-gradient">Not guesswork.</span>
          </h2>
          <p className="text-muted-foreground text-lg max-w-lg mx-auto mb-10">
            Join hundreds of founders and product teams making smarter launch decisions.
          </p>
          <Button asChild size="lg" className="text-base px-10 py-6 glow-blue font-display font-semibold">
            <Link to="/dashboard">
              Get Started Free
              <ArrowRight className="ml-2 h-5 w-5" />
            </Link>
          </Button>
        </motion.div>
      </div>
    </section>
  );
};

export default CTASection;
