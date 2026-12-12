/**
 * Genuine handling for the document/data formats AgroMind exchanges
 * (Round-3 track D; map in docs/formats.md):
 * - Markdown: farm-report export builder (GET /api/farms/:id/report.md).
 * - YAML: scheduler-config export/import. A deliberately small, strict
 *   subset parser (nested string maps by 2-space indent, scalar values,
 *   comments) — enough for the documented scheduler config and for reading
 *   the scalar fields of render.yaml-style files. It rejects anything
 *   outside the subset instead of guessing.
 * - JSONL: one-JSON-object-per-line writer/parser used by the market
 *   snapshot export and the opt-in eval log (services/evalLog.ts).
 * HTML is the existing SPA/report pages; images/audio are documented in
 * docs/formats.md where they are handled.
 */

export type YamlScalar = string | number | boolean | null;
export type YamlMap = { [key: string]: YamlScalar | YamlMap };

const YAML_KEY = /^[A-Za-z0-9_-]+$/;

function parseYamlScalar(raw: string): YamlScalar {
  const text = raw.trim();
  if (text === '' || text === '~' || text === 'null') return null;
  if (text === 'true') return true;
  if (text === 'false') return false;
  if (
    (text.startsWith('"') && text.endsWith('"') && text.length >= 2) ||
    (text.startsWith("'") && text.endsWith("'") && text.length >= 2)
  ) {
    const inner = text.slice(1, -1);
    return text.startsWith('"') ? inner.replace(/\\"/g, '"').replace(/\\\\/g, '\\') : inner;
  }
  if (/^-?\d+$/.test(text)) return Number.parseInt(text, 10);
  if (/^-?\d+\.\d+$/.test(text)) return Number.parseFloat(text);
  return text;
}

/**
 * Parse the supported YAML subset: nested maps via 2-space indentation,
 * `key: value` scalars, full-line and trailing ` #` comments (outside
 * quotes). Lists, anchors, block scalars and tabs are rejected with a
 * line-numbered error — never silently misparsed.
 */
export function parseYamlSubset(text: string): YamlMap {
  const root: YamlMap = {};
  // Stack of {indent, map} — root sits at indent -2 so top keys are 0.
  const stack: Array<{ indent: number; map: YamlMap }> = [{ indent: -2, map: root }];
  const lines = text.split(/\r?\n/);

  for (let index = 0; index < lines.length; index += 1) {
    const lineNo = index + 1;
    const rawLine = lines[index];
    if (rawLine.includes('\t')) throw new Error(`YAML line ${lineNo}: tabs are not supported`);
    const withoutComment = rawLine.replace(/\s+#.*$/, '');
    if (!withoutComment.trim() || withoutComment.trim().startsWith('#')) continue;
    if (withoutComment.trim() === '---') continue;

    const indent = withoutComment.length - withoutComment.trimStart().length;
    if (indent % 2 !== 0) throw new Error(`YAML line ${lineNo}: indentation must be a multiple of 2`);
    const content = withoutComment.trim();
    if (content.startsWith('- ')) {
      throw new Error(`YAML line ${lineNo}: lists are outside the supported subset`);
    }
    const colon = content.indexOf(':');
    if (colon <= 0) throw new Error(`YAML line ${lineNo}: expected "key: value"`);
    const key = content.slice(0, colon).trim();
    if (!YAML_KEY.test(key)) throw new Error(`YAML line ${lineNo}: unsupported key "${key}"`);
    const valueText = content.slice(colon + 1).trim();
    if (valueText === '|' || valueText === '>' || valueText.startsWith('&') || valueText.startsWith('*')) {
      throw new Error(`YAML line ${lineNo}: block scalars/anchors are outside the supported subset`);
    }

    while (stack.length > 1 && stack[stack.length - 1].indent >= indent) stack.pop();
    const parent = stack[stack.length - 1];
    if (indent !== parent.indent + 2) {
      throw new Error(`YAML line ${lineNo}: unexpected indentation`);
    }
    if (key in parent.map) throw new Error(`YAML line ${lineNo}: duplicate key "${key}"`);

    if (valueText === '') {
      const child: YamlMap = {};
      parent.map[key] = child;
      stack.push({ indent, map: child });
    } else {
      parent.map[key] = parseYamlScalar(valueText);
    }
  }
  return root;
}

function yamlScalarText(value: YamlScalar): string {
  if (value === null) return 'null';
  if (typeof value === 'boolean' || typeof value === 'number') return String(value);
  // Quote anything a plain scalar could misread (cron expressions contain
  // '*' and spaces; empty strings and ':'/'#' need protection too).
  if (value === '' || /[:#*[\]{}&!|>'"%@`,]/.test(value) || value !== value.trim()) {
    return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
  }
  return value;
}

/** Serialise a nested scalar map to the same YAML subset parseYamlSubset reads. */
export function stringifyYamlSubset(map: YamlMap, indent = 0): string {
  const pad = ' '.repeat(indent);
  const lines: string[] = [];
  for (const [key, value] of Object.entries(map)) {
    if (value !== null && typeof value === 'object') {
      lines.push(`${pad}${key}:`);
      lines.push(stringifyYamlSubset(value, indent + 2).replace(/\n$/, ''));
    } else {
      lines.push(`${pad}${key}: ${yamlScalarText(value)}`);
    }
  }
  return `${lines.join('\n')}\n`;
}

/** JSON Lines: one JSON object per line, trailing newline. */
export function toJsonl(records: Array<Record<string, unknown>>): string {
  return records.map((record) => JSON.stringify(record)).join('\n') + (records.length ? '\n' : '');
}

/** Parse JSON Lines; blank lines are skipped, a bad line throws with its number. */
export function parseJsonl(text: string): Array<Record<string, unknown>> {
  const records: Array<Record<string, unknown>> = [];
  const lines = text.split(/\r?\n/);
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index].trim();
    if (!line) continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      throw new Error(`JSONL line ${index + 1}: invalid JSON`);
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error(`JSONL line ${index + 1}: expected a JSON object`);
    }
    records.push(parsed as Record<string, unknown>);
  }
  return records;
}

export interface FarmReportMarkdownInput {
  farmName: string;
  district: string;
  upazila: string;
  cropName: string;
  cropStage: string | null;
  generatedAt: string;
  risks: Array<{ riskType: string; level: string; explanation: string; computedAt: string }>;
}

/**
 * Markdown farm report (the .md twin of the HTML print report). Only real
 * stored data is rendered; a farm with no risk snapshot says so plainly.
 */
export function buildFarmReportMarkdown(input: FarmReportMarkdownInput): string {
  const escape = (value: string) => value.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
  const lines: string[] = [
    `# AgroMind farm report — ${escape(input.farmName)}`,
    '',
    `- District: ${escape(input.district)}`,
    `- Upazila: ${escape(input.upazila)}`,
    `- Crop: ${escape(input.cropName)}${input.cropStage ? ` (${escape(input.cropStage)})` : ''}`,
    `- Generated: ${input.generatedAt}`,
    '',
    '## Latest climate risks',
    '',
  ];
  if (input.risks.length === 0) {
    lines.push('No risk snapshot has been computed for this farm yet.', '');
  } else {
    lines.push('| Risk | Level | Explanation | Computed at |', '| --- | --- | --- | --- |');
    for (const risk of input.risks) {
      lines.push(
        `| ${escape(risk.riskType)} | ${escape(risk.level)} | ${escape(risk.explanation)} | ${escape(risk.computedAt)} |`,
      );
    }
    lines.push('');
  }
  lines.push(
    'Risk types are heat, heavy_rain, drought and cold_wave (NASA POWER pipeline).',
    'This is an estimate to support decisions, not a certain forecast.',
    '',
  );
  return lines.join('\n');
}
