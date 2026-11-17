# Planner + Google Calendar Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Per-athlete block (month) and week planning with a rule-based "Draft week", athlete week view with goals/summaries/logging/change requests, and client-side Google Calendar sync from the coach's browser.

**Architecture:** New Firestore collections under `teams/{teamId}` for planner data, each with security rules that keep athlete writes to athlete-owned documents. Pure, unit-tested TypeScript modules hold the logic (dates, draft engine, sync diff); thin React components and a service module call them. Google Calendar is called from the coach's browser with a Google Identity Services token; the Firebase plan stays free (no Functions).

**Tech Stack:** React 19, TypeScript, Vite 8, Tailwind v4, Firebase Auth + Firestore (named DB), Vitest, `@firebase/rules-unit-testing` + Firestore emulator, Google Identity Services, Google Calendar REST v3.

**Spec:** `docs/superpowers/specs/2026-11-15-planner-calendar-design.md`

## Global Constraints

- Free Firebase (Spark) plan only: no Cloud Functions, no server code. All Calendar API calls run in the coach's browser.
- Athletes never write workout content. Athlete writes are limited to: daily goal, summary, readiness, pain flag, their change requests (create; withdraw while pending), their logged `TrainingSession`s, their calendar opt-in, and legacy block feedback.
- Drafts never sync to Google Calendar and are never readable by athletes.
- Week runs Sunday → Saturday. Dates are `YYYY-MM-DD` local strings; times are `HH:MM` local wall-clock strings or `''`.
- Session with start+end time → timed event in the coach's browser timezone (`Intl.DateTimeFormat().resolvedOptions().timeZone`); otherwise all-day event. One event per session.
- One secondary calendar per athlete in the coach's account, named exactly `Cruxline · <athlete name>`.
- Every new UI string goes in `UI_TEXT.en` **and** `UI_TEXT.he` in `src/i18n/translations.ts` and renders correctly with `isRtl` (use logical Tailwind classes: `ms-`/`me-`/`ps-`/`pe-`/`text-start`).
- Do not change `computeAthleteMetrics` semantics; planner logs feed it as ordinary `TrainingSession`s (load = duration × RPE, already computed in `saveTrainingSession`).
- Every Firestore write in the app has a matching rule and a rules test.
- Legacy `trainingSheets` / `weeklyCalendars` / `TrainingPlansView` tabs stay working for the coach; the new planner is a separate nav section. (Builder's call per spec §8: new collections, legacy left in place.)

## Review Focus

1. **A Google event was deleted or edited by hand** — an update returning 404/410 must recreate the event, not leave the session stuck in `error`. Test in Task 12.
2. **Sync fails mid-way (token expired, popup blocked, offline)** — no session is lost or silently unsynced; failed ones show `error` and retry on next planner open; a deleted session whose event delete failed stays as a tombstone until the delete succeeds. Tests in Task 12.
3. **All-day event end date** — Google's all-day `end.date` is exclusive; a session on 31 Oct must produce `start 2026-10-31 / end 2026-11-01`. Test in Task 11.
4. **Week outside the block, or a block row with no frequency set** — Draft week returns zero sessions plus a warning, never throws. Test in Task 5.
5. **Athlete acts on something that changed** — a change request whose session was deleted or moved: Approve shows "session no longer exists" and only allows Reject; an athlete logging a session the coach moved logs against the session's current date. Test in Task 9.

---

## File Structure

```
src/planner/types.ts            planner data types (shared by everything below)
src/planner/dates.ts            week math (Sunday start, block week index)
src/planner/draftWeek.ts        pure draft engine
src/planner/plannerService.ts   Firestore CRUD for planner collections
src/planner/usePlannerData.ts   windowed onSnapshot subscriptions (hook)
src/calendar/googleAuth.ts      GIS token client wrapper
src/calendar/calendarApi.ts     Calendar REST calls (fetch)
src/calendar/syncEngine.ts      diff planned sessions → calendar ops; run ops
src/components/planner/CoachPlannerView.tsx     layout A container
src/components/planner/BlockTable.tsx
src/components/planner/WeekGrid.tsx
src/components/planner/SessionEditor.tsx
src/components/planner/RequestBanner.tsx
src/components/planner/PlanningProfileEditor.tsx
src/components/planner/AthleteWeekView.tsx      layout B
src/components/planner/RequestChangeDialog.tsx
tests/rules/planner.rules.test.ts
tests/rules/legacy.rules.test.ts
```

## Data model (Task 1 defines these types; collections under `teams/{teamId}/`)

| Collection | Doc id | Writer | Athlete read |
|---|---|---|---|
| `plannerBlocks` | `createId('blk')` | coach | yes (`assignedUids`) |
| `plannedSessions` | `createId('ps')` | coach | only `status == 'confirmed'` |
| `plannerWeeks` | `${athleteId}_${sunday}` | coach | yes |
| `athleteDays` | `${athleteId}_${date}` | athlete (own) | yes |
| `changeRequests` | `createId('req')` | athlete creates/withdraws; coach decides | own |
| `athletePlanning` | `athleteId` | coach | no |
| `calendarOptIns` | `athleteId` | athlete: `enabled`,`email`; coach: `state`,`aclRuleId`,`error` | own |
| `sheetFeedback` | `sheetId` | athlete (assigned) | yes |

---

### Task 1: Test tooling, planner types, week math

**Files:**
- Modify: `package.json` (add devDeps `vitest@^3`, `@firebase/rules-unit-testing@^4`; scripts below; move `eslint`, `@firebase/eslint-plugin-security-rules`, `vite`, `@vitejs/plugin-react`, `@tailwindcss/vite` to devDependencies; remove unused `@google/genai`, `express`, `dotenv`, `motion`, `@types/express`)
- Modify: `firebase.json` (add `"emulators": {"firestore": {"port": 8080}}`)
- Create: `src/planner/types.ts`, `src/planner/dates.ts`, `src/planner/dates.test.ts`

Scripts:
```json
"test": "vitest run src",
"test:rules": "npx -y firebase-tools@14 emulators:exec --only firestore --project demo-cruxline \"vitest run tests/rules\""
```

**Interfaces — Produces** (`src/planner/types.ts`; every doc also has `id, teamId, coachId, createdAt?, updatedAt?` like existing types):
```ts
export type SessionStatus = 'draft' | 'confirmed' | 'deleted';   // 'deleted' = tombstone awaiting event delete
export type SyncState = 'none' | 'pending' | 'synced' | 'error';
export interface BlockRow { id: string; category: string; exercise: string; group: string;
  sessionType: SessionType; targets: string[]; timesPerWeek: number[]; }   // targets/timesPerWeek length == weekCount
export interface PlannerBlock { ...; athleteId: string; athleteUid: string; assignedUids: string[];
  title: string; startDate: string /* Sunday */; weekCount: number; weekLabels: string[]; rows: BlockRow[]; }
export interface PlannedSession { ...; athleteId: string; athleteUid: string; date: string;
  startTime: string; endTime: string; place: string; title: string; sessionType: SessionType;
  rowIds: string[]; prescription: string; gradeRange: string; status: SessionStatus;
  sync: { state: SyncState; eventId: string; error: string; syncedHash: string }; }
export type DayContextKind = 'school' | 'team' | 'competition' | 'travel' | 'busy' | 'other';
export interface DayContextItem { kind: DayContextKind; label: string; startTime: string; endTime: string; }
export interface PlannerWeekDay { date: string; isRest: boolean; context: DayContextItem[]; }
export interface PlannerWeek { ...; athleteId: string; athleteUid: string; assignedUids: string[];
  startDate: string; days: PlannerWeekDay[] /* 7 */; weeklyGoals: string; weeklyCoachNotes: string; weeklyStrengthSummary: string; }
export interface AthleteDay { ...; athleteId: string; athleteUid: string; date: string;
  goal: string; summary: string; readiness: number | null; hasPainFlag: boolean; painNote: string; }
export type RequestStatus = 'pending' | 'approved' | 'rejected' | 'withdrawn';
export interface ChangeRequest { ...; athleteId: string; athleteUid: string; sessionIds: string[];
  date: string; message: string; proposedDate: string; proposedStartTime: string; proposedEndTime: string;
  status: RequestStatus; coachReply: string; }
export interface TrainingSlot { dayIndex: number /* 0=Sun */; startTime: string; endTime: string; place: string; label: string; }
export type LoadRule =
  | { type: 'maxConsecutive'; days: number }                         // "3-1" → days: 3
  | { type: 'notDayAfter'; group: string; afterGroup: string }       // no campus after endurance
  | { type: 'beforeRest'; group: string }                            // intervals before rest (soft)
  | { type: 'taperBeforeCompetition'; days: number };                // no drafts N days before a competition day
export interface AthletePlanning { ...; athleteId: string; slots: TrainingSlot[]; rules: LoadRule[];
  maxGroupsPerSession: number /* default 2 */; googleCalendarId: string; }
export interface DraftSession { date: string; startTime: string; endTime: string; place: string;
  title: string; sessionType: SessionType; rowIds: string[]; prescription: string; }
export interface CalendarOptIn { ...; athleteId: string; athleteUid: string; enabled: boolean; email: string;
  state: 'pending' | 'shared' | 'removed' | 'error'; aclRuleId: string; error: string; }
```

`src/planner/dates.ts`:
- `weekStart(date: string): string` — Sunday on or before `date`.
- `addDays(date: string, n: number): string`
- `weekDates(sunday: string): string[]` — 7 dates.
- `blockWeekIndex(block: Pick<PlannerBlock,'startDate'|'weekCount'>, sunday: string): number | null` — 0-based, `null` outside the block.

- [ ] **Step 1:** Install deps (`npm install`), apply package.json/firebase.json changes, confirm `npm run lint` and `npm run build` still pass.
- [ ] **Step 2: Write failing tests** `src/planner/dates.test.ts`:
```ts
expect(weekStart('2026-11-18')).toBe('2026-11-15');        // Wed → Sun
expect(weekStart('2026-11-15')).toBe('2026-11-15');
expect(addDays('2026-10-31', 1)).toBe('2026-11-01');
expect(addDays('2026-03-27', 1)).toBe('2026-03-28');        // Israel DST change
expect(weekDates('2026-11-15')).toEqual(['2026-11-15', /*…*/ '2026-11-21']);
const b = { startDate: '2026-11-01', weekCount: 4 };
expect(blockWeekIndex(b, '2026-11-15')).toBe(2);
expect(blockWeekIndex(b, '2026-11-29')).toBeNull();
expect(blockWeekIndex(b, '2026-10-25')).toBeNull();
```
- [ ] **Step 3:** `npm test` → FAIL (module missing).
- [ ] **Step 4:** Implement types and `dates.ts` (parse with `new Date(y, m-1, d, 12)` to avoid DST edges, as `daysAgoIso` does).
- [ ] **Step 5:** `npm test` → PASS; `npm run lint` → exit 0.
- [ ] **Step 6:** Commit `chore: add vitest, planner types and week math`.

### Task 2: Security rules for planner collections

**Files:**
- Modify: `firestore.rules` (new `match` blocks inside `match /teams/{teamId}`, plus validators near the others)
- Create: `tests/rules/planner.rules.test.ts`, `tests/rules/setup.ts`

**Interfaces — Consumes:** types from Task 1. **Produces:** rules the service (Task 4) must satisfy: every create sets `createdAt == updatedAt == request.time` (use `serverTimestamp()`), `coachId` = team coach, `id` = doc id.

Rules to implement (reuse `isVerified`, `isValidId`, `isValidDateStr`, `isTeamCoach`, `isAdmin`, `existing`, `incoming`):
- `plannerBlocks`, `plannerWeeks`, `athletePlanning`: create/update/delete only `isTeamCoach(teamId) && incoming().coachId == request.auth.uid`. get/list: coach, or `request.auth.uid in existing().assignedUids` (blocks, weeks). `athletePlanning`: coach only.
- `plannedSessions`: write coach only. get/list: coach, or `existing().athleteUid == request.auth.uid && existing().status == 'confirmed'`. Athlete queries must include `where('status','==','confirmed')`.
- `athleteDays`: create/update only when `incoming().athleteUid == request.auth.uid` **and** the athlete doc `teams/{teamId}/athletes/{athleteId}` has `linkedUid == request.auth.uid` and `coachId == incoming().coachId`; doc id must equal `athleteId + '_' + date`. Coach: read only. Field limits: goal/summary ≤ 1000, painNote ≤ 500, readiness null or 1–5.
- `changeRequests`: athlete create with `status == 'pending'`, `coachReply == ''`, linked-athlete check as above. Athlete update: only `status` pending→withdrawn (+`updatedAt`). Coach update: only `status` pending→approved|rejected, `coachReply`, `updatedAt`. No deletes except admin.
- `calendarOptIns`: athlete create/update affecting only `enabled`, `email`, `updatedAt` (+ all fields on create with `state == 'pending'`); email ≤ 254 chars and matches `^[^@\\s]+@[^@\\s]+$`. Coach update affecting only `state`, `aclRuleId`, `error`, `updatedAt`. Both read.
- `sessions`: allow optional field `plannedSessionId` (string ≤ 128) in `isValidTrainingSession` — add to `hasOnly`, not `hasAll`.

- [ ] **Step 1: Write failing rules tests** using `initializeTestEnvironment({ projectId: 'demo-cruxline', firestore: { rules: readFileSync('firestore.rules','utf8') } })`, seeding with `withSecurityRulesDisabled` a team (`coachId: 'coach1'`) and athlete `a1` (`linkedUid: 'ath1'`, `coachId: 'coach1'`). Auth tokens include `email_verified: true`. Cases (each `assertSucceeds`/`assertFails`):
  - coach creates block / session / week / planning → succeeds; athlete `ath1` creating each → fails.
  - `ath1` gets a `confirmed` session → succeeds; gets a `draft` session → fails; lists with `where athleteUid==ath1, status==confirmed` → succeeds; lists without the status filter → fails.
  - `ath1` writes `athleteDays/a1_2026-11-17` → succeeds; another athlete `ath2` writing it → fails; doc id `a1_2026-11-18` with `date: '2026-11-17'` → fails.
  - `ath1` creates pending request → succeeds; creates with `status: 'approved'` → fails; withdraws → succeeds; sets `approved` → fails; coach approves with reply → succeeds; coach edits `message` → fails.
  - `ath1` updates opt-in `email` → succeeds; `ath1` sets `state: 'shared'` → fails; coach sets `state`/`aclRuleId` → succeeds; coach changes `email` → fails.
  - `ath1` reads `athletePlanning/a1` → fails.
  - session log with `plannedSessionId` by `ath1` → succeeds.
- [ ] **Step 2:** `npm run test:rules` → FAIL.
- [ ] **Step 3:** Implement the rules.
- [ ] **Step 4:** `npm run test:rules` → PASS; `npx eslint firestore.rules` → exit 0.
- [ ] **Step 5:** Commit `feat(rules): planner collections`.

### Task 3: Close legacy athlete-write holes

**Files:**
- Modify: `firestore.rules` (`trainingSheets` and `weeklyCalendars` update rules; add `sheetFeedback` match)
- Modify: `src/firebase/firestoreService.ts:787-818` (`updateTrainingSheetFeedback` → writes `sheetFeedback/{sheetId}`), `:938-955` (`updateCalendarDaysOnly` → writes `athleteDays` per day for athletes)
- Modify: `src/context/AuthContext.tsx` (subscribe to `sheetFeedback` and the athlete's `athleteDays`, expose them)
- Modify: `src/components/views/TrainingPlansView.tsx` (~line 345), `src/components/plans/WeeklyCalendarTab.tsx` (~line 209): read feedback / goal / summary / pain from the new docs, falling back to the legacy fields when no new doc exists.
- Create: `tests/rules/legacy.rules.test.ts`

**Interfaces — Produces:** `sheetFeedback/{sheetId}`: `{ id, teamId, coachId, sheetId, assignedUids, feedback: Record<rowId, string[]>, createdAt, updatedAt }`, athlete-writable when `request.auth.uid in get(trainingSheets/{sheetId}).data.assignedUids`, affecting only `feedback`, `updatedAt`.

- [ ] **Step 1: Failing tests:** assigned athlete updating `trainingSheets/{id}.rows` → fails (was allowed); updating `weeklyCalendars/{id}.days` → fails (was allowed); coach updates of both → succeed; assigned athlete writing `sheetFeedback/{id}` → succeeds; unassigned → fails.
- [ ] **Step 2:** `npm run test:rules` → FAIL on the two "was allowed" cases.
- [ ] **Step 3:** Remove the athlete branches from both update rules; add `sheetFeedback`; update service + components.
- [ ] **Step 4:** `npm run test:rules` PASS; `npm run lint` PASS; manual: as athlete in `npm run dev`, editing block feedback and daily summary still saves and reappears after reload.
- [ ] **Step 5:** Commit `fix(rules): athletes can no longer rewrite plans; move feedback to athlete docs`.

### Task 4: Planner service and data hook

**Files:**
- Create: `src/planner/plannerService.ts`, `src/planner/usePlannerData.ts`

**Interfaces — Produces:**
```ts
saveBlock(teamId: string, coachId: string, block: Omit<PlannerBlock,'id'|'teamId'|'coachId'|'createdAt'|'updatedAt'> & { id?: string }): Promise<string>
copyBlock(teamId: string, coachId: string, source: PlannerBlock, target: AthleteProfile, startDate: string): Promise<string>
deleteBlock(teamId: string, blockId: string): Promise<void>
savePlannedSession(teamId: string, coachId: string, s: Partial<PlannedSession> & Pick<PlannedSession,'athleteId'|'athleteUid'|'date'>): Promise<string>
  // confirmed sessions whose sync-relevant fields changed get sync.state = 'pending'
deletePlannedSession(teamId: string, s: PlannedSession): Promise<void>
  // draft or never-synced → delete doc; synced → set status 'deleted', sync.state 'pending'
replaceDrafts(teamId: string, coachId: string, athleteId: string, sunday: string, drafts: DraftSession[]): Promise<void>  // one writeBatch
confirmDrafts(teamId: string, sessionIds: string[]): Promise<void>   // status confirmed, sync pending
saveWeek(teamId: string, coachId: string, week: PlannerWeek): Promise<void>
saveAthleteDay(teamId: string, day: AthleteDay): Promise<void>
createChangeRequest(...), withdrawChangeRequest(...), decideChangeRequest(teamId, id, 'approved'|'rejected', reply: string): Promise<void>
savePlanning(teamId: string, coachId: string, p: AthletePlanning): Promise<void>
saveOptIn(teamId: string, o: CalendarOptIn): Promise<void>
usePlannerData(athleteId: string | null, sunday: string): { block: PlannerBlock | null; week: PlannerWeek | null;
  sessions: PlannedSession[]; days: AthleteDay[]; requests: ChangeRequest[]; planning: AthletePlanning | null; optIn: CalendarOptIn | null; loading: boolean }
```
- Follow the existing `firestoreService.ts` patterns (`clampString`, `serverTimestamp`, `handleFirestoreError`).
- `usePlannerData` subscribes only to the selected athlete and a window of `sunday − 7` … `sunday + 13` for sessions/days (no unbounded listeners). Athlete role adds `status == 'confirmed'` to the sessions query. The block is the one with `startDate <= sunday` and the latest start date.

- [ ] **Step 1:** Implement; `npm run lint` → exit 0.
- [ ] **Step 2: Rules-backed service test** in `tests/rules/planner.rules.test.ts`: `deletePlannedSession` on a synced session leaves a doc with `status: 'deleted'`; on a draft removes the doc. (Point the service at the emulator's Firestore through an injectable `db` argument or module setter.)
- [ ] **Step 3:** `npm run test:rules` → PASS.
- [ ] **Step 4:** Commit `feat(planner): firestore service and data hook`.

### Task 5: Draft week engine

**Files:** Create `src/planner/draftWeek.ts`, `src/planner/draftWeek.test.ts`

**Interfaces — Produces:**
```ts
// DraftSession is defined in types.ts (Task 1)
export interface DraftWarning { kind: 'outsideBlock' | 'unmetTarget' | 'ruleViolation'; message: string; rowId?: string; }
export function draftWeek(input: { block: PlannerBlock | null; week: PlannerWeek | null; sunday: string;
  planning: AthletePlanning; confirmed: PlannedSession[] }): { sessions: DraftSession[]; warnings: DraftWarning[] };
```

Algorithm (decided here; spec §7.3):
1. `w = blockWeekIndex(block, sunday)`; null → `{ sessions: [], warnings: [outsideBlock] }`.
2. Candidate slots = `planning.slots` mapped to this week's dates, minus days that are `isRest`, have a `busy`/`travel`/`competition` context item, or fall within `taperBeforeCompetition.days` before a competition day. Confirmed sessions on a date count as that day's training.
3. Needs = each row with `timesPerWeek[w] > 0`, sorted by `timesPerWeek` desc then row order. Each placement of a row must be on a distinct day.
4. For each needed placement, choose the first slot (date order) that: is on a day without that row yet; keeps the slot's distinct groups ≤ `maxGroupsPerSession`; prefers a slot already containing the row's `group`; does not violate `maxConsecutive` (count training days including confirmed) or `notDayAfter`; for `beforeRest` rows, prefers a slot whose next day has no candidate slot. If none qualifies, add `unmetTarget`.
5. Emit one DraftSession per used slot: `title = slot.place || slot.label`; `sessionType` of its first row; `prescription` = lines `"<exercise> — <targets[w]>"`.
6. Final check: if any hard rule is still violated (e.g. by confirmed sessions), add a `ruleViolation`.

- [ ] **Step 1: Failing tests** (fixture: block from 2026-11-01, 4 weeks; slots Sun/Mon/Tue/Thu/Fri at "Monkeys"/"Rockies"):
  - Week outside block → 0 sessions, one `outsideBlock` warning, no throw.
  - Row `timesPerWeek[2] = 2`, endurance → placed on 2 different days.
  - `maxConsecutive 3` with slots Sun–Thu → no run of more than 3 training days.
  - `notDayAfter campus/endurance` → campus never on the day after an endurance day.
  - Competition on Sat with `taperBeforeCompetition 1` → no draft on Fri.
  - Rows in groups fingers+pulling share one session when `maxGroupsPerSession 2`.
  - Not enough slots → `unmetTarget` warning naming the row.
  - Wednesday marked `isRest` → nothing placed Wednesday.
- [ ] **Step 2:** `npm test` → FAIL. **Step 3:** implement. **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Commit `feat(planner): rule-based draft week`.

### Task 6: Coach planner shell + block table

**Files:**
- Create: `src/components/planner/CoachPlannerView.tsx`, `BlockTable.tsx`
- Modify: `src/components/Sidebar.tsx` (`NavSection` adds `'planner'`), `src/App.tsx` (render planner for coach and `AthleteWeekView` for athletes; make `'planner'` the athlete's default section instead of `'plans'`), `src/i18n/translations.ts`

Layout A (spec §7.6; mockup in spec): athlete picker + prev/next week, then BlockTable, then (Task 9) RequestBanner, then (Task 7) WeekGrid.

BlockTable: rows grouped by category; each row has exercise, group, session type, and per week a target text cell and a small "times" number. The current week column is highlighted. Editable week labels. Buttons: "New block", "Copy from…" (picks any of the coach's blocks, a target start Sunday → `copyBlock`), add/remove row, add/remove week (4–5 typical, max 8).

- [ ] **Step 1:** Implement; `npm run lint` → exit 0, `npm run build` → success.
- [ ] **Step 2:** Manual in `npm run dev` (coach): create a 4-week block, reload → it persists; copy it to another athlete → appears there; switch to Hebrew → layout mirrors and labels are translated.
- [ ] **Step 3:** Commit `feat(planner): coach planner shell and block table`.

### Task 7: Week grid, session editor, drafts

**Files:** Create `WeekGrid.tsx`, `SessionEditor.tsx`; modify `CoachPlannerView.tsx`, translations.

- Sun–Sat columns. Each day shows context chips (school/team/competition…), a rest state, and sessions (draft = dashed border; confirmed = solid with a sync dot: grey none, amber pending, green synced, red error with the error in a tooltip). "+ session" opens SessionEditor (date, start/end time optional, place, title, session type, linked block rows, prescription, grade range). Moving = changing the date in the editor; drag-and-drop is not required.
- Day header menu: toggle rest, add/edit context items. Week notes panel: `weeklyGoals`, `weeklyCoachNotes`, `weeklyStrengthSummary` → `saveWeek`.
- Toolbar: "✨ Draft week" → `draftWeek` → `replaceDrafts` and shows warnings in a list above the grid; "Clear drafts" → `replaceDrafts(…, [])`; "Confirm week" → `confirmDrafts(all drafts)`; per-session "Confirm" in the editor.
- Deleting a session → `deletePlannedSession`. Tombstones (`status 'deleted'`) are hidden from the grid.

- [ ] **Step 1:** Implement; lint + build pass.
- [ ] **Step 2:** Manual: set up a planning profile with slots (Task 8 UI, or seed by hand), Draft week → dashed sessions plus warnings; edit one; Confirm week → solid with amber dot; Clear drafts leaves confirmed sessions alone; signed in as the athlete, drafts are not visible.
- [ ] **Step 3:** Commit `feat(planner): week grid, session editor, draft/confirm`.

### Task 8: Athlete planning profile editor

**Files:** Create `PlanningProfileEditor.tsx` (a drawer opened from the planner toolbar); translations.

Edits `AthletePlanning`: recurring slots (day, times, place, label), the four rule types with their parameters (each toggleable), `maxGroupsPerSession`. Defaults for a new profile: no slots, rules `[{ type:'maxConsecutive', days:3 }]`, `maxGroupsPerSession: 2`.

- [ ] **Step 1:** Implement; lint + build pass. **Step 2:** Manual: save, reload, Draft week reflects the changed slots. **Step 3:** Commit.

### Task 9: Change requests

**Files:** Create `RequestBanner.tsx`, `RequestChangeDialog.tsx`, `src/planner/requests.ts`, `src/planner/requests.test.ts`; translations.

**Interfaces — Produces:**
```ts
export function resolveRequest(req: ChangeRequest, sessions: PlannedSession[]):
  { kind: 'missing' } | { kind: 'oneClick'; session: PlannedSession; patch: Pick<PlannedSession,'date'|'startTime'|'endTime'> } | { kind: 'manual'; sessions: PlannedSession[] };
```
- `missing`: none of `sessionIds` exists with status `confirmed`. `oneClick`: exactly one session and `proposedDate` is set (times optional; empty proposed times keep the session's times). Otherwise `manual`.
- Banner (coach): pending requests for this athlete; Approve → `oneClick`: apply patch via `savePlannedSession`, then `decideChangeRequest('approved')`; `manual`: open SessionEditor on the first session, then mark approved after save; `missing`: Approve disabled, text "session no longer exists". Reject with an optional reply. The athlete picker shows a pending count per athlete.
- Athlete dialog: from a day or session; message (required), optional proposed date/time.

- [ ] **Step 1: Failing tests** for `resolveRequest`: deleted session → `missing`; session with `status: 'deleted'` → `missing`; one session + proposedDate → `oneClick` with the right patch; two sessions → `manual`; no proposedDate → `manual`.
- [ ] **Step 2:** FAIL → implement → `npm test` PASS. **Step 3:** UI; lint + build. **Step 4:** Manual round-trip athlete → coach → athlete sees the outcome. **Step 5:** Commit.

### Task 10: Athlete week view (layout B)

**Files:** Create `AthleteWeekView.tsx`; modify `src/components/drawers/LogSessionDrawer.tsx` only if reusing it is simpler than an inline form; translations.

- Week strip Sun–Sat, today selected, dots per confirmed session, "rest" and 🏆 markers from `PlannerWeek`. Selected day shows sessions (time or "All day", place, session type, prescription), editable goal, the day summary, readiness (1–5, once per day), pain flag/note → `saveAthleteDay`; yesterday's summary; pending/decided requests for that day; "Request a change".
- "How did it go?" per session: RPE (1–10) plus minutes only when the session has no start/end time (otherwise duration = end − start). Saves via the existing `saveTrainingSession` with `actorRole: 'athlete'`, `sessionType` from the planned session, `readinessScore` = the day's readiness (default 3), `date` = the session's current date, and `plannedSessionId`. (Extend `saveTrainingSession` params with optional `plannedSessionId`.) Once logged, the session shows ✓ and the log can be edited.
- Settings area: "Add to my Google Calendar" toggle + email (defaults to `user.email`, editable) → `saveOptIn` with `state 'pending'`; shows "Waiting for coach to open Cruxline" while pending, "Shared" or the error afterwards.
- Phone-first: usable at 360px width.

- [ ] **Step 1:** Implement `durationFromTimes(start: string, end: string): number | null` in `src/planner/dates.ts` with tests (`'08:00','10:00'` → 120; `''` → null; end ≤ start → null). **Step 2:** UI; lint + build. **Step 3:** Manual on a phone-sized viewport: log a session, then check the coach's Sessions view shows it with load = minutes × RPE. **Step 4:** Commit.

### Task 11: Google auth + Calendar API client

**Prerequisite (coach, before coding — stop and report if any fails):** In Google Cloud Console for project `gen-lang-client-0990613312`: enable the Google Calendar API; on the OAuth consent screen add the scope `https://www.googleapis.com/auth/calendar.app.created` and, if the app is in Testing, add the coach's Google account as a test user; under Credentials, copy the Web client ID (Firebase's auto-created one is fine) and add `https://gen-lang-client-0990613312.web.app` and `http://localhost:3000` to its authorized JavaScript origins. Put the ID in `.env.local` as `VITE_GOOGLE_OAUTH_CLIENT_ID` and document it in `.env.example`.

**Files:** Create `src/calendar/googleAuth.ts`, `src/calendar/calendarApi.ts`, `src/calendar/calendarApi.test.ts`

**Interfaces — Produces:**
```ts
// googleAuth.ts — loads https://accounts.google.com/gsi/client once
getAccessToken(opts: { interactive: boolean }): Promise<string>   // cached until ~1 min before expiry; silent (prompt: '') first, interactive only when opts.interactive
// calendarApi.ts — all take a token; throw CalendarError { status: number; message: string }
createCalendar(token: string, summary: string, timeZone: string): Promise<string>                 // POST /calendars
upsertEvent(token: string, calendarId: string, eventId: string, body: EventBody): Promise<string>  // eventId '' → POST; else PUT; on 404/410 from PUT → POST and return the new id
deleteEvent(token: string, calendarId: string, eventId: string): Promise<void>                     // 404/410 count as success
shareCalendar(token: string, calendarId: string, email: string): Promise<string>                  // POST /acl {role:'reader', scope:{type:'user', value:email}} → rule id
unshareCalendar(token: string, calendarId: string, ruleId: string): Promise<void>                  // 404 counts as success
toEventBody(s: PlannedSession, timeZone: string): EventBody
```
`toEventBody`: summary = title; description = prescription + `\n` + place; location = place; timed when both times are set (`dateTime: \`${date}T${time}:00\``, `timeZone`), else all-day with an exclusive `end.date = addDays(date, 1)`.

**Scope check:** if `shareCalendar` returns 403 under `calendar.app.created`, switch the scope constant to `https://www.googleapis.com/auth/calendar`, record that in the commit message, and tell the coach (the consent screen wording changes).

- [ ] **Step 1: Failing tests** (mock `fetch`): `toEventBody` all-day on `2026-10-31` → `end.date '2026-11-01'`; timed → `start.dateTime '2026-11-16T08:00:00'` with `timeZone`; `upsertEvent` with PUT → 404 falls back to POST and returns the new id; `deleteEvent` treats 410 as success; a 401 throws `CalendarError` with status 401.
- [ ] **Step 2:** FAIL → implement → PASS. **Step 3:** Manual: with the dev server, a temporary button creates a test calendar in the coach's account; remove the button. **Step 4:** Commit.

### Task 12: Sync engine + status

**Files:** Create `src/calendar/syncEngine.ts`, `src/calendar/syncEngine.test.ts`; modify `CoachPlannerView.tsx`.

**Interfaces — Produces:**
```ts
export function syncHash(s: PlannedSession): string     // over date, startTime, endTime, title, place, prescription
export type SyncOp = { kind: 'upsert'; session: PlannedSession } | { kind: 'delete'; session: PlannedSession };
export function planSyncOps(sessions: PlannedSession[]): SyncOp[]
  // confirmed & (state !== 'synced' || syncedHash !== syncHash(s)) → upsert; status 'deleted' → delete; drafts → nothing
export async function runSync(deps: { getToken: () => Promise<string>; api: typeof calendarApi;
  ensureCalendar: () => Promise<string>; save: (s: PlannedSession) => Promise<void>; remove: (s: PlannedSession) => Promise<void> },
  ops: SyncOp[]): Promise<{ ok: number; failed: number }>
  // upsert success → state 'synced', eventId, syncedHash; delete success → remove doc; failure → state 'error', error message; never throws
```
- `ensureCalendar` creates `Cruxline · <athlete name>` when `AthletePlanning.googleCalendarId` is empty and saves the id.
- The coach turns sync on once per browser ("Connect Google Calendar" → interactive token). After that, `runSync` runs: after every confirm/edit/move/delete/approve, and on planner open for the selected athlete (retry). Retries use a silent token only; if that fails, show "Reconnect Google Calendar" instead of popping up a window unprompted.
- Overall indicator in the toolbar: "Synced", "N not synced", or "Not connected".

- [ ] **Step 1: Failing tests:** drafts produce no ops; confirmed + changed hash → upsert; tombstone → delete; when `getToken` rejects, every op becomes `error` and `runSync` resolves `{ ok: 0, failed: n }`; a failed delete keeps the tombstone (`remove` not called); a successful upsert stores the hash so a second `planSyncOps` returns `[]`.
- [ ] **Step 2:** FAIL → implement → PASS. **Step 3:** Manual: confirm a week → events appear in Google Calendar (timed and all-day as set); move one → the event moves; delete one → it disappears; edit an event in Google, change the session in Cruxline → Cruxline's version wins. **Step 4:** Commit.

### Task 13: Athlete calendar sharing

**Files:** Modify `src/calendar/syncEngine.ts` (add `syncOptIn`), `CoachPlannerView.tsx`; test in `syncEngine.test.ts`.

```ts
export async function syncOptIn(deps: {...same token/api deps; ensureCalendar; saveOptIn: (o: CalendarOptIn) => Promise<void> }, o: CalendarOptIn): Promise<void>
  // enabled && state !== 'shared' → shareCalendar → state 'shared', aclRuleId
  // !enabled && aclRuleId → unshareCalendar → state 'removed', aclRuleId ''
  // email changed while shared → unshare old rule, share new
  // failure → state 'error', error message
```
Runs on planner open for each of the coach's athletes with a `pending` opt-in (all athletes, not only the selected one).

- [ ] **Step 1: Failing tests** for the four branches. **Step 2:** FAIL → implement → PASS. **Step 3:** Manual with a second Google account as the athlete: opt in → after the coach opens the planner, the calendar appears in the athlete's Google Calendar list; opt out → it's removed. **Step 4:** Commit.

### Task 14: Final verification

- [ ] `npm test`, `npm run test:rules`, `npm run lint`, `npm run build` all pass.
- [ ] Full Hebrew pass: every planner screen in `he`, RTL layout correct, no English strings left.
- [ ] Walk through spec §2 goals 1–10 in the running app as coach and athlete; tick each one.
- [ ] Ask the coach before deploying: `npx -y firebase-tools@14 deploy --only firestore:rules --project gen-lang-client-0990613312`, then `npm run build` + hosting deploy.
