#!/usr/bin/env node
/**
 * Secret scanning gate (free, zero-dependency).
 *
 * Scans git-tracked files for high-confidence secret shapes only, so a
 * real key committed by mistake fails CI instead of silently going live.
 * It deliberately does NOT try to guess entropy: placeholders in
 * .env.example files and fixtures in tests/ must never false-positive.
 *
 * Usage: node scripts/check-secrets.mjs [file ...]
 * With no arguments it scans `git ls-files`. Exit 1 lists file:line and
 * the pattern name only — never the matched value.
 *
 * This complements, not replaces, GitHub's native secret scanning +
 * push protection (a repository setting the owner enables in GitHub
 * Settings -> Code security; see docs/RUNBOOK.md).
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const PLACEHOLDER =
  /replace_me|placeholder|example|your[-_]|<[^>]+>|\*{3,}|x{6,}|test[-_]|[-_]test|fake|dummy|sample/i;

const RULES = [
  { name: 'google-api-key', pattern: /AIza[0-9A-Za-z_-]{35}/ },
  { name: 'aws-access-key-id', pattern: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: 'private-key-block', pattern: /-----BEGIN (?:RSA |EC |OPENSSH |PGP )?PRIVATE KEY-----/ },
  { name: 'github-token', pattern: /\b(?:ghp_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{20,})/ },
  { name: 'slack-token', pattern: /\bxox[baprs]-[A-Za-z0-9-]{10,}/ },
  {
    name: 'jwt-literal',
    pattern: /\beyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}/,
    skipTests: true, // test fixtures contain a fake JWT on purpose
  },
  {
    // A long literal assigned to a known secret variable in source code.
    // Real values belong in the hosting environment, never in the repo.
    name: 'hardcoded-secret-assignment',
    pattern:
      /\b(?:JWT_SECRET|VAPID_PRIVATE_KEY|B2_SECRET_ACCESS_KEY|LLM_API_KEY|GEMINI_API_KEY|GOOGLE_API_KEY|ADMIN_PASSWORD)\s*[:=]\s*['"][^'"]{16,}['"]/,
    skipTests: true,
    skipExamples: true,
  },
];

const URL_WITH_PASSWORD =
  /\b(?:mongodb(?:\+srv)?|postgres(?:ql)?|rediss?):\/\/([^:/@\s'"]+):([^@\s'"]+)@([^\s/'":]+)/g;

function isTestFile(file) {
  return /(^|\/)tests?\//.test(file) || /\.test\.[tj]sx?$/.test(file);
}
function isExampleFile(file) {
  return file.endsWith('.env.example');
}

function scanFile(file) {
  let text;
  try {
    const stat = fs.statSync(file);
    if (!stat.isFile() || stat.size > 2_000_000) return [];
    text = fs.readFileSync(file, 'utf8');
  } catch {
    return [];
  }
  if (text.includes('\0')) return []; // binary
  const findings = [];
  const lines = text.split('\n');
  lines.forEach((line, index) => {
    for (const rule of RULES) {
      if (rule.skipTests && isTestFile(file)) continue;
      if (rule.skipExamples && isExampleFile(file)) continue;
      if (rule.pattern.test(line) && !PLACEHOLDER.test(line)) {
        findings.push({ file, line: index + 1, rule: rule.name });
      }
    }
    for (const match of line.matchAll(URL_WITH_PASSWORD)) {
      const [, user, password, host] = match;
      const placeholder =
        PLACEHOLDER.test(user) ||
        PLACEHOLDER.test(password) ||
        password.length < 8 ||
        ['host', 'localhost', '127.0.0.1', 'cluster.mongodb.net'].includes(host);
      if (!placeholder) {
        findings.push({ file, line: index + 1, rule: 'database-url-with-password' });
      }
    }
  });
  return findings;
}

const args = process.argv.slice(2);
const files =
  args.length > 0
    ? args
    : execFileSync('git', ['ls-files'], { encoding: 'utf8' }).split('\n').filter(Boolean);

const findings = files.flatMap(scanFile);
if (findings.length > 0) {
  console.error('Secret scanning FAILED — possible committed secret(s):');
  for (const f of findings) console.error(`  ${f.file}:${f.line}  (${f.rule})`);
  console.error(
    'Remove the value, rotate the credential (it is compromised once committed), ' +
      'and set it only in the hosting environment. See docs/RUNBOOK.md.',
  );
  process.exit(1);
}
console.log(`Secret scanning passed: ${files.length} tracked files, no high-confidence secrets found.`);
