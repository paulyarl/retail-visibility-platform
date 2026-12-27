"use client";

import { useState, useEffect, useMemo } from 'react';
import { Modal, ModalFooter, Input, Select, Alert } from '@/components/ui';
import {
  BusinessProfile,
  businessProfileFormSchema,
  countries,
  normalizePhoneInput,
  geocodeAddress,
} from '@/lib/validation/businessProfile';
import { z } from 'zod';
import { uploadImage, ImageUploadPresets } from '@/lib/image-upload';
import {
  buildInitialFormData,
  extractUploadedLogoUrl,
  isValidSocialUrl,
  normalizeSocialLinks,
  normalizeUrlInput,
  sanitizePhoneDraft,
  toSafeString,
} from '@/lib/settings/business-profile-form';
import { platformHomeService } from '@/services/PlatformHomeSingletonService';
import SlugPatternSelector from '@/components/shops/SlugPatternSelector';
import { Button } from '@mantine/core';
import { metaIntegrationService, MetaStatus } from '@/services/MetaIntegrationService';
import { tiktokIntegrationService, TikTokStatus } from '@/services/TikTokIntegrationService';
import { useSocialCommerceOptionsCapability } from '@/hooks/tenant-access/useCapabilityAccess';
import Link from 'next/link';
import { clientLogger } from '@/lib/client-logger';

export type ProfileTab = 'profile' | 'address' | 'url' | 'socials' | 'description';

const TABS: { key: ProfileTab; label: string }[] = [
  { key: 'profile', label: 'Profile' },
  { key: 'address', label: 'Address' },
  { key: 'url', label: 'Shop URL' },
  { key: 'socials', label: 'Socials' },
  { key: 'description', label: 'Description' },
];

// field key → the tab that renders it (drives error focus on submit + badges on tabs)
const FIELD_TAB: Record<string, ProfileTab> = {
  business_name: 'profile',
  phone_number: 'profile',
  email: 'profile',
  website: 'profile',
  contact_person: 'profile',
  logo_url: 'profile',
  city: 'address',
  state: 'address',
  address_line1: 'address',
  address_line2: 'address',
  postal_code: 'address',
  country_code: 'address',
  latitude: 'address',
  longitude: 'address',
  slug: 'url',
  social_links: 'socials',
  business_description: 'description',
};

// Human label for every editable schema field so the error summary can name
// failing fields cleanly and let users jump right to them.
const FIELD_LABELS: Record<string, string> = {
  business_name: 'Business name',
  phone_number: 'Phone number',
  email: 'Email',
  website: 'Website',
  contact_person: 'Contact person',
  logo_url: 'Business logo',
  city: 'City',
  state: 'State / Province',
  address_line1: 'Address line 1',
  address_line2: 'Address line 2',
  postal_code: 'Postal code',
  country_code: 'Country',
  slug: 'Shop URL',
  social_links: 'Social links',
  business_description: 'Business description',
  latitude: 'Map coordinates',
  longitude: 'Map coordinates',
};

const SOCIAL_PLATFORMS = [
  { key: 'facebook', label: 'Facebook', placeholder: 'https://facebook.com/yourpage', helperText: 'Your Facebook page URL' },
  { key: 'instagram', label: 'Instagram', placeholder: 'https://instagram.com/yourhandle', helperText: 'Your Instagram profile URL' },
  { key: 'twitter', label: 'Twitter/X', placeholder: 'https://twitter.com/yourhandle', helperText: 'Your Twitter/X profile URL' },
  { key: 'linkedin', label: 'LinkedIn', placeholder: 'https://linkedin.com/company/yourcompany', helperText: 'Your LinkedIn company page URL' },
  { key: 'youtube', label: 'YouTube', placeholder: 'https://youtube.com/@yourchannel', helperText: 'Your YouTube channel URL' },
  { key: 'tiktok', label: 'TikTok', placeholder: 'https://tiktok.com/@yourhandle', helperText: 'Your TikTok profile URL' },
];

interface EditBusinessProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  profile: BusinessProfile | Partial<BusinessProfile> | null;
  onSave?: (profile: BusinessProfile) => void;
  tenantId?: string;
  /** Deep link from the Copy-by-Page chips — which tab to open on. */
  initialTab?: ProfileTab;
}

export default function EditBusinessProfileModal({
  isOpen,
  onClose,
  profile,
  onSave,
  tenantId,
  initialTab,
}: EditBusinessProfileModalProps) {
  const [formData, setFormData] = useState<Partial<BusinessProfile>>(() => buildInitialFormData(profile));
  const [activeTab, setActiveTab] = useState<ProfileTab>(initialTab ?? 'profile');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [socialErrors, setSocialErrors] = useState<Record<string, string>>({});
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(toSafeString(profile?.logo_url) || null);
  const [geocoding, setGeocoding] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [logoUploadError, setLogoUploadError] = useState<string | null>(null);
  const [metaOAuth, setMetaOAuth] = useState<MetaStatus | null>(null);
  const [tiktokOAuth, setTiktokOAuth] = useState<TikTokStatus | null>(null);
  const { data: socialCap } = useSocialCommerceOptionsCapability(tenantId || null);

  // Route param wins over localStorage switcher value so logo uploads always
  // target the tenant currently being edited.
  const resolveTenantId = () =>
    tenantId || (typeof window !== 'undefined' ? localStorage.getItem('tenantId') : null);

  // Reset form cleanly whenever the modal opens or target profile changes.
  useEffect(() => {
    if (isOpen) {
      const initial = buildInitialFormData(profile);
      setFormData(initial);
      setErrors({});
      setSocialErrors({});
      setTouched({});
      setError(null);
      setLogoUploadError(null);
      setSuccess(null);
      setActiveTab(initialTab ?? 'profile');
      setLogoPreview(initial.logo_url || null);

      const tid = resolveTenantId();
      if (tid) {
        metaIntegrationService.getOAuthStatus(tid).then(setMetaOAuth).catch(() => setMetaOAuth(null));
        tiktokIntegrationService.getOAuthStatus(tid).then(setTiktokOAuth).catch(() => setTiktokOAuth(null));
      }
    }
  }, [isOpen, profile, tenantId, initialTab]);

  // Tab error counts for clear visual cues.
  const tabErrorCounts = useMemo(() => {
    const counts: Record<ProfileTab, number> = {
      profile: 0,
      address: 0,
      url: 0,
      socials: 0,
      description: 0,
    };
    for (const key of Object.keys(errors)) {
      const tab = FIELD_TAB[key];
      if (tab) counts[tab] += 1;
    }
    counts.socials += Object.keys(socialErrors).length;
    return counts;
  }, [errors, socialErrors]);

  // Clickable list of current field-level errors for the summary alert.
  const errorEntries = useMemo(() => {
    const items: Array<{ key: string; label: string; message: string; tab: ProfileTab }> = [];
    for (const [key, message] of Object.entries(errors)) {
      if (key === 'social_links') continue;
      items.push({
        key,
        label: FIELD_LABELS[key] ?? key,
        message,
        tab: FIELD_TAB[key] ?? 'profile',
      });
    }
    for (const [platformKey, message] of Object.entries(socialErrors)) {
      const platform = SOCIAL_PLATFORMS.find((p) => p.key === platformKey);
      items.push({
        key: `social_${platformKey}`,
        label: platform ? `${platform.label} URL` : platformKey,
        message,
        tab: 'socials',
      });
    }
    return items;
  }, [errors, socialErrors]);

  // Fetch and optimize a pasted logo URL via backend storage upload.
  const optimizePastedLogoUrl = async (url: string) => {
    const normalized = normalizeUrlInput(url);
    if (!normalized) return null;
    try {
      setUploadingLogo(true);
      setError(null);
      setLogoUploadError(null);

      const { imageFetchService } = await import('@/services/ImageFetchService');
      const file = await imageFetchService.fetchExternalImageAsFile(normalized, 'logo.png');
      if (!file) {
        throw new Error('Failed to fetch image from URL');
      }

      const result = await uploadImage(file, ImageUploadPresets.logo);
      if (result.error) {
        setLogoUploadError(result.error.message);
        return null;
      }

      const tid = resolveTenantId();
      if (!tid) {
        setLogoUploadError('No tenant selected');
        return null;
      }

      const uploadResult = await platformHomeService.uploadTenantLogo(tid, result.dataUrl, result.contentType);
      const uploadedUrl = extractUploadedLogoUrl(uploadResult.data);

      if (!uploadResult.success || !uploadedUrl) {
        setLogoUploadError(uploadResult.error?.message || 'Upload failed');
        return null;
      }

      return uploadedUrl;
    } catch (err: any) {
      clientLogger.error('Failed to optimize pasted logo URL:', { detail: err });
      setLogoUploadError(err.message || 'Failed to fetch and optimize logo from URL');
      return null;
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleLogoUpload = async (file: File) => {
    const previousPreview = logoPreview;
    try {
      setUploadingLogo(true);
      setError(null);
      setLogoUploadError(null);

      const result = await uploadImage(file, ImageUploadPresets.logo);
      if (result.error) {
        setLogoUploadError(result.error.message);
        return;
      }
      setLogoPreview(result.dataUrl);

      const tid = resolveTenantId();
      if (!tid) {
        setLogoUploadError('No tenant selected');
        setLogoPreview(previousPreview);
        return;
      }

      const uploadResult = await platformHomeService.uploadTenantLogo(tid, result.dataUrl, result.contentType);
      const uploadedUrl = extractUploadedLogoUrl(uploadResult.data);

      if (!uploadResult.success || !uploadedUrl) {
        setLogoUploadError(uploadResult.error?.message || 'Upload failed');
        setLogoPreview(previousPreview);
        return;
      }

      handleChange('logo_url', uploadedUrl);
      setLogoPreview(uploadedUrl);
    } catch (err: any) {
      clientLogger.error('Logo upload error:', { detail: err });
      setLogoUploadError(err.message || 'Failed to upload logo');
      setLogoPreview(previousPreview);
    } finally {
      setUploadingLogo(false);
    }
  };

  const validateField = (name: keyof typeof businessProfileFormSchema.shape, value: unknown) => {
    const fieldSchema = businessProfileFormSchema.shape[name];
    if (!fieldSchema) return true;
    const result = fieldSchema.safeParse(value);
    if (result.success) {
      setErrors((prev) => {
        if (!(name in prev)) return prev;
        const next = { ...prev };
        delete next[name];
        return next;
      });
      return true;
    }
    setErrors((prev) => ({
      ...prev,
      [name]: result.error.issues[0]?.message || 'Invalid value',
    }));
    return false;
  };

  const handleChange = (name: keyof BusinessProfile, value: any) => {
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (name in businessProfileFormSchema.shape) {
      const schemaKey = name as keyof typeof businessProfileFormSchema.shape;
      if (touched[name]) {
        validateField(schemaKey, value);
      } else if (errors[name]) {
        // Live-clear an existing error as soon as the value becomes valid
        const result = businessProfileFormSchema.shape[schemaKey].safeParse(value);
        if (result.success) {
          setErrors((prev) => {
            const next = { ...prev };
            delete next[name];
            return next;
          });
        }
      }
    }
  };

  const handleBlur = (name: keyof typeof businessProfileFormSchema.shape) => {
    setTouched((prev) => ({ ...prev, [name]: true }));
    let currentValue: unknown = formData[name as keyof BusinessProfile];

    // Auto-normalize on blur so the user immediately sees the clean stored value
    if (name === 'phone_number' && typeof currentValue === 'string') {
      const normalized = normalizePhoneInput(currentValue);
      if (normalized !== currentValue) {
        currentValue = normalized;
        setFormData((prev) => ({ ...prev, phone_number: normalized }));
      }
    } else if (name === 'website' && typeof currentValue === 'string') {
      const normalized = normalizeUrlInput(currentValue, { upgradeHttp: true });
      if (normalized !== currentValue) {
        currentValue = normalized;
        setFormData((prev) => ({ ...prev, website: normalized }));
      }
    } else if (name === 'email' && typeof currentValue === 'string') {
      const normalized = currentValue.trim().toLowerCase();
      if (normalized !== currentValue) {
        currentValue = normalized;
        setFormData((prev) => ({ ...prev, email: normalized }));
      }
    } else if (name === 'logo_url' && typeof currentValue === 'string') {
      const normalized = normalizeUrlInput(currentValue);
      if (normalized !== currentValue) {
        currentValue = normalized;
        setFormData((prev) => ({ ...prev, logo_url: normalized }));
        setLogoPreview(normalized || null);
      }
    }

    validateField(name, currentValue);
  };

  const handleSocialChange = (platformKey: string, value: string) => {
    setFormData((prev) => ({
      ...prev,
      social_links: {
        ...(prev.social_links || {}),
        [platformKey]: value,
      },
    }));
    if (socialErrors[platformKey] && isValidSocialUrl(value)) {
      setSocialErrors((prev) => {
        const next = { ...prev };
        delete next[platformKey];
        return next;
      });
    }
  };

  const handleSocialBlur = (platformKey: string) => {
    const raw = toSafeString((formData.social_links as Record<string, unknown> | undefined)?.[platformKey]);
    const normalized = normalizeUrlInput(raw);
    if (normalized !== raw) {
      setFormData((prev) => ({
        ...prev,
        social_links: {
          ...(prev.social_links || {}),
          [platformKey]: normalized,
        },
      }));
    }
    if (!isValidSocialUrl(normalized)) {
      setSocialErrors((prev) => ({
        ...prev,
        [platformKey]: 'Enter a valid URL (e.g., https://facebook.com/yourpage)',
      }));
    } else {
      setSocialErrors((prev) => {
        if (!(platformKey in prev)) return prev;
        const next = { ...prev };
        delete next[platformKey];
        return next;
      });
    }
  };

  const handleGeocodeAddress = async () => {
    if (!formData.address_line1 || !formData.city || !formData.postal_code || !formData.country_code) {
      setActiveTab('address');
      setError('Please fill in address, city, postal code, and country before getting coordinates.');
      return;
    }

    setGeocoding(true);
    setError(null);

    try {
      const coordinates = await geocodeAddress({
        address_line1: toSafeString(formData.address_line1),
        address_line2: toSafeString(formData.address_line2) || undefined,
        city: toSafeString(formData.city),
        state: toSafeString(formData.state) || undefined,
        postal_code: toSafeString(formData.postal_code),
        country_code: toSafeString(formData.country_code),
      });

      if (coordinates) {
        setFormData((prev) => ({
          ...prev,
          latitude: coordinates.latitude,
          longitude: coordinates.longitude,
        }));
        setSuccess('Coordinates updated from address.');
        setTimeout(() => setSuccess(null), 3000);
      } else {
        setError('Could not find coordinates for this address. Please double-check the address and try again.');
      }
    } catch {
      setError('Failed to geocode address. Please try again.');
    } finally {
      setGeocoding(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    // Normalize and validate social links per platform
    const nextSocialErrors: Record<string, string> = {};
    const normalizedSocialsInput: Record<string, string> = {};
    for (const platform of SOCIAL_PLATFORMS) {
      const raw = toSafeString((formData.social_links as Record<string, unknown> | undefined)?.[platform.key]);
      const normalized = normalizeUrlInput(raw);
      if (normalized) {
        if (!isValidSocialUrl(normalized)) {
          nextSocialErrors[platform.key] = 'Enter a valid URL (e.g., ' + platform.placeholder + ')';
        } else {
          normalizedSocialsInput[platform.key] = normalized;
        }
      }
    }
    setSocialErrors(nextSocialErrors);

    const payloadCandidate = {
      business_name: toSafeString(formData.business_name),
      address_line1: toSafeString(formData.address_line1),
      address_line2: toSafeString(formData.address_line2),
      city: toSafeString(formData.city),
      state: toSafeString(formData.state),
      postal_code: toSafeString(formData.postal_code),
      country_code: toSafeString(formData.country_code),
      phone_number: normalizePhoneInput(toSafeString(formData.phone_number)),
      email: toSafeString(formData.email).trim().toLowerCase(),
      website: normalizeUrlInput(formData.website, { upgradeHttp: true }),
      contact_person: toSafeString(formData.contact_person),
      logo_url: normalizeUrlInput(formData.logo_url),
      business_description: toSafeString(formData.business_description),
      slug: toSafeString(formData.slug) || undefined,
      social_links: normalizeSocialLinks(normalizedSocialsInput),
      latitude: formData.latitude ?? undefined,
      longitude: formData.longitude ?? undefined,
    };

    const parsed = businessProfileFormSchema.safeParse(payloadCandidate);

    if (!parsed.success || Object.keys(nextSocialErrors).length > 0) {
      const newErrors: Record<string, string> = {};
      if (!parsed.success) {
        for (const issue of parsed.error.issues) {
          const key = issue.path[0] ? String(issue.path[0]) : '';
          if (key && !newErrors[key]) {
            newErrors[key] = issue.message;
          }
        }
      }
      setErrors(newErrors);

      const nextTouched: Record<string, boolean> = { ...touched };
      Object.keys(newErrors).forEach((k) => {
        nextTouched[k] = true;
      });
      setTouched(nextTouched);

      const firstKey = Object.keys(newErrors)[0];
      if (firstKey && FIELD_TAB[firstKey]) {
        setActiveTab(FIELD_TAB[firstKey]);
      } else if (Object.keys(nextSocialErrors).length > 0) {
        setActiveTab('socials');
      }
      return;
    }

    setErrors({});
    setSaving(true);

    try {
      // Send only the clean, validated fields owned by this modal. Empty
      // optional strings become undefined so PATCH ignores unchanged blanks.
      const v = parsed.data;
      const cleaned: BusinessProfile = {
        business_name: v.business_name,
        address_line1: v.address_line1,
        address_line2: v.address_line2 || undefined,
        city: v.city,
        state: v.state || undefined,
        postal_code: v.postal_code,
        country_code: v.country_code,
        phone_number: v.phone_number || undefined,
        email: v.email || undefined,
        website: v.website || undefined,
        contact_person: v.contact_person || undefined,
        logo_url: v.logo_url || undefined,
        business_description: v.business_description || undefined,
        social_links: v.social_links || undefined,
        slug: v.slug || undefined,
        latitude: v.latitude ?? undefined,
        longitude: v.longitude ?? undefined,
      };

      // Update local display with normalized values (phone, website, social URLs)
      setFormData((prev) => ({
        ...prev,
        ...cleaned,
        social_links: cleaned.social_links || {},
      }));

      if (onSave) {
        await onSave(cleaned);
      }

      setSuccess('Business profile saved successfully.');
      setTimeout(() => {
        onClose();
      }, 1000);
    } catch (err) {
      const message =
        err instanceof z.ZodError
          ? err.issues.map((i) => i.message).join('; ')
          : err && typeof err === 'object' && 'message' in err && typeof (err as any).message === 'string'
            ? (err as any).message
            : 'Could not save your changes. Please try again.';
      setError(message);
    } finally {
      setSaving(false);
    }
  };

  const phoneDraft = toSafeString(formData.phone_number);
  const normalizedPhonePreview = phoneDraft ? normalizePhoneInput(phoneDraft) : '';
  const descriptionLength = toSafeString(formData.business_description).length;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={profile ? 'Edit Business Profile' : 'Add Business Profile'}
      description="Update your store information for better SEO and customer visibility"
      size="lg"
    >
      <form onSubmit={handleSubmit} noValidate>
        {/* Alerts sit above the tabs so they are visible on every tab */}
        <div className="space-y-3 px-1">
          {errorEntries.length > 0 && !success && (
            <Alert variant="error" title="Please review the following fields">
              <ul className="mt-1 space-y-1 text-sm">
                {errorEntries.map((item) => (
                  <li key={item.key}>
                    <button
                      type="button"
                      onClick={() => setActiveTab(item.tab)}
                      className="text-left underline decoration-red-300 hover:decoration-red-600 focus:outline-none focus:ring-2 focus:ring-red-400 rounded"
                    >
                      <span className="font-medium">{item.label}:</span> {item.message}
                    </button>
                  </li>
                ))}
              </ul>
            </Alert>
          )}

          {error && !success && (
            <Alert variant="error" title="Could not save" onClose={() => setError(null)}>
              {error}
            </Alert>
          )}

          {success && (
            <Alert variant="success" title="Saved">
              {success}
            </Alert>
          )}
        </div>

        {/* Tab navigation */}
        <div
          className="flex gap-1 border-b border-neutral-200 dark:border-neutral-700 mt-3 mb-4 px-1 overflow-x-auto"
          role="tablist"
          aria-label="Business profile sections"
        >
          {TABS.map((t) => {
            const count = tabErrorCounts[t.key];
            const isActive = activeTab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-label={count > 0 ? `${t.label} (${count} issue${count === 1 ? '' : 's'})` : t.label}
                onClick={() => setActiveTab(t.key)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium border-b-2 -mb-px whitespace-nowrap transition-colors ${
                  isActive
                    ? 'border-primary-600 text-primary-700 dark:text-primary-400'
                    : 'border-transparent text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300'
                }`}
              >
                {t.label}
                {count > 0 && (
                  <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-semibold leading-none text-white">
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="space-y-4 max-h-[55vh] overflow-y-auto px-1 pb-1">
          {activeTab === 'profile' && (
            <>
              <Input
                label="Business Name"
                placeholder="e.g., Downtown Electronics Store"
                value={toSafeString(formData.business_name)}
                onChange={(e) => handleChange('business_name', e.target.value)}
                onBlur={() => handleBlur('business_name')}
                error={errors.business_name}
                required
              />

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Input
                  type="tel"
                  label="Phone Number"
                  placeholder="(317) 555-0100 or +1 317 555 0100"
                  value={phoneDraft}
                  onChange={(e) => handleChange('phone_number', sanitizePhoneDraft(e.target.value))}
                  onBlur={() => handleBlur('phone_number')}
                  error={errors.phone_number}
                  helperText={
                    normalizedPhonePreview && normalizedPhonePreview !== phoneDraft
                      ? `Will save as ${normalizedPhonePreview}`
                      : 'Optional — auto-formatted to international E.164 on blur'
                  }
                />

                <Input
                  type="email"
                  label="Email Address"
                  placeholder="store@example.com"
                  value={toSafeString(formData.email)}
                  onChange={(e) => handleChange('email', e.target.value)}
                  onBlur={() => handleBlur('email')}
                  error={errors.email}
                  helperText="Optional — public contact email"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Input
                  type="url"
                  label="Website"
                  placeholder="www.example.com"
                  value={toSafeString(formData.website)}
                  onChange={(e) => handleChange('website', e.target.value)}
                  onBlur={() => handleBlur('website')}
                  error={errors.website}
                  helperText="Optional — https:// is added automatically"
                />

                <Input
                  label="Contact Person"
                  placeholder="e.g., John Smith"
                  value={toSafeString(formData.contact_person)}
                  onChange={(e) => handleChange('contact_person', e.target.value)}
                  onBlur={() => handleBlur('contact_person')}
                  error={errors.contact_person}
                  helperText="Optional — primary contact for this location"
                />
              </div>

              {/* Business Logo */}
              <div className="pt-2 border-t border-neutral-200 dark:border-neutral-700">
                <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-2">
                  Business Logo
                </label>

                {logoPreview && (
                  <div className="mb-3 flex items-center gap-3">
                    <img
                      src={logoPreview}
                      alt="Logo preview"
                      className="h-20 w-20 object-contain border border-neutral-200 rounded-lg bg-white p-2"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setLogoPreview(null);
                        setLogoUploadError(null);
                        handleChange('logo_url', '');
                      }}
                      className="text-sm text-red-600 hover:text-red-700"
                    >
                      Remove
                    </button>
                  </div>
                )}

                <div className="flex flex-col sm:flex-row gap-2 mb-3">
                  <label className="flex-1">
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) handleLogoUpload(file);
                        e.target.value = '';
                      }}
                      disabled={uploadingLogo}
                      className="hidden"
                    />
                    <div
                      className={`px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 text-sm font-medium text-center cursor-pointer transition-opacity ${
                        uploadingLogo ? 'opacity-50 pointer-events-none' : ''
                      }`}
                    >
                      {uploadingLogo ? 'Uploading...' : 'Upload Logo'}
                    </div>
                  </label>
                </div>

                {logoUploadError && (
                  <p className="text-sm text-red-600 mb-2" role="alert">
                    {logoUploadError}
                  </p>
                )}

                <div className="flex flex-col sm:flex-row gap-2 items-start">
                  <div className="flex-1 w-full">
                    <Input
                      type="url"
                      label="Logo URL"
                      placeholder="https://example.com/logo.png"
                      value={toSafeString(formData.logo_url)}
                      onChange={(e) => {
                        handleChange('logo_url', e.target.value);
                        setLogoPreview(e.target.value || null);
                      }}
                      onBlur={() => handleBlur('logo_url')}
                      error={errors.logo_url}
                      helperText="Optional — paste a direct image URL or click Optimize to host it on our servers"
                    />
                  </div>
                  {toSafeString(formData.logo_url).startsWith('http') && (
                    <button
                      type="button"
                      onClick={async () => {
                        const optimizedUrl = await optimizePastedLogoUrl(toSafeString(formData.logo_url));
                        if (optimizedUrl) {
                          handleChange('logo_url', optimizedUrl);
                          setLogoPreview(optimizedUrl);
                          setSuccess('Logo optimized and hosted.');
                          setTimeout(() => setSuccess(null), 3000);
                        }
                      }}
                      disabled={uploadingLogo}
                      className="sm:mt-6 px-4 py-2 bg-secondary-600 text-white rounded-lg hover:bg-secondary-700 disabled:opacity-50 text-sm font-medium whitespace-nowrap"
                    >
                      {uploadingLogo ? 'Optimizing...' : 'Optimize'}
                    </button>
                  )}
                </div>
              </div>
            </>
          )}

          {activeTab === 'address' && (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Input
                  label="City"
                  placeholder="e.g., Plainfield"
                  value={toSafeString(formData.city)}
                  onChange={(e) => handleChange('city', e.target.value)}
                  onBlur={() => handleBlur('city')}
                  error={errors.city}
                  required
                />

                <Input
                  label="State / Province"
                  placeholder="e.g., IN"
                  value={toSafeString(formData.state)}
                  onChange={(e) => handleChange('state', e.target.value)}
                  onBlur={() => handleBlur('state')}
                  error={errors.state}
                />
              </div>

              <Input
                label="Address Line 1"
                placeholder="e.g., 123 Main Street"
                value={toSafeString(formData.address_line1)}
                onChange={(e) => handleChange('address_line1', e.target.value)}
                onBlur={() => handleBlur('address_line1')}
                error={errors.address_line1}
                required
              />

              <Input
                label="Address Line 2"
                placeholder="Apartment, suite, unit, etc. (optional)"
                value={toSafeString(formData.address_line2)}
                onChange={(e) => handleChange('address_line2', e.target.value)}
                onBlur={() => handleBlur('address_line2')}
                error={errors.address_line2}
              />

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Input
                  label="Postal Code"
                  placeholder="e.g., 46168"
                  value={toSafeString(formData.postal_code)}
                  onChange={(e) => handleChange('postal_code', e.target.value)}
                  onBlur={() => handleBlur('postal_code')}
                  error={errors.postal_code}
                  required
                />

                <Select
                  label="Country"
                  value={toSafeString(formData.country_code)}
                  onChange={(e) => handleChange('country_code', e.target.value)}
                  onBlur={() => handleBlur('country_code')}
                  error={errors.country_code}
                  required
                >
                  <option value="">Select a country</option>
                  {countries.map((country) => (
                    <option key={country.code} value={country.code}>
                      {country.flag} {country.name}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="space-y-3 p-4 bg-blue-50 dark:bg-blue-900/20 rounded-lg border border-blue-200 dark:border-blue-800">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex-1">
                    <h4 className="text-sm font-medium text-neutral-900 dark:text-white mb-0.5">
                      Map Coordinates
                    </h4>
                    <p className="text-xs text-neutral-600 dark:text-neutral-400">
                      Get latitude and longitude for map display
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="gradient"
                    style={{ color: 'white' }}
                    size="md"
                    onClick={handleGeocodeAddress}
                    disabled={geocoding || !formData.address_line1 || !formData.city || !formData.postal_code || !formData.country_code}
                    loading={geocoding}
                  >
                    {geocoding ? 'Getting...' : 'Get Coordinates'}
                  </Button>
                </div>

                {formData.latitude !== undefined &&
                  formData.latitude !== null &&
                  formData.longitude !== undefined &&
                  formData.longitude !== null && (
                    <div className="flex items-center gap-2 text-xs text-green-700 dark:text-green-400">
                      <svg className="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                      <span>
                        Coordinates: {Number(formData.latitude).toFixed(6)}, {Number(formData.longitude).toFixed(6)}
                      </span>
                    </div>
                  )}
              </div>
            </>
          )}

          {activeTab === 'url' && (
            <>
              <div className="bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-lg p-3">
                <p className="text-sm text-blue-800 dark:text-blue-200">
                  <strong>Tip:</strong> Filling in your city and state on the Address tab helps generate better URL options that are easier to find in search results.
                </p>
              </div>

              <SlugPatternSelector
                businessName={toSafeString(formData.business_name)}
                location={{
                  city: toSafeString(formData.city),
                  state: toSafeString(formData.state),
                  country: toSafeString(formData.country_code),
                }}
                tenantId={resolveTenantId() || undefined}
                selectedSlug={toSafeString(formData.slug)}
                onSlugSelect={(slug) => handleChange('slug', slug)}
              />
              {errors.slug && (
                <p className="text-sm text-red-600">{errors.slug}</p>
              )}
            </>
          )}

          {activeTab === 'socials' && (
            <div className="space-y-3">
              <div>
                <h4 className="text-sm font-medium text-neutral-700 dark:text-neutral-300">
                  Social Links
                </h4>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  Optional — paste a profile URL or handle domain; https:// is added automatically.
                </p>
              </div>

              {SOCIAL_PLATFORMS.map((platform) => {
                const isMetaPlatform = platform.key === 'facebook' || platform.key === 'instagram';
                const isTikTokPlatform = platform.key === 'tiktok';
                const metaConnected = isMetaPlatform && metaOAuth?.isConnected && !metaOAuth.isExpired;
                const tiktokConnected = isTikTokPlatform && tiktokOAuth?.isConnected && !tiktokOAuth.isExpired;
                const metaExpired = isMetaPlatform && metaOAuth?.isExpired;
                const tiktokExpired = isTikTokPlatform && tiktokOAuth?.isExpired;
                const tid = resolveTenantId();
                const value = toSafeString((formData.social_links as Record<string, unknown> | undefined)?.[platform.key]);

                return (
                  <div key={platform.key}>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300">
                        {platform.label}
                      </label>
                      {metaConnected && (
                        <span className="inline-flex items-center gap-1 text-xs text-green-700 dark:text-green-400 font-medium">
                          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                          </svg>
                          Commerce Connected
                        </span>
                      )}
                      {tiktokConnected && (
                        <span className="inline-flex items-center gap-1 text-xs text-green-700 dark:text-green-400 font-medium">
                          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                          </svg>
                          Shop Connected
                        </span>
                      )}
                      {metaExpired && (
                        <span className="inline-flex items-center gap-1 text-xs text-amber-600 font-medium">
                          Reconnect needed
                        </span>
                      )}
                      {tiktokExpired && (
                        <span className="inline-flex items-center gap-1 text-xs text-amber-600 font-medium">
                          Reconnect needed
                        </span>
                      )}
                      {isMetaPlatform && !metaConnected && !metaExpired && value && tid && socialCap?.metaEnabled && (
                        <Link
                          href={`/t/${tid}/settings/integrations/meta`}
                          className="inline-flex items-center gap-1 text-xs text-blue-600 hover:text-blue-700 font-medium"
                        >
                          Connect for Commerce →
                        </Link>
                      )}
                      {isTikTokPlatform && !tiktokConnected && !tiktokExpired && value && tid && socialCap?.tiktokEnabled && (
                        <Link
                          href={`/t/${tid}/settings/integrations/tiktok`}
                          className="inline-flex items-center gap-1 text-xs text-blue-600 hover:text-blue-700 font-medium"
                        >
                          Connect for Commerce →
                        </Link>
                      )}
                    </div>
                    <Input
                      type="url"
                      placeholder={platform.placeholder}
                      value={value}
                      onChange={(e) => handleSocialChange(platform.key, e.target.value)}
                      onBlur={() => handleSocialBlur(platform.key)}
                      error={socialErrors[platform.key]}
                      helperText={platform.helperText}
                    />
                  </div>
                );
              })}
            </div>
          )}

          {activeTab === 'description' && (
            <div>
              <div className="flex items-center justify-between mb-1">
                <label
                  htmlFor="business_description"
                  className="block text-sm font-medium text-neutral-700 dark:text-neutral-300"
                >
                  Business Description
                </label>
                <span
                  className={`text-xs ${
                    descriptionLength > 950 ? 'text-amber-600' : 'text-neutral-500'
                  }`}
                >
                  {descriptionLength} / 1000
                </span>
              </div>
              <textarea
                id="business_description"
                value={toSafeString(formData.business_description)}
                onChange={(e) => handleChange('business_description', e.target.value)}
                onBlur={() => handleBlur('business_description')}
                placeholder="Tell customers about your business, your story, and what makes you unique..."
                rows={5}
                maxLength={1000}
                className="w-full px-3 py-2 border border-neutral-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-800 text-neutral-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent"
              />
              {errors.business_description && (
                <p className="text-sm text-red-600 mt-1">{errors.business_description}</p>
              )}
              <p className="text-xs text-neutral-500 mt-1">
                Optional — describe your business (for platform use, not sent to Google Shopping)
              </p>
            </div>
          )}
        </div>

        <ModalFooter>
          <Button type="button" variant="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" variant="gradient" style={{ color: 'white' }} disabled={saving} loading={saving}>
            {saving ? 'Saving...' : 'Save Changes'}
          </Button>
        </ModalFooter>
      </form>
    </Modal>
  );
}
