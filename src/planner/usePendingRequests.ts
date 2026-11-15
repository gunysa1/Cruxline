import { useEffect, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { getPlannerDb } from './plannerService';
import type { ChangeRequest } from './types';

/** Coach-wide pending change requests, as a count per athleteId. */
export function usePendingRequestCounts(teamId: string, enabled: boolean): Record<string, number> {
  const [state, setState] = useState<{ key: string; counts: Record<string, number> }>({ key: '', counts: {} });
  const key = enabled && teamId ? teamId : '';
  useEffect(() => {
    if (!key) return;
    let unsub: (() => void) | undefined;
    let cancelled = false;
    getPlannerDb()
      .then((db) => {
        if (cancelled) return;
        unsub = onSnapshot(
          query(collection(db, 'teams', key, 'changeRequests'), where('status', '==', 'pending')),
          (snap) => {
            const counts: Record<string, number> = {};
            for (const d of snap.docs) {
              const id = (d.data() as ChangeRequest).athleteId;
              counts[id] = (counts[id] ?? 0) + 1;
            }
            setState({ key, counts });
          },
          (err) => console.error('pending requests subscription failed', err),
        );
      })
      .catch((err) => console.error('planner db unavailable', err));
    return () => {
      cancelled = true;
      unsub?.();
    };
  }, [key]);
  return key && state.key === key ? state.counts : {};
}
