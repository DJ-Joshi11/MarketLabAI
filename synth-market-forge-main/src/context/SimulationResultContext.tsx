import { createContext, useContext, useState, useCallback, useEffect, type ReactNode } from "react";

const STORAGE_KEY = "synth_market_last_simulation";

export interface SimulationResultsPayload {
  results: {
    adoptionCurve: number[];
    revenueCurve: number[];
    totalAdopters: number;
    totalRevenue: number;
  };
  config: {
    productName: string;
    populationSize: number;
    simulationMonths: number;
    price: number;
    monthlyMarketingBudget: number;
    incomeSegment: string;
    geography: string;
    primaryChannel: string;
    [key: string]: unknown;
  };
  marketConfig?: Record<string, unknown>;
  productSignals?: Record<string, number>;
  strategicSummary?: string;
}

type SimulationResultContextValue = {
  lastRun: SimulationResultsPayload | null;
  setLastRun: (payload: SimulationResultsPayload) => void;
  clearLastRun: () => void;
};

const SimulationResultContext = createContext<SimulationResultContextValue | null>(null);

function loadFromStorage(): SimulationResultsPayload | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SimulationResultsPayload;
    if (parsed?.results?.adoptionCurve && parsed?.config) return parsed;
  } catch {
    /* ignore */
  }
  return null;
}

function saveToStorage(payload: SimulationResultsPayload) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    /* ignore */
  }
}

export function SimulationResultProvider({ children }: { children: ReactNode }) {
  const [lastRun, setLastRunState] = useState<SimulationResultsPayload | null>(loadFromStorage);

  const setLastRun = useCallback((payload: SimulationResultsPayload) => {
    setLastRunState(payload);
    saveToStorage(payload);
  }, []);

  const clearLastRun = useCallback(() => {
    setLastRunState(null);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* ignore */
    }
  }, []);

  return (
    <SimulationResultContext.Provider value={{ lastRun, setLastRun, clearLastRun }}>
      {children}
    </SimulationResultContext.Provider>
  );
}

export function useSimulationResult() {
  const ctx = useContext(SimulationResultContext);
  if (!ctx) throw new Error("useSimulationResult must be used within SimulationResultProvider");
  return ctx;
}
