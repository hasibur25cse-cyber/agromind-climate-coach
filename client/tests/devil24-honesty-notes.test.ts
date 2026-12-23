import { describe, expect, it } from 'vitest';
import bn from '@/i18n/bn.json';
import en from '@/i18n/en.json';
import { priceAgeDays } from '@/pages/app/market';

/**
 * Devil-judge round (2026-12-23): small honesty notes. These tests pin the
 * board-price age calculation and the exact claims shown to farmers and on
 * the public pitch/docs pages, so the wording cannot silently regress.
 */
describe('board price age', () => {
  const now = new Date(2026, 11, 23, 12, 59); // 23 Dec 2026 local

  it('counts whole days from the board date', () => {
    expect(priceAgeDays('2026-11-25', now)).toBe(28);
    expect(priceAgeDays('2026-12-06', now)).toBe(17);
    expect(priceAgeDays('2026-12-23', now)).toBe(0);
  });

  it('reports future and unparsable dates honestly', () => {
    expect(priceAgeDays('2026-12-24', now)).toBe(-1);
    expect(priceAgeDays('not-a-date', now)).toBeNull();
    expect(priceAgeDays('', now)).toBeNull();
  });
});

describe('honesty note wording (bn + en)', () => {
  it('market: old prices are never passed off as today\u2019s', () => {
    expect(bn.market.tab.honestyLine).toContain('পুরোনো দামকে আজকের বলে চালাই না');
    expect(en.market.tab.honestyLine).toContain('never pass an old price');
    expect(bn.market.tab.priceAgeDays).toContain('দিন আগের বোর্ড');
  });

  it('diagnosis: uncertainty, officer, and no dose are explicit', () => {
    expect(bn.assistant.diagnose.disclaimer).toContain('নিশ্চিত রোগ নির্ণয় নয়');
    expect(bn.assistant.diagnose.disclaimer).toContain('ডোজ');
    expect(bn.assistant.diagnose.seeOfficer).toContain('অফিসারকে');
    expect(en.assistant.diagnose.disclaimer).toContain('not a confirmed diagnosis');
    expect(en.assistant.diagnose.disclaimer).toContain('No pesticide name or dose');
  });

  it('ndvi and fertilizer limits are stated', () => {
    expect(bn.ndvi.limitationNote).toContain('ধারার ইঙ্গিত');
    expect(bn.ndvi.limitationNote).toContain('ফাঁক ফাঁকই থাকে');
    expect(bn.fertilizer.dose.soilTestNote).toContain('মাটি-পরীক্ষার বিকল্প নয়');
    expect(en.fertilizer.dose.soilTestNote).toContain('not a substitute for a soil test');
  });

  it('offline: saved data is not a new warning', () => {
    expect(bn.offline.body).toContain('নতুন সতর্কবার্তা');
    expect(en.offline.body).toContain('not a new warning');
  });

  it('docs/pitch: verified data-quality numbers and three revenue streams', () => {
    expect(bn.docs.tech.dataQualityBody).toContain('৬৪ জেলা');
    expect(bn.docs.tech.dataQualityBody).toContain('৫০৩ উপজেলা');
    expect(bn.docs.tech.dataQualityBody).toContain('৪০টি');
    expect(en.docs.tech.dataQualityBody).toContain('64 districts');
    expect(en.docs.tech.dataQualityBody).toContain('503 upazilas');
    expect(en.docs.tech.dataQualityBody).toContain('40 market-price entries');
    expect(bn.docs.pricing.advisoryBody).toContain('কোনো অর্থপ্রদানকারী গ্রাহক নেই');
    expect(bn.showcase.pitch.businessBody).toContain('৳১,৫০০');
    expect(bn.showcase.pitch.businessBody).toContain('৳৫,০০০');
    expect(bn.showcase.pitch.businessBody).toContain('AgroMind Advisory');
    expect(bn.showcase.pitch.businessBody).toContain('কোনো অর্থপ্রদানকারী গ্রাহক নেই');
    expect(en.showcase.pitch.businessBody).toContain('No paying customers yet');
  });
});
