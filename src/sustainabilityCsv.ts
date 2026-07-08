import type { SustainabilityApplicability, SustainabilityInputRow } from "./sustainabilityTypes";

// ---------------------------------------------------------------------------
// CSV parsing helpers (shared with other KPI csv modules)
// ---------------------------------------------------------------------------

const normalizeHeader = (header: string) =>
  header.toLowerCase().replace(/[^a-z0-9]/g, "");

const parseCsvText = (text: string): string[][] => {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = "";
  let insideQuotes = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    const nextChar = text[index + 1];

    if (char === '"' && insideQuotes && nextChar === '"') {
      currentCell += '"';
      index += 1;
      continue;
    }

    if (char === '"') {
      insideQuotes = !insideQuotes;
      continue;
    }

    if (char === "," && !insideQuotes) {
      currentRow.push(currentCell.trim());
      currentCell = "";
      continue;
    }

    if ((char === "\n" || char === "\r") && !insideQuotes) {
      if (char === "\r" && nextChar === "\n") {
        index += 1;
      }
      currentRow.push(currentCell.trim());
      if (currentRow.some((cell) => cell.length > 0)) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentCell = "";
      continue;
    }

    currentCell += char;
  }

  currentRow.push(currentCell.trim());
  if (currentRow.some((cell) => cell.length > 0)) {
    rows.push(currentRow);
  }

  return rows;
};

const pick = (row: Record<string, string>, aliases: string[]): string => {
  for (const alias of aliases) {
    const value = row[normalizeHeader(alias)];
    if (value !== undefined) return value;
  }
  return "";
};

const normalizeApplicability = (value: string): SustainabilityApplicability => {
  const normalized = value.trim().toLowerCase();
  if (
    normalized === "not applicable" ||
    normalized === "notapplicable" ||
    normalized === "n/a" ||
    normalized === "na" ||
    normalized === "no" ||
    normalized === "false"
  ) {
    return "Not Applicable";
  }
  return "Applicable";
};

// ---------------------------------------------------------------------------
// CSV import
// ---------------------------------------------------------------------------

export function parseSustainabilityRowsFromCsv(text: string): SustainabilityInputRow[] {
  const matrix = parseCsvText(text);
  if (matrix.length < 2) return [];

  const headers = matrix[0].map(normalizeHeader);

  return matrix.slice(1).map((cells, index) => {
    const row = headers.reduce<Record<string, string>>((accumulator, header, headerIndex) => {
      accumulator[header] = cells[headerIndex] ?? "";
      return accumulator;
    }, {});

    return {
      id: `sustainability-upload-${Date.now()}-${index}`,
      supplierName: pick(row, [
        "supplier_name",
        "Supplier Name",
        "Supplier",
        "suppliername",
      ]),
      category: pick(row, ["category", "Category"]),
      subCategory: pick(row, [
        "sub_category",
        "Sub-category",
        "Sub Category",
        "SubCategory",
        "subcategory",
      ]),
      zone: pick(row, ["zone", "Zone"]),
      co2ReductionPotential: pick(row, [
        "emissions_tco2e_2024",
        "emissionstco2e2024",
        "CO2 Reduction Potential",
        "co2reductionpotential",
        "Committed CO2 Reduction Potential",
        "committedco2reductionpotential",
        "co2",
      ]),
      supplierMaturityScore: pick(row, [
        "supplier_maturity_score_2025",
        "suppliermaturityscore2025",
        "Supplier Maturity Score",
        "suppliermaturityscore",
        "supplier_maturity",
        "suppliermaturity",
      ]),
      eclipseScore: pick(row, [
        "eclipse_score_2025",
        "eclipsescore2025",
        "Eclipse Score",
        "eclipsescore",
        "eclipse",
      ]),
      co2Applicability: normalizeApplicability(
        pick(row, [
          "co2_applicability",
          "co2applicability",
          "CO2 Applicability",
        ]),
      ),
      supplierMaturityApplicability: normalizeApplicability(
        pick(row, [
          "supplier_maturity_applicability",
          "suppliermaturityapplicability",
          "Maturity Applicability",
          "maturityapplicability",
        ]),
      ),
      eclipseApplicability: normalizeApplicability(
        pick(row, [
          "eclipse_applicability",
          "eclipseapplicability",
          "Eclipse Applicability",
          "eclipseapplicability",
        ]),
      ),
    };
  });
}

// ---------------------------------------------------------------------------
// CSV export
// ---------------------------------------------------------------------------

const escapeCsvCell = (value: string | number | null | undefined) => {
  const text = value === null || value === undefined ? "" : String(value);
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
};

export const toCsv = (rows: Array<Array<string | number | null | undefined>>) =>
  rows.map((row) => row.map(escapeCsvCell).join(",")).join("\r\n");
