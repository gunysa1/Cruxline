import React, { useState } from 'react';
import { ArrowRight, CheckCircle2, KeyRound, Mountain, ShieldCheck, Users } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  claimAthleteInvite,
  createCoachTeamWorkspace,
  lookupInviteCode,
} from '../firebase/firestoreService';
import type { GradeScale, Invite } from '../types/climbing';

export function AuthGate() {
  const { user, signInWithGoogle, signOut, refreshAccount } = useAuth();
  const [roleTab, setRoleTab] = useState<'coach' | 'athlete'>('coach');
  const [teamName, setTeamName] = useState('Granite Comp Squad');
  const [coachName, setCoachName] = useState(user?.displayName || '');
  const [gradeScale, setGradeScale] = useState<GradeScale>('v_scale');

  const [inviteCode, setInviteCode] = useState('');
  const [invitePreview, setInvitePreview] = useState<Invite | null>(null);
  const [athleteDisplayName, setAthleteDisplayName] = useState(user?.displayName || '');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleGoogleSignIn = async () => {
    setError(null);
    setBusy(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in with Google.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateCoachTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setError(null);
    setBusy(true);
    try {
      await createCoachTeamWorkspace({
        uid: user.uid,
        displayName: coachName || user.displayName || 'Head Coach',
        email: user.email || '',
        teamName,
        defaultGradeScale: gradeScale,
      });
      await refreshAccount();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create team workspace.');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyInvite = async () => {
    setError(null);
    setInvitePreview(null);
    if (!inviteCode.trim()) {
      setError('Enter the invite code provided by your coach.');
      return;
    }
    setBusy(true);
    try {
      const found = await lookupInviteCode(inviteCode);
      if (!found) {
        setError('No athlete invite found for that code. Check spelling and try again.');
      } else if (found.claimedByUid && found.claimedByUid !== user?.uid) {
        setError('This invite code has already been claimed by another athlete.');
      } else {
        setInvitePreview(found);
        if (!athleteDisplayName) setAthleteDisplayName(found.athleteName);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to verify invite code.');
    } finally {
      setBusy(false);
    }
  };

  const handleJoinAsAthlete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setError(null);
    setBusy(true);
    try {
      await claimAthleteInvite({
        uid: user.uid,
        displayName: athleteDisplayName || user.displayName || 'Athlete',
        email: user.email || '',
        inviteCode,
      });
      await refreshAccount();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to claim athlete profile.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center px-6 py-12">
      <div className="max-w-4xl w-full mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        <div className="lg:col-span-5 bg-slate-900 text-white rounded-xl p-8 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2.5 text-white">
              <Mountain className="w-6 h-6 text-blue-400" />
              <span className="font-display text-xl font-semibold tracking-tight">Cruxline</span>
            </div>
            <h1 className="font-display text-3xl font-semibold tracking-tight mt-8 text-balance leading-tight">
              Precision bouldering telemetry for your competitive squad.
            </h1>
            <p className="text-slate-300 text-sm leading-relaxed mt-4">
              Manage individual climber profiles, monitor acute-to-chronic RPE workload, track
              fingerboard strength benchmarks, and prescribe weekly mesocycles in one shared portal.
            </p>
          </div>

          <div className="mt-10 pt-6 border-t border-slate-800 space-y-3 text-xs text-slate-300">
            <div className="flex items-center gap-2.5">
              <Users className="w-4 h-4 text-blue-400 shrink-0" />
              <span>Coach command center for up to 10+ squad athletes</span>
            </div>
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="w-4 h-4 text-blue-400 shrink-0" />
              <span>Role-isolated athlete portal via invite codes</span>
            </div>
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-blue-400 shrink-0" />
              <span>Dual V-Scale &amp; Font grade tracking with sRPE load</span>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-8 flex flex-col justify-center">
          {!user ? (
            <div>
              <h2 className="font-display text-2xl font-semibold text-slate-900">
                Sign in to your workspace
              </h2>
              <p className="text-sm text-slate-600 mt-2">
                Use your Google account to create a new coaching squad or join an existing team with
                an athlete invite code.
              </p>

              {error && (
                <div className="mt-5 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                  {error}
                </div>
              )}

              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={busy}
                className="mt-6 w-full flex items-center justify-center gap-3 px-4 py-3 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 transition-colors disabled:opacity-50 cursor-pointer"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="currentColor"
                    d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27c3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10c5.35 0 9.25-3.67 9.25-9.09c0-1.15-.15-1.81-.15-1.81Z"
                  />
                </svg>
                <span>{busy ? 'Connecting...' : 'Continue with Google'}</span>
              </button>
            </div>
          ) : (
            <div>
              <div className="flex items-center justify-between gap-4 pb-5 border-b border-slate-200">
                <div>
                  <h2 className="font-display text-xl font-semibold text-slate-900">
                    Complete workspace setup
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Signed in as {user.email || user.displayName}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={signOut}
                  className="text-xs font-medium text-slate-600 hover:text-slate-900 underline cursor-pointer whitespace-nowrap"
                >
                  Switch account
                </button>
              </div>

              <div className="mt-5 flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => {
                    setRoleTab('coach');
                    setError(null);
                  }}
                  className={`flex-1 py-2 px-3 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    roleTab === 'coach'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  I am a Coach
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRoleTab('athlete');
                    setError(null);
                  }}
                  className={`flex-1 py-2 px-3 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    roleTab === 'athlete'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  I am an Athlete
                </button>
              </div>

              {error && (
                <div className="mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                  {error}
                </div>
              )}

              {roleTab === 'coach' ? (
                <form onSubmit={handleCreateCoachTeam} className="mt-5 space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Squad or Team Name
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={80}
                      value={teamName}
                      onChange={(e) => setTeamName(e.target.value)}
                      placeholder="e.g. Granite Youth Comp Squad"
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">
                        Coach Display Name
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={80}
                        value={coachName}
                        onChange={(e) => setCoachName(e.target.value)}
                        placeholder="Your name"
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">
                        Default Grade Scale
                      </label>
                      <select
                        value={gradeScale}
                        onChange={(e) => setGradeScale(e.target.value as GradeScale)}
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent"
                      >
                        <option value="v_scale">V-Scale (V0 – V17)</option>
                        <option value="font">Fontainebleau (4 – 9A)</option>
                      </select>
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    <span>{busy ? 'Creating Workspace...' : 'Create Coaching Workspace'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </form>
              ) : (
                <form onSubmit={handleJoinAsAthlete} className="mt-5 space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Athlete Invite Code
                    </label>
                    <div className="flex gap-2">
                      <div className="relative flex-1">
                        <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          required
                          maxLength={24}
                          value={inviteCode}
                          onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                          placeholder="e.g. CRX7A9K2"
                          className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 font-mono text-sm uppercase text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={handleVerifyInvite}
                        disabled={busy}
                        className="px-4 py-2 rounded-lg border border-slate-200 bg-slate-50 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer whitespace-nowrap"
                      >
                        Verify Code
                      </button>
                    </div>
                  </div>

                  {invitePreview && (
                    <div className="p-3.5 rounded-lg border border-emerald-200 bg-emerald-50 text-xs text-emerald-900 space-y-1">
                      <div className="font-semibold">
                        Matched profile: {invitePreview.athleteName}
                      </div>
                      <div className="text-emerald-700">
                        Squad: {invitePreview.teamName} · Code {invitePreview.inviteCode}
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Your Display Name
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={80}
                      value={athleteDisplayName}
                      onChange={(e) => setAthleteDisplayName(e.target.value)}
                      placeholder="Your name"
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={busy || !inviteCode.trim()}
                    className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    <span>{busy ? 'Joining Squad...' : 'Join Team & Open Athlete Portal'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
