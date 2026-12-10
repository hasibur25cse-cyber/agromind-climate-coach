import { describe, expect, it } from 'vitest';
import {
  buildExpansionTerms,
  classifyAdvisorIntent,
  detectRiskTypes,
} from '../src/services/advisorIntent.js';

describe('Agentic routing: classifyAdvisorIntent', () => {
  it('routes crop-choice questions to crop_advice', () => {
    expect(classifyAdvisorIntent('Which crop should I grow this season?')).toBe('crop_advice');
    expect(classifyAdvisorIntent('কোন ফসল লাগাব এই মৌসুমে?')).toBe('crop_advice');
  });

  it('routes fertilizer and irrigation questions to fertilizer', () => {
    expect(classifyAdvisorIntent('How much urea should I apply?')).toBe('fertilizer');
    expect(classifyAdvisorIntent('সার কতটুকু দেব আর সেচ কখন দেব?')).toBe('fertilizer');
  });

  it('routes symptom descriptions to disease', () => {
    expect(classifyAdvisorIntent('My rice leaves have yellow spots and are wilting')).toBe('disease');
    expect(classifyAdvisorIntent('ধান গাছে পোকা লেগেছে, পাতায় দাগ পড়েছে')).toBe('disease');
  });

  it('routes weather questions to weather_risk', () => {
    expect(classifyAdvisorIntent('Will it rain tomorrow? What is the weather risk?')).toBe('weather_risk');
    expect(classifyAdvisorIntent('আবহাওয়া কেমন থাকবে, খরা হবে কি?')).toBe('weather_risk');
  });

  it('routes schedule questions to care_schedule', () => {
    expect(classifyAdvisorIntent('What is my care schedule for this week?')).toBe('care_schedule');
    expect(classifyAdvisorIntent('পরিচর্যার সময়সূচি দেখাও')).toBe('care_schedule');
  });

  it('falls back to general for unmatched questions', () => {
    expect(classifyAdvisorIntent('How do I store harvested potatoes?')).toBe('general');
    expect(classifyAdvisorIntent('বাজারে ধানের দাম কেমন?')).toBe('general');
  });
});

describe('Corrective RAG vocabulary', () => {
  it('detects the risk types a question hints at', () => {
    expect(detectRiskTypes('খরা ও তাপদাহ নিয়ে চিন্তিত')).toEqual(
      expect.arrayContaining(['heat', 'drought']),
    );
    expect(detectRiskTypes('How do I store seeds?')).toEqual([]);
  });

  it('expands with crop aliases in both languages', () => {
    const terms = buildExpansionTerms('ধান গাছে তাপের প্রভাব কী?', 'rice');
    expect(terms).toEqual(expect.arrayContaining(['ধান', 'paddy', 'Rice', 'তাপদাহ']));
  });

  it('infers the crop from the question when no cropKey is given', () => {
    const terms = buildExpansionTerms('আলু চাষে খরা হলে কী হবে?');
    expect(terms).toEqual(expect.arrayContaining(['আলু', 'Potato', 'খরা']));
  });
});
