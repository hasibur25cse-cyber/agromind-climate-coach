import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Button } from '@/components/ui/button';
import { RiskBadge, ConfidenceBadge } from '@/components/common/RiskBadge';
import { EmptyState } from '@/components/common/States';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import '@/i18n';

describe('design system primitives', () => {
  it('renders buttons with accessible names and disabled state', () => {
    render(
      <div>
        <Button>সংরক্ষণ</Button>
        <Button disabled>নিষ্ক্রিয়</Button>
      </div>,
    );
    expect(screen.getByRole('button', { name: 'সংরক্ষণ' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'নিষ্ক্রিয়' })).toBeDisabled();
  });

  it('renders risk badges with text labels as well as colour', () => {
    render(
      <div>
        <RiskBadge level="low" />
        <RiskBadge level="moderate" />
        <RiskBadge level="high" />
        <RiskBadge level="unknown" />
        <ConfidenceBadge level="high" />
      </div>,
    );
    expect(screen.getByText('ভালো')).toBeInTheDocument();
    expect(screen.getByText('মাঝারি')).toBeInTheDocument();
    expect(screen.getByText('ঝুঁকি')).toBeInTheDocument();
    expect(screen.getByText('তথ্য নেই')).toBeInTheDocument();
    expect(screen.getByText(/আস্থা/)).toBeInTheDocument();
  });

  it('associates labels with inputs', () => {
    render(
      <div>
        <Label htmlFor="farm-name">খামারের নাম</Label>
        <Input id="farm-name" />
      </div>,
    );
    expect(screen.getByLabelText('খামারের নাম')).toHaveAttribute('id', 'farm-name');
  });

  it('renders honest empty states without fabricated values', () => {
    render(<EmptyState title="কোনো তথ্য নেই" description="এখনো কোনো বাস্তব তথ্য আসেনি।" />);
    expect(screen.getByRole('heading', { name: 'কোনো তথ্য নেই' })).toBeInTheDocument();
    expect(screen.queryByText(/\d{2,}/)).not.toBeInTheDocument();
  });
});
