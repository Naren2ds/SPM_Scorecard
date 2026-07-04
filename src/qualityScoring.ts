import type {
  AssessmentConfig,
  AssessmentCountRow,
  AssessmentCounts,
  AssessmentInputMode,
  AssessmentScoreStatus,
  PercentileRank,
  RollupAssessmentRow,
  ScoredAssessmentRow,
  SupplierAssessmentInputRow,
} from "./qualityTypes";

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

const parseCount = (value: string, label: string): { value: number; error: string | null } => {
  if (!hasText(value)) {
    return { value: 0, error: null };
  }

  const parsed = parseNumber(value);
  if (parsed === null || parsed < 0) {
    return { value: 0, error: `${label} must be a non-negative number.` };
  }

  return { value: parsed, error: null };
};

const blankCounts = (): AssessmentCounts => ({
  greenCount: 0,
  yellowCount: 0,
  redCount: 0,
  naCount: 0,
  blankCount: 0,
  invalidCount: 0,
  totalRows: 0,
  totalValidAssessments: 0,
});

const addCounts = (left: AssessmentCounts, right: AssessmentCounts): AssessmentCounts => {
  const greenCount = left.greenCount + right.greenCount;
  const yellowCount = left.yellowCount + right.yellowCount;
  const redCount = left.redCount + right.redCount;

  return {
    greenCount,
    yellowCount,
    redCount,
    naCount: left.naCount + right.naCount,
    blankCount: left.blankCount + right.blankCount,
    invalidCount: left.invalidCount + right.invalidCount,
    totalRows: left.totalRows + right.totalRows,
    totalValidAssessments: greenCount + yellowCount + redCount,
  };
};

const applyValidTotal = (counts: AssessmentCounts): AssessmentCounts => ({
  ...counts,
  totalValidAssessments: counts.greenCount + counts.yellowCount + counts.redCount,
});

const dimensionValue = (value: string, fallback: string) => {
  const trimmed = value.trim();
  return trimmed || fallback;
};

const firstText = (values: string[], fallback: string) =>
  values.map((value) => value.trim()).find(Boolean) ?? fallback;

export function normalizeAssessmentRating(value: string): {
  category: "green" | "yellow" | "red" | "na" | "blank" | "invalid";
  normalized: string;
} {
  const normalized = value.trim();
  const key = normalized.toLowerCase();

  if (!key || key === "blank" || key === "(blank)") {
    return { category: "blank", normalized: "Blank" };
  }

  if (key === "green" || key === "g") {
    return { category: "green", normalized: "Green" };
  }

  if (key === "yellow" || key === "amber" || key === "y") {
    return { category: "yellow", normalized: "Yellow" };
  }

  if (key === "red" || key === "r") {
    return { category: "red", normalized: "Red" };
  }

  if (
    key === "n/a" ||
    key === "na" ||
    key === "not applicable" ||
    key === "not-applicable"
  ) {
    return { category: "na", normalized: "N/A" };
  }

  return { category: "invalid", normalized };
}

export function detectInputMode(rows: SupplierAssessmentInputRow[]): {
  detectedMode: "row" | "summary" | "both" | "none";
  warning: string | null;
} {
  const hasRatings = rows.some((row) => hasText(row.annualSupplierAssessment));
  const hasCounts = rows.some(
    (row) =>
      hasText(row.greenCount) ||
      hasText(row.yellowCount) ||
      hasText(row.redCount) ||
      hasText(row.naCount),
  );

  if (hasRatings && hasCounts) {
    return {
      detectedMode: "both",
      warning:
        "Both Annual Supplier Assessment ratings and summary counts are present. Choose which input mode should drive the calculation.",
    };
  }

  if (hasRatings) {
    return { detectedMode: "row", warning: null };
  }

  if (hasCounts) {
    return { detectedMode: "summary", warning: null };
  }

  return { detectedMode: "none", warning: "No assessment ratings or count columns are populated." };
}

const resolveInputMode = (
  rows: SupplierAssessmentInputRow[],
  config: AssessmentConfig,
): { mode: "row" | "summary"; warning: string | null } => {
  const detected = detectInputMode(rows);

  if (config.inputMode === "row") {
    return { mode: "row", warning: detected.warning };
  }

  if (config.inputMode === "summary") {
    return { mode: "summary", warning: detected.warning };
  }

  if (detected.detectedMode === "summary") {
    return { mode: "summary", warning: null };
  }

  if (detected.detectedMode === "both") {
    return { mode: "row", warning: detected.warning };
  }

  return { mode: "row", warning: detected.warning };
};

export function validateConfig(config: AssessmentConfig): string[] {
  const errors: string[] = [];

  if (!Number.isFinite(config.maxScore) || config.maxScore <= 0) {
    errors.push("Max Score must be greater than 0.");
  }

  if (
    !Number.isFinite(config.greenWeight) ||
    !Number.isFinite(config.yellowWeight) ||
    !Number.isFinite(config.redWeight)
  ) {
    errors.push("Green, Yellow, and Red weights must be numeric.");
  }

  if (config.greenWeight <= config.yellowWeight) {
    errors.push("Green Weight must be greater than Yellow Weight.");
  }

  if (config.yellowWeight <= config.redWeight) {
    errors.push("Yellow Weight must be greater than Red Weight.");
  }

  if (config.redWeight < 0) {
    errors.push("Red Weight must be greater than or equal to 0.");
  }

  if (config.greenWeight > 1) {
    errors.push("Green Weight must be less than or equal to 1.");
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

  if (
    !Number.isFinite(config.redWarningThreshold) ||
    config.redWarningThreshold < 0 ||
    config.redWarningThreshold > 1
  ) {
    errors.push("Red Percentage Warning Threshold must be between 0% and 100%.");
  }

  if (
    !Number.isFinite(config.redCapThreshold) ||
    config.redCapThreshold < 0 ||
    config.redCapThreshold > 1
  ) {
    errors.push("Red Percentage Cap Threshold must be between 0% and 100%.");
  }

  return errors;
}

const countsFromRatingRows = (rows: SupplierAssessmentInputRow[]): AssessmentCounts => {
  const counts = blankCounts();

  rows.forEach((row) => {
    counts.totalRows += 1;
    const rating = normalizeAssessmentRating(row.annualSupplierAssessment);

    if (rating.category === "green") {
      counts.greenCount += 1;
    } else if (rating.category === "yellow") {
      counts.yellowCount += 1;
    } else if (rating.category === "red") {
      counts.redCount += 1;
    } else if (rating.category === "na") {
      counts.naCount += 1;
    } else if (rating.category === "blank") {
      counts.blankCount += 1;
    } else {
      counts.invalidCount += 1;
    }
  });

  return applyValidTotal(counts);
};

const countsFromSummaryRow = (row: SupplierAssessmentInputRow): {
  counts: AssessmentCounts;
  errors: string[];
} => {
  const green = parseCount(row.greenCount, "Green Count");
  const yellow = parseCount(row.yellowCount, "Yellow Count");
  const red = parseCount(row.redCount, "Red Count");
  const na = parseCount(row.naCount, "N/A Count");
  const errors = [green.error, yellow.error, red.error, na.error].filter(
    Boolean,
  ) as string[];

  return {
    counts: {
      greenCount: green.value,
      yellowCount: yellow.value,
      redCount: red.value,
      naCount: na.value,
      blankCount: 0,
      invalidCount: 0,
      totalRows: green.value + yellow.value + red.value + na.value,
      totalValidAssessments: green.value + yellow.value + red.value,
    },
    errors,
  };
};

export function aggregateAssessmentCounts(
  rows: SupplierAssessmentInputRow[],
  groupBy: "Supplier" | "Parent" | "Zone",
  config: AssessmentConfig,
): AssessmentCountRow[] {
  const { mode } = resolveInputMode(rows, config);

  if (mode === "summary") {
    return rows.map((row, index) => {
      const parsed = countsFromSummaryRow(row);
      const isApplicable = row.kpiApplicability !== "Not Applicable";

      return {
        id: row.id || `summary-${index}`,
        supplier: dimensionValue(row.supplier, `Supplier ${index + 1}`),
        parentSupplier: dimensionValue(row.parentSupplier, "Unassigned parent"),
        zone: dimensionValue(row.zone, "Unassigned zone"),
        country: dimensionValue(row.country, "Unassigned"),
        isApplicable,
        sourceStatus: "Summary counts",
        errors: parsed.errors,
        ...parsed.counts,
      };
    });
  }

  const groups = new Map<string, SupplierAssessmentInputRow[]>();

  rows.forEach((row, index) => {
    const supplier = dimensionValue(row.supplier, `Supplier ${index + 1}`);
    const parent = dimensionValue(row.parentSupplier, "Unassigned parent");
    const zone = dimensionValue(row.zone, "Unassigned zone");
    const key =
      groupBy === "Parent"
        ? parent
        : groupBy === "Zone"
          ? zone
          : supplier;
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
  });

  return Array.from(groups.entries()).map(([key, groupRows], index) => {
    const applicableRows = groupRows.filter(
      (row) => row.kpiApplicability !== "Not Applicable",
    );
    const counts = countsFromRatingRows(applicableRows);
    const invalidValues = applicableRows
      .map((row) => normalizeAssessmentRating(row.annualSupplierAssessment))
      .filter((rating) => rating.category === "invalid")
      .map((rating) => rating.normalized);
    const errors = invalidValues.length
      ? [`Invalid Annual Supplier Assessment value(s): ${Array.from(new Set(invalidValues)).join(", ")}.`]
      : [];

    return {
      id: `${groupBy.toLowerCase()}-${index}-${key}`,
      supplier:
        groupBy === "Supplier"
          ? key
          : firstText(groupRows.map((row) => row.supplier), "Multiple suppliers"),
      parentSupplier:
        groupBy === "Parent"
          ? key
          : firstText(groupRows.map((row) => row.parentSupplier), "Unassigned parent"),
      zone:
        groupBy === "Zone"
          ? key
          : firstText(groupRows.map((row) => row.zone), "Unassigned zone"),
      country: firstText(groupRows.map((row) => row.country), "Unassigned"),
      isApplicable: applicableRows.length > 0,
      sourceStatus: "Row-level Annual Supplier Assessment ratings",
      errors,
      ...counts,
    };
  });
}

export function calculateAssessmentHealthIndex(
  counts: AssessmentCounts,
  config: AssessmentConfig,
): number | null {
  if (counts.totalValidAssessments <= 0) {
    return null;
  }

  return (
    counts.greenCount * config.greenWeight +
    counts.yellowCount * config.yellowWeight +
    counts.redCount * config.redWeight
  ) / counts.totalValidAssessments;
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
  healthIndex: number,
  criticalFloor: number,
  target: number,
): number {
  if (healthIndex < criticalFloor) {
    return 0;
  }

  if (healthIndex >= target) {
    return 1;
  }

  return clamp((healthIndex - criticalFloor) / (target - criticalFloor), 0, 1);
}

export function calculateAssessmentEarnedScore(
  maxScore: number,
  percentile: number,
  attainmentFactor: number,
  config: AssessmentConfig,
  redPercent: number | null,
): { earnedScore: number; capped: boolean } {
  const baseScore =
    config.formulaMode === "softStretch"
      ? maxScore * attainmentFactor * (0.7 + 0.3 * percentile)
      : maxScore * percentile * attainmentFactor;
  const cap = maxScore * 0.5;

  if (
    config.capScoreIfRedExceedsThreshold &&
    redPercent !== null &&
    redPercent >= config.redCapThreshold &&
    baseScore > cap
  ) {
    return { earnedScore: cap, capped: true };
  }

  return { earnedScore: baseScore, capped: false };
}

const cohortKeyForRow = (row: AssessmentCountRow, config: AssessmentConfig) => {
  if (config.cohortLevel === "Parent") {
    return row.parentSupplier;
  }

  if (config.cohortLevel === "Zone") {
    return row.zone;
  }

  return "All suppliers";
};

const invalidBaseScore = (
  row: AssessmentCountRow,
  config: AssessmentConfig,
  status: AssessmentScoreStatus,
  explanation: string,
  cohortKey = "Excluded",
): ScoredAssessmentRow => ({
  ...row,
  cohortKey,
  assessmentHealthIndex: null,
  redPercent: null,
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
  row: AssessmentCountRow,
  healthIndex: number,
  redPercent: number,
  rank: PercentileRank,
  attainmentFactor: number,
  earnedScore: number,
  capped: boolean,
  config: AssessmentConfig,
): { status: AssessmentScoreStatus; explanation: string } => {
  const messages: string[] = [];
  const percentile = rank.percentile;
  const formulaMessage =
    config.formulaMode === "softStretch"
      ? `Earned Score = ${config.maxScore.toFixed(2)} x ${attainmentFactor.toFixed(
          4,
        )} x (70% + 30% x ${(percentile * 100).toFixed(2)}%) = ${earnedScore.toFixed(
          2,
        )}.`
      : `Earned Score = ${config.maxScore.toFixed(2)} x ${(percentile * 100).toFixed(
          2,
        )}% x ${attainmentFactor.toFixed(4)} = ${earnedScore.toFixed(2)}.`;
  const belowFloor = healthIndex < config.criticalFloor || attainmentFactor === 0;
  const formulaZero = earnedScore === 0;

  if (rank.note === "single") {
    messages.push("Single observation: percentile set to 100% by rule.");
  }

  if (rank.note === "noVariance") {
    messages.push("No variance: all suppliers have same assessment health.");
  }

  if (belowFloor) {
    messages.push("Below critical floor: assessment health is too low, earned score set to 0.");
  } else if (formulaZero) {
    messages.push(
      "Zero score: strict percentile/attainment formula results in 0 because the percentile component is 0.",
    );
  } else if (healthIndex >= config.target) {
    messages.push("Valid score: Assessment Health Index is above target and percentile-adjusted.");
  } else {
    messages.push(
      "Valid score: Assessment Health Index is between the critical floor and target, so attainment is proportional.",
    );
  }

  if (config.formulaMode === "softStretch" && !belowFloor) {
    messages.push(
      "Softer percentile stretch applied: 70% of the attainment-adjusted score is protected, and 30% is differentiated by percentile.",
    );
  }

  messages.push(formulaMessage);

  if (redPercent >= config.redWarningThreshold && row.redCount > 0) {
    messages.push("Red exposure warning: supplier has Red assessments.");
  }

  if (capped) {
    messages.push("Red guardrail cap applied: earned score capped at 50% of Max Score.");
  }

  if (row.naCount > 0 || row.blankCount > 0) {
    messages.push("N/A and blank assessments are excluded from the valid assessment denominator.");
  }

  if (belowFloor || formulaZero) {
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

export function scoreAssessmentRows(
  countRows: AssessmentCountRow[],
  config: AssessmentConfig,
): ScoredAssessmentRow[] {
  const healthById = new Map<string, number>();
  const groupedRows = new Map<string, AssessmentCountRow[]>();

  countRows.forEach((row) => {
    if (!row.isApplicable || row.errors.length > 0 || row.invalidCount > 0) {
      return;
    }

    const healthIndex = calculateAssessmentHealthIndex(row, config);
    if (healthIndex === null) {
      return;
    }

    healthById.set(row.id, healthIndex);
    const cohortKey = cohortKeyForRow(row, config);
    const group = groupedRows.get(cohortKey) ?? [];
    group.push(row);
    groupedRows.set(cohortKey, group);
  });

  const rankLookup = new Map<string, PercentileRank>();
  groupedRows.forEach((group) => {
    const ranks = calculatePercentileRanks(
      group.map((row) => ({ id: row.id, value: healthById.get(row.id) ?? 0 })),
      config.target,
    );
    ranks.forEach((rank, id) => rankLookup.set(id, rank));
  });

  return countRows.map((row) => {
    const cohortKey = cohortKeyForRow(row, config);

    if (!row.isApplicable) {
      return invalidBaseScore(
        row,
        config,
        "Not Applicable",
        "Not Applicable: Supplier Assessment is excluded from ranking and earned score.",
        cohortKey,
      );
    }

    if (row.errors.length > 0 || row.invalidCount > 0) {
      return invalidBaseScore(
        row,
        config,
        "Invalid Data",
        row.errors.join(" ") || "Invalid Data: unexpected assessment rating value exists.",
        cohortKey,
      );
    }

    const healthIndex = healthById.get(row.id) ?? null;

    if (healthIndex === null) {
      const hasOnlyBlank = row.blankCount > 0 && row.naCount === 0;
      return invalidBaseScore(
        row,
        config,
        hasOnlyBlank ? "Missing Assessment" : "No Valid Assessment",
        hasOnlyBlank
          ? "Missing Assessment: supplier should have assessment data, but no rating is available."
          : "Only N/A or blank values found: no valid assessment score calculated.",
        cohortKey,
      );
    }

    const rank = rankLookup.get(row.id);
    const percentile = rank?.percentile ?? null;
    const redPercent =
      row.totalValidAssessments > 0 ? row.redCount / row.totalValidAssessments : null;
    const attainmentFactor = calculateAttainmentFactor(
      healthIndex,
      config.criticalFloor,
      config.target,
    );
    const earned =
      percentile === null
        ? { earnedScore: null, capped: false }
        : calculateAssessmentEarnedScore(
            config.maxScore,
            percentile,
            attainmentFactor,
            config,
            redPercent,
          );
    const narrative =
      rank && earned.earnedScore !== null && redPercent !== null
        ? scoreNarrative(
            row,
            healthIndex,
            redPercent,
            rank,
            attainmentFactor,
            earned.earnedScore,
            earned.capped,
            config,
          )
        : {
            status: "Invalid Data" as AssessmentScoreStatus,
            explanation: "Unable to calculate percentile for this row.",
          };

    return {
      ...row,
      cohortKey,
      assessmentHealthIndex: healthIndex,
      redPercent,
      rankDescending: rank?.rank ?? null,
      percentile,
      criticalFloor: config.criticalFloor,
      target: config.target,
      attainmentFactor,
      formulaMode: config.formulaMode,
      maxScore: config.maxScore,
      earnedScore: earned.earnedScore,
      scorePercent: earned.earnedScore === null ? null : earned.earnedScore / config.maxScore,
      scoreStatus: narrative.status,
      explanation: narrative.explanation,
    };
  });
}

export function validateRows(rows: SupplierAssessmentInputRow[]): string[] {
  const errors: string[] = [];
  const mode = detectInputMode(rows);

  if (mode.warning) {
    errors.push(mode.warning);
  }

  return errors;
}

export function calculateSupplierScores(
  rows: SupplierAssessmentInputRow[],
  config: AssessmentConfig,
): ScoredAssessmentRow[] {
  return scoreAssessmentRows(aggregateAssessmentCounts(rows, "Supplier", config), config);
}

const rollupRows = (
  supplierRows: ScoredAssessmentRow[],
  level: "Parent" | "Zone",
  config: AssessmentConfig,
): RollupAssessmentRow[] => {
  const groups = new Map<string, ScoredAssessmentRow[]>();

  supplierRows.forEach((row) => {
    const key = level === "Parent" ? row.parentSupplier : row.zone;
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
  });

  const countRows: AssessmentCountRow[] = Array.from(groups.entries()).map(
    ([label, groupRows], index) => {
      const contributingRows = groupRows.filter(
        (row) => row.scoreStatus !== "Not Applicable" && row.scoreStatus !== "Invalid Data",
      );
      const aggregate = contributingRows.reduce<AssessmentCounts>(
        (accumulator, row) => addCounts(accumulator, row),
        blankCounts(),
      );
      const invalidCount = groupRows.filter((row) => row.scoreStatus === "Invalid Data").length;
      const notApplicableCount = groupRows.filter(
        (row) => row.scoreStatus === "Not Applicable",
      ).length;
      let sourceStatus =
        "Aggregated Green / Yellow / Red / N/A counts first, then recalculated health index.";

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
        id: `${level.toLowerCase()}-${index}-${label}`,
        supplier: "All suppliers",
        parentSupplier: level === "Parent" ? label : "All parents",
        zone: level === "Zone" ? label : "All zones",
        country: firstText(groupRows.map((row) => row.country), "Multiple"),
        isApplicable: contributingRows.length > 0,
        sourceStatus,
        errors: [],
        ...aggregate,
      };
    },
  );

  return scoreAssessmentRows(countRows, { ...config, cohortLevel: "Supplier" }).map((row) => ({
    ...row,
    level,
    label: level === "Parent" ? row.parentSupplier : row.zone,
    contributingSuppliers: groups.get(level === "Parent" ? row.parentSupplier : row.zone)?.length ?? 0,
  }));
};

export function calculateParentRollup(
  rows: SupplierAssessmentInputRow[],
  config: AssessmentConfig,
): RollupAssessmentRow[] {
  return rollupRows(calculateSupplierScores(rows, config), "Parent", config);
}

export function calculateZoneRollup(
  rows: SupplierAssessmentInputRow[],
  config: AssessmentConfig,
): RollupAssessmentRow[] {
  return rollupRows(calculateSupplierScores(rows, config), "Zone", config);
}

export const formulaModeLabel = (mode: AssessmentConfig["formulaMode"]) =>
  mode === "softStretch" ? "Softer Percentile Stretch" : "Strict Percentile x Attainment";
