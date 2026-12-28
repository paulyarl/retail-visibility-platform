'use client';

import { useState, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { Lightbulb, ArrowLeft, Send, CheckCircle, AlertCircle, Plus, X } from 'lucide-react';
import { Button, Checkbox, TextInput, Textarea } from '@mantine/core';
import DirectorySuggestionPublicService from '@/services/DirectorySuggestionPublicService';
import DirectoryClaimPublicService, { type ClaimLegalDocument } from '@/services/DirectoryClaimPublicService';
import AltchaWidget from '@/components/AltchaWidget';

interface SuggestBusinessClientProps {
  defaultCategory?: string;
  defaultCity?: string;
  defaultState?: string;
}

export default function SuggestBusinessClient({
  defaultCategory = '',
  defaultCity = '',
  defaultState = '',
}: SuggestBusinessClientProps) {
  const searchParams = useSearchParams();
  const [form, setForm] = useState({
    businessName: '',
    address: '',
    city: defaultCity,
    state: defaultState,
    zipCode: '',
    phone: '',
    primaryCategory: defaultCategory,
    submitterEmail: '',
    submitterComment: '',
    contactConsent: false,
    sourcePage: '',
    honeyPot: '',
  });
  // Chain intake (migration 453) — a submission may carry every location so
  // the operator sees one grouped cluster, not N separate suggestions.
  const [extraLocations, setExtraLocations] = useState<
    Array<{ businessName: string; address: string; city: string; state: string; zipCode: string }>
  >([]);
  const [status, setStatus] = useState<'idle' | 'submitting' | 'success' | 'error'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [altchaPayload, setAltchaPayload] = useState<string | null>(null);
  const [existing, setExisting] = useState<{ slug: string | null; businessName: string } | null>(null);
  // Legal consent gate (migration 404) — same contract as the claim page.
  const [legalDocs, setLegalDocs] = useState<{ terms: ClaimLegalDocument; privacy: ClaimLegalDocument } | null>(null);
  const [legalAccepted, setLegalAccepted] = useState(false);

  useEffect(() => {
    const source = searchParams.get('source') || (typeof window !== 'undefined' ? window.location.pathname : '');
    setForm((prev) => ({ ...prev, sourcePage: source }));
  }, [searchParams]);

  useEffect(() => {
    DirectoryClaimPublicService.getLegalDocuments().then(setLegalDocs);
  }, []);

  const handleChange = (field: keyof typeof form, value: string) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.businessName.trim()) {
      setError('Please enter the business name.');
      setStatus('error');
      return;
    }

    if (!legalAccepted) {
      setError('Please review and accept the Terms of Service and Privacy Policy.');
      setStatus('error');
      return;
    }

    if (!altchaPayload) {
      setError('Please complete the verification first.');
      setStatus('error');
      return;
    }

    // Extra locations: only rows with content submit; each needs at least a
    // city and state so the review can tell the stores apart.
    const filledLocations = extraLocations
      .map((l) => ({
        businessName: l.businessName.trim() || undefined,
        address: l.address.trim() || undefined,
        city: l.city.trim() || undefined,
        state: l.state.trim() || undefined,
        zipCode: l.zipCode.trim() || undefined,
      }))
      .filter((l) => l.businessName || l.address || l.city || l.state || l.zipCode);
    if (filledLocations.some((l) => !l.city || !l.state)) {
      setError('Each added location needs at least a city and state.');
      setStatus('error');
      return;
    }

    setStatus('submitting');
    setError(null);
    setExisting(null);

    const result = await DirectorySuggestionPublicService.submitSuggestion({
      ...form,
      additionalLocations: filledLocations.length ? filledLocations : undefined,
      altcha: altchaPayload,
      legalAcceptance: {
        accepted: true,
        termsVersion: legalDocs?.terms.version,
        privacyVersion: legalDocs?.privacy.version,
      },
    });

    if (result.success) {
      setStatus('success');
      setForm({
        businessName: '',
        address: '',
        city: defaultCity,
        state: defaultState,
        zipCode: '',
        phone: '',
        primaryCategory: defaultCategory,
        submitterEmail: '',
        submitterComment: '',
        contactConsent: false,
        sourcePage: typeof window !== 'undefined' ? window.location.pathname : '',
        honeyPot: '',
      });
      setAltchaPayload(null);
      setLegalAccepted(false);
      setExtraLocations([]);
      return;
    }

    if (result.error === 'already_listed' && result.existing) {
      setExisting({
        slug: result.existing.slug,
        businessName: result.existing.businessName,
      });
    }

    setError(
      result.error === 'already_listed'
        ? 'Looks like this one is already listed.'
        : result.error === 'rate_limit_exceeded'
        ? 'Lots of suggestions at once — give it an hour and try again.'
        : result.error === 'suspected_bot'
        ? 'Submission rejected.'
        : result.error === 'captcha_failed'
        ? 'Verification failed or expired — please verify again.'
        : result.error === 'legal_acceptance_required'
        ? 'Please review and accept the Terms of Service and Privacy Policy.'
        : result.error === 'legal_acceptance_version_mismatch'
        ? 'The Terms or Privacy Policy changed — refresh this page and review them again.'
        : 'Something went wrong. Please try again.'
    );
    setStatus('error');
  };

  return (
    <div className="vs-suggest-page min-h-screen bg-neutral-50 dark:bg-neutral-900">
      <div className="container mx-auto px-4 py-8 max-w-2xl">
        <Link
          href="/directory"
          className="inline-flex items-center gap-2 text-neutral-600 dark:text-neutral-400 hover:text-blue-600 dark:hover:text-blue-400 mb-6"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Directory
        </Link>

        <div className="bg-white dark:bg-neutral-800 rounded-xl shadow-sm border border-neutral-200 dark:border-neutral-700 p-6 md:p-8">
          <div className="flex items-center gap-3 mb-2">
            <Lightbulb className="w-7 h-7 text-yellow-500" />
            <h1 className="text-2xl font-bold text-neutral-900 dark:text-white">
              Suggest a Business
            </h1>
          </div>
          <p className="text-neutral-600 dark:text-neutral-400 mb-6">
            Know a local business that should be listed? Tell us about it and our team will review the suggestion.
          </p>

          {status === 'success' ? (
            <div className="text-center py-8">
              <CheckCircle className="w-12 h-12 text-green-500 mx-auto mb-4" />
              <h2 className="text-xl font-semibold text-neutral-900 dark:text-white mb-2">
                Suggestion received
              </h2>
              <p className="text-neutral-600 dark:text-neutral-400 mb-6">
                Thanks for helping us grow the directory. Our team will review it before publishing.
              </p>
              <Button component={Link} href="/directory" variant="light">
                Back to Directory
              </Button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5">
              {error && (
                <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg p-4 flex items-start gap-3">
                  <AlertCircle className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                  <div>
                    <p className="text-red-800 dark:text-red-200 text-sm font-medium">{error}</p>
                    {existing && existing.slug && (
                      <Link
                        href={`/place/${existing.slug}`}
                        className="text-sm text-blue-600 dark:text-blue-400 underline mt-1 inline-block"
                      >
                        View {existing.businessName}
                      </Link>
                    )}
                  </div>
                </div>
              )}

              <TextInput
                label="Business name"
                placeholder="e.g. Patel’s African Grocery"
                value={form.businessName}
                onChange={(e) => handleChange('businessName', e.target.value)}
                required
              />

              <TextInput
                label="Address"
                placeholder="123 Market St"
                value={form.address}
                onChange={(e) => handleChange('address', e.target.value)}
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <TextInput
                  label="City"
                  placeholder="Indianapolis"
                  value={form.city}
                  onChange={(e) => handleChange('city', e.target.value)}
                />
                <TextInput
                  label="State"
                  placeholder="IN"
                  value={form.state}
                  onChange={(e) => handleChange('state', e.target.value)}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <TextInput
                  label="ZIP code"
                  placeholder="46204"
                  value={form.zipCode}
                  onChange={(e) => handleChange('zipCode', e.target.value)}
                />
                <TextInput
                  label="Phone"
                  placeholder="(317) 555-0100"
                  value={form.phone}
                  onChange={(e) => handleChange('phone', e.target.value)}
                />
              </div>

              <TextInput
                label="Category"
                placeholder="e.g. African grocery"
                value={form.primaryCategory}
                onChange={(e) => handleChange('primaryCategory', e.target.value)}
              />

              {/* Chain intake — every location in one submission; the API
                  groups the siblings so a chain never files N forms. */}
              <div className="border border-dashed border-neutral-300 dark:border-neutral-600 rounded-lg p-4 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm text-neutral-700 dark:text-neutral-300">
                    <span className="font-medium">Submitting for a chain?</span>{' '}
                    Add each location — one submission covers them all.
                  </p>
                  <Button
                    type="button"
                    variant="light"
                    size="xs"
                    leftSection={<Plus className="w-3.5 h-3.5" />}
                    disabled={extraLocations.length >= 24}
                    onClick={() =>
                      setExtraLocations((prev) => [
                        ...prev,
                        { businessName: '', address: '', city: '', state: '', zipCode: '' },
                      ])
                    }
                  >
                    Add a location
                  </Button>
                </div>
                {extraLocations.map((loc, i) => (
                  <div key={i} className="space-y-3 rounded-md bg-neutral-50 dark:bg-neutral-900/60 p-3 relative">
                    <button
                      type="button"
                      aria-label={`Remove location ${i + 1}`}
                      className="absolute top-2 right-2 text-neutral-400 hover:text-red-600"
                      onClick={() => setExtraLocations((prev) => prev.filter((_, j) => j !== i))}
                    >
                      <X className="w-4 h-4" />
                    </button>
                    <TextInput
                      label={`Location ${i + 2} name (optional — defaults to the business name)`}
                      value={loc.businessName}
                      onChange={(e) =>
                        setExtraLocations((prev) => prev.map((l, j) => (j === i ? { ...l, businessName: e.target.value } : l)))
                      }
                    />
                    <TextInput
                      label="Address"
                      placeholder="456 Oak Ave"
                      value={loc.address}
                      onChange={(e) =>
                        setExtraLocations((prev) => prev.map((l, j) => (j === i ? { ...l, address: e.target.value } : l)))
                      }
                    />
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      <TextInput
                        label="City"
                        required
                        value={loc.city}
                        onChange={(e) =>
                          setExtraLocations((prev) => prev.map((l, j) => (j === i ? { ...l, city: e.target.value } : l)))
                        }
                      />
                      <TextInput
                        label="State"
                        required
                        value={loc.state}
                        onChange={(e) =>
                          setExtraLocations((prev) => prev.map((l, j) => (j === i ? { ...l, state: e.target.value } : l)))
                        }
                      />
                      <TextInput
                        label="ZIP"
                        value={loc.zipCode}
                        onChange={(e) =>
                          setExtraLocations((prev) => prev.map((l, j) => (j === i ? { ...l, zipCode: e.target.value } : l)))
                        }
                      />
                    </div>
                  </div>
                ))}
              </div>

              <TextInput
                label="Your email (optional)"
                placeholder="you@example.com"
                type="email"
                value={form.submitterEmail}
                onChange={(e) => handleChange('submitterEmail', e.target.value)}
              />

              <Checkbox
                label="It's OK to contact me about this suggestion (leave unchecked for no follow-up)"
                checked={form.contactConsent}
                onChange={(e) => {
                  const checked = e.currentTarget.checked;
                  setForm((prev) => ({ ...prev, contactConsent: checked }));
                }}
                disabled={!form.submitterEmail.trim()}
                description={!form.submitterEmail.trim() ? 'Add your email above to enable contact' : undefined}
              />

              <Textarea
                label="Why should this business be listed? (optional)"
                placeholder="Any details that help us verify the business..."
                value={form.submitterComment}
                onChange={(e) => handleChange('submitterComment', e.target.value)}
                rows={3}
              />

              <Checkbox
                label={
                  <>
                    The information I submitted is accurate to the best of my knowledge.
                    I agree to the{' '}
                    <Link
                      href={legalDocs?.terms.path ?? '/terms'}
                      target="_blank"
                      rel="noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="text-blue-600 dark:text-blue-400 underline"
                    >
                      Terms of Service
                    </Link>{' '}
                    and acknowledge the{' '}
                    <Link
                      href={legalDocs?.privacy.path ?? '/privacy'}
                      target="_blank"
                      rel="noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="text-blue-600 dark:text-blue-400 underline"
                    >
                      Privacy Policy
                    </Link>
                    .
                  </>
                }
                checked={legalAccepted}
                onChange={(e) => setLegalAccepted(e.currentTarget.checked)}
                required
              />

              {/* Honeypot — hidden from real users */}
              <div className="hidden" aria-hidden="true">
                <input
                  type="text"
                  name="website"
                  value={form.honeyPot}
                  onChange={(e) => handleChange('honeyPot', e.target.value)}
                  tabIndex={-1}
                  autoComplete="off"
                />
              </div>

              <AltchaWidget onVerify={setAltchaPayload} />

              <Button
                type="submit"
                variant='gradient' style={{ color: 'white' }}
                leftSection={<Send className="w-4 h-4" />}
                loading={status === 'submitting'}
                disabled={!legalAccepted}
                fullWidth
              >
                Submit Suggestion
              </Button>

              <p className="text-xs text-neutral-500 dark:text-neutral-400 text-center">
                Suggestions are reviewed before being published. You can also{' '}
                <Link href="/directory" className="underline text-blue-600 dark:text-blue-400">
                  browse the directory
                </Link>
                .
              </p>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
