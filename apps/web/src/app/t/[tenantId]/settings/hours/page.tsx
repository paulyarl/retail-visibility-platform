"use client";

import React, { useState, use } from "react";
import { Button } from '@mantine/core';
import HoursEditor from "@/components/hours/HoursEditor";
import SpecialHoursCalendar from "@/components/hours/SpecialHoursCalendar";
import SyncStateBadge from "@/components/hours/SyncStateBadge";
import TimezonePicker from "@/components/hours/TimezonePicker";
import HoursPreview from "@/components/hours/HoursPreview";
import { useParams } from 'next/navigation';


// Force dynamic rendering to prevent prerendering issues
export const dynamic = 'force-dynamic';


export default function HoursSettingsPage({ params }: { params: Promise<{ tenantId: string }> }) {
  const { tenantId } = use(params);
  const [currentTimezone, setCurrentTimezone] = useState<string | undefined>();
  // Live draft state lifted from the editors so the preview reflects unsaved
  // edits instead of the API's cached status.
  const [draftPeriods, setDraftPeriods] = useState<any[] | null>(null);
  const [draftTimezone, setDraftTimezone] = useState<string | undefined>();
  const [draftSpecials, setDraftSpecials] = useState<any[] | null>(null);

  return (
    <div className="p-4 sm:p-8 max-w-7xl mx-auto text-tz-ink">
      {/* Page Header */}
      <div className="mb-6 pb-5 border-b-2 border-tz-ink">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-tz-ink tracking-tight mb-1.5">Business Hours</h1>
            <p className="text-sm text-tz-muted">Set your regular operating hours and manage special or holiday schedules.</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <a
              href={`/t/${tenantId}/onboarding`}
              className="h-9 inline-flex items-center px-3 text-xs font-medium rounded-none bg-tz-plate border border-tz-ink text-tz-ink hover:bg-tz-ink hover:text-tz-ink-soft active:translate-y-px focus-visible:outline-2 focus-visible:outline-tz-accent focus-visible:outline-offset-2 transition-colors"
              title="Edit Business Profile"
            >
              Business Profile
            </a>
            <SyncStateBadge tenantId={tenantId} />
          </div>
        </div>
      </div>

      {/* Timezone */}
      <TimezonePicker
        tenantId={tenantId}
        onTimezoneChange={setCurrentTimezone}
      />

      {/* Helpful Reminder */}
      <div className="border border-tz-rule-mid border-l-[3px] border-l-tz-ink bg-tz-paper px-4 py-3 rounded-none mb-6 text-sm text-tz-muted">
        Keep your hours up to date so customers see accurate information across your storefront and integrations.
      </div>

      {/* Two Column Layout: Editor + Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column: Editors (2/3 width) */}
        <div className="lg:col-span-2 space-y-6">
          {/* Regular Hours Card */}
          <div className="bg-tz-plate rounded-none border-2 border-tz-ink shadow-[4px_4px_0_var(--color-tz-offset)]">
            <div className="px-5 py-4 border-b border-tz-ink bg-tz-paper">
              <h2 className="text-lg font-bold text-tz-ink">Store Hours</h2>
              <p className="text-sm text-tz-muted mt-0.5">Set your weekly operating schedule</p>
            </div>
            <div className="p-5">
              <HoursEditor
                tenantId={tenantId}
                timezone={currentTimezone}
                specials={draftSpecials}
                onDraftChange={(p, tz) => { setDraftPeriods(p); setDraftTimezone(tz); }}
              />
            </div>
          </div>

          {/* Special / Holiday Hours Card */}
          <div className="bg-tz-plate rounded-none border-2 border-tz-ink shadow-[4px_4px_0_var(--color-tz-offset)]">
            <div className="px-5 py-4 border-b border-tz-ink bg-tz-paper">
              <h2 className="text-lg font-bold text-tz-ink">Special Hours</h2>
              <p className="text-sm text-tz-muted mt-0.5">Manage holiday and exception hours</p>
            </div>
            <div className="p-5">
              <SpecialHoursCalendar tenantId={tenantId} onOverridesChange={setDraftSpecials} />
            </div>
          </div>
        </div>

        {/* Right Column: Live Preview (1/3 width, sticky) */}
        <div className="lg:col-span-1">
          <HoursPreview
            tenantId={tenantId}
            timezone={draftTimezone || currentTimezone}
            periods={draftPeriods}
            specials={draftSpecials}
          />
        </div>
      </div>
    </div>
  );
}
