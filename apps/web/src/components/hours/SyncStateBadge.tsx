"use client";
import React, { useEffect, useState, useRef } from "react";
import { tenantManagementService } from "@/services/TenantManagementService";
import { clientLogger } from '@/lib/client-logger';



export default function SyncStateBadge({ tenantId }: { tenantId: string }) {
  const [status, setStatus] = useState<{ in_sync: boolean; last_synced_at?: string; attempts?: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const mountedRef = useRef(true);

  const load = async () => {
    try {
      const data = await tenantManagementService.getGBPHoursStatus(tenantId);
      if (mountedRef.current) {
        setStatus(data || null);
      }
    } catch (error) {
      clientLogger.error('Failed to load GBP hours status:', { detail: error });
    }
  };

  useEffect(() => {
    mountedRef.current = true;
    load();
    return () => {
      mountedRef.current = false;
    };
  }, [tenantId]);

  const mirrorNow = async () => {
    setBusy(true);
    const prevLast = status?.last_synced_at;
    const prevAttempts = status?.attempts || 0;
    try {
      await tenantManagementService.triggerGBPHoursMirror(tenantId);
    } catch (error) {
      clientLogger.error('Failed to trigger GBP hours mirroring:', { detail: error });
    }

    // Poll for a short window to reflect runner update
    const start = Date.now();
    const poll = async (): Promise<void> => {
      if (!mountedRef.current) return; // Stop if unmounted
      
      await load();
      
      if (!mountedRef.current) return; // Check again after async
      
      const currentStatus = status;
      const changed = (currentStatus?.last_synced_at && currentStatus.last_synced_at !== prevLast) || ((currentStatus?.attempts || 0) > prevAttempts);
      if (changed) {
        setBusy(false);
        return;
      }
      if (Date.now() - start > 6000) { // stop after 6s
        setBusy(false);
        return;
      }
      setTimeout(poll, 800);
    };
    setTimeout(poll, 800);
  };

  const cls = status?.in_sync
    ? "bg-tz-paper border-tz-ink text-tz-ink"
    : "bg-tz-accent-soft border-tz-accent text-tz-accent";
  const label = status?.in_sync ? "In Sync" : "Out of Sync";

  return (
    <div className="flex flex-wrap items-center gap-3">
      <span className={`h-9 inline-flex items-center px-2.5 rounded-none border text-xs font-medium ${cls}`}>{label}</span>
      <button
        type="button"
        disabled={busy}
        onClick={mirrorNow}
        className="text-xs font-medium text-tz-ink underline underline-offset-4 decoration-tz-ink hover:text-tz-accent hover:decoration-tz-accent active:opacity-75 disabled:text-tz-faint disabled:decoration-tz-rule-mid cursor-pointer"
      >
        {busy ? "Mirroring..." : "Mirror Now"}
      </button>
      {status?.last_synced_at && (
        <span className="text-xs text-tz-muted">
          Last: <span className="font-mono tabular-nums">{new Date(status.last_synced_at).toLocaleString()}</span>
        </span>
      )}
    </div>
  );
}
