import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { app } from '../src/app.js';
import { env } from '../src/config/env.js';
import { User } from '../src/models/User.js';
import { Farm } from '../src/models/Farm.js';
import { RiskSnapshot } from '../src/models/RiskSnapshot.js';
import {
  buildFarmReportMarkdown,
  parseJsonl,
  parseYamlSubset,
  stringifyYamlSubset,
  toJsonl,
} from '../src/services/formats.js';
import { appendEvalLog, isEvalLogEnabled } from '../src/services/evalLog.js';

describe('YAML subset parser/serialiser', () => {
  it('parses nested maps, scalars and comments', () => {
    const parsed = parseYamlSubset(
      [
        '# scheduler config',
        'scheduler:',
        '  enabled: true',
        '  timezone: Asia/Dhaka # local time',
        '  riskCooldownHours: 24',
        '  jobs:',
        '    riskAlert:',
        '      cron: "0 6 * * *"',
        '',
      ].join('\n'),
    );
    expect(parsed).toEqual({
      scheduler: {
        enabled: true,
        timezone: 'Asia/Dhaka',
        riskCooldownHours: 24,
        jobs: { riskAlert: { cron: '0 6 * * *' } },
      },
    });
  });

  it('round-trips through the serialiser (cron stars quoted)', () => {
    const map = { scheduler: { enabled: false, jobs: { riskAlert: { cron: '0 6 * * *' } } } };
    const yaml = stringifyYamlSubset(map);
    expect(yaml).toContain('cron: "0 6 * * *"');
    expect(parseYamlSubset(yaml)).toEqual(map);
  });

  it('rejects lists, tabs, duplicates and bad indentation instead of guessing', () => {
    expect(() => parseYamlSubset('items:\n  - one\n')).toThrow(/lists/);
    expect(() => parseYamlSubset('a:\n\tb: 1\n')).toThrow(/tabs/);
    expect(() => parseYamlSubset('a: 1\na: 2\n')).toThrow(/duplicate/);
    expect(() => parseYamlSubset('a:\n   b: 1\n')).toThrow(/indentation/);
  });
});

describe('JSONL writer/parser + eval log', () => {
  it('round-trips records, one object per line', () => {
    const text = toJsonl([{ key: 'rice', price: null }, { key: 'potato', price: 30 }]);
    expect(text.trim().split('\n')).toHaveLength(2);
    expect(parseJsonl(text)).toEqual([
      { key: 'rice', price: null },
      { key: 'potato', price: 30 },
    ]);
    expect(parseJsonl('\n\n')).toEqual([]);
    expect(() => parseJsonl('{"ok":true}\nnot json\n')).toThrow(/line 2/);
  });

  it('eval log is off by default and appends JSONL when EVAL_LOG_PATH is set', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agromind-eval-'));
    const target = path.join(dir, 'eval.jsonl');
    const previous = process.env.EVAL_LOG_PATH;
    try {
      delete process.env.EVAL_LOG_PATH;
      expect(isEvalLogEnabled()).toBe(false);
      expect(await appendEvalLog({ event: 'x' })).toBe(false);
      expect(fs.existsSync(target)).toBe(false);

      process.env.EVAL_LOG_PATH = target;
      expect(await appendEvalLog({ event: 'fertilizer_ocr', unclear: true })).toBe(true);
      expect(await appendEvalLog({ event: 'scheduler_risk_run', alertsSent: 1 })).toBe(true);
      const records = parseJsonl(fs.readFileSync(target, 'utf8'));
      expect(records).toHaveLength(2);
      expect(records[0].event).toBe('fertilizer_ocr');
      expect(records[0].at).toBeTruthy();
    } finally {
      if (previous === undefined) delete process.env.EVAL_LOG_PATH;
      else process.env.EVAL_LOG_PATH = previous;
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('Markdown farm report builder', () => {
  it('renders stored risks and honestly reports a missing snapshot', () => {
    const withRisks = buildFarmReportMarkdown({
      farmName: 'Test Farm',
      district: 'Dhaka',
      upazila: 'Savar',
      cropName: 'Rice',
      cropStage: 'vegetative',
      generatedAt: '2026-12-13T00:00:00.000Z',
      risks: [
        {
          riskType: 'heavy_rain',
          level: 'high',
          explanation: 'Heavy rain | flooding risk',
          computedAt: '2026-12-12T00:00:00.000Z',
        },
      ],
    });
    expect(withRisks).toContain('# AgroMind farm report — Test Farm');
    expect(withRisks).toContain('| heavy_rain | high | Heavy rain \\| flooding risk |');

    const empty = buildFarmReportMarkdown({
      farmName: 'Test Farm',
      district: 'Dhaka',
      upazila: 'Savar',
      cropName: 'Rice',
      cropStage: null,
      generatedAt: '2026-12-13T00:00:00.000Z',
      risks: [],
    });
    expect(empty).toContain('No risk snapshot has been computed');
  });
});

const farmerId = '65f1a2b3c4d5e6f7a8b9c0d9';
const adminId = '65f1a2b3c4d5e6f7a8b9c0da';
const farmId = '65f1a2b3c4d5e6f7a8b9c0db';

function token(userId: string, role: string): string {
  return jwt.sign({ userId, role, email: `${role}@agromind.local` }, env.JWT_SECRET);
}

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(User, 'findById').mockImplementation((async (id: string) => ({
    id,
    _id: id,
    role: id === adminId ? 'admin' : 'farmer',
    email: 'user@agromind.local',
    district: 'Dhaka',
  })) as never);
});

describe('format export endpoints', () => {
  it('GET market-snapshot.jsonl requires auth and exports the dated snapshot', async () => {
    expect((await request(app).get('/api/formats/market-snapshot.jsonl')).status).toBe(401);

    const res = await request(app)
      .get('/api/formats/market-snapshot.jsonl')
      .set('Authorization', `Bearer ${token(farmerId, 'farmer')}`);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('application/x-ndjson');
    const records = parseJsonl(res.text);
    expect(records.length).toBeGreaterThan(0);
    for (const record of records) {
      expect(record.snapshotRetrievedAt).toBe('2026-12-10');
      if (record.latestPrice !== null) {
        const price = record.latestPrice as Record<string, unknown>;
        expect(price.priceDate).toBeTruthy();
        expect(price.source).toBeTruthy();
      }
    }
  });

  it('scheduler YAML export/validate are admin-only; validate never applies', async () => {
    const asFarmer = await request(app)
      .get('/api/formats/scheduler-config.yaml')
      .set('Authorization', `Bearer ${token(farmerId, 'farmer')}`);
    expect(asFarmer.status).toBe(403);

    const exported = await request(app)
      .get('/api/formats/scheduler-config.yaml')
      .set('Authorization', `Bearer ${token(adminId, 'admin')}`);
    expect(exported.status).toBe(200);
    expect(exported.headers['content-type']).toContain('application/yaml');
    expect(exported.text).toContain('scheduler:');
    expect(exported.text).toContain('enabled: false');

    const validated = await request(app)
      .post('/api/formats/scheduler-config/validate')
      .set('Authorization', `Bearer ${token(adminId, 'admin')}`)
      .send({ yaml: 'scheduler:\n  enabled: true\n  jobs:\n    riskAlert:\n      cron: "0 6 * * *"\n' });
    expect(validated.status).toBe(200);
    expect(validated.body.data.valid).toBe(true);
    expect(validated.body.data.applied).toBe(false);
    expect(validated.body.data.config.riskCron).toBe('0 6 * * *');

    const invalid = await request(app)
      .post('/api/formats/scheduler-config/validate')
      .set('Authorization', `Bearer ${token(adminId, 'admin')}`)
      .send({ yaml: 'scheduler:\n  jobs:\n    riskAlert:\n      cron: "99 6 * * *"\n' });
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.code).toBe('INVALID_YAML');
  });

  it('GET farm report.md downloads Markdown for the owner', async () => {
    vi.spyOn(Farm, 'findById').mockResolvedValue({
      id: farmId,
      _id: farmId,
      owner: { toString: () => farmerId },
      name: 'Test Farm',
      district: 'Dhaka',
      upazila: 'Savar',
      crop: { name: 'Rice', stage: 'vegetative' },
    } as never);
    const lean = vi.fn().mockResolvedValue([
      {
        riskType: 'heat',
        level: 'moderate',
        explanation: 'Heat is moderate.',
        computedAt: new Date('2026-12-12T00:00:00Z'),
      },
    ]);
    vi.spyOn(RiskSnapshot, 'find').mockReturnValue({
      sort: () => ({ limit: () => ({ lean }) }),
    } as never);

    const res = await request(app)
      .get(`/api/farms/${farmId}/report.md`)
      .set('Authorization', `Bearer ${token(farmerId, 'farmer')}`);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/markdown');
    expect(res.headers['content-disposition']).toContain('.md');
    expect(res.text).toContain('# AgroMind farm report — Test Farm');
    expect(res.text).toContain('| heat | moderate |');
  });
});
