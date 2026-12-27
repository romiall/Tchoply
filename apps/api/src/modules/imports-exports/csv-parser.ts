/**
 * Parseur CSV générique (RFC-4180 + détection auto `,` ou `;`, gestion BOM UTF-8).
 * Aucune dépendance à un outil ou format tiers spécifique (US-13.02).
 */
export interface ParsedCsvTable {
  headers: string[];
  rows: Array<{ rowNumber: number; values: Record<string, string> }>;
}

function splitCsvLine(line: string, delimiter: string): string[] {
  const fields: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i]!;
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      fields.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  fields.push(current.trim());
  return fields;
}

export function parseGenericCsv(rawContent: string): ParsedCsvTable {
  const cleaned = rawContent.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines = cleaned
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length === 0) {
    return { headers: [], rows: [] };
  }

  const headerLine = lines[0]!;
  const semicolonCount = (headerLine.match(/;/g) ?? []).length;
  const commaCount = (headerLine.match(/,/g) ?? []).length;
  const delimiter = semicolonCount > commaCount ? ';' : ',';

  const headers = splitCsvLine(headerLine, delimiter).map((h) => h.trim());
  const rows: Array<{ rowNumber: number; values: Record<string, string> }> = [];

  for (let idx = 1; idx < lines.length; idx += 1) {
    const cols = splitCsvLine(lines[idx]!, delimiter);
    const values: Record<string, string> = {};
    for (let c = 0; c < headers.length; c += 1) {
      const header = headers[c];
      if (header) {
        values[header] = cols[c] ?? '';
      }
    }
    rows.push({ rowNumber: idx + 1, values });
  }

  return { headers, rows };
}
