import { LucideIcon } from "lucide-react";

interface StatCardProps {
  title: string;
  value: string;
  change?: string;
  changeType?: "positive" | "negative" | "neutral";
  icon: LucideIcon;
  subtitle?: string;
}

const StatCard = ({ title, value, change, changeType = "neutral", icon: Icon, subtitle }: StatCardProps) => {
  const changeColor = changeType === "positive" ? "text-accent" : changeType === "negative" ? "text-destructive" : "text-muted-foreground";

  return (
    <div className="glass rounded-lg p-5 hover:border-primary/20 transition-colors">
      <div className="flex items-start justify-between mb-3">
        <span className="text-xs uppercase tracking-wider text-muted-foreground">{title}</span>
        <div className="w-8 h-8 rounded-md bg-primary/10 flex items-center justify-center">
          <Icon className="h-4 w-4 text-primary" />
        </div>
      </div>
      <div className="font-display text-2xl font-bold mb-1">{value}</div>
      <div className="flex items-center gap-2 text-xs">
        {change && <span className={changeColor}>{change}</span>}
        {subtitle && <span className="text-muted-foreground">{subtitle}</span>}
      </div>
    </div>
  );
};

export default StatCard;
