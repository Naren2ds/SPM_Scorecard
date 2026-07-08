/**
 * Preloaded data from DOT_KPI.xlsx
 * Columns mapped: Parent Supplier, Supplier Entity, Zone, Country,
 *                 On-Time PO Lines, Total Delivered PO Lines,
 *                 X1 Delayed >30 Days, X2 Early >30 Days
 * Period: 2025 YTD
 */

import type { SupplierKpiInputRow } from "./types";

const r = (
  id: string,
  parentSupplier: string,
  supplier: string,
  zone: string,
  country: string,
  onTime: string,
  total: string,
  x1: string,
  x2: string,
): SupplierKpiInputRow => ({
  id,
  supplier,
  parentSupplier,
  zone,
  country,
  kpiApplicability: "Applicable",
  dotPercent: "",
  onTimePoLines: onTime,
  totalDeliveredPoLines: total,
  x1DelayedOver30Days: x1,
  x2EarlyOver30Days: x2,
});

export const DOT_WORKBOOK_ROWS: SupplierKpiInputRow[] = [
  r("dot-wb-1", "Ardagh Group", "Ardagh USA",     "NAZ",    "United States", "900", "1000", "20", "10"),
  r("dot-wb-2", "Ardagh Group", "Ardagh Canada",  "NAZ",    "Canada",        "150", "200",  "10", "5"),
  r("dot-wb-3", "Ardagh Group", "Ardagh Belgium", "Europe", "Belgium",       "40",  "50",   "0",  "0"),
  r("dot-wb-4", "Ardagh Group", "Ardagh Germany", "Europe", "Germany",       "720", "800",  "5",  "12"),
  r("dot-wb-5", "Ardagh Group", "Ardagh Brazil",  "LATAM",  "Brazil",        "300", "400",  "30", "0"),
  r("dot-wb-6", "Ardagh Group", "Ardagh Mexico",  "LATAM",  "Mexico",        "0",   "0",    "15", "20"),
];
