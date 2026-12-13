'use client';

import { useState, useMemo, useEffect } from 'react';
import { crmPublicInquiryService } from '@/services/crm/CrmPublicInquiryService';
import AltchaWidget from '@/components/AltchaWidget';
import { publicFaqService, PublicFaq, PublicFaqCategory } from '@/services/PublicFaqService';
import {
  Accordion,
  AccordionItem,
  AccordionTrigger,
  AccordionContent,
} from '@/components/ui/Accordion';
import { MessageSquare, ChevronDown, ChevronUp } from 'lucide-react';
import { clientLogger } from '@/lib/client-logger';
import { getDeviceInfo } from '@/lib/device-info';

interface PublicInquiryFormProps {
  tenantId: string;
  tenantName?: string;
  sourceLabel?: string; // e.g. "Storefront", "Directory"
  /** Sent as source_tag → stored on crm_inquiries.source so operators can
   *  distinguish the origin in the Requests Hub (e.g. 'place_claim_request'). */
  sourceTag?: string;
  /** Listing this inquiry is about — backend resolves the presence seed,
   *  appends claim context to the body, and logs the contact on the seed. */
  listingId?: string;
  /** Seed-preview storefront slug (/tenant/[slug]) — backend resolves the
   *  demo tenant → source seed for the same context/touch handling (D-1). */
  previewSlug?: string;
  /** Pre-filled subject (editable). Only applied while the field is empty. */
  defaultSubject?: string;
  /** Collapsed-header copy override (default: "Have a question?"). */
  collapsedTitle?: string;
  collapsedSubtitle?: string;
  /** Owner-request fields (D-1): adds "I am the…" role + "I'd like to…"
   *  intent selects; values ship as requester_role/request_intent and are
   *  paired server-side with credibility signals vs the listing's NAP. */
  requestFields?: boolean;
  onSuccess?: () => void;
  /** If true, FAQs are fetched and shown above the form */
  showFaqs?: boolean;
  /** Product context — when set, product info is appended to the inquiry body */
  productId?: string;
  productName?: string;
  /** Surface-context intent options merged ahead of the merchant's FAQ
   *  categories in the "What is this about?" dropdown — e.g. product pages
   *  offer "Availability & stock". Values submit as plain labels. */
  intentOptions?: string[];
}

export default function PublicInquiryForm({ tenantId, tenantName, sourceLabel, sourceTag, listingId, previewSlug, defaultSubject, collapsedTitle, collapsedSubtitle, requestFields, onSuccess, showFaqs = true, productId, productName, intentOptions }: PublicInquiryFormProps) {
  const [expanded, setExpanded] = useState(false);
  const [subject, setSubject] = useState(defaultSubject ?? '');
  const [body, setBody] = useState('');
  const [senderName, setSenderName] = useState('');
  const [senderEmail, setSenderEmail] = useState('');
  const [senderPhone, setSenderPhone] = useState('');
  const [senderSocial, setSenderSocial] = useState('');
  const [altchaPayload, setAltchaPayload] = useState<string | null>(null);
  const [hpField, setHpField] = useState(''); // honeypot
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');

  const [faqs, setFaqs] = useState<PublicFaq[]>([]);
  const [faqCategories, setFaqCategories] = useState<PublicFaqCategory[]>([]);
  const [faqsLoading, setFaqsLoading] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState('');
  const [requesterRole, setRequesterRole] = useState<'owner' | 'manager' | 'employee' | 'other'>('owner');
  const [requestIntent, setRequestIntent] = useState<'claim' | 'remove' | 'question'>('claim');


  const isCustomer = crmPublicInquiryService.isCustomerAuthenticated();

  // Pre-fill the subject once a defaultSubject arrives (e.g. after the
  // listing loads) — never overwrite something the user already typed.
  useEffect(() => {
    if (defaultSubject) setSubject((s) => s || defaultSubject);
  }, [defaultSubject]);

  // Load FAQs and categories when component mounts
  useEffect(() => {
    if (!tenantId) return;
    if (showFaqs) {
      setFaqsLoading(true);
      Promise.all([
        publicFaqService.getStorefrontFAQs(tenantId),
        publicFaqService.getCategories(tenantId),
      ])
        .then(([faqData, catData]) => {
          setFaqs(faqData);
          setFaqCategories(catData);
        })
        .catch((err) => clientLogger.error('Failed to load FAQs for inquiry form:', { detail: err }))
        .finally(() => setFaqsLoading(false));
    } else {
      // Still load categories for the inquiry dropdown
      publicFaqService.getCategories(tenantId)
        .then((catData) => setFaqCategories(catData))
        .catch((err) => clientLogger.error('Failed to load FAQ categories:', { detail: err }));
    }
  }, [tenantId, showFaqs]);

  const faqsByCategory = useMemo(() => {
    const map = new Map<string, PublicFaq[]>();
    for (const faq of faqs) {
      const catId = faq.category_id || 'uncategorized';
      if (!map.has(catId)) map.set(catId, []);
      map.get(catId)!.push(faq);
    }
    for (const [, list] of map) {
      list.sort((a, b) => a.display_order - b.display_order);
    }
    return map;
  }, [faqs]);

  const sortedCategories = useMemo(
    () => [...faqCategories].sort((a, b) => a.display_order - b.display_order),
    [faqCategories]
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');

    if (!isCustomer && (!senderName.trim() || !senderEmail.trim())) {
      setError('Please provide your name and email so we can respond.');
      return;
    }

    if (!subject.trim()) {
      setError('Please enter a subject.');
      return;
    }

    const dropdownShown = sortedCategories.length > 0 || (intentOptions && intentOptions.length > 0);
    if (dropdownShown && !selectedCategory) {
      setError('Please choose what this is about.');
      return;
    }

    if (!altchaPayload) {
      setError('Please complete the verification first.');
      return;
    }

    // Compose body with product/category context when available
    let inquiryBody = body.trim() || undefined;
    const contextParts: string[] = [];
    if (productName) contextParts.push(`Product: ${productName}`);
    if (productId) contextParts.push(`Product ID: ${productId}`);
    if (selectedCategory) {
      const catName = selectedCategory.startsWith('intent:')
        ? selectedCategory.slice('intent:'.length)
        : sortedCategories.find(c => c.id === selectedCategory)?.name;
      if (catName) contextParts.push(`Category: ${catName}`);
    }
    if (typeof window !== 'undefined') {
      const d = getDeviceInfo();
      contextParts.push(`Device: ${d.name}${d.mobile ? ' (mobile)' : ' (desktop)'}`);
      if (d.timezone) contextParts.push(`TZ: ${d.timezone}`);
      contextParts.push(`Page: ${window.location.pathname}`);
    }
    if (contextParts.length > 0) {
      const contextLine = contextParts.join(' | ');
      inquiryBody = inquiryBody ? `${inquiryBody}\n\n===\n${contextLine}` : contextLine;
    }

    setSubmitting(true);
    try {
      await crmPublicInquiryService.submitInquiry({
        tenant_id: tenantId,
        subject: subject.trim(),
        body: inquiryBody,
        sender_name: senderName.trim() || undefined,
        sender_email: senderEmail.trim() || undefined,
        sender_phone: senderPhone.trim() || undefined,
        sender_social: senderSocial.trim() || undefined,
        source_tag: sourceTag,
        listing_id: listingId,
        preview_slug: previewSlug,
        request_intent: requestFields ? requestIntent : undefined,
        requester_role: requestFields ? requesterRole : undefined,
        altcha: altchaPayload,
        website_hp: hpField,
      });
      setSubmitted(true);
      onSuccess?.();
    } catch (err: any) {
      const msg = err?.message || 'Failed to submit inquiry. Please try again.';
      if (msg.includes('captcha')) {
        setError('Verification failed or expired — please verify again.');
        setAltchaPayload(null);
      } else {
        setError(msg);
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (submitted) {
    return (
      <div className="text-center py-6">
        <div className="w-12 h-12 rounded-full bg-green-100 flex items-center justify-center mx-auto mb-3">
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-6 h-6 text-green-600">
            <polyline points="20 6 9 17 4 12"/>
          </svg>
        </div>
        <p className="text-sm font-medium text-neutral-900 dark:text-white">Inquiry submitted!</p>
        <p className="text-xs text-neutral-500 mt-1">{tenantName || 'The merchant'} will respond to your inquiry.</p>
        <button
          onClick={() => {
            setSubmitted(false);
            setSubject('');
            setBody('');
            setSenderName('');
            setSenderEmail('');
            setSenderPhone('');
            setSenderSocial('');
            setAltchaPayload(null);
          }}
          className="mt-3 text-xs text-amber-600 hover:text-amber-700 font-medium"
        >
          Submit another inquiry
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* FAQs above the form */}
      {showFaqs && faqs.length > 0 && (
        <div className="bg-neutral-50 dark:bg-neutral-800/50 rounded-xl p-4">
          <p className="text-xs font-medium text-neutral-500 uppercase tracking-wider mb-3">Before you reach out</p>
          {faqsLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="h-10 bg-neutral-100 rounded-lg animate-pulse" />
              ))}
            </div>
          ) : (
            <Accordion type="single" collapsible className="w-full">
              {sortedCategories.map((cat) => {
                const catFaqs = faqsByCategory.get(cat.id);
                if (!catFaqs || catFaqs.length === 0) return null;
                return (
                  <AccordionItem key={cat.id} value={`faq-${cat.slug}`}>
                    <AccordionTrigger className="text-sm font-medium text-neutral-800 hover:no-underline py-2">
                      {cat.name}
                      <span className="ml-2 text-xs font-normal text-neutral-400">({catFaqs.length})</span>
                    </AccordionTrigger>
                    <AccordionContent>
                      <div className="space-y-3">
                        {catFaqs.map((faq) => (
                          <div key={faq.id}>
                            <p className="text-sm font-medium text-neutral-700">{faq.question}</p>
                            <p className="text-xs text-neutral-500 whitespace-pre-line">{faq.answer}</p>
                          </div>
                        ))}
                      </div>
                    </AccordionContent>
                  </AccordionItem>
                );
              })}
            </Accordion>
          )}
        </div>
      )}

      {/* Collapsed header */}
      {!expanded ? (
        <button
          onClick={() => setExpanded(true)}
          className="w-full flex items-center justify-between gap-3 p-4 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 hover:bg-neutral-50 dark:hover:bg-neutral-800 transition-colors text-left"
        >
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-amber-400 to-orange-500 flex items-center justify-center flex-shrink-0">
              <MessageSquare className="w-4 h-4 text-white" />
            </div>
            <div>
              <p className="text-sm font-semibold text-neutral-900 dark:text-white">{collapsedTitle || 'Have a question?'}</p>
              <p className="text-xs text-neutral-500">
                {collapsedSubtitle || 'Send us an inquiry. Include your email if you would like a direct response.'}
              </p>
            </div>
          </div>
          <ChevronDown className="w-4 h-4 text-neutral-400 flex-shrink-0" />
        </button>
      ) : (
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 p-4 space-y-4">
          {/* Header */}
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-amber-400 to-orange-500 flex items-center justify-center flex-shrink-0">
                <MessageSquare className="w-4 h-4 text-white" />
              </div>
              <div>
                <p className="text-sm font-semibold text-neutral-900 dark:text-white">Send an Inquiry</p>
                <p className="text-xs text-neutral-500">
                  Ask a question or request information. We will respond via email if you provide one.
                </p>
              </div>
            </div>
            <button
              onClick={() => setExpanded(false)}
              className="text-neutral-400 hover:text-neutral-600 flex-shrink-0"
              title="Collapse"
            >
              <ChevronUp className="w-4 h-4" />
            </button>
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-3">
            {/* Honeypot — hidden from humans, bots auto-fill */}
            <div className="absolute opacity-0 h-0 w-0 overflow-hidden" aria-hidden="true" tabIndex={-1}>
              <label htmlFor="website_hp">Website</label>
              <input
                id="website_hp"
                name="website"
                type="text"
                value={hpField}
                onChange={e => setHpField(e.target.value)}
                autoComplete="off"
              />
            </div>

            {/* Sender info (only for anonymous) */}
            {!isCustomer && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  type="text"
                  value={senderName}
                  onChange={e => setSenderName(e.target.value)}
                  placeholder="Your name *"
                  required
                  className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 px-3 py-2 text-sm"
                />
                <input
                  type="email"
                  value={senderEmail}
                  onChange={e => setSenderEmail(e.target.value)}
                  placeholder="Your email *"
                  required
                  className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 px-3 py-2 text-sm"
                />
                <input
                  type="tel"
                  value={senderPhone}
                  onChange={e => setSenderPhone(e.target.value)}
                  placeholder="Phone (optional)"
                  className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 px-3 py-2 text-sm"
                />
              </div>
            )}

            {/* Owner-request framing (D-1): asserted role + intent, paired
                server-side with contact-match credibility signals. */}
            {requestFields && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <select
                  value={requesterRole}
                  onChange={e => setRequesterRole(e.target.value as typeof requesterRole)}
                  className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 px-3 py-2 text-sm text-neutral-600"
                >
                  <option value="owner">I&apos;m the owner</option>
                  <option value="manager">I&apos;m a manager</option>
                  <option value="employee">I work there</option>
                  <option value="other">Other</option>
                </select>
                <select
                  value={requestIntent}
                  onChange={e => setRequestIntent(e.target.value as typeof requestIntent)}
                  className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 px-3 py-2 text-sm text-neutral-600"
                >
                  <option value="claim">I want to claim this page</option>
                  <option value="remove">Please take this page down</option>
                  <option value="question">I have a question</option>
                </select>
                <input
                  type="text"
                  value={senderSocial}
                  onChange={e => setSenderSocial(e.target.value)}
                  placeholder="Business social profile (optional — @handle or URL)"
                  className="sm:col-span-2 w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 px-3 py-2 text-sm"
                />
                <p className="sm:col-span-2 text-[10px] text-neutral-400">
                  To verify you represent the business, use an email, phone, or social profile that matches the details on the listing.
                </p>
              </div>
            )}

            {/* Topic dropdown — surface-context intents merged ahead of the
                merchant's FAQ categories */}
            {(sortedCategories.length > 0 || (intentOptions && intentOptions.length > 0)) && (
              <select
                value={selectedCategory}
                onChange={e => setSelectedCategory(e.target.value)}
                required
                className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 px-3 py-2 text-sm text-neutral-600"
              >
                <option value="">What is this about? *</option>
                {intentOptions && intentOptions.length > 0 && (
                  sortedCategories.length > 0 ? (
                    <optgroup label="Common topics">
                      {intentOptions.map((intent) => (
                        <option key={intent} value={`intent:${intent}`}>
                          {intent}
                        </option>
                      ))}
                    </optgroup>
                  ) : (
                    intentOptions.map((intent) => (
                      <option key={intent} value={`intent:${intent}`}>
                        {intent}
                      </option>
                    ))
                  )
                )}
                {sortedCategories.length > 0 && (
                  intentOptions && intentOptions.length > 0 ? (
                    <optgroup label={`More from ${tenantName || 'the store'}`}>
                      {sortedCategories.map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.name}
                        </option>
                      ))}
                    </optgroup>
                  ) : (
                    sortedCategories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))
                  )
                )}
              </select>
            )}

            <input
              type="text"
              value={subject}
              onChange={e => setSubject(e.target.value)}
              placeholder="Subject *"
              required
              className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 px-3 py-2 text-sm"
            />

            <textarea
              value={body}
              onChange={e => setBody(e.target.value)}
              placeholder={requestFields ? 'Anything else we should know? (optional)' : 'Describe your question or request...'}
              rows={3}
              className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 px-3 py-2 text-sm"
            />

            <AltchaWidget onVerify={setAltchaPayload} />

            {error && (
              <p className="text-xs text-red-600">{error}</p>
            )}

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setExpanded(false)}
                className="px-3 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700 text-sm text-neutral-600 hover:bg-neutral-50 transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || !subject.trim() || !selectedCategory || !altchaPayload || (!isCustomer && (!senderName.trim() || !senderEmail.trim()))}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-sm font-semibold text-white bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 disabled:opacity-50 transition-all"
              >
                {submitting ? 'Sending...' : `Send Inquiry${sourceLabel ? ` (${sourceLabel})` : ''}`}
              </button>
            </div>

            {isCustomer && (
              <p className="text-[10px] text-neutral-400 text-center">Submitted as authenticated customer</p>
            )}
          </form>
        </div>
      )}
    </div>
  );
}
