import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { SimulationResultProvider } from "@/context/SimulationResultContext";
import Index from "./pages/Index";
import NotFound from "./pages/NotFound";
import DashboardLayout from "./components/layout/DashboardLayout";
import Dashboard from "./pages/Dashboard";
import CreateSimulation from "./pages/CreateSimulation";
import SimulationResults from "./pages/SimulationResults";
import ScenarioComparison from "./pages/ScenarioComparison";
import MarketAnalytics from "./pages/MarketAnalytics";
import PersonaExplorer from "./pages/PersonaExplorer";
import Reports from "./pages/Reports";
import AppSettings from "./pages/AppSettings";

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <SimulationResultProvider>
        <Routes>
          <Route path="/" element={<Index />} />
          <Route element={<DashboardLayout />}>
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/create-simulation" element={<CreateSimulation />} />
            <Route path="/results" element={<SimulationResults />} />
            <Route path="/scenarios" element={<ScenarioComparison />} />
            <Route path="/analytics" element={<MarketAnalytics />} />
            <Route path="/personas" element={<PersonaExplorer />} />
            <Route path="/reports" element={<Reports />} />
            <Route path="/settings" element={<AppSettings />} />
          </Route>
          <Route path="*" element={<NotFound />} />
        </Routes>
        </SimulationResultProvider>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
