import { useTranslation } from 'react-i18next';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { formatNumber } from '@/lib/utils';
import type { Pagination } from '@/api/types';

export function AdminPager({
  pagination,
  page,
  onPageChange,
}: {
  pagination?: Pagination;
  page: number;
  onPageChange: (page: number) => void;
}) {
  const { t, i18n } = useTranslation();
  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
      <p className="text-2xs text-muted-foreground">
        {t('admin.dashboard.pageOf', {
          page: formatNumber(pagination?.page ?? 1, i18n.language),
          total: formatNumber(pagination?.totalPages ?? 1, i18n.language),
        })}
        {' · '}
        {formatNumber(pagination?.total ?? 0, i18n.language)} {t('common.results')}
      </p>
      <div className="flex gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={() => onPageChange(Math.max(1, page - 1))}
          disabled={page <= 1}
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          {t('admin.dashboard.prev')}
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => onPageChange(page + 1)}
          disabled={!pagination?.hasMore}
        >
          {t('admin.dashboard.next')}
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}
