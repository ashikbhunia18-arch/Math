import React, { useEffect, useState } from 'react';
import { getRedirectResult, onAuthStateChanged, signOut } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  Bell,
  BookOpen,
  GraduationCap,
  HelpCircle,
  Home,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Menu,
  Radio,
  ShieldCheck,
  Sparkles,
  User,
  Video,
  X,
} from 'lucide-react';
import { AdminPanel } from './components/AdminPanel';
import { AuthModal } from './components/AuthModal';
import { BrandLogo } from './components/BrandMark';
import { CourseCard } from './components/CourseCard';
import { CourseDetailView } from './components/CourseDetailView';
import { DoubtsView } from './components/DoubtsView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { HomePage } from './components/HomePage';
import { LiveClassroomView } from './components/LiveClassroomView';
import {
  NotificationsView,
  RecordedClassesView,
  StudentAccountView,
  StudyMaterialsView,
} from './components/MaterialsNotificationsAccount';
import { StudentDashboard } from './components/StudentDashboard';
import { SupportView } from './components/SupportView';
import { auth, db, ensureAuthPersistence, handleFirestoreError, OperationType } from './firebase/client';
import { t } from './i18n/translations';
import {
  ADMIN_EMAIL,
  CLASS_LEVELS,
  type Announcement,
  type AppNotification,
  type AppView,
  type Chapter,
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
  type SupportTicket,
  type UserProfile,
  type WebsiteSettings,
} from './types/lms';

function MainApp() {
  const [lang, setLang] = useState<Language>(() => {
    const saved = localStorage.getItem('ns_lang');
    return saved === 'en' ? 'en' : 'bn'; // Default language: Bengali
  });
  const [authReady, setAuthReady] = useState(false);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [activeView, setActiveView] = useState<AppView>('home');
  const [selectedCourse, setSelectedCourse] = useState<Course | null>(null);
  const [activeLiveClass, setActiveLiveClass] = useState<LiveClass | null>(null);
  const [authModal, setAuthModal] = useState<{
    open: boolean;
    mode: 'login' | 'signup' | 'forgot' | 'reset';
    oobCode?: string;
  }>({ open: false, mode: 'login' });
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [classFilter, setClassFilter] = useState<string>('all');

  // Firestore Collections State
  const [courses, setCourses] = useState<Course[]>([]);
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [progressList, setProgressList] = useState<LessonProgress[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [liveClasses, setLiveClasses] = useState<LiveClass[]>([]);
  const [recordings, setRecordings] = useState<Recording[]>([]);
  const [doubts, setDoubts] = useState<Doubt[]>([]);
  const [materials, setMaterials] = useState<StudyMaterial[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [students, setStudents] = useState<UserProfile[]>([]);
  const [settings, setSettings] = useState<WebsiteSettings | null>(null);

  const handleToggleLang = (nextLang: Language) => {
    setLang(nextLang);
    localStorage.setItem('ns_lang', nextLang);
    if (userProfile) {
      updateDoc(doc(db, 'users', userProfile.uid), {
        preferredLanguage: nextLang,
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    }
  };

  // Sync dynamic canonical URL, og:url, and HTML lang for SEO
  useEffect(() => {
    document.documentElement.lang = lang;
    const currentUrl = window.location.origin + window.location.pathname;
    const canonical = document.getElementById('canonical-link') as HTMLLinkElement | null;
    if (canonical) canonical.href = currentUrl;
    const ogUrl = document.getElementById('og-url-meta') as HTMLMetaElement | null;
    if (ogUrl) ogUrl.content = currentUrl;
  }, [lang, activeView, selectedCourse]);

  // Detect password reset oobCode or deep-link view in URL
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('mode') === 'resetPassword' && params.get('oobCode')) {
      setAuthModal({ open: true, mode: 'reset', oobCode: params.get('oobCode') || '' });
    }
    if (params.get('view') === 'courses' || params.get('view') === 'all_courses') {
      setActiveView('all_courses');
    }
  }, []);

  // Auth Readiness Gate + Persistent Session Hydration + Admin role verification directly via Firebase Auth
  useEffect(() => {
    void ensureAuthPersistence();
    getRedirectResult(auth).catch(() => {});
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        setUserProfile(null);
        setAuthReady(true);
        return;
      }

      const verifiedEmailFlag = fbUser.emailVerified;
      const verifiedRole: 'student' | 'admin' =
        fbUser.email === ADMIN_EMAIL && fbUser.emailVerified ? 'admin' : 'student';

      const pendingClass = localStorage.getItem('ns_pending_class') || 'Class 10';
      let cachedDisplayPrefs: Partial<UserProfile> = {};
      try {
        const rawCache = localStorage.getItem(`ns_profile_${fbUser.uid}`);
        if (rawCache) cachedDisplayPrefs = JSON.parse(rawCache) as Partial<UserProfile>;
      } catch {
        // Ignore malformed local cache
      }

      const safeName = (
        cachedDisplayPrefs.displayName ||
        fbUser.displayName ||
        fbUser.email?.split('@')[0] ||
        'Student'
      )
        .trim()
        .slice(0, 120) || 'Student';
      const safeEmail = (fbUser.email || '').trim().slice(0, 160);
      const safePhoto = (fbUser.photoURL || '').trim().slice(0, 500);
      const safeClass = (cachedDisplayPrefs.classLevel || pendingClass || 'Class 10')
        .trim()
        .slice(0, 32);
      const safePhone = cachedDisplayPrefs.phone ? cachedDisplayPrefs.phone.trim().slice(0, 32) : '';

      // Immediately hydrate baseline profile from Firebase Auth session so slow/offline Firestore reads never look logged out
      const baselineProfile: UserProfile = {
        uid: fbUser.uid,
        displayName: safeName,
        email: safeEmail,
        photoURL: safePhoto,
        role: verifiedRole,
        classLevel: safeClass,
        ...(safePhone ? { phone: safePhone } : {}),
        preferredLanguage:
          cachedDisplayPrefs.preferredLanguage === 'en' ||
          cachedDisplayPrefs.preferredLanguage === 'bn'
            ? cachedDisplayPrefs.preferredLanguage
            : lang,
        emailVerified: verifiedEmailFlag,
      };
      setUserProfile(baselineProfile);
      setAuthReady(true);

      // Restore last active portal view if user returned to app while still signed in
      const savedView = localStorage.getItem('ns_last_view') as AppView | null;
      const params = new URLSearchParams(window.location.search);
      if (!params.get('view') && savedView && savedView !== 'home') {
        if (savedView.startsWith('admin_') && verifiedRole !== 'admin') {
          setActiveView('dashboard');
        } else if (savedView === 'live_classroom') {
          setActiveView('live_classes');
        } else if (savedView === 'course_detail') {
          setActiveView('all_courses');
        } else {
          setActiveView(savedView);
        }
      }

      const userRef = doc(db, 'users', fbUser.uid);
      try {
        const snap = await getDoc(userRef);
        if (!snap.exists()) {
          await setDoc(userRef, {
            uid: fbUser.uid,
            displayName: baselineProfile.displayName,
            email: baselineProfile.email,
            photoURL: baselineProfile.photoURL || '',
            role: baselineProfile.role,
            classLevel: baselineProfile.classLevel || 'Class 10',
            ...(safePhone ? { phone: safePhone } : {}),
            preferredLanguage: baselineProfile.preferredLanguage,
            emailVerified: baselineProfile.emailVerified,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          localStorage.removeItem('ns_pending_class');
          try {
            localStorage.setItem(
              `ns_profile_${fbUser.uid}`,
              JSON.stringify({
                displayName: baselineProfile.displayName,
                classLevel: baselineProfile.classLevel,
                preferredLanguage: baselineProfile.preferredLanguage,
              }),
            );
          } catch {
            // Ignore storage quota errors
          }
        } else {
          const data = snap.data() as UserProfile;
          const syncedRole =
            fbUser.email === ADMIN_EMAIL && verifiedEmailFlag ? 'admin' : 'student';
          if (data.role !== syncedRole || data.emailVerified !== verifiedEmailFlag) {
            await updateDoc(userRef, {
              role: syncedRole,
              emailVerified: verifiedEmailFlag,
              updatedAt: serverTimestamp(),
            }).catch(() => {});
          }
          const mergedProfile: UserProfile = {
            ...data,
            uid: fbUser.uid,
            role: syncedRole,
            emailVerified: verifiedEmailFlag,
          };
          setUserProfile(mergedProfile);
          if (data.preferredLanguage === 'en' || data.preferredLanguage === 'bn') {
            setLang(data.preferredLanguage);
          }
          try {
            localStorage.setItem(
              `ns_profile_${fbUser.uid}`,
              JSON.stringify({
                displayName: mergedProfile.displayName,
                classLevel: mergedProfile.classLevel,
                phone: mergedProfile.phone,
                preferredLanguage: mergedProfile.preferredLanguage,
              }),
            );
          } catch {
            // Ignore storage quota errors
          }
        }
      } catch (err) {
        // Keep baseline session alive if Firestore is temporarily offline
        console.warn('Firestore profile sync deferred:', err);
      }
    });
    return unsub;
  }, []);

  // Public catalog listeners (published courses, announcements, scheduled/live classes, settings)
  useEffect(() => {
    const isAdmin =
      userProfile?.role === 'admin' &&
      userProfile.email === ADMIN_EMAIL &&
      userProfile.emailVerified;
    const coursesQuery = isAdmin
      ? query(collection(db, 'courses'), limit(100))
      : query(collection(db, 'courses'), where('isPublished', '==', true), limit(100));

    const unsubCourses = onSnapshot(
      coursesQuery,
      (snap) => setCourses(snap.docs.map((d) => d.data() as Course)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'courses'),
    );

    const chaptersQuery = isAdmin
      ? query(collection(db, 'chapters'), limit(200))
      : query(collection(db, 'chapters'), where('isPublished', '==', true), limit(200));
    const unsubChapters = onSnapshot(chaptersQuery, (snap) =>
      setChapters(snap.docs.map((d) => d.data() as Chapter)),
    );

    const lessonsQuery = isAdmin
      ? query(collection(db, 'lessons'), limit(300))
      : query(collection(db, 'lessons'), where('isPublished', '==', true), limit(300));
    const unsubLessons = onSnapshot(lessonsQuery, (snap) =>
      setLessons(snap.docs.map((d) => d.data() as Lesson)),
    );

    const annQuery = isAdmin
      ? query(collection(db, 'announcements'), limit(30))
      : query(collection(db, 'announcements'), where('isPublished', '==', true), limit(30));
    const unsubAnn = onSnapshot(annQuery, (snap) =>
      setAnnouncements(snap.docs.map((d) => d.data() as Announcement)),
    );

    const unsubSettings = onSnapshot(doc(db, 'settings', 'main'), (snap) => {
      if (snap.exists()) setSettings(snap.data() as WebsiteSettings);
    });

    const liveQuery = isAdmin
      ? query(collection(db, 'live_classes'), limit(50))
      : query(collection(db, 'live_classes'), where('status', 'in', ['scheduled', 'live']), limit(50));
    const unsubLive = onSnapshot(liveQuery, (snap) =>
      setLiveClasses(snap.docs.map((d) => d.data() as LiveClass)),
    );

    return () => {
      unsubCourses();
      unsubChapters();
      unsubLessons();
      unsubAnn();
      unsubSettings();
      unsubLive();
    };
  }, [userProfile?.role]);

  // Authenticated listeners (enrollments, progress, recordings, doubts, materials, tickets, payments, notifications)
  useEffect(() => {
    if (!authReady || !userProfile) {
      setEnrollments([]);
      setProgressList([]);
      setPayments([]);
      setDoubts([]);
      setNotifications([]);
      setTickets([]);
      setStudents([]);
      return;
    }
    const isAdmin =
      userProfile.role === 'admin' &&
      userProfile.email === ADMIN_EMAIL &&
      userProfile.emailVerified;
    const uid = userProfile.uid;

    const unsubs: (() => void)[] = [];
    unsubs.push(
      onSnapshot(
        isAdmin
          ? query(collection(db, 'enrollments'), limit(200))
          : query(collection(db, 'enrollments'), where('userId', '==', uid), limit(100)),
        (snap) => setEnrollments(snap.docs.map((d) => d.data() as Enrollment)),
        (err) => console.error('Enrollments listener error:', err),
      ),
    );
    unsubs.push(
      onSnapshot(
        query(collection(db, 'lesson_progress'), where('userId', '==', uid), limit(200)),
        (snap) => setProgressList(snap.docs.map((d) => d.data() as LessonProgress)),
      ),
    );
    unsubs.push(
      onSnapshot(
        isAdmin
          ? query(collection(db, 'payments'), limit(200))
          : query(collection(db, 'payments'), where('userId', '==', uid), limit(100)),
        (snap) => setPayments(snap.docs.map((d) => d.data() as PaymentRecord)),
      ),
    );
    unsubs.push(
      onSnapshot(
        isAdmin
          ? query(collection(db, 'recordings'), limit(100))
          : query(collection(db, 'recordings'), where('isPublished', '==', true), limit(100)),
        (snap) => setRecordings(snap.docs.map((d) => d.data() as Recording)),
      ),
    );
    unsubs.push(
      onSnapshot(
        isAdmin
          ? query(collection(db, 'doubts'), limit(150))
          : query(collection(db, 'doubts'), where('userId', '==', uid), limit(100)),
        (snap) => setDoubts(snap.docs.map((d) => d.data() as Doubt)),
      ),
    );
    unsubs.push(
      onSnapshot(query(collection(db, 'study_materials'), limit(150)), (snap) =>
        setMaterials(snap.docs.map((d) => d.data() as StudyMaterial)),
      ),
    );
    unsubs.push(
      onSnapshot(
        isAdmin
          ? query(collection(db, 'notifications'), limit(100))
          : query(collection(db, 'notifications'), where('userId', 'in', [uid, 'all']), limit(50)),
        (snap) => setNotifications(snap.docs.map((d) => d.data() as AppNotification)),
      ),
    );
    unsubs.push(
      onSnapshot(
        isAdmin
          ? query(collection(db, 'support_tickets'), limit(150))
          : query(collection(db, 'support_tickets'), where('userId', '==', uid), limit(100)),
        (snap) => setTickets(snap.docs.map((d) => d.data() as SupportTicket)),
      ),
    );

    if (isAdmin) {
      unsubs.push(
        onSnapshot(query(collection(db, 'users'), limit(200)), (snap) =>
          setStudents(snap.docs.map((d) => d.data() as UserProfile)),
        ),
      );
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [authReady, userProfile]);

  const enrolledCourseIds = new Set(
    enrollments
      .filter((e) => e.userId === userProfile?.uid && e.status === 'active')
      .map((e) => e.courseId),
  );

  const upsertLocalEnrollment = (enr: Enrollment) => {
    setEnrollments((prev) => [...prev.filter((item) => item.id !== enr.id), enr]);
  };

  const handleSelectCourse = (course: Course) => {
    setSelectedCourse(course);
    setActiveView('course_detail');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const isVerifiedAdminUser = Boolean(
    userProfile &&
      userProfile.role === 'admin' &&
      userProfile.email === ADMIN_EMAIL &&
      userProfile.emailVerified,
  );

  const handleNavigate = (view: AppView) => {
    setMobileDrawerOpen(false);
    if (view !== 'course_detail') setSelectedCourse(null);
    if (view !== 'live_classroom') setActiveLiveClass(null);

    if (
      !userProfile &&
      view !== 'home' &&
      view !== 'all_courses' &&
      view !== 'free_classes' &&
      view !== 'course_detail'
    ) {
      setAuthModal({ open: true, mode: 'login' });
      return;
    }
    if (view.startsWith('admin_') && !isVerifiedAdminUser) {
      const fallbackView = userProfile ? 'dashboard' : 'home';
      setActiveView(fallbackView);
      if (userProfile) localStorage.setItem('ns_last_view', fallbackView);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setActiveView(view);
    if (userProfile && view !== 'course_detail' && view !== 'live_classroom') {
      localStorage.setItem('ns_last_view', view);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleLogout = async () => {
    localStorage.removeItem('ns_last_view');
    await signOut(auth);
    setActiveView('home');
    setSelectedCourse(null);
    setActiveLiveClass(null);
  };

  // Public Homepage View when activeView === 'home'
  if (activeView === 'home') {
    return (
      <>
        <HomePage
          lang={lang}
          onToggleLang={handleToggleLang}
          user={userProfile}
          authReady={authReady}
          courses={courses}
          lessons={lessons}
          liveClasses={liveClasses}
          announcements={announcements}
          enrolledCourseIds={enrolledCourseIds}
          settings={settings}
          onOpenAuth={(mode) => setAuthModal({ open: true, mode })}
          onSelectCourse={handleSelectCourse}
          onNavigate={handleNavigate}
        />
        <AuthModal
          isOpen={authModal.open}
          initialMode={authModal.mode}
          resetOobCode={authModal.oobCode}
          lang={lang}
          onClose={() => setAuthModal({ open: false, mode: 'login' })}
        />
      </>
    );
  }

  // Desktop Sidebar: exact 11 requested items
  const desktopNavItems: {
    id: AppView;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: 'home', label: t(lang, 'navHome'), icon: Home },
    { id: 'all_courses', label: t(lang, 'navAllCourses'), icon: BookOpen },
    { id: 'my_courses', label: t(lang, 'navMyCourses'), icon: GraduationCap },
    { id: 'live_classes', label: t(lang, 'navLiveClasses'), icon: Radio },
    { id: 'recorded_classes', label: t(lang, 'navRecordedClasses'), icon: Video },
    { id: 'free_classes', label: t(lang, 'navFreeClasses'), icon: Sparkles },
    { id: 'doubts', label: t(lang, 'navDoubts'), icon: HelpCircle },
    { id: 'study_materials', label: t(lang, 'navMaterials'), icon: LayoutDashboard },
    { id: 'notifications', label: t(lang, 'navNotifications'), icon: Bell },
    { id: 'support', label: t(lang, 'navSupport'), icon: LifeBuoy },
    { id: 'account', label: t(lang, 'navAccount'), icon: User },
  ];

  const isAdminView = activeView.startsWith('admin_') && isVerifiedAdminUser;

  return (
    <div className="min-h-screen bg-[#F4F6FA] text-[#0A1633] flex flex-col lg:flex-row pb-20 lg:pb-0">
      {/* Desktop Sidebar (256px) */}
      <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 bg-white border-r border-slate-200 sticky top-0 h-screen">
        <div className="h-16 px-5 border-b border-slate-200 flex items-center justify-between">
          <button onClick={() => handleNavigate('home')}>
            <BrandLogo size="sm" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {userProfile && (
            <button
              onClick={() => handleNavigate('dashboard')}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-colors ${
                activeView === 'dashboard'
                  ? 'bg-[#0A1633] text-white'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <LayoutDashboard className="w-4 h-4" />
              <span>{t(lang, 'dashboard')}</span>
            </button>
          )}

          {desktopNavItems.map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                onClick={() => handleNavigate(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-colors ${
                  active ? 'bg-[#1D4ED8] text-white' : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}

          {isVerifiedAdminUser && (
            <button
              onClick={() => handleNavigate('admin_dashboard')}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-bold mt-3 border transition-colors ${
                isAdminView
                  ? 'bg-[#0A1633] text-white border-[#0A1633]'
                  : 'border-[#1D4ED8] text-[#1D4ED8] hover:bg-blue-50'
              }`}
            >
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>{t(lang, 'adminPanel')}</span>
            </button>
          )}
        </nav>

        <div className="p-3 border-t border-slate-200 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg">
            <button
              onClick={() => handleToggleLang('bn')}
              className={`px-2 py-1 text-[11px] font-bold rounded ${
                lang === 'bn' ? 'bg-white text-[#0A1633]' : 'text-slate-600'
              }`}
            >
              বাংলা
            </button>
            <button
              onClick={() => handleToggleLang('en')}
              className={`px-2 py-1 text-[11px] font-bold rounded ${
                lang === 'en' ? 'bg-white text-[#0A1633]' : 'text-slate-600'
              }`}
            >
              EN
            </button>
          </div>
          {userProfile ? (
            <button
              onClick={handleLogout}
              className="p-2 rounded-lg text-slate-600 hover:text-red-600 hover:bg-red-50"
              aria-label="Logout"
            >
              <LogOut className="w-4 h-4" />
            </button>
          ) : (
            <button
              onClick={() => setAuthModal({ open: true, mode: 'login' })}
              className="px-3 py-1.5 rounded-lg bg-[#1D4ED8] text-white text-xs font-semibold"
            >
              {t(lang, 'login')}
            </button>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Compact Mobile / Context Header */}
        <header className="h-14 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between lg:justify-end gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-2 lg:hidden">
            <button
              onClick={() => setMobileDrawerOpen(!mobileDrawerOpen)}
              className="p-2 rounded-lg hover:bg-slate-100"
              aria-label="Menu"
            >
              {mobileDrawerOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
            <button onClick={() => handleNavigate('home')}>
              <BrandLogo size="sm" />
            </button>
          </div>

          <div className="flex items-center gap-3">
            {userProfile ? (
              <>
                {userProfile.role === 'admin' &&
                  userProfile.email === ADMIN_EMAIL &&
                  userProfile.emailVerified &&
                  !isAdminView && (
                  <button
                    onClick={() => handleNavigate('admin_dashboard')}
                    className="px-3 py-1.5 rounded-lg bg-[#0A1633] text-white text-xs font-semibold whitespace-nowrap"
                  >
                    {t(lang, 'adminPanel')}
                  </button>
                )}
                {isAdminView && (
                  <button
                    onClick={() => handleNavigate('dashboard')}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold whitespace-nowrap"
                  >
                    {t(lang, 'studentPortal')}
                  </button>
                )}
                <button
                  onClick={() => handleNavigate('account')}
                  className="text-xs font-semibold text-[#0A1633] truncate max-w-[140px]"
                >
                  {userProfile.displayName}
                </button>
              </>
            ) : (
              <button
                onClick={() => setAuthModal({ open: true, mode: 'login' })}
                className="px-4 py-1.5 rounded-lg bg-[#1D4ED8] text-white text-xs font-semibold"
              >
                {t(lang, 'login')}
              </button>
            )}
          </div>
        </header>

        {/* Mobile Secondary Drawer */}
        {mobileDrawerOpen && (
          <div className="lg:hidden bg-white border-b border-slate-200 px-4 py-3 grid grid-cols-2 gap-2">
            {desktopNavItems.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  onClick={() => handleNavigate(item.id)}
                  className="flex items-center gap-2 px-3 py-2 rounded-lg bg-[#F4F6FA] text-xs font-semibold text-[#0A1633]"
                >
                  <Icon className="w-4 h-4 text-[#1D4ED8]" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {activeView === 'all_courses' && (
            <div className="space-y-6">
              <div>
                <h1 className="font-display text-2xl font-bold text-[#0A1633]">{t(lang, 'navAllCourses')}</h1>
                <div className="flex items-center gap-1.5 overflow-x-auto py-3">
                  <button
                    onClick={() => setClassFilter('all')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${classFilter === 'all' ? 'bg-[#0A1633] text-white' : 'bg-white border border-slate-200'}`}
                  >
                    {lang === 'bn' ? 'সকল শ্রেণি' : 'All'}
                  </button>
                  {CLASS_LEVELS.map((cls) => (
                    <button
                      key={cls}
                      onClick={() => setClassFilter(cls)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap ${classFilter === cls ? 'bg-[#0A1633] text-white' : 'bg-white border border-slate-200'}`}
                    >
                      {cls}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {courses
                  .filter((c) => c.isPublished && (classFilter === 'all' || c.classLevel === classFilter))
                  .map((c) => (
                    <CourseCard
                      key={c.id}
                      course={c}
                      lang={lang}
                      isEnrolled={enrolledCourseIds.has(c.id)}
                      onSelect={handleSelectCourse}
                    />
                  ))}
              </div>
            </div>
          )}

          {activeView === 'free_classes' && (
            <div className="space-y-6">
              <h1 className="font-display text-2xl font-bold text-[#0A1633]">{t(lang, 'navFreeClasses')}</h1>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {courses
                  .filter((c) => c.isPublished && c.isFree)
                  .map((c) => (
                    <CourseCard
                      key={c.id}
                      course={c}
                      lang={lang}
                      isEnrolled={enrolledCourseIds.has(c.id)}
                      onSelect={handleSelectCourse}
                    />
                  ))}
              </div>
            </div>
          )}

          {activeView === 'course_detail' && selectedCourse && (
            <CourseDetailView
              course={selectedCourse}
              chapters={chapters}
              lessons={lessons}
              materials={materials}
              recordings={recordings}
              progressList={progressList}
              enrollment={enrollments.find(
                (e) => e.userId === userProfile?.uid && e.courseId === selectedCourse.id,
              )}
              user={userProfile}
              lang={lang}
              onBack={() => handleNavigate(userProfile ? 'all_courses' : 'home')}
              onRequireAuth={() => setAuthModal({ open: true, mode: 'login' })}
              onEnrolled={upsertLocalEnrollment}
              onOpenMyCourses={() => handleNavigate('my_courses')}
            />
          )}

          {(activeView === 'dashboard' || activeView === 'my_courses') && userProfile && (
            <StudentDashboard
              user={userProfile}
              lang={lang}
              courses={courses}
              lessons={lessons}
              enrollments={enrollments}
              progressList={progressList}
              liveClasses={liveClasses}
              recordings={recordings}
              notifications={notifications}
              doubts={doubts}
              materials={materials}
              payments={payments}
              mode={activeView}
              onSelectCourse={handleSelectCourse}
              onNavigate={handleNavigate}
            />
          )}

          {activeView === 'live_classes' && userProfile && (
            <div className="space-y-6">
              <h1 className="font-display text-2xl font-bold text-[#0A1633]">{t(lang, 'navLiveClasses')}</h1>
              {liveClasses.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
                  {lang === 'bn' ? 'কোনো লাইভ ক্লাস নির্ধারিত নেই।' : 'No live classes scheduled right now.'}
                </div>
              ) : (
                <div className="grid sm:grid-cols-2 gap-4">
                  {liveClasses.map((lc) => (
                    <div key={lc.id} className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
                      <div>
                        <div className="text-xs font-semibold text-[#1D4ED8] mb-1">
                          {courses.find((c) => c.id === lc.courseId)?.title || lc.courseId} · {lc.status.toUpperCase()}
                        </div>
                        <h3 className="text-base font-bold text-[#0A1633]">
                          {lang === 'bn' && lc.titleBn ? lc.titleBn : lc.title}
                        </h3>
                        <p className="text-xs text-slate-500 mt-1 font-mono-num">
                          {new Date(lc.scheduledAt).toLocaleString()}
                        </p>
                      </div>
                      <button
                        onClick={() => {
                          setActiveLiveClass(lc);
                          setActiveView('live_classroom');
                        }}
                        className="w-full py-2.5 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-semibold"
                      >
                        {t(lang, 'joinLive')}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeView === 'live_classroom' && activeLiveClass && userProfile && (
            <LiveClassroomView
              liveClass={activeLiveClass}
              course={courses.find((c) => c.id === activeLiveClass.courseId)}
              chapters={chapters.filter((ch) => ch.courseId === activeLiveClass.courseId)}
              lessons={lessons.filter((l) => l.courseId === activeLiveClass.courseId)}
              user={userProfile}
              isEnrolled={enrolledCourseIds.has(activeLiveClass.courseId)}
              lang={lang}
              onExit={() => handleNavigate(isVerifiedAdminUser ? 'admin_live_classes' : 'live_classes')}
            />
          )}

          {activeView === 'recorded_classes' && userProfile && (
            <RecordedClassesView
              lang={lang}
              recordings={recordings}
              courses={courses}
              enrollments={enrollments}
              user={userProfile}
            />
          )}

          {activeView === 'doubts' && userProfile && (
            <DoubtsView
              user={userProfile}
              lang={lang}
              courses={courses}
              chapters={chapters}
              doubts={doubts}
            />
          )}

          {activeView === 'study_materials' && userProfile && (
            <StudyMaterialsView
              lang={lang}
              materials={materials}
              courses={courses}
              enrollments={enrollments}
              user={userProfile}
            />
          )}

          {activeView === 'notifications' && userProfile && (
            <NotificationsView lang={lang} notifications={notifications} user={userProfile} />
          )}

          {activeView === 'support' && userProfile && (
            <SupportView user={userProfile} lang={lang} tickets={tickets} />
          )}

          {activeView === 'account' && userProfile && (
            <StudentAccountView
              user={userProfile}
              lang={lang}
              onToggleLang={handleToggleLang}
              onLogout={handleLogout}
            />
          )}

          {isAdminView && userProfile && (
            <AdminPanel
              user={userProfile}
              lang={lang}
              activeView={activeView}
              onNavigate={handleNavigate}
              courses={courses}
              chapters={chapters}
              lessons={lessons}
              enrollments={enrollments}
              payments={payments}
              liveClasses={liveClasses}
              recordings={recordings}
              doubts={doubts}
              materials={materials}
              tickets={tickets}
              announcements={announcements}
              students={students}
              settings={settings}
              onEnterLiveClass={(lc) => {
                setActiveLiveClass(lc);
                setActiveView('live_classroom');
              }}
            />
          )}
        </main>
      </div>

      {/* Bottom Navigation on Mobile: exact 4 requested items (Home, Courses, My Courses, Account) */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white border-t border-slate-200 grid grid-cols-4 h-16">
        {[
          { id: 'home' as AppView, label: t(lang, 'mobHome'), icon: Home },
          { id: 'all_courses' as AppView, label: t(lang, 'mobCourses'), icon: BookOpen },
          { id: 'my_courses' as AppView, label: t(lang, 'mobMyCourses'), icon: GraduationCap },
          { id: 'account' as AppView, label: t(lang, 'mobAccount'), icon: User },
        ].map((item) => {
          const Icon = item.icon;
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              onClick={() => handleNavigate(item.id)}
              className={`flex flex-col items-center justify-center gap-1 text-[11px] font-semibold ${
                active ? 'text-[#1D4ED8]' : 'text-slate-500'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      <AuthModal
        isOpen={authModal.open}
        initialMode={authModal.mode}
        resetOobCode={authModal.oobCode}
        lang={lang}
        onClose={() => setAuthModal({ open: false, mode: 'login' })}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MainApp />
    </ErrorBoundary>
  );
}
