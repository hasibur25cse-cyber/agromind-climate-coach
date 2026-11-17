import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import type { CropStage, RiskType } from '@agromind/shared';

const sourceSchema = z.object({
  name: z.string().min(1),
  publisher: z.string().min(1),
  url: z.string().url(),
  retrievedAt: z.string().min(1),
});

const levelSchema = z.object({
  level: z.enum(['low', 'moderate', 'high']),
  operator: z.enum(['>=', '<=', '>', '<']),
  threshold: z.number(),
  score: z.number().min(0).max(100),
});

const ruleSchema = z.object({
  id: z.string().min(1),
  riskType: z.enum(['heat', 'heavy_rain', 'drought', 'cold_wave']),
  cropScope: z.enum(['rice', 'any']).default('rice'),
  verified: z.boolean(),
  stages: z.array(z.enum(['sowing', 'vegetative', 'flowering', 'ripening', 'harvest'])).min(1),
  metric: z.enum(['tmax', 'tmin', 'precipitation', 'dryDays']),
  windowDays: z.number().int().positive(),
  unit: z.string().min(1),
  levels: z.array(levelSchema).min(1),
  explanation: z.record(z.string()),
  description: z.string().min(1),
  limitation: z.string().min(1),
  sources: z.array(sourceSchema).min(1),
});

const rulesetSchema = z.object({
  version: z.string().regex(/^\d+\.\d+\.\d+$/),
  publishedAt: z.string().min(1),
  cropKeywords: z.array(z.string().min(1)).min(1),
  rules: z.array(ruleSchema).min(1),
});

export type RiskRule = z.infer<typeof ruleSchema>;
export type RiskRuleLevel = z.infer<typeof levelSchema>;
export type RiskRuleSource = z.infer<typeof sourceSchema>;
export type RiskRuleset = z.infer<typeof rulesetSchema>;

let cachedRuleset: RiskRuleset | null = null;

const rulesPath = fileURLToPath(new URL('./riskRules.v1.json', import.meta.url));

export function getRiskRuleset(): RiskRuleset {
  if (cachedRuleset) return cachedRuleset;
  const raw = readFileSync(rulesPath, 'utf8');
  cachedRuleset = rulesetSchema.parse(JSON.parse(raw));
  return cachedRuleset;
}

export function getRuleForRiskType(riskType: RiskType): RiskRule | undefined {
  return getRiskRuleset().rules.find((rule) => rule.riskType === riskType);
}

export function cropMatches(cropName: string): boolean {
  const normalized = cropName.trim().toLowerCase();
  if (!normalized) return false;
  return getRiskRuleset().cropKeywords.some((keyword) => normalized.includes(keyword.toLowerCase()));
}

export function stageMatches(rule: RiskRule, stage: CropStage | null | undefined): boolean {
  const allStages: CropStage[] = ['sowing', 'vegetative', 'flowering', 'ripening', 'harvest'];
  const ruleIsStageAgnostic = allStages.every((item) => rule.stages.includes(item));
  if (ruleIsStageAgnostic) return true;
  if (!stage) return false;
  return rule.stages.includes(stage);
}
