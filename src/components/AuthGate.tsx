import React, { useState } from 'react';
import { ArrowRight, CheckCircle2, KeyRound, ShieldCheck, Users } from 'lucide-react';
import { Logo } from './Logo';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import {
  claimAthleteInvite,
  createCoachTeamWorkspace,
  lookupInviteCode,
} from '../firebase/firestoreService';
import type { GradeScale, Invite } from '../types/climbing';

export function AuthGate() {
  const { user, signInWithGoogle, signOut, refreshAccount } = useAuth();
  const { lang, setLang, t } = useLanguage();
  const [roleTab, setRoleTab] = useState<'coach' | 'athlete'>('coach');
  const [teamName, setTeamName] = useState(
    lang === 'he' ? 'נבחרת הטיפוס התחרותית' : 'Granite Comp Squad'
  );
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
      setError(err instanceof Error ? err.message : t('errGoogleSignIn'));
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
      setError(err instanceof Error ? err.message : t('errCreateTeam'));
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyInvite = async () => {
    setError(null);
    setInvitePreview(null);
    if (!inviteCode.trim()) {
      setError(
        lang === 'he'
          ? 'הזן את קוד ההזמנה שקיבלת מהמאמן.'
          : 'Enter the invite code provided by your coach.'
      );
      return;
    }
    setBusy(true);
    try {
      const found = await lookupInviteCode(inviteCode);
      if (!found) {
        setError(
          lang === 'he'
            ? 'קוד הזמנה לא נמצא. בדוק את האיות ונסה שוב.'
            : 'No athlete invite found for that code. Check spelling and try again.'
        );
      } else if (found.claimedByUid && found.claimedByUid !== user?.uid) {
        setError(
          lang === 'he'
            ? 'קוד הזמנה זה כבר מומש על ידי חשבון ספורטאי אחר.'
            : 'This invite code has already been claimed by another athlete.'
        );
      } else {
        setInvitePreview(found);
        if (!athleteDisplayName) setAthleteDisplayName(found.athleteName);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('errVerifyInvite'));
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
      setError(err instanceof Error ? err.message : t('errClaimAthlete'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center px-6 py-12">
      <div className="max-w-4xl w-full mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        <div className="lg:col-span-5 bg-slate-900 text-white rounded-xl p-8 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2.5 text-white">
              <div className="flex items-center gap-2.5">
                <Logo className="w-8 h-8" />
                <span className="font-display text-xl font-semibold tracking-tight">{t('brand')}</span>
              </div>
              <div className="flex items-center gap-1 p-0.5 bg-slate-800 rounded-md">
                <button
                  type="button"
                  onClick={() => setLang('en')}
                  className={`px-2 py-1 text-[11px] font-medium rounded cursor-pointer ${
                    lang === 'en' ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  EN
                </button>
                <button
                  type="button"
                  onClick={() => setLang('he')}
                  className={`px-2 py-1 text-[11px] font-medium rounded cursor-pointer ${
                    lang === 'he' ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  עברית
                </button>
              </div>
            </div>
            <h1 className="font-display text-3xl font-semibold tracking-tight mt-8 text-balance leading-tight">
              {t('authHeroTitle')}
            </h1>
            <p className="text-slate-300 text-sm leading-relaxed mt-4">{t('authHeroDesc')}</p>
          </div>

          <div className="mt-10 pt-6 border-t border-slate-800 space-y-3 text-xs text-slate-300">
            <div className="flex items-center gap-2.5">
              <Users className="w-4 h-4 text-blue-400 shrink-0" />
              <span>{t('authBullet1')}</span>
            </div>
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="w-4 h-4 text-blue-400 shrink-0" />
              <span>{t('authBullet2')}</span>
            </div>
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-blue-400 shrink-0" />
              <span>{t('authBullet3')}</span>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-8 flex flex-col justify-center">
          {!user ? (
            <div>
              <h2 className="font-display text-2xl font-semibold text-slate-900">
                {t('signInTitle')}
              </h2>
              <p className="text-sm text-slate-600 mt-2">{t('signInDesc')}</p>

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
                <span>{busy ? t('connecting') : t('continueGoogle')}</span>
              </button>
            </div>
          ) : (
            <div>
              <div className="flex items-center justify-between gap-4 pb-5 border-b border-slate-200">
                <div>
                  <h2 className="font-display text-xl font-semibold text-slate-900">
                    {t('completeSetup')}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {t('signedInAs')} <span dir="ltr">{user.email || user.displayName}</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={signOut}
                  className="text-xs font-medium text-slate-600 hover:text-slate-900 underline cursor-pointer whitespace-nowrap"
                >
                  {t('switchAccount')}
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
                  {t('iamCoach')}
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
                  {t('iamAthlete')}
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
                      {t('teamNameLabel')}
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={80}
                      value={teamName}
                      onChange={(e) => setTeamName(e.target.value)}
                      placeholder={t('teamNamePlaceholder')}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">
                        {t('coachDisplayName')}
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={80}
                        value={coachName}
                        onChange={(e) => setCoachName(e.target.value)}
                        placeholder={t('yourNamePlaceholder')}
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">
                        {t('defaultGradeScale')}
                      </label>
                      <select
                        value={gradeScale}
                        onChange={(e) => setGradeScale(e.target.value as GradeScale)}
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent"
                      >
                        <option value="v_scale">{t('vScaleOption')}</option>
                        <option value="font">{t('fontOption')}</option>
                      </select>
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    <span>{busy ? t('creatingWorkspace') : t('createWorkspaceBtn')}</span>
                    <ArrowRight className="w-4 h-4 rtl:rotate-180" />
                  </button>
                </form>
              ) : (
                <form onSubmit={handleJoinAsAthlete} className="mt-5 space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      {t('athleteInviteCode')}
                    </label>
                    <div className="flex gap-2">
                      <div className="relative flex-1">
                        <KeyRound className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          required
                          dir="ltr"
                          maxLength={24}
                          value={inviteCode}
                          onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                          placeholder="CRX7A9K2M4QX8P"
                          className="w-full ps-9 pe-3 py-2 rounded-lg border border-slate-200 font-mono text-sm uppercase text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={handleVerifyInvite}
                        disabled={busy}
                        className="px-4 py-2 rounded-lg border border-slate-200 bg-slate-50 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer whitespace-nowrap"
                      >
                        {t('verifyCode')}
                      </button>
                    </div>
                  </div>

                  {invitePreview && (
                    <div className="p-3.5 rounded-lg border border-emerald-200 bg-emerald-50 text-xs text-emerald-900 space-y-1">
                      <div className="font-semibold">
                        {t('matchedProfile')} {invitePreview.athleteName}
                      </div>
                      <div className="text-emerald-700">
                        {t('squadLabel')} {invitePreview.teamName} · {t('codeLabel')}{' '}
                        <span dir="ltr" className="font-mono">{invitePreview.inviteCode}</span>
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      {t('yourDisplayName')}
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={80}
                      value={athleteDisplayName}
                      onChange={(e) => setAthleteDisplayName(e.target.value)}
                      placeholder={t('yourNamePlaceholder')}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={busy || !inviteCode.trim()}
                    className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    <span>{busy ? t('joiningSquad') : t('joinTeamBtn')}</span>
                    <ArrowRight className="w-4 h-4 rtl:rotate-180" />
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
      <nav className="max-w-4xl w-full mx-auto mt-6 flex justify-center gap-4 text-xs text-slate-500">
        <a href="/privacy" className="hover:text-slate-900 underline-offset-2 hover:underline">
          {t('privacyPolicy')}
        </a>
        <a href="/terms" className="hover:text-slate-900 underline-offset-2 hover:underline">
          {t('termsOfService')}
        </a>
      </nav>
    </div>
  );
}
