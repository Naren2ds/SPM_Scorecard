import { useMemo, useRef, useState } from "react";
import {
  calculateParentRollup,
  calculateSupplierScores,
  calculateZoneRollup,
  detectComplianceInputMode,
  formulaModeLabel,
  validateConfig,
} from "./complianceScoring";
import { parseSupplierComplianceRowsFromCsv, toCsv } from "./complianceCsv";
import type {
  ComplianceConfig,
  ComplianceFormulaMode,
  RollupComplianceRow,
  ScoredComplianceRow,
  SupplierComplianceInputRow,
} from "./complianceTypes";

const emptyRow = (id: string): SupplierComplianceInputRow => ({
  id,
  supplier: "",
  parentSupplier: "",
  zone: "",
  country: "",
  kpiApplicability: "Applicable",
  supplierCompliancePercent: "",
  completedDocuments: "",
  requiredDocuments: "",
  sourceSystem: "",
  refreshDate: "",
  dataOwner: "",
  period: "",
});

const qualityDocsWorkbookRows: Array<[string, string]> = [
  ["Ardagh - Alagoinhas", "1"],
  ["Ardagh - Bad Munder", "1"],
  ["Ardagh - Bellville", "1"],
  ["Ardagh - Braunschweig-Smallbach", "0.83"],
  ["Ardagh - Burlington", "0.83"],
  ["Ardagh - Chicago", "0.8"],
  ["Ardagh - Clayville", "1"],
  ["Ardagh - Deeside", "0.83"],
  ["Ardagh - Doncaster", "1"],
  ["Ardagh - Dongen", "0.16"],
  ["Ardagh - Drebkau", ""],
  ["Ardagh - Dunkirk", "0.83"],
  ["Ardagh - Enzesfeld", "0.66"],
  ["Ardagh - Ethiopia", "1"],
  ["Ardagh - Germersheim", "1"],
  ["Ardagh - Gostyn", "1"],
  ["Ardagh - Hassloch", "0.66"],
  ["Ardagh - Hermsdorf", "0.66"],
  ["Ardagh - Houston", "1"],
  ["Ardagh - Huron", "0"],
  ["Ardagh - Jacarei", "1"],
  ["Ardagh - Kenya", "1"],
  ["Ardagh - La Ciotat", "0.66"],
  ["Ardagh - Limmared", "0.14"],
  ["Ardagh - Manaus", "1"],
  ["Ardagh - Nienburg a-d Weser", "1"],
  ["Ardagh - Nigel", "1"],
  ["Ardagh - Nigeria", "0.8"],
  ["Ardagh - Obernkirchen", "1"],
  ["Ardagh - Oss", "0.66"],
  ["Ardagh - Pevely", "0.83"],
  ["Ardagh - Radomsko", "0.66"],
  ["Ardagh - Rockware Barnsley", "1"],
  ["Ardagh - Rockware Knottingley", "1"],
  ["Ardagh - Rugby", "0.66"],
  ["Ardagh - Sapulpa", "0.83"],
  ["Ardagh - Valdemorillo", "0.66"],
  ["Ardagh - Valparaiso", ""],
  ["Ardagh - Wadeville", "1"],
  ["Ardagh - Weissenthurm", "0.66"],
  ["Ardagh - Winston Salem", "1"],
  ["Ardagh - Wrexham", "0.83"],
  ["Ardagh - Wyszkow", "1"],
];

const workbookSample = (): SupplierComplianceInputRow[] =>
  qualityDocsWorkbookRows.map(([supplier, supplierCompliancePercent], index) => ({
    ...emptyRow(`quality-docs-${index}`),
    supplier,
    parentSupplier: "Ardagh Group",
    zone: "Global",
    country: "Multiple",
    supplierCompliancePercent,
    sourceSystem: "Quality_KPI.xlsx",
    period: "Workbook sample",
  }));

const complianceRow = (
  id: string,
  supplier: string,
  parentSupplier: string,
  zone: string,
  country: string,
  supplierCompliancePercent: string,
): SupplierComplianceInputRow => ({
  ...emptyRow(id),
  supplier,
  parentSupplier,
  zone,
  country,
  supplierCompliancePercent,
});

const rawCountRow = (
  id: string,
  supplier: string,
  parentSupplier: string,
  zone: string,
  country: string,
  completedDocuments: number,
  requiredDocuments: number,
): SupplierComplianceInputRow => ({
  ...emptyRow(id),
  supplier,
  parentSupplier,
  zone,
  country,
  completedDocuments: String(completedDocuments),
  requiredDocuments: String(requiredDocuments),
});

const normalSpreadSample = (): SupplierComplianceInputRow[] => [
  complianceRow("normal-a", "Supplier A", "Parent Alpha", "North", "US", "72%"),
  complianceRow("normal-b", "Supplier B", "Parent Alpha", "North", "US", "80%"),
  complianceRow("normal-c", "Supplier C", "Parent Beta", "South", "MX", "84.6%"),
  complianceRow("normal-d", "Supplier D", "Parent Beta", "South", "BR", "90%"),
  complianceRow("normal-e", "Supplier E", "Parent Gamma", "West", "CO", "95%"),
  complianceRow("normal-f", "Supplier F", "Parent Gamma", "West", "CO", "100%"),
];

const weakGroupSample = (): SupplierComplianceInputRow[] => [
  complianceRow("weak-a", "Supplier A", "Parent Alpha", "North", "US", "40%"),
  complianceRow("weak-b", "Supplier B", "Parent Alpha", "North", "US", "50%"),
  complianceRow("weak-c", "Supplier C", "Parent Beta", "South", "MX", "60%"),
  complianceRow("weak-d", "Supplier D", "Parent Beta", "South", "BR", "70%"),
];

const strongGroupSample = (): SupplierComplianceInputRow[] => [
  complianceRow("strong-a", "Supplier A", "Parent Alpha", "North", "US", "90%"),
  complianceRow("strong-b", "Supplier B", "Parent Alpha", "North", "US", "95%"),
  complianceRow("strong-c", "Supplier C", "Parent Beta", "South", "MX", "100%"),
];

const identicalAboveTargetSample = (): SupplierComplianceInputRow[] => [
  complianceRow("same-high-a", "Supplier A", "Parent Alpha", "North", "US", "100%"),
  complianceRow("same-high-b", "Supplier B", "Parent Alpha", "North", "US", "100%"),
  complianceRow("same-high-c", "Supplier C", "Parent Beta", "South", "MX", "100%"),
];

const identicalBelowTargetSample = (): SupplierComplianceInputRow[] => [
  complianceRow("same-mid-a", "Supplier A", "Parent Alpha", "North", "US", "85%"),
  complianceRow("same-mid-b", "Supplier B", "Parent Alpha", "North", "US", "85%"),
  complianceRow("same-mid-c", "Supplier C", "Parent Beta", "South", "MX", "85%"),
];

const missingVsZeroSample = (): SupplierComplianceInputRow[] => [
  complianceRow("missing-a", "Supplier A", "Parent Alpha", "North", "US", ""),
  complianceRow("missing-b", "Supplier B", "Parent Alpha", "North", "US", "70%"),
  {
    ...complianceRow("missing-c", "Supplier C", "Parent Beta", "South", "MX", ""),
    kpiApplicability: "Not Applicable",
  },
];

const parentRawCountsSample = (): SupplierComplianceInputRow[] => [
  rawCountRow("raw-a", "Ardagh Child 1", "Ardagh", "Global", "Multiple", 90, 100),
  rawCountRow("raw-b", "Ardagh Child 2", "Ardagh", "Global", "Multiple", 50, 100),
  rawCountRow("raw-c", "Ardagh Child 3", "Ardagh", "Global", "Multiple", 10, 10),
];

const inputFields: Array<{
  key: keyof SupplierComplianceInputRow;
  label: string;
  width: string;
  type?: string;
  options?: Array<SupplierComplianceInputRow[keyof SupplierComplianceInputRow]>;
}> = [
  { key: "supplier", label: "Supplier", width: "180px" },
  { key: "parentSupplier", label: "Parent Supplier", width: "160px" },
  { key: "zone", label: "Zone", width: "120px" },
  { key: "country", label: "Country", width: "120px" },
  {
    key: "kpiApplicability",
    label: "KPI Applicability",
    width: "155px",
    options: ["Applicable", "Not Applicable"],
  },
  { key: "supplierCompliancePercent", label: "Supplier Compliance %", width: "170px" },
  { key: "completedDocuments", label: "Completed Documents", width: "170px", type: "number" },
  { key: "requiredDocuments", label: "Required Documents", width: "160px", type: "number" },
  { key: "sourceSystem", label: "Source System", width: "150px" },
  { key: "refreshDate", label: "Refresh Date", width: "140px", type: "date" },
  { key: "dataOwner", label: "Data Owner", width: "140px" },
  { key: "period", label: "Period", width: "130px" },
];

const percent = (value: number | null, digits = 1) =>
  value === null || !Number.isFinite(value) ? "-" : `${(value * 100).toFixed(digits)}%`;

const numeric = (value: number | null, digits = 2) =>
  value === null || !Number.isFinite(value) ? "-" : value.toFixed(digits);

const countValue = (value: number | null) =>
  value === null || !Number.isFinite(value)
    ? "-"
    : Number.isInteger(value)
      ? String(value)
      : value.toFixed(2);

const formatRank = (value: number | null) =>
  value === null || !Number.isFinite(value)
    ? "-"
    : Number.isInteger(value)
      ? String(value)
      : value.toFixed(1);

const displayText = (value: string, fallback: string) => value.trim() || fallback;

const rollupAggregationComment = (
  <>
    Zone and Parent Supplier rollups first group the supplier rows by the selected level.
    If every contributing supplier has raw document counts, the app sums Completed
    Documents and Required Documents, then calculates Compliance % as total completed
    divided by total required. If raw counts are not available for all suppliers, the
    rollup uses a simple average of each supplier's Compliance % Used and marks the
    result as a proxy calculation; in that case Calculated Compliance % stays blank
    because there is no true count-based rollup. Compliance % Used is the final
    percentage passed into ranking and scoring: it equals Calculated Compliance %
    when raw counts exist, otherwise it is the average of the valid supplier-level
    Compliance % Used values. For example, a rollup can show Calculated Compliance %
    as blank but Compliance % Used as 82.07% when the 82.07% came from averaging the
    contributing suppliers' valid compliance percentages.
  </>
);

const supplierExportRows = (rows: ScoredComplianceRow[]) => [
  [
    "Supplier",
    "Parent Supplier",
    "Zone",
    "Country",
    "Provided Compliance %",
    "Completed Documents",
    "Required Documents",
    "Calculated Compliance %",
    "Compliance % Used",
    "Rank Descending",
    "Percentile %",
    "Critical Floor %",
    "Target %",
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
    percent(row.providedCompliance, 2),
    countValue(row.completedDocuments),
    countValue(row.requiredDocuments),
    percent(row.calculatedCompliance, 2),
    percent(row.complianceUsed, 2),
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

const rollupExportRows = (rows: RollupComplianceRow[], label: string) => [
  [
    label,
    "Parent Supplier",
    "Zone",
    "Country",
    "Completed Documents",
    "Required Documents",
    "Calculated Compliance %",
    "Compliance % Used",
    "Rank Descending",
    "Percentile %",
    "Critical Floor %",
    "Target %",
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
    countValue(row.completedDocuments),
    countValue(row.requiredDocuments),
    percent(row.calculatedCompliance, 2),
    percent(row.complianceUsed, 2),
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

function ComplianceKpiPage() {
  const [rows, setRows] = useState<SupplierComplianceInputRow[]>(workbookSample);
  const [uploadMessage, setUploadMessage] = useState("");
  const [config, setConfig] = useState<ComplianceConfig>({
    maxScore: 10,
    criticalFloor: 0.8,
    target: 0.9,
    formulaMode: "strict",
    cohortLevel: "Supplier",
  });
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const detectedInput = useMemo(() => detectComplianceInputMode(rows), [rows]);
  const configErrors = useMemo(() => validateConfig(config), [config]);
  const configIsValid = configErrors.length === 0;

  const supplierScores = useMemo(
    () => (configIsValid ? calculateSupplierScores(rows, config) : []),
    [rows, config, configIsValid],
  );

  const parentRollup = useMemo(
    () => (configIsValid ? calculateParentRollup(rows, config) : []),
    [rows, config, configIsValid],
  );

  const zoneRollup = useMemo(
    () => (configIsValid ? calculateZoneRollup(rows, config) : []),
    [rows, config, configIsValid],
  );

  const updateRow = (
    id: string,
    field: keyof SupplierComplianceInputRow,
    value: SupplierComplianceInputRow[keyof SupplierComplianceInputRow],
  ) => {
    setRows((currentRows) =>
      currentRows.map((row) => (row.id === id ? { ...row, [field]: value } : row)),
    );
  };

  const updateNumericConfig = (
    field: "maxScore" | "criticalFloor" | "target",
    value: string,
    scale = 1,
  ) => {
    setConfig((currentConfig) => ({
      ...currentConfig,
      [field]: value === "" ? Number.NaN : Number(value) / scale,
    }));
  };

  const addRow = () => {
    setRows((currentRows) => [...currentRows, emptyRow(`compliance-manual-${Date.now()}`)]);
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
    const parsedRows = parseSupplierComplianceRowsFromCsv(text);

    if (parsedRows.length === 0) {
      setUploadMessage("No supplier compliance rows were found in the CSV.");
      return;
    }

    setRows(parsedRows);
    setUploadMessage(`${parsedRows.length} compliance rows loaded from ${file.name}.`);
    event.target.value = "";
  };

  const exportResults = () => {
    const csv = toCsv([
      ["Config Values Used"],
      ["Max Score", config.maxScore],
      ["Critical Floor %", percent(config.criticalFloor, 2)],
      ["Target %", percent(config.target, 2)],
      ["Formula Mode", formulaModeLabel(config.formulaMode)],
      ["Percentile Cohort Level", config.cohortLevel],
      [],
      ["Assumptions and Data Quality Flags"],
      ["Supplier Docs % Complete from Quality_KPI.xlsx is mapped to Supplier Compliance %."],
      ["If raw counts exist, Compliance % is calculated from Completed Documents / Required Documents."],
      ["Parent and Zone rollups aggregate raw counts first when every contributing row has raw counts."],
      ["If raw counts are unavailable, Parent and Zone rollups use a proxy simple average and are flagged."],
      [],
      ["Supplier Level Results"],
      ...supplierExportRows(supplierScores),
      [],
      ["Parent Rollup"],
      ...rollupExportRows(parentRollup, "Parent Supplier"),
      [],
      ["Zone Rollup"],
      ...rollupExportRows(zoneRollup, "Zone"),
    ]);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "supplier-compliance-scoring-results.csv";
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <section className="top-bar">
        <div>
          <p className="eyebrow">Quality KPI Prototype</p>
          <h1>Supplier Compliance % Scoring</h1>
          <p className="kpi-value-note">
            Value = Completed Documents / Required Documents &mdash; or direct Compliance % if document counts are unavailable.
          </p>
        </div>
        <div className="header-actions">
          <button type="button" onClick={() => setRows(workbookSample())}>
            Load Quality_KPI Docs %
          </button>
          <button type="button" onClick={() => setRows(normalSpreadSample())}>
            Normal Spread
          </button>
          <button type="button" onClick={() => setRows(weakGroupSample())}>
            Weak Group
          </button>
          <button type="button" onClick={() => setRows(strongGroupSample())}>
            Strong Group
          </button>
          <button type="button" onClick={() => setRows(identicalAboveTargetSample())}>
            Identical 100%
          </button>
          <button type="button" onClick={() => setRows(identicalBelowTargetSample())}>
            Identical 85%
          </button>
          <button type="button" onClick={() => setRows(missingVsZeroSample())}>
            Missing vs Zero
          </button>
          <button type="button" onClick={() => setRows(parentRawCountsSample())}>
            Parent Raw Counts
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
            <span>Critical Floor %</span>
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
            <span>Target %</span>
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
            <span>Formula Mode</span>
            <select
              value={config.formulaMode}
              onChange={(event) =>
                setConfig((currentConfig) => ({
                  ...currentConfig,
                  formulaMode: event.target.value as ComplianceFormulaMode,
                }))
              }
            >
              <option value="strict">Strict Percentile x Attainment</option>
              <option value="softStretch">Softer Percentile Stretch</option>
            </select>
          </label>
          <label>
            <span>Percentile Cohort Level</span>
            <select
              value={config.cohortLevel}
              onChange={(event) =>
                setConfig((currentConfig) => ({
                  ...currentConfig,
                  cohortLevel: event.target.value as ComplianceConfig["cohortLevel"],
                }))
              }
            >
              <option value="Supplier">Supplier</option>
              <option value="Parent">Parent</option>
              <option value="Zone">Zone</option>
            </select>
          </label>
          <div className="formula-callout compact-callout">
            <p>Critical Floor is the minimum acceptable compliance level.</p>
            <p>Target is where absolute attainment becomes full.</p>
            <p>Use 90% for BRD-style high performance or 100% for strict compliance.</p>
          </div>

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
                Quality_KPI Supplier Docs % Complete is used as Supplier Compliance %.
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
                                  .value as SupplierComplianceInputRow[keyof SupplierComplianceInputRow],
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
                              field.key === "supplierCompliancePercent"
                                ? "0.846 / 84.6 / 84.6%"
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
        <summary>How Supplier Compliance % Earned Score Is Calculated</summary>
        <div className="formula-ribbon" aria-label="Supplier compliance formula summary">
          <div>
            <span>1. Earned Score</span>
            <strong>
              {config.formulaMode === "strict"
                ? "Max Score × Percentile × Attainment"
                : "Max Score × Attainment × (70% + 30% × Percentile)"}
            </strong>
          </div>
          <div>
            <span>2. Attainment</span>
            <strong>
              (Compliance &minus; Critical Floor) / (Target &minus; Critical Floor), clamped 0&ndash;1
            </strong>
          </div>
          <div>
            <span>3. Percentile</span>
            <strong>(N &minus; Rank) / (N &minus; 1). Rank 1 = best = 100th percentile.</strong>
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
            <li><strong>Normalize Compliance % to 0-100%.</strong> Values like 0.846 and 84.6 both display as 84.60%.</li>
            <li><strong>Rank descending.</strong> Highest compliance gets Rank 1 and 100th percentile.</li>
            <li><strong>Attainment = (Compliance % - Critical Floor) / (Target - Critical Floor).</strong> It is capped between 0 and 1.</li>
            <li><strong>Percentile differentiates peers.</strong> The attainment gate prevents weak compliance from being rewarded just because the peer group is weak.</li>
            <li><strong>Parent and Zone aggregate counts first when raw counts exist.</strong> If counts are missing, the rollup is flagged as proxy only.</li>
          </ul>
        </details>
      </details>

      <details className="formula-panel collapsible-section" open>
        <summary>Why This Method Is Needed</summary>
        <ol>
          <li>Threshold scoring hides differences. 90% and 100% may look equal in a bucketed model.</li>
          <li>Pure percentile can reward poor performance when every supplier is weak.</li>
          <li>Missing Compliance is a data issue, not the same as a real zero score.</li>
          <li>Parent and Zone rollups require raw aggregation when document counts exist.</li>
          <li>Every score traces back to compliance, percentile, floor, target, attainment, and earned score.</li>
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
              <div className="rollup-comment" role="note">
                <strong>Aggregation comment</strong>
                <p>{rollupAggregationComment}</p>
              </div>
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

      <details className="formula-panel collapsible-section">
        <summary>Edge-Case Scenario Examples</summary>
        <ol>
          <li>Normal Spread shows low, partial, at-target, and 100% suppliers in one cohort.</li>
          <li>Weak Group proves that the best supplier below the floor still receives zero attainment.</li>
          <li>Strong Group shows 90%, 95%, and 100% do not receive identical strict scores.</li>
          <li>Identical 100% and Identical 85% trigger the no-variance percentile rule.</li>
          <li>Missing vs Zero keeps blank, below-floor, and not-applicable suppliers separate.</li>
          <li>Parent Raw Counts proves rollups use 150 / 210 = 71.43%, not a simple average of 90%, 50%, and 100%.</li>
        </ol>
      </details>
    </>
  );
}

function SupplierResults({ rows }: { rows: ScoredComplianceRow[] }) {
  return (
    <div className="table-frame">
      <table className="data-table results-table compliance-results-table">
        <thead>
          <tr>
            <th>Supplier</th>
            <th>Parent Supplier</th>
            <th>Zone</th>
            <th>Country</th>
            <th>Provided Compliance %</th>
            <th>Completed Documents</th>
            <th>Required Documents</th>
            <th>Calculated Compliance %</th>
            <th>Compliance % Used</th>
            <th>Rank Descending</th>
            <th>Percentile %</th>
            <th>Critical Floor %</th>
            <th>Target %</th>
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
              <td>{percent(row.providedCompliance, 2)}</td>
              <td>{countValue(row.completedDocuments)}</td>
              <td>{countValue(row.requiredDocuments)}</td>
              <td>{percent(row.calculatedCompliance, 2)}</td>
              <td>{percent(row.complianceUsed, 2)}</td>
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
  rows: RollupComplianceRow[];
  label: string;
}) {
  return (
    <div className="table-frame">
      <table className="data-table results-table compliance-results-table">
        <thead>
          <tr>
            <th>{label}</th>
            <th>Parent Supplier</th>
            <th>Zone</th>
            <th>Country</th>
            <th>Completed Documents</th>
            <th>Required Documents</th>
            <th>Calculated Compliance %</th>
            <th>Compliance % Used</th>
            <th>Rank Descending</th>
            <th>Percentile %</th>
            <th>Critical Floor %</th>
            <th>Target %</th>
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
              <td>{countValue(row.completedDocuments)}</td>
              <td>{countValue(row.requiredDocuments)}</td>
              <td>{percent(row.calculatedCompliance, 2)}</td>
              <td>{percent(row.complianceUsed, 2)}</td>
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
              <td className="explanation-cell">{row.sourceStatus}</td>
              <td>{row.contributingSuppliers}</td>
              <td className="explanation-cell">{row.explanation}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const statusClass = (status: ScoredComplianceRow["scoreStatus"]) => {
  if (status === "Valid") {
    return "status-valid";
  }

  if (status === "Zero Score") {
    return "status-floor";
  }

  if (status === "Invalid Data") {
    return "status-invalid";
  }

  if (status === "Proxy Calculation" || status === "Single Observation" || status === "No Variance") {
    return "status-note";
  }

  return "status-na";
};

const rowClass = (status: ScoredComplianceRow["scoreStatus"]) => {
  if (status === "Invalid Data") {
    return "invalid-row";
  }

  if (status === "Not Applicable" || status === "Missing Compliance") {
    return "not-applicable-row";
  }

  return "";
};

export default ComplianceKpiPage;
