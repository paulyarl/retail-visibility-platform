"use client";

import { useMemo } from "react";

interface TimeInputProps {
  value: string; // 12-hour format like "9:00 AM"
  onChange: (value: string) => void;
  placeholder?: string;
}

const QUARTER_HOUR_SLOTS: string[] = Array.from({ length: 96 }, (_, idx) => {
  const totalMinutes = idx * 15;
  const h24 = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  const period = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 || 12;
  return `${h12}:${m.toString().padStart(2, "0")} ${period}`;
});

function toMinutes12(time12: string): number {
  const match = time12.match(/(\d+):(\d+)\s*(AM|PM)/i);
  if (!match) return -1;
  let h = parseInt(match[1], 10);
  const m = parseInt(match[2], 10);
  const p = match[3].toUpperCase();
  if (p === "PM" && h !== 12) h += 12;
  if (p === "AM" && h === 12) h = 0;
  return h * 60 + m;
}

function normalize12Hour(time12: string): string {
  const match = time12.match(/(\d+):(\d+)\s*(AM|PM)/i);
  if (!match) return time12;
  const h = parseInt(match[1], 10);
  const m = parseInt(match[2], 10);
  const p = match[3].toUpperCase();
  return `${h}:${m.toString().padStart(2, "0")} ${p}`;
}

export default function TimeInput({ value, onChange, placeholder }: TimeInputProps) {
  const normalized = value ? normalize12Hour(value) : "";

  const options = useMemo(() => {
    if (!normalized || QUARTER_HOUR_SLOTS.includes(normalized)) {
      return QUARTER_HOUR_SLOTS;
    }
    const targetMinutes = toMinutes12(normalized);
    if (targetMinutes < 0) return QUARTER_HOUR_SLOTS;
    const merged = QUARTER_HOUR_SLOTS.slice();
    const insertAt = merged.findIndex((slot) => toMinutes12(slot) > targetMinutes);
    if (insertAt === -1) merged.push(normalized);
    else merged.splice(insertAt, 0, normalized);
    return merged;
  }, [normalized]);

  return (
    <select
      value={normalized}
      onChange={(e) => onChange(e.target.value)}
      aria-label={placeholder || "Select time"}
      className="h-9 min-w-[106px] px-2.5 pr-7 border border-tz-rule-strong rounded-none bg-tz-plate font-mono text-sm font-medium tabular-nums text-tz-ink hover:border-tz-ink active:bg-tz-paper focus:outline-none focus-visible:outline-2 focus-visible:outline-tz-accent focus-visible:outline-offset-[-1px] cursor-pointer transition-colors"
    >
      {!normalized && <option value="">{placeholder || "Time"}</option>}
      {options.map((slot) => (
        <option key={slot} value={slot}>
          {slot}
        </option>
      ))}
    </select>
  );
}
