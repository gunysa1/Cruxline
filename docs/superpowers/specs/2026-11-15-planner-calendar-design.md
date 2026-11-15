# Planner + Google Calendar — Design

Date: 2026-11-15 · Status: ready for coach approval

Markers: **[coach]** = decided by the coach (Guny) in conversation. **[my call]** = chosen by Claude while writing this; the coach can overturn it. Unmarked text is context or description.

## 1. Intent

Guny coaches a competitive climbing squad of ~10 athletes. Today each athlete's plan lives in a separate Hebrew Excel workbook: a **block sheet** (exercise rows by category × 4–5 week columns with set counts, weeks labelled with events like "Super League" or "Germany") plus **monthly sheets** (a Sun–Sat grid with per-day free text — gym, times, school, rest — and a goal | summary pair per day). The coach builds this month's block, then lays out this week's training days, then (today, by hand) puts them in a calendar.

Cruxline should make that loop one place: **build the month → build the week → it's in Google Calendar**, and let athletes see their week and report back without being able to change the plan.

Success looks like: the coach plans a week for one athlete on a laptop in a few minutes, starting from a draft; the sessions appear in the coach's Google Calendar (and the athlete's, if they opted in); moving a session in Cruxline moves the event; athletes open Cruxline on their phone, see today, write their goal, log how it went, and ask for changes.

## 2. Goals

1. **Block (month) plan per athlete** [coach] — a table of exercise rows × weeks, matching the Excel block sheet. Each week column can carry a label (e.g. "Wk 4 · Super League"). The current week is highlighted.
2. **Week plan per athlete** [coach] — a Sun–Sat grid. A day can hold several **sessions** [coach]; a day can also be marked rest, or carry non-training context (school, team practice, competition, travel).
3. **Draft week** [coach] — one button proposes sessions for the week from: that week's block column, the athlete's constraints (school, team practice, gyms, travel), and the athlete's loading rules (e.g. "3-1", "no campus after endurance", "intervals before a rest day"). Drafts are visibly different (dashed) and editable. The coach always has the final say ("Depends on each athlete and what they need").
4. **Manual editing** [coach] — add, edit, move, delete sessions directly, with or without drafting first.
5. **Google Calendar sync** [coach] — confirmed sessions appear as events in the coach's Google Calendar; in the athlete's calendar only if the athlete wants it. Moving or deleting a session in Cruxline moves or deletes the event. One event per session. A session with a set time → timed event; without a time → all-day event [coach].
6. **Athlete view (phone)** [coach] — layout **B, "Week strip"**: Sun–Sat strip with today selected; tap a day to see its sessions, the athlete's goal for that day, yesterday's summary, a "How did it go?" button (summary + RPE/readiness), and any pending change request.
7. **Athlete daily goal and summary** [coach] — athletes write their own daily goal and their post-session summary.
8. **Change requests** [coach] — athletes cannot change workouts. They can request a change (e.g. "move Thu → Fri, exam Thu"); the coach approves or rejects. Only after approval does anything move.
9. **Coach layout (laptop)** [coach] — layout **A, "Stacked"**: block table on top with this week highlighted, a request banner with Approve/Reject, then the Sun–Sat week grid with "✨ Draft week" and "Clear drafts", plus a sync status indicator.
10. **Copy a block** [coach, accepted guess] — start a block by copying one from another athlete or a previous month.

## 3. Non-goals

- **No paid Firebase plan, no server** [coach]. Stay on the free Spark plan: no Cloud Functions, no backend. Everything runs in the browser.
- **Athletes do not edit workouts** [coach]. Not even small tweaks — requests only.
- **Excel import is not part of this project** [coach]. It's a separate, later project ("I don't mind starting from zero").
- **No two-way sync from Google Calendar.** Changes made in Google Calendar are not read back into Cruxline [my call]. Cruxline is the source of truth; edits in Google Calendar may be overwritten on the next sync.
- **No automatic plan generation beyond a single week**, no AI. "Draft week" is rule-based [my call].
- **No team-wide (all-athlete) weeks.** Plans are per athlete [coach]. (Copy covers reuse.)

## 4. Anti-goals (would be a failure even if it "works")

- The draft decides for the coach: drafts that silently become real, or sync to calendars before the coach confirms. **Drafts never sync** [coach, accepted guess].
- An athlete can change a workout by any route — including directly via Firestore, bypassing the UI. (See §7: the current rules already allow this and must be closed.)
- Athletes' calendars fill with events they didn't ask for.
- Planning a week is slower than the spreadsheet.
- Calendar sync failures that are invisible — a session silently missing from Google Calendar.

## 5. Constraints

- Existing stack: React 19 + TypeScript + Vite + Tailwind v4, Firebase Auth (Google sign-in via `signInWithPopup`) + Firestore (named database), hosted on Firebase Hosting. No router; state-based navigation in `src/App.tsx`.
- Free plan only → all Google Calendar calls happen **client-side, from the coach's browser**, with the coach's OAuth token. This works because every change that should reach a calendar goes through the coach (athletes only request; the coach approves).
- The OAuth app is unverified; Google shows a warning screen on consent. Acceptable for this squad [coach].
- Bilingual app (English/Hebrew via `src/i18n/translations.ts`); the coach's sources are Hebrew. New UI must be translatable and work right-to-left.
- Week runs **Sunday → Saturday** (matches the sheets and the existing `WeeklyCalendarBlock`).
- Athletes use phones; the coach plans on a laptop.
- Firestore security rules are the only real access control; every new collection/field needs rules, and athlete writes must be restricted to athlete-owned fields.

## 6. What exists today (build on it)

- `TrainingSheet` (`teams/{teamId}/trainingSheets`) — rows (`category`, `details`, `weekTargets[]`, optional `weekFeedback[]`), `weekLabels[]`, `startLabel`. This is already the block table shape. Has an Excel parser (`src/utils/excelTrainingSheet.ts`).
- `WeeklyCalendarBlock` (`teams/{teamId}/weeklyCalendars`) — 7 `days` Sun–Sat, each with free-text `blocks[]`, `amSession`/`pmSession`, `dailyGoal` (מטרות), `athleteSummary` (סיכום), pain flag. Edited in `src/components/plans/WeeklyCalendarTab.tsx`.
- `TrainingSession` (`teams/{teamId}/sessions`) — logged sessions with RPE, load, readiness; feeds `computeAthleteMetrics` (ACWR) in `src/utils/climbing.ts`.
- `AthleteDossier.availability` — free text today.

**Direction [my call]:** evolve these rather than build parallel models. The block table *is* `TrainingSheet` (per athlete, with a real start date so weeks map to dates). The week plan replaces the free-text day content of `WeeklyCalendarBlock` with structured **planned sessions**. Logging "How did it go?" writes a `TrainingSession` linked to the planned session, so existing load metrics keep working. The builder decides whether planned sessions are an array inside the week doc or their own collection — but see §7 on athlete write access, which pushes toward separating athlete-written data from coach-written data.

## 7. Decided design

### 7.1 Data (shape, not schema)

- **Block**: per athlete; start date (a Sunday); N weeks (4–5 typical); per-week label; rows grouped by category (pulling, fingers, push/shoulders, legs, endurance, campus — free-form, coach-editable list [my call]) with exercise text and a per-week target (free text like "3 sets", "5", "1×", "–").
- **Planned session**: athlete, date, optional start/end time, place (gym name, free text), title, category tags linking it to block rows, prescription text, status `draft | confirmed`, plus calendar sync fields (event id(s), sync state, last error).
- **Day context** (non-training): school, team practice, competition, travel, rest. Shown on the grid and used by the draft. Rest is a day state, not a session.
- **Athlete-owned per day**: daily goal, summary; plus the existing pain flag.
- **Change request**: athlete, target session(s), what they want (free text, optionally a proposed new date/time), status `pending | approved | rejected`, coach reply (optional).
- **Logging** [coach, accepted suggestion]: the athlete writes **one summary per day** (plus the daily goal), and gives a **quick RPE per session**. Duration comes from the planned session's times; the athlete enters minutes only when the session had no set time. Each per-session log is a `TrainingSession` linked to its planned session, so load/ACWR keeps working. Readiness is asked once per day [my call].
- **Weekly frequency** [coach, accepted suggestion]: each block row has a structured "times this week" number per week column, alongside the free-text target. Draft week uses the number; the text stays as the coach wrote it.
- **Draft visibility**: athletes see only confirmed sessions; drafts are coach-only [my call]. So drafts must live where athlete reads can't reach them (coach-only documents/collection), not inside a document the athlete can read.
- **Week-level notes kept**: `weeklyGoals`, `weeklyCoachNotes`, `weeklyStrengthSummary` stay as week fields shown above the grid [my call]. Camp mode's AM/PM is covered by several sessions per day; `gradeRange` becomes an optional session field [my call].
- **Athlete planning profile**: recurring constraints (e.g. school Sun–Thu until 14:00, team practice Mon 17–19, available gyms) and loading rules. Coach-only document per athlete, not the dossier (the dossier is athlete-editable) [my call].

### 7.2 Access rules

- Existing athlete block feedback (`TrainingSheet.weekFeedback`) is kept, but moved to an athlete-owned document so athletes can no longer rewrite `rows` [my call] — `trainingSheets` has the same hole as `weeklyCalendars`.
- Coach: full read/write on all of the above for their athletes.
- Athlete: read their own block, week, sessions, requests. Write **only**: their daily goal, summary, pain flag, their own change requests (create; withdraw while pending), and their logged `TrainingSession`s.
- **Must fix**: the current `weeklyCalendars` update rule lets a linked athlete rewrite the whole `days` array — which includes the workout content. That breaks goal 8. Athlete-writable fields must be in a separate document or validated field-by-field so an athlete cannot touch prescriptions, dates, or times.

### 7.3 Draft week

- Grouping into sessions [my call — coach left this open]: the draft first creates sessions from the athlete's available slots (day + gym/place from constraints, e.g. "Mon 17–19 team practice"), then fills each slot with block rows, keeping compatible categories together (e.g. fingers + pulling) and honouring the rules. The coach rearranges freely.
- Input: this week's block column (which rows have a target this week, and how many times — e.g. "Endurance (2×/wk)"), day context for the week, athlete constraints, athlete rules.
- Output: draft sessions placed on days, with tags for which block rows they cover. Never overwrites confirmed sessions [my call]; re-drafting replaces only drafts.
- Rules are a **small fixed set of rule types with parameters** the coach toggles per athlete [my call], covering the coach's written notes: max consecutive training days then rest ("3-1"); "X not the day after Y" (no campus after endurance); "X before a rest day" (intervals before rest); taper before a labelled competition week. Anything the rules can't express, the coach fixes by hand.
- A "what's left this week" check (block targets met / rules violated) is useful but optional for v1 [my call] — it was in layout B, which the coach didn't pick.

### 7.4 Google Calendar sync

- **One secondary Google Calendar per athlete in the coach's account**, named "Cruxline · <athlete name>" [coach-approved design]. Created on first sync for that athlete.
- Confirmed sessions → events in that calendar. Drafts never sync. Timed vs all-day per §2.5. Event title = session title; description = prescription + place; a Cruxline link optional.
- **Share email** [coach, accepted suggestion]: when an athlete opts in, their share email becomes visible to the coach (copied into a coach-readable doc only on opt-in). It defaults to their Cruxline sign-in email; the athlete can type a different one (school accounts often block outside shares).
- **Athlete opt-in = Cruxline shares that calendar read-only with the athlete's Google account** (the email they sign in with) [coach-approved design]. The athlete toggles "Add to my Google Calendar" in Cruxline; because only the coach's browser can call the Calendar API, the share is applied the next time the coach opens Cruxline (show "pending" to the athlete until then) [my call]. Turning it off removes the share.
- Sync happens from the coach's browser on confirm, move, edit, delete, and on approving a change request. Writes that fail are marked "not synced" on the session and retried next time the coach opens the planner; the grid shows sync status per session and overall [coach-approved design].
- Token lifetime [coach accepted]: with no server, the browser token lasts ~1 hour; re-approving periodically while planning is acceptable. Try silent re-auth first; prompt only if that fails.
- **Prerequisite**: the Calendar API must be enabled on Google Cloud project `gen-lang-client-0990613312` and the Calendar scope added to its OAuth consent screen (check Testing vs Production; in Testing, add the coach as a test user). The coach confirms console access as the first build step; if not available, stop and revisit sync.
- OAuth: request the Calendar scope separately from sign-in, only when the coach first turns on sync (incremental consent) [my call]. Athletes never grant Calendar access.
- Deleting a session deletes its event. Deleting an athlete or turning off sync leaves the Google calendar in place (coach can delete it in Google) [my call].

### 7.5 Change requests

- Athlete creates from a day or a session. Coach sees a banner on that athlete's planner (and a count on the athlete list [my call]) with Approve / Reject.
- **Approve** does not auto-apply free-text requests; it opens the affected session(s) for the coach to edit, then confirms [my call]. If the request includes a concrete new date/time, Approve can apply it in one click [my call].
- Athlete sees the pending request on the affected day, then its outcome.

### 7.6 Screens

- **Coach planner** (laptop, layout A): athlete picker → block table (current week highlighted, editable inline) → request banner → week grid with prev/next week, "✨ Draft week", "Clear drafts", "Confirm week" (turns drafts into confirmed and syncs) [my call: one confirm action for all drafts, plus per-session confirm], sync indicator. Mockup: `coach-planner-mockups.html` option A (sent to coach in chat).
- **Athlete home** (phone, layout B): week strip, selected day's sessions (time or "All day", place, tags, prescription), goal (editable), yesterday's summary, "How did it go?" (summary + RPE + readiness → logs a `TrainingSession`), pending request, "Request a change", and the Google Calendar opt-in toggle in settings.

## 8. Left to the builder

- Exact Firestore schema and collection layout (subject to §7.2), and migration of existing `weeklyCalendars` / `trainingSheets` docs (or leaving old ones read-only).
- Which existing components to refactor vs replace (`WeeklyCalendarTab.tsx`, `TrainingPlansView.tsx` are large).
- How the Calendar API is called (gapi vs fetch + Google Identity Services token client) and token refresh handling.
- Draft placement algorithm details, within §7.3.
- Testing approach (the repo has no tests today; the draft logic and the security rules are the obvious places to start).
- Handling timezone: all dates are local (Israel); times are local wall-clock [my call: use the coach's browser timezone for events].
