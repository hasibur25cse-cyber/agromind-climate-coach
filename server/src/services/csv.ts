/** Minimal RFC-4180 CSV builder with spreadsheet formula-injection guard. */
export function csvCell(value: unknown): string {
  let text = value === null || value === undefined ? '' : String(value);
  // Neutralise formula injection (=, +, -, @, tab/CR led cells).
  if (/^\s*[=+\-@|\t\r]/.test(text)) text = `'${text}`;
  if (/[",\n\r]/.test(text)) text = `"${text.replace(/"/g, '""')}"`;
  return text;
}

export function toCsv(headers: string[], rows: unknown[][]): string {
  const lines = [headers.map(csvCell).join(',')];
  for (const row of rows) lines.push(row.map(csvCell).join(','));
  // BOM so Excel renders Bengali names correctly.
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}
