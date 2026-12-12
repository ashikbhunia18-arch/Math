import React, { useState } from 'react';
import {
  confirmPasswordReset,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  updateProfile,
} from 'firebase/auth';
import { CheckCircle2, Eye, EyeOff, KeyRound, Mail, X } from 'lucide-react';
import { auth, ensureAuthPersistence, googleProvider } from '../firebase/client';
import { t } from '../i18n/translations';
import { CLASS_LEVELS, type Language } from '../types/lms';
import { BrandLogo } from './BrandMark';

interface AuthModalProps {
  isOpen: boolean;
  initialMode: 'login' | 'signup' | 'forgot' | 'reset';
  resetOobCode?: string;
  lang: Language;
  onClose: (authenticated?: boolean) => void;
}

export function AuthModal({
  isOpen,
  initialMode,
  resetOobCode = '',
  lang,
  onClose,
}: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'signup' | 'forgot' | 'reset'>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [oobCode, setOobCode] = useState(resetOobCode);
  const [displayName, setDisplayName] = useState('');
  const [classLevel, setClassLevel] = useState<string>('Class 10');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  React.useEffect(() => {
    setMode(initialMode);
    if (resetOobCode) setOobCode(resetOobCode);
    setErrorMsg('');
    setInfoMsg('');
  }, [initialMode, resetOobCode, isOpen]);

  if (!isOpen) return null;

  const mapAuthError = (err: unknown): string => {
    const msg = err instanceof Error ? err.message : String(err);
    const host = typeof window !== 'undefined' ? window.location.hostname : '';
    if (msg.includes('auth/unauthorized-domain')) {
      return lang === 'bn'
        ? `এই ডোমেইন (${host}) থেকে Google লগইনের অনুমতি দেওয়া নেই। Firebase Console -> Authentication -> Settings -> Authorized domains-এ "${host}" যোগ করুন অথবা ইমেইল ও পাসওয়ার্ড দিয়ে লগইন করুন।`
        : `Domain "${host}" is not authorized for Google Sign-In. Add "${host}" in Firebase Console -> Authentication -> Settings -> Authorized domains, or sign in with Email & Password.`;
    }
    if (msg.includes('auth/popup-blocked')) {
      return lang === 'bn'
        ? 'ব্রাউজার থেকে পপআপ ব্লক করা হয়েছে। পপআপ অনুমতি (Allow) দিন অথবা ইমেইল ও পাসওয়ার্ড দিয়ে লগইন করুন।'
        : 'Sign-in popup was blocked by the browser. Please allow popups or sign in with Email & Password.';
    }
    if (msg.includes('auth/operation-not-allowed')) {
      return lang === 'bn'
        ? 'Firebase Console -> Authentication -> Sign-in method থেকে Email/Password চালু করুন অথবা Google দিয়ে লগইন করুন।'
        : 'Enable Email/Password provider in Firebase Console -> Authentication -> Sign-in method, or use Google Login.';
    }
    if (
      msg.includes('auth/invalid-credential') ||
      msg.includes('auth/wrong-password') ||
      msg.includes('auth/user-not-found')
    ) {
      return lang === 'bn' ? 'ইমেইল বা পাসওয়ার্ড সঠিক নয়।' : 'Invalid email or password.';
    }
    if (msg.includes('auth/email-already-in-use')) {
      return lang === 'bn' ? 'এই ইমেইল দিয়ে আগেই অ্যাকাউন্ট খোলা হয়েছে। লগইন করুন।' : 'An account already exists with this email. Please sign in.';
    }
    if (msg.includes('auth/weak-password')) {
      return lang === 'bn' ? 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।' : 'Password must be at least 6 characters.';
    }
    if (msg.includes('auth/too-many-requests')) {
      return lang === 'bn'
        ? 'অনেকবার চেষ্টা করা হয়েছে। কিছুক্ষণ অপেক্ষা করে আবার চেষ্টা করুন।'
        : 'Too many attempts. Please wait a few minutes and try again.';
    }
    if (msg.includes('auth/network-request-failed')) {
      return lang === 'bn'
        ? 'ইন্টারনেট সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।'
        : 'Network error. Please check your internet connection and try again.';
    }
    if (msg.includes('auth/popup-closed-by-user') || msg.includes('auth/cancelled-popup-request')) {
      return lang === 'bn' ? 'Google লগইন পপআপ বন্ধ করা হয়েছে।' : 'Google sign-in popup was closed.';
    }
    return msg;
  };

  const handleGoogleSignIn = async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      await ensureAuthPersistence();
      await signInWithPopup(auth, googleProvider);
      onClose(true);
    } catch (err) {
      const code = err instanceof Error ? err.message : String(err);
      const isTopWindow = (() => {
        try {
          return window.self === window.top;
        } catch {
          return false;
        }
      })();
      if (
        isTopWindow &&
        (code.includes('auth/popup-blocked') ||
          code.includes('auth/operation-not-supported-in-this-environment'))
      ) {
        try {
          await signInWithRedirect(auth, googleProvider);
          return;
        } catch (redirectErr) {
          setErrorMsg(mapAuthError(redirectErr));
        }
      } else {
        setErrorMsg(mapAuthError(err));
      }
    } finally {
      setLoading(false);
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg('');
    setInfoMsg('');
    try {
      if (mode === 'login') {
        await ensureAuthPersistence();
        await signInWithEmailAndPassword(auth, email.trim(), password);
        onClose(true);
      } else if (mode === 'signup') {
        const cleanName = displayName.trim();
        if (cleanName.length < 2) {
          throw new Error(lang === 'bn' ? 'অনুগ্রহ করে আপনার পূর্ণ নাম লিখুন।' : 'Please enter your full name.');
        }
        await ensureAuthPersistence();
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        await updateProfile(cred.user, { displayName: cleanName });
        localStorage.setItem('ns_pending_class', classLevel);
        await sendEmailVerification(cred.user).catch(() => {});
        setInfoMsg(
          lang === 'bn'
            ? 'অ্যাকাউন্ট তৈরি হয়েছে! আপনার ইমেইলে ভেরিফিকেশন লিংক পাঠানো হয়েছে।'
            : 'Account created! A verification link has been sent to your email.',
        );
        setTimeout(() => onClose(true), 1200);
      } else if (mode === 'forgot') {
        await sendPasswordResetEmail(auth, email.trim());
        setInfoMsg(
          lang === 'bn'
            ? 'পাসওয়ার্ড রিসেট লিংক আপনার ইমেইলে পাঠানো হয়েছে।'
            : 'Password reset instructions have been sent to your email.',
        );
      } else if (mode === 'reset') {
        if (!oobCode.trim()) {
          throw new Error(lang === 'bn' ? 'রিসেট কোড প্রয়োজন।' : 'Reset code is required.');
        }
        await confirmPasswordReset(auth, oobCode.trim(), newPassword);
        setInfoMsg(
          lang === 'bn'
            ? 'পাসওয়ার্ড সফলভাবে পরিবর্তন হয়েছে! এখন লগইন করুন।'
            : 'Password has been reset! You can now sign in.',
        );
        setMode('login');
      }
    } catch (err) {
      setErrorMsg(mapAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A1633]/70 backdrop-blur-sm p-4">
      <div className="relative w-full max-w-md bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="bg-[#0A1633] px-6 py-5 flex items-center justify-between">
          <BrandLogo dark size="sm" />
          <button
            type="button"
            onClick={() => onClose(false)}
            aria-label="Close modal"
            className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6">
          <h2 className="text-xl font-bold text-[#0A1633] mb-1">
            {mode === 'login' && t(lang, 'studentLoginTitle')}
            {mode === 'signup' && t(lang, 'studentSignupTitle')}
            {mode === 'forgot' && t(lang, 'forgotPassword')}
            {mode === 'reset' && t(lang, 'resetPassword')}
          </h2>
          <p className="text-sm text-slate-500 mb-5">
            {lang === 'bn'
              ? 'NEXT STEP-এ নিরাপদ অ্যাকাউন্ট ব্যবহার করুন। সকল নতুন অ্যাকাউন্ট স্টুডেন্ট হিসেবে নিবন্ধিত হয়।'
              : 'Sign in securely to NEXT STEP. All student accounts receive verified student privileges.'}
          </p>

          {(mode === 'login' || mode === 'signup') && (
            <>
              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={loading}
                className="w-full flex items-center justify-center gap-3 px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-sm font-semibold text-[#0A1633] transition-colors mb-4"
              >
                <svg className="w-5 h-5" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                  />
                </svg>
                {t(lang, 'googleLogin')}
              </button>

              <div className="relative flex py-2 items-center mb-4">
                <div className="flex-grow border-t border-slate-200" />
                <span className="flex-shrink mx-3 text-xs text-slate-400">
                  {lang === 'bn' ? 'অথবা ইমেইল ব্যবহার করুন' : 'or with email'}
                </span>
                <div className="flex-grow border-t border-slate-200" />
              </div>
            </>
          )}

          {errorMsg && (
            <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              {errorMsg}
            </div>
          )}

          {infoMsg && (
            <div className="mb-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-700 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{infoMsg}</span>
            </div>
          )}

          <form onSubmit={handleEmailAuth} className="space-y-3.5">
            {mode === 'signup' && (
              <>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t(lang, 'fullNameLabel')}
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder={lang === 'bn' ? 'যেমন: অর্ণব সেন' : 'e.g. Arnab Sen'}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-[#1D4ED8]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t(lang, 'classLabel')}
                  </label>
                  <select
                    value={classLevel}
                    onChange={(e) => setClassLevel(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:border-[#1D4ED8]"
                  >
                    {CLASS_LEVELS.map((cls) => (
                      <option key={cls} value={cls}>
                        {cls}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}

            {mode !== 'reset' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {t(lang, 'emailLabel')}
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                  <input
                    type="email"
                    required
                    maxLength={160}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="student@example.com"
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-[#1D4ED8]"
                  />
                </div>
              </div>
            )}

            {(mode === 'login' || mode === 'signup') && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {t(lang, 'passwordLabel')}
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-[#1D4ED8]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-700"
                    aria-label="Toggle password visibility"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}

            {mode === 'reset' && (
              <>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {lang === 'bn' ? 'রিসেট কোড (ইমেইল থেকে প্রাপ্ত)' : 'Reset Code (from email link)'}
                  </label>
                  <input
                    type="text"
                    required
                    value={oobCode}
                    onChange={(e) => setOobCode(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-[#1D4ED8]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {lang === 'bn' ? 'নতুন পাসওয়ার্ড' : 'New Password'}
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-[#1D4ED8]"
                  />
                </div>
              </>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-sm font-semibold transition-colors disabled:opacity-60"
            >
              {loading
                ? t(lang, 'loading')
                : mode === 'login'
                  ? t(lang, 'login')
                  : mode === 'signup'
                    ? t(lang, 'signup')
                    : mode === 'forgot'
                      ? t(lang, 'sendResetLink')
                      : t(lang, 'resetPassword')}
            </button>
          </form>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            {mode === 'login' ? (
              <>
                <button
                  type="button"
                  onClick={() => setMode('forgot')}
                  className="text-[#1D4ED8] hover:underline font-medium"
                >
                  {t(lang, 'forgotPassword')}
                </button>
                <button
                  type="button"
                  onClick={() => setMode('signup')}
                  className="text-[#0A1633] hover:underline font-semibold"
                >
                  {lang === 'bn' ? 'নতুন অ্যাকাউন্ট খুলুন' : 'Create an account'}
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setMode('login')}
                  className="text-[#1D4ED8] hover:underline font-semibold"
                >
                  {lang === 'bn' ? 'লগইনে ফিরে যান' : 'Back to Login'}
                </button>
                {mode === 'forgot' && (
                  <button
                    type="button"
                    onClick={() => setMode('reset')}
                    className="text-slate-600 hover:underline"
                  >
                    {lang === 'bn' ? 'রিসেট কোড আছে?' : 'Have a reset code?'}
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
