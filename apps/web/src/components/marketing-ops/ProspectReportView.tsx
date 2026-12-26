/**
 * ProspectReportView — the shared owner-facing report renderer.
 *
 * Pure render of the ProspectReport DTO (§6 structure): header → short
 * version → chapters → locked teasers → "how this report was made" → CTA.
 * Used identically by the operator panel preview (recipient view) and the
 * public /prospect-report/[token] page — the operator always sees exactly
 * what the recipient will see for the current selection.
 *
 * Owner-safety: the DTO is safe-by-construction (deterministic transform),
 * so this component renders what it's given — no internal-field guards are
 * needed here; they're enforced upstream in ProspectReportService.
 *
 * Spec: docs/LocalBiz/WEBSITE_GAP_OWNER_REPORT_SPEC.md §6
 */

import {
  AlertTriangle,
  CheckCircle2,
  Globe,
  Lock,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import { usePlatformSettings } from '@/contexts/PlatformSettingsContext';
import type {
  ProspectReport,
  ProspectReportChapter,
} from '@/services/ProspectReportPublicService';

/**
 * Chapter body — every registered chapter renders this same shape (verdict /
 * already working / costing customers / expectations / competitive frame /
 * fix); only the title and content differ by contributing sibling.
 */
function ReportChapter({ chapter }: { chapter: ProspectReportChapter }) {
  const now = chapter.costing_customers.filter((i) => i.tier === 'now');
  const worthFixing = chapter.costing_customers.filter((i) => i.tier === 'worth_fixing');
  const category = chapter.category ?? 'your category';

  return (
    <section className="space-y-4" data-chapter={chapter.chapter_id}>
      <h2 className="text-base font-semibold text-gray-900 dark:text-white border-b border-gray-200 dark:border-neutral-700 pb-2">
        {chapter.title}
      </h2>

      {/* Verdict */}
      <p className="text-sm text-gray-800 dark:text-gray-200 leading-relaxed">
        {chapter.verdict}
      </p>

      {/* Already working — leads with what's right before what's wrong (§3.3) */}
      {chapter.already_working.length > 0 && (
        <div className="rounded-lg border border-emerald-200 dark:border-emerald-800/50 bg-emerald-50/60 dark:bg-emerald-900/10 p-3.5">
          <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-300 mb-2 flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5" />
            Already working
          </p>
          <ul className="space-y-1.5">
            {chapter.already_working.map((line, i) => (
              <li key={i} className="text-xs text-emerald-900 dark:text-emerald-200 flex gap-1.5">
                <span className="text-emerald-500 shrink-0">•</span>
                <span>{line}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* What's costing you customers */}
      {(now.length > 0 || worthFixing.length > 0) && (
        <div className="space-y-3">
          <p className="text-xs font-semibold text-gray-900 dark:text-gray-100 flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
            What's costing you customers
          </p>
          {now.length > 0 && (
            <div className="space-y-2">
              <p className="text-[11px] font-medium uppercase tracking-wide text-amber-700 dark:text-amber-400">
                Costing you customers now
              </p>
              {now.map((issue, i) => (
                <IssueCard key={i} issue={issue} urgent />
              ))}
            </div>
          )}
          {worthFixing.length > 0 && (
            <div className="space-y-2">
              <p className="text-[11px] font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">
                Worth fixing
              </p>
              {worthFixing.map((issue, i) => (
                <IssueCard key={i} issue={issue} />
              ))}
            </div>
          )}
        </div>
      )}

      {/* Unmet category expectations (§3.3 unmet rows) */}
      {chapter.expectations.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-semibold text-gray-900 dark:text-gray-100">
            What {category.toLowerCase()} customers expect
          </p>
          {chapter.expectations.map((gap, i) => (
            <div
              key={i}
              className="rounded-lg border border-gray-200 dark:border-neutral-700 p-3 space-y-1"
            >
              <p className="text-xs font-medium text-gray-900 dark:text-gray-100">
                {gap.field} — customers expect {gap.expected_text}; your site shows {gap.actual_text}.
              </p>
              {gap.note && (
                <p className="text-[11px] text-gray-600 dark:text-gray-400">{gap.note}</p>
              )}
            </div>
          ))}
        </div>
      )}

      {/* What leading businesses do */}
      {chapter.competitive_frame.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-gray-900 dark:text-gray-100">
            What leading {category.toLowerCase()} businesses do
          </p>
          <ul className="space-y-1">
            {chapter.competitive_frame.map((line, i) => (
              <li key={i} className="text-xs text-gray-700 dark:text-gray-300 flex gap-1.5">
                <span className="text-sky-500 shrink-0">•</span>
                <span>{line}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* The fix — delivery-mode reframe (§4); the noun is always the new site */}
      <div className="rounded-lg border border-sky-200 dark:border-sky-800/50 bg-sky-50/50 dark:bg-sky-950/10 p-3.5 space-y-2">
        <p className="text-xs font-semibold text-sky-800 dark:text-sky-300 flex items-center gap-1.5">
          <Wrench className="w-3.5 h-3.5" />
          The fix
        </p>
        <p className="text-sm text-sky-900 dark:text-sky-200">{chapter.fix.headline}</p>
        {chapter.fix.scope_notes && (
          <p className="text-xs text-gray-700 dark:text-gray-300">{chapter.fix.scope_notes}</p>
        )}
        {chapter.fix.page_plan && chapter.fix.page_plan.length > 0 && (
          <div>
            <p className="text-[11px] font-medium text-sky-700 dark:text-sky-400 mb-1">
              What the new site includes
            </p>
            <ul className="space-y-1">
              {chapter.fix.page_plan.map((page, i) => (
                <li key={i} className="text-xs text-gray-700 dark:text-gray-300 flex gap-1.5">
                  <span className="text-sky-500 shrink-0">•</span>
                  <span>{page}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}

function IssueCard({
  issue,
  urgent,
}: {
  issue: ProspectReportChapter['costing_customers'][number];
  urgent?: boolean;
}) {
  return (
    <div
      className={`rounded-lg border p-3 space-y-1 ${
        urgent
          ? 'border-amber-200 dark:border-amber-800/50 bg-amber-50/50 dark:bg-amber-900/10'
          : 'border-gray-200 dark:border-neutral-700'
      }`}
    >
      <p className="text-xs font-medium text-gray-900 dark:text-gray-100">{issue.headline}</p>
      {issue.cost && (
        <p className="text-xs text-gray-700 dark:text-gray-300">
          <span className="font-medium">What it costs you: </span>
          {issue.cost}
        </p>
      )}
      {issue.evidence && (
        <p className="text-[11px] text-gray-500 dark:text-gray-400">
          <span className="font-medium">Where we saw it: </span>
          {issue.evidence}
        </p>
      )}
    </div>
  );
}

export default function ProspectReportView({ report }: { report: ProspectReport }) {
  const { settings: platform } = usePlatformSettings();
  const prepared = new Date(report.prepared_at).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  return (
    <div className="mx-auto max-w-2xl space-y-6 p-6 bg-white dark:bg-neutral-900 text-left">
      {/* Header — platform masthead first (mirrors the PDF receipt/report
          header: logo + platform name left, document title right), then the
          business identity block */}
      <header className="border-b border-gray-200 dark:border-neutral-700 pb-4">
        <div className="flex items-center justify-between gap-3 pb-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {platform?.logoUrl && (
              <img
                src={platform.logoUrl}
                alt={platform.platformName || 'Platform logo'}
                className="h-7 w-auto max-w-[140px] object-contain"
              />
            )}
            <span
              className="text-base font-bold text-gray-900 dark:text-white truncate"
              style={platform?.primaryColor ? { color: platform.primaryColor } : undefined}
            >
              {platform?.platformName || 'VisibleShelf'}
            </span>
          </div>
          <p className="text-[11px] font-medium uppercase tracking-wide text-sky-600 dark:text-sky-400 flex items-center gap-1.5 shrink-0">
            <Globe className="w-3.5 h-3.5" />
            Business Visibility Report
          </p>
        </div>
        <h1 className="text-xl font-bold text-gray-900 dark:text-white">
          {report.business_name}
        </h1>
        <p className="text-xs text-gray-500 dark:text-gray-400">
          Prepared {prepared}
          {report.website_url ? ` · ${report.website_url}` : ''}
        </p>
      </header>

      {/* The short version */}
      {(report.short_version.lead || report.short_version.bullets.length > 0) && (
        <section className="space-y-2">
          <h2 className="text-base font-semibold text-gray-900 dark:text-white">
            The short version
          </h2>
          {report.short_version.lead && (
            <p className="text-sm text-gray-800 dark:text-gray-200 leading-relaxed">
              {report.short_version.lead}
            </p>
          )}
          {report.short_version.bullets.length > 0 && (
            <ul className="space-y-1">
              {report.short_version.bullets.map((b, i) => (
                <li key={i} className="text-sm text-gray-700 dark:text-gray-300 flex gap-1.5">
                  <span className="text-sky-500 shrink-0">•</span>
                  <span>{b}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {/* Chapters — all registered builders emit the same chapter shape */}
      {report.chapters.map((chapter) => (
        <ReportChapter key={chapter.chapter_id} chapter={chapter} />
      ))}

      {/* Locked chapters — teaser cards; the upsell surface (§5.1a). The
          unlock verb follows the report's funnel polarity: tenant subjects
          upgrade, unclaimed prospects claim, else talk to us. */}
      {report.locked_chapters.length > 0 && (
        <section className="space-y-2">
          {report.locked_chapters.map((locked) => (
            <div
              key={locked.chapter_id}
              className="rounded-lg border border-dashed border-gray-300 dark:border-neutral-600 bg-gray-50/60 dark:bg-neutral-800/40 p-4 flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-2.5">
                <Lock className="w-4 h-4 text-gray-400 shrink-0" />
                <div>
                  <p className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                    {locked.teaser}
                  </p>
                  <p className="text-[11px] text-gray-500 dark:text-gray-400">
                    Part of the full assessment — unlock to read this chapter.
                  </p>
                </div>
              </div>
              {report.cta.url && (
                <a
                  href={report.cta.url}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-white bg-sky-600 hover:bg-sky-700 rounded-md shrink-0"
                >
                  {report.cta.kind === 'claim' ? 'Claim to unlock' : report.cta.kind === 'upgrade' ? 'Upgrade to unlock' : 'Unlock'}
                </a>
              )}
            </div>
          ))}
        </section>
      )}

      {/* Problems annex (§2) — the audit's outreach problem→solution pairs
          in owner-facing framing: one spoken line (the hook) + the fix.
          Read as the closing pitch before the honesty footer + CTA. */}
      {report.problems.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-base font-semibold text-gray-900 dark:text-white">
            What this means for you
          </h2>
          {report.problems.map((p, i) => (
            <div
              key={i}
              className="rounded-lg border border-gray-200 dark:border-neutral-700 p-3.5 space-y-1.5"
            >
              {p.line && (
                <p className="text-sm italic text-gray-800 dark:text-gray-200 leading-relaxed">
                  &ldquo;{p.line}&rdquo;
                </p>
              )}
              {p.problem && p.problem !== p.line && (
                <p className="text-xs font-medium text-gray-900 dark:text-gray-100">
                  {p.problem}
                </p>
              )}
              {p.solution && (
                <p className="text-xs text-gray-700 dark:text-gray-300">
                  <span className="font-medium">How we&apos;d fix it: </span>
                  {p.solution}
                </p>
              )}
              {p.evidence && (
                <p className="text-[11px] text-gray-500 dark:text-gray-400">
                  <span className="font-medium">What we saw: </span>
                  {p.evidence}
                </p>
              )}
            </div>
          ))}
        </section>
      )}

      {/* Benefits annex (§2) — the upside counterpart to the problems
          annex: the audit/briefing's owner-speakable benefit lines for
          the recommended work, closing the pitch on what the owner gets
          back. */}
      {report.benefits.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-base font-semibold text-gray-900 dark:text-white">
            What the fix gets you
          </h2>
          <ul className="space-y-1.5">
            {report.benefits.map((b, i) => (
              <li key={i} className="text-sm text-gray-700 dark:text-gray-300 flex gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                <span>{b}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* How this report was made — the honesty footer (§6.5) */}
      {(report.data_quality.verified.length > 0 ||
        report.data_quality.couldnt_check.length > 0 ||
        report.data_quality.limitations.length > 0) && (
        <section className="rounded-lg border border-gray-200 dark:border-neutral-700 p-4 space-y-3">
          <p className="text-xs font-semibold text-gray-900 dark:text-gray-100 flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
            How this report was made
          </p>
          {report.data_quality.verified.length > 0 && (
            <div>
              <p className="text-[11px] font-medium text-gray-600 dark:text-gray-400 mb-1">
                What we verified
              </p>
              <ul className="space-y-1">
                {report.data_quality.verified.map((line, i) => (
                  <li key={i} className="text-[11px] text-gray-600 dark:text-gray-400 flex gap-1.5">
                    <span className="text-emerald-500 shrink-0">✓</span>
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {report.data_quality.couldnt_check.length > 0 && (
            <div>
              <p className="text-[11px] font-medium text-gray-600 dark:text-gray-400 mb-1">
                What we couldn't check
              </p>
              <ul className="space-y-1">
                {report.data_quality.couldnt_check.map((line, i) => (
                  <li key={i} className="text-[11px] text-gray-600 dark:text-gray-400 flex gap-1.5">
                    <span className="text-gray-400 shrink-0">–</span>
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {report.data_quality.limitations.length > 0 && (
            <div>
              {report.data_quality.limitations.map((line, i) => (
                <p key={i} className="text-[11px] italic text-gray-500 dark:text-gray-500">
                  {line}
                </p>
              ))}
            </div>
          )}
        </section>
      )}

      {/* About this report — the authority disclaimer, same text as the
          seed report's card (mirrors PDF §15): internal judgment,
          our-offerings bias, no external authority. */}
      <section className="rounded-lg border border-gray-200 dark:border-neutral-700 p-4 space-y-1.5">
        <p className="text-xs font-semibold text-gray-900 dark:text-gray-100">
          About this report
        </p>
        <p className="text-[11px] text-gray-500 dark:text-gray-500">
          This report was assembled by {platform?.platformName || 'VisibleShelf'} from
          public sources checked on the generation date. Three honest things to know
          about it:
        </p>
        {[
          "It is our judgment — the verdicts, the costing reads, and the recommendations weigh evidence on our platform's terms. They reflect no external standard.",
          `It favors what we sell — the recommendations point at ${platform?.platformName || 'VisibleShelf'} offerings: our products, services, tiers, and capabilities. They are our pitch, not independent advice.`,
          'It carries no external authority — nothing here is a rating, certification, accreditation, or endorsement by Google, any directory, or any other authority.',
        ].map((point) => (
          <p key={point} className="text-[11px] text-gray-500 dark:text-gray-500">
            • {point}
          </p>
        ))}
      </section>

      {/* Footer CTA (§6.6) */}
      <footer className="border-t border-gray-200 dark:border-neutral-700 pt-4">
        {report.cta.url ? (
          <a
            href={report.cta.url}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-sky-600 hover:bg-sky-700 rounded-lg shadow-sm"
          >
            {report.cta.label}
          </a>
        ) : (
          <p className="text-sm text-gray-700 dark:text-gray-300">{report.cta.label}</p>
        )}
        {/* Direct-path hint — the report is request-driven, not seed-driven:
            non-tenant subjects can always enter via direct signup even when
            claim isn't the resolved door (three ways in — same account). */}
        {report.cta.kind !== 'upgrade' && (
          <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">
            Or{' '}
            <a
              href="/auth/signup?utm_content=prospect_report"
              className="font-medium text-sky-700 dark:text-sky-400 hover:underline"
            >
              sign up directly
            </a>
            {report.cta.kind === 'claim'
              ? ' — if your listing is already seeded, the wizard still finds it inside'
              : ''}
          </p>
        )}
        {/* Platform attribution — mirrors the PDF footer line */}
        <p className="mt-3 text-[11px] text-gray-400 dark:text-gray-500">
          {platform?.platformName || 'VisibleShelf'} — Business Visibility Report
          {platform?.contactWebsite ? ` · ${platform.contactWebsite}` : ''}
          {platform?.contactEmail ? ` · ${platform.contactEmail}` : ''}
        </p>
      </footer>
    </div>
  );
}
