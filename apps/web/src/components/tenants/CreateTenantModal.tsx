'use client';

import { useEffect, useState } from 'react';
import { Modal, ModalFooter, Button, Input, Select } from '@/components/ui';
import SlugPatternSelector from '@/components/shops/SlugPatternSelector';
import { countries } from '@/lib/validation/businessProfile';
import { clientLogger } from '@/lib/client-logger';

export interface TenantCreationData {
  name: string;
  slug?: string;
  city?: string;
  state?: string;
  country_code?: string;
  phone?: string;
  businessType?: string;
  skipSeedCheck?: boolean;
}

interface SeedMatch {
  seedId: string;
  tenantId: string;
  name: string;
  city: string;
  state: string;
  status: string;
}

const SEED_STATUS_LABELS: Record<string, string> = {
  draft: 'draft seed',
  published: 'published listing',
  invited: 'claim invited',
  claimed: 'claimed',
};

interface CreateTenantModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreate: (data: TenantCreationData) => Promise<void>;
  loading?: boolean;
  initialData?: Partial<TenantCreationData>;
}

export default function CreateTenantModal({
  isOpen,
  onClose,
  onCreate,
  loading = false,
  initialData,
}: CreateTenantModalProps) {
  const [formData, setFormData] = useState<TenantCreationData>(() => ({
    name: initialData?.name || '',
    slug: initialData?.slug || '',
    city: initialData?.city || '',
    state: initialData?.state || '',
    country_code: initialData?.country_code || 'US',
    phone: initialData?.phone || '',
    businessType: initialData?.businessType || '',
  }));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [seedMatches, setSeedMatches] = useState<SeedMatch[]>([]);
  const [checkingSeeds, setCheckingSeeds] = useState(false);

  // Debounced duplicate check: a directory seed may already cover this
  // business — creating a second tenant for it would fork the listing's
  // identity. Matches show as a warning; the submit relabels to an explicit
  // "Create Anyway" acknowledgement.
  useEffect(() => {
    const name = formData.name?.trim() ?? '';
    if (!isOpen || name.length < 3) {
      setSeedMatches([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        setCheckingSeeds(true);
        const params = new URLSearchParams({ name });
        if (formData.city?.trim()) params.set('city', formData.city.trim());
        if (formData.state?.trim()) params.set('state', formData.state.trim());
        const res = await fetch(`/api/tenants/seed-matches?${params}`);
        const data = await res.json();
        setSeedMatches(Array.isArray(data?.matches) ? data.matches : []);
      } catch {
        setSeedMatches([]);
      } finally {
        setCheckingSeeds(false);
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [formData.name, formData.city, formData.state, isOpen]);

  const handleChange = (field: keyof TenantCreationData, value: string) => {
    setFormData(prev => ({ ...prev, [field]: value }));
    // Clear error for this field
    if (errors[field]) {
      setErrors(prev => {
        const newErrors = { ...prev };
        delete newErrors[field];
        return newErrors;
      });
    }
  };

  const validate = (): boolean => {
    const newErrors: Record<string, string> = {};

    if (!formData.name?.trim()) {
      newErrors.name = 'Location name is required';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!validate()) {
      return;
    }

    try {
      // Shown seed matches were acknowledged by the relabeled submit button.
      await onCreate({ ...formData, skipSeedCheck: seedMatches.length > 0 });
      // Reset form on success
      setFormData({
        name: '',
        slug: '',
        city: '',
        state: '',
        country_code: 'US',
      });
      setErrors({});
      setSeedMatches([]);
      onClose();
    } catch (error) {
      clientLogger.error('Failed to create tenant:', { detail: error });
    }
  };

  const handleClose = () => {
    setFormData({
      name: '',
      slug: '',
      city: '',
      state: '',
      country_code: 'US',
      phone: '',
      businessType: '',
    });
    setErrors({});
    setSeedMatches([]);
    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title="Add New Location"
      size="lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Location Name */}
        <Input
          label="Location Name"
          placeholder="e.g., Downtown Store, Main Street Location"
          value={formData.name}
          onChange={(e) => handleChange('name', e.target.value)}
          error={errors.name}
          required
        />

        {/* Business Type - from onboarding */}
        {initialData?.businessType && (
          <div className="bg-green-50 border border-green-200 rounded-lg p-3">
            <p className="text-sm text-green-800">
              <strong>Business Type:</strong> {initialData.businessType}
            </p>
          </div>
        )}

        {/* Phone - from onboarding */}
        {initialData?.phone && (
          <Input
            label="Phone"
            value={initialData.phone}
            disabled
            helperText="From onboarding"
          />
        )}

        {/* Optional Location Details */}
        <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
          <p className="text-sm text-blue-900 mb-3">
            <strong>Optional:</strong> Add location details to generate a professional URL slug
          </p>
          
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <Input
                label="City"
                placeholder="e.g., Seattle"
                value={formData.city}
                onChange={(e) => handleChange('city', e.target.value)}
              />
              
              <Input
                label="State/Province"
                placeholder="e.g., WA"
                value={formData.state}
                onChange={(e) => handleChange('state', e.target.value)}
              />
            </div>

            <Select
              label="Country"
              value={formData.country_code}
              onChange={(e) => handleChange('country_code', e.target.value)}
            >
              {countries.map((country) => (
                <option key={country.code} value={country.code}>
                  {country.flag} {country.name}
                </option>
              ))}
            </Select>
          </div>
        </div>

        {/* Slug Pattern Selector */}
        {formData.name && (
          <SlugPatternSelector
            businessName={formData.name}
            location={{
              city: formData.city,
              state: formData.state,
              country: formData.country_code,
            }}
            tenantId={undefined}
            selectedSlug={formData.slug || ''}
            onSlugSelect={(slug) => handleChange('slug', slug)}
          />
        )}

        {/* Seed duplicate warning — the seed's listing already covers this business */}
        {seedMatches.length > 0 && (
          <div className="bg-amber-50 border border-amber-200 rounded-lg p-4" role="alert">
            <p className="text-sm font-medium text-amber-900">
              A directory listing may already exist for this business
            </p>
            <p className="mt-1 text-sm text-amber-800">
              Creating a second location forks its identity. Consider claiming
              or managing the existing listing instead.
            </p>
            <ul className="mt-2 space-y-1">
              {seedMatches.map((match) => (
                <li key={match.seedId} className="text-sm text-amber-900">
                  <span className="font-medium">{match.name}</span>
                  {' — '}
                  {[match.city, match.state].filter(Boolean).join(', ') || 'location unknown'}
                  {' · '}
                  {SEED_STATUS_LABELS[match.status] ?? match.status}
                </li>
              ))}
            </ul>
          </div>
        )}

        <ModalFooter>
          <Button
            type="button"
            variant="ghost"
            onClick={handleClose}
            disabled={loading}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            disabled={loading || checkingSeeds}
            loading={loading}
          >
            {loading
              ? 'Creating...'
              : seedMatches.length > 0
                ? 'Create Anyway'
                : 'Create Location'}
          </Button>
        </ModalFooter>
      </form>
    </Modal>
  );
}
