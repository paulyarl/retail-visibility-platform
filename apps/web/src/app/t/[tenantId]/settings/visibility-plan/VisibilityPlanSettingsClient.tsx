"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { Loader2, ArrowLeft, Plus, Archive } from "lucide-react";
import {
  visibilityPlanService,
  type VisibilityPlanData,
  type GoalStatus,
  type ModeStrength,
  type SurfaceGoal,
} from "@/services/VisibilityPlanSingletonService";

interface Props {
  tenantId: string;
}

const GOAL_STATUSES: GoalStatus[] = ["declared", "in_progress", "satisfied", "waived"];
const STRENGTHS: ModeStrength[] = ["preferred", "acceptable", "avoid"];
const CONSTRAINT_LABELS: Record<string, string> = {
  existing_website: "Existing website",
  pos_system: "POS system",
  budget_posture: "Budget posture",
  subscription_aversion: "Subscription aversion",
  other: "Other",
};

const inputCls =
  "text-xs border border-gray-200 dark:border-gray-700 rounded px-2 py-1.5 bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-300";
const btnCls =
  "text-xs font-medium text-indigo-600 hover:text-indigo-700 disabled:opacity-40 inline-flex items-center gap-1";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium text-gray-500">{title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">{children}</CardContent>
    </Card>
  );
}

export default function VisibilityPlanSettingsClient({ tenantId }: Props) {
  const [plan, setPlan] = useState<VisibilityPlanData | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // declare-goal form
  const [goalSurface, setGoalSurface] = useState("");
  const [goalTitle, setGoalTitle] = useState("");
  // constraint form
  const [cKey, setCKey] = useState("");
  const [cValue, setCValue] = useState("");
  const [cNote, setCNote] = useState("");
  // mode-pref form
  const [pSurface, setPSurface] = useState("");
  const [pMode, setPMode] = useState("");
  const [pStrength, setPStrength] = useState<ModeStrength>("preferred");
  // milestone form (per expanded goal)
  const [msGoal, setMsGoal] = useState<string | null>(null);
  const [msTitle, setMsTitle] = useState("");

  const load = () => {
    visibilityPlanService.getPlan(tenantId).then((p) => {
      setPlan(p);
      setLoading(false);
    });
  };

  useEffect(() => {
    if (!tenantId) return;
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenantId]);

  const run = async (fn: () => Promise<{ success: boolean; issues?: string[]; error?: string }>) => {
    setBusy(true);
    setError(null);
    const res = await fn();
    setBusy(false);
    if (!res.success) {
      setError(res.issues?.join("; ") ?? res.error ?? "Save failed");
      return false;
    }
    load();
    return true;
  };

  if (loading) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="w-5 h-5 text-gray-300 animate-spin" />
      </div>
    );
  }
  if (!plan) {
    return <p className="text-sm text-gray-500 py-8">Visibility plan unavailable.</p>;
  }

  const { requirements: reqs, surfaces, modes, constraint_keys } = plan;
  const goaledSurfaces = new Set(reqs.goals.map((g) => g.surface_key));
  const surfaceLabel = (key: string | null) =>
    key ? surfaces.find((s) => s.key === key)?.label ?? key : "All surfaces";
  const modeLabel = (key: string) => modes.find((m) => m.key === key)?.label ?? key;

  return (
    <div className="max-w-3xl mx-auto px-4 py-6 space-y-4">
      <div className="flex items-center gap-2">
        <Link href={`/t/${tenantId}/settings/plan-summary`} className="text-gray-400 hover:text-gray-600">
          <ArrowLeft className="w-4 h-4" />
        </Link>
        <div>
          <h1 className="text-lg font-semibold text-gray-900 dark:text-gray-100">Visibility plan</h1>
          <p className="text-xs text-gray-500">
            What you want, what bounds you, and how you prefer to pay — used to rank your options.
          </p>
        </div>
      </div>

      {error && <p className="text-xs text-rose-600">{error}</p>}

      {/* Goals */}
      <Section title="Visibility goals">
        {reqs.goals.length === 0 && <p className="text-xs text-gray-400">No goals declared yet.</p>}
        {reqs.goals.map((g) => (
          <GoalRow
            key={g.id}
            goal={g}
            surfaceLabel={surfaceLabel(g.surface_key)}
            busy={busy}
            msOpen={msGoal === g.id}
            msTitle={msTitle}
            setMsTitle={setMsTitle}
            setMsGoal={setMsGoal}
            onStatus={(status) => run(() => visibilityPlanService.updateGoal(tenantId, g.id, { status }))}
            onArchive={() => run(() => visibilityPlanService.archiveGoal(tenantId, g.id))}
            onAddMilestone={() =>
              run(async () => {
                const res = await visibilityPlanService.addMilestone(tenantId, g.id, { title: msTitle.trim() });
                if (res.success) setMsTitle("");
                return res;
              }).then((ok) => {
                if (ok) setMsGoal(null);
                return { success: ok };
              })
            }
            onMilestoneStatus={(mid, status) =>
              run(() => visibilityPlanService.updateMilestone(tenantId, g.id, mid, { status }))
            }
          />
        ))}
        <div className="flex gap-2 pt-1">
          <select value={goalSurface} onChange={(e) => setGoalSurface(e.target.value)} className={`${inputCls} flex-1`}>
            <option value="">Add a goal…</option>
            {surfaces.filter((s) => !goaledSurfaces.has(s.key)).map((s) => (
              <option key={s.key} value={s.key}>{s.label}</option>
            ))}
          </select>
          <input
            value={goalTitle}
            onChange={(e) => setGoalTitle(e.target.value)}
            placeholder="Note (optional)"
            className={`${inputCls} flex-1`}
          />
          <button
            type="button"
            disabled={!goalSurface || busy}
            className={btnCls}
            onClick={() =>
              run(() => visibilityPlanService.declareGoal(tenantId, { surface_key: goalSurface, title: goalTitle.trim() || undefined }))
                .then((ok) => {
                  if (ok) { setGoalSurface(""); setGoalTitle(""); }
                })
            }
          >
            <Plus className="w-3 h-3" /> Add
          </button>
        </div>
      </Section>

      {/* Constraints */}
      <Section title="Constraints">
        <p className="text-xs text-gray-400">
          Facts that bound your options — existing website, POS system, budget, subscription aversion.
        </p>
        {reqs.constraints.map((c) => (
          <div key={c.id} className="flex items-center gap-2 text-xs">
            <span className="text-gray-500">{CONSTRAINT_LABELS[c.constraint_key] ?? c.constraint_key}</span>
            {c.constraint_value && <span className="text-gray-700 dark:text-gray-300">{c.constraint_value}</span>}
            {c.note && <span className="text-gray-400 truncate">— {c.note}</span>}
            <button
              type="button"
              className="ml-auto text-gray-300 hover:text-rose-500"
              onClick={() => run(() => visibilityPlanService.archiveConstraint(tenantId, c.id))}
              aria-label="Remove constraint"
            >
              <Archive className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
        <div className="flex flex-wrap gap-2 pt-1">
          <select value={cKey} onChange={(e) => setCKey(e.target.value)} className={inputCls}>
            <option value="">Constraint…</option>
            {constraint_keys.map((k) => (
              <option key={k} value={k}>{CONSTRAINT_LABELS[k] ?? k}</option>
            ))}
          </select>
          <input value={cValue} onChange={(e) => setCValue(e.target.value)} placeholder="Value (e.g. square)" className={`${inputCls} w-32`} />
          <input value={cNote} onChange={(e) => setCNote(e.target.value)} placeholder="Note" className={`${inputCls} flex-1 min-w-32`} />
          <button
            type="button"
            disabled={!cKey || busy}
            className={btnCls}
            onClick={() =>
              run(() => visibilityPlanService.createConstraint(tenantId, {
                constraint_key: cKey,
                constraint_value: cValue.trim() || undefined,
                note: cNote.trim() || undefined,
              })).then((ok) => {
                if (ok) { setCKey(""); setCValue(""); setCNote(""); }
              })
            }
          >
            <Plus className="w-3 h-3" /> Add
          </button>
        </div>
      </Section>

      {/* Mode preferences */}
      <Section title="Buying preferences">
        <p className="text-xs text-gray-400">
          How you prefer to pay for visibility — free, one-time, subscription, or assisted.
        </p>
        {reqs.mode_preferences.map((p) => (
          <div key={p.id} className="flex items-center gap-2 text-xs">
            <span className="text-gray-500">{surfaceLabel(p.surface_key)}</span>
            <span className="text-gray-400">→</span>
            <span className="text-gray-700 dark:text-gray-300">{modeLabel(p.mode_key)}</span>
            <span className="text-gray-400">({p.strength})</span>
            <button
              type="button"
              className="ml-auto text-gray-300 hover:text-rose-500"
              onClick={() => run(() => visibilityPlanService.archiveModePreference(tenantId, p.id))}
              aria-label="Remove preference"
            >
              <Archive className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
        <div className="flex flex-wrap gap-2 pt-1">
          <select value={pSurface} onChange={(e) => setPSurface(e.target.value)} className={inputCls}>
            <option value="">All surfaces</option>
            {surfaces.map((s) => (
              <option key={s.key} value={s.key}>{s.label}</option>
            ))}
          </select>
          <select value={pMode} onChange={(e) => setPMode(e.target.value)} className={inputCls}>
            <option value="">Mode…</option>
            {modes.map((m) => (
              <option key={m.key} value={m.key}>{m.label}</option>
            ))}
          </select>
          <select value={pStrength} onChange={(e) => setPStrength(e.target.value as ModeStrength)} className={inputCls}>
            {STRENGTHS.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          <button
            type="button"
            disabled={!pMode || busy}
            className={btnCls}
            onClick={() =>
              run(() => visibilityPlanService.createModePreference(tenantId, {
                surface_key: pSurface || null,
                mode_key: pMode,
                strength: pStrength,
              })).then((ok) => {
                if (ok) { setPMode(""); setPSurface(""); }
              })
            }
          >
            <Plus className="w-3 h-3" /> Add
          </button>
        </div>
      </Section>
    </div>
  );
}

function GoalRow({
  goal,
  surfaceLabel,
  busy,
  msOpen,
  msTitle,
  setMsTitle,
  setMsGoal,
  onStatus,
  onArchive,
  onAddMilestone,
  onMilestoneStatus,
}: {
  goal: SurfaceGoal;
  surfaceLabel: string;
  busy: boolean;
  msOpen: boolean;
  msTitle: string;
  setMsTitle: (v: string) => void;
  setMsGoal: (v: string | null) => void;
  onStatus: (s: GoalStatus) => void;
  onArchive: () => void;
  onAddMilestone: () => void;
  onMilestoneStatus: (id: string, s: string) => void;
}) {
  return (
    <div className="border border-gray-100 dark:border-gray-800 rounded-lg p-2.5 space-y-2">
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-gray-700 dark:text-gray-300">{surfaceLabel}</p>
          {goal.title && <p className="text-xs text-gray-400 truncate">{goal.title}</p>}
          <p className="text-[11px] text-gray-400">
            {goal.source.replace(/_/g, " ")}
            {goal.target_date ? ` · target ${goal.target_date}` : ""}
            {` · ${goal.progress}%`}
          </p>
        </div>
        <select
          value={goal.status}
          onChange={(e) => onStatus(e.target.value as GoalStatus)}
          disabled={busy}
          className="text-xs border border-gray-200 dark:border-gray-700 rounded px-1.5 py-1 bg-white dark:bg-gray-900 text-gray-600 dark:text-gray-300"
        >
          {GOAL_STATUSES.map((s) => (
            <option key={s} value={s}>{s.replace(/_/g, " ")}</option>
          ))}
          {goal.status === "archived" && <option value="archived">archived</option>}
        </select>
        <button type="button" className="text-gray-300 hover:text-rose-500" onClick={onArchive} aria-label="Archive goal">
          <Archive className="w-3.5 h-3.5" />
        </button>
      </div>

      {goal.milestones.length > 0 && (
        <div className="space-y-1 pl-2 border-l border-gray-100 dark:border-gray-800">
          {goal.milestones.map((m) => (
            <div key={m.id} className="flex items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() =>
                  onMilestoneStatus(m.id, m.status === "done" ? "pending" : "done")
                }
                className={`w-3.5 h-3.5 rounded border flex items-center justify-center text-[9px] ${
                  m.status === "done"
                    ? "bg-emerald-500 border-emerald-500 text-white"
                    : "border-gray-300 text-transparent"
                }`}
                aria-label={m.status === "done" ? "Mark pending" : "Mark done"}
              >
                ✓
              </button>
              <span className={m.status === "done" ? "text-gray-400 line-through" : "text-gray-600 dark:text-gray-300"}>
                {m.title}
              </span>
            </div>
          ))}
        </div>
      )}

      {msOpen ? (
        <div className="flex gap-2">
          <input
            value={msTitle}
            onChange={(e) => setMsTitle(e.target.value)}
            placeholder="Milestone"
            className={`${inputCls} flex-1`}
          />
          <button type="button" disabled={!msTitle.trim() || busy} className={btnCls} onClick={onAddMilestone}>
            Add
          </button>
          <button type="button" className="text-xs text-gray-400" onClick={() => setMsGoal(null)}>
            Cancel
          </button>
        </div>
      ) : (
        <button type="button" className="text-xs text-indigo-600 hover:text-indigo-700" onClick={() => setMsGoal(goal.id)}>
          + milestone
        </button>
      )}
    </div>
  );
}
