import { useState } from "react";
import ComplianceKpiPage from "./ComplianceKpiPage";
import DotKpiPage from "./DotKpiPage";
import QualityKpiPage from "./QualityKpiPage";

type KpiTab = "dot" | "quality" | "compliance";

function App() {
  const [activeKpi, setActiveKpi] = useState<KpiTab>("dot");

  return (
    <main className="app-shell">
      <nav className="kpi-tabs" aria-label="Supplier KPI calculators">
        <button
          type="button"
          className={activeKpi === "dot" ? "active" : ""}
          onClick={() => setActiveKpi("dot")}
        >
          DOT KPI
        </button>
        <button
          type="button"
          className={activeKpi === "quality" ? "active" : ""}
          onClick={() => setActiveKpi("quality")}
        >
          Quality KPI
        </button>
        <button
          type="button"
          className={activeKpi === "compliance" ? "active" : ""}
          onClick={() => setActiveKpi("compliance")}
        >
          Supplier Compliance % Scoring
        </button>
      </nav>

      {activeKpi === "dot" && <DotKpiPage />}
      {activeKpi === "quality" && <QualityKpiPage />}
      {activeKpi === "compliance" && <ComplianceKpiPage />}
    </main>
  );
}

export default App;
