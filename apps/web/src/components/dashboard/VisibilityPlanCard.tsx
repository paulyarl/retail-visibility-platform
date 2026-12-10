"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { Loader2, ArrowRight } from "lucide-react";
import {
  visibilityPlanService,
  type VisibilityPlanData,
  type PlanOption,
} from "@/services/VisibilityPlanSingletonService";

interface VisibilityPlanCardProps {
  tenantId: string;
}

const PREFERENCE_LABEL: Record<string, string> = {
  preferred: 'preferred',
  acceptable: 'acceptable',
  avoid: 'avoid',
  neutral: '',
};

function OptionRow({ opt }: { opt: PlanOption }) {
  const pref = PREFERENCE_LABEL[opt.preference];
  return (
    <div className="flex items-center gap-2 text-xs min-w-0">
      <span className="text-gray-500 shrink-0">{opt.mode_label}</span>
      {opt.offer_name && (
        <span className="text-gray-700 dark:text-gray-300 truncate">
          {opt.offer_name}
          {opt.offer_price ? ` · ${opt.offer_price}` : ''}
        </span>
      )}
      {pref && <span className="text-gray-400 shrink-0">({pref})</span>}
      {opt.cta_label && opt.cta_href && (
        <Link
          href={opt.cta_href}
          className="ml-auto inline-flex items-center gap-0.5 text-indigo-600 hover:text-indigo-700 shrink-0"
        >
          {opt.cta_label}
          <ArrowRight className="w-3 h-3" />
        </Link>
      )}
    </div>
  );
}

/**
 * Visibility plan card — fit-gap layer of the visibility stack
 * (plan truth → live state strip → this). Recommendations come from the
 * published decision matrix ranked by declared mode preferences; goals are
 * merchant-declared requirements, never inferred.
 */
export default function VisibilityPlanCard({ tenantId }: VisibilityPlanCardProps) {
  const [plan, setPlan] = useState<VisibilityPlanData | null>(null);
  const [loading, setLoading] = useState(true);
  const [showDeclare, setShowDeclare] = useState(false);
  const [surfaceKey, setSurfaceKey] = useState("");
  const [title, setTitle] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    visibilityPlanService.getPlan(tenantId).then((result) => {
      setPlan(result);
      setLoading(false);
    });
  };

  useEffect(() => {
    if (!tenantId) return;
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenantId]);

  const goaledSurfaces = new Set(plan?.requirements.goals.map((g) => g.surface_key) ?? []);
  const declarable = (plan?.surfaces ?? []).filter((s) => !goaledSurfaces.has(s.key));

  const declare = async () => {
    if (!surfaceKey || saving) return;
    setSaving(true);
    setError(null);
    const res = await visibilityPlanService.declareGoal(tenantId, {
      surface_key: surfaceKey,
      title: title.trim() || undefined,
    });
    setSaving(false);
    if (res.success) {
      setShowDeclare(false);
      setSurfaceKey("");
      setTitle("");
      load();
    } else {
      setError(res.issues?.join("; ") ?? res.error ?? "Could not save goal");
    }
  };

  if (loading) {
    return (
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium text-gray-500">Visibility plan</CardTitle>
        </CardHeader>
        <CardContent>
          <Loader2 className="w-4 h-4 text-gray-300 animate-spin" />
        </CardContent>
      </Card>
    );
  }

  if (!plan) return null;

  return (
    <Card>
      <CardHeader className="pb-2 flex flex-row items-center justify-between">
        <CardTitle className="text-sm font-medium text-gray-500">Visibility plan</CardTitle>
        <div className="flex items-center gap-3">
          <Link href={`/t/${tenantId}/settings/visibility-plan`} className="text-xs text-gray-400 hover:text-gray-600">
            Manage
          </Link>
          {declarable.length > 0 && (
            <button
              type="button"
              onClick={() => setShowDeclare((v) => !v)}
              className="text-xs text-indigo-600 hover:text-indigo-700"
            >
              {showDeclare ? 'Cancel' : 'Add goal'}
            </button>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {plan.recommendations.length === 0 && !showDeclare && (
          <p className="text-xs text-gray-400">
            No visibility goals declared yet — tell us what matters and we&apos;ll map the options.
          </p>
        )}

        {plan.recommendations.map((rec) => (
          <div key={rec.goal_id} className="space-y-1">
            <div className="flex items-baseline gap-2">
              <span className="text-xs font-medium text-gray-700 dark:text-gray-300">
                {rec.surface_label}
              </span>
              {rec.current_state && (
                <span className="text-xs text-gray-400 truncate">{rec.current_state.detail}</span>
              )}
            </div>
            {rec.goal_title && (
              <p className="text-xs text-gray-400">{rec.goal_title}</p>
            )}
            <div className="space-y-0.5 pl-2 border-l border-gray-100 dark:border-gray-800">
              {rec.options.length === 0 && (
                <p className="text-xs text-gray-400">No compatible offers published yet.</p>
              )}
              {rec.options.slice(0, 3).map((opt, i) => (
                <OptionRow key={`${opt.mode_key}-${i}`} opt={opt} />
              ))}
            </div>
          </div>
        ))}

        {plan.artifacts.length > 0 && (
          <div className="pt-1 border-t border-gray-100 dark:border-gray-800">
            <p className="text-xs font-medium text-gray-500 pt-2">Delivered work</p>
            <div className="space-y-0.5">
              {plan.artifacts.slice(0, 3).map((a) => (
                <p key={a.id} className="text-xs text-gray-400 truncate">
                  {a.file_name}
                  {a.delivered_at ? ` · ${new Date(a.delivered_at).toLocaleDateString()}` : ''}
                </p>
              ))}
            </div>
          </div>
        )}

        {showDeclare && declarable.length > 0 && (
          <div className="space-y-2 pt-1">
            <select
              value={surfaceKey}
              onChange={(e) => setSurfaceKey(e.target.value)}
              className="w-full text-xs border border-gray-200 dark:border-gray-700 rounded px-2 py-1.5 bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-300"
            >
              <option value="">What do you want to improve?</option>
              {declarable.map((s) => (
                <option key={s.key} value={s.key}>{s.label}</option>
              ))}
            </select>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Optional note (e.g. launching a second location)"
              className="w-full text-xs border border-gray-200 dark:border-gray-700 rounded px-2 py-1.5 bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-300"
            />
            {error && <p className="text-xs text-rose-600">{error}</p>}
            <button
              type="button"
              onClick={declare}
              disabled={!surfaceKey || saving}
              className="text-xs font-medium text-indigo-600 hover:text-indigo-700 disabled:opacity-40"
            >
              {saving ? 'Saving…' : 'Declare goal'}
            </button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
