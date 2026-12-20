import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Megaphone } from 'lucide-react';
import { api } from '@/api/endpoints';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Select, Textarea } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

/**
 * Announcement composer for the notification bell.
 * Admin: whole country or one named district. Officer: own district
 * only (server enforces both; this form just mirrors the rule).
 */
export function AnnouncementForm({ role }: { role: 'admin' | 'officer' }) {
  const { t } = useTranslation();
  const [status, setStatus] = useState<string | null>(null);
  const [audience, setAudience] = useState<'all' | 'district'>(
    role === 'admin' ? 'all' : 'district',
  );
  const [district, setDistrict] = useState('');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);

  const submit = async () => {
    if (!title.trim() || !body.trim() || (role === 'admin' && audience === 'district' && !district.trim())) {
      setStatus(t('notifications.required'));
      return;
    }
    setSending(true);
    try {
      await api.notifications.announce({
        audience,
        district: audience === 'district' && district.trim() ? district.trim() : undefined,
        title: title.trim(),
        body: body.trim(),
      });
      setTitle('');
      setBody('');
      setStatus(t('notifications.sent'));
    } catch {
      setStatus(t('notifications.sendError'));
    } finally {
      setSending(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Megaphone className="h-4 w-4 text-primary" aria-hidden="true" />
          {t('notifications.announceTitle')}
        </CardTitle>
        <CardDescription>
          {t(role === 'admin' ? 'notifications.announceHintAdmin' : 'notifications.announceHintOfficer')}
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3 pt-0">
        {role === 'admin' ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="announce-audience">{t('notifications.title')}</Label>
              <Select
                id="announce-audience"
                value={audience}
                onChange={(event) => setAudience(event.target.value as 'all' | 'district')}
              >
                <option value="all">{t('notifications.audienceAll')}</option>
                <option value="district">{t('notifications.audienceDistrict')}</option>
              </Select>
            </div>
            {audience === 'district' ? (
              <div className="grid gap-1.5">
                <Label htmlFor="announce-district">{t('notifications.districtLabel')}</Label>
                <Input
                  id="announce-district"
                  value={district}
                  onChange={(event) => setDistrict(event.target.value)}
                  placeholder={t('notifications.districtPlaceholder')}
                />
              </div>
            ) : null}
          </div>
        ) : null}
        <div className="grid gap-1.5">
          <Label htmlFor="announce-title">{t('notifications.titleLabel')}</Label>
          <Input
            id="announce-title"
            value={title}
            maxLength={160}
            onChange={(event) => setTitle(event.target.value)}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="announce-body">{t('notifications.bodyLabel')}</Label>
          <Textarea
            id="announce-body"
            value={body}
            maxLength={1000}
            rows={3}
            onChange={(event) => setBody(event.target.value)}
          />
        </div>
        {status ? (
          <p role="status" className="text-sm text-muted-foreground">
            {status}
          </p>
        ) : null}
        <div>
          <Button type="button" onClick={() => void submit()} disabled={sending}>
            {sending ? t('notifications.sending') : t('notifications.send')}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
