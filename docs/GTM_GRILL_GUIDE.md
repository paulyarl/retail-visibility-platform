# GTM Grill Sessions — Quick Reference

## Scheduled Tasks (Auto-Run)

| Task | Schedule | Next Run |
|------|----------|----------|
| `gtm-daily-founder-checkin` | Mon-Fri 8:00 AM | Tomorrow 8:00 AM |
| `gtm-weekly-review` | Mondays 9:00 AM | Next Monday 9:00 AM |
| `gtm-friday-retro` | Fridays 4:00 PM | This Friday 4:00 PM |
| `gtm-monthly-leadership-review` | 1st of month 10:00 AM | Jan 1, 2027 10:00 AM |

## Manual Run (Anytime)

From the sidebar **Scheduled** section → click task → **"Run now"**

Or via CLI:
```bash
# Run any task manually
mcp__scheduled-tasks__run_scheduled_task --taskId gtm-weekly-review
```

## How the Grill Works

1. **Task reads** `docs/GTM_TASK_TRACKER.md` first
2. **Task asks questions** via `AskUserQuestion` (interactive dialog)
3. **You answer** each question honestly
4. **Task updates**:
   - `docs/GTM_TASK_TRACKER.md` — checkboxes + progress table
   - `docs/GTM_STATUS_LOG.md` — appends Q&A transcript
5. **Summary provided** in chat

## File Locations

| File | Purpose |
|------|---------|
| `docs/GTM_TASK_TRACKER.md` | Live tracker — checkboxes, progress % |
| `docs/GTM_STATUS_LOG.md` | Append-only history — full Q&A transcripts |
| `docs/GTM_GRILL_GUIDE.md` | This file |

## Tips

- **Run Friday retro manually** on Thursday if Friday is busy
- **Daily check-in** takes ~2 minutes — keep answers short
- **Weekly review** takes ~10 minutes — be honest on metrics
- **Monthly review** takes ~20 minutes — strategic focus
- **Skip a session?** Just don't answer — task will log "No response"

## First Session Preview

**Daily (tomorrow 8 AM):**
1. Seed calls yesterday? (0-2)
2. Partner touch? (Y/N)
3. CoS brief reviewed? (Y/N)
4. Urgent blockers?
5. Today's ONE focus?

**Weekly (Monday 9 AM):**
1. Current phase?
2. Phase gate passing?
3. Tasks completed this week?
4. Tasks in progress?
5. Blocked tasks?
6-10. North Star metrics vs targets
11. #1 risk?
12. Leadership decision needed?
13. Win / loss?

---

*All sessions use AskUserQuestion — you'll get a dialog with each question. Answer honestly; the system tracks progress automatically.*