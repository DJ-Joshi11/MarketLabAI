import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";

const AppSettings = () => {
  return (
    <div className="max-w-2xl space-y-6 animate-fade-up">
      <div>
        <h1 className="font-display text-2xl font-bold">Settings</h1>
        <p className="text-sm text-muted-foreground mt-1">Manage your account and preferences.</p>
      </div>

      <div className="glass rounded-lg p-6 space-y-6">
        <h2 className="font-display font-semibold">Notifications</h2>
        {[
          ["Email notifications", "Receive simulation completion alerts"],
          ["Weekly digest", "Summary of simulation results"],
          ["Product updates", "New features and improvements"],
        ].map(([title, desc], i) => (
          <div key={i} className="flex items-center justify-between">
            <div>
              <Label className="text-sm font-medium">{title}</Label>
              <p className="text-xs text-muted-foreground">{desc}</p>
            </div>
            <Switch defaultChecked={i === 0} />
          </div>
        ))}
      </div>

      <div className="glass rounded-lg p-6 space-y-4">
        <h2 className="font-display font-semibold">Account</h2>
        <div className="text-sm text-muted-foreground">
          <p>Plan: <span className="text-foreground font-medium">Pro</span></p>
          <p>Email: <span className="text-foreground">user@example.com</span></p>
        </div>
        <Button variant="outline" className="border-destructive/30 text-destructive hover:bg-destructive/10">
          Delete Account
        </Button>
      </div>
    </div>
  );
};

export default AppSettings;
