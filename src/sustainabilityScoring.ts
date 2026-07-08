import type {
  PercentileRank,
  SustainabilityCohortLevel,
  SustainabilityConfig,
  SustainabilityFormulaMode,
  SustainabilityInputRow,
  SustainabilityKpiConfig,
  SustainabilityKpiKey,
  SustainabilityKpiPageRow,
  SustainabilityKpiPageRollupRow,
  SustainabilityKpiScore,
  SustainabilityRollupRow,
  SustainabilityScoreStatus,
  SustainabilityScoredRow,
} from "./sustainabilityTypes";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

const parseNumber = (value: string | number | undefined | null): number | null => {
  if (value === null || value === undefined) return null;
  const cleaned = String(value).replace(/,/g, "").trim();
  if (!cleaned) return null;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
};

const hasText = (value: string | undefined | null): boolean =>
  String(value ?? "").trim().length > 0;

const dimensionValue = (value: string, fallback: string) =>
  value.trim() || fallback;

// ---------------------------------------------------------------------------
// KPI metadata
// ---------------------------------------------------------------------------

export const KPI_LABELS: Record<SustainabilityKpiKey, string> = {
  co2ReductionPotential: "CO\u2082 Reduction Potential",
  supplierMaturity: "Supplier Maturity Score",
  eclipse: "Eclipse Score",
};

export const formulaModeLabel = (mode: SustainabilityFormulaMode): string =>
  mode === "softStretch" ? "Softer Percentile Stretch" : "Strict Percentile \u00d7 Attainment";

// ---------------------------------------------------------------------------
// Value normalization
// ---------------------------------------------------------------------------

export function normalizeSustainabilityValue(
  rawValue: string,
  kpiType: SustainabilityKpiKey,
): { value: number | null; status: SustainabilityScoreStatus; error: string | null } {
  if (!hasText(rawValue)) {
    return { value: null, status: "Missing Data", error: null };
  }

  const parsed = parseNumber(rawValue);
  if (parsed === null) {
    return { value: null, status: "Invalid Data", error: "Value must be numeric." };
  }

  if (kpiType === "co2ReductionPotential") {
    if (parsed < 0) {
      return {
        value: null,
        status: "Invalid Data",
        error: "CO\u2082 Reduction Potential must be \u2265 0.",
      };
    }
    return { value: parsed, status: "Valid", error: null };
  }

  // Supplier Maturity and Eclipse: 0-1 → multiply by 100, 1-100 → use as-is, <0 or >100 → invalid
  if (parsed < 0 || parsed > 100) {
    return {
      value: null,
      status: "Invalid Data",
      error: `${KPI_LABELS[kpiType]} is outside the valid 0\u2013100 range.`,
    };
  }

  const normalized = parsed > 1 ? parsed : parsed * 100;
  return { value: normalized, status: "Valid", error: null };
}

// ---------------------------------------------------------------------------
// Config validation
// ---------------------------------------------------------------------------

export function validateSustainabilityConfig(config: SustainabilityConfig): string[] {
  const errors: string[] = [];

  for (const kpiKey of [
    "co2ReductionPotential",
    "supplierMaturity",
    "eclipse",
  ] as SustainabilityKpiKey[]) {
    const kpiConfig = config[kpiKey];
    const label = KPI_LABELS[kpiKey];

    if (!Number.isFinite(kpiConfig.maxScore) || kpiConfig.maxScore <= 0) {
      errors.push(`${label}: Max Score must be greater than 0.`);
    }

    if (!Number.isFinite(kpiConfig.criticalFloor) || kpiConfig.criticalFloor < 0) {
      errors.push(`${label}: Critical Floor must be \u2265 0.`);
    }

    if (!Number.isFinite(kpiConfig.target) || kpiConfig.target <= 0) {
      errors.push(`${label}: Target must be > 0.`);
    }

    if (
      Number.isFinite(kpiConfig.criticalFloor) &&
      Number.isFinite(kpiConfig.target) &&
      kpiConfig.criticalFloor >= kpiConfig.target
    ) {
      errors.push(`${label}: Critical Floor must be less than Target.`);
    }
  }

  return errors;
}

// ---------------------------------------------------------------------------
// Percentile ranks (descending — highest value = Rank 1 = 100th percentile)
// ---------------------------------------------------------------------------

export function calculatePercentileRanks(
  rows: Array<{ id: string; value: number }>,
  target: number,
): Map<string, PercentileRank> {
  const result = new Map<string, PercentileRank>();
  const validRows = rows.filter((row) => Number.isFinite(row.value));
  const count = validRows.length;

  if (count === 0) return result;

  if (count === 1) {
    result.set(validRows[0].id, { rank: 1, percentile: 1, note: "single" });
    return result;
  }

  const distinctValues = new Set(validRows.map((row) => row.value.toFixed(12)));
  if (distinctValues.size === 1) {
    const percentile = validRows[0].value >= target ? 1 : 0.5;
    const rank = (count + 1) / 2;
    validRows.forEach((row) => {
      result.set(row.id, { rank, percentile, note: "noVariance" });
    });
    return result;
  }

  const sorted = [...validRows].sort((a, b) => b.value - a.value);
  let cursor = 0;
  while (cursor < sorted.length) {
    const valueKey = sorted[cursor].value.toFixed(12);
    let end = cursor + 1;
    while (end < sorted.length && sorted[end].value.toFixed(12) === valueKey) {
      end += 1;
    }
    const rank = (cursor + 1 + end) / 2;
    const percentile = (count - rank) / (count - 1);
    for (let index = cursor; index < end; index += 1) {
      result.set(sorted[index].id, { rank, percentile, note: "standard" });
    }
    cursor = end;
  }

  return result;
}

// ---------------------------------------------------------------------------
// Attainment factor
// ---------------------------------------------------------------------------

export function calculateAttainmentFactor(
  value: number,
  criticalFloor: number,
  target: number,
): number {
  if (value < criticalFloor) return 0;
  if (value >= target) return 1;
  return clamp((value - criticalFloor) / (target - criticalFloor), 0, 1);
}

// ---------------------------------------------------------------------------
// Earned score
// ---------------------------------------------------------------------------

export function calculateEarnedScore(
  maxScore: number,
  percentile: number,
  attainmentFactor: number,
  formulaMode: SustainabilityFormulaMode,
): number {
  return formulaMode === "softStretch"
    ? maxScore * attainmentFactor * (0.7 + 0.3 * percentile)
    : maxScore * percentile * attainmentFactor;
}

// ---------------------------------------------------------------------------
// Cohort key
// ---------------------------------------------------------------------------

const cohortKeyForRow = (
  row: { category: string; subCategory: string; zone: string },
  cohortLevel: SustainabilityCohortLevel,
): string => {
  const cat = row.category || "Unassigned";
  const sub = row.subCategory || "Unassigned";
  const zone = row.zone || "Unassigned";
  switch (cohortLevel) {
    case "Category":
      return cat;
    case "Sub-category":
      return sub;
    case "Category + Sub-category":
      return `${cat} / ${sub}`;
    case "Zone":
      return zone;
    case "Category + Zone":
      return `${cat} / ${zone}`;
    default:
      return "Global";
  }
};

// ---------------------------------------------------------------------------
// Internal parsed row type
// ---------------------------------------------------------------------------

interface ParsedKpiValue {
  rawValue: number | null;
  status: SustainabilityScoreStatus;
  error: string | null;
}

interface ParsedRow {
  id: string;
  supplierName: string;
  category: string;
  subCategory: string;
  zone: string;
  kpis: Record<SustainabilityKpiKey, ParsedKpiValue>;
}

// ---------------------------------------------------------------------------
// Input row → parsed row
// ---------------------------------------------------------------------------

const parseInputRow = (row: SustainabilityInputRow, index: number): ParsedRow => {
  const co2 = normalizeSustainabilityValue(row.co2ReductionPotential, "co2ReductionPotential");
  const maturity = normalizeSustainabilityValue(row.supplierMaturityScore, "supplierMaturity");
  const eclipse = normalizeSustainabilityValue(row.eclipseScore, "eclipse");

  return {
    id: row.id || `sustainability-${index}`,
    supplierName: dimensionValue(row.supplierName, `Supplier ${index + 1}`),
    category: dimensionValue(row.category, "Unassigned"),
    subCategory: dimensionValue(row.subCategory, "Unassigned"),
    zone: dimensionValue(row.zone, "Unassigned"),
    kpis: {
      co2ReductionPotential: {
        rawValue: row.co2Applicability === "Not Applicable" ? null : co2.value,
        status: row.co2Applicability === "Not Applicable" ? "Not Applicable" : co2.status,
        error: co2.error,
      },
      supplierMaturity: {
        rawValue: row.supplierMaturityApplicability === "Not Applicable" ? null : maturity.value,
        status:
          row.supplierMaturityApplicability === "Not Applicable"
            ? "Not Applicable"
            : maturity.status,
        error: maturity.error,
      },
      eclipse: {
        rawValue: row.eclipseApplicability === "Not Applicable" ? null : eclipse.value,
        status:
          row.eclipseApplicability === "Not Applicable" ? "Not Applicable" : eclipse.status,
        error: eclipse.error,
      },
    },
  };
};

// ---------------------------------------------------------------------------
// Build percentile rank lookup for one KPI
// ---------------------------------------------------------------------------

const buildRanksForKpi = (
  parsedRows: ParsedRow[],
  kpiKey: SustainabilityKpiKey,
  kpiConfig: SustainabilityKpiConfig,
): Map<string, PercentileRank> => {
  const groups = new Map<string, Array<{ id: string; value: number }>>();

  parsedRows.forEach((row) => {
    const kpi = row.kpis[kpiKey];
    if (kpi.status !== "Valid" || kpi.rawValue === null) return;
    const key = cohortKeyForRow(row, kpiConfig.cohortLevel);
    const group = groups.get(key) ?? [];
    group.push({ id: row.id, value: kpi.rawValue });
    groups.set(key, group);
  });

  const allRanks = new Map<string, PercentileRank>();
  groups.forEach((group) => {
    const ranks = calculatePercentileRanks(group, kpiConfig.target);
    ranks.forEach((rank, id) => allRanks.set(id, rank));
  });
  return allRanks;
};

// ---------------------------------------------------------------------------
// Score one KPI for one row
// ---------------------------------------------------------------------------

const scoreKpi = (
  row: ParsedRow,
  kpiKey: SustainabilityKpiKey,
  kpiConfig: SustainabilityKpiConfig,
  rankLookup: Map<string, PercentileRank>,
): SustainabilityKpiScore => {
  const kpi = row.kpis[kpiKey];
  const label = KPI_LABELS[kpiKey];

  if (kpi.status === "Not Applicable") {
    return {
      rawValue: null,
      rankDescending: null,
      percentile: null,
      criticalFloor: kpiConfig.criticalFloor,
      target: kpiConfig.target,
      attainmentFactor: null,
      formulaMode: kpiConfig.formulaMode,
      maxScore: kpiConfig.maxScore,
      earnedScore: null,
      status: "Not Applicable",
      explanation: `${label}: Not Applicable \u2014 excluded from ranking and earned score.`,
    };
  }

  if (kpi.status === "Missing Data") {
    return {
      rawValue: null,
      rankDescending: null,
      percentile: null,
      criticalFloor: kpiConfig.criticalFloor,
      target: kpiConfig.target,
      attainmentFactor: null,
      formulaMode: kpiConfig.formulaMode,
      maxScore: kpiConfig.maxScore,
      earnedScore: null,
      status: "Missing Data",
      explanation: `${label}: Missing Data \u2014 no value provided. Coverage is reduced.`,
    };
  }

  if (kpi.status === "Invalid Data") {
    return {
      rawValue: null,
      rankDescending: null,
      percentile: null,
      criticalFloor: kpiConfig.criticalFloor,
      target: kpiConfig.target,
      attainmentFactor: null,
      formulaMode: kpiConfig.formulaMode,
      maxScore: kpiConfig.maxScore,
      earnedScore: null,
      status: "Invalid Data",
      explanation: `${label}: Invalid Data \u2014 ${kpi.error ?? "value is outside the accepted range."}`,
    };
  }

  if (kpi.rawValue === null) {
    return {
      rawValue: null,
      rankDescending: null,
      percentile: null,
      criticalFloor: kpiConfig.criticalFloor,
      target: kpiConfig.target,
      attainmentFactor: null,
      formulaMode: kpiConfig.formulaMode,
      maxScore: kpiConfig.maxScore,
      earnedScore: null,
      status: "Missing Data",
      explanation: `${label}: Missing Data.`,
    };
  }

  const rank = rankLookup.get(row.id);
  if (!rank) {
    return {
      rawValue: kpi.rawValue,
      rankDescending: null,
      percentile: null,
      criticalFloor: kpiConfig.criticalFloor,
      target: kpiConfig.target,
      attainmentFactor: null,
      formulaMode: kpiConfig.formulaMode,
      maxScore: kpiConfig.maxScore,
      earnedScore: null,
      status: "Invalid Data",
      explanation: `${label}: Unable to calculate percentile rank.`,
    };
  }

  const attainmentFactor = calculateAttainmentFactor(
    kpi.rawValue,
    kpiConfig.criticalFloor,
    kpiConfig.target,
  );
  const earnedScore = calculateEarnedScore(
    kpiConfig.maxScore,
    rank.percentile,
    attainmentFactor,
    kpiConfig.formulaMode,
  );

  const messages: string[] = [];

  if (rank.note === "single") {
    messages.push("Single observation: percentile set to 100%.");
  } else if (rank.note === "noVariance") {
    messages.push("No variance: all suppliers in cohort have the same value.");
  }

  if (attainmentFactor === 0) {
    messages.push(`Below critical floor (${kpiConfig.criticalFloor}): attainment = 0, earned score = 0.`);
  } else if (kpi.rawValue >= kpiConfig.target) {
    messages.push(`Above target (${kpiConfig.target}): full attainment.`);
  } else {
    messages.push(
      `Between floor (${kpiConfig.criticalFloor}) and target (${kpiConfig.target}): partial attainment = ${attainmentFactor.toFixed(4)}.`,
    );
  }

  if (kpiConfig.formulaMode === "softStretch") {
    messages.push(
      `Softer stretch: ${kpiConfig.maxScore.toFixed(2)} \u00d7 ${attainmentFactor.toFixed(4)} \u00d7 (70% + 30% \u00d7 ${(rank.percentile * 100).toFixed(2)}%) = ${earnedScore.toFixed(2)}.`,
    );
  } else {
    messages.push(
      `Strict mode: ${kpiConfig.maxScore.toFixed(2)} \u00d7 ${(rank.percentile * 100).toFixed(2)}% \u00d7 ${attainmentFactor.toFixed(4)} = ${earnedScore.toFixed(2)}.`,
    );
  }

  let status: SustainabilityScoreStatus;
  if (earnedScore === 0) {
    status = "Zero Score";
  } else if (rank.note === "single") {
    status = "Single Observation";
  } else if (rank.note === "noVariance") {
    status = "No Variance";
  } else {
    status = "Valid";
  }

  return {
    rawValue: kpi.rawValue,
    rankDescending: rank.rank,
    percentile: rank.percentile,
    criticalFloor: kpiConfig.criticalFloor,
    target: kpiConfig.target,
    attainmentFactor,
    formulaMode: kpiConfig.formulaMode,
    maxScore: kpiConfig.maxScore,
    earnedScore,
    status,
    explanation: `${label}: ${messages.join(" ")}`,
  };
};

// ---------------------------------------------------------------------------
// Sustainability totals for one row
// ---------------------------------------------------------------------------

const buildSustainabilityTotals = (
  kpiScores: Record<SustainabilityKpiKey, SustainabilityKpiScore>,
  config: SustainabilityConfig,
): {
  sustainabilityEarnedScore: number | null;
  sustainabilityMaxScore: number | null;
  totalExpectedMaxScore: number;
  sustainabilityScorePercent: number | null;
  coveragePercent: number | null;
  overallStatus: SustainabilityScoreStatus;
  explanation: string;
} => {
  const kpiKeys: SustainabilityKpiKey[] = ["co2ReductionPotential", "supplierMaturity", "eclipse"];
  let earnedSum = 0;
  let applicableMaxSum = 0;
  let totalExpectedMax = 0;
  let hasInvalid = false;
  const notes: string[] = [];

  for (const key of kpiKeys) {
    const score = kpiScores[key];
    const maxScore = config[key].maxScore;
    totalExpectedMax += maxScore;

    if (score.status === "Not Applicable") {
      notes.push(`${KPI_LABELS[key]}: Not Applicable.`);
      continue;
    }

    if (score.status === "Missing Data") {
      notes.push(`${KPI_LABELS[key]}: Missing \u2014 coverage reduced.`);
      continue;
    }

    if (score.status === "Invalid Data") {
      hasInvalid = true;
      notes.push(`${KPI_LABELS[key]}: Invalid Data \u2014 excluded.`);
      continue;
    }

    if (score.earnedScore !== null) {
      earnedSum += score.earnedScore;
      applicableMaxSum += maxScore;
    }
  }

  if (applicableMaxSum === 0) {
    return {
      sustainabilityEarnedScore: null,
      sustainabilityMaxScore: null,
      totalExpectedMaxScore: totalExpectedMax,
      sustainabilityScorePercent: null,
      coveragePercent: 0,
      overallStatus: hasInvalid ? "Invalid Data" : "Missing Data",
      explanation: notes.join(" ") || "No applicable KPI data available.",
    };
  }

  const sustainabilityScorePercent = earnedSum / applicableMaxSum;
  const coveragePercent = applicableMaxSum / totalExpectedMax;

  let overallStatus: SustainabilityScoreStatus = "Valid";
  if (hasInvalid) {
    overallStatus = "Invalid Data";
  } else if (earnedSum === 0) {
    overallStatus = "Zero Score";
  }

  const summaryNote =
    notes.length > 0 ? notes.join(" ") : "All applicable Sustainability KPIs scored.";

  return {
    sustainabilityEarnedScore: earnedSum,
    sustainabilityMaxScore: applicableMaxSum,
    totalExpectedMaxScore: totalExpectedMax,
    sustainabilityScorePercent,
    coveragePercent,
    overallStatus,
    explanation: summaryNote,
  };
};

// ---------------------------------------------------------------------------
// Main scoring entry point
// ---------------------------------------------------------------------------

export function calculateSustainabilityScores(
  inputRows: SustainabilityInputRow[],
  config: SustainabilityConfig,
): SustainabilityScoredRow[] {
  const parsedRows = inputRows.map(parseInputRow);

  const co2Ranks = buildRanksForKpi(parsedRows, "co2ReductionPotential", config.co2ReductionPotential);
  const maturityRanks = buildRanksForKpi(parsedRows, "supplierMaturity", config.supplierMaturity);
  const eclipseRanks = buildRanksForKpi(parsedRows, "eclipse", config.eclipse);

  return parsedRows.map((row) => {
    const kpiScores: Record<SustainabilityKpiKey, SustainabilityKpiScore> = {
      co2ReductionPotential: scoreKpi(
        row,
        "co2ReductionPotential",
        config.co2ReductionPotential,
        co2Ranks,
      ),
      supplierMaturity: scoreKpi(row, "supplierMaturity", config.supplierMaturity, maturityRanks),
      eclipse: scoreKpi(row, "eclipse", config.eclipse, eclipseRanks),
    };

    const totals = buildSustainabilityTotals(kpiScores, config);

    return {
      id: row.id,
      supplier: row.supplierName,
      category: row.category,
      subCategory: row.subCategory,
      zone: row.zone,
      kpiScores,
      sustainabilityEarnedScore: totals.sustainabilityEarnedScore,
      sustainabilityMaxScore: totals.sustainabilityMaxScore,
      totalExpectedMaxScore: totals.totalExpectedMaxScore,
      sustainabilityScorePercent: totals.sustainabilityScorePercent,
      coveragePercent: totals.coveragePercent,
      overallStatus: totals.overallStatus,
      explanation: totals.explanation,
    };
  });
}

// ---------------------------------------------------------------------------
// Rollup helpers
// ---------------------------------------------------------------------------

interface RollupGroup {
  key: string;
  label: string;
  category: string;
  subCategory: string;
  zone: string;
  rows: ParsedRow[];
}

const computeKpiAggregation = (
  rows: ParsedRow[],
  kpiKey: SustainabilityKpiKey,
): { total: number | null; average: number | null } => {
  const validValues = rows
    .map((row) => row.kpis[kpiKey])
    .filter((kpi) => kpi.status === "Valid" && kpi.rawValue !== null)
    .map((kpi) => kpi.rawValue as number);

  if (validValues.length === 0) return { total: null, average: null };
  const total = validValues.reduce((sum, v) => sum + v, 0);
  return { total, average: total / validValues.length };
};

const buildRollupKpiScore = (
  id: string,
  averageValue: number | null,
  kpiKey: SustainabilityKpiKey,
  kpiConfig: SustainabilityKpiConfig,
  rankLookup: Map<string, PercentileRank>,
): SustainabilityKpiScore => {
  const label = KPI_LABELS[kpiKey];

  if (averageValue === null) {
    return {
      rawValue: null,
      rankDescending: null,
      percentile: null,
      criticalFloor: kpiConfig.criticalFloor,
      target: kpiConfig.target,
      attainmentFactor: null,
      formulaMode: kpiConfig.formulaMode,
      maxScore: kpiConfig.maxScore,
      earnedScore: null,
      status: "Missing Data",
      explanation: `${label}: No valid data in group.`,
    };
  }

  const rank = rankLookup.get(id);
  if (!rank) {
    return {
      rawValue: averageValue,
      rankDescending: null,
      percentile: null,
      criticalFloor: kpiConfig.criticalFloor,
      target: kpiConfig.target,
      attainmentFactor: null,
      formulaMode: kpiConfig.formulaMode,
      maxScore: kpiConfig.maxScore,
      earnedScore: null,
      status: "Invalid Data",
      explanation: `${label}: Unable to calculate rollup percentile.`,
    };
  }

  const attainmentFactor = calculateAttainmentFactor(
    averageValue,
    kpiConfig.criticalFloor,
    kpiConfig.target,
  );
  const earnedScore = calculateEarnedScore(
    kpiConfig.maxScore,
    rank.percentile,
    attainmentFactor,
    kpiConfig.formulaMode,
  );

  let status: SustainabilityScoreStatus = "Valid";
  if (earnedScore === 0) status = "Zero Score";
  else if (rank.note === "single") status = "Single Observation";
  else if (rank.note === "noVariance") status = "No Variance";

  return {
    rawValue: averageValue,
    rankDescending: rank.rank,
    percentile: rank.percentile,
    criticalFloor: kpiConfig.criticalFloor,
    target: kpiConfig.target,
    attainmentFactor,
    formulaMode: kpiConfig.formulaMode,
    maxScore: kpiConfig.maxScore,
    earnedScore,
    status,
    explanation: `${label} (group avg): Attainment ${attainmentFactor.toFixed(4)}, Percentile ${(rank.percentile * 100).toFixed(2)}%, Earned ${earnedScore.toFixed(2)}.`,
  };
};

const computeRollup = (
  inputRows: SustainabilityInputRow[],
  config: SustainabilityConfig,
  level: "Category / Sub-category" | "Zone",
): SustainabilityRollupRow[] => {
  const parsedRows = inputRows.map(parseInputRow);
  const groups = new Map<string, RollupGroup>();

  parsedRows.forEach((row) => {
    const key =
      level === "Zone" ? row.zone : `${row.category} / ${row.subCategory}`;

    if (!groups.has(key)) {
      groups.set(key, {
        key,
        label: key,
        category: level === "Zone" ? "All" : row.category,
        subCategory: level === "Zone" ? "All" : row.subCategory,
        zone: level === "Zone" ? row.zone : "All",
        rows: [],
      });
    }
    groups.get(key)!.rows.push(row);
  });

  const rollupBase = Array.from(groups.values()).map((group) => {
    const co2Agg = computeKpiAggregation(group.rows, "co2ReductionPotential");
    const maturityAgg = computeKpiAggregation(group.rows, "supplierMaturity");
    const eclipseAgg = computeKpiAggregation(group.rows, "eclipse");

    return {
      id: `rollup-${level.replace(/ /g, "-").toLowerCase()}-${group.key}`,
      group,
      co2Value: co2Agg.average,
      maturityValue: maturityAgg.average,
      eclipseValue: eclipseAgg.average,
      co2Total: co2Agg.total,
      co2Average: co2Agg.average,
      supplierMaturityAverage: maturityAgg.average,
      eclipseAverage: eclipseAgg.average,
      contributingSuppliers: group.rows.length,
    };
  });

  const co2RollupRanks = calculatePercentileRanks(
    rollupBase
      .filter((r) => r.co2Value !== null)
      .map((r) => ({ id: r.id, value: r.co2Value as number })),
    config.co2ReductionPotential.target,
  );

  const maturityRollupRanks = calculatePercentileRanks(
    rollupBase
      .filter((r) => r.maturityValue !== null)
      .map((r) => ({ id: r.id, value: r.maturityValue as number })),
    config.supplierMaturity.target,
  );

  const eclipseRollupRanks = calculatePercentileRanks(
    rollupBase
      .filter((r) => r.eclipseValue !== null)
      .map((r) => ({ id: r.id, value: r.eclipseValue as number })),
    config.eclipse.target,
  );

  return rollupBase.map((base) => {
    const kpiScores: Record<SustainabilityKpiKey, SustainabilityKpiScore> = {
      co2ReductionPotential: buildRollupKpiScore(
        base.id,
        base.co2Value,
        "co2ReductionPotential",
        config.co2ReductionPotential,
        co2RollupRanks,
      ),
      supplierMaturity: buildRollupKpiScore(
        base.id,
        base.maturityValue,
        "supplierMaturity",
        config.supplierMaturity,
        maturityRollupRanks,
      ),
      eclipse: buildRollupKpiScore(
        base.id,
        base.eclipseValue,
        "eclipse",
        config.eclipse,
        eclipseRollupRanks,
      ),
    };

    const totals = buildSustainabilityTotals(kpiScores, config);

    return {
      id: base.id,
      supplier: base.group.label,
      category: base.group.category,
      subCategory: base.group.subCategory,
      zone: base.group.zone,
      kpiScores,
      sustainabilityEarnedScore: totals.sustainabilityEarnedScore,
      sustainabilityMaxScore: totals.sustainabilityMaxScore,
      totalExpectedMaxScore: totals.totalExpectedMaxScore,
      sustainabilityScorePercent: totals.sustainabilityScorePercent,
      coveragePercent: totals.coveragePercent,
      overallStatus: totals.overallStatus,
      explanation: totals.explanation,
      level,
      label: base.group.label,
      co2Total: base.co2Total,
      co2Average: base.co2Average,
      supplierMaturityAverage: base.supplierMaturityAverage,
      eclipseAverage: base.eclipseAverage,
      contributingSuppliers: base.contributingSuppliers,
      aggregationStatus: `${base.contributingSuppliers} supplier(s) aggregated. CO\u2082: sum and average shown. Supplier Maturity and Eclipse Score: average used.`,
    };
  });
};

// ---------------------------------------------------------------------------
// Public rollup exports
// ---------------------------------------------------------------------------

export function calculateCategorySubCategoryRollup(
  inputRows: SustainabilityInputRow[],
  config: SustainabilityConfig,
): SustainabilityRollupRow[] {
  return computeRollup(inputRows, config, "Category / Sub-category");
}

export function calculateZoneRollup(
  inputRows: SustainabilityInputRow[],
  config: SustainabilityConfig,
): SustainabilityRollupRow[] {
  return computeRollup(inputRows, config, "Zone");
}

// ===========================================================================
// Single-KPI scoring functions (used by each individual KPI tab page)
// ===========================================================================

const getKpiRawInput = (
  row: SustainabilityInputRow,
  kpiKey: SustainabilityKpiKey,
): string => {
  if (kpiKey === "co2ReductionPotential") return row.co2ReductionPotential;
  if (kpiKey === "supplierMaturity") return row.supplierMaturityScore;
  return row.eclipseScore;
};

const getKpiApplicability = (
  row: SustainabilityInputRow,
  kpiKey: SustainabilityKpiKey,
): string => {
  if (kpiKey === "co2ReductionPotential") return row.co2Applicability;
  if (kpiKey === "supplierMaturity") return row.supplierMaturityApplicability;
  return row.eclipseApplicability;
};

export function validateSingleKpiConfig(config: SustainabilityKpiConfig): string[] {
  const errors: string[] = [];
  if (!Number.isFinite(config.maxScore) || config.maxScore <= 0) {
    errors.push("Max Score must be greater than 0.");
  }
  if (!Number.isFinite(config.criticalFloor) || config.criticalFloor < 0) {
    errors.push("Critical Floor must be \u2265 0.");
  }
  if (!Number.isFinite(config.target) || config.target <= 0) {
    errors.push("Target must be > 0.");
  }
  if (
    Number.isFinite(config.criticalFloor) &&
    Number.isFinite(config.target) &&
    config.criticalFloor >= config.target
  ) {
    errors.push("Critical Floor must be less than Target.");
  }
  return errors;
}

const buildSingleKpiPageRow = (
  row: SustainabilityInputRow,
  index: number,
  kpiKey: SustainabilityKpiKey,
  config: SustainabilityKpiConfig,
  rankLookup: Map<string, PercentileRank>,
): SustainabilityKpiPageRow => {
  const label = KPI_LABELS[kpiKey];
  const rawInput = getKpiRawInput(row, kpiKey);
  const isApplicable = getKpiApplicability(row, kpiKey) !== "Not Applicable";
  const normalized = normalizeSustainabilityValue(rawInput, kpiKey);
  const id = row.id || `sust-single-${index}`;
  const sup = dimensionValue(row.supplierName, `Supplier ${index + 1}`);
  const cat = dimensionValue(row.category, "Unassigned");
  const sub = dimensionValue(row.subCategory, "Unassigned");
  const zone = dimensionValue(row.zone, "Unassigned");
  const errors = normalized.error && isApplicable ? [normalized.error] : [];
  const normalizedValue = isApplicable ? normalized.value : null;
  const cKey = cohortKeyForRow({ category: cat, subCategory: sub, zone }, config.cohortLevel);

  const base = {
    id,
    supplier: sup,
    category: cat,
    subCategory: sub,
    zone,
    isApplicable,
    rawInput,
    normalizedValue,
    errors,
    cohortKey: cKey,
    criticalFloor: config.criticalFloor,
    target: config.target,
    formulaMode: config.formulaMode,
    maxScore: config.maxScore,
  };

  if (!isApplicable) {
    return {
      ...base,
      rankDescending: null,
      percentile: null,
      attainmentFactor: null,
      earnedScore: null,
      scorePercent: null,
      status: "Not Applicable",
      explanation: `${label}: Not Applicable \u2014 excluded from ranking and earned score.`,
    };
  }

  if (errors.length > 0) {
    return {
      ...base,
      rankDescending: null,
      percentile: null,
      attainmentFactor: null,
      earnedScore: null,
      scorePercent: null,
      status: "Invalid Data",
      explanation: `${label}: Invalid Data \u2014 ${errors.join(" ")}`,
    };
  }

  if (normalizedValue === null) {
    return {
      ...base,
      rankDescending: null,
      percentile: null,
      attainmentFactor: null,
      earnedScore: null,
      scorePercent: null,
      status: "Missing Data",
      explanation: `${label}: Missing Data \u2014 no value provided.`,
    };
  }

  const rank = rankLookup.get(id);
  if (!rank) {
    return {
      ...base,
      rankDescending: null,
      percentile: null,
      attainmentFactor: null,
      earnedScore: null,
      scorePercent: null,
      status: "Invalid Data",
      explanation: `${label}: Unable to calculate percentile rank.`,
    };
  }

  const attainmentFactor = calculateAttainmentFactor(normalizedValue, config.criticalFloor, config.target);
  const earnedScore = calculateEarnedScore(config.maxScore, rank.percentile, attainmentFactor, config.formulaMode);

  const msgs: string[] = [];
  if (rank.note === "single") msgs.push("Single observation: percentile set to 100%.");
  else if (rank.note === "noVariance") msgs.push("No variance: all suppliers in cohort have the same value.");

  if (attainmentFactor === 0) {
    msgs.push(`Below critical floor (${config.criticalFloor}): attainment = 0.`);
  } else if (normalizedValue >= config.target) {
    msgs.push("Above target: full attainment.");
  } else {
    msgs.push(`Partial attainment = ${attainmentFactor.toFixed(4)}.`);
  }

  if (config.formulaMode === "softStretch") {
    msgs.push(
      `Softer stretch: ${config.maxScore.toFixed(2)} \u00d7 ${attainmentFactor.toFixed(4)} \u00d7 (70% + 30% \u00d7 ${(rank.percentile * 100).toFixed(2)}%) = ${earnedScore.toFixed(2)}.`,
    );
  } else {
    msgs.push(
      `Strict: ${config.maxScore.toFixed(2)} \u00d7 ${(rank.percentile * 100).toFixed(2)}% \u00d7 ${attainmentFactor.toFixed(4)} = ${earnedScore.toFixed(2)}.`,
    );
  }

  let status: SustainabilityKpiPageRow["status"] = "Valid";
  if (earnedScore === 0) status = "Zero Score";
  else if (rank.note === "single") status = "Single Observation";
  else if (rank.note === "noVariance") status = "No Variance";

  return {
    ...base,
    rankDescending: rank.rank,
    percentile: rank.percentile,
    attainmentFactor,
    earnedScore,
    scorePercent: earnedScore / config.maxScore,
    status,
    explanation: `${label}: ${msgs.join(" ")}`,
  };
};

export function calculateSingleKpiScores(
  inputRows: SustainabilityInputRow[],
  kpiKey: SustainabilityKpiKey,
  config: SustainabilityKpiConfig,
): SustainabilityKpiPageRow[] {
  // Build cohort groups for valid rows
  const groups = new Map<string, Array<{ id: string; value: number }>>();
  inputRows.forEach((row, index) => {
    const rawInput = getKpiRawInput(row, kpiKey);
    const isApplicable = getKpiApplicability(row, kpiKey) !== "Not Applicable";
    if (!isApplicable) return;
    const normalized = normalizeSustainabilityValue(rawInput, kpiKey);
    if (normalized.value === null || normalized.error !== null) return;
    const id = row.id || `sust-single-${index}`;
    const cat = dimensionValue(row.category, "Unassigned");
    const sub = dimensionValue(row.subCategory, "Unassigned");
    const zone = dimensionValue(row.zone, "Unassigned");
    const key = cohortKeyForRow({ category: cat, subCategory: sub, zone }, config.cohortLevel);
    const group = groups.get(key) ?? [];
    group.push({ id, value: normalized.value });
    groups.set(key, group);
  });

  const rankLookup = new Map<string, PercentileRank>();
  groups.forEach((group) => {
    const ranks = calculatePercentileRanks(group, config.target);
    ranks.forEach((rank, id) => rankLookup.set(id, rank));
  });

  return inputRows.map((row, index) =>
    buildSingleKpiPageRow(row, index, kpiKey, config, rankLookup),
  );
}

const computeSingleKpiRollup = (
  inputRows: SustainabilityInputRow[],
  kpiKey: SustainabilityKpiKey,
  config: SustainabilityKpiConfig,
  level: "Category / Sub-category" | "Zone",
): SustainabilityKpiPageRollupRow[] => {
  // Group suppliers
  const groups = new Map<string, { label: string; rows: SustainabilityInputRow[] }>();
  inputRows.forEach((row) => {
    const cat = dimensionValue(row.category, "Unassigned");
    const sub = dimensionValue(row.subCategory, "Unassigned");
    const zone = dimensionValue(row.zone, "Unassigned");
    const key = level === "Zone" ? zone : `${cat} / ${sub}`;
    if (!groups.has(key)) groups.set(key, { label: key, rows: [] });
    groups.get(key)!.rows.push(row);
  });

  // Compute aggregates per group
  const rollupBase = Array.from(groups.values()).map((group, index) => {
    const validValues = group.rows
      .filter((row) => {
        const applicability = getKpiApplicability(row, kpiKey);
        if (applicability === "Not Applicable") return false;
        const normalized = normalizeSustainabilityValue(getKpiRawInput(row, kpiKey), kpiKey);
        return normalized.value !== null && normalized.error === null;
      })
      .map((row) => normalizeSustainabilityValue(getKpiRawInput(row, kpiKey), kpiKey).value as number);

    const total = validValues.length > 0 ? validValues.reduce((s, v) => s + v, 0) : null;
    const average = total !== null ? total / validValues.length : null;

    const cat = group.rows[0] ? dimensionValue(group.rows[0].category, "Unassigned") : "Unassigned";
    const sub = group.rows[0] ? dimensionValue(group.rows[0].subCategory, "Unassigned") : "Unassigned";
    const zone = group.rows[0] ? dimensionValue(group.rows[0].zone, "Unassigned") : "Unassigned";

    return {
      id: `sust-rollup-${level.toLowerCase().replace(/ /g, "-")}-${index}-${group.label}`,
      label: group.label,
      category: level === "Zone" ? "All" : cat,
      subCategory: level === "Zone" ? "All" : sub,
      zone: level === "Zone" ? zone : "All",
      supplier: group.label,
      kpiTotal: total,
      kpiAverage: average,
      contributingSuppliers: group.rows.length,
      aggregationStatus: `${validValues.length} valid supplier(s) out of ${group.rows.length} in group. ${kpiKey === "co2ReductionPotential" ? "CO\u2082: sum and average shown; average used for scoring." : "Average used for scoring."}`,
    };
  });

  // Build percentile ranks among rollup groups
  const rankLookup = new Map<string, PercentileRank>();
  const validForRank = rollupBase.filter((r) => r.kpiAverage !== null).map((r) => ({
    id: r.id,
    value: r.kpiAverage as number,
  }));
  calculatePercentileRanks(validForRank, config.target).forEach((rank, id) =>
    rankLookup.set(id, rank),
  );

  const label = KPI_LABELS[kpiKey];

  return rollupBase.map((base) => {
    const cKey = `rollup-${level}`;
    const avg = base.kpiAverage;

    if (avg === null) {
      return {
        ...base,
        isApplicable: false,
        rawInput: "",
        normalizedValue: null,
        errors: [],
        cohortKey: cKey,
        rankDescending: null,
        percentile: null,
        criticalFloor: config.criticalFloor,
        target: config.target,
        attainmentFactor: null,
        formulaMode: config.formulaMode,
        maxScore: config.maxScore,
        earnedScore: null,
        scorePercent: null,
        status: "Missing Data" as SustainabilityKpiPageRow["status"],
        explanation: `${label}: No valid data in group.`,
        level,
      };
    }

    const rank = rankLookup.get(base.id);
    if (!rank) {
      return {
        ...base,
        isApplicable: true,
        rawInput: String(avg),
        normalizedValue: avg,
        errors: [],
        cohortKey: cKey,
        rankDescending: null,
        percentile: null,
        criticalFloor: config.criticalFloor,
        target: config.target,
        attainmentFactor: null,
        formulaMode: config.formulaMode,
        maxScore: config.maxScore,
        earnedScore: null,
        scorePercent: null,
        status: "Invalid Data" as SustainabilityKpiPageRow["status"],
        explanation: `${label}: Unable to calculate rollup percentile.`,
        level,
      };
    }

    const attainmentFactor = calculateAttainmentFactor(avg, config.criticalFloor, config.target);
    const earnedScore = calculateEarnedScore(config.maxScore, rank.percentile, attainmentFactor, config.formulaMode);

    let status: SustainabilityKpiPageRow["status"] = "Valid";
    if (earnedScore === 0) status = "Zero Score";
    else if (rank.note === "single") status = "Single Observation";
    else if (rank.note === "noVariance") status = "No Variance";

    return {
      ...base,
      isApplicable: true,
      rawInput: String(avg),
      normalizedValue: avg,
      errors: [],
      cohortKey: cKey,
      rankDescending: rank.rank,
      percentile: rank.percentile,
      criticalFloor: config.criticalFloor,
      target: config.target,
      attainmentFactor,
      formulaMode: config.formulaMode,
      maxScore: config.maxScore,
      earnedScore,
      scorePercent: earnedScore / config.maxScore,
      status,
      explanation: `${label} (group avg): Attainment ${attainmentFactor.toFixed(4)}, Percentile ${(rank.percentile * 100).toFixed(2)}%, Earned ${earnedScore.toFixed(2)}.`,
      level,
    };
  });
};

export function calculateSingleKpiCatSubCatRollup(
  inputRows: SustainabilityInputRow[],
  kpiKey: SustainabilityKpiKey,
  config: SustainabilityKpiConfig,
): SustainabilityKpiPageRollupRow[] {
  return computeSingleKpiRollup(inputRows, kpiKey, config, "Category / Sub-category");
}

export function calculateSingleKpiZoneRollup(
  inputRows: SustainabilityInputRow[],
  kpiKey: SustainabilityKpiKey,
  config: SustainabilityKpiConfig,
): SustainabilityKpiPageRollupRow[] {
  return computeSingleKpiRollup(inputRows, kpiKey, config, "Zone");
}
