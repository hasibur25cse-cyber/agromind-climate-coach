import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NotificationBell } from '@/components/layout/NotificationBell';
import { changeAppLanguage } from '@/i18n';
import type { NotificationFeed } from '@/api/types';

const mockApi = vi.hoisted(() => ({
  list: vi.fn(),
  markRead: vi.fn(),
  markAllRead: vi.fn(),
}));

vi.mock('@/api/endpoints', () => ({
  api: {
    notifications: {
      list: () => mockApi.list(),
      markRead: (id: string) => mockApi.markRead(id),
      markAllRead: () => mockApi.markAllRead(),
    },
  },
}));

vi.mock('@/lib/useEventStream', () => ({
  useEventStream: () => ({ supported: false, connected: false, lastEvent: null }),
}));

function feed(items: NotificationFeed['items'], unreadCount: number): NotificationFeed {
  return { items, unreadCount };
}

describe('NotificationBell', () => {
  beforeEach(async () => {
    await changeAppLanguage('bn');
    mockApi.list.mockReset();
    mockApi.markRead.mockReset().mockResolvedValue({ read: true });
    mockApi.markAllRead.mockReset().mockResolvedValue({ updated: 1 });
  });

  it('renders unread badge and lists notifications in the panel', async () => {
    mockApi.list.mockResolvedValue(
      feed(
        [
          {
            id: 'n1',
            audience: 'all',
            type: 'announcement',
            title: 'জাতীয় ঘোষণা',
            body: 'সবার জন্য বার্তা',
            read: false,
            createdAt: new Date().toISOString(),
          },
          {
            id: 'n2',
            audience: 'user',
            type: 'officer_reply',
            title: 'অফিসার উত্তর দিয়েছেন',
            body: 'আগের বার্তা',
            link: '/app/community',
            read: true,
            createdAt: new Date().toISOString(),
          },
        ],
        1,
      ),
    );
    render(
      <MemoryRouter>
        <NotificationBell />
      </MemoryRouter>,
    );

    const badge = await screen.findByTestId('notification-badge');
    expect(badge).toHaveTextContent('১');

    fireEvent.click(screen.getByRole('button', { name: /নোটিফিকেশন/ }));
    expect(await screen.findByText('জাতীয় ঘোষণা')).toBeInTheDocument();
    expect(screen.getByText('সবার জন্য বার্তা')).toBeInTheDocument();
    expect(screen.getByText('অফিসার উত্তর দিয়েছেন')).toBeInTheDocument();
    expect(screen.getByText('সব পড়া হয়েছে')).toBeInTheDocument();
  });

  it('shows empty state and no badge when there are no notifications', async () => {
    mockApi.list.mockResolvedValue(feed([], 0));
    render(
      <MemoryRouter>
        <NotificationBell />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'নোটিফিকেশন' }));
    expect(await screen.findByText('এখনো কোনো নোটিফিকেশন নেই')).toBeInTheDocument();
    expect(screen.queryByTestId('notification-badge')).not.toBeInTheDocument();
  });
});
