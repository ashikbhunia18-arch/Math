import React, { useEffect, useRef, useState } from 'react';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  FileText,
  Lock,
  Play,
  ShieldAlert,
  ShieldCheck,
  Video,
} from 'lucide-react';
import { db } from '../firebase/client';
import { resolvePlayableMediaUrl } from '../utils/mediaUpload';
import { t } from '../i18n/translations';
import {
  ADMIN_EMAIL,
  type Chapter,
  type Course,
  type Enrollment,
  type Language,
  type Lesson,
  type LessonProgress,
  type Recording,
  type StudyMaterial,
  type UserProfile,
} from '../types/lms';
import { disableProtectedScreen, enableProtectedScreen, isNativeAndroid } from '../utils/capacitorSecurity';
import { getCourseFallbackThumb } from './CourseCard';
import { NextStepVideoPlayer } from './NextStepVideoPlayer';
import { RazorpayCheckoutModal } from './RazorpayCheckoutModal';

interface CourseDetailViewProps {
  course: Course;
  chapters: Chapter[];
  lessons: Lesson[];
  materials: StudyMaterial[];
  recordings: Recording[];
  progressList: LessonProgress[];
  enrollment: Enrollment | undefined;
  user: UserProfile | null;
  lang: Language;
  onBack: () => void;
  onRequireAuth: () => void;
  onEnrolled?: (enrollment: Enrollment) => void;
  onOpenMyCourses?: () => void;
}

export function CourseDetailView({
  course,
  chapters,
  lessons,
  materials,
  recordings,
  progressList,
  enrollment,
  user,
  lang,
  onBack,
  onRequireAuth,
  onEnrolled,
  onOpenMyCourses,
}: CourseDetailViewProps) {
  const [activeLesson, setActiveLesson] = useState<Lesson | null>(null);
  const [activeRecording, setActiveRecording] = useState<Recording | null>(null);
  const [streamUrl, setStreamUrl] = useState<string>('');
  const [streamError, setStreamError] = useState<string>('');
  const [loadingStream, setLoadingStream] = useState(false);
  const [showCheckout, setShowCheckout] = useState(false);
  const [enrollingFree, setEnrollingFree] = useState(false);
  const [enrollError, setEnrollError] = useState<string>('');
  const [enrollSuccess, setEnrollSuccess] = useState<string>('');
  const [androidSecureActive, setAndroidSecureActive] = useState(false);
  const lastSavedSecRef = useRef<number>(0);

  const isAdmin = Boolean(
    user &&
      user.role === 'admin' &&
      user.email === ADMIN_EMAIL &&
      user.emailVerified,
  );
  const isCourseFree = course.isFree || course.price === 0;
  const isEnrolled = Boolean(
    enrollment &&
      enrollment.status === 'active' &&
      (!enrollment.expiresAt || new Date(enrollment.expiresAt) > new Date()),
  );
  const hasCourseAccess = Boolean(isAdmin || isEnrolled);

  const courseChapters = chapters
    .filter((ch) => ch.courseId === course.id)
    .sort((a, b) => a.orderIndex - b.orderIndex);
  const courseLessons = lessons
    .filter((l) => l.courseId === course.id)
    .sort((a, b) => a.orderIndex - b.orderIndex);
  const courseMaterials = materials.filter((m) => m.courseId === course.id);
  const courseRecordings = recordings.filter(
    (r) => r.courseId === course.id && (isAdmin || r.isPublished),
  );

  useEffect(() => {
    if (activeLesson || activeRecording) {
      enableProtectedScreen().then(setAndroidSecureActive);
    } else {
      disableProtectedScreen();
      setAndroidSecureActive(false);
    }
    return () => {
      disableProtectedScreen();
    };
  }, [activeLesson, activeRecording]);

  const requestVideoStream = (lesson: Lesson) => {
    if (!user) {
      onRequireAuth();
      return;
    }
    if (!hasCourseAccess && !lesson.isFreePreview && !isCourseFree) {
      setShowCheckout(true);
      return;
    }
    setActiveRecording(null);
    setActiveLesson(lesson);
    setStreamError('');
    setLoadingStream(false);
    const directUrl = resolvePlayableMediaUrl(lesson.videoStoragePath);
    if (!directUrl) {
      setStreamUrl('');
      setStreamError(
        lang === 'bn'
          ? 'এই ভিডিওটির ডাইরেক্ট লিংক পাওয়া যায়নি। অ্যাডমিনকে ডাইরেক্ট ভিডিও URL যোগ করতে বলুন।'
          : 'Direct video URL unavailable. Please update this lesson with a direct video URL.',
      );
      return;
    }
    setStreamUrl(directUrl);
  };

  const requestRecordingStream = (rec: Recording) => {
    if (!user) {
      onRequireAuth();
      return;
    }
    if (!hasCourseAccess && !isCourseFree) {
      setShowCheckout(true);
      return;
    }
    setActiveLesson(null);
    setActiveRecording(rec);
    setStreamError('');
    setLoadingStream(false);
    const directUrl = resolvePlayableMediaUrl(rec.storagePath);
    if (!directUrl) {
      setStreamUrl('');
      setStreamError(
        lang === 'bn'
          ? 'এই রেকর্ডিংয়ের ডাইরেক্ট ভিডিও লিংক পাওয়া যায়নি।'
          : 'Direct recording video URL unavailable.',
      );
      return;
    }
    setStreamUrl(directUrl);
  };

  const handleEnrollFree = async () => {
    if (!user) {
      onRequireAuth();
      return;
    }
    if (!isCourseFree) {
      setShowCheckout(true);
      return;
    }
    setEnrollError('');
    setEnrollSuccess('');
    setEnrollingFree(true);
    try {
      const enrollId = `enr_${user.uid}_${course.id}`;
      const enrollRef = doc(db, 'enrollments', enrollId);
      const existingEnroll = await getDoc(enrollRef).catch(() => null);
      await setDoc(enrollRef, {
        id: enrollId,
        userId: user.uid,
        courseId: course.id,
        status: 'active',
        source: 'free',
        createdAt: existingEnroll?.exists()
          ? existingEnroll.data()?.createdAt || serverTimestamp()
          : serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const createdEnrollment: Enrollment = {
        id: enrollId,
        userId: user.uid,
        courseId: course.id,
        status: 'active',
        source: 'free',
      };
      onEnrolled?.(createdEnrollment);
      setEnrollSuccess(
        lang === 'bn'
          ? 'কোর্সটিতে সফলভাবে এনরোল সম্পন্ন হয়েছে! এখন এটি আপনার "আমার কোর্স" তালিকায় যুক্ত হয়েছে।'
          : 'Successfully enrolled! This course is now available in My Courses.',
      );
    } catch (err) {
      setEnrollError(err instanceof Error ? err.message : String(err));
    } finally {
      setEnrollingFree(false);
    }
  };

  const handleAdminSelfEnroll = async () => {
    if (!user || !isAdmin) return;
    setEnrollError('');
    setEnrollSuccess('');
    setEnrollingFree(true);
    try {
      const enrollId = `enr_${user.uid}_${course.id}`;
      const enrollRef = doc(db, 'enrollments', enrollId);
      const existingEnroll = await getDoc(enrollRef).catch(() => null);
      const exp = new Date();
      exp.setDate(exp.getDate() + (course.validityDays || 365));
      const expiresIso = exp.toISOString();

      await setDoc(enrollRef, {
        id: enrollId,
        userId: user.uid,
        courseId: course.id,
        status: 'active',
        source: 'admin',
        expiresAt: expiresIso,
        createdAt: existingEnroll?.exists()
          ? existingEnroll.data()?.createdAt || serverTimestamp()
          : serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const createdEnrollment: Enrollment = {
        id: enrollId,
        userId: user.uid,
        courseId: course.id,
        status: 'active',
        source: 'admin',
        expiresAt: expiresIso,
      };
      onEnrolled?.(createdEnrollment);
      setEnrollSuccess(
        lang === 'bn'
          ? 'কোর্সটি আপনার "আমার কোর্স" তালিকায় যুক্ত হয়েছে।'
          : 'Course added to My Courses.',
      );
    } catch (err) {
      setEnrollError(err instanceof Error ? err.message : String(err));
    } finally {
      setEnrollingFree(false);
    }
  };

  const handleSaveProgress = async (videoEl: HTMLVideoElement, completed = false) => {
    if (!user || !activeLesson) return;
    const watched = Math.floor(videoEl.currentTime || 0);
    const dur = Math.floor(videoEl.duration || activeLesson.durationSeconds || 0);
    if (!completed && Math.abs(watched - lastSavedSecRef.current) < 5) return;
    lastSavedSecRef.current = watched;

    const progId = `prog_${user.uid}_${activeLesson.id}`;
    const existing = progressList.find((p) => p.lessonId === activeLesson.id);
    try {
      await setDoc(
        doc(db, 'lesson_progress', progId),
        {
          id: progId,
          userId: user.uid,
          courseId: course.id,
          lessonId: activeLesson.id,
          watchedSeconds: watched,
          durationSeconds: dur,
          completed: completed || Boolean(existing?.completed),
          createdAt: existing?.createdAt || serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );
    } catch {
      // Avoid noisy video interruption on background progress save
    }
  };

  const handleOpenMaterial = (mat: StudyMaterial) => {
    if (!user) {
      onRequireAuth();
      return;
    }
    if (!hasCourseAccess && !mat.isFree && !isCourseFree) {
      setShowCheckout(true);
      return;
    }
    const directUrl = resolvePlayableMediaUrl(mat.fileUrl);
    if (!directUrl) {
      setStreamError(
        lang === 'bn'
          ? 'এই স্টাডি ম্যাটেরিয়ালের ডাইরেক্ট ফাইল লিংক পাওয়া যায়নি।'
          : 'Direct study material URL unavailable.',
      );
      return;
    }
    const a = document.createElement('a');
    a.href = directUrl;
    a.download = mat.fileName;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.click();
  };

  const completedCount = courseLessons.filter((l) =>
    progressList.some((p) => p.lessonId === l.id && p.completed),
  ).length;
  const pct = courseLessons.length > 0 ? Math.round((completedCount / courseLessons.length) * 100) : 0;

  return (
    <div className="space-y-6">
      <button
        onClick={onBack}
        className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-[#0A1633]"
      >
        <ArrowLeft className="w-4 h-4" />
        {lang === 'bn' ? 'পিছনে যান' : 'Back'}
      </button>

      {/* Course Overview Banner */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden grid lg:grid-cols-12">
        <div className="lg:col-span-5 bg-[#0A1633] relative min-h-[220px]">
          <img
            src={course.thumbnailUrl || getCourseFallbackThumb(course.subject)}
            alt={course.title}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        </div>
        <div className="lg:col-span-7 p-6 lg:p-8 flex flex-col justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mb-2">
              <span className="font-semibold text-[#1D4ED8]">{course.classLevel}</span>
              <span>·</span>
              <span>{lang === 'bn' && course.subjectBn ? course.subjectBn : course.subject}</span>
              <span>·</span>
              <span>{course.teacherName}</span>
              {course.durationLabel && (
                <>
                  <span>·</span>
                  <span>{course.durationLabel}</span>
                </>
              )}
            </div>

            <h1 className="font-display text-2xl font-bold text-[#0A1633] mb-3">
              {lang === 'bn' && course.titleBn ? course.titleBn : course.title}
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed mb-6">
              {lang === 'bn' && course.descriptionBn ? course.descriptionBn : course.description}
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-4 border-t border-slate-100">
            <div>
              <div className="text-xs text-slate-500">
                {lang === 'bn' ? 'কোর্স ফি' : 'Course Fee'}
              </div>
              <div className="text-2xl font-extrabold font-mono-num text-[#0A1633]">
                {isCourseFree ? t(lang, 'freeLabel') : `₹${course.price}`}
              </div>
            </div>

            {isEnrolled ? (
              <div className="flex flex-wrap items-center gap-3">
                <div className="text-right">
                  <div className="text-xs font-semibold text-emerald-700 flex items-center gap-1">
                    <CheckCircle2 className="w-4 h-4" />
                    {t(lang, 'enrolledBadge')}
                  </div>
                  <div className="text-xs text-slate-500 font-mono-num">
                    {completedCount}/{courseLessons.length} ({pct}%)
                  </div>
                </div>
                {onOpenMyCourses && (
                  <button
                    onClick={onOpenMyCourses}
                    className="px-4 py-2 rounded-xl border border-[#1D4ED8] text-[#1D4ED8] hover:bg-blue-50 text-xs font-semibold transition-colors"
                  >
                    {t(lang, 'navMyCourses')}
                  </button>
                )}
              </div>
            ) : isCourseFree ? (
              <button
                onClick={handleEnrollFree}
                disabled={enrollingFree}
                className="px-6 py-3 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-sm font-semibold transition-colors disabled:opacity-60"
              >
                {enrollingFree ? t(lang, 'loading') : t(lang, 'enrollFree')}
              </button>
            ) : isAdmin ? (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={handleAdminSelfEnroll}
                  disabled={enrollingFree}
                  className="px-4 py-2.5 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-semibold transition-colors disabled:opacity-60"
                >
                  {enrollingFree
                    ? t(lang, 'loading')
                    : lang === 'bn'
                      ? 'আমার কোর্সে এনরোল করুন'
                      : 'Add to My Courses'}
                </button>
                <button
                  onClick={() => setShowCheckout(true)}
                  className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-semibold transition-colors"
                >
                  {t(lang, 'buyCourse')} · ₹{course.price}
                </button>
              </div>
            ) : (
              <button
                onClick={() => (user ? setShowCheckout(true) : onRequireAuth())}
                className="px-6 py-3 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-sm font-semibold transition-colors"
              >
                {t(lang, 'buyCourse')} · ₹{course.price}
              </button>
            )}
          </div>

          {enrollError && (
            <div className="mt-4 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{enrollError}</span>
            </div>
          )}

          {enrollSuccess && (
            <div className="mt-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-2 font-medium">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                {enrollSuccess}
              </span>
              {onOpenMyCourses && (
                <button
                  onClick={onOpenMyCourses}
                  className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold"
                >
                  {t(lang, 'navMyCourses')}
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Private Video Player Stage (NO YouTube) */}
      {(activeLesson || activeRecording) && (
        <div className="bg-[#0A1633] text-white rounded-2xl overflow-hidden border border-slate-800">
          <div className="px-5 py-3.5 border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs text-blue-300 font-medium">
                {activeLesson
                  ? lang === 'bn'
                    ? 'সুরক্ষিত প্রাইভেট ভিডিও লেসন'
                    : 'Protected Self-Hosted Lesson'
                  : lang === 'bn'
                    ? 'রেকর্ডেড লাইভ ক্লাস'
                    : 'Published Live Recording'}
              </div>
              <h2 className="text-base font-bold">
                {activeLesson
                  ? lang === 'bn' && activeLesson.titleBn
                    ? activeLesson.titleBn
                    : activeLesson.title
                  : activeRecording?.title}
              </h2>
            </div>

            <div className="flex items-center gap-2 text-xs text-blue-200">
              <ShieldCheck className="w-4 h-4" />
              <span>
                {androidSecureActive || isNativeAndroid()
                  ? 'Android FLAG_SECURE Active'
                  : 'Signed Private Stream'}
              </span>
            </div>
          </div>

          <div className="bg-black">
            {loadingStream && (
              <div className="aspect-video flex items-center justify-center text-sm text-slate-300">
                {t(lang, 'loading')}
              </div>
            )}
            {streamError && (
              <div className="aspect-video flex items-center justify-center p-6 text-center text-sm text-red-300">
                {streamError}
              </div>
            )}
            {streamUrl && !loadingStream && (
              <NextStepVideoPlayer
                src={streamUrl}
                title={activeLesson?.title || activeRecording?.title}
                onTimeUpdate={(el) => handleSaveProgress(el, false)}
                onEnded={(el) => handleSaveProgress(el, true)}
              />
            )}
          </div>

          <div className="px-5 py-3 bg-[#122452] flex items-start gap-2.5 text-xs text-blue-100">
            <ShieldAlert className="w-4 h-4 text-blue-300 shrink-0 mt-0.5" />
            <span>{t(lang, 'screenSecurityNote')}</span>
          </div>
        </div>
      )}

      {/* Chapters, Lessons, Recordings & Materials */}
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 space-y-4">
          <h2 className="font-display text-xl font-bold text-[#0A1633]">
            {t(lang, 'chaptersAndLessons')}
          </h2>

          {courseChapters.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
              {lang === 'bn' ? 'এখনো কোনো অধ্যায় যোগ করা হয়নি।' : 'No chapters added yet.'}
            </div>
          ) : (
            courseChapters.map((ch, idx) => {
              const chLessons = courseLessons.filter((l) => l.chapterId === ch.id);
              const lessonPaths = new Set(chLessons.map((l) => l.videoStoragePath));
              const chRecordings = courseRecordings.filter(
                (r) =>
                  r.chapterId === ch.id &&
                  r.status === 'completed' &&
                  r.storagePath &&
                  !lessonPaths.has(r.storagePath),
              );
              const totalChapterItems = chLessons.length + chRecordings.length;

              return (
                <div key={ch.id} className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                    <div>
                      <div className="text-xs font-semibold text-[#1D4ED8]">
                        {lang === 'bn' ? `অধ্যায় ${idx + 1}` : `Chapter ${idx + 1}`}
                      </div>
                      <h3 className="text-base font-bold text-[#0A1633]">
                        {lang === 'bn' && ch.titleBn ? ch.titleBn : ch.title}
                      </h3>
                    </div>
                    <span className="text-xs text-slate-500 font-mono-num">
                      {totalChapterItems} {lang === 'bn' ? 'টি ক্লাস' : 'videos'}
                    </span>
                  </div>

                  {totalChapterItems === 0 ? (
                    <div className="p-4 text-xs text-slate-500">
                      {lang === 'bn' ? 'এই অধ্যায়ে এখনো ভিডিও আপলোড করা হয়নি।' : 'No video lessons uploaded in this chapter yet.'}
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {chLessons.map((lesson) => {
                        const unlocked = hasCourseAccess || lesson.isFreePreview || isCourseFree;
                        const prog = progressList.find((p) => p.lessonId === lesson.id);
                        return (
                          <div
                            key={lesson.id}
                            className="px-4 sm:px-5 py-3.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 hover:bg-slate-50 transition-colors"
                          >
                            <div className="flex items-center gap-3 min-w-0 flex-1">
                              <div
                                className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                                  prog?.completed
                                    ? 'bg-emerald-50 text-emerald-600'
                                    : unlocked
                                      ? 'bg-blue-50 text-[#1D4ED8]'
                                      : 'bg-slate-100 text-slate-400'
                                }`}
                              >
                                {prog?.completed ? (
                                  <CheckCircle2 className="w-4 h-4" />
                                ) : unlocked ? (
                                  <Play className="w-4 h-4" />
                                ) : (
                                  <Lock className="w-4 h-4" />
                                )}
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="text-sm font-semibold text-[#0A1633] truncate">
                                  {lang === 'bn' && lesson.titleBn ? lesson.titleBn : lesson.title}
                                </div>
                                <div className="text-xs text-slate-500">
                                  {lesson.isFreePreview
                                    ? lang === 'bn'
                                      ? 'ফ্রি প্রিভিউ'
                                      : 'Free Preview'
                                    : unlocked
                                      ? lang === 'bn'
                                        ? 'সুরক্ষিত ভিডিও'
                                        : 'Protected Video'
                                      : lang === 'bn'
                                        ? 'এনরোলমেন্ট প্রয়োজন'
                                        : 'Enrollment Required'}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => requestVideoStream(lesson)}
                                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold shrink-0 transition-colors ${
                                  unlocked
                                    ? 'bg-[#1D4ED8] hover:bg-[#1E40AF] text-white'
                                    : 'border border-slate-300 text-slate-700 hover:bg-slate-100'
                                }`}
                              >
                                {unlocked
                                  ? lang === 'bn'
                                    ? 'চালান'
                                    : 'Watch'
                                  : lang === 'bn'
                                    ? 'আনলক করুন'
                                    : 'Unlock'}
                              </button>
                            </div>
                          </div>
                        );
                      })}

                      {chRecordings.map((rec) => {
                        const unlocked = hasCourseAccess || isCourseFree;
                        return (
                          <div
                            key={rec.id}
                            className="px-4 sm:px-5 py-3.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 hover:bg-slate-50 transition-colors"
                          >
                            <div className="flex items-center gap-3 min-w-0 flex-1">
                              <div
                                className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                                  unlocked
                                    ? 'bg-blue-50 text-[#1D4ED8]'
                                    : 'bg-slate-100 text-slate-400'
                                }`}
                              >
                                {unlocked ? <Video className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="text-sm font-semibold text-[#0A1633] truncate">
                                  {lang === 'bn' && rec.titleBn ? rec.titleBn : rec.title}
                                </div>
                                <div className="text-xs text-slate-500">
                                  {lang === 'bn' ? 'সেভ করা লাইভ ক্লাস' : 'Saved Live Class'}
                                </div>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => requestRecordingStream(rec)}
                              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold shrink-0 transition-colors ${
                                unlocked
                                  ? 'bg-[#1D4ED8] hover:bg-[#1E40AF] text-white'
                                  : 'border border-slate-300 text-slate-700 hover:bg-slate-100'
                              }`}
                            >
                              {unlocked
                                ? lang === 'bn'
                                  ? 'চালান'
                                  : 'Watch'
                                : lang === 'bn'
                                  ? 'আনলক করুন'
                                  : 'Unlock'}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Sidebar: Study Materials & Published Live Recordings */}
        <div className="lg:col-span-4 space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <h3 className="text-base font-bold text-[#0A1633] mb-3 flex items-center gap-2">
              <FileText className="w-4 h-4 text-[#1D4ED8]" />
              {t(lang, 'navMaterials')}
            </h3>
            {courseMaterials.length === 0 ? (
              <p className="text-xs text-slate-500">
                {lang === 'bn' ? 'কোনো স্টাডি ম্যাটেরিয়াল নেই।' : 'No study materials available.'}
              </p>
            ) : (
              <div className="space-y-2.5">
                {courseMaterials.map((mat) => (
                  <button
                    key={mat.id}
                    onClick={() => handleOpenMaterial(mat)}
                    className="w-full text-left p-3 rounded-lg border border-slate-200 hover:border-[#1D4ED8] transition-colors flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#0A1633] truncate">
                        {lang === 'bn' && mat.titleBn ? mat.titleBn : mat.title}
                      </div>
                      <div className="text-[11px] text-slate-500">{mat.fileName}</div>
                    </div>
                    {!hasCourseAccess && !mat.isFree && !isCourseFree && (
                      <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <h3 className="text-base font-bold text-[#0A1633] mb-3 flex items-center gap-2">
              <Video className="w-4 h-4 text-[#1D4ED8]" />
              {t(lang, 'navRecordedClasses')}
            </h3>
            {courseRecordings.length === 0 ? (
              <p className="text-xs text-slate-500">{t(lang, 'noRecordings')}</p>
            ) : (
              <div className="space-y-2.5">
                {courseRecordings.map((rec) => (
                  <div
                    key={rec.id}
                    className="p-3 rounded-lg border border-slate-200 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#0A1633] truncate">
                        {lang === 'bn' && rec.titleBn ? rec.titleBn : rec.title}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {rec.status === 'processing' ? t(lang, 'recordingProcessing') : rec.status}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {rec.status === 'completed' && (
                        <button
                          onClick={() => requestRecordingStream(rec)}
                          className="px-2.5 py-1 rounded-md bg-[#0A1633] text-white text-xs font-semibold shrink-0"
                        >
                          {t(lang, 'watchRecording')}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {showCheckout && user && (
        <RazorpayCheckoutModal
          course={course}
          user={user}
          lang={lang}
          onClose={() => setShowCheckout(false)}
          onEnrollmentCreated={(createdEnrollment) => {
            onEnrolled?.(createdEnrollment);
          }}
          onSuccess={(createdEnrollment) => {
            onEnrolled?.(createdEnrollment);
            setShowCheckout(false);
            setEnrollError('');
            setEnrollSuccess(
              lang === 'bn'
                ? 'পেমেন্ট যাচাই ও এনরোলমেন্ট সম্পন্ন হয়েছে! কোর্সটি এখন "আমার কোর্স" তালিকায় রয়েছে।'
                : 'Payment verified and enrollment complete! Course added to My Courses.',
            );
          }}
        />
      )}
    </div>
  );
}
