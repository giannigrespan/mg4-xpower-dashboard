/** Parser CSV con virgola o punto e virgola. I decimali italiani restano dentro le virgolette. */

function parseDelimited(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    const next = text[i + 1];
    if (char === '"') {
      if (inQuotes && next === '"') {
        cell += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === delimiter && !inQuotes) {
      row.push(cell.trim());
      cell = "";
    } else if ((char === "\n" || char === "\r") && !inQuotes) {
      if (char === "\r" && next === "\n") i++;
      row.push(cell.trim());
      if (row.some((c) => c !== "")) rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += char;
    }
  }

  if (cell !== "" || row.length > 0) {
    row.push(cell.trim());
    if (row.some((c) => c !== "")) rows.push(row);
  }
  return rows;
}

export function parseCsv(text: string): string[][] {
  const cleaned = text.replace(/^\uFEFF/, "");
  const first = cleaned.split(/\r?\n/).find((line) => line.trim()) ?? "";
  const commas = (first.match(/,/g) ?? []).length;
  const semis = (first.match(/;/g) ?? []).length;
  const delimiter = semis > commas ? ";" : ",";
  return parseDelimited(cleaned, delimiter).map((row) => {
    if (row.length === 1 && (row[0].match(/","/g) ?? []).length >= 3) {
      return parseDelimited(row[0], ",")[0] ?? row;
    }
    return row;
  });
}

export function toCsv(rows: (string | number)[][]): string {
  const lines = rows.map((row) => row.map(escapeCell).join(","));
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

function escapeCell(value: string | number): string {
  const s = String(value);
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}
