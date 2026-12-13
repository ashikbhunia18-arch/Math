import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  BarChart3,
  Bell,
  BookOpen,
  CheckCircle2,
  Clock,
  CreditCard,
  Download,
  Eye,
  FileText,
  FolderPlus,
  HelpCircle,
  LayoutDashboard,
  LifeBuoy,
  Megaphone,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Trash2,
  Upload,
  UserCheck,
  Users,
  Video,
} from 'lucide-react';
import { auth, db } from '../firebase/client';
import {
  deleteStorageMediaIfApplicable,
  resolvePlayableMediaUrl,
  sha256Hex,
  triggerAdminVideoDownload,
  uploadMediaWithProgress,
  validateDirectMediaUrl,
} from '../utils/mediaUpload';
import { formatSafeDateTime, parseSafeDateMs } from '../utils/liveClassUtils';
import { t } from '../i18n/translations';
import {
  ADMIN_EMAIL,
  CLASS_LEVELS,
  type Announcement,
  type AppNotification,
  type AppView,
  type Chapter,
  type ClassLevel,
  type Course,
  type Doubt,
  type DoubtReply,
  type Enrollment,
  type Language,
  type Lesson,
  type LiveClass,
  type MaterialType,
  type PaymentRecord,
  type Recording,
  type StudyMaterial,
  type SupportMessage,
  type SupportTicket,
  type UserProfile,
  type WebsiteSettings,
} from '../types/lms';
import {
  APP_LOGO_SRC,
  COURSE_LITERATURE_SRC,
  COURSE_MATH_SRC,
  COURSE_SCIENCE_SRC,
  SPLASH_BANNER_SRC,
} from './BrandMark';
import { NextStepVideoPlayer } from './NextStepVideoPlayer';

interface AdminPanelProps {
  user: UserProfile;
  lang: Language;
  activeView: AppView;
  onNavigate: (view: AppView) => void;
  courses: Course[];
  chapters: Chapter[];
  lessons: Lesson[];
  enrollments: Enrollment[];
  payments: PaymentRecord[];
  liveClasses: LiveClass[];
  recordings: Recording[];
  doubts: Doubt[];
  materials: StudyMaterial[];
  tickets: SupportTicket[];
  announcements: Announcement[];
  students: UserProfile[];
  settings: WebsiteSettings | null;
  onEnterLiveClass: (lc: LiveClass) => void;
}

export function AdminPanel({
  user,
  lang,
  activeView,
  onNavigate,
  courses,
  chapters,
  lessons,
  enrollments,
  payments,
  liveClasses,
  recordings,
  doubts,
  materials,
  tickets,
  announcements,
  students,
  settings,
  onEnterLiveClass,
}: AdminPanelProps) {
  const adminMainRef = useRef<HTMLDivElement | null>(null);
  const [statusMsg, setStatusMsg] = useState('');
  const [errMsg, setErrMsg] = useState('');

  // Course creation / edit state
  const [editingCourseId, setEditingCourseId] = useState<string | null>(null);
  const [cTitle, setCTitle] = useState('');
  const [cTitleBn, setCTitleBn] = useState('');
  const [cClass, setCClass] = useState<ClassLevel>('Class 10');
  const [cSubject, setCSubject] = useState('Mathematics');
  const [cSubjectBn, setCSubjectBn] = useState('গণিত');
  const [cTeacher, setCTeacher] = useState('NEXT STEP Faculty');
  const [cDesc, setCDesc] = useState('');
  const [cDescBn, setCDescBn] = useState('');
  const [cDuration, setCDuration] = useState('6 Months');
  const [cPrice, setCPrice] = useState(999);
  const [cIsFree, setCIsFree] = useState(false);
  const [cIsPublished, setCIsPublished] = useState(true);
  const [cIsPopular, setCIsPopular] = useState(true);
  const [cThumb, setCThumb] = useState(COURSE_MATH_SRC);

  // Chapter modal/inline form
  const [chapterCourseId, setChapterCourseId] = useState('');
  const [chTitle, setChTitle] = useState('');
  const [chTitleBn, setChTitleBn] = useState('');

  // Video Upload state (Multiple upload queue with progress)
  const [vClassFilter, setVClassFilter] = useState<string>('all');
  const [vLibraryCourseFilter, setVLibraryCourseFilter] = useState<string>('all');
  const [vCourseId, setVCourseId] = useState('');
  const [vChapterId, setVChapterId] = useState('');
  const [vCustomChapter, setVCustomChapter] = useState('');
  const [vTitle, setVTitle] = useState('');
  const [vTitleBn, setVTitleBn] = useState('');
  const [vFreePreview, setVFreePreview] = useState(false);
  const [vFiles, setVFiles] = useState<File[]>([]);
  const [vDirectUrl, setVDirectUrl] = useState('');
  const [uploadingVideos, setUploadingVideos] = useState(false);
  const [quickChapterName, setQuickChapterName] = useState('');
  const [uploadQueueStatus, setUploadQueueStatus] = useState<
    { name: string; progress: number; state: 'pending' | 'uploading' | 'done' | 'error'; error?: string }[]
  >([]);
  const [previewLessonUrl, setPreviewLessonUrl] = useState('');
  const [replacingLessonId, setReplacingLessonId] = useState<string | null>(null);
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const [deletingKey, setDeletingKey] = useState<string | null>(null);

  // Live Class scheduling state
  const [lcCourseId, setLcCourseId] = useState('');
  const [lcChapterId, setLcChapterId] = useState('');
  const [lcChapterName, setLcChapterName] = useState('');
  const [lcTitle, setLcTitle] = useState('');
  const [lcTitleBn, setLcTitleBn] = useState('');
  const [lcTeacher, setLcTeacher] = useState('NEXT STEP Live Faculty');
  const [lcRoomName, setLcRoomName] = useState('');
  const [lcDateTime, setLcDateTime] = useState('');
  const [editingLiveId, setEditingLiveId] = useState<string | null>(null);
  const [editingLiveTime, setEditingLiveTime] = useState('');

  // Recording preview state
  const [recPreviewUrl, setRecPreviewUrl] = useState('');
  const [recPreviewTitle, setRecPreviewTitle] = useState('');

  // Enrollment manual form
  const [enrUserId, setEnrUserId] = useState('');
  const [enrCourseId, setEnrCourseId] = useState('');

  // Doubt & Support thread state
  const [activeDoubt, setActiveDoubt] = useState<Doubt | null>(null);
  const [doubtReplies, setDoubtReplies] = useState<DoubtReply[]>([]);
  const [doubtReplyText, setDoubtReplyText] = useState('');
  const [doubtSolFile, setDoubtSolFile] = useState<File | null>(null);

  const [activeTicket, setActiveTicket] = useState<SupportTicket | null>(null);
  const [ticketMsgs, setTicketMsgs] = useState<SupportMessage[]>([]);
  const [ticketReplyText, setTicketReplyText] = useState('');

  // Materials upload
  const [mCourseId, setMCourseId] = useState('');
  const [mChapterId, setMChapterId] = useState('');
  const [mCustomChapter, setMCustomChapter] = useState('');
  const [mTitle, setMTitle] = useState('');
  const [mTitleBn, setMTitleBn] = useState('');
  const [mType, setMType] = useState<MaterialType>('pdf_note');
  const [mIsFree, setMIsFree] = useState(false);
  const [mFile, setMFile] = useState<File | null>(null);
  const [mDirectUrl, setMDirectUrl] = useState('');
  const [uploadingMaterial, setUploadingMaterial] = useState(false);
  const [mUploadProgress, setMUploadProgress] = useState(0);

  // Notifications & Announcements
  const [nTitle, setNTitle] = useState('');
  const [nTitleBn, setNTitleBn] = useState('');
  const [nMessage, setNMessage] = useState('');
  const [nMessageBn, setNMessageBn] = useState('');
  const [nType, setNType] = useState<AppNotification['type']>('announcement');

  const [aTitle, setATitle] = useState('');
  const [aTitleBn, setATitleBn] = useState('');
  const [aBody, setABody] = useState('');
  const [aBodyBn, setABodyBn] = useState('');
  const [aPinned, setAPinned] = useState(true);

  // Settings
  const [sSiteName, setSSiteName] = useState(settings?.siteName ?? 'NEXT STEP');
  const [sTagline, setSTagline] = useState(settings?.tagline ?? 'Your Learning, Your Future.');
  const [sTaglineBn, setSTaglineBn] = useState(settings?.taglineBn ?? 'তোমার শিক্ষা, তোমার ভবিষ্যৎ।');
  const [sEmail, setSEmail] = useState(settings?.supportEmail ?? ADMIN_EMAIL);
  const [sPhone, setSPhone] = useState(settings?.supportPhone ?? '');
  const [sAddress, setSAddress] = useState(settings?.officeAddress ?? '');
  const [sDefaultLang, setSDefaultLang] = useState<Language>(settings?.defaultLanguage ?? 'bn');

  // Admin Login Activity search/filter & busy action guards
  const [studentSearch, setStudentSearch] = useState('');
  const [studentFilter, setStudentFilter] = useState<'all' | 'google' | 'email' | 'verified'>('all');
  const [busyAction, setBusyAction] = useState<string | null>(null);

  useEffect(() => {
    if (!settings) return;
    setSSiteName(settings.siteName ?? 'NEXT STEP');
    setSTagline(settings.tagline ?? 'Your Learning, Your Future.');
    setSTaglineBn(settings.taglineBn ?? '');
    setSEmail(settings.supportEmail ?? '');
    setSPhone(settings.supportPhone ?? '');
    setSAddress(settings.officeAddress ?? '');
    setSDefaultLang(settings.defaultLanguage ?? 'bn');
  }, [settings]);

  useEffect(() => {
    if (courses.length > 0) {
      if (!chapterCourseId) setChapterCourseId(courses[0].id);
      if (!vCourseId) setVCourseId(courses[0].id);
      if (!lcCourseId) setLcCourseId(courses[0].id);
      if (!mCourseId) setMCourseId(courses[0].id);
      if (!enrCourseId) setEnrCourseId(courses[0].id);
    }
  }, [courses, chapterCourseId, vCourseId, lcCourseId, mCourseId, enrCourseId]);

  // Keep class-filtered course selection in sync
  useEffect(() => {
    const matching = courses.filter((c) => vClassFilter === 'all' || c.classLevel === vClassFilter);
    if (matching.length > 0 && !matching.some((c) => c.id === vCourseId)) {
      setVCourseId(matching[0].id);
    }
  }, [vClassFilter, courses, vCourseId]);

  // Auto-select first chapter whenever course or chapter list changes (preserve explicit '__custom__' mode)
  useEffect(() => {
    if (vChapterId === '__custom__') return;
    const list = chapters.filter((ch) => ch.courseId === vCourseId);
    if (list.length > 0 && !list.some((ch) => ch.id === vChapterId)) {
      setVChapterId(list[0].id);
    } else if (list.length === 0 && vChapterId !== '__custom__') {
      setVChapterId('__custom__');
    }
  }, [vCourseId, chapters, vChapterId]);

  useEffect(() => {
    if (lcChapterId === '__custom__') return;
    const list = chapters.filter((ch) => ch.courseId === lcCourseId);
    if (list.length > 0 && !list.some((ch) => ch.id === lcChapterId)) {
      setLcChapterId(list[0].id);
    } else if (list.length === 0 && lcChapterId !== '__custom__') {
      setLcChapterId('__custom__');
    }
  }, [lcCourseId, chapters, lcChapterId]);

  useEffect(() => {
    if (mChapterId === '__custom__') return;
    const list = chapters.filter((ch) => ch.courseId === mCourseId);
    if (list.length > 0 && !list.some((ch) => ch.id === mChapterId)) {
      setMChapterId(list[0].id);
    } else if (list.length === 0 && mChapterId !== '__custom__') {
      setMChapterId('__custom__');
    }
  }, [mCourseId, chapters, mChapterId]);

  const toMillis = (ts: unknown): number => {
    if (ts && typeof ts === 'object' && 'toMillis' in ts && typeof (ts as { toMillis: () => number }).toMillis === 'function') {
      return (ts as { toMillis: () => number }).toMillis();
    }
    return 0;
  };

  useEffect(() => {
    if (!activeDoubt) return;
    const q = query(
      collection(db, 'doubt_replies'),
      where('doubtId', '==', activeDoubt.id),
      limit(50),
    );
    return onSnapshot(
      q,
      (snap) =>
        setDoubtReplies(
          snap.docs
            .map((d) => d.data() as DoubtReply)
            .sort((a, b) => toMillis(a.createdAt) - toMillis(b.createdAt)),
        ),
      (err) => setErrMsg(err instanceof Error ? err.message : 'Failed to load doubt replies.'),
    );
  }, [activeDoubt]);

  useEffect(() => {
    if (!activeTicket) return;
    const q = query(
      collection(db, 'support_messages'),
      where('ticketId', '==', activeTicket.id),
      limit(50),
    );
    return onSnapshot(
      q,
      (snap) =>
        setTicketMsgs(
          snap.docs
            .map((d) => d.data() as SupportMessage)
            .sort((a, b) => toMillis(a.createdAt) - toMillis(b.createdAt)),
        ),
      (err) => setErrMsg(err instanceof Error ? err.message : 'Failed to load support messages.'),
    );
  }, [activeTicket]);

  const sortedStudents = useMemo(() => {
    return [...students].sort((a, b) => {
      const ma =
        parseSafeDateMs(a.lastLoginAt) || parseSafeDateMs(a.updatedAt) || parseSafeDateMs(a.createdAt) || 0;
      const mb =
        parseSafeDateMs(b.lastLoginAt) || parseSafeDateMs(b.updatedAt) || parseSafeDateMs(b.createdAt) || 0;
      return mb - ma;
    });
  }, [students]);

  const filteredStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    return sortedStudents.filter((s) => {
      if (studentFilter === 'google' && s.authProvider !== 'google') return false;
      if (studentFilter === 'email' && s.authProvider === 'google') return false;
      if (studentFilter === 'verified' && !s.emailVerified) return false;
      if (!q) return true;
      return (
        (s.displayName || '').toLowerCase().includes(q) ||
        (s.email || '').toLowerCase().includes(q) ||
        (s.classLevel || '').toLowerCase().includes(q)
      );
    });
  }, [sortedStudents, studentSearch, studentFilter]);

  // Verify strict Admin boundary
  if (user.role !== 'admin' || user.email !== ADMIN_EMAIL || !user.emailVerified) {
    return (
      <div className="bg-white border border-red-200 rounded-2xl p-10 text-center max-w-lg mx-auto">
        <ShieldCheck className="w-10 h-10 text-red-600 mx-auto mb-3" />
        <h2 className="text-xl font-bold text-[#0A1633] mb-2">Unauthorized Access</h2>
        <p className="text-sm text-slate-600">
          Admin privileges are restricted strictly to the verified {ADMIN_EMAIL} Google account.
        </p>
      </div>
    );
  }

  const notifyAll = async (
    type: AppNotification['type'],
    title: string,
    titleBn: string,
    message: string,
    messageBn: string,
    linkView = 'all_courses',
  ) => {
    const id = `notif_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    await setDoc(doc(db, 'notifications', id), {
      id,
      userId: 'all',
      type,
      title: title.slice(0, 180),
      titleBn: titleBn.slice(0, 200),
      message: message.slice(0, 600),
      messageBn: messageBn.slice(0, 600),
      isRead: false,
      linkView,
      createdAt: serverTimestamp(),
    });
  };

  const resetCourseForm = () => {
    setEditingCourseId(null);
    setCTitle('');
    setCTitleBn('');
    setCClass('Class 10');
    setCSubject('Mathematics');
    setCSubjectBn('গণিত');
    setCTeacher('NEXT STEP Faculty');
    setCDesc('');
    setCDescBn('');
    setCDuration('6 Months');
    setCPrice(999);
    setCIsFree(false);
    setCIsPublished(true);
    setCIsPopular(true);
    setCThumb(COURSE_MATH_SRC);
  };

  const syncCoursePublishFlags = async (courseId: string, published: boolean) => {
    const chUpdates = chapters
      .filter((ch) => ch.courseId === courseId && ch.isPublished !== published)
      .map((ch) =>
        updateDoc(doc(db, 'chapters', ch.id), {
          isPublished: published,
          updatedAt: serverTimestamp(),
        }).catch(() => {}),
      );
    const lesUpdates = lessons
      .filter((l) => l.courseId === courseId && l.isPublished !== published)
      .map((l) =>
        updateDoc(doc(db, 'lessons', l.id), {
          isPublished: published,
          updatedAt: serverTimestamp(),
        }).catch(() => {}),
      );
    await Promise.all([...chUpdates, ...lesUpdates]);
  };

  const handleSaveCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrMsg('');
    setStatusMsg('');
    try {
      const id = editingCourseId || `crs_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const existing = courses.find((c) => c.id === id);
      const finalPrice = cIsFree ? 0 : Math.max(0, Number(cPrice) || 0);
      await setDoc(
        doc(db, 'courses', id),
        {
          id,
          title: cTitle.trim().slice(0, 160),
          titleBn: (cTitleBn || cTitle).trim().slice(0, 200),
          classLevel: cClass,
          subject: cSubject.trim().slice(0, 80),
          subjectBn: (cSubjectBn || cSubject).trim().slice(0, 80),
          teacherName: cTeacher.trim().slice(0, 100),
          description: cDesc.trim().slice(0, 3000),
          descriptionBn: (cDescBn || cDesc).trim().slice(0, 3000),
          thumbnailUrl: cThumb.trim().slice(0, 500),
          durationLabel: cDuration.trim().slice(0, 64),
          price: finalPrice,
          isFree: cIsFree || finalPrice === 0,
          isPublished: cIsPublished,
          isPopular: cIsPopular,
          validityDays: 365,
          createdBy: existing?.createdBy || user.uid,
          createdAt: existing?.createdAt || serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );

      if (editingCourseId) {
        await syncCoursePublishFlags(id, cIsPublished);
      }

      if (!editingCourseId && cIsPublished) {
        await notifyAll(
          'new_course',
          `New Course: ${cTitle}`,
          `নতুন কোর্স যুক্ত হয়েছে: ${cTitleBn || cTitle}`,
          `${cClass} · ${cSubject} is now open for enrollment.`,
          `${cClass} · ${cSubjectBn || cSubject} কোর্সটি এখন উন্মুক্ত।`,
          'all_courses',
        );
      }

      setStatusMsg(editingCourseId ? 'Course updated.' : 'Course created successfully.');
      resetCourseForm();
      onNavigate('admin_courses');
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDeleteCourse = async (courseId: string) => {
    const key = `course:${courseId}`;
    setDeletingKey(key);
    setErrMsg('');
    try {
      await deleteDoc(doc(db, 'courses', courseId));
      setConfirmDeleteKey(null);
      setStatusMsg('Course deleted.');
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Failed to delete course.');
    } finally {
      setDeletingKey(null);
    }
  };

  const handleAddChapter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chapterCourseId || !chTitle.trim()) return;
    setErrMsg('');
    setStatusMsg('');
    setBusyAction('add_chapter');
    try {
      const id = `ch_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const nextOrder = chapters.filter((c) => c.courseId === chapterCourseId).length + 1;
      const coursePublished = courses.find((c) => c.id === chapterCourseId)?.isPublished ?? true;
      await setDoc(doc(db, 'chapters', id), {
        id,
        courseId: chapterCourseId,
        title: chTitle.trim().slice(0, 160),
        titleBn: (chTitleBn || chTitle).trim().slice(0, 200),
        orderIndex: nextOrder,
        isPublished: coursePublished,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setChTitle('');
      setChTitleBn('');
      setStatusMsg('Chapter added.');
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Failed to add chapter.');
    } finally {
      setBusyAction(null);
    }
  };

  const ensureChapterExists = async (targetCourseId: string, selectedChapterId: string, customTitle?: string): Promise<string> => {
    if (selectedChapterId) return selectedChapterId;
    const existing = chapters.find((ch) => ch.courseId === targetCourseId);
    if (existing) return existing.id;
    const chId = `ch_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const coursePublished = courses.find((c) => c.id === targetCourseId)?.isPublished ?? true;
    const label = (customTitle || 'Chapter 1').trim().slice(0, 160);
    await setDoc(doc(db, 'chapters', chId), {
      id: chId,
      courseId: targetCourseId,
      title: label,
      titleBn: label === 'Chapter 1' ? 'অধ্যায় ১' : label,
      orderIndex: 1,
      isPublished: coursePublished,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return chId;
  };

  const handleQuickAddChapter = async (targetCourseId: string, setter: (id: string) => void) => {
    if (!targetCourseId || !quickChapterName.trim()) return;
    setErrMsg('');
    try {
      const chId = `ch_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const nextOrder = chapters.filter((c) => c.courseId === targetCourseId).length + 1;
      const coursePublished = courses.find((c) => c.id === targetCourseId)?.isPublished ?? true;
      await setDoc(doc(db, 'chapters', chId), {
        id: chId,
        courseId: targetCourseId,
        title: quickChapterName.trim().slice(0, 160),
        titleBn: quickChapterName.trim().slice(0, 200),
        orderIndex: nextOrder,
        isPublished: coursePublished,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setter(chId);
      setQuickChapterName('');
      setStatusMsg('Chapter created.');
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : String(err));
    }
  };

  const handleUploadVideos = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vCourseId) {
      setErrMsg('Please create or select a course first.');
      return;
    }
    const trimmedDirectUrl = vDirectUrl.trim();
    if (vFiles.length === 0 && !trimmedDirectUrl) {
      setErrMsg('Please choose a video file or enter a direct video URL (MP4/WebM/HLS).');
      return;
    }
    setErrMsg('');
    setStatusMsg('');
    setUploadingVideos(true);

    let resolvedChapterId = vChapterId;
    try {
      resolvedChapterId = await resolveLiveChapterId(
        vCourseId,
        vChapterId === '__custom__' ? '' : vChapterId,
        vChapterId === '__custom__' ? vCustomChapter : '',
        vTitle,
      );
      setVChapterId(resolvedChapterId);
      setVCustomChapter('');
    } catch (err) {
      setUploadingVideos(false);
      setErrMsg(err instanceof Error ? err.message : String(err));
      return;
    }

    // Option A: Direct video URL (without file upload)
    if (vFiles.length === 0 && trimmedDirectUrl) {
      try {
        const cleanUrl = validateDirectMediaUrl(trimmedDirectUrl);
        if (cleanUrl.length > 1000) {
          throw new Error('Video URL must be 1000 characters or fewer.');
        }

        if (replacingLessonId) {
          const oldLesson = lessons.find((l) => l.id === replacingLessonId);
          if (oldLesson) {
            await deleteStorageMediaIfApplicable(oldLesson.videoStoragePath);
            await updateDoc(doc(db, 'lessons', replacingLessonId), {
              videoStoragePath: cleanUrl,
              videoFileName: (vTitle.trim() || oldLesson.title || 'Direct Video').slice(0, 200),
              videoMimeType: 'video/mp4',
              videoSizeBytes: 0,
              updatedAt: serverTimestamp(),
            });
          }
          setReplacingLessonId(null);
          setStatusMsg('Lesson video updated with direct video URL.');
        } else {
          const lessonId = `les_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
          const lessonTitle = (vTitle.trim() || 'Video Lesson').slice(0, 180);
          const nextOrder = lessons.filter((l) => l.chapterId === resolvedChapterId).length + 1;
          const coursePublished = courses.find((c) => c.id === vCourseId)?.isPublished ?? true;

          await setDoc(doc(db, 'lessons', lessonId), {
            id: lessonId,
            courseId: vCourseId,
            chapterId: resolvedChapterId,
            title: lessonTitle,
            titleBn: (vTitleBn.trim() || lessonTitle).slice(0, 200),
            orderIndex: nextOrder,
            durationSeconds: 0,
            isFreePreview: vFreePreview,
            isPublished: coursePublished,
            videoStoragePath: cleanUrl,
            videoMimeType: 'video/mp4',
            videoFileName: lessonTitle.slice(0, 200),
            videoSizeBytes: 0,
            createdBy: user.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          await notifyAll(
            'new_video',
            `New Lesson: ${lessonTitle}`,
            `নতুন ভিডিও ক্লাস: ${lessonTitle}`,
            'A new video lesson is now available.',
            'একটি নতুন ভিডিও লেসন যুক্ত করা হয়েছে।',
            'all_courses',
          );
          setStatusMsg('Direct video lesson added to course library.');
        }

        setVDirectUrl('');
        setVTitle('');
        setVTitleBn('');
      } catch (err) {
        setErrMsg(err instanceof Error ? err.message : String(err));
      } finally {
        setUploadingVideos(false);
      }
      return;
    }

    // Option B: Direct upload to Firebase Storage
    const queue = vFiles.map((f) => ({ name: f.name, progress: 0, state: 'pending' as const }));
    setUploadQueueStatus(queue);

    let anySuccess = false;
    for (let i = 0; i < vFiles.length; i++) {
      const file = vFiles[i];
      setUploadQueueStatus((prev) =>
        prev.map((q, idx) => (idx === i ? { ...q, state: 'uploading' } : q)),
      );
      try {
        const up = await uploadMediaWithProgress(
          file,
          'video',
          vCourseId,
          resolvedChapterId,
          vFreePreview,
          (pct) => {
            setUploadQueueStatus((prev) =>
              prev.map((q, idx) => (idx === i ? { ...q, progress: pct } : q)),
            );
          },
        );

        if (replacingLessonId && i === 0) {
          const oldLesson = lessons.find((l) => l.id === replacingLessonId);
          if (oldLesson) {
            await deleteStorageMediaIfApplicable(oldLesson.videoStoragePath);
            await updateDoc(doc(db, 'lessons', replacingLessonId), {
              videoStoragePath: up.storagePath,
              videoFileName: up.fileName,
              videoMimeType: up.mimeType,
              videoSizeBytes: up.sizeBytes,
              updatedAt: serverTimestamp(),
            });
          }
          setReplacingLessonId(null);
        } else {
          const lessonId = `les_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 5)}`;
          const baseName = file.name.replace(/\.[^.]+$/, '');
          const lessonTitle = vFiles.length === 1 && vTitle.trim() ? vTitle.trim() : baseName;
          const nextOrder = lessons.filter((l) => l.chapterId === resolvedChapterId).length + 1 + i;

          const coursePublished = courses.find((c) => c.id === vCourseId)?.isPublished ?? true;

          await setDoc(doc(db, 'lessons', lessonId), {
            id: lessonId,
            courseId: vCourseId,
            chapterId: resolvedChapterId,
            title: lessonTitle.slice(0, 180),
            titleBn: (vFiles.length === 1 && vTitleBn.trim() ? vTitleBn.trim() : lessonTitle).slice(0, 200),
            orderIndex: nextOrder,
            durationSeconds: 0,
            isFreePreview: vFreePreview,
            isPublished: coursePublished,
            videoStoragePath: up.storagePath,
            videoMimeType: up.mimeType,
            videoFileName: up.fileName,
            videoSizeBytes: up.sizeBytes,
            createdBy: user.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          await notifyAll(
            'new_video',
            `New Lesson: ${lessonTitle}`,
            `নতুন ভিডিও ক্লাস: ${lessonTitle}`,
            'A new video lesson is now available.',
            'একটি নতুন ভিডিও লেসন যুক্ত করা হয়েছে।',
            'all_courses',
          );
        }

        anySuccess = true;
        setUploadQueueStatus((prev) =>
          prev.map((q, idx) => (idx === i ? { ...q, progress: 100, state: 'done' } : q)),
        );
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        setUploadQueueStatus((prev) =>
          prev.map((q, idx) => (idx === i ? { ...q, state: 'error', error: message } : q)),
        );
        setErrMsg(message);
      }
    }

    setUploadingVideos(false);
    if (anySuccess) {
      setVFiles([]);
      setVDirectUrl('');
      setVTitle('');
      setVTitleBn('');
      setStatusMsg('Video uploaded and published to course library.');
    }
  };

  const handleDeleteLesson = async (lesson: Lesson) => {
    if (user.role !== 'admin' || user.email !== ADMIN_EMAIL || !user.emailVerified) return;
    const key = `lesson:${lesson.id}`;
    setDeletingKey(key);
    setErrMsg('');
    try {
      await deleteDoc(doc(db, 'lessons', lesson.id));
      await deleteStorageMediaIfApplicable(lesson.videoStoragePath);
      setPreviewLessonUrl('');
      if (replacingLessonId === lesson.id) setReplacingLessonId(null);
      setConfirmDeleteKey(null);
      setStatusMsg(`Lesson video "${lesson.title}" deleted.`);
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : 'Failed to delete lesson video.');
    } finally {
      setDeletingKey(null);
    }
  };

  const handleDeleteLiveClass = async (lc: LiveClass) => {
    if (user.role !== 'admin' || user.email !== ADMIN_EMAIL || !user.emailVerified) return;
    const key = `live:${lc.id}`;
    setDeletingKey(key);
    setErrMsg('');
    try {
      await deleteDoc(doc(db, 'live_classes', lc.id));
      setConfirmDeleteKey(null);
      setStatusMsg(`Live class "${lc.title}" deleted.`);
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : 'Failed to delete live class.');
    } finally {
      setDeletingKey(null);
    }
  };

  const handleDeleteRecording = async (rec: Recording) => {
    if (user.role !== 'admin' || user.email !== ADMIN_EMAIL || !user.emailVerified) return;
    const key = `rec:${rec.id}`;
    setDeletingKey(key);
    setErrMsg('');
    try {
      await deleteDoc(doc(db, 'recordings', rec.id));
      await deleteStorageMediaIfApplicable(rec.storagePath);
      if (recPreviewTitle === rec.title) {
        setRecPreviewUrl('');
        setRecPreviewTitle('');
      }
      setConfirmDeleteKey(null);
      setStatusMsg(`Saved live class recording "${rec.title}" deleted.`);
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : 'Failed to delete recording.');
    } finally {
      setDeletingKey(null);
    }
  };

  const handlePreviewMedia = (storagePath: string, _courseId: string, onUrl: (u: string) => void) => {
    const resolved = resolvePlayableMediaUrl(storagePath);
    if (resolved) {
      onUrl(resolved);
    } else {
      setErrMsg('Preview unavailable for this legacy media path. Please upload again or add a direct video URL.');
    }
  };

  const handleAdminDownloadVideo = async (
    key: string,
    storagePath: string | undefined,
    title: string,
  ) => {
    if (user.role !== 'admin' || user.email !== ADMIN_EMAIL || !user.emailVerified) return;
    if (!storagePath) {
      setErrMsg(
        lang === 'bn'
          ? 'ডাউনলোডের জন্য কোনো ভিডিও ফাইল পাওয়া যায়নি।'
          : 'No saved video file found to download.',
      );
      return;
    }
    setErrMsg('');
    setStatusMsg('');
    setBusyAction(key);
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) {
        throw new Error(
          lang === 'bn'
            ? 'ডাউনলোড করতে অ্যাডমিন হিসেবে পুনরায় লগইন করুন।'
            : 'Please re-authenticate as Admin to download.',
        );
      }
      const savedName = await triggerAdminVideoDownload(storagePath, title, token);
      setStatusMsg(
        lang === 'bn'
          ? `"${savedName}" ডাউনলোড শুরু হয়েছে — ফোনের গ্যালারি বা Downloads ফোল্ডারে সেভ হবে।`
          : `Downloading "${savedName}" — your device will save it to Downloads / Gallery.`,
      );
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Failed to download video.');
    } finally {
      setBusyAction(null);
    }
  };

  const stripPartSuffix = (text: string): string =>
    text
      .trim()
      .replace(/[\s\-_:(]*(?:part|পর্ব|class|lec|lecture)[\s\-_.:]*\d+\s*\)?$/i, '')
      .trim();

  const resolveLiveChapterId = async (
    targetCourseId: string,
    selectedChapterId: string,
    typedChapterName: string,
    liveTitleText: string,
  ): Promise<string> => {
    if (selectedChapterId) return selectedChapterId;

    const courseChs = chapters.filter((ch) => ch.courseId === targetCourseId);
    const typedClean = typedChapterName.trim();
    if (typedClean) {
      const typedLower = typedClean.toLowerCase();
      const typedBase = stripPartSuffix(typedClean).toLowerCase();
      const matched = courseChs.find((ch) => {
        const t1 = ch.title.trim().toLowerCase();
        const t2 = (ch.titleBn || '').trim().toLowerCase();
        return (
          t1 === typedLower ||
          t2 === typedLower ||
          (typedBase.length >= 2 && (stripPartSuffix(t1) === typedBase || stripPartSuffix(t2) === typedBase))
        );
      });
      if (matched) return matched.id;

      const chId = `ch_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const coursePublished = courses.find((c) => c.id === targetCourseId)?.isPublished ?? true;
      const cleanName = (stripPartSuffix(typedClean) || typedClean).slice(0, 160);
      await setDoc(doc(db, 'chapters', chId), {
        id: chId,
        courseId: targetCourseId,
        title: cleanName,
        titleBn: cleanName,
        orderIndex: courseChs.length + 1,
        isPublished: coursePublished,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return chId;
    }

    const titleBase = stripPartSuffix(liveTitleText).toLowerCase();
    if (titleBase.length >= 2) {
      const matchedByTitle = courseChs.find((ch) => {
        const t1 = stripPartSuffix(ch.title).toLowerCase();
        const t2 = stripPartSuffix(ch.titleBn || '').toLowerCase();
        return t1 === titleBase || (t2.length >= 2 && t2 === titleBase);
      });
      if (matchedByTitle) return matchedByTitle.id;
    }

    return ensureChapterExists(targetCourseId, '');
  };

  const handleCreateLiveClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lcCourseId || !lcTitle.trim() || !lcDateTime) {
      setErrMsg('Please fill in course, live class title, and date/time.');
      return;
    }
    setErrMsg('');
    setStatusMsg('');
    setBusyAction('create_live');
    try {
      const resolvedCh = await resolveLiveChapterId(
        lcCourseId,
        lcChapterId === '__custom__' ? '' : lcChapterId,
        lcChapterName,
        lcTitle,
      );
      setLcChapterId(resolvedCh);
      const id = `lc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const cleanedCustom = lcRoomName.trim().replace(/[^a-zA-Z0-9_-]/g, '');
      const roomName = (cleanedCustom || `NextStep_Room_${id}`).slice(0, 120);
      const parsedTime = Date.parse(lcDateTime);
      const isoScheduledAt = Number.isFinite(parsedTime) ? new Date(parsedTime).toISOString() : lcDateTime;
      await setDoc(doc(db, 'live_classes', id), {
        id,
        courseId: lcCourseId,
        chapterId: resolvedCh,
        title: lcTitle.trim().slice(0, 180),
        titleBn: (lcTitleBn || lcTitle).trim().slice(0, 200),
        teacherName: (lcTeacher.trim() || 'NEXT STEP Live Faculty').slice(0, 100),
        scheduledAt: isoScheduledAt,
        status: 'scheduled',
        roomName,
        recordingStatus: 'idle',
        createdBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await notifyAll(
        'upcoming_live',
        `Upcoming Live: ${lcTitle}`,
        `আসন্ন লাইভ ক্লাস: ${lcTitleBn || lcTitle}`,
        `Scheduled for ${formatSafeDateTime(lcDateTime, 'en')}`,
        `সময়: ${formatSafeDateTime(lcDateTime, 'bn')}`,
        'live_classes',
      ).catch(() => {});
      setLcTitle('');
      setLcTitleBn('');
      setLcChapterName('');
      setLcRoomName('');
      setStatusMsg('Live class scheduled and students notified.');
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Failed to schedule live class.');
    } finally {
      setBusyAction(null);
    }
  };

  const toLocalDateTimeValue = (raw: string): string => {
    const ms = Date.parse(raw);
    if (!Number.isFinite(ms)) return raw.slice(0, 16);
    const d = new Date(ms);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };

  const handleUpdateLiveSchedule = async (lc: LiveClass) => {
    if (!editingLiveTime) {
      setErrMsg('Please select a valid date and time.');
      return;
    }
    const ms = Date.parse(editingLiveTime);
    if (!Number.isFinite(ms)) {
      setErrMsg('Invalid date/time format.');
      return;
    }
    setBusyAction(`reschedule:${lc.id}`);
    setErrMsg('');
    setStatusMsg('');
    try {
      const nextIso = new Date(ms).toISOString();
      await updateDoc(doc(db, 'live_classes', lc.id), {
        scheduledAt: nextIso,
        updatedAt: serverTimestamp(),
      });
      setEditingLiveId(null);
      setEditingLiveTime('');
      setStatusMsg(`Updated schedule for "${lc.title}" to ${formatSafeDateTime(nextIso, lang)}.`);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Failed to update class schedule.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleTogglePublishRecording = async (rec: Recording) => {
    setErrMsg('');
    setBusyAction(`rec_pub:${rec.id}`);
    try {
      const nextPub = !rec.isPublished;
      await updateDoc(doc(db, 'recordings', rec.id), {
        isPublished: nextPub,
        updatedAt: serverTimestamp(),
      });
      if (nextPub) {
        await notifyAll(
          'recording_published',
          `Recording Published: ${rec.title}`,
          `রেকর্ডিং প্রকাশিত হয়েছে: ${rec.titleBn || rec.title}`,
          'Watch the recorded live class from My Courses.',
          'এখন আমার কোর্স থেকে রেকর্ডেড ক্লাসটি দেখতে পারবেন।',
          'recorded_classes',
        ).catch(() => {});
      }
      setStatusMsg(nextPub ? 'Recording published to students.' : 'Recording unpublished.');
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Failed to update recording status.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleManualEnroll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!enrUserId || !enrCourseId) return;
    setErrMsg('');
    setStatusMsg('');
    try {
      const id = `enr_${enrUserId}_${enrCourseId}`;
      const enrRef = doc(db, 'enrollments', id);
      const existingEnr = await getDoc(enrRef).catch(() => null);
      const verificationProof = await sha256Hex(`${enrUserId}|${enrCourseId}|admin|${Date.now()}`);
      const exp = new Date();
      exp.setDate(exp.getDate() + 365);
      await setDoc(enrRef, {
        id,
        userId: enrUserId,
        courseId: enrCourseId,
        status: 'active',
        source: 'admin',
        verificationProof,
        expiresAt: exp.toISOString(),
        createdAt: existingEnr?.exists()
          ? existingEnr.data()?.createdAt || serverTimestamp()
          : serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setStatusMsg('Student enrolled manually.');
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : String(err));
    }
  };

  const revokeServerEnrollment = async (userId: string, courseId?: string) => {
    const token = await auth.currentUser?.getIdToken().catch(() => null);
    if (!token) return;
    await fetch('/api/enrollments/admin-revoke', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ userId, ...(courseId ? { courseId } : {}) }),
    }).catch(() => {});
  };

  const handleRemoveEnrollment = async (enr: Enrollment) => {
    if (user.role !== 'admin' || user.email !== ADMIN_EMAIL || !user.emailVerified) return;
    const key = `enr:${enr.id}`;
    setDeletingKey(key);
    setErrMsg('');
    setStatusMsg('');
    try {
      await deleteDoc(doc(db, 'enrollments', enr.id));
      await revokeServerEnrollment(enr.userId, enr.courseId);
      setConfirmDeleteKey(null);
      const stuLabel = students.find((s) => s.uid === enr.userId)?.displayName || enr.userId;
      const courseLabel = courses.find((c) => c.id === enr.courseId)?.title || enr.courseId;
      setStatusMsg(
        lang === 'bn'
          ? `"${stuLabel}"-কে "${courseLabel}" কোর্স থেকে সরানো হয়েছে।`
          : `Removed "${stuLabel}" from "${courseLabel}".`,
      );
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Failed to remove enrollment.');
    } finally {
      setDeletingKey(null);
    }
  };

  const handleRemoveStudent = async (targetUser: UserProfile) => {
    if (user.role !== 'admin' || user.email !== ADMIN_EMAIL || !user.emailVerified) return;
    if (targetUser.uid === user.uid || targetUser.email === ADMIN_EMAIL) {
      setErrMsg(
        lang === 'bn'
          ? 'অ্যাডমিন অ্যাকাউন্ট এখান থেকে সরানো যাবে না।'
          : 'The Admin account cannot be removed.',
      );
      setConfirmDeleteKey(null);
      return;
    }
    const key = `user:${targetUser.uid}`;
    setDeletingKey(key);
    setErrMsg('');
    setStatusMsg('');
    try {
      const userEnrollments = enrollments.filter((e) => e.userId === targetUser.uid);
      await Promise.all(
        userEnrollments.map((e) => deleteDoc(doc(db, 'enrollments', e.id))),
      );
      await deleteDoc(doc(db, 'users', targetUser.uid));
      await revokeServerEnrollment(targetUser.uid);
      setConfirmDeleteKey(null);
      setStatusMsg(
        lang === 'bn'
          ? `"${targetUser.displayName}" (${targetUser.email})-কে সফলভাবে সরানো হয়েছে।`
          : `Removed user "${targetUser.displayName}" (${targetUser.email}) and their course enrollments.`,
      );
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Failed to remove user.');
    } finally {
      setDeletingKey(null);
    }
  };

  const handleApproveRefund = async (pay: PaymentRecord) => {
    try {
      await updateDoc(doc(db, 'payments', pay.id), {
        status: 'refunded',
        updatedAt: serverTimestamp(),
      });
      const enrId = `enr_${pay.userId}_${pay.courseId}`;
      await updateDoc(doc(db, 'enrollments', enrId), {
        status: 'refunded',
        updatedAt: serverTimestamp(),
      }).catch(() => {});
      setStatusMsg('Refund processed and enrollment revoked.');
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : String(err));
    }
  };

  const handleReplyDoubt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDoubt || !doubtReplyText.trim()) return;
    setErrMsg('');
    setBusyAction(`reply_doubt:${activeDoubt.id}`);
    try {
      let solUrl = '';
      if (doubtSolFile) {
        const up = await uploadMediaWithProgress(doubtSolFile, 'image', activeDoubt.courseId, activeDoubt.chapterId, false, () => {});
        solUrl = up.storagePath;
      }
      const repId = `drep_${Date.now()}`;
      await setDoc(doc(db, 'doubt_replies', repId), {
        id: repId,
        doubtId: activeDoubt.id,
        ownerId: activeDoubt.userId,
        userId: user.uid,
        userName: user.displayName,
        senderRole: 'admin',
        message: doubtReplyText.trim().slice(0, 3000),
        ...(solUrl ? { solutionImageUrl: solUrl } : {}),
        createdAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'doubts', activeDoubt.id), {
        status: 'answered',
        updatedAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'notifications', `notif_dbt_${Date.now()}`), {
        id: `notif_dbt_${Date.now()}`,
        userId: activeDoubt.userId,
        type: 'doubt_answered',
        title: `Doubt Answered: ${activeDoubt.title}`,
        titleBn: `আপনার ডাউটের উত্তর দেওয়া হয়েছে: ${activeDoubt.title}`,
        message: doubtReplyText.trim().slice(0, 200),
        isRead: false,
        linkView: 'doubts',
        createdAt: serverTimestamp(),
      }).catch(() => {});
      setDoubtReplyText('');
      setDoubtSolFile(null);
      setStatusMsg('Doubt reply sent and student notified.');
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Failed to send doubt reply.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeleteDoubt = async (d: Doubt) => {
    if (user.role !== 'admin' || user.email !== ADMIN_EMAIL || !user.emailVerified) return;
    const key = `doubt:${d.id}`;
    setDeletingKey(key);
    setErrMsg('');
    try {
      const repSnap = await getDocs(
        query(collection(db, 'doubt_replies'), where('doubtId', '==', d.id), limit(100)),
      ).catch(() => null);
      if (repSnap) {
        await Promise.all(
          repSnap.docs.map((repDoc) => deleteDoc(doc(db, 'doubt_replies', repDoc.id)).catch(() => {})),
        );
      }
      await deleteDoc(doc(db, 'doubts', d.id));
      if (activeDoubt?.id === d.id) setActiveDoubt(null);
      setConfirmDeleteKey(null);
      setStatusMsg(`Doubt "${d.title}" deleted.`);
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : 'Failed to delete doubt.');
    } finally {
      setDeletingKey(null);
    }
  };

  const handleUploadMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mCourseId) {
      setErrMsg('Please create or select a course first.');
      return;
    }
    const trimmedUrl = mDirectUrl.trim();
    if (!mFile && !trimmedUrl) {
      setErrMsg('Please select a file or enter a direct PDF/file URL.');
      return;
    }
    if (!mTitle.trim()) {
      setErrMsg('Please enter a material title.');
      return;
    }
    setErrMsg('');
    setStatusMsg('');
    setUploadingMaterial(true);
    setMUploadProgress(0);
    try {
      const resolvedCh = await resolveLiveChapterId(
        mCourseId,
        mChapterId === '__custom__' ? '' : mChapterId,
        mChapterId === '__custom__' ? mCustomChapter : '',
        mTitle,
      );
      setMChapterId(resolvedCh);
      setMCustomChapter('');

      let fileUrl = '';
      let fileName = '';
      if (mFile) {
        const up = await uploadMediaWithProgress(mFile, 'material', mCourseId, resolvedCh, mIsFree, setMUploadProgress);
        fileUrl = up.storagePath;
        fileName = up.fileName;
      } else {
        fileUrl = validateDirectMediaUrl(trimmedUrl);
        if (fileUrl.length > 1000) {
          throw new Error('Material URL must be 1000 characters or fewer.');
        }
        fileName = (mTitle.trim() || 'study_material').slice(0, 200);
      }

      const matId = `mat_${Date.now()}`;
      await setDoc(doc(db, 'study_materials', matId), {
        id: matId,
        courseId: mCourseId,
        chapterId: resolvedCh,
        title: mTitle.trim().slice(0, 180),
        titleBn: (mTitleBn || mTitle).trim().slice(0, 200),
        materialType: mType,
        fileUrl,
        fileName,
        isFree: mIsFree,
        createdBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setMTitle('');
      setMTitleBn('');
      setMFile(null);
      setMDirectUrl('');
      setMUploadProgress(0);
      setStatusMsg('Study material saved successfully.');
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setUploadingMaterial(false);
    }
  };

  const handleReplyTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTicket || !ticketReplyText.trim()) return;
    setErrMsg('');
    setBusyAction(`reply_ticket:${activeTicket.id}`);
    try {
      const msgId = `smsg_${Date.now()}`;
      await setDoc(doc(db, 'support_messages', msgId), {
        id: msgId,
        ticketId: activeTicket.id,
        ownerId: activeTicket.userId,
        userId: user.uid,
        userName: user.displayName,
        senderRole: 'admin',
        message: ticketReplyText.trim().slice(0, 3000),
        createdAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'support_tickets', activeTicket.id), {
        status: 'in_progress',
        updatedAt: serverTimestamp(),
      });
      setTicketReplyText('');
      setStatusMsg('Support reply sent.');
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Failed to send support reply.');
    } finally {
      setBusyAction(null);
    }
  };

  const verifiedPayments = payments.filter((p) => p.status === 'verified');
  const totalRevenue = verifiedPayments.reduce((acc, p) => acc + (p.amount || 0), 0);
  const pendingDoubts = doubts.filter((d) => d.status === 'open').length;
  const openTickets = tickets.filter((tk) => tk.status !== 'closed').length;

  const adminMenu: { id: AppView; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'admin_dashboard', label: t(lang, 'admDashboard'), icon: LayoutDashboard },
    { id: 'admin_courses', label: t(lang, 'admCourses'), icon: BookOpen },
    { id: 'admin_add_course', label: t(lang, 'admAddCourse'), icon: FolderPlus },
    { id: 'admin_video_upload', label: t(lang, 'admVideoUpload'), icon: Upload },
    { id: 'admin_live_classes', label: t(lang, 'admLiveClasses'), icon: Radio },
    { id: 'admin_recorded_classes', label: t(lang, 'admRecordedClasses'), icon: Video },
    { id: 'admin_students', label: t(lang, 'admStudents'), icon: Users },
    { id: 'admin_enrollments', label: t(lang, 'admEnrollments'), icon: UserCheck },
    { id: 'admin_payments', label: t(lang, 'admPayments'), icon: CreditCard },
    { id: 'admin_doubts', label: t(lang, 'admDoubts'), icon: HelpCircle },
    { id: 'admin_materials', label: t(lang, 'admMaterials'), icon: FileText },
    { id: 'admin_support', label: t(lang, 'admSupport'), icon: LifeBuoy },
    { id: 'admin_notifications', label: t(lang, 'admNotifications'), icon: Bell },
    { id: 'admin_announcements', label: t(lang, 'admAnnouncements'), icon: Megaphone },
    { id: 'admin_settings', label: t(lang, 'admSettings'), icon: Settings },
    { id: 'admin_profile', label: t(lang, 'admProfile'), icon: ShieldCheck },
  ];

  const isVerifiedAdmin =
    user.role === 'admin' && user.email === ADMIN_EMAIL && user.emailVerified === true;

  if (!isVerifiedAdmin) {
    return (
      <div className="bg-white border border-red-200 rounded-2xl p-8 max-w-lg mx-auto text-center space-y-3">
        <ShieldCheck className="w-8 h-8 text-red-600 mx-auto" />
        <h2 className="font-display text-lg font-bold text-[#0A1633]">
          {lang === 'bn' ? 'অ্যাক্সেস সংরক্ষিত (Access Restricted)' : 'Access Restricted'}
        </h2>
        <p className="text-xs text-slate-600">
          {lang === 'bn'
            ? 'এই অ্যাডমিন প্যানেল ও লগইন তথ্য শুধুমাত্র যাচাইকৃত অ্যাডমিন অ্যাকাউন্টের জন্য সংরক্ষিত।'
            : 'This Admin Console and login activity data are restricted exclusively to the verified Admin account.'}
        </p>
        <button
          type="button"
          onClick={() => onNavigate('dashboard')}
          className="px-4 py-2 rounded-lg bg-[#0A1633] text-white text-xs font-semibold"
        >
          {t(lang, 'dashboard')}
        </button>
      </div>
    );
  }

  const vChapters = chapters.filter((c) => c.courseId === vCourseId);
  const lcChapters = chapters.filter((c) => c.courseId === lcCourseId);
  const mChapters = chapters.filter((c) => c.courseId === mCourseId);

  return (
    <div className="grid lg:grid-cols-12 gap-6 items-start">
      {/* 16-item Admin Navigation */}
      <aside className="lg:col-span-3 lg:sticky lg:top-20 bg-[#0A1633] text-white rounded-2xl p-3 space-y-1">
        <div className="px-3 py-2.5 border-b border-white/10 mb-2">
          <div className="text-xs text-blue-300 font-semibold">ADMIN CONSOLE</div>
          <div className="text-xs text-slate-300 truncate">{user.email}</div>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-1 gap-1">
          {adminMenu.map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id;
            return (
              <button
                type="button"
                key={item.id}
                onClick={() => {
                  onNavigate(item.id);
                  if (typeof window !== 'undefined' && window.innerWidth < 1024) {
                    requestAnimationFrame(() => {
                      const el = adminMainRef.current;
                      if (el) {
                        const top = el.getBoundingClientRect().top + window.scrollY - 68;
                        window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
                      }
                    });
                  }
                }}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-left transition-colors ${
                  active ? 'bg-[#1D4ED8] text-white' : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>
      </aside>

      {/* Admin Main Content */}
      <div ref={adminMainRef} className="lg:col-span-9 space-y-6">
        {statusMsg && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" />
            <span>{statusMsg}</span>
          </div>
        )}
        {errMsg && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
            {errMsg}
          </div>
        )}

        {/* 1. Dashboard */}
        {activeView === 'admin_dashboard' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h1 className="font-display text-2xl font-bold text-[#0A1633] flex items-center gap-2">
                <BarChart3 className="w-6 h-6 text-[#1D4ED8]" />
                {t(lang, 'admDashboard')}
              </h1>
              <button
                type="button"
                onClick={() => {
                  resetCourseForm();
                  onNavigate('admin_add_course');
                }}
                className="px-4 py-2 rounded-lg bg-[#1D4ED8] text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                {t(lang, 'admAddCourse')}
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
              {[
                { label: lang === 'bn' ? 'মোট লগইন ব্যবহারকারী' : 'Logged-In Users', val: students.length },
                { label: lang === 'bn' ? 'মোট কোর্স' : 'Total Courses', val: courses.length },
                { label: lang === 'bn' ? 'মোট এনরোলমেন্ট' : 'Total Enrollments', val: enrollments.filter((e) => e.status === 'active').length },
                { label: lang === 'bn' ? 'ফ্রি কোর্স' : 'Free Courses', val: courses.filter((c) => c.isFree).length },
                { label: lang === 'bn' ? 'পেইড কোর্স' : 'Paid Courses', val: courses.filter((c) => !c.isFree).length },
                { label: lang === 'bn' ? 'যাচাইকৃত পেমেন্ট' : 'Verified Payments', val: `${verifiedPayments.length} (₹${totalRevenue})` },
                { label: lang === 'bn' ? 'অমীমাংসিত ডাউট' : 'Pending Doubts', val: pendingDoubts },
                { label: lang === 'bn' ? 'খোলা সাপোর্ট টিকিট' : 'Open Tickets', val: openTickets },
                { label: lang === 'bn' ? 'লাইভ ক্লাস' : 'Live Classes', val: liveClasses.length },
                { label: lang === 'bn' ? 'রেকর্ডেড ক্লাস' : 'Recorded Classes', val: recordings.length },
              ].map((stat, idx) => (
                <div key={idx} className="bg-white border border-slate-200 rounded-xl p-4">
                  <div className="text-xs text-slate-500 mb-1">{stat.label}</div>
                  <div className="text-lg font-extrabold font-mono-num text-[#0A1633]">{stat.val}</div>
                </div>
              ))}
            </div>

            {/* Admin-Only Recent Logins Snapshot */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-[#0A1633] flex items-center gap-2">
                    <Users className="w-4 h-4 text-[#1D4ED8]" />
                    {lang === 'bn' ? 'সাম্প্রতিক পেজ লগইন (শুধুমাত্র অ্যাডমিন)' : 'Recent Page Logins (Admin Only)'}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {lang === 'bn'
                      ? 'এই তালিকা শুধুমাত্র আপনি (Admin) দেখতে পাবেন, অন্য কেউ নয়।'
                      : 'Strictly visible to verified Admin only.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('admin_students')}
                  className="text-xs font-semibold text-[#1D4ED8] hover:underline"
                >
                  {lang === 'bn' ? 'সব ব্যবহারকারী দেখুন →' : 'View All Users →'}
                </button>
              </div>
              {sortedStudents.length === 0 ? (
                <p className="text-xs text-slate-500 py-2">
                  {lang === 'bn' ? 'এখনো কোনো লগইন রেকর্ড পাওয়া যায়নি।' : 'No user logins recorded yet.'}
                </p>
              ) : (
                <div className="divide-y divide-slate-100 text-xs">
                  {sortedStudents.slice(0, 5).map((s) => (
                    <div key={s.uid} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <span className="font-bold text-[#0A1633]">{s.displayName}</span>
                        <span className="text-slate-500 ml-2 font-mono-num break-all">{s.email}</span>
                      </div>
                      <div className="flex items-center gap-2 text-slate-500 font-mono-num">
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-[#0A1633] font-semibold">
                          {s.authProvider === 'google' ? 'Google' : 'Email'}
                        </span>
                        <span>{formatSafeDateTime(s.lastLoginAt || s.updatedAt || s.createdAt, lang)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* 2. Course Management + Chapters */}
        {activeView === 'admin_courses' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h1 className="font-display text-2xl font-bold text-[#0A1633]">{t(lang, 'admCourses')}</h1>
              <button
                type="button"
                onClick={() => {
                  resetCourseForm();
                  onNavigate('admin_add_course');
                }}
                className="px-4 py-2 rounded-lg bg-[#1D4ED8] text-white text-xs font-semibold"
              >
                + {t(lang, 'admAddCourse')}
              </button>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="py-3 px-4">Course</th>
                      <th className="py-3 px-4">Class / Subject</th>
                      <th className="py-3 px-4">Price</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {courses.map((c) => {
                      const delKey = `course:${c.id}`;
                      const isConfirming = confirmDeleteKey === delKey;
                      const isDeleting = deletingKey === delKey;
                      return (
                        <tr key={c.id}>
                          <td className="py-3 px-4 font-semibold text-[#0A1633]">{c.title}</td>
                          <td className="py-3 px-4 text-slate-600">{c.classLevel} · {c.subject}</td>
                          <td className="py-3 px-4 font-mono-num">{c.isFree ? 'Free' : `₹${c.price}`}</td>
                          <td className="py-3 px-4">{c.isPublished ? 'Published' : 'Unpublished'}</td>
                          <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                            <button
                              type="button"
                              disabled={busyAction === `pub:${c.id}`}
                              onClick={async () => {
                                setErrMsg('');
                                setBusyAction(`pub:${c.id}`);
                                try {
                                  const nextPub = !c.isPublished;
                                  await updateDoc(doc(db, 'courses', c.id), {
                                    isPublished: nextPub,
                                    updatedAt: serverTimestamp(),
                                  });
                                  await syncCoursePublishFlags(c.id, nextPub);
                                  setStatusMsg(nextPub ? 'Course published.' : 'Course unpublished.');
                                } catch (err) {
                                  setErrMsg(err instanceof Error ? err.message : 'Failed to update publish status.');
                                } finally {
                                  setBusyAction(null);
                                }
                              }}
                              className="text-[#1D4ED8] hover:underline font-semibold disabled:opacity-50"
                            >
                              {c.isPublished ? t(lang, 'unpublish') : t(lang, 'publish')}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingCourseId(c.id);
                                setCTitle(c.title);
                                setCTitleBn(c.titleBn || '');
                                setCClass(c.classLevel);
                                setCSubject(c.subject);
                                setCSubjectBn(c.subjectBn || '');
                                setCTeacher(c.teacherName);
                                setCDesc(c.description);
                                setCDescBn(c.descriptionBn || '');
                                setCDuration(c.durationLabel || '6 Months');
                                setCPrice(c.price);
                                setCIsFree(c.isFree);
                                setCIsPublished(c.isPublished);
                                setCIsPopular(Boolean(c.isPopular));
                                setCThumb(c.thumbnailUrl || COURSE_MATH_SRC);
                                onNavigate('admin_add_course');
                              }}
                              className="text-slate-700 hover:underline font-semibold"
                            >
                              {t(lang, 'edit')}
                            </button>
                            {isConfirming ? (
                              <span className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={isDeleting}
                                  onClick={() => handleDeleteCourse(c.id)}
                                  className="px-2 py-0.5 rounded bg-red-600 text-white font-semibold disabled:opacity-50"
                                >
                                  {isDeleting ? '...' : 'Confirm'}
                                </button>
                                <button
                                  type="button"
                                  disabled={isDeleting}
                                  onClick={() => setConfirmDeleteKey(null)}
                                  className="px-2 py-0.5 rounded border border-slate-300 text-slate-600 font-semibold"
                                >
                                  Cancel
                                </button>
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteKey(delKey)}
                                className="text-red-600 hover:underline font-semibold"
                              >
                                {t(lang, 'delete')}
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Chapter Manager */}
            <form onSubmit={handleAddChapter} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <h2 className="text-base font-bold text-[#0A1633]">Add Course Chapter</h2>
              <div className="grid sm:grid-cols-3 gap-3">
                <select
                  value={chapterCourseId}
                  onChange={(e) => setChapterCourseId(e.target.value)}
                  className="px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                >
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>{c.classLevel} · {c.title}</option>
                  ))}
                </select>
                <input
                  type="text"
                  required
                  value={chTitle}
                  onChange={(e) => setChTitle(e.target.value)}
                  placeholder="Chapter Title (English)"
                  className="px-3 py-2 rounded-lg border border-slate-300 text-xs"
                />
                <input
                  type="text"
                  value={chTitleBn}
                  onChange={(e) => setChTitleBn(e.target.value)}
                  placeholder="অধ্যায়ের নাম (বাংলা)"
                  className="px-3 py-2 rounded-lg border border-slate-300 text-xs"
                />
              </div>
              <button
                type="submit"
                disabled={busyAction === 'add_chapter'}
                className="px-4 py-2 rounded-lg bg-[#0A1633] text-white text-xs font-semibold disabled:opacity-50"
              >
                {busyAction === 'add_chapter' ? t(lang, 'loading') : 'Add Chapter'}
              </button>
            </form>
          </div>
        )}

        {/* 3. Add / Edit Course */}
        {activeView === 'admin_add_course' && (
          <form onSubmit={handleSaveCourse} className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <h1 className="font-display text-xl font-bold text-[#0A1633]">
              {editingCourseId ? 'Edit Course' : t(lang, 'admAddCourse')}
            </h1>
            <div className="grid sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block font-semibold mb-1">Course Title (English)</label>
                <input required value={cTitle} onChange={(e) => setCTitle(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Course Title (Bengali)</label>
                <input value={cTitleBn} onChange={(e) => setCTitleBn(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Class</label>
                <select value={cClass} onChange={(e) => setCClass(e.target.value as ClassLevel)} className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white">
                  {CLASS_LEVELS.map((cls) => <option key={cls} value={cls}>{cls}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Subject (English / Bengali)</label>
                <div className="grid grid-cols-2 gap-2">
                  <input required value={cSubject} onChange={(e) => setCSubject(e.target.value)} placeholder="Mathematics" className="px-3 py-2 rounded-lg border border-slate-300" />
                  <input value={cSubjectBn} onChange={(e) => setCSubjectBn(e.target.value)} placeholder="গণিত" className="px-3 py-2 rounded-lg border border-slate-300" />
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">Teacher Name</label>
                <input required value={cTeacher} onChange={(e) => setCTeacher(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Duration</label>
                <input value={cDuration} onChange={(e) => setCDuration(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Price (INR)</label>
                <input type="number" min={0} max={500000} disabled={cIsFree} value={cIsFree ? 0 : cPrice} onChange={(e) => setCPrice(Number(e.target.value))} className="w-full px-3 py-2 rounded-lg border border-slate-300" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Thumbnail Preset</label>
                <select value={cThumb} onChange={(e) => setCThumb(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white">
                  <option value={COURSE_MATH_SRC}>Mathematics Visual</option>
                  <option value={COURSE_SCIENCE_SRC}>Science Lab Visual</option>
                  <option value={COURSE_LITERATURE_SRC}>Literature & Humanities Visual</option>
                </select>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block font-semibold mb-1">Description (English)</label>
                <textarea required rows={3} value={cDesc} onChange={(e) => setCDesc(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Description (Bengali)</label>
                <textarea rows={3} value={cDescBn} onChange={(e) => setCDescBn(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300" />
              </div>
            </div>

            <div className="flex flex-wrap gap-5 text-xs">
              <label className="inline-flex items-center gap-2"><input type="checkbox" checked={cIsFree} onChange={(e) => setCIsFree(e.target.checked)} /> Free Course</label>
              <label className="inline-flex items-center gap-2"><input type="checkbox" checked={cIsPublished} onChange={(e) => setCIsPublished(e.target.checked)} /> Published</label>
              <label className="inline-flex items-center gap-2"><input type="checkbox" checked={cIsPopular} onChange={(e) => setCIsPopular(e.target.checked)} /> Featured / Popular</label>
            </div>

            <div className="flex gap-3">
              <button type="submit" className="px-5 py-2.5 rounded-xl bg-[#1D4ED8] text-white text-xs font-semibold">
                {t(lang, 'save')}
              </button>
              {editingCourseId && (
                <button type="button" onClick={resetCourseForm} className="px-5 py-2.5 rounded-xl border border-slate-300 text-xs font-semibold">
                  {t(lang, 'cancel')}
                </button>
              )}
            </div>
          </form>
        )}

        {/* 4. Own Video Hosting & Upload */}
        {activeView === 'admin_video_upload' && (
          <div className="space-y-6">
            {courses.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-3">
                <p className="text-sm text-slate-600">Create a course first before uploading video lessons.</p>
                <button
                  onClick={() => onNavigate('admin_add_course')}
                  className="px-5 py-2.5 rounded-xl bg-[#1D4ED8] text-white text-xs font-semibold"
                >
                  + {t(lang, 'admAddCourse')}
                </button>
              </div>
            ) : (
            <form onSubmit={handleUploadVideos} className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
              <div>
                <h1 className="font-display text-xl font-bold text-[#0A1633]">{t(lang, 'admVideoUpload')}</h1>
                <p className="text-xs text-slate-500 mt-1">
                  Cloudinary Unsigned Video Upload (yur0g98u) or Direct Video URL (MP4, WebM, HLS) — zero YouTube links.
                </p>
              </div>

              <div className="grid sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block font-semibold mb-1">Filter by Class</label>
                  <select value={vClassFilter} onChange={(e) => setVClassFilter(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white">
                    <option value="all">All Classes</option>
                    {CLASS_LEVELS.map((cls) => <option key={cls} value={cls}>{cls}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Course</label>
                  <select value={vCourseId} onChange={(e) => setVCourseId(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white">
                    {courses
                      .filter((c) => vClassFilter === 'all' || c.classLevel === vClassFilter)
                      .map((c) => <option key={c.id} value={c.id}>{c.classLevel} · {c.title}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Chapter</label>
                  <select
                    value={vChapterId}
                    onChange={(e) => setVChapterId(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white"
                  >
                    {vChapters.map((ch) => (
                      <option key={ch.id} value={ch.id}>
                        {ch.title}
                      </option>
                    ))}
                    <option value="__custom__">
                      {lang === 'bn'
                        ? '+ কাস্টম অধ্যায় (নিজে লিখুন)...'
                        : '+ Custom Chapter (Write your own)...'}
                    </option>
                  </select>
                  {(vChapterId === '__custom__' || vChapters.length === 0) ? (
                    <input
                      type="text"
                      value={vCustomChapter}
                      onChange={(e) => setVCustomChapter(e.target.value)}
                      placeholder={
                        lang === 'bn'
                          ? 'নিজস্ব অধ্যায়ের নাম লিখুন (যেমন: Algebra)...'
                          : 'Type custom chapter name (e.g. Algebra)...'
                      }
                      className="mt-1.5 w-full px-3 py-2 rounded-lg border border-[#1D4ED8] text-xs bg-blue-50/30 focus:outline-none"
                    />
                  ) : (
                    <div className="mt-1.5 flex gap-1.5">
                      <input
                        type="text"
                        value={quickChapterName}
                        onChange={(e) => setQuickChapterName(e.target.value)}
                        placeholder="Quick add new chapter..."
                        className="flex-1 px-2.5 py-1 rounded border border-slate-300 text-[11px]"
                      />
                      <button
                        type="button"
                        onClick={() => handleQuickAddChapter(vCourseId, setVChapterId)}
                        className="px-2.5 py-1 rounded bg-[#0A1633] text-white text-[11px] font-semibold"
                      >
                        + Chapter
                      </button>
                    </div>
                  )}
                </div>
                <div className="space-y-2">
                  <div>
                    <label className="block font-semibold mb-1">Lesson Title (Single Upload)</label>
                    <input value={vTitle} onChange={(e) => setVTitle(e.target.value)} placeholder="Defaults to filename on multi-upload" className="w-full px-3 py-2 rounded-lg border border-slate-300" />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Lesson Title (Bengali - Optional)</label>
                    <input value={vTitleBn} onChange={(e) => setVTitleBn(e.target.value)} placeholder="বাংলা শিরোনাম (ঐচ্ছিক)" className="w-full px-3 py-2 rounded-lg border border-slate-300" />
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 border border-dashed border-slate-300 rounded-xl p-4 bg-[#F4F6FA]">
                <label className="cursor-pointer inline-flex items-center gap-2 text-xs font-semibold text-[#1D4ED8]">
                  <Upload className="w-4 h-4" />
                  <span>
                    {replacingLessonId
                      ? 'Choose replacement video file'
                      : vFiles.length > 0
                        ? `${vFiles.length} video(s) selected: ${vFiles.map((f) => f.name).join(', ')}`
                        : 'Select Video Files (MP4, MOV, WebM, MKV) from Phone or Computer'}
                  </span>
                  <input
                    type="file"
                    accept="video/*,.mp4,.mov,.webm,.m4v,.mkv,.3gp,.avi"
                    multiple={!replacingLessonId}
                    className="hidden"
                    onChange={(e) => {
                      setErrMsg('');
                      setVFiles(Array.from(e.target.files || []));
                    }}
                  />
                </label>

                <label className="inline-flex items-center gap-2 text-xs">
                  <input type="checkbox" checked={vFreePreview} onChange={(e) => setVFreePreview(e.target.checked)} />
                  Free Preview Lesson
                </label>
              </div>

              <div className="text-xs">
                <label className="block font-semibold mb-1 text-slate-700">
                  Or Paste Direct Video URL (MP4 / WebM / HLS / Firebase Storage — No YouTube)
                </label>
                <input
                  type="url"
                  value={vDirectUrl}
                  onChange={(e) => {
                    setErrMsg('');
                    setVDirectUrl(e.target.value);
                  }}
                  placeholder="https://example.com/lectures/chapter1.mp4"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300"
                />
              </div>

              {uploadQueueStatus.length > 0 && (
                <div className="space-y-2">
                  {uploadQueueStatus.map((q, idx) => (
                    <div key={idx} className="text-xs border border-slate-200 rounded-lg p-2.5">
                      <div className="flex justify-between mb-1">
                        <span className="font-semibold truncate">{q.name}</span>
                        <span className="font-mono-num">{q.progress}% ({q.state})</span>
                      </div>
                      <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div className={`h-full ${q.state === 'error' ? 'bg-red-600' : 'bg-[#1D4ED8]'}`} style={{ width: `${q.progress}%` }} />
                      </div>
                      {q.error && <div className="text-red-600 mt-1">{q.error}</div>}
                    </div>
                  ))}
                </div>
              )}

              {errMsg && <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">{errMsg}</div>}
              {statusMsg && <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-700">{statusMsg}</div>}

              <button
                type="submit"
                disabled={uploadingVideos}
                className="px-5 py-2.5 rounded-xl bg-[#1D4ED8] text-white text-xs font-semibold disabled:opacity-60"
              >
                {uploadingVideos
                  ? 'Uploading Video(s) to Cloudinary...'
                  : replacingLessonId
                    ? 'Replace Video File'
                    : 'Upload Video(s) to Cloudinary'}
              </button>
            </form>
            )}

            {previewLessonUrl && (
              <div className="bg-[#0A1633] rounded-xl overflow-hidden">
                <div className="px-4 py-2 text-white text-xs flex justify-between">
                  <span>Admin Video Preview</span>
                  <button onClick={() => setPreviewLessonUrl('')}>Close</button>
                </div>
                <NextStepVideoPlayer src={previewLessonUrl} title="Admin Video Preview" />
              </div>
            )}

            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                <h2 className="text-base font-bold text-[#0A1633]">
                  Uploaded Video Library ({lessons.filter((l) => vLibraryCourseFilter === 'all' || l.courseId === vLibraryCourseFilter).length})
                </h2>
                <select
                  value={vLibraryCourseFilter}
                  onChange={(e) => setVLibraryCourseFilter(e.target.value)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-[#0A1633]"
                >
                  <option value="all">All Courses</option>
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.classLevel} · {c.title}
                    </option>
                  ))}
                </select>
              </div>
              <div className="divide-y divide-slate-100 text-xs">
                {lessons
                  .filter((l) => vLibraryCourseFilter === 'all' || l.courseId === vLibraryCourseFilter)
                  .map((l) => {
                    const delKey = `lesson:${l.id}`;
                    const isConfirming = confirmDeleteKey === delKey;
                    const isDeleting = deletingKey === delKey;
                    return (
                      <div key={l.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <div className="font-semibold text-[#0A1633]">{l.title}</div>
                          <div className="text-slate-500">
                            {courses.find((c) => c.id === l.courseId)?.title || l.courseId} · {l.videoFileName || 'video'}
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-3">
                          <button
                            type="button"
                            onClick={() => handlePreviewMedia(l.videoStoragePath, l.courseId, setPreviewLessonUrl)}
                            className="text-[#1D4ED8] font-semibold inline-flex items-center gap-1"
                          >
                            <Eye className="w-3.5 h-3.5" /> Preview
                          </button>
                          {l.videoStoragePath && (
                            <button
                              type="button"
                              disabled={busyAction === `dl_lesson:${l.id}`}
                              onClick={() =>
                                handleAdminDownloadVideo(
                                  `dl_lesson:${l.id}`,
                                  l.videoStoragePath,
                                  l.title,
                                )
                              }
                              className="text-emerald-700 hover:text-emerald-800 font-semibold inline-flex items-center gap-1 disabled:opacity-50"
                            >
                              <Download className="w-3.5 h-3.5" />
                              {busyAction === `dl_lesson:${l.id}`
                                ? (lang === 'bn' ? 'প্রস্তুত হচ্ছে...' : 'Preparing...')
                                : (lang === 'bn' ? 'ডাউনলোড' : 'Download')}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setReplacingLessonId(l.id)}
                            className="text-slate-700 font-semibold inline-flex items-center gap-1"
                          >
                            <RefreshCw className="w-3.5 h-3.5" /> Replace
                          </button>
                          {isConfirming ? (
                            <span className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={isDeleting}
                                onClick={() => handleDeleteLesson(l)}
                                className="px-2.5 py-1 rounded-md bg-red-600 text-white font-semibold disabled:opacity-50"
                              >
                                {isDeleting ? 'Deleting...' : 'Confirm'}
                              </button>
                              <button
                                type="button"
                                disabled={isDeleting}
                                onClick={() => setConfirmDeleteKey(null)}
                                className="px-2.5 py-1 rounded-md border border-slate-300 text-slate-600 font-semibold"
                              >
                                Cancel
                              </button>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteKey(delKey)}
                              className="text-red-600 font-semibold inline-flex items-center gap-1"
                            >
                              <Trash2 className="w-3.5 h-3.5" /> Delete
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>
          </div>
        )}

        {/* 5. Live Classes */}
        {activeView === 'admin_live_classes' && (
          <div className="space-y-6">
            <form onSubmit={handleCreateLiveClass} className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
              <h1 className="font-display text-xl font-bold text-[#0A1633]">{t(lang, 'admLiveClasses')}</h1>
              <div className="grid sm:grid-cols-2 gap-3 text-xs">
                <select value={lcCourseId} onChange={(e) => setLcCourseId(e.target.value)} className="px-3 py-2 rounded-lg border border-slate-300 bg-white">
                  {courses.map((c) => <option key={c.id} value={c.id}>{c.classLevel} · {c.title}</option>)}
                </select>
                <select
                  value={lcChapterId}
                  onChange={(e) => setLcChapterId(e.target.value)}
                  className="px-3 py-2 rounded-lg border border-slate-300 bg-white"
                >
                  {lcChapters.map((ch) => (
                    <option key={ch.id} value={ch.id}>
                      {ch.title}
                    </option>
                  ))}
                  <option value="__custom__">
                    {lang === 'bn'
                      ? '+ কাস্টম অধ্যায় (নিজে লিখুন)...'
                      : '+ Custom Chapter (Write your own)...'}
                  </option>
                </select>
                {(lcChapterId === '__custom__' || !lcChapterId || lcChapters.length === 0) && (
                  <input
                    value={lcChapterName}
                    onChange={(e) => setLcChapterName(e.target.value)}
                    placeholder={
                      lang === 'bn'
                        ? 'নিজস্ব অধ্যায়ের নাম লিখুন (যেমন: Algebra — Part 1/2 এখানে সেভ হবে)'
                        : 'Type custom chapter name (e.g. Algebra — Part 1/2 groups here)'
                    }
                    className="px-3 py-2 rounded-lg border border-[#1D4ED8] bg-blue-50/30 sm:col-span-2 focus:outline-none"
                  />
                )}
                <input required value={lcTitle} onChange={(e) => setLcTitle(e.target.value)} placeholder="Live Class Title (e.g. Trigonometry Part 1)" className="px-3 py-2 rounded-lg border border-slate-300" />
                <input value={lcTitleBn} onChange={(e) => setLcTitleBn(e.target.value)} placeholder="শিরোনাম (বাংলা)" className="px-3 py-2 rounded-lg border border-slate-300" />
                <input value={lcTeacher} onChange={(e) => setLcTeacher(e.target.value)} placeholder="Instructor Name" className="px-3 py-2 rounded-lg border border-slate-300" />
                <input type="datetime-local" required value={lcDateTime} onChange={(e) => setLcDateTime(e.target.value)} className="px-3 py-2 rounded-lg border border-slate-300" />
                <input
                  value={lcRoomName}
                  onChange={(e) => setLcRoomName(e.target.value)}
                  placeholder="Classroom Code / Topic Tag (optional)"
                  className="px-3 py-2 rounded-lg border border-slate-300 sm:col-span-2"
                />
              </div>
              <button
                type="submit"
                disabled={busyAction === 'create_live'}
                className="px-5 py-2.5 rounded-xl bg-[#1D4ED8] text-white text-xs font-semibold disabled:opacity-50"
              >
                {busyAction === 'create_live'
                  ? t(lang, 'loading')
                  : 'Schedule Live Class (Inbuilt Camera & Live Studio)'}
              </button>
            </form>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <h2 className="text-base font-bold text-[#0A1633]">Scheduled & Past Live Classes ({liveClasses.length})</h2>
              {liveClasses.map((lc) => {
                const delKey = `live:${lc.id}`;
                const isConfirming = confirmDeleteKey === delKey;
                const isDeleting = deletingKey === delKey;
                const linkedRecording = recordings.find((r) => r.liveClassId === lc.id && r.storagePath);
                return (
                  <div key={lc.id} className="p-3.5 rounded-xl bg-[#F4F6FA] flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <div className="font-bold text-[#0A1633]">{lc.title}</div>
                      <div className="text-slate-500 font-mono-num">
                        {formatSafeDateTime(lc.scheduledAt, lang)} · Room: {lc.roomName} · Status: {lc.status}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onEnterLiveClass(lc)}
                        className="px-4 py-2 rounded-lg bg-[#0A1633] hover:bg-[#1D4ED8] text-white font-semibold"
                      >
                        Open Live Camera & Host Studio
                      </button>
                      {linkedRecording?.storagePath && (
                        <button
                          type="button"
                          disabled={busyAction === `dl_live_rec:${lc.id}`}
                          onClick={() =>
                            handleAdminDownloadVideo(
                              `dl_live_rec:${lc.id}`,
                              linkedRecording.storagePath,
                              linkedRecording.title || lc.title,
                            )
                          }
                          className="px-3 py-2 rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                        >
                          <Download className="w-3.5 h-3.5" />
                          {busyAction === `dl_live_rec:${lc.id}`
                            ? (lang === 'bn' ? 'প্রস্তুত হচ্ছে...' : 'Preparing...')
                            : (lang === 'bn' ? 'রেকর্ডিং ডাউনলোড' : 'Download Recording')}
                        </button>
                      )}
                      {editingLiveId === lc.id ? (
                        <span className="inline-flex flex-wrap items-center gap-1.5">
                          <input
                            type="datetime-local"
                            value={editingLiveTime}
                            onChange={(e) => setEditingLiveTime(e.target.value)}
                            className="px-2.5 py-1.5 rounded-lg border border-[#1D4ED8] bg-white text-xs"
                          />
                          <button
                            type="button"
                            disabled={busyAction === `reschedule:${lc.id}`}
                            onClick={() => handleUpdateLiveSchedule(lc)}
                            className="px-3 py-1.5 rounded-lg bg-[#1D4ED8] text-white font-semibold disabled:opacity-50"
                          >
                            {busyAction === `reschedule:${lc.id}` ? 'Saving...' : 'Save Time'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingLiveId(null);
                              setEditingLiveTime('');
                            }}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-600 font-semibold"
                          >
                            Cancel
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingLiveId(lc.id);
                            setEditingLiveTime(toLocalDateTimeValue(lc.scheduledAt));
                          }}
                          className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-[#0A1633] hover:border-[#1D4ED8] font-semibold"
                        >
                          {lang === 'bn' ? 'সময় পরিবর্তন' : 'Edit Schedule'}
                        </button>
                      )}
                      {isConfirming ? (
                        <span className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isDeleting}
                            onClick={() => handleDeleteLiveClass(lc)}
                            className="px-3 py-2 rounded-lg bg-red-600 text-white font-semibold disabled:opacity-50"
                          >
                            {isDeleting ? 'Deleting...' : 'Confirm'}
                          </button>
                          <button
                            type="button"
                            disabled={isDeleting}
                            onClick={() => setConfirmDeleteKey(null)}
                            className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 font-semibold"
                          >
                            Cancel
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteKey(delKey)}
                          className="px-3 py-2 rounded-lg border border-red-200 bg-white text-red-600 hover:bg-red-50 font-semibold inline-flex items-center gap-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Delete
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* 6. Recorded Classes (Strict real DB records) */}
        {activeView === 'admin_recorded_classes' && (
          <div className="space-y-6">
            <div>
              <h1 className="font-display text-2xl font-bold text-[#0A1633]">{t(lang, 'admRecordedClasses')}</h1>
              <p className="text-xs text-slate-500 font-mono-num mt-1">
                Database Recording Count: {recordings.length} (Always synced with actual DB records)
              </p>
            </div>

            {recPreviewUrl && (
              <div className="bg-[#0A1633] rounded-xl overflow-hidden">
                <div className="px-4 py-2 text-white text-xs flex justify-between">
                  <span>{recPreviewTitle}</span>
                  <button onClick={() => setRecPreviewUrl('')}>Close</button>
                </div>
                <NextStepVideoPlayer src={recPreviewUrl} title={recPreviewTitle} />
              </div>
            )}

            {recordings.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
                No recorded classes available.
              </div>
            ) : (
              <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
                {recordings.map((rec) => {
                  const delKey = `rec:${rec.id}`;
                  const isConfirming = confirmDeleteKey === delKey;
                  const isDeleting = deletingKey === delKey;
                  return (
                    <div key={rec.id} className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                      <div>
                        <div className="font-bold text-[#0A1633]">{rec.title}</div>
                        <div className="text-slate-500">
                          Course: {courses.find((c) => c.id === rec.courseId)?.title || rec.courseId} · State:{' '}
                          <span className="font-semibold">{rec.status}</span> ·{' '}
                          <span className="font-semibold">{rec.isPublished ? 'Published' : 'Unpublished'}</span>
                        </div>
                        {rec.status === 'processing' && (
                          <div className="text-amber-700 font-medium mt-1">Recording is being processed.</div>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {rec.storagePath && rec.status === 'completed' && (
                          <button
                            type="button"
                            onClick={() => {
                              setRecPreviewTitle(rec.title);
                              handlePreviewMedia(rec.storagePath!, rec.courseId, setRecPreviewUrl);
                            }}
                            className="px-3 py-1.5 rounded-lg border border-slate-300 font-semibold"
                          >
                            Preview
                          </button>
                        )}
                        {rec.storagePath && (
                          <button
                            type="button"
                            disabled={busyAction === `dl_rec:${rec.id}`}
                            onClick={() =>
                              handleAdminDownloadVideo(
                                `dl_rec:${rec.id}`,
                                rec.storagePath,
                                rec.title,
                              )
                            }
                            className="px-3 py-1.5 rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                          >
                            <Download className="w-3.5 h-3.5" />
                            {busyAction === `dl_rec:${rec.id}`
                              ? (lang === 'bn' ? 'প্রস্তুত হচ্ছে...' : 'Preparing...')
                              : (lang === 'bn' ? 'গ্যালারিতে সেভ' : 'Save to Gallery')}
                          </button>
                        )}
                        {rec.status === 'completed' && (
                          <button
                            type="button"
                            onClick={() => handleTogglePublishRecording(rec)}
                            className="px-3 py-1.5 rounded-lg bg-[#1D4ED8] text-white font-semibold"
                          >
                            {rec.isPublished ? 'Unpublish' : 'Publish to Students'}
                          </button>
                        )}
                        {isConfirming ? (
                          <span className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isDeleting}
                              onClick={() => handleDeleteRecording(rec)}
                              className="px-3 py-1.5 rounded-lg bg-red-600 text-white font-semibold disabled:opacity-50"
                            >
                              {isDeleting ? 'Deleting...' : 'Confirm'}
                            </button>
                            <button
                              type="button"
                              disabled={isDeleting}
                              onClick={() => setConfirmDeleteKey(null)}
                              className="px-3 py-1.5 rounded-lg border border-slate-300 text-slate-600 font-semibold"
                            >
                              Cancel
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteKey(delKey)}
                            className="px-3 py-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 font-semibold inline-flex items-center gap-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" /> Delete
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* 7. Logged-In Users & Student Management (STRICTLY ADMIN-ONLY) */}
        {activeView === 'admin_students' && (
          <div className="space-y-5">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h1 className="font-display text-xl font-bold text-[#0A1633] flex items-center gap-2">
                    <Users className="w-5 h-5 text-[#1D4ED8]" />
                    {lang === 'bn'
                      ? `পেজে লগইন করা ব্যবহারকারী ও শিক্ষার্থী (${students.length})`
                      : `Logged-In Users & Students (${students.length})`}
                  </h1>
                  <p className="text-xs text-slate-500 mt-1 flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>
                      {lang === 'bn'
                        ? 'গোপনীয়তা সুরক্ষিত: কে কে লগইন করেছে তা শুধুমাত্র আপনি (Admin) দেখতে পাবেন, অন্য কেউ নয়।'
                        : 'Private & Restricted: Only the verified Admin can view who has logged in.'}
                    </span>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="px-2.5 py-1 rounded-lg bg-blue-50 text-[#1D4ED8] font-semibold">
                    Google: {students.filter((s) => s.authProvider === 'google').length}
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-semibold">
                    Email: {students.filter((s) => s.authProvider !== 'google').length}
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 font-semibold">
                    Verified: {students.filter((s) => s.emailVerified).length}
                  </span>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5 text-xs">
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={studentSearch}
                    onChange={(e) => setStudentSearch(e.target.value)}
                    placeholder={
                      lang === 'bn'
                        ? 'নাম, ইমেইল বা শ্রেণি দিয়ে খুঁজুন...'
                        : 'Search by name, email, or class...'
                    }
                    className="w-full pl-8 pr-3 py-2 rounded-lg border border-slate-300"
                  />
                </div>
                <select
                  value={studentFilter}
                  onChange={(e) =>
                    setStudentFilter(e.target.value as 'all' | 'google' | 'email' | 'verified')
                  }
                  className="px-3 py-2 rounded-lg border border-slate-300 bg-white"
                >
                  <option value="all">{lang === 'bn' ? 'সকল লগইন' : 'All Logins'}</option>
                  <option value="google">Google Login</option>
                  <option value="email">Email / Password</option>
                  <option value="verified">{lang === 'bn' ? 'ভেরিফায়েড' : 'Verified Only'}</option>
                </select>
              </div>

              {filteredStudents.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-500">
                  {lang === 'bn' ? 'কোনো ব্যবহারকারী পাওয়া যায়নি।' : 'No matching users found.'}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 text-slate-500 bg-slate-50">
                      <tr>
                        <th className="py-2.5 px-3">{lang === 'bn' ? 'নাম' : 'Name'}</th>
                        <th className="py-2.5 px-3">{lang === 'bn' ? 'ইমেইল' : 'Email'}</th>
                        <th className="py-2.5 px-3">{lang === 'bn' ? 'পদ্ধতি' : 'Login Via'}</th>
                        <th className="py-2.5 px-3">{lang === 'bn' ? 'শ্রেণি' : 'Class'}</th>
                        <th className="py-2.5 px-3">{lang === 'bn' ? 'সর্বশেষ লগইন' : 'Last Login'}</th>
                        <th className="py-2.5 px-3">{lang === 'bn' ? 'মোট' : 'Count'}</th>
                        <th className="py-2.5 px-3">{lang === 'bn' ? 'অবস্থা' : 'Status'}</th>
                        <th className="py-2.5 px-3">{lang === 'bn' ? 'কোর্স' : 'Enrolled'}</th>
                        <th className="py-2.5 px-3 text-right">{lang === 'bn' ? 'অ্যাকশন' : 'Action'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredStudents.map((s) => {
                        const isSelfOrAdmin = s.uid === user.uid || s.email === ADMIN_EMAIL || s.role === 'admin';
                        const stuEnrollments = enrollments.filter((e) => e.userId === s.uid && e.status === 'active');
                        const userDelKey = `user:${s.uid}`;
                        const isConfirmingUserDel = confirmDeleteKey === userDelKey;
                        const isDeletingUser = deletingKey === userDelKey;
                        return (
                          <tr key={s.uid} className="hover:bg-slate-50 align-top">
                            <td className="py-2.5 px-3 font-semibold text-[#0A1633] whitespace-nowrap">
                              {s.displayName}
                              {s.role === 'admin' && (
                                <span className="ml-1.5 px-1.5 py-0.5 rounded bg-[#0A1633] text-white text-[10px]">
                                  Admin
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 font-mono-num text-slate-700">{s.email}</td>
                            <td className="py-2.5 px-3 whitespace-nowrap">
                              <span
                                className={`px-2 py-0.5 rounded font-semibold ${
                                  s.authProvider === 'google'
                                    ? 'bg-blue-50 text-[#1D4ED8]'
                                    : 'bg-slate-100 text-slate-700'
                                }`}
                              >
                                {s.authProvider === 'google' ? 'Google' : 'Email'}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 whitespace-nowrap">{s.classLevel || '-'}</td>
                            <td className="py-2.5 px-3 font-mono-num text-slate-600 whitespace-nowrap">
                              <span className="inline-flex items-center gap-1">
                                <Clock className="w-3 h-3 text-slate-400" />
                                {formatSafeDateTime(s.lastLoginAt || s.updatedAt || s.createdAt, lang)}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 font-mono-num font-bold text-[#0A1633]">
                              {s.loginCount || 1}
                            </td>
                            <td className="py-2.5 px-3 whitespace-nowrap">
                              <span
                                className={`font-semibold ${
                                  s.emailVerified ? 'text-emerald-700' : 'text-amber-700'
                                }`}
                              >
                                {s.emailVerified ? 'Verified' : 'Pending'}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 min-w-[150px]">
                              {stuEnrollments.length === 0 ? (
                                <span className="text-slate-400">-</span>
                              ) : (
                                <div className="flex flex-wrap gap-1">
                                  {stuEnrollments.map((enr) => {
                                    const cName = courses.find((c) => c.id === enr.courseId)?.title || enr.courseId;
                                    const enrDelKey = `enr:${enr.id}`;
                                    return (
                                      <span
                                        key={enr.id}
                                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-50 text-[#0A1633] border border-blue-200 text-[11px]"
                                      >
                                        <span className="truncate max-w-[110px]">{cName}</span>
                                        {confirmDeleteKey === enrDelKey ? (
                                          <button
                                            type="button"
                                            disabled={deletingKey === enrDelKey}
                                            onClick={() => handleRemoveEnrollment(enr)}
                                            className="px-1.5 py-0.5 rounded bg-red-600 text-white text-[10px] font-bold"
                                          >
                                            {lang === 'bn' ? 'নিশ্চিত' : 'Yes'}
                                          </button>
                                        ) : (
                                          <button
                                            type="button"
                                            title={lang === 'bn' ? 'কোর্স থেকে সরান' : 'Remove from course'}
                                            onClick={() => setConfirmDeleteKey(enrDelKey)}
                                            className="text-red-600 hover:text-red-800 font-bold leading-none"
                                          >
                                            ×
                                          </button>
                                        )}
                                      </span>
                                    );
                                  })}
                                </div>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-right whitespace-nowrap">
                              {!isSelfOrAdmin && (
                                isConfirmingUserDel ? (
                                  <span className="inline-flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      disabled={isDeletingUser}
                                      onClick={() => handleRemoveStudent(s)}
                                      className="px-2.5 py-1 rounded bg-red-600 text-white text-[11px] font-semibold disabled:opacity-50"
                                    >
                                      {isDeletingUser
                                        ? (lang === 'bn' ? 'সরানো হচ্ছে...' : 'Removing...')
                                        : (lang === 'bn' ? 'নিশ্চিত' : 'Confirm')}
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isDeletingUser}
                                      onClick={() => setConfirmDeleteKey(null)}
                                      className="px-2 py-1 rounded border border-slate-300 bg-white text-slate-700 text-[11px] font-semibold"
                                    >
                                      {lang === 'bn' ? 'বাতিল' : 'Cancel'}
                                    </button>
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteKey(userDelKey)}
                                    className="px-2.5 py-1 rounded border border-red-200 bg-white text-red-600 hover:bg-red-50 text-[11px] font-semibold inline-flex items-center gap-1"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                    {lang === 'bn' ? 'ব্যবহারকারী সরান' : 'Remove'}
                                  </button>
                                )
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* 8. Enrollment Management */}
        {activeView === 'admin_enrollments' && (
          <div className="space-y-6">
            <form onSubmit={handleManualEnroll} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <h1 className="font-display text-xl font-bold text-[#0A1633]">{t(lang, 'admEnrollments')}</h1>
              <div className="grid sm:grid-cols-2 gap-3 text-xs">
                <select value={enrUserId} onChange={(e) => setEnrUserId(e.target.value)} className="px-3 py-2 rounded-lg border border-slate-300 bg-white">
                  <option value="">Select Student...</option>
                  {students.map((s) => <option key={s.uid} value={s.uid}>{s.displayName} ({s.email})</option>)}
                </select>
                <select value={enrCourseId} onChange={(e) => setEnrCourseId(e.target.value)} className="px-3 py-2 rounded-lg border border-slate-300 bg-white">
                  {courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
                </select>
              </div>
              <button type="submit" className="px-4 py-2 rounded-lg bg-[#1D4ED8] text-white text-xs font-semibold">
                Grant Course Enrollment
              </button>
            </form>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2 text-xs">
              {enrollments.length === 0 ? (
                <div className="py-6 text-center text-slate-500">
                  {lang === 'bn' ? 'এখনো কোনো কোর্স এনরোলমেন্ট নেই।' : 'No course enrollments yet.'}
                </div>
              ) : (
                enrollments.map((enr) => {
                  const stu = students.find((s) => s.uid === enr.userId);
                  const crs = courses.find((c) => c.id === enr.courseId);
                  const delKey = `enr:${enr.id}`;
                  const isConfirming = confirmDeleteKey === delKey;
                  const isDeleting = deletingKey === delKey;
                  return (
                    <div key={enr.id} className="py-2.5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="min-w-0">
                        <span className="font-semibold text-[#0A1633]">{stu?.displayName || enr.userId}</span>
                        {stu?.email && <span className="text-slate-500 ml-1.5 font-mono-num">({stu.email})</span>}
                        <span className="mx-1.5 text-slate-400">→</span>
                        <span className="font-semibold text-[#1D4ED8]">{crs?.title || enr.courseId}</span>
                        <span className="ml-1.5 text-slate-500">({enr.source})</span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className={`px-2 py-0.5 rounded font-semibold ${enr.status === 'active' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
                          {enr.status}
                        </span>
                        {isConfirming ? (
                          <span className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isDeleting}
                              onClick={() => handleRemoveEnrollment(enr)}
                              className="px-2.5 py-1 rounded bg-red-600 text-white text-xs font-semibold disabled:opacity-50"
                            >
                              {isDeleting
                                ? (lang === 'bn' ? 'সরানো হচ্ছে...' : 'Removing...')
                                : (lang === 'bn' ? 'নিশ্চিত' : 'Confirm')}
                            </button>
                            <button
                              type="button"
                              disabled={isDeleting}
                              onClick={() => setConfirmDeleteKey(null)}
                              className="px-2.5 py-1 rounded border border-slate-300 bg-white text-slate-700 text-xs font-semibold"
                            >
                              {lang === 'bn' ? 'বাতিল' : 'Cancel'}
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteKey(delKey)}
                            className="px-2.5 py-1 rounded border border-red-200 bg-white text-red-600 hover:bg-red-50 text-xs font-semibold inline-flex items-center gap-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            {lang === 'bn' ? 'কোর্স থেকে সরান' : 'Remove'}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* 9. Payment Management */}
        {activeView === 'admin_payments' && (
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <h1 className="font-display text-xl font-bold text-[#0A1633] mb-4">{t(lang, 'admPayments')}</h1>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2 pr-3">Student</th>
                    <th className="py-2 pr-3">Course</th>
                    <th className="py-2 pr-3">Method</th>
                    <th className="py-2 pr-3">Amount</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {payments.map((p) => (
                    <tr key={p.id}>
                      <td className="py-2.5 pr-3">{p.userEmail || p.userId}</td>
                      <td className="py-2.5 pr-3">{p.courseTitle || p.courseId}</td>
                      <td className="py-2.5 pr-3 uppercase">{p.method}</td>
                      <td className="py-2.5 pr-3 font-mono-num font-bold">₹{p.amount}</td>
                      <td className="py-2.5 pr-3 font-semibold">{p.status}</td>
                      <td className="py-2.5 text-right">
                        {p.status === 'refund_requested' && (
                          <button
                            onClick={() => handleApproveRefund(p)}
                            className="text-red-600 font-semibold hover:underline"
                          >
                            Approve Refund
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* 10. Doubt Management */}
        {activeView === 'admin_doubts' && (
          <div className="space-y-4">
            <h1 className="font-display text-xl font-bold text-[#0A1633]">{t(lang, 'admDoubts')}</h1>
            {doubts.map((d) => (
              <div key={d.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                <div className="flex flex-col sm:flex-row justify-between items-start gap-3">
                  <div>
                    <div className="text-xs text-slate-500">{d.userName} · Status: {d.status}</div>
                    <h3 className="text-sm font-bold text-[#0A1633]">{d.title}</h3>
                    <p className="text-xs text-slate-600 mt-1">{d.questionText}</p>
                    {d.imageUrl && (
                      <img src={d.imageUrl} alt="Student doubt" className="mt-2 max-h-40 rounded-lg border border-slate-200 object-contain" />
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      onClick={() => setActiveDoubt(activeDoubt?.id === d.id ? null : d)}
                      className="px-3 py-1.5 rounded-lg bg-[#1D4ED8] text-white text-xs font-semibold"
                    >
                      Reply
                    </button>
                    {d.status !== 'resolved' && (
                      <button
                        type="button"
                        disabled={busyAction === `resolve_doubt:${d.id}`}
                        onClick={async () => {
                          setErrMsg('');
                          setBusyAction(`resolve_doubt:${d.id}`);
                          try {
                            await updateDoc(doc(db, 'doubts', d.id), {
                              status: 'resolved',
                              updatedAt: serverTimestamp(),
                            });
                            setStatusMsg('Doubt marked as resolved.');
                          } catch (err) {
                            setErrMsg(err instanceof Error ? err.message : 'Failed to update doubt.');
                          } finally {
                            setBusyAction(null);
                          }
                        }}
                        className="px-3 py-1.5 rounded-lg border border-emerald-300 text-emerald-700 text-xs font-semibold disabled:opacity-50"
                      >
                        Mark Resolved
                      </button>
                    )}
                    {confirmDeleteKey === `doubt:${d.id}` ? (
                      <span className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={deletingKey === `doubt:${d.id}`}
                          onClick={() => handleDeleteDoubt(d)}
                          className="px-2.5 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold disabled:opacity-50"
                        >
                          {deletingKey === `doubt:${d.id}` ? 'Deleting...' : 'Confirm'}
                        </button>
                        <button
                          type="button"
                          disabled={deletingKey === `doubt:${d.id}`}
                          onClick={() => setConfirmDeleteKey(null)}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold"
                        >
                          Cancel
                        </button>
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteKey(`doubt:${d.id}`)}
                        className="px-2.5 py-1.5 rounded-lg border border-red-200 bg-white text-red-600 hover:bg-red-50 text-xs font-semibold inline-flex items-center gap-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Delete
                      </button>
                    )}
                  </div>
                </div>
                {activeDoubt?.id === d.id && (
                  <form onSubmit={handleReplyDoubt} className="pt-3 border-t border-slate-200 space-y-2 text-xs">
                    {doubtReplies.map((r) => (
                      <div key={r.id} className="p-2.5 rounded-lg bg-[#F4F6FA]">
                        <strong>{r.userName}:</strong> {r.message}
                      </div>
                    ))}
                    <textarea
                      required
                      rows={2}
                      value={doubtReplyText}
                      onChange={(e) => setDoubtReplyText(e.target.value)}
                      placeholder="Write step-by-step solution..."
                      className="w-full px-3 py-2 rounded-lg border border-slate-300"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <input type="file" accept="image/*" onChange={(e) => setDoubtSolFile(e.target.files?.[0] || null)} />
                      <button
                        type="submit"
                        disabled={busyAction === `reply_doubt:${d.id}`}
                        className="px-4 py-2 rounded-lg bg-[#0A1633] text-white font-semibold disabled:opacity-50"
                      >
                        {busyAction === `reply_doubt:${d.id}` ? t(lang, 'loading') : 'Send Solution'}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            ))}
          </div>
        )}

        {/* 11. Study Materials */}
        {activeView === 'admin_materials' && (
          <div className="space-y-6">
            {courses.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-3">
                <p className="text-sm text-slate-600">Create a course first before uploading study materials.</p>
                <button
                  type="button"
                  onClick={() => onNavigate('admin_add_course')}
                  className="px-5 py-2.5 rounded-xl bg-[#1D4ED8] text-white text-xs font-semibold"
                >
                  + {t(lang, 'admAddCourse')}
                </button>
              </div>
            ) : (
            <form onSubmit={handleUploadMaterial} className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4 text-xs">
              <h1 className="font-display text-xl font-bold text-[#0A1633]">{t(lang, 'admMaterials')}</h1>
              <div className="grid sm:grid-cols-2 gap-3">
                <select value={mCourseId} onChange={(e) => setMCourseId(e.target.value)} className="px-3 py-2 rounded-lg border border-slate-300 bg-white">
                  {courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
                </select>
                <select
                  value={mChapterId}
                  onChange={(e) => setMChapterId(e.target.value)}
                  className="px-3 py-2 rounded-lg border border-slate-300 bg-white"
                >
                  {mChapters.map((ch) => (
                    <option key={ch.id} value={ch.id}>
                      {ch.title}
                    </option>
                  ))}
                  <option value="__custom__">
                    {lang === 'bn'
                      ? '+ কাস্টম অধ্যায় (নিজে লিখুন)...'
                      : '+ Custom Chapter (Write your own)...'}
                  </option>
                </select>
                {(mChapterId === '__custom__' || mChapters.length === 0) && (
                  <input
                    value={mCustomChapter}
                    onChange={(e) => setMCustomChapter(e.target.value)}
                    placeholder={
                      lang === 'bn'
                        ? 'নিজস্ব অধ্যায়ের নাম লিখুন (যেমন: Algebra)...'
                        : 'Type custom chapter name...'
                    }
                    className="px-3 py-2 rounded-lg border border-[#1D4ED8] bg-blue-50/30 sm:col-span-2 focus:outline-none"
                  />
                )}
                <input required value={mTitle} onChange={(e) => setMTitle(e.target.value)} placeholder="Material Title (English)" className="px-3 py-2 rounded-lg border border-slate-300" />
                <input value={mTitleBn} onChange={(e) => setMTitleBn(e.target.value)} placeholder="ম্যাটেরিয়ালের নাম (বাংলা)" className="px-3 py-2 rounded-lg border border-slate-300" />
                <select value={mType} onChange={(e) => setMType(e.target.value as MaterialType)} className="px-3 py-2 rounded-lg border border-slate-300 bg-white sm:col-span-2">
                  <option value="pdf_note">PDF Note</option>
                  <option value="chapter_note">Chapter Note</option>
                  <option value="practice_sheet">Practice Sheet</option>
                  <option value="worksheet">Worksheet</option>
                  <option value="image_resource">Image Resource</option>
                </select>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 border border-dashed border-slate-300 rounded-xl p-4 bg-[#F4F6FA]">
                <label className="cursor-pointer inline-flex items-center gap-2 font-semibold text-[#1D4ED8]">
                  <Upload className="w-4 h-4" />
                  <span>{mFile ? mFile.name : 'Choose PDF, Doc, or Image File'}</span>
                  <input
                    type="file"
                    accept=".pdf,.doc,.docx,.ppt,.pptx,.txt,image/*"
                    className="hidden"
                    onChange={(e) => {
                      setErrMsg('');
                      setMFile(e.target.files?.[0] || null);
                    }}
                  />
                </label>
                <label className="inline-flex items-center gap-1.5">
                  <input type="checkbox" checked={mIsFree} onChange={(e) => setMIsFree(e.target.checked)} /> Free Access
                </label>
              </div>

              <div>
                <label className="block font-semibold mb-1 text-slate-700">
                  Or Paste Direct PDF / Document URL
                </label>
                <input
                  type="url"
                  value={mDirectUrl}
                  onChange={(e) => {
                    setErrMsg('');
                    setMDirectUrl(e.target.value);
                  }}
                  placeholder="https://example.com/notes/chapter1.pdf"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300"
                />
              </div>

              {uploadingMaterial && (
                <div className="space-y-1">
                  <div className="flex justify-between font-mono-num">
                    <span>Uploading...</span>
                    <span>{mUploadProgress}%</span>
                  </div>
                  <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                    <div className="h-full bg-[#1D4ED8]" style={{ width: `${mUploadProgress}%` }} />
                  </div>
                </div>
              )}

              {errMsg && <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">{errMsg}</div>}
              {statusMsg && <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-700">{statusMsg}</div>}

              <button
                type="submit"
                disabled={uploadingMaterial}
                className="px-5 py-2.5 rounded-xl bg-[#1D4ED8] text-white font-semibold disabled:opacity-60"
              >
                {uploadingMaterial ? 'Uploading...' : 'Upload Study Material'}
              </button>
            </form>
            )}

            <div className="bg-white border border-slate-200 rounded-xl p-5 divide-y divide-slate-100 text-xs">
              {materials.map((m) => (
                <div key={m.id} className="py-2.5 flex flex-wrap justify-between items-center gap-2">
                  <span className="min-w-0 truncate">{m.title} ({m.fileName})</span>
                  <button
                    type="button"
                    disabled={deletingKey === `mat:${m.id}`}
                    onClick={async () => {
                      setErrMsg('');
                      setDeletingKey(`mat:${m.id}`);
                      try {
                        await deleteDoc(doc(db, 'study_materials', m.id));
                        setStatusMsg('Study material deleted.');
                      } catch (err) {
                        setErrMsg(err instanceof Error ? err.message : 'Failed to delete material.');
                      } finally {
                        setDeletingKey(null);
                      }
                    }}
                    className="text-red-600 font-semibold shrink-0 disabled:opacity-50"
                  >
                    {deletingKey === `mat:${m.id}` ? 'Deleting...' : 'Delete'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 12. Support Tickets */}
        {activeView === 'admin_support' && (
          <div className="space-y-4">
            <h1 className="font-display text-xl font-bold text-[#0A1633]">{t(lang, 'admSupport')}</h1>
            {tickets.map((tk) => (
              <div key={tk.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 text-xs">
                <div className="flex flex-wrap justify-between items-start gap-4">
                  <div className="min-w-0">
                    <div className="font-semibold text-[#1D4ED8]">{tk.category} · {tk.userEmail}</div>
                    <h3 className="text-sm font-bold text-[#0A1633]">{tk.subject}</h3>
                    <p className="text-slate-600 mt-1">{tk.description}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveTicket(activeTicket?.id === tk.id ? null : tk)}
                      className="px-3 py-1.5 rounded-lg bg-[#1D4ED8] text-white font-semibold"
                    >
                      View Thread
                    </button>
                    <button
                      type="button"
                      disabled={busyAction === `tkt_status:${tk.id}`}
                      onClick={async () => {
                        setErrMsg('');
                        setBusyAction(`tkt_status:${tk.id}`);
                        try {
                          await updateDoc(doc(db, 'support_tickets', tk.id), {
                            status: tk.status === 'closed' ? 'open' : 'closed',
                            updatedAt: serverTimestamp(),
                          });
                          setStatusMsg(tk.status === 'closed' ? 'Ticket reopened.' : 'Ticket closed.');
                        } catch (err) {
                          setErrMsg(err instanceof Error ? err.message : 'Failed to update ticket.');
                        } finally {
                          setBusyAction(null);
                        }
                      }}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 font-semibold disabled:opacity-50"
                    >
                      {tk.status === 'closed' ? 'Reopen Ticket' : 'Close Ticket'}
                    </button>
                  </div>
                </div>
                {activeTicket?.id === tk.id && (
                  <form onSubmit={handleReplyTicket} className="pt-3 border-t border-slate-200 space-y-2">
                    {ticketMsgs.map((m) => (
                      <div key={m.id} className="p-2 rounded bg-[#F4F6FA]">
                        <strong>{m.userName}:</strong> {m.message}
                      </div>
                    ))}
                    <div className="flex gap-2">
                      <input
                        value={ticketReplyText}
                        onChange={(e) => setTicketReplyText(e.target.value)}
                        placeholder="Reply to student..."
                        className="flex-1 px-3 py-2 rounded-lg border border-slate-300"
                      />
                      <button
                        type="submit"
                        disabled={busyAction === `reply_ticket:${tk.id}`}
                        className="px-4 py-2 rounded-lg bg-[#0A1633] text-white font-semibold disabled:opacity-50"
                      >
                        {busyAction === `reply_ticket:${tk.id}` ? '...' : 'Send'}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            ))}
          </div>
        )}

        {/* 13. Notifications */}
        {activeView === 'admin_notifications' && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setErrMsg('');
              setStatusMsg('');
              setBusyAction('broadcast_notif');
              try {
                await notifyAll(nType, nTitle, nTitleBn || nTitle, nMessage, nMessageBn || nMessage, 'dashboard');
                setNTitle('');
                setNTitleBn('');
                setNMessage('');
                setNMessageBn('');
                setStatusMsg('Notification broadcast sent.');
              } catch (err) {
                setErrMsg(err instanceof Error ? err.message : 'Failed to send notification.');
              } finally {
                setBusyAction(null);
              }
            }}
            className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4 text-xs"
          >
            <h1 className="font-display text-xl font-bold text-[#0A1633]">{t(lang, 'admNotifications')}</h1>
            <select value={nType} onChange={(e) => setNType(e.target.value as AppNotification['type'])} className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white">
              <option value="announcement">Important Announcement</option>
              <option value="new_course">New Course</option>
              <option value="new_video">New Video</option>
              <option value="upcoming_live">Upcoming Live Class</option>
              <option value="live_started">Live Class Started</option>
              <option value="recording_published">Live Recording Published</option>
            </select>
            <input required value={nTitle} onChange={(e) => setNTitle(e.target.value)} placeholder="Title (English)" className="w-full px-3 py-2 rounded-lg border border-slate-300" />
            <input value={nTitleBn} onChange={(e) => setNTitleBn(e.target.value)} placeholder="শিরোনাম (বাংলা)" className="w-full px-3 py-2 rounded-lg border border-slate-300" />
            <textarea required rows={3} value={nMessage} onChange={(e) => setNMessage(e.target.value)} placeholder="Message (English)" className="w-full px-3 py-2 rounded-lg border border-slate-300" />
            <textarea rows={3} value={nMessageBn} onChange={(e) => setNMessageBn(e.target.value)} placeholder="বার্তা (বাংলা)" className="w-full px-3 py-2 rounded-lg border border-slate-300" />
            <button
              type="submit"
              disabled={busyAction === 'broadcast_notif'}
              className="px-5 py-2.5 rounded-xl bg-[#1D4ED8] text-white font-semibold disabled:opacity-50"
            >
              {busyAction === 'broadcast_notif' ? t(lang, 'loading') : 'Send Broadcast Notification'}
            </button>
          </form>
        )}

        {/* 14. Announcements */}
        {activeView === 'admin_announcements' && (
          <div className="space-y-6">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setErrMsg('');
                setStatusMsg('');
                setBusyAction('publish_ann');
                try {
                  const id = `ann_${Date.now()}`;
                  await setDoc(doc(db, 'announcements', id), {
                    id,
                    title: aTitle.trim().slice(0, 180),
                    titleBn: (aTitleBn || aTitle).trim().slice(0, 200),
                    body: aBody.trim().slice(0, 2000),
                    bodyBn: (aBodyBn || aBody).trim().slice(0, 2000),
                    isPinned: aPinned,
                    isPublished: true,
                    createdBy: user.uid,
                    createdAt: serverTimestamp(),
                    updatedAt: serverTimestamp(),
                  });
                  setATitle('');
                  setATitleBn('');
                  setABody('');
                  setABodyBn('');
                  setStatusMsg('Announcement published.');
                } catch (err) {
                  setErrMsg(err instanceof Error ? err.message : 'Failed to publish announcement.');
                } finally {
                  setBusyAction(null);
                }
              }}
              className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3 text-xs"
            >
              <h1 className="font-display text-xl font-bold text-[#0A1633]">{t(lang, 'admAnnouncements')}</h1>
              <input required value={aTitle} onChange={(e) => setATitle(e.target.value)} placeholder="Announcement Title" className="w-full px-3 py-2 rounded-lg border border-slate-300" />
              <input value={aTitleBn} onChange={(e) => setATitleBn(e.target.value)} placeholder="ঘোষণার শিরোনাম (বাংলা)" className="w-full px-3 py-2 rounded-lg border border-slate-300" />
              <textarea required rows={3} value={aBody} onChange={(e) => setABody(e.target.value)} placeholder="Announcement Body" className="w-full px-3 py-2 rounded-lg border border-slate-300" />
              <textarea rows={3} value={aBodyBn} onChange={(e) => setABodyBn(e.target.value)} placeholder="ঘোষণার বিস্তারিত (বাংলা)" className="w-full px-3 py-2 rounded-lg border border-slate-300" />
              <label className="inline-flex items-center gap-2"><input type="checkbox" checked={aPinned} onChange={(e) => setAPinned(e.target.checked)} /> Pin on Homepage</label>
              <div>
                <button
                  type="submit"
                  disabled={busyAction === 'publish_ann'}
                  className="px-5 py-2.5 rounded-xl bg-[#1D4ED8] text-white font-semibold disabled:opacity-50"
                >
                  {busyAction === 'publish_ann' ? t(lang, 'loading') : 'Publish Announcement'}
                </button>
              </div>
            </form>

            <div className="bg-white border border-slate-200 rounded-xl p-5 divide-y divide-slate-100 text-xs">
              {announcements.map((a) => (
                <div key={a.id} className="py-3 flex flex-wrap justify-between items-center gap-2">
                  <div className="min-w-0">
                    <div className="font-bold text-[#0A1633]">{a.title}</div>
                    <div className="text-slate-500">{a.body}</div>
                  </div>
                  <button
                    type="button"
                    disabled={deletingKey === `ann:${a.id}`}
                    onClick={async () => {
                      setErrMsg('');
                      setDeletingKey(`ann:${a.id}`);
                      try {
                        await deleteDoc(doc(db, 'announcements', a.id));
                        setStatusMsg('Announcement deleted.');
                      } catch (err) {
                        setErrMsg(err instanceof Error ? err.message : 'Failed to delete announcement.');
                      } finally {
                        setDeletingKey(null);
                      }
                    }}
                    className="text-red-600 font-semibold shrink-0 disabled:opacity-50"
                  >
                    {deletingKey === `ann:${a.id}` ? 'Deleting...' : 'Delete'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 15. Website Settings & Brand / Android Assets */}
        {activeView === 'admin_settings' && (
          <div className="space-y-6">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setErrMsg('');
                setStatusMsg('');
                try {
                  await setDoc(doc(db, 'settings', 'main'), {
                    id: 'main',
                    siteName: (sSiteName.trim() || 'NEXT STEP').slice(0, 80),
                    tagline: (sTagline.trim() || 'Your Learning, Your Future.').slice(0, 160),
                    taglineBn: sTaglineBn.trim().slice(0, 200),
                    supportEmail: sEmail.trim().slice(0, 160),
                    supportPhone: sPhone.trim().slice(0, 40),
                    officeAddress: sAddress.trim().slice(0, 300),
                    defaultLanguage: sDefaultLang,
                    updatedAt: serverTimestamp(),
                  });
                  setStatusMsg(
                    lang === 'bn'
                      ? 'ওয়েবসাইট সেটিংস সফলভাবে আপডেট করা হয়েছে!'
                      : 'Website settings saved successfully.',
                  );
                } catch (err) {
                  setErrMsg(err instanceof Error ? err.message : 'Failed to update settings.');
                }
              }}
              className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4 text-xs"
            >
              <h1 className="font-display text-xl font-bold text-[#0A1633]">{t(lang, 'admSettings')}</h1>
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Site Name</label>
                  <input value={sSiteName} onChange={(e) => setSSiteName(e.target.value)} placeholder="NEXT STEP" className="w-full px-3 py-2 rounded-lg border border-slate-300" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Default Language</label>
                  <select value={sDefaultLang} onChange={(e) => setSDefaultLang(e.target.value as Language)} className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white">
                    <option value="bn">Default: Bengali (বাংলা)</option>
                    <option value="en">Default: English</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Tagline (English)</label>
                  <input value={sTagline} onChange={(e) => setSTagline(e.target.value)} placeholder="Tagline (English)" className="w-full px-3 py-2 rounded-lg border border-slate-300" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Tagline (Bengali)</label>
                  <input value={sTaglineBn} onChange={(e) => setSTaglineBn(e.target.value)} placeholder="Tagline (Bengali)" className="w-full px-3 py-2 rounded-lg border border-slate-300" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    {lang === 'bn' ? 'যোগাযোগের Gmail / ইমেইল (ঐচ্ছিক)' : 'Contact Gmail / Email (Optional)'}
                  </label>
                  <input
                    type="email"
                    value={sEmail}
                    onChange={(e) => setSEmail(e.target.value)}
                    placeholder="yourname@gmail.com (খালি রাখতে পারেন)"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-semibold text-slate-700">
                      {lang === 'bn' ? 'ফোন নম্বর (ঐচ্ছিক — চাইলে খালি রাখুন)' : 'Phone Number (Optional)'}
                    </label>
                    {sPhone.trim() && (
                      <button
                        type="button"
                        onClick={() => setSPhone('')}
                        className="text-[11px] font-semibold text-red-600 hover:underline"
                      >
                        {lang === 'bn' ? 'নম্বর মুছুন' : 'Clear'}
                      </button>
                    )}
                  </div>
                  <input
                    value={sPhone}
                    onChange={(e) => setSPhone(e.target.value)}
                    placeholder={
                      lang === 'bn'
                        ? 'এখন না রাখতে চাইলে খালি রাখুন (পরে যোগ করতে পারবেন)'
                        : 'Leave blank if you do not want a phone number yet'
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  {lang === 'bn' ? 'ঠিকানা (ঐচ্ছিক)' : 'Office Address (Optional)'}
                </label>
                <input
                  value={sAddress}
                  onChange={(e) => setSAddress(e.target.value)}
                  placeholder={lang === 'bn' ? 'ঠিকানা (না রাখতে চাইলে খালি রাখুন)' : 'Address (optional)'}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300"
                />
              </div>
              <button type="submit" className="px-5 py-2.5 rounded-xl bg-[#1D4ED8] text-white font-semibold">
                {lang === 'bn' ? 'সেটিংস সেভ করুন' : 'Save Settings'}
              </button>
            </form>

            {/* Brand Kit: App Logo, Android App Icon & Splash Screen */}
            <div className="bg-white border border-slate-200 rounded-2xl p-6">
              <h2 className="text-base font-bold text-[#0A1633] mb-4">
                NEXT STEP Brand Identity & Android Capacitor Assets
              </h2>
              <div className="grid sm:grid-cols-2 gap-6 items-center">
                <div className="flex items-center gap-4">
                  <img src={APP_LOGO_SRC} alt="Android App Icon" className="w-20 h-20 rounded-2xl border border-slate-200 object-cover" />
                  <div className="text-xs space-y-1">
                    <div className="font-bold text-[#0A1633]">Android App Icon & Website Logo</div>
                    <div className="text-slate-500">App ID: com.nextstep.edu</div>
                    <div className="text-slate-500">Protected Screen: FLAG_SECURE</div>
                  </div>
                </div>
                <div className="flex items-center gap-4">
                  <img src={SPLASH_BANNER_SRC} alt="Android Splash Screen" className="w-16 h-28 rounded-xl border border-slate-200 object-cover" />
                  <div className="text-xs space-y-1">
                    <div className="font-bold text-[#0A1633]">Android Splash Screen</div>
                    <div className="text-slate-500">Configured in capacitor.config.ts</div>
                    <div className="text-slate-500">Theme: #0A1633 Dark Navy</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 16. Admin Profile */}
        {activeView === 'admin_profile' && (
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <h1 className="font-display text-xl font-bold text-[#0A1633] flex items-center gap-2">
              <ShieldCheck className="w-6 h-6 text-[#1D4ED8]" />
              {t(lang, 'admProfile')}
            </h1>
            <div className="grid sm:grid-cols-2 gap-4 text-xs">
              <div className="p-4 rounded-xl bg-[#F4F6FA]">
                <div className="text-slate-500">Verified Admin Account</div>
                <div className="font-bold text-sm text-[#0A1633] mt-0.5">{user.email}</div>
              </div>
              <div className="p-4 rounded-xl bg-[#F4F6FA]">
                <div className="text-slate-500">Privilege Enforcement</div>
                <div className="font-bold text-sm text-emerald-700 mt-0.5">
                  Firebase Auth + Cloud Firestore Security Rules Verified
                </div>
              </div>
            </div>
            <p className="text-xs text-slate-600">
              Admin privileges are bound exclusively to the verified Google account <strong>{ADMIN_EMAIL}</strong>. Public admin registration is disabled, and all writes are enforced directly by Firebase Cloud Firestore security rules.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
