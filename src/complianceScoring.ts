import type {
  ComplianceBaseRow,
  ComplianceConfig,
  ComplianceScoreStatus,
  PercentileRank,
  RollupComplianceRow,
  ScoredComplianceRow,
  SupplierComplianceInputRow,
} from "./complianceTypes";

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

const hasText = (value: string | undefined) => String(value ?? "").trim().length > 0;

const parseNumber = (value: string | number | undefined | null): number | null => {
  if (value === null || value === undefined) {
    return null;
  }

  const cleaned = String(value).replace(/,/g, "").replace("%", "").trim();
  if (!cleaned) {
    return null;
  }

  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
};

const dimensionValue = (value: string, fallback: string) => {
  const trimmed = value.trim();
  return trimmed || fallback;
};

const firstText = (values: string[], fallback: string) =>
  values.map((value) => value.trim()).find(Boolean) ?? fallback;

export function normalizePercent(value: string | number | undefined | null): {
  value: number | null;
  error: string | null;
} {
  if (value === null || value === undefined || !hasText(String(value))) {
    return { value: null, error: null };
  }

  const parsed = parseNumber(value);
  if (parsed === null) {
    return { value: null, error: "Compliance % must be numeric." };
  }

  const normalized = parsed > 1 && parsed <= 100 ? parsed / 100 : parsed;
  if (normalized < 0 || normalized > 1) {
    return { value: null, error: "Compliance % is outside the valid 0-100% range." };
  }

  return { value: normalized, error: null };
}

export function calculateComplianceFromCounts(
  completedDocs: string | number | undefined | null,
  requiredDocs: string | number | undefined | null,
): {
  completedDocuments: number | null;
  requiredDocuments: number | null;
  calculatedCompliance: number | null;
  hasRawCounts: boolean;
  error: string | null;
} {
  const hasCompleted = completedDocs !== null && completedDocs !== undefined && hasText(String(completedDocs));
  const hasRequired = requiredDocs !== null && requiredDocs !== undefined && hasText(String(requiredDocs));

  if (!hasCompleted && !hasRequired) {
    return {
      completedDocuments: null,
      requiredDocuments: null,
      calculatedCompliance: null,
      hasRawCounts: false,
      error: null,
    };
  }

  const completed = parseNumber(completedDocs);
  const required = parseNumber(requiredDocs);

  if (completed === null || required === null) {
    return {
      completedDocuments: completed,
      requiredDocuments: required,
      calculatedCompliance: null,
      hasRawCounts: true,
      error: "Both Completed Documents and Required Documents must be numeric when raw counts are used.",
    };
  }

  if (completed < 0 || required < 0) {
    return {
      completedDocuments: completed,
      requiredDocuments: required,
      calculatedCompliance: null,
      hasRawCounts: true,
      error: "Completed Documents and Required Documents must be non-negative.",
    };
  }

  if (required <= 0) {
    return {
      completedDocuments: completed,
      requiredDocuments: required,
      calculatedCompliance: null,
      hasRawCounts: true,
      error: "Required Documents must be greater than 0 when raw counts are used.",
    };
  }

  const calculatedCompliance = completed / required;
  if (calculatedCompliance < 0 || calculatedCompliance > 1) {
    return {
      completedDocuments: completed,
      requiredDocuments: required,
      calculatedCompliance,
      hasRawCounts: true,
      error: "Calculated Compliance % is outside the valid 0-100% range.",
    };
  }

  return {
    completedDocuments: completed,
    requiredDocuments: required,
    calculatedCompliance,
    hasRawCounts: true,
    error: null,
  };
}

export function detectComplianceInputMode(rows: SupplierComplianceInputRow[]): {
  detectedMode: "direct" | "rawCounts" | "both" | "none";
  warning: string | null;
} {
  const hasDirect = rows.some((row) => hasText(row.supplierCompliancePercent));
  const hasCounts = rows.some(
    (row) => hasText(row.completedDocuments) || hasText(row.requiredDocuments),
  );

  if (hasDirect && hasCounts) {
    return {
      detectedMode: "both",
      warning:
        "Raw document counts are available, so Compliance % is calculated from Completed Documents / Required Documents where those counts exist.",
    };
  }

  if (hasCounts) {
    return { detectedMode: "rawCounts", warning: null };
  }

  if (hasDirect) {
    return { detectedMode: "direct", warning: null };
  }

  return { detectedMode: "none", warning: "No Compliance % or raw document counts are populated." };
}

export function validateConfig(config: ComplianceConfig): string[] {
  const errors: string[] = [];

  if (!Number.isFinite(config.maxScore) || config.maxScore <= 0) {
    errors.push("Max Score must be greater than 0.");
  }

  if (
    !Number.isFinite(config.criticalFloor) ||
    config.criticalFloor < 0 ||
    config.criticalFloor > 1
  ) {
    errors.push("Critical Floor must be between 0% and 100%.");
  }

  if (!Number.isFinite(config.target) || config.target < 0 || config.target > 1) {
    errors.push("Target must be between 0% and 100%.");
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

export function calculatePercentileRanks(
  rows: Array<{ id: string; value: number }>,
  target: number,
): Map<string, PercentileRank> {
  const result = new Map<string, PercentileRank>();
  const validRows = rows.filter((row) => Number.isFinite(row.value));
  const count = validRows.length;

  if (count === 0) {
    return result;
  }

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

export function calculateAttainmentFactor(
  compliance: number,
  criticalFloor: number,
  target: number,
): number {
  if (compliance < criticalFloor) {
    return 0;
  }

  if (compliance >= target) {
    return 1;
  }

  return clamp((compliance - criticalFloor) / (target - criticalFloor), 0, 1);
}

export function calculateComplianceEarnedScore(
  maxScore: number,
  percentile: number,
  attainmentFactor: number,
  config: ComplianceConfig,
): number {
  return config.formulaMode === "softStretch"
    ? maxScore * attainmentFactor * (0.7 + 0.3 * percentile)
    : maxScore * percentile * attainmentFactor;
}

export const formulaModeLabel = (mode: ComplianceConfig["formulaMode"]) =>
  mode === "softStretch" ? "Softer Percentile Stretch" : "Strict Percentile x Attainment";

const inputRowToBaseRow = (
  row: SupplierComplianceInputRow,
  index: number,
): ComplianceBaseRow => {
  const provided = normalizePercent(row.supplierCompliancePercent);
  const counts = calculateComplianceFromCounts(row.completedDocuments, row.requiredDocuments);
  const errors = (
    counts.hasRawCounts ? [counts.error] : [provided.error]
  ).filter(Boolean) as string[];
  const isApplicable = row.kpiApplicability !== "Not Applicable";
  const complianceUsed =
    counts.hasRawCounts && counts.error === null
      ? counts.calculatedCompliance
      : counts.hasRawCounts
        ? null
        : provided.value;
  const complianceSource =
    counts.hasRawCounts && counts.error === null
      ? "Raw counts"
      : counts.hasRawCounts
        ? "Invalid raw counts"
        : provided.value !== null
          ? "Provided compliance"
          : "Missing";

  return {
    id: row.id || `compliance-${index}`,
    supplier: dimensionValue(row.supplier, `Supplier ${index + 1}`),
    parentSupplier: dimensionValue(row.parentSupplier, "Unassigned parent"),
    zone: dimensionValue(row.zone, "Unassigned zone"),
    country: dimensionValue(row.country, "Unassigned"),
    isApplicable,
    providedCompliance: provided.value,
    completedDocuments: counts.completedDocuments,
    requiredDocuments: counts.requiredDocuments,
    calculatedCompliance: counts.calculatedCompliance,
    complianceUsed,
    complianceSource,
    hasRawCounts: counts.hasRawCounts && counts.error === null,
    errors,
    sourceSystem: row.sourceSystem.trim(),
    refreshDate: row.refreshDate.trim(),
    dataOwner: row.dataOwner.trim(),
    period: row.period.trim(),
  };
};

export const normalizeSupplierRows = (rows: SupplierComplianceInputRow[]) =>
  rows.map(inputRowToBaseRow);

const cohortKeyForRow = (row: ComplianceBaseRow, config: ComplianceConfig) => {
  if (config.cohortLevel === "Parent") {
    return row.parentSupplier;
  }

  if (config.cohortLevel === "Zone") {
    return row.zone;
  }

  return "All suppliers";
};

const invalidBaseScore = (
  row: ComplianceBaseRow,
  config: ComplianceConfig,
  status: ComplianceScoreStatus,
  explanation: string,
  cohortKey = "Excluded",
): ScoredComplianceRow => ({
  ...row,
  cohortKey,
  rankDescending: null,
  percentile: null,
  criticalFloor: config.criticalFloor,
  target: config.target,
  attainmentFactor: null,
  formulaMode: config.formulaMode,
  maxScore: config.maxScore,
  earnedScore: null,
  scorePercent: null,
  scoreStatus: status,
  explanation,
});

const scoreNarrative = (
  row: ComplianceBaseRow,
  rank: PercentileRank,
  attainmentFactor: number,
  earnedScore: number,
  config: ComplianceConfig,
): { status: ComplianceScoreStatus; explanation: string } => {
  const compliance = row.complianceUsed ?? 0;
  const messages: string[] = [];
  const formulaMessage =
    config.formulaMode === "softStretch"
      ? `Earned Score = ${config.maxScore.toFixed(2)} x ${attainmentFactor.toFixed(
          4,
        )} x (70% + 30% x ${(rank.percentile * 100).toFixed(2)}%) = ${earnedScore.toFixed(
          2,
        )}.`
      : `Earned Score = ${config.maxScore.toFixed(2)} x ${(rank.percentile * 100).toFixed(
          2,
        )}% x ${attainmentFactor.toFixed(4)} = ${earnedScore.toFixed(2)}.`;

  if (rank.note === "single") {
    messages.push("Single observation: percentile set to 100% by rule.");
  }

  if (rank.note === "noVariance") {
    messages.push("No variance: all suppliers have the same compliance value.");
  }

  if (row.complianceSource === "Raw counts") {
    messages.push("Raw counts used: Compliance % is calculated from Completed Documents / Required Documents.");
  } else if (row.complianceSource === "Proxy average") {
    messages.push("Proxy only: raw document counts are unavailable for every contributing supplier.");
  }

  if (compliance < config.criticalFloor || attainmentFactor === 0) {
    messages.push("Below critical floor: Compliance is too low, earned score set to 0.");
  } else if (earnedScore === 0) {
    messages.push("Zero score: strict percentile/attainment formula results in 0 because the percentile component is 0.");
  } else if (compliance >= config.target) {
    messages.push("Valid score: Compliance is above target and percentile-adjusted.");
  } else {
    messages.push("Between floor and target: Partial attainment applied.");
  }

  if (config.formulaMode === "softStretch" && attainmentFactor > 0) {
    messages.push(
      "Softer percentile stretch applied: 70% of the attainment-adjusted score is protected, and 30% is differentiated by percentile.",
    );
  }

  messages.push(formulaMessage);

  if (row.complianceSource === "Proxy average") {
    return { status: "Proxy Calculation", explanation: messages.join(" ") };
  }

  if (compliance < config.criticalFloor || attainmentFactor === 0 || earnedScore === 0) {
    return { status: "Zero Score", explanation: messages.join(" ") };
  }

  if (rank.note === "single") {
    return { status: "Single Observation", explanation: messages.join(" ") };
  }

  if (rank.note === "noVariance") {
    return { status: "No Variance", explanation: messages.join(" ") };
  }

  return { status: "Valid", explanation: messages.join(" ") };
};

export function scoreComplianceRows(
  baseRows: ComplianceBaseRow[],
  config: ComplianceConfig,
): ScoredComplianceRow[] {
  const groupedRows = new Map<string, ComplianceBaseRow[]>();

  baseRows.forEach((row) => {
    if (!row.isApplicable || row.errors.length > 0 || row.complianceUsed === null) {
      return;
    }

    const cohortKey = cohortKeyForRow(row, config);
    const group = groupedRows.get(cohortKey) ?? [];
    group.push(row);
    groupedRows.set(cohortKey, group);
  });

  const rankLookup = new Map<string, PercentileRank>();
  groupedRows.forEach((group) => {
    const ranks = calculatePercentileRanks(
      group.map((row) => ({ id: row.id, value: row.complianceUsed ?? 0 })),
      config.target,
    );
    ranks.forEach((rank, id) => rankLookup.set(id, rank));
  });

  return baseRows.map((row) => {
    const cohortKey = cohortKeyForRow(row, config);

    if (!row.isApplicable) {
      return invalidBaseScore(
        row,
        config,
        "Not Applicable",
        "Not Applicable: Supplier Compliance % is excluded from ranking and earned score.",
        cohortKey,
      );
    }

    if (row.errors.length > 0) {
      return invalidBaseScore(
        row,
        config,
        "Invalid Data",
        `Invalid data: ${row.errors.join(" ")}`,
        cohortKey,
      );
    }

    if (row.complianceUsed === null) {
      return invalidBaseScore(
        row,
        config,
        "Missing Compliance",
        "Missing Compliance: supplier should have compliance data, but no usable Compliance % or raw document counts are available.",
        cohortKey,
      );
    }

    const rank = rankLookup.get(row.id);
    if (!rank) {
      return invalidBaseScore(
        row,
        config,
        "Invalid Data",
        "Unable to calculate percentile for this row.",
        cohortKey,
      );
    }

    const attainmentFactor = calculateAttainmentFactor(
      row.complianceUsed,
      config.criticalFloor,
      config.target,
    );
    const earnedScore = calculateComplianceEarnedScore(
      config.maxScore,
      rank.percentile,
      attainmentFactor,
      config,
    );
    const narrative = scoreNarrative(row, rank, attainmentFactor, earnedScore, config);

    return {
      ...row,
      cohortKey,
      rankDescending: rank.rank,
      percentile: rank.percentile,
      criticalFloor: config.criticalFloor,
      target: config.target,
      attainmentFactor,
      formulaMode: config.formulaMode,
      maxScore: config.maxScore,
      earnedScore,
      scorePercent: earnedScore / config.maxScore,
      scoreStatus: narrative.status,
      explanation: narrative.explanation,
    };
  });
}

export function calculateSupplierScores(
  rows: SupplierComplianceInputRow[],
  config: ComplianceConfig,
): ScoredComplianceRow[] {
  return scoreComplianceRows(normalizeSupplierRows(rows), config);
}

const rollupRows = (
  rows: SupplierComplianceInputRow[],
  level: "Parent" | "Zone",
  config: ComplianceConfig,
): RollupComplianceRow[] => {
  const supplierRows = normalizeSupplierRows(rows);
  const groups = new Map<string, ComplianceBaseRow[]>();

  supplierRows.forEach((row) => {
    const key = level === "Parent" ? row.parentSupplier : row.zone;
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
  });

  const baseRows = Array.from(groups.entries()).map(([label, groupRows], index) => {
    const contributingRows = groupRows.filter(
      (row) => row.isApplicable && row.errors.length === 0 && row.complianceUsed !== null,
    );
    const invalidCount = groupRows.filter((row) => row.errors.length > 0).length;
    const notApplicableCount = groupRows.filter((row) => !row.isApplicable).length;
    const allRawCounts =
      contributingRows.length > 0 && contributingRows.every((row) => row.hasRawCounts);
    let complianceUsed: number | null = null;
    let completedDocuments: number | null = null;
    let requiredDocuments: number | null = null;
    let calculatedCompliance: number | null = null;
    let complianceSource = "Missing";
    let sourceStatus = "No usable supplier compliance rows are available.";

    if (allRawCounts) {
      completedDocuments = contributingRows.reduce(
        (sum, row) => sum + (row.completedDocuments ?? 0),
        0,
      );
      requiredDocuments = contributingRows.reduce(
        (sum, row) => sum + (row.requiredDocuments ?? 0),
        0,
      );
      calculatedCompliance =
        requiredDocuments > 0 ? completedDocuments / requiredDocuments : null;
      complianceUsed = calculatedCompliance;
      complianceSource = "Raw counts";
      sourceStatus =
        "Aggregated Completed Documents / Required Documents first, then recalculated Compliance %.";
    } else if (contributingRows.length > 0) {
      complianceUsed =
        contributingRows.reduce((sum, row) => sum + (row.complianceUsed ?? 0), 0) /
        contributingRows.length;
      complianceSource = "Proxy average";
      sourceStatus =
        "Proxy only - raw Completed Documents / Required Documents are not available for every contributing supplier, so Compliance % is a simple average.";
    }

    if (invalidCount > 0) {
      sourceStatus = `${sourceStatus} ${invalidCount} invalid supplier row${
        invalidCount === 1 ? "" : "s"
      } excluded.`;
    }

    if (notApplicableCount > 0) {
      sourceStatus = `${sourceStatus} ${notApplicableCount} not-applicable supplier row${
        notApplicableCount === 1 ? "" : "s"
      } excluded.`;
    }

    return {
      id: `${level.toLowerCase()}-compliance-${index}-${label}`,
      supplier: firstText(groupRows.map((row) => row.supplier), "Multiple suppliers"),
      parentSupplier:
        level === "Parent" ? label : firstText(groupRows.map((row) => row.parentSupplier), "Unassigned parent"),
      zone: level === "Zone" ? label : firstText(groupRows.map((row) => row.zone), "Unassigned zone"),
      country: firstText(groupRows.map((row) => row.country), "Multiple"),
      isApplicable: contributingRows.length > 0 || notApplicableCount !== groupRows.length,
      providedCompliance: null,
      completedDocuments,
      requiredDocuments,
      calculatedCompliance,
      complianceUsed,
      complianceSource,
      hasRawCounts: allRawCounts,
      errors: [],
      sourceSystem: firstText(groupRows.map((row) => row.sourceSystem), ""),
      refreshDate: firstText(groupRows.map((row) => row.refreshDate), ""),
      dataOwner: firstText(groupRows.map((row) => row.dataOwner), ""),
      period: firstText(groupRows.map((row) => row.period), ""),
      level,
      label,
      sourceStatus,
      contributingSuppliers: contributingRows.length,
    };
  });

  const scored = scoreComplianceRows(baseRows, config);

  return scored.map((row, index) => ({
    ...row,
    level,
    label: baseRows[index].label,
    sourceStatus: baseRows[index].sourceStatus,
    contributingSuppliers: baseRows[index].contributingSuppliers,
  }));
};

export function calculateParentRollup(
  rows: SupplierComplianceInputRow[],
  config: ComplianceConfig,
): RollupComplianceRow[] {
  return rollupRows(rows, "Parent", config);
}

export function calculateZoneRollup(
  rows: SupplierComplianceInputRow[],
  config: ComplianceConfig,
): RollupComplianceRow[] {
  return rollupRows(rows, "Zone", config);
}

export function validateRows(rows: SupplierComplianceInputRow[]): string[] {
  const detected = detectComplianceInputMode(rows);
  return detected.warning ? [detected.warning] : [];
}
