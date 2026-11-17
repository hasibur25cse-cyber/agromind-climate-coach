import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';

export function usePageTitle(title?: string) {
  const { t } = useTranslation();
  useEffect(() => {
    const appName = t('brand.full');
    document.title = title ? `${title} · ${appName}` : appName;
  }, [title, t]);
}
