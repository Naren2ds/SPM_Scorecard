export type SustainabilityKpiKey =
  | "co2ReductionPotential"
  | "supplierMaturity"
  | "eclipse";

export type SustainabilityFormulaMode = "strict" | "softStretch";

export type SustainabilityCohortLevel =
  | "Global"
  | "Category"
  | "Sub-category"
  | "Category + Sub-category"
  | "Zone"
  | "Category + Zone";

export type SustainabilityApplicability = "Applicable" | "Not Applicable";

export type SustainabilityScoreStatus =
  | "Valid"
  | "Zero Score"
  | "Missing Data"
  | "Not Applicable"
  | "Invalid Data"
  | "Single Observation"
  | "No Variance";

export interface SustainabilityInputRow {
  id: string;
  supplierName: string;
  category: string;
  subCategory: string;
  zone: string;
  co2ReductionPotential: string;
  supplierMaturityScore: string;
  eclipseScore: string;
  co2Applicability: SustainabilityApplicability;
  supplierMaturityApplicability: SustainabilityApplicability;
  eclipseApplicability: SustainabilityApplicability;
}

export interface SustainabilityKpiConfig {
  maxScore: number;
  criticalFloor: number;
  target: number;
  formulaMode: SustainabilityFormulaMode;
  cohortLevel: SustainabilityCohortLevel;
}

export type SustainabilityConfig = Record<SustainabilityKpiKey, SustainabilityKpiConfig>;

export interface PercentileRank {
  rank: number;
  percentile: number;
  note: "standard" | "single" | "noVariance";
}

export interface SustainabilityKpiScore {
  rawValue: number | null;
  rankDescending: number | null;
  percentile: number | null;
  criticalFloor: number;
  target: number;
  attainmentFactor: number | null;
  formulaMode: SustainabilityFormulaMode;
  maxScore: number;
  earnedScore: number | null;
  status: SustainabilityScoreStatus;
  explanation: string;
}

export interface SustainabilityScoredRow {
  id: string;
  supplier: string;
  category: string;
  subCategory: string;
  zone: string;
  kpiScores: Record<SustainabilityKpiKey, SustainabilityKpiScore>;
  sustainabilityEarnedScore: number | null;
  sustainabilityMaxScore: number | null;
  totalExpectedMaxScore: number | null;
  sustainabilityScorePercent: number | null;
  coveragePercent: number | null;
  overallStatus: SustainabilityScoreStatus;
  explanation: string;
}

export interface SustainabilityRollupRow extends SustainabilityScoredRow {
  level: "Category / Sub-category" | "Zone";
  label: string;
  co2Total: number | null;
  co2Average: number | null;
  supplierMaturityAverage: number | null;
  eclipseAverage: number | null;
  contributingSuppliers: number;
  aggregationStatus: string;
}

// ---------------------------------------------------------------------------
// Single-KPI page types (used by each individual KPI tab)
// ---------------------------------------------------------------------------

export interface SustainabilityKpiPageRow {
  id: string;
  supplier: string;
  category: string;
  subCategory: string;
  zone: string;
  isApplicable: boolean;
  rawInput: string;
  normalizedValue: number | null;
  errors: string[];
  cohortKey: string;
  rankDescending: number | null;
  percentile: number | null;
  criticalFloor: number;
  target: number;
  attainmentFactor: number | null;
  formulaMode: SustainabilityFormulaMode;
  maxScore: number;
  earnedScore: number | null;
  scorePercent: number | null;
  status: SustainabilityScoreStatus;
  explanation: string;
}

export interface SustainabilityKpiPageRollupRow extends SustainabilityKpiPageRow {
  level: "Category / Sub-category" | "Zone";
  label: string;
  kpiTotal: number | null;
  kpiAverage: number | null;
  contributingSuppliers: number;
  aggregationStatus: string;
}
