import type { ChangeRequest, PlannedSession } from './types';

export type RequestResolution =
  | { kind: 'missing' }
  | { kind: 'oneClick'; session: PlannedSession; patch: Pick<PlannedSession, 'date' | 'startTime' | 'endTime'> }
  | { kind: 'manual'; sessions: PlannedSession[] };

/** How a coach can act on a change request given the athlete's current sessions. */
export function resolveRequest(req: ChangeRequest, sessions: PlannedSession[]): RequestResolution {
  const live = req.sessionIds
    .map((id) => sessions.find((s) => s.id === id))
    .filter((s): s is PlannedSession => !!s && s.status === 'confirmed');
  if (live.length === 0) return { kind: 'missing' };
  if (live.length === 1 && req.sessionIds.length === 1 && req.proposedDate) {
    const session = live[0];
    return {
      kind: 'oneClick',
      session,
      patch: {
        date: req.proposedDate,
        startTime: req.proposedStartTime || session.startTime,
        endTime: req.proposedEndTime || session.endTime,
      },
    };
  }
  return { kind: 'manual', sessions: live };
}
