import { FileText, Download } from "lucide-react";
import { Button } from "@/components/ui/button";

const sections = [
  { title: "Executive Summary", content: "The simulation indicates strong market potential with 79% projected adoption over 12 months. Revenue forecast reaches $252K with a 340% ROI on marketing spend." },
  { title: "Market Structure", content: "The synthetic market of 10,000 agents was distributed across 4 primary segments: Students (25%), Professionals (35%), Premium Buyers (15%), and Budget Buyers (25%)." },
  { title: "Adoption Forecast", content: "Adoption follows a classic S-curve, with inflection at Month 4. Early traction is driven by the Professional segment, while Budget Buyers show delayed but steady growth." },
  { title: "Pricing Recommendation", content: "Current $49 price point optimizes for the Professional segment. A $29 student tier could capture an additional 15% market share without cannibalizing premium revenue." },
  { title: "Marketing Allocation", content: "Optimal channel mix: 40% Social Media, 25% Search Ads, 20% Content Marketing, 15% Email. Influencer channel shows diminishing returns above $5K/mo." },
  { title: "Risk Assessment", content: "Primary risk: competitor price drop (22% adoption impact). Secondary: economic downturn (12% impact). Viral trend scenario shows 35% upside potential." },
];

const Reports = () => {
  return (
    <div className="max-w-3xl mx-auto space-y-6 animate-fade-up">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold">Simulation Report</h1>
          <p className="text-sm text-muted-foreground mt-1">Q2 Product Launch — Full Analysis</p>
        </div>
        <Button className="glow-blue">
          <Download className="mr-2 h-4 w-4" /> Download PDF
        </Button>
      </div>

      <div className="space-y-4">
        {sections.map((s, i) => (
          <div key={i} className="glass rounded-lg p-6">
            <div className="flex items-center gap-2 mb-3">
              <FileText className="h-4 w-4 text-primary" />
              <h2 className="font-display font-semibold">{s.title}</h2>
            </div>
            <p className="text-sm text-muted-foreground leading-relaxed">{s.content}</p>
          </div>
        ))}
      </div>
    </div>
  );
};

export default Reports;
