import { useMemo, useRef, useState } from "react";
import {
  calculateSingleKpiCatSubCatRollup,
  calculateSingleKpiScores,
  calculateSingleKpiZoneRollup,
  formulaModeLabel,
  KPI_LABELS,
  validateSingleKpiConfig,
} from "./sustainabilityScoring";
import { parseSustainabilityRowsFromCsv, toCsv } from "./sustainabilityCsv";
import { SUSTAINABILITY_WORKBOOK_ROWS } from "./sustainabilityWorkbookData";
import type {
  SustainabilityApplicability,
  SustainabilityCohortLevel,
  SustainabilityFormulaMode,
  SustainabilityInputRow,
  SustainabilityKpiConfig,
  SustainabilityKpiKey,
  SustainabilityKpiPageRow,
  SustainabilityKpiPageRollupRow,
  SustainabilityScoreStatus,
} from "./sustainabilityTypes";

// ---------------------------------------------------------------------------
// Display helpers
// ---------------------------------------------------------------------------

const numericRaw = (value: number | null, digits = 2) =>
  value === null || !Number.isFinite(value) ? "-" : value.toFixed(digits);

const percentDisplay = (value: number | null, digits = 2) =>
  value === null || !Number.isFinite(value) ? "-" : `${(value * 100).toFixed(digits)}%`;

const scoreDisplay = (value: number | null, digits = 2) =>
  value === null || !Number.isFinite(value) ? "-" : value.toFixed(digits);

const formatRank = (value: number | null) =>
  value === null || !Number.isFinite(value)
    ? "-"
    : Number.isInteger(value)
      ? String(value)
      : value.toFixed(1);

const displayText = (value: string, fallback: string) => value.trim() || fallback;

// ---------------------------------------------------------------------------
// Status styling (reused across all three KPI pages)
// ---------------------------------------------------------------------------

const statusClass = (status: SustainabilityScoreStatus) => {
  switch (status) {
    case "Valid":
      return "status-valid";
    case "Zero Score":
      return "status-floor";
    case "Invalid Data":
      return "status-invalid";
    case "Single Observation":
    case "No Variance":
      return "status-note";
    default:
      return "status-na";
  }
};

const rowClass = (status: SustainabilityScoreStatus) => {
  if (status === "Invalid Data") return "invalid-row";
  if (status === "Not Applicable" || status === "Missing Data") return "not-applicable-row";
  return "";
};

// ---------------------------------------------------------------------------
// KPI-specific meta-data
// ---------------------------------------------------------------------------

interface KpiPageMeta {
  title: string;
  eyebrow: string;
  definition?: string;
  inputValueKey: keyof SustainabilityInputRow;
  inputApplicabilityKey: keyof SustainabilityInputRow;
  inputFieldLabel: string;
  inputPlaceholder: string;
  sourceNote: string;
  isCo2: boolean;
  defaultConfig: SustainabilityKpiConfig;
  floorTargetNote: string;
  whyNote: string;
}

const KPI_PAGE_META: Record<SustainabilityKpiKey, KpiPageMeta> = {
  co2ReductionPotential: {
    title: "CO\u2082 Reduction Potential KPI Scoring",
    eyebrow: "Sustainability KPI",
    inputValueKey: "co2ReductionPotential",
    inputApplicabilityKey: "co2Applicability",
    inputFieldLabel: "CO\u2082 Reduction Potential",
    inputPlaceholder: "\u2265 0 (tCO\u2082e)",
    sourceNote:
      "Source field: emissions_tco2e_2024 \u2192 displayed as CO\u2082 Reduction Potential. Higher is better.",
    isCo2: true,
    defaultConfig: {
      maxScore: 10,
      criticalFloor: 0,
      target: 500,
      formulaMode: "softStretch",
      cohortLevel: "Global",
    },
    floorTargetNote:
      "CO\u2082 Reduction Potential is an absolute value (tCO\u2082e). Target is the reduction amount that earns full attainment.",
    whyNote:
      "The source field emissions_tco2e_2024 represents committed carbon reduction potential. Higher is better — not lower. Do not invert or treat as emissions-to-minimise.",
  },
  supplierMaturity: {
    title: "Supplier Maturity Score KPI Scoring",
    eyebrow: "Sustainability KPI",
    inputValueKey: "supplierMaturityScore",
    inputApplicabilityKey: "supplierMaturityApplicability",
    inputFieldLabel: "Supplier Maturity Score",
    inputPlaceholder: "0\u2013100 or 0.00\u20131.00",
    sourceNote:
      "Source field: supplier_maturity_score_2025. Values 0\u20131 are treated as decimals and multiplied by 100.",
    isCo2: false,
    defaultConfig: {
      maxScore: 10,
      criticalFloor: 40,
      target: 80,
      formulaMode: "softStretch",
      cohortLevel: "Global",
    },
    floorTargetNote:
      "Supplier Maturity Score is on a 0\u2013100 scale. Critical Floor and Target use the same scale.",
    whyNote:
      "Supplier Maturity Score measures how mature a supplier\u2019s sustainability practices are. Higher is better.",
  },
  eclipse: {
    title: "Eclipse Score KPI Scoring",
    eyebrow: "Sustainability Pillar",
    definition:
      "The Eclipse Score is the supplier\u2019s final sustainability performance index. It combines the three pillars (raw CA Score, raw Engagement Score, and raw Reporting Score). Displayed format in the table: 0.0%.",
    inputValueKey: "eclipseScore",
    inputApplicabilityKey: "eclipseApplicability",
    inputFieldLabel: "Eclipse Score",
    inputPlaceholder: "0\u2013100 or 0.00\u20131.00",
    sourceNote:
      "Source field: eclipse_score_2025. Values 0\u20131 are treated as decimals and multiplied by 100.",
    isCo2: false,
    defaultConfig: {
      maxScore: 5,
      criticalFloor: 50,
      target: 80,
      formulaMode: "softStretch",
      cohortLevel: "Global",
    },
    floorTargetNote:
      "Eclipse Score is on a 0\u2013100 scale. Critical Floor and Target use the same scale.",
    whyNote:
      "Eclipse Score reflects the supplier\u2019s environmental and sustainability performance. Higher is better.",
  },
};

// ---------------------------------------------------------------------------
// Shared sample data (all three pages read from the same row structure)
// ---------------------------------------------------------------------------

const emptyRow = (id: string): SustainabilityInputRow => ({
  id,
  supplierName: "",
  category: "",
  subCategory: "",
  zone: "",
  co2ReductionPotential: "",
  supplierMaturityScore: "",
  eclipseScore: "",
  co2Applicability: "Applicable",
  supplierMaturityApplicability: "Applicable",
  eclipseApplicability: "Applicable",
});

const sr = (
  id: string,
  supplierName: string,
  category: string,
  subCategory: string,
  zone: string,
  co2: string,
  maturity: string,
  eclipse: string,
): SustainabilityInputRow => ({
  ...emptyRow(id),
  supplierName,
  category,
  subCategory,
  zone,
  co2ReductionPotential: co2,
  supplierMaturityScore: maturity,
  eclipseScore: eclipse,
});

const mixedPerformanceSample = (): SustainabilityInputRow[] => [
  sr("abc-a", "Supplier A", "Packaging", "Glass", "Europe", "1200", "90", "85"),
  sr("abc-b", "Supplier B", "Packaging", "Glass", "Europe", "1500", "35", "40"),
  sr("abc-c", "Supplier C", "Raw Materials", "Malt", "Europe", "100", "95", "90"),
];

const weakCohortSample = (): SustainabilityInputRow[] => [
  sr("d-d", "Supplier D", "Ingredients", "Hops", "Americas", "0", "30", "35"),
  sr("d-e", "Supplier E", "Ingredients", "Hops", "Americas", "10", "35", "40"),
  sr("d-f", "Supplier F", "Ingredients", "Hops", "Americas", "20", "38", "42"),
];

const missingVsZeroSample = (): SustainabilityInputRow[] => [
  sr("e-ctrl", "Supplier Control", "Packaging", "Cans", "Europe", "800", "75", "72"),
  sr("e-g", "Supplier G (Missing)", "Packaging", "Cans", "Europe", "", "80", "75"),
  sr("e-h", "Supplier H (Zero CO\u2082)", "Packaging", "Cans", "Europe", "0", "80", "75"),
];

const noVarianceSample = (): SustainabilityInputRow[] => [
  sr("f-i", "Supplier I", "Packaging", "Glass", "Europe", "500", "80", "80"),
  sr("f-j", "Supplier J", "Packaging", "Glass", "Europe", "500", "80", "80"),
];

const allScenariosSample = (): SustainabilityInputRow[] => [
  ...mixedPerformanceSample(),
  ...weakCohortSample(),
  ...missingVsZeroSample(),
  ...noVarianceSample(),
];

// ---------------------------------------------------------------------------
// Cohort level options
// ---------------------------------------------------------------------------

const COHORT_OPTIONS: SustainabilityCohortLevel[] = [
  "Global",
  "Category",
  "Sub-category",
  "Category + Sub-category",
  "Zone",
  "Category + Zone",
];

// ---------------------------------------------------------------------------
// Results table sub-components
// ---------------------------------------------------------------------------

function SupplierResultsTable({ rows }: { rows: SustainabilityKpiPageRow[] }) {
  return (
    <div className="table-frame">
      <table className="data-table results-table sust-single-results-table">
        <thead>
          <tr>
            <th>Supplier</th>
            <th>Category</th>
            <th>Sub-category</th>
            <th>Zone</th>
            <th>Raw Value</th>
            <th>Rank</th>
            <th>Percentile %</th>
            <th>Critical Floor</th>
            <th>Target</th>
            <th>Attainment</th>
            <th>Formula Mode</th>
            <th>Max Score</th>
            <th>Earned Score</th>
            <th>Score %</th>
            <th>Status</th>
            <th>Explanation</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className={rowClass(row.status)}>
              <td>{displayText(row.supplier, "Unassigned")}</td>
              <td>{displayText(row.category, "Unassigned")}</td>
              <td>{displayText(row.subCategory, "Unassigned")}</td>
              <td>{displayText(row.zone, "Unassigned")}</td>
              <td>{numericRaw(row.normalizedValue)}</td>
              <td>{formatRank(row.rankDescending)}</td>
              <td>{percentDisplay(row.percentile)}</td>
              <td>{numericRaw(row.criticalFloor)}</td>
              <td>{numericRaw(row.target)}</td>
              <td>{scoreDisplay(row.attainmentFactor, 4)}</td>
              <td>{formulaModeLabel(row.formulaMode)}</td>
              <td>{numericRaw(row.maxScore)}</td>
              <td>{numericRaw(row.earnedScore)}</td>
              <td>{percentDisplay(row.scorePercent)}</td>
              <td>
                <span className={`status-pill ${statusClass(row.status)}`}>{row.status}</span>
              </td>
              <td className="explanation-cell">{row.explanation}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function RollupResultsTable({
  rows,
  groupLabel,
  isCo2,
}: {
  rows: SustainabilityKpiPageRollupRow[];
  groupLabel: string;
  isCo2: boolean;
}) {
  return (
    <div className="table-frame">
      <table className="data-table results-table sust-single-results-table">
        <thead>
          <tr>
            <th>{groupLabel}</th>
            <th>Suppliers</th>
            {isCo2 && <th>CO\u2082 Total</th>}
            <th>{isCo2 ? "CO\u2082 Average (used for scoring)" : "Average (used for scoring)"}</th>
            <th>Rank</th>
            <th>Percentile %</th>
            <th>Critical Floor</th>
            <th>Target</th>
            <th>Attainment</th>
            <th>Max Score</th>
            <th>Earned Score</th>
            <th>Score %</th>
            <th>Status</th>
            <th>Aggregation Note</th>
            <th>Explanation</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className={rowClass(row.status)}>
              <td>{row.label}</td>
              <td>{row.contributingSuppliers}</td>
              {isCo2 && <td>{numericRaw(row.kpiTotal)}</td>}
              <td>{numericRaw(row.kpiAverage)}</td>
              <td>{formatRank(row.rankDescending)}</td>
              <td>{percentDisplay(row.percentile)}</td>
              <td>{numericRaw(row.criticalFloor)}</td>
              <td>{numericRaw(row.target)}</td>
              <td>{scoreDisplay(row.attainmentFactor, 4)}</td>
              <td>{numericRaw(row.maxScore)}</td>
              <td>{numericRaw(row.earnedScore)}</td>
              <td>{percentDisplay(row.scorePercent)}</td>
              <td>
                <span className={`status-pill ${statusClass(row.status)}`}>{row.status}</span>
              </td>
              <td className="explanation-cell">{row.aggregationStatus}</td>
              <td className="explanation-cell">{row.explanation}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Export helpers
// ---------------------------------------------------------------------------

const supplierExportRows = (rows: SustainabilityKpiPageRow[], kpiLabel: string) => [
  [
    "Supplier",
    "Category",
    "Sub-category",
    "Zone",
    `${kpiLabel} Raw Value`,
    "Rank",
    "Percentile %",
    "Critical Floor",
    "Target",
    "Attainment",
    "Formula Mode",
    "Max Score",
    "Earned Score",
    "Score %",
    "Status",
    "Explanation",
  ],
  ...rows.map((row) => [
    row.supplier,
    row.category,
    row.subCategory,
    row.zone,
    numericRaw(row.normalizedValue),
    formatRank(row.rankDescending),
    percentDisplay(row.percentile),
    numericRaw(row.criticalFloor),
    numericRaw(row.target),
    scoreDisplay(row.attainmentFactor, 4),
    formulaModeLabel(row.formulaMode),
    numericRaw(row.maxScore),
    numericRaw(row.earnedScore),
    percentDisplay(row.scorePercent),
    row.status,
    row.explanation,
  ]),
];

const rollupExportRows = (
  rows: SustainabilityKpiPageRollupRow[],
  groupLabel: string,
  kpiLabel: string,
  isCo2: boolean,
) => [
  [
    groupLabel,
    "Contributing Suppliers",
    ...(isCo2 ? [`${kpiLabel} Total`, `${kpiLabel} Average`] : [`${kpiLabel} Average`]),
    "Rank",
    "Percentile %",
    "Critical Floor",
    "Target",
    "Attainment",
    "Max Score",
    "Earned Score",
    "Score %",
    "Status",
    "Aggregation Note",
    "Explanation",
  ],
  ...rows.map((row) => [
    row.label,
    row.contributingSuppliers,
    ...(isCo2 ? [numericRaw(row.kpiTotal), numericRaw(row.kpiAverage)] : [numericRaw(row.kpiAverage)]),
    formatRank(row.rankDescending),
    percentDisplay(row.percentile),
    numericRaw(row.criticalFloor),
    numericRaw(row.target),
    scoreDisplay(row.attainmentFactor, 4),
    numericRaw(row.maxScore),
    numericRaw(row.earnedScore),
    percentDisplay(row.scorePercent),
    row.status,
    row.aggregationStatus,
    row.explanation,
  ]),
];

// ---------------------------------------------------------------------------
// Quartile helper
// ---------------------------------------------------------------------------

function computeQuartile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  if (sorted.length === 1) return sorted[0];
  const pos = q * (sorted.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

// ---------------------------------------------------------------------------
// Main generic component
// ---------------------------------------------------------------------------

function SustainabilityKpiScoringPage({ kpiKey }: { kpiKey: SustainabilityKpiKey }) {
  const meta = KPI_PAGE_META[kpiKey];
  const kpiLabel = KPI_LABELS[kpiKey];

  const [rows, setRows] = useState<SustainabilityInputRow[]>(SUSTAINABILITY_WORKBOOK_ROWS);
  const [config, setConfig] = useState<SustainabilityKpiConfig>(meta.defaultConfig);
  const [uploadMessage, setUploadMessage] = useState("");
  const [quartileNote, setQuartileNote] = useState("");
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const configErrors = useMemo(() => validateSingleKpiConfig(config), [config]);
  const configIsValid = configErrors.length === 0;

  const supplierScores = useMemo(
    () => (configIsValid ? calculateSingleKpiScores(rows, kpiKey, config) : []),
    [rows, kpiKey, config, configIsValid],
  );

  const catSubCatRollup = useMemo(
    () => (configIsValid ? calculateSingleKpiCatSubCatRollup(rows, kpiKey, config) : []),
    [rows, kpiKey, config, configIsValid],
  );

  const zoneRollup = useMemo(
    () => (configIsValid ? calculateSingleKpiZoneRollup(rows, kpiKey, config) : []),
    [rows, kpiKey, config, configIsValid],
  );

  // --- Row editing ---
  const updateRow = (
    id: string,
    field: keyof SustainabilityInputRow,
    value: SustainabilityInputRow[keyof SustainabilityInputRow],
  ) =>
    setRows((current) =>
      current.map((row) => (row.id === id ? { ...row, [field]: value } : row)),
    );

  const addRow = () =>
    setRows((current) => [
      ...current,
      emptyRow(`sust-manual-${kpiKey}-${Date.now()}`),
    ]);

  const removeRow = (id: string) =>
    setRows((current) => current.filter((row) => row.id !== id));

  // --- Quartile auto-fill (CO2 only) ---
  const applyQuartiles = () => {
    const values = rows
      .filter((r) => r.co2Applicability === "Applicable")
      .map((r) => Number(r.co2ReductionPotential))
      .filter((v) => Number.isFinite(v) && v >= 0)
      .sort((a, b) => a - b);
    if (values.length < 2) {
      setQuartileNote("Not enough valid values to compute quartiles (need ≥ 2).");
      return;
    }
    const q1 = Math.round(computeQuartile(values, 0.25) * 100) / 100;
    const q3 = Math.round(computeQuartile(values, 0.75) * 100) / 100;
    setConfig((prev) => ({ ...prev, criticalFloor: q1, target: q3 }));
    setQuartileNote(
      `Quartiles from ${values.length} applicable rows — Q1 (25th percentile): ${q1.toLocaleString()}, Q3 (75th percentile): ${q3.toLocaleString()}.`,
    );
  };

  // --- Config editing ---
  const updateNumericConfig = (
    field: "maxScore" | "criticalFloor" | "target",
    value: string,
  ) =>
    setConfig((prev) => ({
      ...prev,
      [field]: value === "" ? Number.NaN : Number(value),
    }));

  // --- CSV upload ---
  const handleCsvUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const parsed = parseSustainabilityRowsFromCsv(text);
    if (parsed.length === 0) {
      setUploadMessage("No sustainability rows found in the CSV.");
      return;
    }
    setRows(parsed);
    setUploadMessage(`${parsed.length} rows loaded from ${file.name}.`);
    event.target.value = "";
  };

  // --- Export ---
  const exportResults = () => {
    const csv = toCsv([
      [`${kpiLabel} KPI Scoring Results`],
      [],
      ["Config Values Used"],
      ["KPI", "Max Score", "Critical Floor", "Target", "Formula Mode", "Cohort Level"],
      [
        kpiLabel,
        config.maxScore,
        config.criticalFloor,
        config.target,
        formulaModeLabel(config.formulaMode),
        config.cohortLevel,
      ],
      [],
      ["Assumptions"],
      [meta.sourceNote],
      ["Percentile = (N - Rank) / (N - 1). Rank 1 = best supplier = 100th percentile."],
      ["Attainment = (Value - Critical Floor) / (Target - Critical Floor), capped 0-1."],
      [],
      ["Supplier Level Results"],
      ...supplierExportRows(supplierScores, kpiLabel),
      [],
      ["Category / Sub-category Rollup"],
      ...rollupExportRows(catSubCatRollup, "Category / Sub-category", kpiLabel, meta.isCo2),
      [],
      ["Zone Rollup"],
      ...rollupExportRows(zoneRollup, "Zone", kpiLabel, meta.isCo2),
    ]);

    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${kpiKey}-kpi-scoring-results.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  return (
    <>
      {/* Top bar */}
      <section className="top-bar">
        <div className="top-bar-main">
          <div className="top-bar-left">
            <p className="eyebrow">{meta.eyebrow}</p>
            <h1>{meta.title}</h1>
          </div>
          <div className="top-bar-right">
            <div className="header-actions">
            <button type="button" onClick={() => setRows(SUSTAINABILITY_WORKBOOK_ROWS)}>
              Load Sustainability_KPI_v1
            </button>
            <button type="button" onClick={() => setRows(allScenariosSample())}>
              All Scenarios (A&ndash;J)
            </button>
            <button type="button" onClick={() => setRows(mixedPerformanceSample())}>
              Mixed (A&ndash;C)
            </button>
            <button type="button" onClick={() => setRows(weakCohortSample())}>
              Weak Cohort (D&ndash;F)
            </button>
            <button type="button" onClick={() => setRows(missingVsZeroSample())}>
              Missing vs Zero (G&ndash;H)
            </button>
            <button type="button" onClick={() => setRows(noVarianceSample())}>
              No Variance (I&ndash;J)
            </button>
            <button type="button" onClick={exportResults} disabled={!configIsValid}>
              Export Results
            </button>
            </div>
          </div>
        </div>
        {meta.definition && (
          <p className="kpi-definition">{meta.definition}</p>
        )}
      </section>

      {/* Config + Input grid */}
      <section className="workspace-grid">
        {/* Config panel */}
        <aside className="config-panel">
          <h2>Configuration</h2>
          <label>
            <span>Max Score</span>
            <input
              type="number"
              min="0"
              step="0.5"
              value={Number.isFinite(config.maxScore) ? config.maxScore : ""}
              onChange={(e) => updateNumericConfig("maxScore", e.target.value)}
            />
          </label>
          <label>
            <span>Critical Floor{meta.isCo2 ? "" : " (0\u2013100)"}</span>
            <input
              type="number"
              min="0"
              step={meta.isCo2 ? "10" : "1"}
              value={Number.isFinite(config.criticalFloor) ? config.criticalFloor : ""}
              onChange={(e) => updateNumericConfig("criticalFloor", e.target.value)}
            />
          </label>
          <label>
            <span>Target{meta.isCo2 ? "" : " (0\u2013100)"}</span>
            <input
              type="number"
              min="0"
              step={meta.isCo2 ? "10" : "1"}
              placeholder={meta.isCo2 ? "e.g. 500" : "e.g. 80"}
              value={Number.isFinite(config.target) ? config.target : ""}
              onChange={(e) => updateNumericConfig("target", e.target.value)}
            />
          </label>
          <label>
            <span>Formula Mode</span>
            <select
              value={config.formulaMode}
              onChange={(e) =>
                setConfig((prev) => ({
                  ...prev,
                  formulaMode: e.target.value as SustainabilityFormulaMode,
                }))
              }
            >
              <option value="softStretch">Softer Percentile Stretch</option>
              <option value="strict">Strict Percentile &times; Attainment</option>
            </select>
          </label>
          <label>
            <span>Percentile Cohort Level</span>
            <select
              value={config.cohortLevel}
              onChange={(e) =>
                setConfig((prev) => ({
                  ...prev,
                  cohortLevel: e.target.value as SustainabilityCohortLevel,
                }))
              }
            >
              {COHORT_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </label>
          {meta.isCo2 && (
            <div className="quartile-block">
              <button type="button" className="quartile-btn" onClick={applyQuartiles}>
                Set from Data (Q1 / Q3)
              </button>
              {quartileNote && (
                <p className="quartile-note">{quartileNote}</p>
              )}
            </div>
          )}
          <div className="formula-callout compact-callout">
            <p>{meta.floorTargetNote}</p>
            <p>Higher values are better. Rank 1 = best supplier = 100th percentile.</p>
          </div>
          {configErrors.length > 0 && (
            <div className="validation-box">
              {configErrors.map((error) => (
                <p key={error}>{error}</p>
              ))}
            </div>
          )}
        </aside>

        {/* Input panel */}
        <section className="input-panel">
          <div className="panel-heading">
            <div>
              <h2>Data Input</h2>
              <p className="supporting">{meta.sourceNote}</p>
              <p className="supporting">
                Loaded by default: <strong>Sustainability_KPI_v1.xlsx</strong> — 100 supplier rows.
                Use &ldquo;Load Sustainability_KPI_v1&rdquo; to reset to workbook data,
                or upload a CSV / edit rows manually.
              </p>
              {uploadMessage && <p className="supporting">{uploadMessage}</p>}
            </div>
            <div className="table-actions">
              <button type="button" onClick={addRow}>
                Add Row
              </button>
              <button type="button" onClick={() => fileInputRef.current?.click()}>
                Upload CSV
              </button>
              <input
                ref={fileInputRef}
                className="visually-hidden"
                type="file"
                accept=".csv,text/csv"
                onChange={handleCsvUpload}
              />
            </div>
          </div>

          <div className="table-frame input-table-frame">
            <table className="data-table input-table">
              <thead>
                <tr>
                  <th style={{ minWidth: "180px" }}>Supplier</th>
                  <th style={{ minWidth: "130px" }}>Category</th>
                  <th style={{ minWidth: "130px" }}>Sub-category</th>
                  <th style={{ minWidth: "110px" }}>Zone</th>
                  <th style={{ minWidth: "200px" }}>{meta.inputFieldLabel}</th>
                  <th style={{ minWidth: "160px" }}>Applicability</th>
                  <th className="row-action">Action</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <input
                        type="text"
                        value={row.supplierName}
                        onChange={(e) => updateRow(row.id, "supplierName", e.target.value)}
                      />
                    </td>
                    <td>
                      <input
                        type="text"
                        value={row.category}
                        onChange={(e) => updateRow(row.id, "category", e.target.value)}
                      />
                    </td>
                    <td>
                      <input
                        type="text"
                        value={row.subCategory}
                        onChange={(e) => updateRow(row.id, "subCategory", e.target.value)}
                      />
                    </td>
                    <td>
                      <input
                        type="text"
                        value={row.zone}
                        onChange={(e) => updateRow(row.id, "zone", e.target.value)}
                      />
                    </td>
                    <td>
                      <input
                        type="text"
                        placeholder={meta.inputPlaceholder}
                        value={String(row[meta.inputValueKey])}
                        onChange={(e) =>
                          updateRow(row.id, meta.inputValueKey, e.target.value)
                        }
                      />
                    </td>
                    <td>
                      <select
                        value={String(row[meta.inputApplicabilityKey])}
                        onChange={(e) =>
                          updateRow(
                            row.id,
                            meta.inputApplicabilityKey,
                            e.target.value as SustainabilityApplicability,
                          )
                        }
                      >
                        <option value="Applicable">Applicable</option>
                        <option value="Not Applicable">Not Applicable</option>
                      </select>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="ghost-button"
                        onClick={() => removeRow(row.id)}
                        disabled={rows.length === 1}
                      >
                        Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </section>

      {/* Formula explanation */}
      <details className="formula-panel collapsible-section" open>
        <summary>How {kpiLabel} Earned Score Is Calculated</summary>
        <div className="formula-ribbon">
          <div>
            <span>1. Normalize Value</span>
            <strong>
              {meta.isCo2
                ? "Absolute value \u2265 0 (tCO\u2082e). No inversion. Higher is better."
                : "0\u20131 decimal \u00d7 100. 1\u2013100 used as-is. Outside 0\u2013100 = Invalid Data. Higher is better."}
            </strong>
          </div>
          <div>
            <span>2. Percentile (Descending)</span>
            <strong>Percentile = (N &minus; Rank) / (N &minus; 1). Rank 1 = best = 100th percentile.</strong>
          </div>
          <div>
            <span>3. Attainment Factor</span>
            <strong>
              (Value &minus; Critical Floor) / (Target &minus; Critical Floor), capped 0&ndash;1.
            </strong>
          </div>
          <div>
            <span>4. Softer Stretch (default)</span>
            <strong>Max Score &times; Attainment &times; (70% + 30% &times; Percentile)</strong>
          </div>
          <div>
            <span>5. Strict Mode</span>
            <strong>Max Score &times; Percentile &times; Attainment</strong>
          </div>
          <div>
            <span>6. Current Formula</span>
            <strong>
              {config.formulaMode === "softStretch"
                ? `${Number.isFinite(config.maxScore) ? config.maxScore.toFixed(2) : "?"} \u00d7 Attainment \u00d7 (70% + 30% \u00d7 Percentile)`
                : `${Number.isFinite(config.maxScore) ? config.maxScore.toFixed(2) : "?"} \u00d7 Percentile \u00d7 Attainment`}
            </strong>
          </div>
        </div>
        <div className="formula-callout">
          <strong>Selected formula:</strong>{" "}
          {config.formulaMode === "softStretch"
            ? `Softer Percentile Stretch \u2014 Earned Score = Max Score \u00d7 Attainment \u00d7 (70% + 30% \u00d7 Percentile)`
            : `Strict Percentile \u00d7 Attainment \u2014 Earned Score = Max Score \u00d7 Percentile \u00d7 Attainment`}
        </div>
        {meta.isCo2 && (
          <div className="formula-callout" style={{ marginTop: "8px" }}>
            <strong>Important:</strong> The source field{" "}
            <code>emissions_tco2e_2024</code> is labelled{" "}
            <strong>CO&#x2082; Reduction Potential</strong> because it represents committed
            carbon reduction. <strong>Higher values are better.</strong> This field is not
            treated as emissions to minimise.
          </div>
        )}
        <details className="formula-details">
          <summary>Show step-by-step explanation</summary>
          <ul>
            <li>
              <strong>Step 1 &mdash; Read value.</strong>{" "}
              {meta.isCo2
                ? "CO\u2082 Reduction Potential is an absolute tCO\u2082e value. Must be \u2265 0."
                : "Maturity/Eclipse is a 0\u2013100 score. Inputs 0\u20131 are multiplied by 100."}
            </li>
            <li>
              <strong>Step 2 &mdash; Rank descending.</strong> Highest value = Rank 1 = 100th
              percentile.
            </li>
            <li>
              <strong>Step 3 &mdash; Percentile.</strong> Percentile = (N &minus; Rank) / (N
              &minus; 1). Single observation: 100%. No variance: 100% if &ge; Target, 50%
              otherwise.
            </li>
            <li>
              <strong>Step 4 &mdash; Attainment.</strong> (Value &minus; Critical Floor) /
              (Target &minus; Critical Floor), capped 0&ndash;1.
            </li>
            <li>
              <strong>Step 5 &mdash; Earned Score.</strong> Softer Stretch: Max &times;
              Attainment &times; (0.7 + 0.3 &times; Percentile). Strict: Max &times;
              Percentile &times; Attainment.
            </li>
          </ul>
        </details>
      </details>

      {/* Why this method */}
      <details className="formula-panel collapsible-section" open>
        <summary>Why This Method Is Needed</summary>
        <ol>
          <li>
            <strong>Both absolute and relative performance matter.</strong> A supplier is
            compared against peers, but weak absolute performance must not be over-rewarded.
          </li>
          <li>
            <strong>{meta.whyNote}</strong>
          </li>
          <li>
            <strong>Percentile differentiates suppliers.</strong> A supplier with a higher{" "}
            {kpiLabel} ranks above a supplier with a lower value.
          </li>
          <li>
            <strong>Attainment protects business expectations.</strong> A supplier that is
            best in a weak group does not get a strong score if it is still below the target.
          </li>
          <li>
            <strong>Missing data is not the same as zero score.</strong> A blank value is
            Missing Data. A real zero value is valid performance data.
          </li>
          <li>
            <strong>The calculation is fully traceable.</strong> Every score traces back to
            raw value, percentile, attainment, max score, and earned score.
          </li>
        </ol>
      </details>

      {/* Results */}
      <section className="results-panel">
        <h2>Calculation Hierarchy</h2>
        {!configIsValid ? (
          <div className="empty-state">
            Fix the configuration errors above to calculate scores.
          </div>
        ) : (
          <div className="calculation-stack">
            <details className="calculation-section" open>
              <summary className="calculation-heading level-summary">
                <span className="level-badge">1</span>
                <h3>Supplier Level Calculation</h3>
              </summary>
              <SupplierResultsTable rows={supplierScores} />
            </details>

            <details className="calculation-section" open>
              <summary className="calculation-heading level-summary">
                <span className="level-badge">2</span>
                <h3>Category / Sub-category Rollup</h3>
              </summary>
              <div className="rollup-comment" role="note">
                <strong>Aggregation comment</strong>
                <p>
                  Suppliers are grouped by Category and Sub-category.{" "}
                  {meta.isCo2
                    ? "CO\u2082 Reduction Potential: total and average are shown; average is used for ranking."
                    : "Average value is used for ranking among groups."}
                  {" "}Percentile is calculated across all Category / Sub-category groups.
                </p>
              </div>
              <RollupResultsTable
                rows={catSubCatRollup}
                groupLabel="Category / Sub-category"
                isCo2={meta.isCo2}
              />
            </details>

            <details className="calculation-section" open>
              <summary className="calculation-heading level-summary">
                <span className="level-badge">3</span>
                <h3>Zone Rollup</h3>
              </summary>
              <div className="rollup-comment" role="note">
                <strong>Aggregation comment</strong>
                <p>
                  Suppliers are grouped by Zone.{" "}
                  {meta.isCo2
                    ? "CO\u2082 total and average are both shown; average is used for ranking."
                    : "Average value is used for ranking among zones."}
                  {" "}Percentile is calculated across all Zone groups.
                </p>
              </div>
              <RollupResultsTable
                rows={zoneRollup}
                groupLabel="Zone"
                isCo2={meta.isCo2}
              />
            </details>
          </div>
        )}
      </section>

      {/* Edge cases */}
      <details className="formula-panel collapsible-section">
        <summary>Edge-Case Scenario Examples</summary>
        <ol>
          <li>
            <strong>Mixed Performance (A&ndash;C):</strong> Supplier A is strong, Supplier B
            has{" "}
            {meta.isCo2 ? "high CO\u2082 reduction" : "high " + kpiLabel} but Supplier C
            differs in another dimension. Load this dataset to see relative percentile
            scoring.
          </li>
          <li>
            <strong>Weak Cohort (D&ndash;F):</strong> Supplier F is highest in the cohort
            but all three suppliers are far below target. Attainment ensures F does not
            receive a strong score just because D and E are weaker.
          </li>
          <li>
            <strong>Missing vs Zero (G&ndash;H):</strong>{" "}
            {meta.isCo2
              ? "Supplier G has a blank CO\u2082 field (Missing Data) and Supplier H has CO\u2082 = 0 (valid zero, scored with zero attainment). They are not treated the same."
              : "Supplier G has a blank value (Missing Data) and Supplier H has a low but valid value. They are not treated the same."}
          </li>
          <li>
            <strong>No Variance (I&ndash;J):</strong> Both suppliers have identical values.
            No Variance is flagged. If values meet the target the percentile fallback is
            100%, otherwise 50%.
          </li>
        </ol>
      </details>
    </>
  );
}

export default SustainabilityKpiScoringPage;
