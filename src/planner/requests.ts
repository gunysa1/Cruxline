import type { ChangeRequest, PlannedSession } from './types';

export type RequestResolution =
  | { kind: 'missing' }
  /** No sessions named: the coach edits the week by hand, approving only marks it done. */
  | { kind: 'dayLevel' }
  | { kind: 'oneClick'; session: PlannedSession; patch: Pick<PlannedSession, 'date' | 'startTime' | 'endTime'> }
  | { kind: 'manual'; sessions: PlannedSession[] };

/** A session may only be acted on for the athlete who owns it. */
export function belongsToRequester(req: Pick<ChangeRequest, 'athleteId'>, s: Pick<PlannedSession, 'athleteId'>): boolean {
  return s.athleteId === req.athleteId;
}

/** How a coach can act on a change request given the athlete's current sessions. */
export function resolveRequest(req: ChangeRequest, sessions: PlannedSession[]): RequestResolution {
  if (req.sessionIds.length === 0) return { kind: 'dayLevel' };
  const live = req.sessionIds
    .map((id) => sessions.find((s) => s.id === id))
    .filter((s): s is PlannedSession => !!s && s.status === 'confirmed' && belongsToRequester(req, s));
  if (live.length === 0) return { kind: 'missing' };
  if (live.length === 1 && req.sessionIds.length === 1 && req.proposedDate) {
    const session = live[0];
    const startTime = req.proposedStartTime || session.startTime;
    const endTime = req.proposedEndTime || session.endTime;
    // A partial proposal merged with the session's other time may not make sense.
    if (endTime && (!startTime || endTime <= startTime)) return { kind: 'manual', sessions: live };
    return { kind: 'oneClick', session, patch: { date: req.proposedDate, startTime, endTime } };
  }
  return { kind: 'manual', sessions: live };
}
