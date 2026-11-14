# Cruxline Firestore Security Specification

## 1. Data Invariants
1. **User Isolation & PII Separation**: Email addresses are strictly isolated inside `/users/{uid}/private/info` and are readable/writable only by the owning UID or verified admin. Public `/users/{uid}` documents contain no email or phone PII.
2. **Role Integrity**: No user may self-assign `role: "coach"` without atomically owning the referenced `/teams/{teamId}` (`coachId == request.auth.uid`), and no user may self-assign `role: "athlete"` without a valid, unclaimed (or self-claimed) `/invites/{inviteCode}` matching `teamId` and `athleteId`.
3. **Team Ownership (Master Gate)**: All subcollections (`/athletes`, `/sessions`, `/benchmarks`, `/mesocycles`) verify parent `/teams/{teamId}` existence on creation and restrict full coach writes to `team.coachId == request.auth.uid`.
4. **Tiered Athlete Permissions**: Claimed athletes (`linkedUid == request.auth.uid`) can read their own athlete profile, their team's mesocycles assigned to them (`request.auth.uid in resource.data.assignedUids`), and create/read their own sessions (`authorUid == request.auth.uid && athleteUid == request.auth.uid`) and update ONLY `athleteFeedback` (and session workout fields on sessions they authored) without mutating `coachComments`, `coachId`, or `athleteId`.
5. **Query Security (Zero Client Delegation)**: Every `allow list` rule strictly evaluates `resource.data` directly against `request.auth.uid` with zero `get()` or `exists()` calls.
6. **Temporal & Volumetric Integrity**: Every `createdAt` and `updatedAt` equals `request.time`; `createdAt` and ownership IDs are immutable after creation; every string and bounded array enforces explicit `.size()` constraints.

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **Unverified Email Write**: Authenticated user with `email_verified: false` attempts to create `/teams/team1`.
2. **Coach Role Spoofing**: Non-coach user attempts to create `/users/attackerUid` with `role: "coach"` pointing to a team owned by another UID.
3. **Ghost Field Shadow Update**: Coach updates `/teams/team1/athletes/a1` adding an unexpected `"isPro": true` field.
4. **ID Poisoning (1.5KB Junk ID)**: Attacker attempts `setDoc` on `/teams/<1500-char-id>` or `/teams/team1/sessions/bad$id!`.
5. **Oversized String Exhaustion**: Athlete submits `athleteFeedback` of 5,000 characters (exceeding 1,500-char max).
6. **Unbounded Array Attack**: User submits `exercisesOrRoutes` array with 100 items (exceeding max 40).
7. **Timestamp Forgery**: User submits `createdAt` set to a past date instead of `request.time`.
8. **Cross-Athlete Session Spoofing**: Athlete A creates a session in `/teams/team1/sessions/s99` with `athleteId` belonging to Athlete B or `authorUid != request.auth.uid`.
9. **Coach Comment Overwrite by Athlete**: Athlete A updates a coach-authored session attempting to modify `coachComments`.
10. **Invite Hijack**: Athlete B attempts to claim `/invites/CODE123` that already has `claimedByUid == athleteAUid`.
11. **PII Blanket Read**: Athlete A attempts `getDoc` on `/users/coachUid/private/info`.
12. **Unscoped List Query**: Authenticated outsider attempts `getDocs(collection(db, 'teams', 'team1', 'sessions'))` without matching `coachId` or `athleteUid`.
