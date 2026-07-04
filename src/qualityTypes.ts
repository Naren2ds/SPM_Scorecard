export type AssessmentCohortLevel = "Supplier" | "Parent" | "Zone";

export type AssessmentFormulaMode = "strict" | "softStretch";

export type AssessmentInputMode = "auto" | "row" | "summary";

export type AssessmentApplicability = "Applicable" | "Not Applicable";

export type AssessmentScoreStatus =
  | "Valid"
  | "Zero Score"
  | "Missing Assessment"
  | "Not Applicable"
  | "Invalid Data"
  | "No Valid Assessment"
  | "Single Observation"
  | "No Variance";

export interface SupplierAssessmentInputRow {
  id: string;
  supplier: string;
  parentSupplier: string;
  zone: string;
  country: string;
  plantSite: string;
  kpiApplicability: AssessmentApplicability;
  annualSupplierAssessment: string;
  greenCount: string;
  yellowCount: string;
  redCount: string;
  naCount: string;
}

export interface AssessmentConfig {
  maxScore: number;
  greenWeight: number;
  yellowWeight: number;
  redWeight: number;
  criticalFloor: number;
  target: number;
  cohortLevel: AssessmentCohortLevel;
  formulaMode: AssessmentFormulaMode;
  inputMode: AssessmentInputMode;
  redWarningThreshold: number;
  redCapThreshold: number;
  capScoreIfRedExceedsThreshold: boolean;
}

export interface AssessmentCounts {
  greenCount: number;
  yellowCount: number;
  redCount: number;
  naCount: number;
  blankCount: number;
  invalidCount: number;
  totalRows: number;
  totalValidAssessments: number;
}

export interface AssessmentCountRow extends AssessmentCounts {
  id: string;
  supplier: string;
  parentSupplier: string;
  zone: string;
  country: string;
  isApplicable: boolean;
  sourceStatus: string;
  errors: string[];
}

export interface ScoredAssessmentRow extends AssessmentCountRow {
  cohortKey: string;
  assessmentHealthIndex: number | null;
  redPercent: number | null;
  rankDescending: number | null;
  percentile: number | null;
  criticalFloor: number;
  target: number;
  attainmentFactor: number | null;
  formulaMode: AssessmentFormulaMode;
  maxScore: number;
  earnedScore: number | null;
  scorePercent: number | null;
  scoreStatus: AssessmentScoreStatus;
  explanation: string;
}

export interface RollupAssessmentRow extends ScoredAssessmentRow {
  level: "Parent" | "Zone";
  label: string;
  contributingSuppliers: number;
}

export interface PercentileRank {
  rank: number;
  percentile: number;
  note: "standard" | "single" | "noVariance";
}
