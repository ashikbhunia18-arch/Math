import React, { useMemo, useState } from 'react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import {
  Bell,
  BookOpen,
  Calendar,
  CreditCard,
  FileText,
  HelpCircle,
  PlayCircle,
  Radio,
  Video,
} from 'lucide-react';
import { db } from '../firebase/client';
import { t } from '../i18n/translations';
import { formatSafeDateTime, sortLiveClasses } from '../utils/liveClassUtils';
import {
  type AppNotification,
  type AppView,
  type Course,
  type Doubt,
  type Enrollment,
  type Language,
  type Lesson,
  type LessonProgress,
  type LiveClass,
  type PaymentRecord,
  type Recording,
  type StudyMaterial,
  type UserProfile,
} from '../types/lms';
import { CourseCard } from './CourseCard';

interface StudentDashboardProps {
  user: UserProfile;
  lang: Language;
  courses: Course[];
  lessons: Lesson[];
  enrollments: Enrollment[];
  progressList: LessonProgress[];
  liveClasses: LiveClass[];
  recordings: Recording[];
  notifications: AppNotification[];
  doubts: Doubt[];
  materials: StudyMaterial[];
  payments: PaymentRecord[];
  mode: 'dashboard' | 'my_courses';
  onSelectCourse: (course: Course) => void;
  onJoinLiveClass: (liveClass: LiveClass) => void;
  onNavigate: (view: AppView) => void;
}

export function StudentDashboard({
  user,
  lang,
  courses,
  lessons,
  enrollments,
  progressList,
  liveClasses,
  recordings,
  notifications,
  doubts,
  materials,
  payments,
  mode,
  onSelectCourse,
  onJoinLiveClass,
  onNavigate,
}: StudentDashboardProps) {
  const [refundMsg, setRefundMsg] = useState('');
  const [refundTargetPay, setRefundTargetPay] = useState<PaymentRecord | null>(null);
  const [refundReasonInput, setRefundReasonInput] = useState('');
  const [refundSubmitting, setRefundSubmitting] = useState(false);

  const activeEnrollments = enrollments.filter(
    (e) => e.userId === user.uid && e.status === 'active',
  );
  const enrolledCourses = activeEnrollments
    .map((enr) => ({
      enrollment: enr,
      course: courses.find((c) => c.id === enr.courseId),
    }))
    .filter((item): item is { enrollment: Enrollment; course: Course } => Boolean(item.course));

  const getCourseProgress = (courseId: string) => {
    const cLessons = lessons.filter((l) => l.courseId === courseId);
    if (cLessons.length === 0) return { pct: 0, completed: 0, total: 0, lastLesson: undefined };
    const completed = cLessons.filter((l) =>
      progressList.some((p) => p.lessonId === l.id && p.completed),
    ).length;
    const toMs = (val: unknown): number => {
      if (!val) return 0;
      if (typeof val === 'string') return Date.parse(val) || 0;
      if (typeof val === 'object' && val !== null && 'seconds' in val) {
        return Number((val as { seconds: number }).seconds || 0) * 1000;
      }
      return 0;
    };
    const sortedProg = [...progressList]
      .filter((p) => p.courseId === courseId)
      .sort((a, b) => toMs(b.updatedAt) - toMs(a.updatedAt));
    const lastLesson = sortedProg[0]
      ? cLessons.find((l) => l.id === sortedProg[0].lessonId)
      : cLessons[0];
    return {
      pct: Math.round((completed / cLessons.length) * 100),
      completed,
      total: cLessons.length,
      lastLesson,
    };
  };

  const handleRequestRefund = (pay: PaymentRecord) => {
    setRefundMsg('');
    setRefundTargetPay(pay);
    setRefundReasonInput('');
  };

  const handleSubmitRefund = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refundTargetPay) return;
    const trimmed = refundReasonInput.trim();
    if (trimmed.length < 3) {
      setRefundMsg(
        lang === 'bn' ? 'কমপক্ষে ৩ অক্ষরের কারণ লিখুন।' : 'Please enter at least 3 characters.',
      );
      return;
    }
    setRefundSubmitting(true);
    try {
      await updateDoc(doc(db, 'payments', refundTargetPay.id), {
        status: 'refund_requested',
        refundReason: trimmed.slice(0, 500),
        updatedAt: serverTimestamp(),
      });
      setRefundMsg(
        lang === 'bn' ? 'রিফান্ড অনুরোধ জমা হয়েছে।' : 'Refund request submitted for review.',
      );
      setRefundTargetPay(null);
      setRefundReasonInput('');
    } catch {
      setRefundMsg(lang === 'bn' ? 'রিফান্ড অনুরোধ ব্যর্থ হয়েছে।' : 'Refund request failed.');
    } finally {
      setRefundSubmitting(false);
    }
  };

  const publishedRecordings = useMemo(
    () => recordings.filter((r) => r.isPublished),
    [recordings],
  );
  const upcomingLives = useMemo(
    () => sortLiveClasses(liveClasses.filter((lc) => lc.status === 'live' || lc.status === 'scheduled')),
    [liveClasses],
  );
  const myPayments = useMemo(
    () => payments.filter((p) => p.userId === user.uid),
    [payments, user.uid],
  );
  const myDoubts = useMemo(
    () => doubts.filter((d) => d.userId === user.uid),
    [doubts, user.uid],
  );
  const myNotifications = useMemo(
    () => notifications.filter((n) => n.userId === user.uid || n.userId === 'all'),
    [notifications, user.uid],
  );

  if (mode === 'my_courses') {
    const purchased = enrolledCourses.filter((i) => i.enrollment.source === 'razorpay' || !(i.course.isFree || i.course.price === 0));
    const freeEnrolled = enrolledCourses.filter((i) => i.enrollment.source !== 'razorpay' && (i.course.isFree || i.course.price === 0));

    return (
      <div className="space-y-8">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0A1633]">{t(lang, 'navMyCourses')}</h1>
          <p className="text-sm text-slate-600 mt-1">
            {lang === 'bn'
              ? 'আপনার ক্রয়কৃত ও ফ্রি এনরোল করা কোর্স, অগ্রগতি এবং মেয়াদ'
              : 'Your purchased and free enrolled courses, completion progress, and expiry'}
          </p>
        </div>

        {enrolledCourses.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
            <BookOpen className="w-8 h-8 text-slate-400 mx-auto mb-3" />
            <p className="text-sm text-slate-600 mb-4">
              {lang === 'bn'
                ? 'আপনি এখনো কোনো কোর্সে এনরোল করেননি।'
                : 'You have not enrolled in any courses yet.'}
            </p>
            <button
              onClick={() => onNavigate('all_courses')}
              className="px-5 py-2.5 rounded-xl bg-[#1D4ED8] text-white text-sm font-semibold"
            >
              {t(lang, 'exploreCourses')}
            </button>
          </div>
        ) : (
          <>
            {purchased.length > 0 && (
              <div className="space-y-4">
                <h2 className="text-lg font-bold text-[#0A1633]">
                  {lang === 'bn' ? 'ক্রয়কৃত কোর্সসমূহ' : 'Purchased Courses'}
                </h2>
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
                  {purchased.map(({ course, enrollment }) => {
                    const prog = getCourseProgress(course.id);
                    return (
                      <div key={course.id} className="space-y-2">
                        <CourseCard
                          course={course}
                          lang={lang}
                          isEnrolled
                          progressPct={prog.pct}
                          onSelect={onSelectCourse}
                        />
                        <div className="bg-white border border-slate-200 rounded-lg px-4 py-2.5 text-xs text-slate-600 flex items-center justify-between">
                          <span className="truncate">
                            {lang === 'bn' ? 'সর্বশেষ:' : 'Last:'}{' '}
                            {prog.lastLesson ? prog.lastLesson.title : '-'}
                          </span>
                          <span className="font-mono-num shrink-0">
                            {enrollment.expiresAt
                              ? `${lang === 'bn' ? 'মেয়াদ:' : 'Exp:'} ${new Date(enrollment.expiresAt).toLocaleDateString()}`
                              : ''}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {freeEnrolled.length > 0 && (
              <div className="space-y-4">
                <h2 className="text-lg font-bold text-[#0A1633]">
                  {lang === 'bn' ? 'ফ্রি এনরোলকৃত কোর্সসমূহ' : 'Free Enrolled Courses'}
                </h2>
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
                  {freeEnrolled.map(({ course }) => {
                    const prog = getCourseProgress(course.id);
                    return (
                      <CourseCard
                        key={course.id}
                        course={course}
                        lang={lang}
                        isEnrolled
                        progressPct={prog.pct}
                        onSelect={onSelectCourse}
                      />
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )}

        {/* Payment History & Refund Requests */}
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-bold text-[#0A1633] flex items-center gap-2">
              <CreditCard className="w-5 h-5 text-[#1D4ED8]" />
              {lang === 'bn' ? 'পেমেন্ট ইতিহাস' : 'Payment History'}
            </h2>
            {refundMsg && <span className="text-xs font-semibold text-[#1D4ED8]">{refundMsg}</span>}
          </div>
          {myPayments.length === 0 ? (
            <p className="text-sm text-slate-500">
              {lang === 'bn' ? 'কোনো পেমেন্ট লেনদেন নেই।' : 'No payment transactions yet.'}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2.5 pr-4">{lang === 'bn' ? 'কোর্স' : 'Course'}</th>
                    <th className="py-2.5 pr-4">{lang === 'bn' ? 'অর্ডার আইডি' : 'Order ID'}</th>
                    <th className="py-2.5 pr-4">{lang === 'bn' ? 'পরিমাণ' : 'Amount'}</th>
                    <th className="py-2.5 pr-4">{lang === 'bn' ? 'অবস্থা' : 'Status'}</th>
                    <th className="py-2.5 text-right">{lang === 'bn' ? 'অ্যাকশন' : 'Action'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {myPayments.map((pay) => (
                    <tr key={pay.id}>
                      <td className="py-3 pr-4 font-semibold text-[#0A1633]">{pay.courseTitle || pay.courseId}</td>
                      <td className="py-3 pr-4 font-mono-num text-slate-600">{pay.razorpayOrderId}</td>
                      <td className="py-3 pr-4 font-mono-num font-bold">₹{pay.amount}</td>
                      <td className="py-3 pr-4 font-semibold">
                        <span
                          className={
                            pay.status === 'verified'
                              ? 'text-emerald-700'
                              : pay.status === 'failed'
                                ? 'text-red-600'
                                : 'text-amber-700'
                          }
                        >
                          {pay.status}
                        </span>
                      </td>
                      <td className="py-3 text-right">
                        {pay.status === 'verified' && (
                          <button
                            onClick={() => handleRequestRefund(pay)}
                            className="text-[#1D4ED8] hover:underline font-semibold"
                          >
                            {lang === 'bn' ? 'রিফান্ড অনুরোধ' : 'Request Refund'}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {refundTargetPay && (
            <form
              onSubmit={handleSubmitRefund}
              className="mt-4 p-4 rounded-xl bg-[#F4F6FA] border border-slate-200 space-y-3 text-xs"
            >
              <div className="font-bold text-[#0A1633]">
                {lang === 'bn' ? 'রিফান্ডের কারণ লিখুন' : 'Submit Refund Request'} —{' '}
                {refundTargetPay.courseTitle || refundTargetPay.courseId}
              </div>
              <textarea
                rows={2}
                required
                minLength={3}
                maxLength={500}
                value={refundReasonInput}
                onChange={(e) => setRefundReasonInput(e.target.value)}
                placeholder={
                  lang === 'bn' ? 'রিফান্ডের কারণ বিস্তারিত লিখুন...' : 'Describe reason for refund...'
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white"
              />
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={refundSubmitting}
                  className="px-4 py-2 rounded-lg bg-[#1D4ED8] text-white font-semibold disabled:opacity-60"
                >
                  {refundSubmitting
                    ? t(lang, 'loading')
                    : lang === 'bn'
                      ? 'অনুরোধ জমা দিন'
                      : 'Submit Request'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRefundTargetPay(null);
                    setRefundReasonInput('');
                  }}
                  className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 font-semibold"
                >
                  {t(lang, 'cancel')}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Welcome Banner */}
      <div className="bg-[#0A1633] text-white rounded-2xl p-5 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="min-w-0">
          <p className="text-xs text-blue-300 font-medium mb-1 break-all sm:break-normal">
            {user.classLevel || 'Student'} · {user.email}
          </p>
          <h1 className="font-display text-xl sm:text-3xl font-bold break-words">
            {t(lang, 'welcomeBack')}, {user.displayName}
          </h1>
          <p className="text-sm text-slate-300 mt-1">
            {lang === 'bn'
              ? 'আজকের লাইভ ক্লাস, চলমান কোর্স এবং স্টাডি নোটস এক নজরে দেখুন।'
              : 'Track your active courses, upcoming live sessions, and recent doubt replies.'}
          </p>
        </div>

        <div className="grid grid-cols-3 gap-2 sm:gap-4 shrink-0">
          <div className="bg-white/10 rounded-xl px-2.5 sm:px-4 py-2.5 sm:py-3 text-center">
            <div className="text-lg sm:text-xl font-bold font-mono-num">{enrolledCourses.length}</div>
            <div className="text-[10px] sm:text-[11px] text-blue-200 truncate">{t(lang, 'navMyCourses')}</div>
          </div>
          <div className="bg-white/10 rounded-xl px-2.5 sm:px-4 py-2.5 sm:py-3 text-center">
            <div className="text-lg sm:text-xl font-bold font-mono-num">{upcomingLives.length}</div>
            <div className="text-[10px] sm:text-[11px] text-blue-200 truncate">{t(lang, 'navLiveClasses')}</div>
          </div>
          <div className="bg-white/10 rounded-xl px-2.5 sm:px-4 py-2.5 sm:py-3 text-center">
            <div className="text-lg sm:text-xl font-bold font-mono-num">{myDoubts.length}</div>
            <div className="text-[10px] sm:text-[11px] text-blue-200 truncate">{t(lang, 'navDoubts')}</div>
          </div>
        </div>
      </div>

      {/* Continue Learning & My Courses */}
      <div>
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-display text-xl font-bold text-[#0A1633] flex items-center gap-2">
            <PlayCircle className="w-5 h-5 text-[#1D4ED8]" />
            {t(lang, 'continueLearning')}
          </h2>
          <button
            onClick={() => onNavigate('my_courses')}
            className="text-xs font-semibold text-[#1D4ED8] hover:underline"
          >
            {t(lang, 'navMyCourses')}
          </button>
        </div>
        {enrolledCourses.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 flex flex-col sm:flex-row items-center justify-between gap-4">
            <p className="text-sm text-slate-600">
              {lang === 'bn'
                ? 'শুরু করতে একটি ফ্রি বা পেইড কোর্সে এনরোল করুন।'
                : 'Enroll in a free or paid course to begin tracking your progress.'}
            </p>
            <button
              onClick={() => onNavigate('all_courses')}
              className="px-4 py-2 rounded-lg bg-[#1D4ED8] text-white text-xs font-semibold shrink-0"
            >
              {t(lang, 'exploreCourses')}
            </button>
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {enrolledCourses.slice(0, 3).map(({ course }) => {
              const prog = getCourseProgress(course.id);
              return (
                <CourseCard
                  key={course.id}
                  course={course}
                  lang={lang}
                  isEnrolled
                  progressPct={prog.pct}
                  onSelect={onSelectCourse}
                />
              );
            })}
          </div>
        )}
      </div>

      {/* Upcoming Live + Recorded + Notifications + Doubts + Materials */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-bold text-[#0A1633] flex items-center gap-2">
              <Radio className="w-4 h-4 text-[#1D4ED8]" />
              {t(lang, 'upcomingLiveTitle')}
            </h3>
            <button onClick={() => onNavigate('live_classes')} className="text-xs font-semibold text-[#1D4ED8]">
              {lang === 'bn' ? 'সব দেখুন' : 'View All'}
            </button>
          </div>
          {upcomingLives.length === 0 ? (
            <p className="text-xs text-slate-500">
              {lang === 'bn' ? 'কোনো নির্ধারিত লাইভ ক্লাস নেই।' : 'No upcoming live sessions.'}
            </p>
          ) : (
            <div className="space-y-3">
              {upcomingLives.slice(0, 3).map((lc) => (
                <div key={lc.id} className="p-3 rounded-lg bg-[#F4F6FA] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-[#0A1633] truncate">
                      {lang === 'bn' && lc.titleBn ? lc.titleBn : lc.title}
                    </div>
                    <div className="text-xs text-slate-500 flex flex-wrap items-center gap-1.5 mt-0.5">
                      <Calendar className="w-3.5 h-3.5 shrink-0" />
                      <span className="font-mono-num">{formatSafeDateTime(lc.scheduledAt, lang)}</span>
                      {lc.status === 'live' && (
                        <span className="text-red-600 font-bold">· LIVE NOW</span>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onJoinLiveClass(lc)}
                    className={`px-3 py-1.5 rounded-lg text-white text-xs font-semibold shrink-0 w-full sm:w-auto ${
                      lc.status === 'live' ? 'bg-red-600 hover:bg-red-700' : 'bg-[#1D4ED8] hover:bg-[#1E40AF]'
                    }`}
                  >
                    {t(lang, 'joinLive')}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-bold text-[#0A1633] flex items-center gap-2">
              <Video className="w-4 h-4 text-[#1D4ED8]" />
              {t(lang, 'navRecordedClasses')}
            </h3>
            <button type="button" onClick={() => onNavigate('recorded_classes')} className="text-xs font-semibold text-[#1D4ED8]">
              {lang === 'bn' ? 'সব দেখুন' : 'View All'}
            </button>
          </div>
          {publishedRecordings.length === 0 ? (
            <p className="text-xs text-slate-500">{t(lang, 'noRecordings')}</p>
          ) : (
            <div className="space-y-2.5">
              {publishedRecordings.slice(0, 3).map((rec) => (
                <div key={rec.id} className="p-3 rounded-lg bg-[#F4F6FA] flex items-center justify-between gap-3">
                  <span className="text-sm font-semibold text-[#0A1633] truncate min-w-0">
                    {lang === 'bn' && rec.titleBn ? rec.titleBn : rec.title}
                  </span>
                  <button
                    type="button"
                    onClick={() => onNavigate('recorded_classes')}
                    className="text-xs font-semibold text-[#1D4ED8] shrink-0"
                  >
                    {t(lang, 'watchRecording')}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-bold text-[#0A1633] flex items-center gap-2">
              <Bell className="w-4 h-4 text-[#1D4ED8]" />
              {t(lang, 'navNotifications')}
            </h3>
            <button onClick={() => onNavigate('notifications')} className="text-xs font-semibold text-[#1D4ED8]">
              {lang === 'bn' ? 'সব দেখুন' : 'View All'}
            </button>
          </div>
          {myNotifications.length === 0 ? (
            <p className="text-xs text-slate-500">
              {lang === 'bn' ? 'কোনো নতুন নোটিফিকেশন নেই।' : 'No recent notifications.'}
            </p>
          ) : (
            <div className="space-y-2">
              {myNotifications.slice(0, 4).map((n) => (
                <div key={n.id} className="text-xs py-2 border-b border-slate-100 last:border-0">
                  <div className="font-semibold text-[#0A1633]">
                    {lang === 'bn' && n.titleBn ? n.titleBn : n.title}
                  </div>
                  <div className="text-slate-500 mt-0.5">
                    {lang === 'bn' && n.messageBn ? n.messageBn : n.message}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-bold text-[#0A1633] flex items-center gap-2">
              <HelpCircle className="w-4 h-4 text-[#1D4ED8]" />
              {lang === 'bn' ? 'ডাউট ও স্টাডি ম্যাটেরিয়ালস' : 'Doubt Updates & Study Materials'}
            </h3>
            <button onClick={() => onNavigate('doubts')} className="text-xs font-semibold text-[#1D4ED8]">
              {t(lang, 'navDoubts')}
            </button>
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div
              onClick={() => onNavigate('doubts')}
              className="p-3.5 rounded-xl bg-[#F4F6FA] cursor-pointer hover:bg-blue-50 transition-colors"
            >
              <div className="font-bold text-lg font-mono-num text-[#0A1633]">{myDoubts.length}</div>
              <div className="text-slate-600">{lang === 'bn' ? 'জমাকৃত প্রশ্ন' : 'Submitted Doubts'}</div>
            </div>
            <div
              onClick={() => onNavigate('study_materials')}
              className="p-3.5 rounded-xl bg-[#F4F6FA] cursor-pointer hover:bg-blue-50 transition-colors"
            >
              <div className="font-bold text-lg font-mono-num text-[#0A1633] flex items-center gap-1.5">
                <FileText className="w-4 h-4 text-[#1D4ED8]" />
                {materials.length}
              </div>
              <div className="text-slate-600">{t(lang, 'navMaterials')}</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
