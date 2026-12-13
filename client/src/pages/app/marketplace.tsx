import { useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  HandCoins,
  ImagePlus,
  Inbox,
  MapPin,
  Phone,
  Plus,
  Send,
  ShieldCheck,
  Store,
  Tractor,
  Trash2,
} from 'lucide-react';
import { api } from '@/api/endpoints';
import type {
  MarketplaceListing,
  MarketplaceListingInput,
  MarketplaceProduct,
  MarketplaceRequest,
  MarketplaceType,
} from '@/api/types';
import { EmptyState, ErrorState, ListSkeleton, PageHeader } from '@/components/common/States';
import { CollapsibleSection } from '@/components/common/CollapsibleSection';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Textarea } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAuth } from '@/providers/AuthProvider';
import { useToast } from '@/providers/ToastProvider';
import { usePageTitle } from '@/hooks/usePageTitle';
import { useEventStream } from '@/lib/useEventStream';
import { useDistricts } from '@/api/hooks';
import {
  districtLabel,
  districtMatches,
  findDistrict,
  localizedDistrictName,
  resolveDistrictLang,
  sortDistrictsByName,
} from '@/lib/districts';
import { formatDate, formatNumber } from '@/lib/utils';

/**
 * Marketplace (Round 4, track C) — ONE page, three listing kinds behind
 * tabs: input dealers (products with dealer-entered prices), "বিক্রির
 * জন্য" crop-sale listings (buyer interest requests) and equipment
 * rental (booking requests), plus "my listings" and "my requests".
 *
 * Honesty rules: listings exist only when a user creates one (honest
 * empty states, nothing seeded); every price is labelled user-entered;
 * new/edited listings are pending until an admin approves them (admin
 * moderation section on this same page for admins). Requests are plain
 * message records — there is no payment flow. A new request also arrives
 * live over the existing SSE stream for the listing owner.
 */

const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
const TYPES: MarketplaceType[] = ['dealer', 'sale', 'equipment'];

function ownerId(listing: MarketplaceListing): string {
  return typeof listing.owner === 'string' ? listing.owner : listing.owner.id;
}

function ownerName(listing: MarketplaceListing): string | null {
  return typeof listing.owner === 'string' ? null : listing.owner.name;
}

function personName(person: MarketplaceRequest['fromUser']): string {
  return typeof person === 'string' ? '' : (person.name ?? '');
}

function listingTitleOf(request: MarketplaceRequest): string {
  return typeof request.listing === 'string' ? '' : (request.listing.title ?? '');
}


/**
 * Searchable district dropdown over all 64 districts (fix track D,
 * issue 18). Type to filter by Bangla or English name; the stored value
 * is always the canonical English district name, the label shown is in
 * the UI language only.
 */
export function DistrictPicker({
  id,
  value,
  onChange,
  allowAll = false,
}: {
  id: string;
  value: string;
  onChange: (district: string) => void;
  allowAll?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const lang = resolveDistrictLang(i18n.language);
  const districtsQuery = useDistricts();
  const districts = useMemo(
    () => sortDistrictsByName(districtsQuery.data?.districts ?? [], lang),
    [districtsQuery.data, lang],
  );
  const [query, setQuery] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const selected = findDistrict(districts, value);
  const displayValue = query ?? (value ? localizedDistrictName(districts, value, lang) : '');
  const needle = (query ?? '').trim().toLowerCase();
  const options = needle
    ? districts.filter(
        (district) =>
          district.district.toLowerCase().includes(needle) || district.districtBn.includes(query!.trim()),
      )
    : districts;

  const choose = (district: string) => {
    onChange(district);
    setQuery(null);
    setOpen(false);
  };

  return (
    <div className="relative">
      <Input
        id={id}
        value={displayValue}
        placeholder={t('marketplace.filter.districtSearch')}
        autoComplete="off"
        role="combobox"
        aria-expanded={open}
        aria-controls={`${id}-options`}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onChange={(event) => {
          setQuery(event.target.value);
          setOpen(true);
        }}
        onBlur={() => {
          // Keep the chosen district; discard an unfinished search text.
          window.setTimeout(() => {
            setOpen(false);
            setQuery(null);
          }, 150);
        }}
      />
      {open ? (
        <ul
          id={`${id}-options`}
          role="listbox"
          className="absolute z-20 mt-1 max-h-56 w-full overflow-auto rounded-xl border border-border bg-card p-1 shadow-lg"
        >
          {allowAll ? (
            <li>
              <button
                type="button"
                role="option"
                aria-selected={value === ''}
                className="min-h-11 w-full rounded-lg px-3 text-start text-sm font-semibold hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose('')}
              >
                {t('marketplace.filter.allDistricts')}
              </button>
            </li>
          ) : null}
          {options.map((district) => (
            <li key={district.district}>
              <button
                type="button"
                role="option"
                aria-selected={selected?.district === district.district}
                className="min-h-11 w-full rounded-lg px-3 text-start text-sm hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(district.district)}
              >
                {districtLabel(district, lang)}
              </button>
            </li>
          ))}
          {options.length === 0 ? (
            <li className="px-3 py-2 text-sm text-muted-foreground">{t('common.noResults')}</li>
          ) : null}
        </ul>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Listing form (create + edit share it)                               */
/* ------------------------------------------------------------------ */

function ListingForm({
  type,
  initial,
  onDone,
}: {
  type: MarketplaceType;
  initial?: MarketplaceListing;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);

  const [title, setTitle] = useState(initial?.title ?? '');
  const [district, setDistrict] = useState(initial?.district ?? user?.district ?? '');
  const [phone, setPhone] = useState(initial?.phone ?? user?.phone ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [products, setProducts] = useState<MarketplaceProduct[]>(
    initial?.products?.length ? initial.products : [{ name: '' }],
  );
  const [crop, setCrop] = useState(initial?.crop ?? '');
  const [quantity, setQuantity] = useState(initial?.quantity?.toString() ?? '');
  const [quantityUnit, setQuantityUnit] = useState(initial?.quantityUnit ?? '');
  const [expectedPrice, setExpectedPrice] = useState(initial?.expectedPriceTk?.toString() ?? '');
  const [dailyRate, setDailyRate] = useState(initial?.dailyRateTk?.toString() ?? '');
  const [photo, setPhoto] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: (input: MarketplaceListingInput) =>
      initial
        ? api.marketplace.updateListing(initial.id, input)
        : api.marketplace.createListing(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['marketplace'] });
      toast({
        description: t(initial ? 'marketplace.toast.updated' : 'marketplace.toast.created'),
        variant: 'success',
      });
      onDone();
    },
    onError: () => toast({ description: t('marketplace.toast.failed'), variant: 'error' }),
  });

  const handlePhoto = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > MAX_PHOTO_BYTES) {
      toast({ description: t('marketplace.form.photoTooLarge'), variant: 'error' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setPhoto(typeof reader.result === 'string' ? reader.result : null);
    reader.readAsDataURL(file);
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const cleanProducts = products
      .filter((p) => p.name.trim())
      .map((p) => ({
        name: p.name.trim(),
        ...(p.priceTk !== undefined && !Number.isNaN(p.priceTk) ? { priceTk: p.priceTk } : {}),
        ...(p.unit?.trim() ? { unit: p.unit.trim() } : {}),
      }));
    const valid =
      title.trim().length >= 2 &&
      district.trim().length >= 2 &&
      (type !== 'dealer' || (phone.trim().length >= 6 && cleanProducts.length > 0)) &&
      (type !== 'sale' || (crop.trim() && Number(quantity) > 0));
    if (!valid) {
      toast({ description: t('marketplace.form.requiredHint'), variant: 'error' });
      return;
    }
    mutation.mutate({
      type,
      title: title.trim(),
      district: district.trim(),
      ...(phone.trim() ? { phone: phone.trim() } : {}),
      ...(description.trim() ? { description: description.trim() } : {}),
      ...(type === 'dealer' ? { products: cleanProducts } : {}),
      ...(type === 'sale'
        ? {
            crop: crop.trim(),
            quantity: Number(quantity),
            ...(quantityUnit.trim() ? { quantityUnit: quantityUnit.trim() } : {}),
            ...(expectedPrice ? { expectedPriceTk: Number(expectedPrice) } : {}),
          }
        : {}),
      ...(type === 'equipment' && dailyRate ? { dailyRateTk: Number(dailyRate) } : {}),
      ...(photo ? { media: { type: 'photo' as const, dataUrl: photo } } : {}),
    });
  };

  const titleLabel =
    type === 'dealer'
      ? t('marketplace.form.titleDealer')
      : type === 'sale'
        ? t('marketplace.form.titleSale')
        : t('marketplace.form.titleEquipment');

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor={`mp-title-${type}`}>{titleLabel} *</Label>
          <Input id={`mp-title-${type}`} value={title} onChange={(e) => setTitle(e.target.value)} required />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`mp-district-${type}`}>{t('marketplace.form.district')} *</Label>
          <DistrictPicker id={`mp-district-${type}`} value={district} onChange={setDistrict} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`mp-phone-${type}`}>
            {type === 'dealer' ? `${t('marketplace.form.phone')} *` : t('marketplace.form.phoneOptional')}
          </Label>
          <Input
            id={`mp-phone-${type}`}
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            inputMode="tel"
          />
        </div>
        {type === 'sale' ? (
          <>
            <div className="space-y-1.5">
              <Label htmlFor="mp-crop">{t('marketplace.form.crop')} *</Label>
              <Input id="mp-crop" value={crop} onChange={(e) => setCrop(e.target.value)} required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="mp-quantity">{t('marketplace.form.quantity')} *</Label>
              <Input
                id="mp-quantity"
                type="number"
                min="0"
                step="any"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="mp-quantity-unit">{t('marketplace.form.quantityUnit')}</Label>
              <Input
                id="mp-quantity-unit"
                value={quantityUnit}
                onChange={(e) => setQuantityUnit(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="mp-expected-price">{t('marketplace.form.expectedPrice')}</Label>
              <Input
                id="mp-expected-price"
                type="number"
                min="0"
                step="any"
                value={expectedPrice}
                onChange={(e) => setExpectedPrice(e.target.value)}
              />
            </div>
          </>
        ) : null}
        {type === 'equipment' ? (
          <div className="space-y-1.5">
            <Label htmlFor="mp-daily-rate">{t('marketplace.form.dailyRate')}</Label>
            <Input
              id="mp-daily-rate"
              type="number"
              min="0"
              step="any"
              value={dailyRate}
              onChange={(e) => setDailyRate(e.target.value)}
            />
          </div>
        ) : null}
      </div>

      {type === 'dealer' ? (
        <fieldset className="space-y-3">
          <legend className="text-sm font-medium">{t('marketplace.form.products')} *</legend>
          {products.map((product, index) => (
            <div key={index} className="grid gap-2 sm:grid-cols-[1fr_8rem_8rem_auto]">
              <Input
                aria-label={t('marketplace.form.productName')}
                placeholder={t('marketplace.form.productName')}
                value={product.name}
                onChange={(e) =>
                  setProducts(products.map((p, i) => (i === index ? { ...p, name: e.target.value } : p)))
                }
              />
              <Input
                aria-label={t('marketplace.form.productPrice')}
                placeholder={t('marketplace.form.productPrice')}
                type="number"
                min="0"
                step="any"
                value={product.priceTk ?? ''}
                onChange={(e) =>
                  setProducts(
                    products.map((p, i) =>
                      i === index
                        ? { ...p, priceTk: e.target.value ? Number(e.target.value) : undefined }
                        : p,
                    ),
                  )
                }
              />
              <Input
                aria-label={t('marketplace.form.productUnit')}
                placeholder={t('marketplace.form.productUnit')}
                value={product.unit ?? ''}
                onChange={(e) =>
                  setProducts(products.map((p, i) => (i === index ? { ...p, unit: e.target.value } : p)))
                }
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={t('marketplace.form.removeProduct')}
                disabled={products.length <= 1}
                onClick={() => setProducts(products.filter((_, i) => i !== index))}
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          ))}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setProducts([...products, { name: '' }])}
          >
            <Plus className="me-1 h-4 w-4" aria-hidden="true" />
            {t('marketplace.form.addProduct')}
          </Button>
        </fieldset>
      ) : null}

      <div className="space-y-1.5">
        <Label htmlFor={`mp-desc-${type}`}>{t('marketplace.form.description')}</Label>
        <Textarea
          id={`mp-desc-${type}`}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={3}
        />
      </div>

      <div className="space-y-2">
        <Label>{t('marketplace.form.photo')}</Label>
        <div className="flex items-center gap-3">
          <Button type="button" variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
            <ImagePlus className="me-1 h-4 w-4" aria-hidden="true" />
            {t('marketplace.form.photo')}
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            className="hidden"
            onChange={handlePhoto}
          />
          {photo ? <img src={photo} alt="" className="h-14 w-14 rounded-lg object-cover" /> : null}
        </div>
      </div>

      <p className="text-xs text-muted-foreground">{t('marketplace.pendingNote')}</p>
      <Button type="submit" disabled={mutation.isPending} className="min-h-11">
        {mutation.isPending
          ? t('common.saving')
          : initial
            ? t('marketplace.form.saveEdit')
            : t('marketplace.form.submit')}
      </Button>
    </form>
  );
}

/* ------------------------------------------------------------------ */
/* Listing card + request box                                          */
/* ------------------------------------------------------------------ */

function RequestBox({ listing }: { listing: MarketplaceListing }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState('');
  const [contactPhone, setContactPhone] = useState('');

  const mutation = useMutation({
    mutationFn: () =>
      api.marketplace.createRequest(listing.id, {
        message: message.trim(),
        ...(contactPhone.trim() ? { contactPhone: contactPhone.trim() } : {}),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['marketplace'] });
      toast({ description: t('marketplace.request.sent'), variant: 'success' });
      setMessage('');
      setOpen(false);
    },
    onError: () => toast({ description: t('marketplace.request.failed'), variant: 'error' }),
  });

  const buttonLabel =
    listing.type === 'dealer'
      ? t('marketplace.request.order')
      : listing.type === 'sale'
        ? t('marketplace.request.interest')
        : t('marketplace.request.booking');
  const placeholder =
    listing.type === 'dealer'
      ? t('marketplace.request.messagePlaceholderDealer')
      : listing.type === 'sale'
        ? t('marketplace.request.messagePlaceholderSale')
        : t('marketplace.request.messagePlaceholderEquipment');

  if (!open) {
    return (
      <Button size="sm" className="min-h-11" onClick={() => setOpen(true)}>
        <Send className="me-1 h-4 w-4" aria-hidden="true" />
        {buttonLabel}
      </Button>
    );
  }
  return (
    <form
      className="w-full space-y-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (message.trim()) mutation.mutate();
      }}
    >
      <Label htmlFor={`req-${listing.id}`}>{t('marketplace.request.message')}</Label>
      <Textarea
        id={`req-${listing.id}`}
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        placeholder={placeholder}
        rows={2}
        required
      />
      <Input
        aria-label={t('marketplace.request.contactPhone')}
        placeholder={t('marketplace.request.contactPhone')}
        value={contactPhone}
        onChange={(e) => setContactPhone(e.target.value)}
        inputMode="tel"
      />
      <div className="flex gap-2">
        <Button type="submit" size="sm" className="min-h-11" disabled={mutation.isPending || !message.trim()}>
          {t('marketplace.request.send')}
        </Button>
        <Button type="button" size="sm" variant="ghost" className="min-h-11" onClick={() => setOpen(false)}>
          {t('common.cancel')}
        </Button>
      </div>
    </form>
  );
}

function ListingCard({
  listing,
  showStatus = false,
  showModeration = false,
}: {
  listing: MarketplaceListing;
  showStatus?: boolean;
  showModeration?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const isOwner = user?.id === ownerId(listing);
  const language = i18n.language;

  const invalidate = () => void queryClient.invalidateQueries({ queryKey: ['marketplace'] });
  const deleteMutation = useMutation({
    mutationFn: () => api.marketplace.deleteListing(listing.id),
    onSuccess: () => {
      invalidate();
      toast({ description: t('marketplace.toast.deleted'), variant: 'success' });
    },
    onError: () => toast({ description: t('marketplace.toast.failed'), variant: 'error' }),
  });
  const moderateMutation = useMutation({
    mutationFn: (status: 'approved' | 'hidden') => api.marketplace.moderateListing(listing.id, status),
    onSuccess: () => {
      invalidate();
      toast({ description: t('marketplace.toast.moderated'), variant: 'success' });
    },
    onError: () => toast({ description: t('marketplace.toast.failed'), variant: 'error' }),
  });

  const photoUrl = listing.media?.url ?? listing.media?.dataUrl;
  const districtsQuery = useDistricts();

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <CardTitle className="text-base">{listing.title}</CardTitle>
          <div className="flex gap-1.5">
            <Badge variant="outline">{t(`marketplace.tabs.${listing.type}`)}</Badge>
            {showStatus ? (
              <Badge variant={listing.status === 'approved' ? 'default' : 'secondary'}>
                {t(`marketplace.status.${listing.status}`)}
              </Badge>
            ) : null}
          </div>
        </div>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
            {localizedDistrictName(
              districtsQuery.data?.districts ?? [],
              listing.district,
              resolveDistrictLang(language),
            )}
          </span>
          {ownerName(listing) ? (
            <span>
              {t('marketplace.card.owner')}: {ownerName(listing)}
            </span>
          ) : null}
          <span>{formatDate(listing.createdAt, language)}</span>
        </p>
      </CardHeader>
      <CardContent className="space-y-3">
        {photoUrl ? (
          <img src={photoUrl} alt="" className="max-h-56 w-full rounded-xl object-cover" loading="lazy" />
        ) : null}
        {listing.description ? <p className="text-sm leading-6">{listing.description}</p> : null}

        {listing.type === 'dealer' && listing.products.length > 0 ? (
          <div>
            <p className="mb-1 text-xs font-semibold text-muted-foreground">
              {t('marketplace.card.products')}
            </p>
            <ul className="divide-y divide-border/60 text-sm">
              {listing.products.map((product, index) => (
                <li key={index} className="flex items-baseline justify-between gap-2 py-1.5">
                  <span>{product.name}</span>
                  <span className="font-semibold">
                    {product.priceTk !== undefined
                      ? `৳${formatNumber(product.priceTk, language)}${product.unit ? ` / ${product.unit}` : ''}`
                      : t('marketplace.card.priceNotGiven')}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {listing.type === 'sale' ? (
          <dl className="grid grid-cols-2 gap-2 text-sm">
            <div>
              <dt className="text-xs text-muted-foreground">{t('marketplace.card.crop')}</dt>
              <dd className="font-semibold">{listing.crop}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">{t('marketplace.card.quantity')}</dt>
              <dd className="font-semibold">
                {listing.quantity !== undefined ? formatNumber(listing.quantity, language) : '—'}
                {listing.quantityUnit ? ` ${listing.quantityUnit}` : ''}
              </dd>
            </div>
            {listing.expectedPriceTk !== undefined ? (
              <div>
                <dt className="text-xs text-muted-foreground">{t('marketplace.card.expectedPrice')}</dt>
                <dd className="font-semibold">৳{formatNumber(listing.expectedPriceTk, language)}</dd>
              </div>
            ) : null}
          </dl>
        ) : null}

        {listing.type === 'equipment' && listing.dailyRateTk !== undefined ? (
          <p className="text-sm">
            <span className="text-xs text-muted-foreground">{t('marketplace.card.dailyRate')}: </span>
            <span className="font-semibold">
              ৳{formatNumber(listing.dailyRateTk, language)} {t('marketplace.card.perDay')}
            </span>
          </p>
        ) : null}

        {editing ? (
          <ListingForm type={listing.type} initial={listing} onDone={() => setEditing(false)} />
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            {listing.phone ? (
              <Button asChild variant="outline" size="sm" className="min-h-11">
                <a href={`tel:${listing.phone}`}>
                  <Phone className="me-1 h-4 w-4" aria-hidden="true" />
                  {t('marketplace.card.call')}: {listing.phone}
                </a>
              </Button>
            ) : null}
            {!isOwner && listing.status === 'approved' ? <RequestBox listing={listing} /> : null}
            {isOwner ? (
              <>
                <Button variant="outline" size="sm" className="min-h-11" onClick={() => setEditing(true)}>
                  {t('common.edit')}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="min-h-11 text-destructive"
                  disabled={deleteMutation.isPending}
                  onClick={() => {
                    if (window.confirm(t('marketplace.toast.deleteConfirm'))) deleteMutation.mutate();
                  }}
                >
                  <Trash2 className="me-1 h-4 w-4" aria-hidden="true" />
                  {t('common.delete')}
                </Button>
              </>
            ) : null}
            {showModeration && listing.status !== 'approved' ? (
              <Button
                size="sm"
                className="min-h-11"
                disabled={moderateMutation.isPending}
                onClick={() => moderateMutation.mutate('approved')}
              >
                {t('marketplace.admin.approve')}
              </Button>
            ) : null}
            {showModeration && listing.status !== 'hidden' ? (
              <Button
                variant="outline"
                size="sm"
                className="min-h-11"
                disabled={moderateMutation.isPending}
                onClick={() => moderateMutation.mutate('hidden')}
              >
                {t('marketplace.admin.hide')}
              </Button>
            ) : null}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Requests tab                                                        */
/* ------------------------------------------------------------------ */

function RequestList({ box }: { box: 'inbox' | 'sent' }) {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ['marketplace', 'requests', box],
    queryFn: () => api.marketplace.requests(box),
  });
  const updateMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'new' | 'done' }) =>
      api.marketplace.updateRequest(id, status),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['marketplace'] }),
    onError: () => toast({ description: t('marketplace.toast.failed'), variant: 'error' }),
  });

  if (query.isPending) return <ListSkeleton rows={3} />;
  if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()} compact />;
  if (!query.data.length) {
    return (
      <EmptyState
        icon={Inbox}
        compact
        title={t(box === 'inbox' ? 'marketplace.empty.inbox' : 'marketplace.empty.sent')}
      />
    );
  }
  const kindLabel = (kind: MarketplaceRequest['kind']) =>
    kind === 'order'
      ? t('marketplace.request.kindOrder')
      : kind === 'interest'
        ? t('marketplace.request.kindInterest')
        : t('marketplace.request.kindBooking');

  return (
    <ul className="space-y-3">
      {query.data.map((request) => (
        <li key={request.id}>
          <Card>
            <CardContent className="space-y-2 pt-4">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline">{kindLabel(request.kind)}</Badge>
                <Badge variant={request.status === 'new' ? 'default' : 'secondary'}>
                  {t(request.status === 'new' ? 'marketplace.request.newBadge' : 'marketplace.request.doneBadge')}
                </Badge>
                <span className="text-sm font-semibold">{listingTitleOf(request)}</span>
                <span className="text-xs text-muted-foreground">
                  {formatDate(request.createdAt, i18n.language)}
                </span>
              </div>
              <p className="text-xs text-muted-foreground">
                {box === 'inbox'
                  ? `${t('marketplace.request.from')}: ${personName(request.fromUser)}`
                  : `${t('marketplace.request.to')}: ${personName(request.toUser)}`}
                {request.contactPhone ? ` · ${request.contactPhone}` : ''}
              </p>
              <p className="text-sm leading-6">{request.message}</p>
              {box === 'inbox' ? (
                <Button
                  variant="outline"
                  size="sm"
                  className="min-h-11"
                  disabled={updateMutation.isPending}
                  onClick={() =>
                    updateMutation.mutate({
                      id: request.id,
                      status: request.status === 'new' ? 'done' : 'new',
                    })
                  }
                >
                  {t(request.status === 'new' ? 'marketplace.request.markDone' : 'marketplace.request.markNew')}
                </Button>
              ) : null}
            </CardContent>
          </Card>
        </li>
      ))}
    </ul>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export default function MarketplacePage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [districtFilter, setDistrictFilter] = useState('');
  const [tab, setTab] = useState<string>('dealer');
  const districtsQuery = useDistricts();
  usePageTitle(t('marketplace.title'));

  // Live signal: a request on my listing arrives over the existing SSE
  // stream — toast + refresh the requests tab. REST stays the truth.
  useEventStream({
    types: ['marketplace.request.created'],
    onEvent: () => {
      toast({ description: t('marketplace.request.newArrived'), variant: 'success' });
      void queryClient.invalidateQueries({ queryKey: ['marketplace', 'requests'] });
    },
  });

  const isAdmin = user?.role === 'admin';
  const adminQuery = useQuery({
    queryKey: ['marketplace', 'listings', 'all'],
    queryFn: () => api.marketplace.listings({ all: true }),
    enabled: isAdmin,
  });
  const mineQuery = useQuery({
    queryKey: ['marketplace', 'listings', 'mine'],
    queryFn: () => api.marketplace.listings({ mine: true }),
  });

  const typeQueries = TYPES.map((type) =>
    // eslint-disable-next-line react-hooks/rules-of-hooks -- fixed type list
    useQuery({
      queryKey: ['marketplace', 'listings', type],
      queryFn: () => api.marketplace.listings({ type }),
    }),
  );

  const allDistricts = districtsQuery.data?.districts ?? [];
  const filterByDistrict = useMemo(
    () => (listings: MarketplaceListing[]) =>
      districtFilter
        ? listings.filter((l) => districtMatches(allDistricts, l.district, districtFilter))
        : listings,
    // eslint-disable-next-line react-hooks/exhaustive-deps -- districts list identity
    [districtFilter, districtsQuery.data],
  );

  return (
    <div className="space-y-5">
      <PageHeader
        title={t('marketplace.title')}
        description={t('marketplace.subtitle')}
        icon={Store}
      />
      <Alert>{t('marketplace.honestyNote')}</Alert>

      <div className="grid max-w-2xl gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="mp-district-filter">{t('marketplace.form.district')}</Label>
          <DistrictPicker
            id="mp-district-filter"
            value={districtFilter}
            onChange={setDistrictFilter}
            allowAll
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="mp-type-filter">{t('marketplace.filter.type')}</Label>
          <select
            id="mp-type-filter"
            value={(TYPES as string[]).includes(tab) ? tab : 'all'}
            onChange={(event) => {
              if (event.target.value !== 'all') setTab(event.target.value);
            }}
            className="min-h-11 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option value="all">{t('marketplace.filter.allTypes')}</option>
            {TYPES.map((type) => (
              <option key={type} value={type}>
                {t(`marketplace.tabs.${type}`)}
              </option>
            ))}
          </select>
        </div>
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="flex h-auto flex-wrap">
          <TabsTrigger value="dealer">
            <Store className="me-1 h-4 w-4" aria-hidden="true" />
            {t('marketplace.tabs.dealer')}
          </TabsTrigger>
          <TabsTrigger value="sale">
            <HandCoins className="me-1 h-4 w-4" aria-hidden="true" />
            {t('marketplace.tabs.sale')}
          </TabsTrigger>
          <TabsTrigger value="equipment">
            <Tractor className="me-1 h-4 w-4" aria-hidden="true" />
            {t('marketplace.tabs.equipment')}
          </TabsTrigger>
          <TabsTrigger value="mine">{t('marketplace.tabs.mine')}</TabsTrigger>
          <TabsTrigger value="requests">{t('marketplace.tabs.requests')}</TabsTrigger>
        </TabsList>

        {TYPES.map((type, index) => {
          const query = typeQueries[index];
          const listings = query.data ? filterByDistrict(query.data) : [];
          return (
            <TabsContent key={type} value={type} className="space-y-4">
              {query.isPending ? (
                <ListSkeleton rows={3} />
              ) : query.isError ? (
                <ErrorState error={query.error} onRetry={() => void query.refetch()} compact />
              ) : listings.length === 0 ? (
                <EmptyState
                  icon={Store}
                  compact
                  title={
                    districtFilter && (query.data?.length ?? 0) > 0
                      ? t('marketplace.filter.noMatch')
                      : t(`marketplace.empty.${type}`)
                  }
                />
              ) : (
                <div className="grid gap-4 lg:grid-cols-2">
                  {listings.map((listing) => (
                    <ListingCard key={listing.id} listing={listing} />
                  ))}
                </div>
              )}
              <CollapsibleSection title={t(`marketplace.addTitle.${type}`)}>
                <ListingForm type={type} onDone={() => undefined} />
              </CollapsibleSection>
            </TabsContent>
          );
        })}

        <TabsContent value="mine" className="space-y-4">
          {mineQuery.isPending ? (
            <ListSkeleton rows={3} />
          ) : mineQuery.isError ? (
            <ErrorState error={mineQuery.error} onRetry={() => void mineQuery.refetch()} compact />
          ) : mineQuery.data.length === 0 ? (
            <EmptyState icon={Store} compact title={t('marketplace.empty.mine')} />
          ) : (
            <div className="grid gap-4 lg:grid-cols-2">
              {mineQuery.data.map((listing) => (
                <ListingCard key={listing.id} listing={listing} showStatus />
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="requests" className="space-y-5">
          <section className="space-y-3">
            <h2 className="text-base font-semibold">{t('marketplace.request.inbox')}</h2>
            <RequestList box="inbox" />
          </section>
          <section className="space-y-3">
            <h2 className="text-base font-semibold">{t('marketplace.request.sentBox')}</h2>
            <RequestList box="sent" />
          </section>
        </TabsContent>
      </Tabs>

      {isAdmin ? (
        <section className="space-y-3">
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            {t('marketplace.admin.title')}
          </h2>
          <p className="text-sm text-muted-foreground">{t('marketplace.admin.description')}</p>
          {adminQuery.isPending ? (
            <ListSkeleton rows={3} />
          ) : adminQuery.isError ? (
            <ErrorState error={adminQuery.error} onRetry={() => void adminQuery.refetch()} compact />
          ) : adminQuery.data.length === 0 ? (
            <EmptyState icon={ShieldCheck} compact title={t('marketplace.admin.empty')} />
          ) : (
            <div className="grid gap-4 lg:grid-cols-2">
              {adminQuery.data.map((listing) => (
                <ListingCard key={listing.id} listing={listing} showStatus showModeration />
              ))}
            </div>
          )}
        </section>
      ) : null}
    </div>
  );
}
