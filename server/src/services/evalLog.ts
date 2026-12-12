import fs from 'node:fs';
import path from 'node:path';
import { logger } from '../config/logger.js';

/**
 * Opt-in JSONL eval/benchmark log (Round-3 track D).
 *
 * Enabled only when EVAL_LOG_PATH is set (env-gated, default off — zero-env
 * behaviour is unchanged). Each event is appended as one JSON line so runs
 * can be diffed/benchmarked offline (see docs/formats.md). Events carry
 * outcomes only — never photos, audio, question text, or secrets. A write
 * failure is logged and swallowed: eval logging must never break a request
 * or a scheduled job.
 */
export function isEvalLogEnabled(): boolean {
  return Boolean(process.env.EVAL_LOG_PATH?.trim());
}

export async function appendEvalLog(event: Record<string, unknown>): Promise<boolean> {
  const target = process.env.EVAL_LOG_PATH?.trim();
  if (!target) return false;
  try {
    await fs.promises.mkdir(path.dirname(path.resolve(target)), { recursive: true });
    const line = `${JSON.stringify({ at: new Date().toISOString(), ...event })}\n`;
    await fs.promises.appendFile(target, line, 'utf8');
    return true;
  } catch (error) {
    logger.warn({ err: error }, 'Eval log append failed');
    return false;
  }
}
