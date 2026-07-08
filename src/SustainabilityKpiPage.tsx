import { useMemo, useRef, useState } from "react";
import {
  calculateCategorySubCategoryRollup,
  calculateSustainabilityScores,
  calculateZoneRollup,
  formulaModeLabel,
  KPI_LABELS,
  validateSustainabilityConfig,
} from "./sustainabilityScoring";
import { parseSustainabilityRowsFromCsv, toCsv } from "./sustainabilityCsv";
import type {
  SustainabilityConfig,
  SustainabilityCohortLevel,
  SustainabilityFormulaMode,
  SustainabilityInputRow,
  SustainabilityKpiKey,
  SustainabilityKpiScore,
  SustainabilityRollupRow,
  SustainabilityScoreStatus,
  SustainabilityScoredRow,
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
// Status styling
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
// Inline KPI score cells for results table
// ---------------------------------------------------------------------------

const KpiCells = ({
  score,
  co2Mode,
}: {
  score: SustainabilityKpiScore;
  co2Mode?: boolean;
}) => (
  <>
    <td>{co2Mode ? numericRaw(score.rawValue, 2) : scoreDisplay(score.rawValue, 2)}</td>
    <td>{formatRank(score.rankDescending)}</td>
    <td>{percentDisplay(score.percentile)}</td>
    <td>{scoreDisplay(score.attainmentFactor, 4)}</td>
    <td>{scoreDisplay(score.earnedScore)}</td>
    <td>
      <span className={`status-pill ${statusClass(score.status)}`}>{score.status}</span>
    </td>
  </>
);

// ---------------------------------------------------------------------------
// Default config
// ---------------------------------------------------------------------------

const DEFAULT_CONFIG: SustainabilityConfig = {
  co2ReductionPotential: {
    maxScore: 10,
    criticalFloor: 0,
    target: 500,
    formulaMode: "softStretch",
    cohortLevel: "Global",
  },
  supplierMaturity: {
    maxScore: 10,
    criticalFloor: 40,
    target: 80,
    formulaMode: "softStretch",
    cohortLevel: "Global",
  },
  eclipse: {
    maxScore: 5,
    criticalFloor: 50,
    target: 80,
    formulaMode: "softStretch",
    cohortLevel: "Global",
  },
};

// ---------------------------------------------------------------------------
// Empty row factory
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

const sustainabilityRow = (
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

// ---------------------------------------------------------------------------
// Sample datasets
// ---------------------------------------------------------------------------

// Scenarios A–C: mixed performance (diverse suppliers to compare)
const mixedPerformanceSample = (): SustainabilityInputRow[] => [
  sustainabilityRow("abc-a", "Supplier A", "Packaging", "Glass", "Europe", "1200", "90", "85"),
  sustainabilityRow("abc-b", "Supplier B", "Packaging", "Glass", "Europe", "1500", "35", "40"),
  sustainabilityRow(
    "abc-c",
    "Supplier C",
    "Raw Materials",
    "Malt",
    "Europe",
    "100",
    "95",
    "90",
  ),
];

// Scenario D: weak cohort
const weakCohortSample = (): SustainabilityInputRow[] => [
  sustainabilityRow("d-d", "Supplier D", "Ingredients", "Hops", "Americas", "0", "30", "35"),
  sustainabilityRow("d-e", "Supplier E", "Ingredients", "Hops", "Americas", "10", "35", "40"),
  sustainabilityRow("d-f", "Supplier F", "Ingredients", "Hops", "Americas", "20", "38", "42"),
];

// Scenario E: missing vs zero
const missingVsZeroSample = (): SustainabilityInputRow[] => [
  sustainabilityRow(
    "e-ctrl",
    "Supplier Control",
    "Packaging",
    "Cans",
    "Europe",
    "800",
    "75",
    "72",
  ),
  sustainabilityRow("e-g", "Supplier G (Missing CO\u2082)", "Packaging", "Cans", "Europe", "", "80", "75"),
  sustainabilityRow(
    "e-h",
    "Supplier H (Zero CO\u2082)",
    "Packaging",
    "Cans",
    "Europe",
    "0",
    "80",
    "75",
  ),
];

// Scenario F: no variance (all identical)
const noVarianceSample = (): SustainabilityInputRow[] => [
  sustainabilityRow("f-i", "Supplier I", "Packaging", "Glass", "Europe", "500", "80", "80"),
  sustainabilityRow("f-j", "Supplier J", "Packaging", "Glass", "Europe", "500", "80", "80"),
];

// All scenarios A–J combined
const allScenariosSample = (): SustainabilityInputRow[] => [
  ...mixedPerformanceSample(),
  ...weakCohortSample(),
  ...missingVsZeroSample(),
  ...noVarianceSample(),
];

// ---------------------------------------------------------------------------
// Input field definitions
// ---------------------------------------------------------------------------

type InputFieldDef =
  | {
      key: keyof SustainabilityInputRow;
      label: string;
      width: string;
      type?: string;
      options?: SustainabilityInputRow[keyof SustainabilityInputRow][];
    };

const inputFields: InputFieldDef[] = [
  { key: "supplierName", label: "Supplier", width: "180px" },
  { key: "category", label: "Category", width: "130px" },
  { key: "subCategory", label: "Sub-category", width: "130px" },
  { key: "zone", label: "Zone", width: "110px" },
  { key: "co2ReductionPotential", label: "CO\u2082 Reduction Potential", width: "190px" },
  { key: "supplierMaturityScore", label: "Supplier Maturity Score", width: "180px" },
  { key: "eclipseScore", label: "Eclipse Score", width: "130px" },
  {
    key: "co2Applicability",
    label: "CO\u2082 Applicability",
    width: "155px",
    options: ["Applicable", "Not Applicable"],
  },
  {
    key: "supplierMaturityApplicability",
    label: "Maturity Applicability",
    width: "165px",
    options: ["Applicable", "Not Applicable"],
  },
  {
    key: "eclipseApplicability",
    label: "Eclipse Applicability",
    width: "160px",
    options: ["Applicable", "Not Applicable"],
  },
];

// ---------------------------------------------------------------------------
// Export helpers
// ---------------------------------------------------------------------------

const kpiScoreColumns = (kpiLabel: string) => [
  `${kpiLabel} Raw Value`,
  `${kpiLabel} Rank`,
  `${kpiLabel} Percentile %`,
  `${kpiLabel} Attainment`,
  `${kpiLabel} Earned Score`,
  `${kpiLabel} Status`,
];

const kpiScoreValues = (score: SustainabilityKpiScore) => [
  scoreDisplay(score.rawValue),
  formatRank(score.rankDescending),
  percentDisplay(score.percentile),
  scoreDisplay(score.attainmentFactor, 4),
  scoreDisplay(score.earnedScore),
  score.status,
];

const supplierExportRows = (rows: SustainabilityScoredRow[]) => [
  [
    "Supplier",
    "Category",
    "Sub-category",
    "Zone",
    ...kpiScoreColumns("CO\u2082 Reduction Potential"),
    ...kpiScoreColumns("Supplier Maturity Score"),
    ...kpiScoreColumns("Eclipse Score"),
    "Sustainability Earned Score",
    "Sustainability Max Score",
    "Sustainability Score %",
    "Coverage %",
    "Overall Status",
    "Explanation",
  ],
  ...rows.map((row) => [
    row.supplier,
    row.category,
    row.subCategory,
    row.zone,
    ...kpiScoreValues(row.kpiScores.co2ReductionPotential),
    ...kpiScoreValues(row.kpiScores.supplierMaturity),
    ...kpiScoreValues(row.kpiScores.eclipse),
    scoreDisplay(row.sustainabilityEarnedScore),
    scoreDisplay(row.sustainabilityMaxScore),
    percentDisplay(row.sustainabilityScorePercent),
    percentDisplay(row.coveragePercent),
    row.overallStatus,
    row.explanation,
  ]),
];

const rollupExportRows = (rows: SustainabilityRollupRow[], groupLabel: string) => [
  [
    groupLabel,
    "Contributing Suppliers",
    "CO\u2082 Total",
    "CO\u2082 Average",
    "Maturity Average",
    "Eclipse Average",
    ...kpiScoreColumns("CO\u2082 Reduction Potential"),
    ...kpiScoreColumns("Supplier Maturity Score"),
    ...kpiScoreColumns("Eclipse Score"),
    "Sustainability Earned Score",
    "Sustainability Max Score",
    "Sustainability Score %",
    "Coverage %",
    "Overall Status",
    "Aggregation Status",
  ],
  ...rows.map((row) => [
    row.label,
    row.contributingSuppliers,
    numericRaw(row.co2Total),
    numericRaw(row.co2Average),
    scoreDisplay(row.supplierMaturityAverage),
    scoreDisplay(row.eclipseAverage),
    ...kpiScoreValues(row.kpiScores.co2ReductionPotential),
    ...kpiScoreValues(row.kpiScores.supplierMaturity),
    ...kpiScoreValues(row.kpiScores.eclipse),
    scoreDisplay(row.sustainabilityEarnedScore),
    scoreDisplay(row.sustainabilityMaxScore),
    percentDisplay(row.sustainabilityScorePercent),
    percentDisplay(row.coveragePercent),
    row.overallStatus,
    row.aggregationStatus,
  ]),
];

// ---------------------------------------------------------------------------
// Config panel helper: one KPI block
// ---------------------------------------------------------------------------

const KPI_COHORT_OPTIONS: SustainabilityCohortLevel[] = [
  "Global",
  "Category",
  "Sub-category",
  "Category + Sub-category",
  "Zone",
  "Category + Zone",
];

const KpiConfigBlock = ({
  kpiKey,
  config,
  onNumericChange,
  onSelectChange,
}: {
  kpiKey: SustainabilityKpiKey;
  config: SustainabilityConfig;
  onNumericChange: (kpiKey: SustainabilityKpiKey, field: "maxScore" | "criticalFloor" | "target", value: string) => void;
  onSelectChange: (kpiKey: SustainabilityKpiKey, field: "formulaMode" | "cohortLevel", value: string) => void;
}) => {
  const kpiConfig = config[kpiKey];
  const isCo2 = kpiKey === "co2ReductionPotential";

  return (
    <>
      <p className="eyebrow" style={{ marginTop: "8px", marginBottom: "0" }}>
        {KPI_LABELS[kpiKey]}
      </p>
      <label>
        <span>Max Score</span>
        <input
          type="number"
          min="0"
          step="0.5"
          value={Number.isFinite(kpiConfig.maxScore) ? kpiConfig.maxScore : ""}
          onChange={(e) => onNumericChange(kpiKey, "maxScore", e.target.value)}
        />
      </label>
      <label>
        <span>Critical Floor{isCo2 ? "" : " (0\u2013100)"}</span>
        <input
          type="number"
          min="0"
          step={isCo2 ? "10" : "1"}
          value={Number.isFinite(kpiConfig.criticalFloor) ? kpiConfig.criticalFloor : ""}
          onChange={(e) => onNumericChange(kpiKey, "criticalFloor", e.target.value)}
        />
      </label>
      <label>
        <span>Target{isCo2 ? "" : " (0\u2013100)"}</span>
        <input
          type="number"
          min="0"
          step={isCo2 ? "10" : "1"}
          placeholder={isCo2 ? "e.g. 500" : "e.g. 80"}
          value={Number.isFinite(kpiConfig.target) ? kpiConfig.target : ""}
          onChange={(e) => onNumericChange(kpiKey, "target", e.target.value)}
        />
      </label>
      <label>
        <span>Formula Mode</span>
        <select
          value={kpiConfig.formulaMode}
          onChange={(e) => onSelectChange(kpiKey, "formulaMode", e.target.value)}
        >
          <option value="softStretch">Softer Percentile Stretch</option>
          <option value="strict">Strict Percentile \u00d7 Attainment</option>
        </select>
      </label>
      <label>
        <span>Percentile Cohort Level</span>
        <select
          value={kpiConfig.cohortLevel}
          onChange={(e) => onSelectChange(kpiKey, "cohortLevel", e.target.value)}
        >
          {KPI_COHORT_OPTIONS.map((opt) => (
            <option key={opt} value={opt}>
              {opt}
            </option>
          ))}
        </select>
      </label>
    </>
  );
};

// ---------------------------------------------------------------------------
// Supplier-level results table
// ---------------------------------------------------------------------------

function SupplierResults({ rows }: { rows: SustainabilityScoredRow[] }) {
  return (
    <div className="table-frame">
      <table className="data-table results-table sustainability-results-table">
        <thead>
          <tr>
            <th>Supplier</th>
            <th>Category</th>
            <th>Sub-category</th>
            <th>Zone</th>
            <th colSpan={6} style={{ background: "#dff0dd", textAlign: "center" }}>
              CO\u2082 Reduction Potential
            </th>
            <th colSpan={6} style={{ background: "#e3eefa", textAlign: "center" }}>
              Supplier Maturity Score
            </th>
            <th colSpan={6} style={{ background: "#f0e8f8", textAlign: "center" }}>
              Eclipse Score
            </th>
            <th>Sustainability Earned</th>
            <th>Sustainability Max</th>
            <th>Score %</th>
            <th>Coverage %</th>
            <th>Overall Status</th>
            <th>Explanation</th>
          </tr>
          <tr>
            <th></th>
            <th></th>
            <th></th>
            <th></th>
            <th>Raw Value</th>
            <th>Rank</th>
            <th>Percentile %</th>
            <th>Attainment</th>
            <th>Earned</th>
            <th>Status</th>
            <th>Raw Value</th>
            <th>Rank</th>
            <th>Percentile %</th>
            <th>Attainment</th>
            <th>Earned</th>
            <th>Status</th>
            <th>Raw Value</th>
            <th>Rank</th>
            <th>Percentile %</th>
            <th>Attainment</th>
            <th>Earned</th>
            <th>Status</th>
            <th></th>
            <th></th>
            <th></th>
            <th></th>
            <th></th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className={rowClass(row.overallStatus)}>
              <td>{displayText(row.supplier, "Unassigned")}</td>
              <td>{displayText(row.category, "Unassigned")}</td>
              <td>{displayText(row.subCategory, "Unassigned")}</td>
              <td>{displayText(row.zone, "Unassigned")}</td>
              <KpiCells score={row.kpiScores.co2ReductionPotential} co2Mode />
              <KpiCells score={row.kpiScores.supplierMaturity} />
              <KpiCells score={row.kpiScores.eclipse} />
              <td>{scoreDisplay(row.sustainabilityEarnedScore)}</td>
              <td>{scoreDisplay(row.sustainabilityMaxScore)}</td>
              <td>{percentDisplay(row.sustainabilityScorePercent)}</td>
              <td>{percentDisplay(row.coveragePercent)}</td>
              <td>
                <span className={`status-pill ${statusClass(row.overallStatus)}`}>
                  {row.overallStatus}
                </span>
              </td>
              <td className="explanation-cell">{row.explanation}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Rollup results table
// ---------------------------------------------------------------------------

function RollupResults({
  rows,
  groupLabel,
}: {
  rows: SustainabilityRollupRow[];
  groupLabel: string;
}) {
  return (
    <div className="table-frame">
      <table className="data-table results-table sustainability-rollup-table">
        <thead>
          <tr>
            <th>{groupLabel}</th>
            <th>Suppliers</th>
            <th>CO\u2082 Total</th>
            <th>CO\u2082 Avg</th>
            <th>Maturity Avg</th>
            <th>Eclipse Avg</th>
            <th colSpan={6} style={{ background: "#dff0dd", textAlign: "center" }}>
              CO\u2082 Reduction Potential
            </th>
            <th colSpan={6} style={{ background: "#e3eefa", textAlign: "center" }}>
              Supplier Maturity Score
            </th>
            <th colSpan={6} style={{ background: "#f0e8f8", textAlign: "center" }}>
              Eclipse Score
            </th>
            <th>Earned</th>
            <th>Max</th>
            <th>Score %</th>
            <th>Coverage %</th>
            <th>Status</th>
            <th>Aggregation Note</th>
          </tr>
          <tr>
            <th></th>
            <th></th>
            <th></th>
            <th></th>
            <th></th>
            <th></th>
            <th>Raw Value</th>
            <th>Rank</th>
            <th>Percentile %</th>
            <th>Attainment</th>
            <th>Earned</th>
            <th>Status</th>
            <th>Raw Value</th>
            <th>Rank</th>
            <th>Percentile %</th>
            <th>Attainment</th>
            <th>Earned</th>
            <th>Status</th>
            <th>Raw Value</th>
            <th>Rank</th>
            <th>Percentile %</th>
            <th>Attainment</th>
            <th>Earned</th>
            <th>Status</th>
            <th></th>
            <th></th>
            <th></th>
            <th></th>
            <th></th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className={rowClass(row.overallStatus)}>
              <td>{row.label}</td>
              <td>{row.contributingSuppliers}</td>
              <td>{numericRaw(row.co2Total)}</td>
              <td>{numericRaw(row.co2Average)}</td>
              <td>{scoreDisplay(row.supplierMaturityAverage)}</td>
              <td>{scoreDisplay(row.eclipseAverage)}</td>
              <KpiCells score={row.kpiScores.co2ReductionPotential} co2Mode />
              <KpiCells score={row.kpiScores.supplierMaturity} />
              <KpiCells score={row.kpiScores.eclipse} />
              <td>{scoreDisplay(row.sustainabilityEarnedScore)}</td>
              <td>{scoreDisplay(row.sustainabilityMaxScore)}</td>
              <td>{percentDisplay(row.sustainabilityScorePercent)}</td>
              <td>{percentDisplay(row.coveragePercent)}</td>
              <td>
                <span className={`status-pill ${statusClass(row.overallStatus)}`}>
                  {row.overallStatus}
                </span>
              </td>
              <td className="explanation-cell">{row.aggregationStatus}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main page component
// ---------------------------------------------------------------------------

function SustainabilityKpiPage() {
  const [rows, setRows] = useState<SustainabilityInputRow[]>(allScenariosSample);
  const [uploadMessage, setUploadMessage] = useState("");
  const [config, setConfig] = useState<SustainabilityConfig>(DEFAULT_CONFIG);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const configErrors = useMemo(() => validateSustainabilityConfig(config), [config]);
  const configIsValid = configErrors.length === 0;

  const supplierScores = useMemo(
    () => (configIsValid ? calculateSustainabilityScores(rows, config) : []),
    [rows, config, configIsValid],
  );

  const catSubCatRollup = useMemo(
    () => (configIsValid ? calculateCategorySubCategoryRollup(rows, config) : []),
    [rows, config, configIsValid],
  );

  const zoneRollup = useMemo(
    () => (configIsValid ? calculateZoneRollup(rows, config) : []),
    [rows, config, configIsValid],
  );

  // --- Row editing ---

  const updateRow = (
    id: string,
    field: keyof SustainabilityInputRow,
    value: SustainabilityInputRow[keyof SustainabilityInputRow],
  ) => {
    setRows((current) =>
      current.map((row) => (row.id === id ? { ...row, [field]: value } : row)),
    );
  };

  const addRow = () =>
    setRows((current) => [...current, emptyRow(`sustainability-manual-${Date.now()}`)]);

  const removeRow = (id: string) =>
    setRows((current) => current.filter((row) => row.id !== id));

  // --- Config editing ---

  const updateKpiNumericField = (
    kpiKey: SustainabilityKpiKey,
    field: "maxScore" | "criticalFloor" | "target",
    value: string,
  ) => {
    setConfig((prev) => ({
      ...prev,
      [kpiKey]: {
        ...prev[kpiKey],
        [field]: value === "" ? Number.NaN : Number(value),
      },
    }));
  };

  const updateKpiSelectField = (
    kpiKey: SustainabilityKpiKey,
    field: "formulaMode" | "cohortLevel",
    value: string,
  ) => {
    setConfig((prev) => ({
      ...prev,
      [kpiKey]: { ...prev[kpiKey], [field]: value },
    }));
  };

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
      ["Sustainability KPI Scoring Results"],
      [],
      ["Config Values Used"],
      ["KPI", "Max Score", "Critical Floor", "Target", "Formula Mode", "Cohort Level"],
      [
        KPI_LABELS.co2ReductionPotential,
        config.co2ReductionPotential.maxScore,
        config.co2ReductionPotential.criticalFloor,
        config.co2ReductionPotential.target,
        formulaModeLabel(config.co2ReductionPotential.formulaMode),
        config.co2ReductionPotential.cohortLevel,
      ],
      [
        KPI_LABELS.supplierMaturity,
        config.supplierMaturity.maxScore,
        config.supplierMaturity.criticalFloor,
        config.supplierMaturity.target,
        formulaModeLabel(config.supplierMaturity.formulaMode),
        config.supplierMaturity.cohortLevel,
      ],
      [
        KPI_LABELS.eclipse,
        config.eclipse.maxScore,
        config.eclipse.criticalFloor,
        config.eclipse.target,
        formulaModeLabel(config.eclipse.formulaMode),
        config.eclipse.cohortLevel,
      ],
      [],
      ["Assumptions"],
      ["Source field emissions_tco2e_2024 is displayed as CO\u2082 Reduction Potential (higher is better)."],
      ["Supplier Maturity and Eclipse Score normalized to 0\u2013100 scale (0\u20131 inputs converted by \u00d7100)."],
      ["Percentile = (N - Rank) / (N - 1). Rank 1 = best supplier = 100th percentile."],
      ["Attainment = (Value - Critical Floor) / (Target - Critical Floor), capped 0\u20131."],
      [],
      ["Supplier Level Results"],
      ...supplierExportRows(supplierScores),
      [],
      ["Category / Sub-category Rollup"],
      ...rollupExportRows(catSubCatRollup, "Category / Sub-category"),
      [],
      ["Zone Rollup"],
      ...rollupExportRows(zoneRollup, "Zone"),
    ]);

    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "sustainability-kpi-scoring-results.csv";
    link.click();
    URL.revokeObjectURL(url);
  };

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  return (
    <>
      {/* ---- Top bar ---- */}
      <section className="top-bar">
        <div>
          <p className="eyebrow">Sustainability KPI Prototype</p>
          <h1>Sustainability KPI Scoring</h1>
        </div>
        <div className="header-actions">
          <button type="button" onClick={() => setRows(allScenariosSample())}>
            All Scenarios (A\u2013J)
          </button>
          <button type="button" onClick={() => setRows(mixedPerformanceSample())}>
            Mixed Performance (A\u2013C)
          </button>
          <button type="button" onClick={() => setRows(weakCohortSample())}>
            Weak Cohort (D\u2013F)
          </button>
          <button type="button" onClick={() => setRows(missingVsZeroSample())}>
            Missing vs Zero (G\u2013H)
          </button>
          <button type="button" onClick={() => setRows(noVarianceSample())}>
            No Variance (I\u2013J)
          </button>
          <button type="button" onClick={exportResults} disabled={!configIsValid}>
            Export Results
          </button>
        </div>
      </section>

      {/* ---- Config + Input grid ---- */}
      <section className="workspace-grid">
        {/* Config panel */}
        <aside
          className="config-panel"
          style={{ overflowY: "auto", maxHeight: "calc(100vh - 40px)" }}
        >
          <h2>Configuration</h2>

          <KpiConfigBlock
            kpiKey="co2ReductionPotential"
            config={config}
            onNumericChange={updateKpiNumericField}
            onSelectChange={updateKpiSelectField}
          />

          <KpiConfigBlock
            kpiKey="supplierMaturity"
            config={config}
            onNumericChange={updateKpiNumericField}
            onSelectChange={updateKpiSelectField}
          />

          <KpiConfigBlock
            kpiKey="eclipse"
            config={config}
            onNumericChange={updateKpiNumericField}
            onSelectChange={updateKpiSelectField}
          />

          <div className="formula-callout compact-callout">
            <p>
              CO\u2082 Reduction Potential is an absolute value (tCO\u2082e). Set Target to the
              minimum reduction amount that earns full attainment.
            </p>
            <p>Supplier Maturity and Eclipse Score are on a 0\u2013100 scale.</p>
            <p>
              Higher is better for all three KPIs. Rank&nbsp;1 = best supplier = 100th
              percentile.
            </p>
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
              <p className="supporting">
                Source field <code>emissions_tco2e_2024</code> is displayed as{" "}
                <strong>CO\u2082 Reduction Potential</strong> (higher is better).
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
                  {inputFields.map((field) => (
                    <th key={field.key} style={{ minWidth: field.width }}>
                      {field.label}
                    </th>
                  ))}
                  <th className="row-action">Action</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id}>
                    {inputFields.map((field) => (
                      <td key={field.key}>
                        {field.options ? (
                          <select
                            value={String(row[field.key])}
                            onChange={(e) =>
                              updateRow(
                                row.id,
                                field.key,
                                e.target
                                  .value as SustainabilityInputRow[keyof SustainabilityInputRow],
                              )
                            }
                          >
                            {field.options.map((opt) => (
                              <option key={String(opt)} value={String(opt)}>
                                {String(opt)}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <input
                            type={field.type ?? "text"}
                            value={String(row[field.key])}
                            placeholder={
                              field.key === "co2ReductionPotential"
                                ? "\u2265 0 (tCO\u2082e)"
                                : field.key === "supplierMaturityScore" ||
                                    field.key === "eclipseScore"
                                  ? "0\u2013100 or 0.00\u20131.00"
                                  : undefined
                            }
                            onChange={(e) => updateRow(row.id, field.key, e.target.value)}
                          />
                        )}
                      </td>
                    ))}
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

      {/* ---- Formula explanation panel ---- */}
      <details className="formula-panel collapsible-section" open>
        <summary>How Sustainability KPI Score Is Calculated</summary>
        <div className="formula-ribbon">
          <div>
            <span>1. Normalize Value</span>
            <strong>
              CO\u2082: value \u2265 0 as-is. Maturity &amp; Eclipse: 0\u20131 \u00d7 100, or
              1\u2013100 as-is. All: higher is better.
            </strong>
          </div>
          <div>
            <span>2. Percentile (Descending)</span>
            <strong>Percentile = (N \u2212 Rank) / (N \u2212 1). Rank 1 = best.</strong>
          </div>
          <div>
            <span>3. Attainment Factor</span>
            <strong>
              (Value \u2212 Critical Floor) / (Target \u2212 Critical Floor), capped 0\u20131.
            </strong>
          </div>
          <div>
            <span>4. Softer Stretch Score</span>
            <strong>Max Score \u00d7 Attainment \u00d7 (70% + 30% \u00d7 Percentile)</strong>
          </div>
          <div>
            <span>5. Strict Mode Score</span>
            <strong>Max Score \u00d7 Percentile \u00d7 Attainment</strong>
          </div>
          <div>
            <span>6. Sustainability Total</span>
            <strong>
              \u03a3 Earned Scores / \u03a3 Applicable Max Scores. Coverage % = Applicable Max /
              Expected Max.
            </strong>
          </div>
        </div>
        <div className="formula-callout">
          <strong>Default formula (all three KPIs):</strong>{" "}
          Softer Percentile Stretch —{" "}
          <strong>
            Earned Score = Max Score \u00d7 Attainment \u00d7 (70% + 30% \u00d7 Percentile)
          </strong>
        </div>
        <div className="formula-callout" style={{ marginTop: "8px" }}>
          <strong>Important:</strong> The source field{" "}
          <code>emissions_tco2e_2024</code> is labelled{" "}
          <strong>CO\u2082 Reduction Potential</strong> because it represents the
          supplier\u2019s committed or potential carbon reduction.{" "}
          <strong>Higher values are better.</strong> This field is never treated as
          emissions-to-minimise.
        </div>
        <details className="formula-details">
          <summary>Show step-by-step explanation</summary>
          <ul>
            <li>
              <strong>Step 1 \u2014 Read KPI values.</strong> CO\u2082 Reduction Potential
              (absolute tCO\u2082e), Supplier Maturity Score, and Eclipse Score.
            </li>
            <li>
              <strong>Step 2 \u2014 Normalize.</strong> Maturity and Eclipse: if input is
              0\u20131, multiply by 100. If 1\u2013100, use as-is. If outside 0\u2013100,
              flag Invalid Data. CO\u2082 must be \u2265 0.
            </li>
            <li>
              <strong>Step 3 \u2014 Rank descending.</strong> Highest value = Rank 1 = 100th
              percentile.
            </li>
            <li>
              <strong>Step 4 \u2014 Percentile.</strong> Percentile = (N \u2212 Rank) / (N
              \u2212 1). Single observation: 100%. No variance: 100% if \u2265 Target, 50%
              otherwise.
            </li>
            <li>
              <strong>Step 5 \u2014 Attainment.</strong> (Value \u2212 Critical Floor) /
              (Target \u2212 Critical Floor), capped 0\u20131.
            </li>
            <li>
              <strong>Step 6 \u2014 Earned Score.</strong> Softer Stretch: Max \u00d7
              Attainment \u00d7 (0.7 + 0.3 \u00d7 Percentile). Strict: Max \u00d7 Percentile
              \u00d7 Attainment.
            </li>
            <li>
              <strong>Step 7 \u2014 Sustainability Score.</strong>{" "}
              \u03a3(Earned Scores) / \u03a3(Applicable Max Scores). Coverage % = Applicable
              Max / Expected Max.
            </li>
          </ul>
        </details>
      </details>

      {/* ---- Why This Method Is Needed ---- */}
      <details className="formula-panel collapsible-section" open>
        <summary>Why This Method Is Needed</summary>
        <ol>
          <li>
            <strong>Sustainability KPIs need both absolute and relative scoring.</strong> A
            supplier is compared against peers, but weak absolute performance must not be
            over-rewarded.
          </li>
          <li>
            <strong>CO\u2082 Reduction Potential is higher-is-better.</strong> The source
            field name may look like emissions, but the business meaning is committed carbon
            reduction potential.
          </li>
          <li>
            <strong>Percentile differentiates suppliers.</strong> A supplier with higher
            reduction potential, maturity, or Eclipse score ranks higher than a supplier
            with lower values.
          </li>
          <li>
            <strong>Attainment protects business expectations.</strong> A supplier that is
            best in a weak group does not get a strong score if it is still below the
            business target.
          </li>
          <li>
            <strong>Missing data is not the same as zero score.</strong> Blank values reduce
            coverage or require data-quality action. A real zero value (e.g., CO\u2082 = 0)
            is valid performance data.
          </li>
          <li>
            <strong>The calculation is explainable.</strong> Every Sustainability score
            traces back to raw KPI value, percentile, attainment, max score, and final
            earned score.
          </li>
        </ol>
      </details>

      {/* ---- Results ---- */}
      <section className="results-panel">
        <h2>Calculation Hierarchy</h2>
        {!configIsValid ? (
          <div className="empty-state">Fix the configuration errors above to calculate scores.</div>
        ) : (
          <div className="calculation-stack">
            <details className="calculation-section" open>
              <summary className="calculation-heading level-summary">
                <span className="level-badge">1</span>
                <h3>Supplier Level Calculation</h3>
              </summary>
              <SupplierResults rows={supplierScores} />
            </details>

            <details className="calculation-section" open>
              <summary className="calculation-heading level-summary">
                <span className="level-badge">2</span>
                <h3>Category / Sub-category Rollup</h3>
              </summary>
              <div className="rollup-comment" role="note">
                <strong>Aggregation comment</strong>
                <p>
                  Suppliers are grouped by Category and Sub-category. For CO\u2082 Reduction
                  Potential, both the total and the average are shown; the average is used for
                  percentile and scoring. For Supplier Maturity and Eclipse Score, the group
                  average is used. Percentile is calculated across all Category / Sub-category
                  groups.
                </p>
              </div>
              <RollupResults rows={catSubCatRollup} groupLabel="Category / Sub-category" />
            </details>

            <details className="calculation-section" open>
              <summary className="calculation-heading level-summary">
                <span className="level-badge">3</span>
                <h3>Zone Rollup</h3>
              </summary>
              <div className="rollup-comment" role="note">
                <strong>Aggregation comment</strong>
                <p>
                  Suppliers are grouped by Zone. CO\u2082 total and average are both shown.
                  Maturity and Eclipse averages are used. Percentile is calculated across all
                  Zone groups.
                </p>
              </div>
              <RollupResults rows={zoneRollup} groupLabel="Zone" />
            </details>
          </div>
        )}
      </section>

      {/* ---- Edge-case scenarios ---- */}
      <details className="formula-panel collapsible-section">
        <summary>Edge-Case Scenario Examples</summary>
        <ol>
          <li>
            <strong>Mixed Performance (A\u2013C):</strong> Supplier A is strong across all
            KPIs. Supplier B has high CO\u2082 but weak Maturity and Eclipse, so CO\u2082
            scores well but Maturity and Eclipse are penalized. Supplier C has low CO\u2082
            but strong Maturity and Eclipse.
          </li>
          <li>
            <strong>Weak Cohort (D\u2013F):</strong> Supplier F is highest in the cohort but
            all three suppliers are far below target. Attainment ensures F does not receive a
            strong score just because D and E are weaker.
          </li>
          <li>
            <strong>Missing vs Zero (G\u2013H):</strong> Supplier G has a blank CO\u2082 field
            (Missing Data) and Supplier H has CO\u2082&nbsp;= 0 (valid zero, scored with zero
            attainment). They are not treated the same.
          </li>
          <li>
            <strong>No Variance (I\u2013J):</strong> Both suppliers have identical values for
            all KPIs. No Variance is flagged; if values are \u2265 Target the percentile
            fallback is 100%, otherwise 50%.
          </li>
          <li>
            <strong>Single Observation:</strong> Load any single-row dataset; all KPIs will
            report Single Observation status with 100th percentile.
          </li>
        </ol>
      </details>
    </>
  );
}

export default SustainabilityKpiPage;
