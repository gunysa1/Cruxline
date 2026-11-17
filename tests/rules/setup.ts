import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc, Timestamp, type Firestore } from 'firebase/firestore';

export const PROJECT_ID = 'demo-cruxline';
export const TEAM = 'team1';
export const COACH = 'coach1';
export const ATH1 = 'ath1';
export const ATH2 = 'ath2';
export const A1 = 'a1';
export const A2 = 'a2';

export function createEnv(): Promise<RulesTestEnvironment> {
  return initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: { rules: readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf8') },
  });
}

/** A Firestore handle for a signed-in, email-verified user. */
export function dbAs(env: RulesTestEnvironment, uid: string, emailVerified = true): Firestore {
  return env.authenticatedContext(uid, { email_verified: emailVerified }).firestore() as unknown as Firestore;
}

/** Seeds docs with rules disabled. */
export async function seedDocs(env: RulesTestEnvironment, docs: Record<string, Record<string, unknown>>): Promise<void> {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore() as unknown as Firestore;
    for (const [path, data] of Object.entries(docs)) {
      await setDoc(doc(db, path), data);
    }
  });
}

/** Team `team1` (coach1) with athlete a1 linked to ath1 and athlete a2 linked to ath2. */
export async function seedTeam(env: RulesTestEnvironment): Promise<void> {
  const now = Timestamp.now();
  await seedDocs(env, {
    [`teams/${TEAM}`]: { id: TEAM, name: 'Team', coachId: COACH, coachName: 'Coach', defaultGradeScale: 'v_scale', createdAt: now, updatedAt: now },
    [`teams/${TEAM}/athletes/${A1}`]: { id: A1, teamId: TEAM, coachId: COACH, linkedUid: ATH1, name: 'A One' },
    [`teams/${TEAM}/athletes/${A2}`]: { id: A2, teamId: TEAM, coachId: COACH, linkedUid: ATH2, name: 'A Two' },
  });
}
