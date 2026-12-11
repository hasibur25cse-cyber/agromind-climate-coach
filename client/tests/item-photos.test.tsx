import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PestImage, hasPestPhoto, pestImagePath, riskImagePath, seasonImagePath } from '@/components/domain/ItemPhotos';
import { CropStageBadge } from '@/components/domain/CropStageBadge';
import { PHOTO_CREDITS } from '@/lib/photoCredits';
import '@/i18n';

describe('item photos (plan-2 design track)', () => {
  it('maps verified pest photos by English name', () => {
    expect(pestImagePath('Stem borer', 'rice')).toBe('/images/pests/rice-stem-borer.jpg');
    expect(pestImagePath('Aphid', 'mustard')).toBe('/images/pests/aphid.jpg');
    expect(pestImagePath('Diamondback moth', 'cabbage')).toBe('/images/pests/diamondback-moth.jpg');
    expect(hasPestPhoto('Blast')).toBe(true);
  });

  it('falls back to the crop photo when no pest photo is verified', () => {
    expect(pestImagePath('Yellow mosaic virus', 'mungbean')).toBe('/images/crops/mungbean.jpg');
    expect(hasPestPhoto('Yellow mosaic virus')).toBe(false);
    expect(pestImagePath('Unknown pest', 'unknown-crop')).toBeNull();
  });

  it('renders pest photo with Bangla alt text', () => {
    render(<PestImage pestNameEn="Brown planthopper" cropKey="rice" alt="বাদামি গাছফড়িং" className="h-14 w-14" />);
    const img = screen.getByAltText('বাদামি গাছফড়িং');
    expect(img.getAttribute('src')).toBe('/images/pests/brown-planthopper.jpg');
  });

  it('maps the four weather risks and three seasons', () => {
    expect(riskImagePath('heat')).toBe('/images/risks/heat.jpg');
    expect(riskImagePath('heavy_rain')).toBe('/images/risks/heavy-rain.jpg');
    expect(riskImagePath('drought')).toBe('/images/risks/drought.jpg');
    expect(riskImagePath('cold_wave')).toBe('/images/risks/cold-wave.jpg');
    expect(riskImagePath('cyclone')).toBeNull();
    expect(seasonImagePath('kharif2')).toBe('/images/seasons/kharif2.jpg');
  });

  it('every shipped item photo has a credit with licence and author', () => {
    const itemPhotos = PHOTO_CREDITS.filter((c) => /\/(pests|risks|seasons)\//.test(c.path));
    expect(itemPhotos).toHaveLength(18);
    for (const credit of itemPhotos) {
      expect(credit.author.length).toBeGreaterThan(0);
      expect(credit.licence.length).toBeGreaterThan(0);
      expect(credit.path).not.toContain('yellow-mosaic');
    }
  });

  it('renders a crop stage badge', () => {
    render(<CropStageBadge stage="flowering" />);
    expect(screen.getByText(/ফুল আসা|Flowering/)).toBeTruthy();
  });
});
