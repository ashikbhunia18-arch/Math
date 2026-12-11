import React, { useState } from 'react';
import { reload, sendEmailVerification } from 'firebase/auth';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import {
  Bell,
  CheckCircle2,
  Download,
  FileText,
  Lock,
  Play,
  ShieldCheck,
  User,
  Video,
} from 'lucide-react';
import { auth, db } from '../firebase/client';
import { resolvePlayableMediaUrl } from '../utils/mediaUpload';
import { t } from '../i18n/translations';
import { NextStepVideoPlayer } from './NextStepVideoPlayer';
import {
  ADMIN_EMAIL,
  CLASS_LEVELS,
  type AppNotification,
  type Course,
  type Enrollment,
  type Language,
  type Recording,
  type StudyMaterial,
  type UserProfile,
} from '../types/lms';

export function StudyMaterialsView({
  lang,
  materials,
  courses,
  enrollments,
  user,
}: {
  lang: Language;
  materials: StudyMaterial[];
  courses: Course[];
  enrollments: Enrollment[];
  user: UserProfile;
}) {
  const [err, setErr] = useState('');
  const isAdmin = user.role === 'admin' && user.email === ADMIN_EMAIL && user.emailVerified;
  const enrolledSet = new Set(
    enrollments.filter((e) => e.userId === user.uid && e.status === 'active').map((e) => e.courseId),
  );

  const openMaterial = async (mat: StudyMaterial) => {
    setErr('');
    const course = courses.find((c) => c.id === mat.courseId);
    const allowed = isAdmin || mat.isFree || course?.isFree || enrolledSet.has(mat.courseId);
    if (!allowed) {
      setErr(
        lang === 'bn'
          ? 'এই স্টাডি ম্যাটেরিয়ালটি দেখতে সংশ্লিষ্ট কোর্সে এনরোল করুন।'
          : 'Enroll in the course to download this study material.',
      );
      return;
    }
    const directUrl = resolvePlayableMediaUrl(mat.fileUrl);
    if (!directUrl) {
      setErr(
        lang === 'bn'
          ? 'এই স্টাডি ম্যাটেরিয়ালের ডাইরেক্ট লিংক পাওয়া যায়নি। অ্যাডমিনকে নতুন করে আপলোড করতে বলুন।'
          : 'Direct file URL unavailable. Please ask Admin to update this material URL.',
      );
      return;
    }
    const a = document.createElement('a');
    a.href = directUrl;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.click();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#0A1633]">{t(lang, 'navMaterials')}</h1>
        <p className="text-sm text-slate-600 mt-1">
          {lang === 'bn'
            ? 'পিডিএফ নোটস, অধ্যায়ভিত্তিক নোটস, প্র্যাকটিস শিট এবং ওয়ার্কশিট'
            : 'PDF notes, chapter notes, practice sheets, worksheets, and image resources'}
        </p>
      </div>
      {err && <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">{err}</div>}
      {materials.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
          {lang === 'bn' ? 'কোনো স্টাডি ম্যাটেরিয়াল আপলোড করা হয়নি।' : 'No study materials uploaded yet.'}
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {materials.map((mat) => {
            const course = courses.find((c) => c.id === mat.courseId);
            const allowed = isAdmin || mat.isFree || course?.isFree || enrolledSet.has(mat.courseId);
            return (
              <div key={mat.id} className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
                <div>
                  <div className="text-xs text-[#1D4ED8] font-semibold mb-1">
                    {course ? `${course.classLevel} · ${course.subject}` : mat.materialType}
                  </div>
                  <h3 className="text-sm font-bold text-[#0A1633]">
                    {lang === 'bn' && mat.titleBn ? mat.titleBn : mat.title}
                  </h3>
                  <div className="text-xs text-slate-500 mt-1">{mat.fileName}</div>
                </div>
                <button
                  onClick={() => openMaterial(mat)}
                  className="mt-4 w-full py-2 rounded-lg border border-slate-300 hover:border-[#1D4ED8] text-xs font-semibold text-[#0A1633] flex items-center justify-center gap-1.5"
                >
                  {allowed ? <Download className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                  {allowed ? (lang === 'bn' ? 'ডাউনলোড / দেখুন' : 'Open Material') : (lang === 'bn' ? 'লক করা' : 'Locked')}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function RecordedClassesView({
  lang,
  recordings,
  courses,
  enrollments,
  user,
}: {
  lang: Language;
  recordings: Recording[];
  courses: Course[];
  enrollments: Enrollment[];
  user: UserProfile;
}) {
  const [activeRec, setActiveRec] = useState<Recording | null>(null);
  const [streamUrl, setStreamUrl] = useState('');
  const [err, setErr] = useState('');

  const isAdmin = user.role === 'admin' && user.email === ADMIN_EMAIL && user.emailVerified;
  const visibleRecordings = recordings.filter((r) => isAdmin || r.isPublished);
  const enrolledSet = new Set(
    enrollments.filter((e) => e.userId === user.uid && e.status === 'active').map((e) => e.courseId),
  );

  const playRecording = async (rec: Recording) => {
    setErr('');
    const course = courses.find((c) => c.id === rec.courseId);
    if (!isAdmin && !course?.isFree && !enrolledSet.has(rec.courseId)) {
      setErr(lang === 'bn' ? 'এই রেকর্ডিং দেখতে কোর্সে এনরোল করুন।' : 'Enroll in the course to watch this recording.');
      return;
    }
    const directUrl = resolvePlayableMediaUrl(rec.storagePath);
    if (!directUrl) {
      setErr(
        lang === 'bn'
          ? 'এই রেকর্ডিংয়ের ডাইরেক্ট ভিডিও লিংক পাওয়া যায়নি। অ্যাডমিনকে নতুন লিংক যোগ করতে বলুন।'
          : 'Direct recording URL unavailable. Please ask Admin to update the recording URL.',
      );
      return;
    }
    setActiveRec(rec);
    setStreamUrl(directUrl);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0A1633]">
            {t(lang, 'navRecordedClasses')}
          </h1>
          <p className="text-sm text-slate-600 mt-1 font-mono-num">
            {visibleRecordings.length} {lang === 'bn' ? 'টি রেকর্ডিং' : 'recordings'}
          </p>
        </div>
      </div>

      {err && <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">{err}</div>}

      {activeRec && streamUrl && (
        <div className="bg-[#0A1633] rounded-2xl overflow-hidden border border-slate-800">
          <div className="px-5 py-3 text-white text-sm font-bold flex items-center justify-between">
            <span>{activeRec.title}</span>
            <button onClick={() => setActiveRec(null)} className="text-xs text-blue-300">
              {t(lang, 'cancel')}
            </button>
          </div>
          <NextStepVideoPlayer src={streamUrl} title={activeRec.title} />
        </div>
      )}

      {visibleRecordings.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
          <Video className="w-8 h-8 text-slate-400 mx-auto mb-2" />
          {t(lang, 'noRecordings')}
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {visibleRecordings.map((rec) => {
            const course = courses.find((c) => c.id === rec.courseId);
            return (
              <div key={rec.id} className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
                <div>
                  <div className="text-xs text-slate-500 mb-1">
                    {course?.title || rec.courseId} · {rec.status}
                  </div>
                  <h3 className="text-sm font-bold text-[#0A1633]">
                    {lang === 'bn' && rec.titleBn ? rec.titleBn : rec.title}
                  </h3>
                  {rec.status === 'processing' && (
                    <p className="text-xs text-amber-700 mt-2">{t(lang, 'recordingProcessing')}</p>
                  )}
                </div>
                {rec.status === 'completed' && rec.storagePath && (
                  <button
                    type="button"
                    onClick={() => playRecording(rec)}
                    className="mt-4 w-full py-2 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-semibold flex items-center justify-center gap-1.5"
                  >
                    <Play className="w-3.5 h-3.5" />
                    {t(lang, 'watchRecording')}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function NotificationsView({
  lang,
  notifications,
  user,
}: {
  lang: Language;
  notifications: AppNotification[];
  user: UserProfile;
}) {
  const myNotifs = notifications.filter((n) => n.userId === user.uid || n.userId === 'all');

  const markRead = async (n: AppNotification) => {
    if (n.isRead || n.userId !== user.uid) return;
    await updateDoc(doc(db, 'notifications', n.id), { isRead: true }).catch(() => {});
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <h1 className="font-display text-2xl font-bold text-[#0A1633] flex items-center gap-2">
        <Bell className="w-6 h-6 text-[#1D4ED8]" />
        {t(lang, 'navNotifications')}
      </h1>
      {myNotifs.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
          {lang === 'bn' ? 'কোনো নোটিফিকেশন নেই।' : 'No notifications yet.'}
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
          {myNotifs.map((n) => (
            <div
              key={n.id}
              onClick={() => markRead(n)}
              className={`p-5 cursor-pointer hover:bg-slate-50 ${!n.isRead && n.userId === user.uid ? 'bg-blue-50/40' : ''}`}
            >
              <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
                <span>{n.type.replace(/_/g, ' ')}</span>
                {!n.isRead && n.userId === user.uid && (
                  <span className="text-[#1D4ED8] font-semibold">Unread</span>
                )}
              </div>
              <div className="text-sm font-bold text-[#0A1633]">
                {lang === 'bn' && n.titleBn ? n.titleBn : n.title}
              </div>
              <div className="text-xs text-slate-600 mt-1">
                {lang === 'bn' && n.messageBn ? n.messageBn : n.message}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function StudentAccountView({
  user,
  lang,
  onToggleLang,
  onLogout,
}: {
  user: UserProfile;
  lang: Language;
  onToggleLang: (lang: Language) => void;
  onLogout: () => void;
}) {
  const [displayName, setDisplayName] = useState(user.displayName);
  const [classLevel, setClassLevel] = useState(user.classLevel || 'Class 10');
  const [phone, setPhone] = useState(user.phone || '');
  const [saving, setSaving] = useState(false);
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMsg('');
    try {
      await updateDoc(doc(db, 'users', user.uid), {
        displayName: displayName.trim().slice(0, 120),
        classLevel,
        phone: phone.trim().slice(0, 32),
        preferredLanguage: lang,
        updatedAt: serverTimestamp(),
      });
      setMsg(lang === 'bn' ? 'প্রোফাইল আপডেট হয়েছে।' : 'Profile updated.');
    } catch (err) {
      setMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleResendVerify = async () => {
    if (!auth.currentUser || verifyBusy) return;
    setVerifyBusy(true);
    setMsg('');
    try {
      await sendEmailVerification(auth.currentUser);
      setMsg(lang === 'bn' ? 'ভেরিফিকেশন ইমেইল পাঠানো হয়েছে।' : 'Verification email sent.');
    } catch (err) {
      setMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setVerifyBusy(false);
    }
  };

  const handleRefreshVerify = async () => {
    if (!auth.currentUser || verifyBusy) return;
    setVerifyBusy(true);
    setMsg('');
    try {
      await reload(auth.currentUser);
      if (auth.currentUser.emailVerified) {
        await updateDoc(doc(db, 'users', user.uid), {
          emailVerified: true,
          updatedAt: serverTimestamp(),
        });
        window.location.reload();
      } else {
        setMsg(
          lang === 'bn'
            ? 'ইমেইল এখনো ভেরিফাই হয়নি। আপনার ইনবক্স/স্প্যাম ফোল্ডার দেখুন।'
            : 'Email is not verified yet. Please check your inbox or spam folder.',
        );
      }
    } catch (err) {
      setMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setVerifyBusy(false);
    }
  };

  return (
    <div className="max-w-2xl space-y-6">
      <h1 className="font-display text-2xl font-bold text-[#0A1633] flex items-center gap-2">
        <User className="w-6 h-6 text-[#1D4ED8]" />
        {t(lang, 'navAccount')}
      </h1>

      {!user.emailVerified && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-5 space-y-3">
          <div className="text-sm font-bold text-amber-900">{t(lang, 'verifyEmailTitle')}</div>
          <p className="text-xs text-amber-800">{t(lang, 'verifyEmailDesc')}</p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={verifyBusy}
              onClick={handleResendVerify}
              className="px-3.5 py-2 rounded-lg bg-amber-700 text-white text-xs font-semibold disabled:opacity-50"
            >
              {t(lang, 'resendVerification')}
            </button>
            <button
              type="button"
              disabled={verifyBusy}
              onClick={handleRefreshVerify}
              className="px-3.5 py-2 rounded-lg bg-white border border-amber-300 text-amber-900 text-xs font-semibold disabled:opacity-50"
            >
              {t(lang, 'refreshStatus')}
            </button>
          </div>
        </div>
      )}

      <form onSubmit={handleSave} className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
        {msg && (
          <div className="p-3 rounded-lg bg-blue-50 border border-blue-200 text-xs text-[#1D4ED8] flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" />
            <span>{msg}</span>
          </div>
        )}
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {t(lang, 'fullNameLabel')}
            </label>
            <input
              type="text"
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {t(lang, 'emailLabel')}
            </label>
            <input
              type="email"
              disabled
              value={user.email}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-500"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {t(lang, 'classLabel')}
            </label>
            <select
              value={classLevel}
              onChange={(e) => setClassLevel(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm bg-white"
            >
              {CLASS_LEVELS.map((cls) => (
                <option key={cls} value={cls}>
                  {cls}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {lang === 'bn' ? 'মোবাইল নম্বর' : 'Phone Number'}
            </label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>
        </div>

        <div className="flex items-center justify-between pt-2">
          <div className="flex items-center gap-2 text-xs">
            <span className="font-semibold text-slate-700">{lang === 'bn' ? 'ভাষা:' : 'Language:'}</span>
            <button
              type="button"
              onClick={() => onToggleLang('bn')}
              className={`px-3 py-1 rounded-lg ${lang === 'bn' ? 'bg-[#0A1633] text-white' : 'bg-slate-100'}`}
            >
              বাংলা
            </button>
            <button
              type="button"
              onClick={() => onToggleLang('en')}
              className={`px-3 py-1 rounded-lg ${lang === 'en' ? 'bg-[#0A1633] text-white' : 'bg-slate-100'}`}
            >
              English
            </button>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2.5 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-semibold"
          >
            {saving ? t(lang, 'loading') : t(lang, 'save')}
          </button>
        </div>
      </form>

      <div className="bg-white border border-slate-200 rounded-xl p-5 flex items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <ShieldCheck className="w-5 h-5 text-[#1D4ED8] shrink-0 mt-0.5" />
          <p className="text-xs text-slate-600">{t(lang, 'screenSecurityNote')}</p>
        </div>
        <button
          onClick={onLogout}
          className="px-4 py-2 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 text-xs font-semibold shrink-0"
        >
          {t(lang, 'logout')}
        </button>
      </div>
    </div>
  );
}
