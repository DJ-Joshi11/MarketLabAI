import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Zap } from "lucide-react";

const LandingNav = () => {
  return (
    <nav className="fixed top-0 left-0 right-0 z-50 glass-strong">
      <div className="container mx-auto px-6 h-16 flex items-center justify-between">
        <Link to="/" className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-md bg-primary/20 flex items-center justify-center">
            <Zap className="h-4 w-4 text-primary" />
          </div>
          <span className="font-display text-lg font-bold">MarketLab AI</span>
        </Link>
        <div className="hidden md:flex items-center gap-8 text-sm text-muted-foreground">
          <a href="#how" className="hover:text-foreground transition-colors">How It Works</a>
          <a href="#compare" className="hover:text-foreground transition-colors">Compare</a>
          <Button asChild size="sm" variant="outline" className="border-primary/30 text-primary hover:bg-primary/10">
            <Link to="/dashboard">Launch App</Link>
          </Button>
        </div>
      </div>
    </nav>
  );
};

export default LandingNav;
