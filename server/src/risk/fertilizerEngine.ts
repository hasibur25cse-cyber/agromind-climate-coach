import type {
  FertilizerApplicationMethod,
  FertilizerCompatibilityStatus,
  FertilizerFieldCondition,
  IFertilizerApplicationCaution,
  IFertilizerCompatibilityResult,
  IFertilizerCropGuidance,
  IFertilizerPairResult,
  IFertilizerProduct,
  IFertilizerRule,
  IFertilizerSource,
} from '@agromind/shared';
import {
  FERTILIZER_DISCLAIMER,
  FERTILIZER_PRODUCTS,
  FERTILIZER_RULES,
  FERTILIZER_RULE_VERSION,
  FERTILIZER_SOURCES,
} from '../data/fertilizerRules.js';

export interface FertilizerCompatibilityInput {
  products: IFertilizerProduct[];
  customProductNames?: string[];
  fieldCondition?: FertilizerFieldCondition;
  applicationMethod?: FertilizerApplicationMethod;
  cropName?: string;
}

export const FERTILIZER_LOCAL_VERIFICATION_RISK =
  'This source is general or regional guidance. It was not verified for your specific soil, water, product batch or current field conditions. Check the product label and your local agriculture officer before acting.';
export const FERTILIZER_LOCAL_VERIFICATION_RISK_BN =
  'এই সূত্রটি সাধারণ বা আঞ্চলিক নির্দেশনা। আপনার নির্দিষ্ট মাটি, পানি, পণ্যের ব্যাচ বা চলতি জমির অবস্থার জন্য এটি যাচাই করা হয়নি। ব্যবস্থা নেওয়ার আগে পণ্যের লেবেল ও স্থানীয় কৃষি কর্মকর্তার সাথে যাচাই করুন।';

const LOCAL_VERIFICATION_NOTE = `${FERTILIZER_LOCAL_VERIFICATION_RISK} ${FERTILIZER_LOCAL_VERIFICATION_RISK_BN}`;

const CROP_ALIASES: Record<string, string> = {
  betel: 'betel',
  betelleaf: 'betel',
  pan: 'betel',
  paan: 'betel',
  'পান': 'betel',
  'পানপাতা': 'betel',
  'পানপাত': 'betel',
};

const CROP_LABELS: Record<string, { en: string; bn: string }> = {
  betel: { en: 'Betel leaf', bn: 'পান' },
};

function normalizeCropName(cropName: string): string {
  return cropName.trim().toLocaleLowerCase().replace(/[\s_-]+/g, '');
}

export function fertilizerCropKey(cropName?: string): string | null {
  if (!cropName) return null;
  return CROP_ALIASES[normalizeCropName(cropName)] ?? null;
}

const STATUS_RANK: Record<FertilizerCompatibilityStatus, number> = {
  incompatible: 4,
  caution: 3,
  compatible: 2,
  unknown: 1,
};

function sourceFor(sourceId: string): IFertilizerSource {
  return FERTILIZER_SOURCES[sourceId];
}

function ruleSpecificity(rule: IFertilizerRule): number {
  if (rule.productIds?.length === 2) return 100;
  if (rule.productGroups) {
    const [left, right] = rule.productGroups;
    if (left.length === 1 && right.length === 1) return 90;
    if (left.length === 1 || right.length === 1) return 50;
    return 20;
  }
  return 0;
}

function ruleMatchesPair(rule: IFertilizerRule, first: string, second: string): boolean {
  if (rule.kind !== 'pair' || first === second) return false;

  if (rule.productIds) {
    return rule.productIds.includes(first) && rule.productIds.includes(second);
  }

  if (rule.productGroups) {
    const [left, right] = rule.productGroups;
    return (
      (left.includes(first) && right.includes(second)) ||
      (left.includes(second) && right.includes(first))
    );
  }

  return false;
}

function bestRuleForPair(first: string, second: string): IFertilizerRule | null {
  const matches = FERTILIZER_RULES.map((rule, index) => ({ rule, index })).filter(({ rule }) =>
    ruleMatchesPair(rule, first, second),
  );

  matches.sort((left, right) => {
    const statusDifference = STATUS_RANK[right.rule.status] - STATUS_RANK[left.rule.status];
    if (statusDifference !== 0) return statusDifference;
    const specificityDifference = ruleSpecificity(right.rule) - ruleSpecificity(left.rule);
    if (specificityDifference !== 0) return specificityDifference;
    return left.index - right.index;
  });

  return matches[0]?.rule ?? null;
}

function unknownPair(first: IFertilizerProduct, second: IFertilizerProduct): IFertilizerPairResult {
  return {
    productIds: [first.id, second.id],
    productNames: [first.name, second.name],
    productNamesBn: [first.nameBn, second.nameBn],
    status: 'unknown',
    explanationEn:
      'No verified compatibility rule exists for this pair. Do not assume it is safe to mix. Check the product label or ask your local agriculture officer.',
    explanationBn:
      'এই দুই সারের মিশ্রণের জন্য কোনো যাচাইকৃত সামঞ্জস্য বিধি নেই। নিরাপদ বলে ধরে নেবেন না। পণ্যের লেবেল দেখুন বা স্থানীয় কৃষি কর্মকর্তার পরামর্শ নিন।',
    localVerificationRisk: LOCAL_VERIFICATION_NOTE,
  };
}

function pairResult(
  first: IFertilizerProduct,
  second: IFertilizerProduct,
  rule: IFertilizerRule | null,
): IFertilizerPairResult {
  if (!rule) return unknownPair(first, second);

  return {
    productIds: [first.id, second.id],
    productNames: [first.name, second.name],
    productNamesBn: [first.nameBn, second.nameBn],
    status: rule.status,
    ruleId: rule.id,
    titleEn: rule.titleEn,
    titleBn: rule.titleBn,
    explanationEn: rule.explanationEn,
    explanationBn: rule.explanationBn,
    quote: rule.quote,
    source: sourceFor(rule.sourceId),
    localVerificationRisk: LOCAL_VERIFICATION_NOTE,
  };
}

function applicationCautions(
  products: IFertilizerProduct[],
  fieldCondition?: FertilizerFieldCondition,
): IFertilizerApplicationCaution[] {
  if (!fieldCondition) return [];

  const productById = new Map(products.map((product) => [product.id, product]));
  const cautions: IFertilizerApplicationCaution[] = [];

  for (const rule of FERTILIZER_RULES) {
    if (rule.kind !== 'application' || rule.fieldCondition !== fieldCondition) continue;

    for (const productId of rule.productIds ?? []) {
      const product = productById.get(productId);
      if (!product) continue;
      cautions.push({
        productId: product.id,
        productName: product.name,
        productNameBn: product.nameBn,
        status: rule.status,
        ruleId: rule.id,
        titleEn: rule.titleEn,
        titleBn: rule.titleBn,
        explanationEn: rule.explanationEn,
        explanationBn: rule.explanationBn,
        quote: rule.quote,
        source: sourceFor(rule.sourceId),
        localVerificationRisk: LOCAL_VERIFICATION_NOTE,
      });
    }
  }

  return cautions;
}

export function fertilizerCropGuidance(cropName?: string): IFertilizerCropGuidance[] {
  const cropKey = fertilizerCropKey(cropName);
  if (!cropKey) return [];

  const label = CROP_LABELS[cropKey];
  return FERTILIZER_RULES.filter(
    (rule) => rule.kind === 'crop' && rule.cropKeys?.includes(cropKey),
  ).map((rule) => ({
    cropKey,
    cropName: label.en,
    cropNameBn: label.bn,
    status: rule.status,
    ruleId: rule.id,
    titleEn: rule.titleEn,
    titleBn: rule.titleBn,
    explanationEn: rule.explanationEn,
    explanationBn: rule.explanationBn,
    quote: rule.quote,
    source: sourceFor(rule.sourceId),
    localVerificationRisk: LOCAL_VERIFICATION_NOTE,
  }));
}

function overallStatus(
  pairs: IFertilizerPairResult[],
  cautions: IFertilizerApplicationCaution[],
  cropGuidance: IFertilizerCropGuidance[],
): FertilizerCompatibilityStatus {
  const statuses = [
    ...pairs.map((pair) => pair.status),
    ...cautions.map((caution) => caution.status),
    ...cropGuidance.map((guidance) => guidance.status),
  ];
  if (statuses.length === 0) return 'unknown';
  if (statuses.includes('incompatible')) return 'incompatible';
  if (statuses.includes('caution')) return 'caution';
  if (statuses.includes('unknown')) return 'unknown';
  return 'compatible';
}

function collectSources(
  pairs: IFertilizerPairResult[],
  cautions: IFertilizerApplicationCaution[],
  cropGuidance: IFertilizerCropGuidance[],
): IFertilizerSource[] {
  const byId = new Map<string, IFertilizerSource>();
  for (const pair of pairs) {
    if (pair.source) byId.set(pair.source.id, pair.source);
  }
  for (const caution of cautions) {
    byId.set(caution.source.id, caution.source);
  }
  for (const guidance of cropGuidance) {
    byId.set(guidance.source.id, guidance.source);
  }
  return [...byId.values()];
}

export function evaluateFertilizerCompatibility(
  input: FertilizerCompatibilityInput,
): IFertilizerCompatibilityResult {
  const pairs: IFertilizerPairResult[] = [];

  for (let firstIndex = 0; firstIndex < input.products.length; firstIndex += 1) {
    for (let secondIndex = firstIndex + 1; secondIndex < input.products.length; secondIndex += 1) {
      const first = input.products[firstIndex];
      const second = input.products[secondIndex];
      pairs.push(pairResult(first, second, bestRuleForPair(first.id, second.id)));
    }
  }

  const customProducts: IFertilizerProduct[] = (input.customProductNames ?? [])
    .map((name) => name.trim())
    .filter(Boolean)
    .slice(0, 3)
    .map((name, index) => ({
      id: `custom-${index + 1}`,
      name,
      nameBn: name,
      formula: '',
      category: 'micronutrient',
      selectable: false,
    }));

  for (const custom of customProducts) {
    for (const product of input.products) {
      pairs.push(unknownPair(product, custom));
    }
  }

  for (let firstIndex = 0; firstIndex < customProducts.length; firstIndex += 1) {
    for (let secondIndex = firstIndex + 1; secondIndex < customProducts.length; secondIndex += 1) {
      pairs.push(unknownPair(customProducts[firstIndex], customProducts[secondIndex]));
    }
  }

  const cautions = applicationCautions(input.products, input.fieldCondition);
  const cropGuidance = fertilizerCropGuidance(input.cropName);
  const unknownPairs = pairs.filter((pair) => pair.status === 'unknown').length;

  return {
    status: overallStatus(pairs, cautions, cropGuidance),
    pairs,
    applicationCautions: cautions,
    cropGuidance,
    unknownPairs,
    sources: collectSources(pairs, cautions, cropGuidance),
    disclaimer: FERTILIZER_DISCLAIMER,
    ruleVersion: FERTILIZER_RULE_VERSION,
    evaluatedAt: new Date().toISOString(),
    input: {
      productIds: input.products.map((product) => product.id),
      customProductNames: customProducts.map((product) => product.name),
      fieldCondition: input.fieldCondition,
      applicationMethod: input.applicationMethod,
    },
  };
}

export function selectableFertilizerProducts(): IFertilizerProduct[] {
  return FERTILIZER_PRODUCTS.filter((product) => product.selectable);
}

export function fertilizerProductById(productId: string): IFertilizerProduct | undefined {
  return FERTILIZER_PRODUCTS.find((product) => product.id === productId);
}

export const FERTILIZER_DISCLAIMER_TEXT = FERTILIZER_DISCLAIMER;
export const FERTILIZER_RULESET_VERSION = FERTILIZER_RULE_VERSION;
