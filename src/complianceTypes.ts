export type ComplianceApplicability = "Applicable" | "Not Applicable";

export type ComplianceFormulaMode = "strict" | "softStretch";

export type ComplianceCohortLevel = "Supplier" | "Parent" | "Zone";

export type ComplianceScoreStatus =
  | "Valid"
  | "Zero Score"
  | "Missing Compliance"
  | "Not Applicable"
  | "Invalid Data"
  | "Single Observation"
  | "No Variance"
  | "Proxy Calculation";

export interface SupplierComplianceInputRow {
  id: string;
  supplier: string;
  parentSupplier: string;
  zone: string;
  country: string;
  kpiApplicability: ComplianceApplicability;
  supplierCompliancePercent: string;
  completedDocuments: string;
  requiredDocuments: string;
  sourceSystem: string;
  refreshDate: string;
  dataOwner: string;
  period: string;
}

export interface ComplianceConfig {
  maxScore: number;
  criticalFloor: number;
  target: number;
  formulaMode: ComplianceFormulaMode;
  cohortLevel: ComplianceCohortLevel;
}

export interface ComplianceBaseRow {
  id: string;
  supplier: string;
  parentSupplier: string;
  zone: string;
  country: string;
  isApplicable: boolean;
  providedCompliance: number | null;
  completedDocuments: number | null;
  requiredDocuments: number | null;
  calculatedCompliance: number | null;
  complianceUsed: number | null;
  complianceSource: string;
  hasRawCounts: boolean;
  errors: string[];
  sourceSystem: string;
  refreshDate: string;
  dataOwner: string;
  period: string;
}

export interface ScoredComplianceRow extends ComplianceBaseRow {
  cohortKey: string;
  rankDescending: number | null;
  percentile: number | null;
  criticalFloor: number;
  target: number;
  attainmentFactor: number | null;
  formulaMode: ComplianceFormulaMode;
  maxScore: number;
  earnedScore: number | null;
  scorePercent: number | null;
  scoreStatus: ComplianceScoreStatus;
  explanation: string;
}

export interface RollupComplianceRow extends ScoredComplianceRow {
  level: "Parent" | "Zone";
  label: string;
  sourceStatus: string;
  contributingSuppliers: number;
}

export interface PercentileRank {
  rank: number;
  percentile: number;
  note: "standard" | "single" | "noVariance";
}
