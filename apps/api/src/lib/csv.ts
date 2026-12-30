import {
  farmerInputSchema,
  MAX_BATCH_SIZE,
  type FarmerInput,
} from "@shambashield/shared";
import { accountAddressToBytes } from "@shambashield/stellar";

export interface CsvRowError {
  row: number;
  message: string;
}

export class CsvImportError extends Error {
  readonly errors: CsvRowError[];

  constructor(errors: CsvRowError[]) {
    const first = errors[0];
    super(
      errors.length === 1 && first
        ? `CSV row ${first.row}: ${first.message}`
        : `CSV has ${errors.length} invalid rows. First error: row ${first?.row ?? "?"}: ${first?.message ?? "invalid row"}`,
    );
    this.name = "CsvImportError";
    this.errors = errors;
  }
}

const REQUIRED_COLUMNS = [
  "external_ref",
  "full_name",
  "phone",
  "lat",
  "lon",
  "payout_address",
  "payout_provider",
  "consent_version",
  "consent_language",
  "consent_method",
  "consent_captured_at",
] as const;

function parseCsvRows(input: string): string[][] {
  const text = input.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  let quoteRow = 1;

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (char === undefined) {
      break;
    }
    if (inQuotes) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"') {
      if (field.length > 0) {
        throw new CsvImportError([
          { row: quoteRow, message: "Unexpected quote inside an unquoted field." },
        ]);
      }
      inQuotes = true;
      quoteRow = rows.length + 1;
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[i + 1] === "\n") {
        i += 1;
      }
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += char;
    }
  }

  if (inQuotes) {
    throw new CsvImportError([
      { row: quoteRow, message: "Quoted field is not closed." },
    ]);
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((cells) => cells.some((cell) => cell.trim().length > 0));
}

function isValidAccountAddress(address: string): boolean {
  try {
    accountAddressToBytes(address);
    return true;
  } catch {
    return false;
  }
}

function parseCoordinate(raw: string, label: string): number {
  if (raw.trim() === "") {
    throw new Error(`${label} is required.`);
  }
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) {
    throw new Error(`${label} must be a number.`);
  }
  return parsed;
}

/**
 * Parse an uploaded farmer CSV as data only.
 * Never execute formulas or render cell content as HTML.
 */
export function parseFarmerCsv(csv: string): FarmerInput[] {
  if (csv.trim().length === 0) {
    throw new CsvImportError([{ row: 1, message: "CSV is empty." }]);
  }

  const rows = parseCsvRows(csv);
  const headerRow = rows[0];
  if (headerRow === undefined) {
    throw new CsvImportError([{ row: 1, message: "CSV header is missing." }]);
  }

  const header = headerRow.map((cell) => cell.trim().toLowerCase());
  const uniqueHeader = new Set(header);
  if (uniqueHeader.size !== header.length) {
    throw new CsvImportError([{ row: 1, message: "CSV header has duplicate columns." }]);
  }
  const missingColumns = REQUIRED_COLUMNS.filter((column) => !uniqueHeader.has(column));
  const unknownColumns = header.filter(
    (column) => !(REQUIRED_COLUMNS as readonly string[]).includes(column),
  );
  if (missingColumns.length > 0) {
    throw new CsvImportError([
      { row: 1, message: `Missing columns: ${missingColumns.join(", ")}.` },
    ]);
  }
  if (unknownColumns.length > 0) {
    throw new CsvImportError([
      { row: 1, message: `Unexpected columns: ${unknownColumns.join(", ")}.` },
    ]);
  }

  const columnIndex = new Map(header.map((name, index) => [name, index]));
  const dataRows = rows.slice(1);
  if (dataRows.length === 0) {
    throw new CsvImportError([{ row: 2, message: "CSV has no farmer rows." }]);
  }
  if (dataRows.length > MAX_BATCH_SIZE) {
    throw new CsvImportError([
      {
        row: MAX_BATCH_SIZE + 2,
        message: `CSV cannot contain more than ${MAX_BATCH_SIZE} farmers.`,
      },
    ]);
  }

  const errors: CsvRowError[] = [];
  const farmers: FarmerInput[] = [];

  for (let i = 0; i < dataRows.length; i += 1) {
    const rowNumber = i + 2;
    const cells = dataRows[i];
    if (cells === undefined) {
      continue;
    }
    if (cells.length !== header.length) {
      errors.push({
        row: rowNumber,
        message: `Expected ${header.length} columns, found ${cells.length}.`,
      });
      continue;
    }
    const cell = (column: (typeof REQUIRED_COLUMNS)[number]): string => {
      const index = columnIndex.get(column);
      return index === undefined ? "" : (cells[index] ?? "").trim();
    };
    try {
      const candidate = {
        externalRef: cell("external_ref"),
        fullName: cell("full_name"),
        phone: cell("phone"),
        lat: parseCoordinate(cell("lat"), "lat"),
        lon: parseCoordinate(cell("lon"), "lon"),
        payoutAddress: cell("payout_address"),
        payoutProvider: cell("payout_provider"),
        consent: {
          version: cell("consent_version"),
          language: cell("consent_language"),
          method: cell("consent_method"),
          capturedAt: cell("consent_captured_at"),
        },
      };
      const parsed = farmerInputSchema.safeParse(candidate);
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        const path = issue?.path.join(".") || "row";
        errors.push({
          row: rowNumber,
          message: `${path}: ${issue?.message ?? "invalid row"}`,
        });
        continue;
      }
      if (!isValidAccountAddress(parsed.data.payoutAddress)) {
        errors.push({
          row: rowNumber,
          message: "payout_address: Must be a valid Stellar account address.",
        });
        continue;
      }
      farmers.push(parsed.data);
    } catch (error) {
      errors.push({
        row: rowNumber,
        message: error instanceof Error ? error.message : "invalid row",
      });
    }
  }

  if (errors.length > 0) {
    throw new CsvImportError(errors);
  }
  return farmers;
}
