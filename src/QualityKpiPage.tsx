import { useMemo, useRef, useState } from "react";
import {
  calculateParentRollup,
  calculateSupplierScores,
  calculateZoneRollup,
  detectInputMode,
  formulaModeLabel,
  validateConfig,
} from "./qualityScoring";
import { parseSupplierAssessmentRowsFromCsv, toCsv } from "./qualityCsv";
import type {
  AssessmentConfig,
  AssessmentFormulaMode,
  AssessmentInputMode,
  RollupAssessmentRow,
  ScoredAssessmentRow,
  SupplierAssessmentInputRow,
} from "./qualityTypes";

const emptyRow = (id: string): SupplierAssessmentInputRow => ({
  id,
  supplier: "",
  parentSupplier: "",
  zone: "",
  country: "",
  plantSite: "",
  kpiApplicability: "Applicable",
  annualSupplierAssessment: "",
  greenCount: "",
  yellowCount: "",
  redCount: "",
  naCount: "",
});

const workbookSites: Array<[string, string]> = [
  ["Alagoinhas", "Green"],
  ["Bad Munder", "Green"],
  ["Bellville", "Green"],
  ["Braunschweig-Smallbach", "Green"],
  ["Burlington", "Green"],
  ["Chicago", "Green"],
  ["Clayville", "Green"],
  ["Deeside", "Green"],
  ["Doncaster", "Green"],
  ["Dongen", "N/A"],
  ["Drebkau", "N/A"],
  ["Dunkirk", "Green"],
  ["Enzesfeld", "Green"],
  ["Ethiopia", "Green"],
  ["Germersheim", "Green"],
  ["Gostyn", "Green"],
  ["Hassloch", "Green"],
  ["Hermsdorf", "Green"],
  ["Houston", "Yellow"],
  ["Huron", ""],
  ["Jacarei", "Green"],
  ["Kenya", "Green"],
  ["La Ciotat", "N/A"],
  ["Limmared", "N/A"],
  ["Manaus", "Green"],
  ["Nienburg a-d Weser", "Green"],
  ["Nigel", "Green"],
  ["Nigeria", "Green"],
  ["Obernkirchen", "Green"],
  ["Oss", "Green"],
  ["Pevely", "Red"],
  ["Radomsko", "Green"],
  ["Rockware Barnsley", "Green"],
  ["Rockware Knottingley", "Green"],
  ["Rugby", "Green"],
  ["Sapulpa", "Green"],
  ["Valdemorillo", "Green"],
  ["Valparaiso", ""],
  ["Wadeville", "Green"],
  ["Weissenthurm", "Green"],
  ["Winston Salem", "Green"],
  ["Wrexham", "Green"],
  ["Wyszkow", "Green"],
];

const workbookSample = (): SupplierAssessmentInputRow[] =>
  workbookSites.map(([site, annualSupplierAssessment], index) => ({
    ...emptyRow(`workbook-${index}`),
    supplier: `Ardagh - ${site}`,
    parentSupplier: "Ardagh Group",
    zone: "Global",
    country: "Multiple",
    plantSite: site,
    annualSupplierAssessment,
  }));

const countRow = (
  id: string,
  supplier: string,
  parentSupplier: string,
  zone: string,
  country: string,
  greenCount: number,
  yellowCount: number,
  redCount: number,
  naCount = 0,
): SupplierAssessmentInputRow => ({
  ...emptyRow(id),
  supplier,
  parentSupplier,
  zone,
  country,
  greenCount: String(greenCount),
  yellowCount: String(yellowCount),
  redCount: String(redCount),
  naCount: naCount ? String(naCount) : "",
});

const majorityGreenSample = (): SupplierAssessmentInputRow[] => [
  countRow("majority-a", "Supplier A", "Parent Alpha", "North", "US", 35, 1, 1, 4),
  countRow("majority-b", "Supplier B", "Parent Alpha", "North", "US", 37, 0, 0),
  countRow("majority-c", "Supplier C", "Parent Beta", "South", "MX", 30, 5, 2),
];

const poorGroupSample = (): SupplierAssessmentInputRow[] => [
  countRow("poor-a", "Supplier A", "Parent Alpha", "North", "US", 0, 2, 8),
  countRow("poor-b", "Supplier B", "Parent Alpha", "North", "US", 0, 3, 7),
  countRow("poor-c", "Supplier C", "Parent Beta", "South", "MX", 0, 4, 6),
];

const strongComparisonSample = (): SupplierAssessmentInputRow[] => [
  countRow("strong-a", "Supplier A", "Parent Alpha", "North", "US", 90, 10, 0),
  countRow("strong-b", "Supplier B", "Parent Alpha", "North", "US", 98, 2, 0),
  countRow("strong-c", "Supplier C", "Parent Beta", "South", "BR", 95, 5, 0),
];

const identicalSample = (): SupplierAssessmentInputRow[] => [
  countRow("same-a", "Supplier A", "Parent Alpha", "North", "US", 10, 0, 0),
  countRow("same-b", "Supplier B", "Parent Alpha", "North", "US", 10, 0, 0),
  countRow("same-c", "Supplier C", "Parent Beta", "South", "MX", 10, 0, 0),
];

const naVsRedSample = (): SupplierAssessmentInputRow[] => [
  countRow("red-a", "Supplier A", "Parent Alpha", "North", "US", 0, 0, 10),
  countRow("na-b", "Supplier B", "Parent Alpha", "North", "US", 0, 0, 0, 10),
  {
    ...emptyRow("manual-na-c"),
    supplier: "Supplier C",
    parentSupplier: "Parent Beta",
    zone: "South",
    country: "MX",
    kpiApplicability: "Not Applicable",
  },
];

const inputFields: Array<{
  key: keyof SupplierAssessmentInputRow;
  label: string;
  width: string;
  type?: string;
  options?: Array<SupplierAssessmentInputRow[keyof SupplierAssessmentInputRow]>;
}> = [
  { key: "supplier", label: "Supplier", width: "150px" },
  { key: "parentSupplier", label: "Parent Supplier", width: "160px" },
  { key: "zone", label: "Zone", width: "110px" },
  { key: "country", label: "Country", width: "110px" },
  { key: "plantSite", label: "Plant / Site", width: "160px" },
  {
    key: "kpiApplicability",
    label: "KPI Applicability",
    width: "155px",
    options: ["Applicable", "Not Applicable"],
  },
  {
    key: "annualSupplierAssessment",
    label: "Annual Supplier Assessment",
    width: "190px",
  },
  { key: "greenCount", label: "Green Count", width: "120px", type: "number" },
  { key: "yellowCount", label: "Yellow Count", width: "120px", type: "number" },
  { key: "redCount", label: "Red Count", width: "110px", type: "number" },
  { key: "naCount", label: "N/A Count", width: "110px", type: "number" },
];

const percent = (value: number | null, digits = 1) =>
  value === null || !Number.isFinite(value) ? "-" : `${(value * 100).toFixed(digits)}%`;

const numeric = (value: number | null, digits = 2) =>
  value === null || !Number.isFinite(value) ? "-" : value.toFixed(digits);

const formatRank = (value: number | null) =>
  value === null || !Number.isFinite(value)
    ? "-"
    : Number.isInteger(value)
      ? String(value)
      : value.toFixed(1);

const displayText = (value: string, fallback: string) => value.trim() || fallback;

const supplierExportRows = (rows: ScoredAssessmentRow[]) => [
  [
    "Supplier",
    "Parent Supplier",
    "Zone",
    "Country",
    "Green Count",
    "Yellow Count",
    "Red Count",
    "N/A Count",
    "Total Valid Assessments",
    "Assessment Health Index %",
    "Red %",
    "Rank Descending",
    "Percentile %",
    "Critical Floor (Min Health) %",
    "Target Health %",
    "Attainment Factor",
    "Formula Mode",
    "Max Score",
    "Earned Score",
    "Score %",
    "Score Status",
    "Explanation",
  ],
  ...rows.map((row) => [
    row.supplier,
    row.parentSupplier,
    row.zone,
    row.country,
    row.greenCount,
    row.yellowCount,
    row.redCount,
    row.naCount,
    row.totalValidAssessments,
    percent(row.assessmentHealthIndex, 2),
    percent(row.redPercent, 2),
    formatRank(row.rankDescending),
    percent(row.percentile, 2),
    percent(row.criticalFloor, 2),
    percent(row.target, 2),
    numeric(row.attainmentFactor, 4),
    formulaModeLabel(row.formulaMode),
    numeric(row.maxScore, 2),
    numeric(row.earnedScore, 2),
    percent(row.scorePercent, 2),
    row.scoreStatus,
    row.explanation,
  ]),
];

const rollupExportRows = (rows: RollupAssessmentRow[], label: string) => [
  [
    label,
    "Parent Supplier",
    "Zone",
    "Country",
    "Green Count",
    "Yellow Count",
    "Red Count",
    "N/A Count",
    "Total Valid Assessments",
    "Assessment Health Index %",
    "Red %",
    "Rank Descending",
    "Percentile %",
    "Critical Floor (Min Health) %",
    "Target Health %",
    "Attainment Factor",
    "Formula Mode",
    "Max Score",
    "Earned Score",
    "Score %",
    "Score Status",
    "Source Status",
    "Contributing Suppliers",
    "Explanation",
  ],
  ...rows.map((row) => [
    row.label,
    row.parentSupplier,
    row.zone,
    row.country,
    row.greenCount,
    row.yellowCount,
    row.redCount,
    row.naCount,
    row.totalValidAssessments,
    percent(row.assessmentHealthIndex, 2),
    percent(row.redPercent, 2),
    formatRank(row.rankDescending),
    percent(row.percentile, 2),
    percent(row.criticalFloor, 2),
    percent(row.target, 2),
    numeric(row.attainmentFactor, 4),
    formulaModeLabel(row.formulaMode),
    numeric(row.maxScore, 2),
    numeric(row.earnedScore, 2),
    percent(row.scorePercent, 2),
    row.scoreStatus,
    row.sourceStatus,
    row.contributingSuppliers,
    row.explanation,
  ]),
];

function QualityKpiPage() {
  const [rows, setRows] = useState<SupplierAssessmentInputRow[]>(workbookSample);
  const [uploadMessage, setUploadMessage] = useState("");
  const [config, setConfig] = useState<AssessmentConfig>({
    maxScore: 5,
    greenWeight: 1,
    yellowWeight: 0.5,
    redWeight: 0,
    criticalFloor: 0.7,
    target: 0.95,
    cohortLevel: "Supplier",
    formulaMode: "softStretch",
    inputMode: "auto",
    redWarningThreshold: 0.05,
    redCapThreshold: 0.1,
    capScoreIfRedExceedsThreshold: false,
  });
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const detectedInput = useMemo(() => detectInputMode(rows), [rows]);
  const configErrors = useMemo(() => validateConfig(config), [config]);
  const configIsValid = configErrors.length === 0;

  const supplierScores = useMemo(
    () => (configIsValid ? calculateSupplierScores(rows, config) : []),
    [rows, config, configIsValid],
  );

  const zoneRollup = useMemo(
    () => (configIsValid ? calculateZoneRollup(rows, config) : []),
    [rows, config, configIsValid],
  );

  const parentRollup = useMemo(
    () => (configIsValid ? calculateParentRollup(rows, config) : []),
    [rows, config, configIsValid],
  );

  const updateRow = (
    id: string,
    field: keyof SupplierAssessmentInputRow,
    value: SupplierAssessmentInputRow[keyof SupplierAssessmentInputRow],
  ) => {
    setRows((currentRows) =>
      currentRows.map((row) => (row.id === id ? { ...row, [field]: value } : row)),
    );
  };

  const updateNumericConfig = (
    field:
      | "maxScore"
      | "greenWeight"
      | "yellowWeight"
      | "redWeight"
      | "criticalFloor"
      | "target"
      | "redWarningThreshold"
      | "redCapThreshold",
    value: string,
    scale = 1,
  ) => {
    setConfig((currentConfig) => ({
      ...currentConfig,
      [field]: value === "" ? Number.NaN : Number(value) / scale,
    }));
  };

  const addRow = () => {
    setRows((currentRows) => [...currentRows, emptyRow(`manual-${Date.now()}`)]);
  };

  const removeRow = (id: string) => {
    setRows((currentRows) => currentRows.filter((row) => row.id !== id));
  };

  const handleCsvUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }

    const text = await file.text();
    const parsedRows = parseSupplierAssessmentRowsFromCsv(text);

    if (parsedRows.length === 0) {
      setUploadMessage("No supplier assessment rows were found in the CSV.");
      return;
    }

    setRows(parsedRows);
    setUploadMessage(`${parsedRows.length} assessment rows loaded from ${file.name}.`);
    event.target.value = "";
  };

  const exportResults = () => {
    const csv = toCsv([
      ["Config Values Used"],
      ["Max Score", config.maxScore],
      ["Green Weight", config.greenWeight],
      ["Yellow Weight", config.yellowWeight],
      ["Red Weight", config.redWeight],
      ["Critical Floor (Min Health) %", percent(config.criticalFloor, 2)],
      ["Target Health %", percent(config.target, 2)],
      ["Formula Mode", formulaModeLabel(config.formulaMode)],
      ["Input Mode", config.inputMode],
      ["Red Warning Threshold %", percent(config.redWarningThreshold, 2)],
      ["Red Cap Threshold %", percent(config.redCapThreshold, 2)],
      ["Cap Score If Red Exceeds Threshold", config.capScoreIfRedExceedsThreshold ? "Yes" : "No"],
      [],
      ["Assumptions and Data Quality Flags"],
      ["Annual Supplier Assessment values Green, Yellow, and Red are weighted before scoring."],
      ["N/A and blank values are excluded from the valid assessment denominator."],
      ["Supplier rows are calculated at the granular level before Parent and Zone rollups aggregate counts."],
      ["Parent and Zone rollups aggregate counts first before recalculating health index."],
      [],
      ["Supplier Level Results"],
      ...supplierExportRows(supplierScores),
      [],
      ["Zone Rollup"],
      ...rollupExportRows(zoneRollup, "Zone"),
      [],
      ["Parent Rollup"],
      ...rollupExportRows(parentRollup, "Parent Supplier"),
    ]);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "supplier-assessment-scoring-results.csv";
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <section className="top-bar">
        <div>
          <p className="eyebrow">Quality KPI Prototype</p>
          <h1>Supplier Assessment Percentile Scoring</h1>
        </div>
        <div className="header-actions">
          <button type="button" onClick={() => setRows(workbookSample())}>
            Load Workbook Sample
          </button>
          <button type="button" onClick={() => setRows(majorityGreenSample())}>
            Majority Green
          </button>
          <button type="button" onClick={() => setRows(poorGroupSample())}>
            Poor Group
          </button>
          <button type="button" onClick={() => setRows(strongComparisonSample())}>
            Strong Pair
          </button>
          <button type="button" onClick={() => setRows(identicalSample())}>
            Identical
          </button>
          <button type="button" onClick={() => setRows(naVsRedSample())}>
            N/A vs Red
          </button>
          <button type="button" onClick={exportResults} disabled={!configIsValid}>
            Export Results
          </button>
        </div>
      </section>

      <section className="workspace-grid">
        <aside className="config-panel">
          <h2>Configuration</h2>
          <label>
            <span>Input Mode</span>
            <select
              value={config.inputMode}
              onChange={(event) =>
                setConfig((currentConfig) => ({
                  ...currentConfig,
                  inputMode: event.target.value as AssessmentInputMode,
                }))
              }
            >
              <option value="auto">Auto Detect</option>
              <option value="row">Row-Level Ratings</option>
              <option value="summary">Summary Counts</option>
            </select>
          </label>
          <label>
            <span>Max Score</span>
            <input
              type="number"
              min="0"
              step="0.5"
              value={Number.isFinite(config.maxScore) ? config.maxScore : ""}
              onChange={(event) => updateNumericConfig("maxScore", event.target.value)}
            />
          </label>
          <label>
            <span>Green Weight</span>
            <input
              type="number"
              min="0"
              max="1"
              step="0.05"
              value={Number.isFinite(config.greenWeight) ? config.greenWeight : ""}
              onChange={(event) => updateNumericConfig("greenWeight", event.target.value)}
            />
          </label>
          <label>
            <span>Yellow Weight</span>
            <input
              type="number"
              min="0"
              max="1"
              step="0.05"
              value={Number.isFinite(config.yellowWeight) ? config.yellowWeight : ""}
              onChange={(event) => updateNumericConfig("yellowWeight", event.target.value)}
            />
          </label>
          <label>
            <span>Red Weight</span>
            <input
              type="number"
              min="0"
              max="1"
              step="0.05"
              value={Number.isFinite(config.redWeight) ? config.redWeight : ""}
              onChange={(event) => updateNumericConfig("redWeight", event.target.value)}
            />
          </label>
          <label>
            <span>Critical Floor (Min Health) %</span>
            <input
              type="number"
              min="0"
              max="100"
              step="0.1"
              value={
                Number.isFinite(config.criticalFloor)
                  ? Number((config.criticalFloor * 100).toFixed(4))
                  : ""
              }
              onChange={(event) =>
                updateNumericConfig("criticalFloor", event.target.value, 100)
              }
            />
          </label>
          <label>
            <span>Target Health %</span>
            <input
              type="number"
              min="0"
              max="100"
              step="0.1"
              value={
                Number.isFinite(config.target)
                  ? Number((config.target * 100).toFixed(4))
                  : ""
              }
              onChange={(event) => updateNumericConfig("target", event.target.value, 100)}
            />
          </label>
          <label>
            <span>Percentile Cohort Level</span>
            <select
              value={config.cohortLevel}
              onChange={(event) =>
                setConfig((currentConfig) => ({
                  ...currentConfig,
                  cohortLevel: event.target.value as AssessmentConfig["cohortLevel"],
                }))
              }
            >
              <option value="Supplier">Supplier</option>
              <option value="Parent">Parent</option>
              <option value="Zone">Zone</option>
            </select>
          </label>
          <label>
            <span>Formula Mode</span>
            <select
              value={config.formulaMode}
              onChange={(event) =>
                setConfig((currentConfig) => ({
                  ...currentConfig,
                  formulaMode: event.target.value as AssessmentFormulaMode,
                }))
              }
            >
              <option value="softStretch">Softer Percentile Stretch</option>
              <option value="strict">Strict Percentile x Attainment</option>
            </select>
          </label>
          <label>
            <span>Red Warning Threshold %</span>
            <input
              type="number"
              min="0"
              max="100"
              step="0.1"
              value={
                Number.isFinite(config.redWarningThreshold)
                  ? Number((config.redWarningThreshold * 100).toFixed(4))
                  : ""
              }
              onChange={(event) =>
                updateNumericConfig("redWarningThreshold", event.target.value, 100)
              }
            />
          </label>
          <label>
            <span>Red Cap Threshold %</span>
            <input
              type="number"
              min="0"
              max="100"
              step="0.1"
              value={
                Number.isFinite(config.redCapThreshold)
                  ? Number((config.redCapThreshold * 100).toFixed(4))
                  : ""
              }
              onChange={(event) =>
                updateNumericConfig("redCapThreshold", event.target.value, 100)
              }
            />
          </label>
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={config.capScoreIfRedExceedsThreshold}
              onChange={(event) =>
                setConfig((currentConfig) => ({
                  ...currentConfig,
                  capScoreIfRedExceedsThreshold: event.target.checked,
                }))
              }
            />
            <span>Cap Score If Red % Exceeds Threshold</span>
          </label>

          {detectedInput.warning && (
            <div className="validation-box mode-warning">
              <p>{detectedInput.warning}</p>
            </div>
          )}
          {configErrors.length > 0 && (
            <div className="validation-box">
              {configErrors.map((error) => (
                <p key={error}>{error}</p>
              ))}
            </div>
          )}
        </aside>

        <section className="input-panel">
          <div className="panel-heading">
            <div>
              <h2>Data Input</h2>
              <p className="supporting">
                Use row-level Annual Supplier Assessment ratings first; Parent and Zone rollups aggregate those counts.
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
                            value={row[field.key]}
                            onChange={(event) =>
                              updateRow(
                                row.id,
                                field.key,
                                event.target
                                  .value as SupplierAssessmentInputRow[keyof SupplierAssessmentInputRow],
                              )
                            }
                          >
                            {field.options.map((option) => (
                              <option key={option} value={option}>
                                {option}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <input
                            type={field.type ?? "text"}
                            value={row[field.key]}
                            placeholder={
                              field.key === "annualSupplierAssessment"
                                ? "Green / Yellow / Red / N/A"
                                : undefined
                            }
                            onChange={(event) =>
                              updateRow(row.id, field.key, event.target.value)
                            }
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

      <details className="formula-panel collapsible-section" open>
        <summary>How Quality KPI Earned Score Is Calculated</summary>
        <div className="formula-ribbon" aria-label="Supplier assessment formula summary">
          <div>
            <span>1. Health Index</span>
            <strong>
              (Green x {numeric(config.greenWeight, 2)} + Yellow x{" "}
              {numeric(config.yellowWeight, 2)} + Red x {numeric(config.redWeight, 2)})
              / Valid Assessments
            </strong>
          </div>
          <div>
            <span>2. Percentile + Attainment</span>
            <strong>
              Percentile ranks peers; Attainment = (Health Index - Floor) / (Target - Floor)
            </strong>
          </div>
          <div>
            <span>3. Earned Score</span>
            <strong>
              {config.formulaMode === "strict"
                ? `Max Score x Percentile x Attainment`
                : `Max Score x Attainment x (70% + 30% x Percentile)`}
            </strong>
          </div>
        </div>
        <div className="formula-callout">
          <strong>Current selected formula:</strong>{" "}
          <strong>
            {config.formulaMode === "strict"
              ? `Earned Score = ${numeric(config.maxScore, 2)} x Percentile x Attainment`
              : `Earned Score = ${numeric(config.maxScore, 2)} x Attainment x (70% + 30% x Percentile)`}
          </strong>
        </div>
        <details className="formula-details">
          <summary>Show short explanation</summary>
          <ul>
            <li><strong>Green / Yellow / Red are converted into a numeric health score.</strong> N/A and blank are excluded from the valid denominator.</li>
            <li><strong>Rank valid suppliers within the selected cohort.</strong> Highest Assessment Health Index gets Rank 1 and the strongest percentile.</li>
            <li><strong>Floor and Target apply to the Health Index.</strong> They decide whether performance is too low, partial, or at target.</li>
            <li><strong>Softer formula prevents a zero caused only by last percentile.</strong> If Percentile = 0% and Attainment is positive, 70% of the attainment-adjusted score is still protected.</li>
            <li><strong>Supplier calculation happens first at the granular row level.</strong> Parent and Zone then aggregate counts, not supplier health percentages.</li>
          </ul>
        </details>
      </details>

      <details className="formula-panel collapsible-section" open>
        <summary>Why This Method Is Needed</summary>
        <ol>
          <li>Majority Green alone can hide issues. 35 Green, 1 Yellow, and 1 Red should not equal 37 Green.</li>
          <li>Pure percentile can reward weak performance. The attainment factor prevents the best poor supplier from getting a full score.</li>
          <li>Pure categorical scoring is too coarse. The Assessment Health Index converts Green / Yellow / Red into a mathematical score.</li>
          <li>Supplier, Zone, and Parent calculations need count aggregation. Rollups should not average supplier percentages when counts are available.</li>
          <li>The score remains explainable through counts, health index, percentile, attainment, and earned score.</li>
        </ol>
      </details>

      <section className="results-panel">
        <h2>Calculation Hierarchy</h2>
        {!configIsValid ? (
          <div className="empty-state">Fix the configuration to calculate scores.</div>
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
                <h3>Zone Level Rollup</h3>
              </summary>
              <RollupResults rows={zoneRollup} label="Zone" />
            </details>

            <details className="calculation-section" open>
              <summary className="calculation-heading level-summary">
                <span className="level-badge">3</span>
                <h3>Parent Level Rollup</h3>
              </summary>
              <RollupResults rows={parentRollup} label="Parent Supplier" />
            </details>
          </div>
        )}
      </section>
    </>
  );
}

function SupplierResults({ rows }: { rows: ScoredAssessmentRow[] }) {
  return (
    <div className="table-frame">
      <table className="data-table results-table assessment-results-table">
        <thead>
          <tr>
            <th>Supplier</th>
            <th>Parent Supplier</th>
            <th>Zone</th>
            <th>Country</th>
            <th>Green Count</th>
            <th>Yellow Count</th>
            <th>Red Count</th>
            <th>N/A Count</th>
            <th>Total Valid Assessments</th>
            <th>Assessment Health Index %</th>
            <th>Red %</th>
            <th>Rank Descending</th>
            <th>Percentile %</th>
            <th>Critical Floor (Min Health) %</th>
            <th>Target Health %</th>
            <th>Attainment Factor</th>
            <th>Formula Mode</th>
            <th>Max Score</th>
            <th>Earned Score</th>
            <th>Score %</th>
            <th>Score Status</th>
            <th>Explanation</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className={rowClass(row.scoreStatus)}>
              <td>{displayText(row.supplier, "Unassigned")}</td>
              <td>{displayText(row.parentSupplier, "Unassigned")}</td>
              <td>{displayText(row.zone, "Unassigned")}</td>
              <td>{displayText(row.country, "Unassigned")}</td>
              <td>{row.greenCount}</td>
              <td>{row.yellowCount}</td>
              <td>{row.redCount}</td>
              <td>{row.naCount}</td>
              <td>{row.totalValidAssessments}</td>
              <td>{percent(row.assessmentHealthIndex, 2)}</td>
              <td>{percent(row.redPercent, 2)}</td>
              <td>{formatRank(row.rankDescending)}</td>
              <td>{percent(row.percentile, 2)}</td>
              <td>{percent(row.criticalFloor, 2)}</td>
              <td>{percent(row.target, 2)}</td>
              <td>{numeric(row.attainmentFactor, 4)}</td>
              <td>{formulaModeLabel(row.formulaMode)}</td>
              <td>{numeric(row.maxScore, 2)}</td>
              <td>{numeric(row.earnedScore, 2)}</td>
              <td>{percent(row.scorePercent, 2)}</td>
              <td>
                <span className={`status-pill ${statusClass(row.scoreStatus)}`}>
                  {row.scoreStatus}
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

function RollupResults({
  rows,
  label,
}: {
  rows: RollupAssessmentRow[];
  label: string;
}) {
  return (
    <div className="table-frame">
      <table className="data-table results-table assessment-results-table">
        <thead>
          <tr>
            <th>{label}</th>
            <th>Parent Supplier</th>
            <th>Zone</th>
            <th>Country</th>
            <th>Green Count</th>
            <th>Yellow Count</th>
            <th>Red Count</th>
            <th>N/A Count</th>
            <th>Total Valid Assessments</th>
            <th>Assessment Health Index %</th>
            <th>Red %</th>
            <th>Rank Descending</th>
            <th>Percentile %</th>
            <th>Critical Floor (Min Health) %</th>
            <th>Target Health %</th>
            <th>Attainment Factor</th>
            <th>Formula Mode</th>
            <th>Max Score</th>
            <th>Earned Score</th>
            <th>Score %</th>
            <th>Score Status</th>
            <th>Source Status</th>
            <th>Contributing Suppliers</th>
            <th>Explanation</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className={rowClass(row.scoreStatus)}>
              <td>{row.label}</td>
              <td>{row.parentSupplier}</td>
              <td>{row.zone}</td>
              <td>{row.country}</td>
              <td>{row.greenCount}</td>
              <td>{row.yellowCount}</td>
              <td>{row.redCount}</td>
              <td>{row.naCount}</td>
              <td>{row.totalValidAssessments}</td>
              <td>{percent(row.assessmentHealthIndex, 2)}</td>
              <td>{percent(row.redPercent, 2)}</td>
              <td>{formatRank(row.rankDescending)}</td>
              <td>{percent(row.percentile, 2)}</td>
              <td>{percent(row.criticalFloor, 2)}</td>
              <td>{percent(row.target, 2)}</td>
              <td>{numeric(row.attainmentFactor, 4)}</td>
              <td>{formulaModeLabel(row.formulaMode)}</td>
              <td>{numeric(row.maxScore, 2)}</td>
              <td>{numeric(row.earnedScore, 2)}</td>
              <td>{percent(row.scorePercent, 2)}</td>
              <td>
                <span className={`status-pill ${statusClass(row.scoreStatus)}`}>
                  {row.scoreStatus}
                </span>
              </td>
              <td>{row.sourceStatus}</td>
              <td>{row.contributingSuppliers}</td>
              <td className="explanation-cell">{row.explanation}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const rowClass = (status: string) => {
  if (status === "Invalid Data") {
    return "invalid-row";
  }

  if (
    status === "Not Applicable" ||
    status === "No Valid Assessment" ||
    status === "Missing Assessment"
  ) {
    return "not-applicable-row";
  }

  return "";
};

const statusClass = (status: string) => {
  if (status === "Invalid Data") {
    return "status-invalid";
  }
  if (
    status === "Not Applicable" ||
    status === "No Valid Assessment" ||
    status === "Missing Assessment"
  ) {
    return "status-na";
  }
  if (status === "Zero Score") {
    return "status-floor";
  }
  if (status === "No Variance" || status === "Single Observation") {
    return "status-note";
  }
  return "status-valid";
};

export default QualityKpiPage;
