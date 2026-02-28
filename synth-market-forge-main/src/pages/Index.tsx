import LandingNav from "@/components/landing/LandingNav";
import HeroSection from "@/components/landing/HeroSection";
import ComparisonSection from "@/components/landing/ComparisonSection";
import HowItWorksSection from "@/components/landing/HowItWorksSection";
import CTASection from "@/components/landing/CTASection";

const Index = () => {
  return (
    <div className="min-h-screen bg-background">
      <LandingNav />
      <HeroSection />
      <div id="compare">
        <ComparisonSection />
      </div>
      <div id="how">
        <HowItWorksSection />
      </div>
      <CTASection />
      <footer className="border-t border-border/30 py-8 text-center text-sm text-muted-foreground">
        <p>© 2026 MarketLab AI. Test your future before it happens.</p>
      </footer>
    </div>
  );
};

export default Index;
