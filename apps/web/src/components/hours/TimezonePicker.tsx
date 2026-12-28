"use client";

import React, { useEffect, useState, useRef } from "react";
import { tenantManagementService } from "@/services/TenantManagementService";



export default function TimezonePicker({ tenantId, onTimezoneChange }: { tenantId: string; onTimezoneChange?: (timezone: string) => void }) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [timezone, setTimezone] = useState<string>("");
  const [existingHours, setExistingHours] = useState<any>(null);
  const [existingPeriods, setExistingPeriods] = useState<any[] | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    const load = async () => {
      try {
        setLoading(true);
        const [hoursData, profile] = await Promise.all([
          tenantManagementService.getBusinessHours(tenantId),
          tenantManagementService.getCurrentTenantProfile(tenantId),
        ]);
        if (!mountedRef.current) return;
        const tz =
          hoursData?.timezone ||
          profile?.hours?.timezone ||
          Intl.DateTimeFormat().resolvedOptions().timeZone ||
          "UTC";
        setTimezone(tz);
        onTimezoneChange?.(tz);
        setExistingPeriods(Array.isArray(hoursData?.periods) ? hoursData.periods : []);
        // Store existing hours without timezone (timezone is managed separately)
        const { timezone: _, ...hoursWithoutTimezone } = profile?.hours || {};
        setExistingHours(hoursWithoutTimezone);
      } catch (e) {
        if (mountedRef.current) {
          setTimezone(Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");
          setExistingHours({});
          setExistingPeriods([]);
        }
      } finally {
        if (mountedRef.current) {
          setLoading(false);
        }
      }
    };
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenantId]);

  const save = async () => {
    try {
      setSaving(true);
      setError(null);
      if (existingPeriods !== null) {
        await tenantManagementService.updateBusinessHours(tenantId, {
          timezone,
          periods: existingPeriods,
        });
      }
      await tenantManagementService.updateTimezone(tenantId, timezone, existingHours);
      // Notify parent of timezone change
      onTimezoneChange?.(timezone);
    } catch (e) {
      setError("Failed to save timezone");
    } finally {
      setSaving(false);
    }
  };

  const tzOptions: string[] = [
    "UTC",
    "America/New_York",
    "America/Chicago",
    "America/Denver",
    "America/Los_Angeles",
    "America/Phoenix",
    "America/Anchorage",
    "Pacific/Honolulu",
    "Europe/London",
    "Europe/Paris",
    "Europe/Berlin",
    "Europe/Madrid",
    "Asia/Tokyo",
    "Asia/Hong_Kong",
    "Asia/Singapore",
    "Australia/Sydney",
  ];

  const selectOptions =
    timezone && !tzOptions.includes(timezone) ? [timezone, ...tzOptions] : tzOptions;

  return (
    <div className="bg-tz-plate rounded-none border border-tz-rule-mid mb-6">
      <div className="px-5 py-3 border-b border-tz-rule-mid bg-tz-paper flex items-center justify-between">
        <h2 className="text-sm font-semibold text-tz-ink">Timezone</h2>
        {loading ? (
          <span className="text-xs text-tz-muted">Loading…</span>
        ) : error ? (
          <span className="text-xs font-medium text-tz-accent">{error}</span>
        ) : null}
      </div>
      <div className="p-5 flex flex-col sm:flex-row gap-3 sm:items-center">
        <label htmlFor="store-timezone" className="text-sm text-tz-muted shrink-0">Store Timezone</label>
        <select
          id="store-timezone"
          value={timezone}
          onChange={(e) => setTimezone(e.target.value)}
          disabled={loading}
          className="h-9 border border-tz-rule-strong rounded-none px-2.5 font-mono text-sm bg-tz-plate text-tz-ink w-full sm:max-w-xs hover:border-tz-ink focus:outline-none focus-visible:outline-2 focus-visible:outline-tz-accent disabled:opacity-60 cursor-pointer"
        >
          {!timezone && <option value="">Loading…</option>}
          {selectOptions.map((tz) => (
            <option key={tz} value={tz}>{tz}</option>
          ))}
        </select>
        <button
          type="button"
          onClick={save}
          disabled={saving || loading}
          className="h-9 px-4 text-sm font-medium rounded-none bg-tz-ink text-tz-ink-soft hover:bg-tz-accent active:translate-y-px disabled:opacity-50 transition-colors cursor-pointer shrink-0"
        >
          {saving ? "Saving…" : "Save"}
        </button>
      </div>
      <div className="px-5 pb-4 text-xs text-tz-muted">
        Used to calculate open/closed status on your storefront.
      </div>
    </div>
  );
}
