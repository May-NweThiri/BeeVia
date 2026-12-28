export type CsvTable = {
  headers: string[];
  rows: string[][];
};

function splitLine(line: string, delimiter: string) {
  const cells: string[] = [];
  let current = "";
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (quoted) {
      if (char === '"' && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        current += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === delimiter) {
      cells.push(current.trim());
      current = "";
    } else {
      current += char;
    }
  }
  cells.push(current.trim());
  return cells;
}

export function parseCsv(text: string): CsvTable {
  const clean = text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const lines: string[] = [];
  let current = "";
  let quoted = false;
  for (const char of clean) {
    if (char === '"') quoted = !quoted;
    if (char === "\n" && !quoted) {
      if (current.trim()) lines.push(current);
      current = "";
    } else {
      current += char;
    }
  }
  if (current.trim()) lines.push(current);
  if (lines.length === 0) return { headers: [], rows: [] };

  const first = lines[0];
  const delimiter = (first.split(";").length > first.split(",").length ? ";" : ",") as "," | ";";
  const headers = splitLine(first, delimiter);
  const rows = lines.slice(1).map((line) => splitLine(line, delimiter));
  return { headers, rows };
}

export function guessColumn(headers: string[], names: string[]) {
  const lower = headers.map((header) => header.toLowerCase());
  for (const name of names) {
    const index = lower.findIndex((header) => header === name || header.includes(name));
    if (index >= 0) return index;
  }
  return -1;
}
