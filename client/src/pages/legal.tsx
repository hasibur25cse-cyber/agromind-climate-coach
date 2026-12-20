import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { FileText, ShieldCheck, type LucideIcon } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { usePageTitle } from '@/hooks/usePageTitle';

/**
 * Public Terms of Use (/terms) and Privacy Policy (/privacy) pages.
 * Content lives in i18n (legal.*) in Bangla and English; the privacy
 * text expands the about-ai privacy section honestly (what is stored,
 * who sees it, export/delete, admin-assisted password reset, no email).
 */

interface LegalSection {
  heading: string;
  body: string;
}

function LegalPage({
  titleKey,
  introKey,
  sectionsKey,
  icon: Icon,
  otherTo,
  otherTitleKey,
}: {
  titleKey: string;
  introKey: string;
  sectionsKey: string;
  icon: LucideIcon;
  otherTo: string;
  otherTitleKey: string;
}) {
  const { t } = useTranslation();
  usePageTitle(t(titleKey));
  const sections = t(sectionsKey, { returnObjects: true }) as LegalSection[];

  return (
    <div className="mx-auto w-full max-w-3xl py-8">
      <div className="flex items-center gap-3">
        <span className="icon-tile h-11 w-11 bg-tab-advice-soft text-tab-advice ring-1 ring-tab-advice/15">
          <Icon className="h-5 w-5" aria-hidden="true" />
        </span>
        <div>
          <h1 className="text-2xl font-bold leading-tight">{t(titleKey)}</h1>
          <p className="text-xs text-muted-foreground">{t('legal.lastUpdated')}</p>
        </div>
      </div>

      <p className="mt-5 leading-8 text-muted-foreground">{t(introKey)}</p>

      <Card className="mt-6 px-5 py-2 sm:px-7">
        {sections.map((section) => (
          <section key={section.heading} className="border-b border-border py-5 last:border-b-0">
            <h2 className="text-base font-bold">{section.heading}</h2>
            <p className="mt-2 text-sm leading-7 text-muted-foreground">{section.body}</p>
          </section>
        ))}
      </Card>

      <p className="mt-6 text-sm">
        <Link to={otherTo} className="font-semibold text-primary underline underline-offset-4">
          {t(otherTitleKey)}
        </Link>
      </p>
    </div>
  );
}

export function TermsPage() {
  return (
    <LegalPage
      titleKey="legal.termsTitle"
      introKey="legal.termsIntro"
      sectionsKey="legal.termsSections"
      icon={FileText}
      otherTo="/privacy"
      otherTitleKey="legal.privacyTitle"
    />
  );
}

export function PrivacyPage() {
  return (
    <LegalPage
      titleKey="legal.privacyTitle"
      introKey="legal.privacyIntro"
      sectionsKey="legal.privacySections"
      icon={ShieldCheck}
      otherTo="/terms"
      otherTitleKey="legal.termsTitle"
    />
  );
}
