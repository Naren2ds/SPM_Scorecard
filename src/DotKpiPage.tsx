import { useMemo, useRef, useState } from "react";
import {
  calculateParentRollup,
  calculateZoneRollup,
  scoreSupplierRows,
  validateConfig,
  validateRows,
} from "./scoring";
import { parseSupplierRowsFromCsv, toCsv } from "./csv";
import { DOT_WORKBOOK_ROWS } from "./dotWorkbookData";
import type {
  CohortLevel,
  KpiConfig,
  RollupRow,
  ScoredKpiRow,
  SupplierKpiInputRow,
} from "./types";

const emptyRow = (id: string): SupplierKpiInputRow => ({
  id,
  supplier: "",
  parentSupplier: "",
  zone: "",
  country: "",
  kpiApplicability: "Applicable",
  dotPercent: "",
  onTimePoLines: "",
  totalDeliveredPoLines: "",
  x1DelayedOver30Days: "",
  x2EarlyOver30Days: "",
});

const weakSample = (): SupplierKpiInputRow[] => [
  {
    ...emptyRow("weak-a"),
    supplier: "Supplier A",
    parentSupplier: "Northstar Foods",
    zone: "North",
    country: "US",
    onTimePoLines: "200",
    totalDeliveredPoLines: "490",
    x1DelayedOver30Days: "10",
    x2EarlyOver30Days: "1",
  },
  {
    ...emptyRow("weak-b"),
    supplier: "Supplier B",
    parentSupplier: "Northstar Foods",
    zone: "North",
    country: "US",
    onTimePoLines: "360",
    totalDeliveredPoLines: "790",
    x1DelayedOver30Days: "10",
    x2EarlyOver30Days: "1",
  },
  {
    ...emptyRow("weak-c"),
    supplier: "Supplier C",
    parentSupplier: "Harvest Group",
    zone: "South",
    country: "MX",
    onTimePoLines: "500",
    totalDeliveredPoLines: "990",
    x1DelayedOver30Days: "10",
    x2EarlyOver30Days: "1",
  },
  {
    ...emptyRow("weak-d"),
    supplier: "Supplier D",
    parentSupplier: "Harvest Group",
    zone: "South",
    country: "BR",
    onTimePoLines: "900",
    totalDeliveredPoLines: "1490",
    x1DelayedOver30Days: "10",
    x2EarlyOver30Days: "1",
  },
];

const strongSample = (): SupplierKpiInputRow[] => [
  {
    ...emptyRow("strong-a"),
    supplier: "Supplier A",
    parentSupplier: "Northstar Foods",
    zone: "North",
    country: "US",
    onTimePoLines: "440",
    totalDeliveredPoLines: "490",
    x1DelayedOver30Days: "10",
    x2EarlyOver30Days: "1",
  },
  {
    ...emptyRow("strong-b"),
    supplier: "Supplier B",
    parentSupplier: "Northstar Foods",
    zone: "North",
    country: "US",
    onTimePoLines: "720",
    totalDeliveredPoLines: "790",
    x1DelayedOver30Days: "10",
    x2EarlyOver30Days: "1",
  },
  {
    ...emptyRow("strong-c"),
    supplier: "Supplier C",
    parentSupplier: "Harvest Group",
    zone: "South",
    country: "MX",
    onTimePoLines: "1104",
    totalDeliveredPoLines: "1190",
    x1DelayedOver30Days: "10",
    x2EarlyOver30Days: "1",
  },
  {
    ...emptyRow("strong-d"),
    supplier: "Supplier D",
    parentSupplier: "Harvest Group",
    zone: "South",
    country: "BR",
    onTimePoLines: "1520",
    totalDeliveredPoLines: "1590",
    x1DelayedOver30Days: "10",
    x2EarlyOver30Days: "1",
  },
  {
    ...emptyRow("strong-e"),
    supplier: "Supplier E",
    parentSupplier: "Summit Supply",
    zone: "West",
    country: "CO",
    onTimePoLines: "1960",
    totalDeliveredPoLines: "1990",
    x1DelayedOver30Days: "10",
    x2EarlyOver30Days: "1",
  },
];

const mixedSample = (): SupplierKpiInputRow[] => [
  // Very weak (~42%)
  {
    ...emptyRow("mix-a"),
    supplier: "Supplier A",
    parentSupplier: "Northstar Foods",
    zone: "North",
    country: "US",
    onTimePoLines: "210",
    totalDeliveredPoLines: "500",
    x1DelayedOver30Days: "45",
    x2EarlyOver30Days: "8",
  },
  // Weak (~58%)
  {
    ...emptyRow("mix-b"),
    supplier: "Supplier B",
    parentSupplier: "Northstar Foods",
    zone: "North",
    country: "CA",
    onTimePoLines: "290",
    totalDeliveredPoLines: "500",
    x1DelayedOver30Days: "30",
    x2EarlyOver30Days: "5",
  },
  // Below floor (~67%)
  {
    ...emptyRow("mix-c"),
    supplier: "Supplier C",
    parentSupplier: "Harvest Group",
    zone: "South",
    country: "MX",
    onTimePoLines: "670",
    totalDeliveredPoLines: "1000",
    x1DelayedOver30Days: "20",
    x2EarlyOver30Days: "4",
  },
  // Near floor (~73%)
  {
    ...emptyRow("mix-d"),
    supplier: "Supplier D",
    parentSupplier: "Harvest Group",
    zone: "South",
    country: "BR",
    onTimePoLines: "730",
    totalDeliveredPoLines: "1000",
    x1DelayedOver30Days: "15",
    x2EarlyOver30Days: "3",
  },
  // At floor (~82%)
  {
    ...emptyRow("mix-e"),
    supplier: "Supplier E",
    parentSupplier: "Summit Supply",
    zone: "West",
    country: "CO",
    onTimePoLines: "820",
    totalDeliveredPoLines: "1000",
    x1DelayedOver30Days: "10",
    x2EarlyOver30Days: "2",
  },
  // Mid-range (~85%)
  {
    ...emptyRow("mix-f"),
    supplier: "Supplier F",
    parentSupplier: "Summit Supply",
    zone: "West",
    country: "CL",
    onTimePoLines: "850",
    totalDeliveredPoLines: "1000",
    x1DelayedOver30Days: "8",
    x2EarlyOver30Days: "2",
  },
  // Near target (~88%)
  {
    ...emptyRow("mix-g"),
    supplier: "Supplier G",
    parentSupplier: "Apex Logistics",
    zone: "East",
    country: "DE",
    onTimePoLines: "880",
    totalDeliveredPoLines: "1000",
    x1DelayedOver30Days: "6",
    x2EarlyOver30Days: "2",
  },
  // Above target (~93%)
  {
    ...emptyRow("mix-h"),
    supplier: "Supplier H",
    parentSupplier: "Apex Logistics",
    zone: "East",
    country: "FR",
    onTimePoLines: "930",
    totalDeliveredPoLines: "1000",
    x1DelayedOver30Days: "4",
    x2EarlyOver30Days: "1",
  },
  // Strong (~97%)
  {
    ...emptyRow("mix-i"),
    supplier: "Supplier I",
    parentSupplier: "Global Brew Co",
    zone: "Europe",
    country: "BE",
    onTimePoLines: "970",
    totalDeliveredPoLines: "1000",
    x1DelayedOver30Days: "2",
    x2EarlyOver30Days: "1",
  },
  // Excellent (~99%)
  {
    ...emptyRow("mix-j"),
    supplier: "Supplier J",
    parentSupplier: "Global Brew Co",
    zone: "Europe",
    country: "NL",
    onTimePoLines: "990",
    totalDeliveredPoLines: "1000",
    x1DelayedOver30Days: "1",
    x2EarlyOver30Days: "0",
  },
];

const dotFields: Array<{
  key: keyof SupplierKpiInputRow;
  label: string;
  width: string;
  type?: string;
  options?: Array<SupplierKpiInputRow[keyof SupplierKpiInputRow]>;
}> = [
  { key: "supplier", label: "Supplier", width: "150px" },
  { key: "parentSupplier", label: "Parent Supplier", width: "165px" },
  { key: "zone", label: "Zone", width: "110px" },
  { key: "country", label: "Country", width: "110px" },
  {
    key: "kpiApplicability",
    label: "KPI Applicability",
    width: "155px",
    options: ["Applicable", "Not Applicable"],
  },
  { key: "dotPercent", label: "DOT % Override", width: "135px" },
  { key: "onTimePoLines", label: "On-Time PO Lines", width: "130px", type: "number" },
  {
    key: "totalDeliveredPoLines",
    label: "Total Delivered PO Lines",
    width: "160px",
    type: "number",
  },
  {
    key: "x1DelayedOver30Days",
    label: "X1 Delayed Over 30 Days",
    width: "165px",
    type: "number",
  },
  {
    key: "x2EarlyOver30Days",
    label: "X2 Early Over 30 Days",
    width: "160px",
    type: "number",
  },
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

const supplierExportRows = (rows: ScoredKpiRow[]) => [
  [
    "Supplier",
    "Parent Supplier",
    "Zone",
    "Country",
    "KPI Applicability",
    "DOT Normalized %",
    "Rank Descending",
    "Scoring Percentile %",
    "Attainment Factor",
    "Max Score",
    "Earned Score",
    "Score %",
    "Critical Floor %",
    "Target %",
    "Score Status",
    "Explanation",
  ],
  ...rows.map((row) => [
    displayText(row.supplier, `Row ${row.rowNumber}`),
    displayText(row.parentSupplier, "Unassigned"),
    displayText(row.zone, "Unassigned"),
    displayText(row.country, "Unassigned"),
    row.kpiApplicability,
    percent(row.normalizedDot, 2),
    formatRank(row.rankDescending),
    percent(row.percentile, 2),
    numeric(row.attainmentFactor, 4),
    numeric(row.maxScore, 2),
    numeric(row.earnedScore, 2),
    percent(row.scorePercent, 2),
    percent(row.criticalFloor, 2),
    percent(row.target, 2),
    row.scoreStatus,
    row.explanation,
  ]),
];

const rollupExportRows = (rows: RollupRow[], label: string) => [
  [
    label,
    "Parent Supplier",
    "Zone",
    "Country",
    "DOT Normalized %",
    "Rank Descending",
    "Scoring Percentile %",
    "Attainment Factor",
    "Max Score",
    "Earned Score",
    "Score %",
    "Critical Floor %",
    "Target %",
    "Score Status",
    "Source Status",
    "Contributing Rows",
    "Explanation",
  ],
  ...rows.map((row) => [
    row.label,
    row.parentSupplier,
    row.zone,
    row.country,
    percent(row.normalizedDot, 2),
    formatRank(row.rankDescending),
    percent(row.percentile, 2),
    numeric(row.attainmentFactor, 4),
    numeric(row.maxScore, 2),
    numeric(row.earnedScore, 2),
    percent(row.scorePercent, 2),
    percent(row.criticalFloor, 2),
    percent(row.target, 2),
    row.scoreStatus,
    row.sourceStatus,
    row.contributingRows,
    row.explanation,
  ]),
];

function DotKpiPage() {
  const [rows, setRows] = useState<SupplierKpiInputRow[]>(mixedSample);
  const [uploadMessage, setUploadMessage] = useState("");
  const [config, setConfig] = useState<KpiConfig>({
    maxScore: 15,
    criticalFloor: 0.7,
    target: 0.85,
    cohortLevel: "Supplier",
    formulaMode: "softStretch",
  });
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const configErrors = useMemo(() => validateConfig(config), [config]);
  const configIsValid = configErrors.length === 0;
  const inputAssessments = useMemo(() => validateRows(rows), [rows]);
  const inputAssessmentById = useMemo(
    () => new Map(inputAssessments.map((assessment) => [assessment.id, assessment])),
    [inputAssessments],
  );

  const supplierScores = useMemo(
    () => (configIsValid ? scoreSupplierRows(rows, config) : []),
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
    field: keyof SupplierKpiInputRow,
    value: SupplierKpiInputRow[keyof SupplierKpiInputRow],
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
    const parsedRows = parseSupplierRowsFromCsv(text);

    if (parsedRows.length === 0) {
      setUploadMessage("No supplier DOT rows were found in the CSV.");
      return;
    }

    setRows(parsedRows);
    setUploadMessage(`${parsedRows.length} supplier DOT rows loaded from ${file.name}.`);
    event.target.value = "";
  };

  const exportResults = () => {
    const csv = toCsv([
      ["DOT Config Values Used"],
      ["Max Score", config.maxScore],
      ["Critical Floor %", percent(config.criticalFloor, 2)],
      ["Target %", percent(config.target, 2)],
      ["Formula Mode", config.formulaMode === "softStretch" ? "Softer Percentile Stretch" : "Strict Percentile x Attainment"],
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
    link.download = "dot-percentile-scoring-results.csv";
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <section className="top-bar kpi-page-heading">
        <div>
          <p className="eyebrow">Delivery KPI Prototype</p>
          <h1>DOT Percentile Scoring</h1>
        </div>
        <div className="header-actions">
          <button type="button" onClick={() => setRows(DOT_WORKBOOK_ROWS)}>
            Load DOT_KPI
          </button>
          <button type="button" onClick={() => setRows(mixedSample())}>
            Load Mixed Sample
          </button>
          <button type="button" onClick={() => setRows(weakSample())}>
            Load Weak Sample
          </button>
          <button type="button" onClick={() => setRows(strongSample())}>
            Load Strong Sample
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
            <span>Percentile Cohort Level</span>
            <select
              value={config.cohortLevel}
              onChange={(event) =>
                setConfig((currentConfig) => ({
                  ...currentConfig,
                  cohortLevel: event.target.value as CohortLevel,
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
                  formulaMode: event.target.value as "softStretch" | "strict",
                }))
              }
            >
              <option value="softStretch">Softer Percentile Stretch</option>
              <option value="strict">Strict Percentile &times; Attainment</option>
            </select>
          </label>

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
                DOT is calculated from raw PO-line values when available. DOT % Override is only a fallback.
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
                  {dotFields.map((field) => (
                    <th key={field.key} style={{ minWidth: field.width }}>
                      {field.label}
                    </th>
                  ))}
                  <th className="calculated-dot-column">Calculated DOT %</th>
                  <th className="row-action">Action</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id}>
                    {dotFields.map((field) => (
                      <td key={field.key}>
                        {field.options ? (
                          <select
                            value={row[field.key]}
                            onChange={(event) =>
                              updateRow(
                                row.id,
                                field.key,
                                event.target
                                  .value as SupplierKpiInputRow[keyof SupplierKpiInputRow],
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
                            onChange={(event) =>
                              updateRow(row.id, field.key, event.target.value)
                            }
                          />
                        )}
                      </td>
                    ))}
                    <td className="calculated-dot-cell">
                      {inputAssessmentById.get(row.id)?.isApplicable === false
                        ? "N/A"
                        : inputAssessmentById.get(row.id)?.isValid === false
                          ? "Invalid"
                          : percent(
                              inputAssessmentById.get(row.id)?.normalizedDot ?? null,
                              2,
                            )}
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

      <details className="formula-panel collapsible-section" open>
        <summary>How DOT Earned Score Is Calculated</summary>
        <div className="formula-ribbon" aria-label="DOT formula summary">
          <div>
            <span>1. DOT Used</span>
            <strong>
              On-Time PO Lines / (Total Delivered PO Lines + 0.99 x X1 + 0.10 x X2)
            </strong>
          </div>
          <div>
            <span>2. Percentile (Descending)</span>
            <strong>
              Percentile = (N &minus; Rank) / (N &minus; 1). Rank 1 = best = 100th percentile.
            </strong>
          </div>
          <div>
            <span>3. Softer Stretch (default)</span>
            <strong>Max Score &times; Attainment &times; (70% + 30% &times; Percentile)</strong>
          </div>
          <div>
            <span>4. Strict Mode</span>
            <strong>Max Score &times; Percentile &times; Attainment</strong>
          </div>
          <div>
            <span>5. Earned Score ({config.formulaMode === "softStretch" ? "Softer Stretch" : "Strict"})</span>
            <strong>
              {config.formulaMode === "softStretch"
                ? `${numeric(config.maxScore, 2)} × Attainment × (70% + 30% × Percentile)`
                : `${numeric(config.maxScore, 2)} × Percentile × Attainment`}
            </strong>
          </div>
        </div>
        <div className="formula-callout">
          <strong>Selected formula:</strong>{" "}
          {config.formulaMode === "softStretch"
            ? `Softer Percentile Stretch — Earned Score = Max Score × Attainment × (70% + 30% × Percentile)`
            : `Strict Percentile × Attainment — Earned Score = Max Score × Percentile × Attainment`}
        </div>
        <details className="formula-details">
          <summary>Show short explanation</summary>
          <ul>
            <li><strong>Raw DOT values are preferred.</strong> DOT % Override is used only when raw PO-line fields are not available.</li>
            <li><strong>Rank valid suppliers within the selected cohort.</strong> Rank 1 is best. Percentile = (N &minus; Rank) / (N &minus; 1). Worst supplier scores 0%, best scores 100%.</li>
            <li><strong>Attainment = (DOT &minus; Critical Floor) / (Target &minus; Critical Floor).</strong> Capped 0&ndash;1. Below floor = 0.</li>
            <li><strong>Softer Stretch:</strong> Max &times; Attainment &times; (0.7 + 0.3 &times; Percentile). Even the lowest-ranked supplier keeps 70% of attainment value.</li>
            <li><strong>Strict:</strong> Max &times; Percentile &times; Attainment. Rank matters fully — last place gets near-zero regardless of absolute DOT.</li>
            <li><strong>Not Applicable and invalid DOT rows are excluded.</strong> They are not treated as zero performance.</li>
          </ul>
        </details>
      </details>

      <details className="formula-panel collapsible-section" open>
        <summary>Why This Method Is Needed</summary>
        <ol>
          <li>Threshold scoring can hide differences between suppliers that are both above or below the same bucket.</li>
          <li>Pure percentile can reward weak performance when every supplier in the cohort is weak.</li>
          <li>The attainment gate prevents below-floor DOT from receiving score just because it ranks well.</li>
          <li>Raw PO-line aggregation keeps high-volume and low-volume suppliers from being averaged incorrectly in rollups.</li>
          <li>Every score traces back to DOT, percentile, floor, target, attainment, and earned score.</li>
        </ol>
      </details>

      <section className="results-panel">
        <h2>Calculation Hierarchy</h2>
        {!configIsValid ? (
          <div className="empty-state">Fix the configuration to calculate scores.</div>
        ) : (
          <div className="calculation-stack">
            <section className="calculation-section">
              <div className="calculation-heading">
                <span className="level-badge">1</span>
                <h3>Supplier Level Calculation</h3>
              </div>
              <SupplierResults rows={supplierScores} />
            </section>

            <section className="calculation-section">
              <div className="calculation-heading">
                <span className="level-badge">2</span>
                <h3>Zone Level Rollup</h3>
              </div>
              <RollupResults rows={zoneRollup} label="Zone" />
            </section>

            <section className="calculation-section">
              <div className="calculation-heading">
                <span className="level-badge">3</span>
                <h3>Parent Level Rollup</h3>
              </div>
              <RollupResults rows={parentRollup} label="Parent Supplier" />
            </section>
          </div>
        )}
      </section>
    </>
  );
}

function SupplierResults({ rows }: { rows: ScoredKpiRow[] }) {
  return (
    <div className="table-frame">
      <table className="data-table results-table">
        <thead>
          <tr>
            <th>Supplier</th>
            <th>Parent Supplier</th>
            <th>Zone</th>
            <th>Country</th>
            <th>KPI Applicability</th>
            <th>DOT Normalized %</th>
            <th>Rank Descending</th>
            <th>Scoring Percentile %</th>
            <th>Attainment Factor</th>
            <th>Max Score</th>
            <th>Earned Score</th>
            <th>Score %</th>
            <th>Critical Floor %</th>
            <th>Target %</th>
            <th>Score Status</th>
            <th>Explanation</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className={rowClass(row.scoreStatus)}>
              <td>{displayText(row.supplier, `Row ${row.rowNumber}`)}</td>
              <td>{displayText(row.parentSupplier, "Unassigned")}</td>
              <td>{displayText(row.zone, "Unassigned")}</td>
              <td>{displayText(row.country, "Unassigned")}</td>
              <td>{row.kpiApplicability}</td>
              <td>{percent(row.normalizedDot, 2)}</td>
              <td>{formatRank(row.rankDescending)}</td>
              <td>{percent(row.percentile, 2)}</td>
              <td>{numeric(row.attainmentFactor, 4)}</td>
              <td>{numeric(row.maxScore, 2)}</td>
              <td>{numeric(row.earnedScore, 2)}</td>
              <td>{percent(row.scorePercent, 2)}</td>
              <td>{percent(row.criticalFloor, 2)}</td>
              <td>{percent(row.target, 2)}</td>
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

function RollupResults({ rows, label }: { rows: RollupRow[]; label: string }) {
  return (
    <div className="table-frame">
      <table className="data-table results-table">
        <thead>
          <tr>
            <th>{label}</th>
            <th>Parent Supplier</th>
            <th>Zone</th>
            <th>Country</th>
            <th>DOT Normalized %</th>
            <th>Rank Descending</th>
            <th>Scoring Percentile %</th>
            <th>Attainment Factor</th>
            <th>Max Score</th>
            <th>Earned Score</th>
            <th>Score %</th>
            <th>Critical Floor %</th>
            <th>Target %</th>
            <th>Score Status</th>
            <th>Source Status</th>
            <th>Contributing Rows</th>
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
              <td>{percent(row.normalizedDot, 2)}</td>
              <td>{formatRank(row.rankDescending)}</td>
              <td>{percent(row.percentile, 2)}</td>
              <td>{numeric(row.attainmentFactor, 4)}</td>
              <td>{numeric(row.maxScore, 2)}</td>
              <td>{numeric(row.earnedScore, 2)}</td>
              <td>{percent(row.scorePercent, 2)}</td>
              <td>{percent(row.criticalFloor, 2)}</td>
              <td>{percent(row.target, 2)}</td>
              <td>
                <span className={`status-pill ${statusClass(row.scoreStatus)}`}>
                  {row.scoreStatus}
                </span>
              </td>
              <td>{row.sourceStatus}</td>
              <td>{row.contributingRows}</td>
              <td className="explanation-cell">{row.explanation}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const rowClass = (status: string) => {
  if (status === "Invalid DOT") {
    return "invalid-row";
  }

  if (status === "Not applicable") {
    return "not-applicable-row";
  }

  return "";
};

const statusClass = (status: string) => {
  if (status === "Invalid DOT") {
    return "status-invalid";
  }
  if (status === "Not applicable") {
    return "status-na";
  }
  if (status === "Below critical floor" || status === "Zero DOT") {
    return "status-floor";
  }
  if (status === "No variance" || status === "Single observation") {
    return "status-note";
  }
  return "status-valid";
};

export default DotKpiPage;
