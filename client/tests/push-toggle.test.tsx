import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PushToggle } from '@/pages/app/PushToggle';
import { changeAppLanguage } from '@/i18n';
import type { PushState } from '@/lib/push';

const mockPush = vi.hoisted(() => ({
  state: 'unsubscribed' as PushState,
  failState: false,
  subscribe: vi.fn(),
  unsubscribe: vi.fn(),
  test: vi.fn(),
}));

vi.mock('@/lib/push', () => ({
  getPushState: () => (mockPush.failState ? Promise.reject(new Error('network')) : Promise.resolve(mockPush.state)),
  subscribeToPush: () => mockPush.subscribe(),
  unsubscribeFromPush: () => mockPush.unsubscribe(),
}));

vi.mock('@/api/endpoints', () => ({
  api: { push: { test: () => mockPush.test() } },
}));

describe('PushToggle', () => {
  beforeEach(async () => {
    await changeAppLanguage('bn');
    mockPush.state = 'unsubscribed';
    mockPush.failState = false;
    mockPush.subscribe.mockReset().mockResolvedValue('subscribed');
    mockPush.unsubscribe.mockReset().mockResolvedValue('unsubscribed');
    mockPush.test.mockReset().mockResolvedValue({ configured: true, subscriptions: 1, sent: 1 });
  });

  it('shows an honest not-configured state with no operable toggle', async () => {
    mockPush.state = 'not-configured';
    render(<PushToggle />);

    expect(
      await screen.findByText(/সার্ভারে পুশ নোটিফিকেশন এখনো চালু করা হয়নি/),
    ).toBeInTheDocument();
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
  });

  it('a failed state read shows an error, not "not configured" (audit E)', async () => {
    mockPush.failState = true;
    render(<PushToggle />);

    expect(await screen.findByText(/পুশ নোটিফিকেশন বদলানো যায়নি/)).toBeInTheDocument();
    expect(screen.queryByText(/সার্ভারে পুশ নোটিফিকেশন এখনো চালু করা হয়নি/)).not.toBeInTheDocument();
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
  });

  it('shows the unsupported-browser state', async () => {
    mockPush.state = 'unsupported';
    render(<PushToggle />);

    expect(await screen.findByText(/এই ব্রাউজারে পুশ নোটিফিকেশন চলে না/)).toBeInTheDocument();
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
  });

  it('shows the permission-denied state', async () => {
    mockPush.state = 'denied';
    render(<PushToggle />);

    expect(await screen.findByText(/বিজ্ঞপ্তির অনুমতি বন্ধ/)).toBeInTheDocument();
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
  });

  it('turning the switch on subscribes and shows the on state + test button', async () => {
    render(<PushToggle />);

    const toggle = await screen.findByRole('switch');
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(toggle);

    await waitFor(() => expect(mockPush.subscribe).toHaveBeenCalled());
    expect(await screen.findByText(/চালু আছে/)).toBeInTheDocument();
    expect(screen.getByRole('switch')).toHaveAttribute('aria-checked', 'true');
    expect(
      screen.getByRole('button', { name: /পরীক্ষামূলক বিজ্ঞপ্তি পাঠান/ }),
    ).toBeInTheDocument();
  });

  it('turning the switch off unsubscribes', async () => {
    mockPush.state = 'subscribed';
    render(<PushToggle />);

    const toggle = await screen.findByRole('switch');
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(toggle);

    await waitFor(() => expect(mockPush.unsubscribe).toHaveBeenCalled());
    expect(await screen.findByText(/বন্ধ আছে/)).toBeInTheDocument();
  });

  it('test button reports delivery honestly', async () => {
    mockPush.state = 'subscribed';
    render(<PushToggle />);

    fireEvent.click(await screen.findByRole('button', { name: /পরীক্ষামূলক বিজ্ঞপ্তি পাঠান/ }));
    expect(await screen.findByText(/পরীক্ষামূলক বিজ্ঞপ্তি পাঠানো হয়েছে/)).toBeInTheDocument();

    mockPush.test.mockResolvedValue({ configured: true, subscriptions: 0, sent: 0 });
    fireEvent.click(screen.getByRole('button', { name: /পরীক্ষামূলক বিজ্ঞপ্তি পাঠান/ }));
    expect(await screen.findByText(/কোনো ডিভাইসে বিজ্ঞপ্তি পৌঁছায়নি/)).toBeInTheDocument();
  });
});
