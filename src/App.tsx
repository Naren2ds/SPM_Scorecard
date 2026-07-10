import { useState } from "react";
import ComplianceKpiPage from "./ComplianceKpiPage";
import DotKpiPage from "./DotKpiPage";
import QualityKpiPage from "./QualityKpiPage";
import SustainabilityKpiScoringPage from "./SustainabilityKpiScoringPage";
import SummaryPage from "./SummaryPage";

type KpiTab = "summary" | "dot" | "quality" | "compliance" | "co2" | "maturity" | "eclipse";

function App() {
  const [activeKpi, setActiveKpi] = useState<KpiTab>("summary");

  return (
    <main className="app-shell">
      <nav className="kpi-tabs" aria-label="Supplier KPI calculators">
        <button
          type="button"
          className={activeKpi === "summary" ? "active" : ""}
          onClick={() => setActiveKpi("summary")}
        >
          Scoring Guide
        </button>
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
          Supplier Assessment KPI
        </button>
        <button
          type="button"
          className={activeKpi === "compliance" ? "active" : ""}
          onClick={() => setActiveKpi("compliance")}
        >
          Supplier Compliance % KPI
        </button>
        <button
          type="button"
          className={activeKpi === "co2" ? "active" : ""}
          onClick={() => setActiveKpi("co2")}
        >
          CO&#x2082; Reduction Potential
        </button>
        <button
          type="button"
          className={activeKpi === "maturity" ? "active" : ""}
          onClick={() => setActiveKpi("maturity")}
        >
          Supplier Maturity Score
        </button>
        <button
          type="button"
          className={activeKpi === "eclipse" ? "active" : ""}
          onClick={() => setActiveKpi("eclipse")}
        >
          Eclipse Score
        </button>
      </nav>

      {activeKpi === "summary" && <SummaryPage />}
      {activeKpi === "dot" && <DotKpiPage />}
      {activeKpi === "quality" && <QualityKpiPage />}
      {activeKpi === "compliance" && <ComplianceKpiPage />}
      {activeKpi === "co2" && <SustainabilityKpiScoringPage kpiKey="co2ReductionPotential" />}
      {activeKpi === "maturity" && <SustainabilityKpiScoringPage kpiKey="supplierMaturity" />}
      {activeKpi === "eclipse" && <SustainabilityKpiScoringPage kpiKey="eclipse" />}
    </main>
  );
}

export default App;
