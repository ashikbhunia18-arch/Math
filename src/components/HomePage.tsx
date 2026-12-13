import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Bell,
  BellRing,
  BookOpen,
  Calendar,
  Globe,
  GraduationCap,
  HelpCircle,
  Home,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Mail,
  MapPin,
  Menu,
  Phone,
  Play,
  Radio,
  ShieldCheck,
  Sparkles,
  User,
  Video,
  X,
} from 'lucide-react';
import { t } from '../i18n/translations';
import { formatSafeDateTime, sortLiveClasses } from '../utils/liveClassUtils';
import {
  ADMIN_EMAIL,
  CLASS_LEVELS,
  type Announcement,
  type AppView,
  type Course,
  type Language,
  type Lesson,
  type LiveClass,
  type UserProfile,
  type WebsiteSettings,
} from '../types/lms';
import { BrandLogo, HERO_ACADEMY_SRC } from './BrandMark';
import { CourseCard } from './CourseCard';

interface HomePageProps {
  lang: Language;
  onToggleLang: (lang: Language) => void;
  user: UserProfile | null;
  authReady: boolean;
  catalogLoading?: boolean;
  courses: Course[];
  lessons: Lesson[];
  liveClasses: LiveClass[];
  announcements: Announcement[];
  enrolledCourseIds: Set<string>;
  settings: WebsiteSettings | null;
  onOpenAuth: (mode: 'login' | 'signup') => void;
  onSelectCourse: (course: Course) => void;
  onJoinLiveClass: (liveClass: LiveClass) => void;
  onNavigate: (view: AppView) => void;
  onLogout?: () => void;
}

export function HomePage({
  lang,
  onToggleLang,
  user,
  authReady,
  catalogLoading = false,
  courses,
  lessons,
  liveClasses,
  announcements,
  enrolledCourseIds,
  settings,
  onOpenAuth,
  onSelectCourse,
  onJoinLiveClass,
  onNavigate,
  onLogout,
}: HomePageProps) {
  const [selectedClass, setSelectedClass] = useState<'all' | string>('all');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const headerRef = useRef<HTMLElement | null>(null);

  const scrollToSection = (sectionId: string) => {
    if (sectionId === 'top') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    const el = document.getElementById(sectionId);
    if (el) {
      const measuredHeader = headerRef.current?.getBoundingClientRect().height || 0;
      const headerOffset = measuredHeader > 0 ? measuredHeader + 8 : (window.innerWidth < 768 ? 112 : 76);
      const currentScroll = window.scrollY || window.pageYOffset || document.documentElement.scrollTop || 0;
      const top = el.getBoundingClientRect().top + currentScroll - headerOffset;
      window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
    }
  };

  const handleNavClick = (view: AppView) => {
    setMobileMenuOpen(false);
    if (view === 'home') {
      scrollToSection('top');
    } else {
      onNavigate(view);
    }
  };

  const isVerifiedAdmin = Boolean(
    user && user.role === 'admin' && user.email === ADMIN_EMAIL && user.emailVerified,
  );

  const publishedCourses = useMemo(() => courses.filter((c) => c.isPublished), [courses]);
  const filteredCourses = useMemo(
    () =>
      selectedClass === 'all'
        ? publishedCourses
        : publishedCourses.filter((c) => c.classLevel === selectedClass),
    [publishedCourses, selectedClass],
  );

  const displayPopular = useMemo(() => {
    const popularCourses = publishedCourses.filter((c) => c.isPopular).slice(0, 6);
    return popularCourses.length > 0 ? popularCourses : publishedCourses.slice(0, 6);
  }, [publishedCourses]);

  const freeCourses = useMemo(() => publishedCourses.filter((c) => c.isFree), [publishedCourses]);
  const upcomingLive = useMemo(
    () => sortLiveClasses(liveClasses.filter((lc) => lc.status === 'scheduled' || lc.status === 'live')),
    [liveClasses],
  );
  const latestLessons = useMemo(() => [...lessons].slice(0, 4), [lessons]);

  const topNavItems: { id: AppView; label: string }[] = [
    { id: 'home', label: t(lang, 'navHome') },
    { id: 'all_courses', label: t(lang, 'navAllCourses') },
    { id: 'free_classes', label: t(lang, 'navFreeClasses') },
    { id: 'live_classes', label: t(lang, 'navLiveClasses') },
    { id: 'support', label: t(lang, 'navSupport') },
  ];

  const drawerNavItems: {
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

  return (
    <div className="min-h-screen bg-[#F4F6FA] text-[#0A1633] overflow-x-clip pb-20 lg:pb-0">
      {/* 3-Zone Top Bar Contract */}
      <header ref={headerRef} className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-2 sm:gap-8">
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="lg:hidden p-1.5 rounded-lg hover:bg-slate-100 text-[#0A1633] shrink-0"
              aria-label="Menu"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
            <button
              type="button"
              onClick={() => handleNavClick('home')}
              className="shrink-0 text-left"
            >
              <BrandLogo size="md" />
            </button>
          </div>

          <nav className="hidden lg:flex items-center gap-6 text-sm font-medium text-slate-600" aria-label="Primary navigation">
            {topNavItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                className={`transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 ${
                  item.id === 'home'
                    ? 'text-[#1D4ED8] border-[#1D4ED8] font-semibold'
                    : 'text-slate-600 border-transparent hover:text-[#0A1633] hover:border-slate-300'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {!authReady ? (
              <div className="px-3 sm:px-4 py-2 rounded-lg bg-slate-100 text-slate-500 text-xs font-semibold">
                {t(lang, 'loading')}
              </div>
            ) : user ? (
              <button
                type="button"
                onClick={() => handleNavClick(isVerifiedAdmin ? 'admin_dashboard' : 'dashboard')}
                className="px-3 sm:px-4 py-2 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
              >
                {isVerifiedAdmin ? t(lang, 'adminPanel') : t(lang, 'dashboard')}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onOpenAuth('login')}
                className="px-3 sm:px-4 py-2 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
              >
                {t(lang, 'login')} / {t(lang, 'signup')}
              </button>
            )}
          </div>
        </div>

        {/* Mobile / Tablet Quick Nav Bar */}
        <nav className="lg:hidden border-t border-slate-100 px-3 py-1.5 flex items-center gap-1.5 overflow-x-auto text-xs font-semibold text-slate-600" aria-label="Mobile section navigation">
          {topNavItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavClick(item.id)}
              className={`px-2.5 py-1.5 rounded-lg whitespace-nowrap shrink-0 transition-colors ${
                item.id === 'home'
                  ? 'bg-blue-50 text-[#1D4ED8]'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-[#0A1633]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </header>

      {/* Mobile Overlay Navigation Drawer on Homepage */}
      {mobileMenuOpen && (
        <>
          <div
            className="lg:hidden fixed inset-0 top-16 z-40 bg-[#0A1633]/40 backdrop-blur-[1px]"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <div className="lg:hidden fixed top-16 inset-x-0 z-50 bg-white border-b border-slate-200 shadow-xl max-h-[calc(100vh-8rem)] overflow-y-auto px-3 sm:px-4 py-3 space-y-3">
            <div className="grid grid-cols-2 gap-2">
              {user && (
                <button
                  type="button"
                  onClick={() => handleNavClick('dashboard')}
                  className="flex items-center gap-2 px-3 py-2.5 rounded-lg text-xs font-semibold bg-slate-100 text-[#0A1633]"
                >
                  <LayoutDashboard className="w-4 h-4 shrink-0" />
                  <span className="truncate">{t(lang, 'dashboard')}</span>
                </button>
              )}
              {drawerNavItems.map((item) => {
                const Icon = item.icon;
                const active = item.id === 'home';
                return (
                  <button
                    type="button"
                    key={item.id}
                    onClick={() => handleNavClick(item.id)}
                    className={`flex items-center gap-2 px-3 py-2.5 rounded-lg text-xs font-semibold ${
                      active
                        ? 'bg-[#1D4ED8] text-white'
                        : 'bg-[#F4F6FA] text-[#0A1633] hover:bg-slate-100'
                    }`}
                  >
                    <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-[#1D4ED8]'}`} />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
              {isVerifiedAdmin && (
                <button
                  type="button"
                  onClick={() => handleNavClick('admin_dashboard')}
                  className="col-span-2 flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg text-xs font-bold border border-[#1D4ED8] text-[#1D4ED8] bg-blue-50/50"
                >
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>{t(lang, 'adminPanel')}</span>
                </button>
              )}
            </div>

            <div className="pt-2 border-t border-slate-200 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg">
                <button
                  type="button"
                  onClick={() => onToggleLang('bn')}
                  className={`px-2.5 py-1 text-[11px] font-bold rounded ${
                    lang === 'bn' ? 'bg-white text-[#0A1633]' : 'text-slate-600'
                  }`}
                >
                  বাংলা
                </button>
                <button
                  type="button"
                  onClick={() => onToggleLang('en')}
                  className={`px-2.5 py-1 text-[11px] font-bold rounded ${
                    lang === 'en' ? 'bg-white text-[#0A1633]' : 'text-slate-600'
                  }`}
                >
                  EN
                </button>
              </div>
              {user && onLogout ? (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onLogout();
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-200 text-red-700 text-xs font-semibold"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>{t(lang, 'logout')}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onOpenAuth('login');
                  }}
                  className="px-4 py-1.5 rounded-lg bg-[#1D4ED8] text-white text-xs font-semibold"
                >
                  {t(lang, 'login')}
                </button>
              )}
            </div>
          </div>
        </>
      )}

      {/* Hero Banner */}
      <section id="top" className="bg-[#0A1633] text-white border-b border-[#122452]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 sm:py-12 lg:py-16">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-8 pb-4 border-b border-white/10">
            <p className="text-xs sm:text-sm text-blue-200 font-medium">
              {settings?.taglineBn && lang === 'bn'
                ? settings.taglineBn
                : settings?.tagline || t(lang, 'tagline')}
            </p>
            <div className="flex items-center gap-1 p-1 bg-white/10 rounded-lg shrink-0">
              <button
                onClick={() => onToggleLang('bn')}
                className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  lang === 'bn' ? 'bg-white text-[#0A1633]' : 'text-blue-100 hover:text-white'
                }`}
              >
                বাংলা
              </button>
              <button
                onClick={() => onToggleLang('en')}
                className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  lang === 'en' ? 'bg-white text-[#0A1633]' : 'text-blue-100 hover:text-white'
                }`}
              >
                EN
              </button>
            </div>
          </div>

          <div className="grid lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <h1 className="font-display text-3xl sm:text-4xl lg:text-[2.75rem] font-extrabold leading-tight tracking-tight text-white text-balance mb-5">
                {t(lang, 'heroTitle')}
              </h1>
              <p className="text-base text-slate-300 leading-relaxed max-w-xl mb-8">
                {t(lang, 'heroSubtitle')}
              </p>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => scrollToSection('explore-courses')}
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#1D4ED8] hover:bg-[#2563EB] text-white text-sm font-semibold transition-colors whitespace-nowrap"
                >
                  {t(lang, 'exploreCourses')}
                  <ArrowRight className="w-4 h-4" />
                </button>
                {authReady && !user && (
                  <>
                    <button
                      onClick={() => onOpenAuth('signup')}
                      className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-white text-[#0A1633] hover:bg-slate-100 text-sm font-semibold transition-colors whitespace-nowrap"
                    >
                      {t(lang, 'signup')}
                    </button>
                    <button
                      onClick={() => onOpenAuth('login')}
                      className="inline-flex items-center gap-2 px-5 py-3 rounded-xl border border-white/25 text-white hover:bg-white/10 text-sm font-semibold transition-colors whitespace-nowrap"
                    >
                      {t(lang, 'login')}
                    </button>
                  </>
                )}
              </div>

              <div className="grid grid-cols-3 gap-3 sm:gap-6 mt-10 pt-8 border-t border-white/15">
                <div>
                  <div className="text-lg sm:text-2xl font-bold font-mono-num text-white">
                    {publishedCourses.length}
                  </div>
                  <div className="text-[11px] sm:text-xs text-slate-300 mt-0.5">
                    {lang === 'bn' ? 'সক্রিয় কোর্স' : 'Published Courses'}
                  </div>
                </div>
                <div>
                  <div className="text-lg sm:text-2xl font-bold font-mono-num text-white">
                    {upcomingLive.length}
                  </div>
                  <div className="text-[11px] sm:text-xs text-slate-300 mt-0.5">
                    {lang === 'bn' ? 'লাইভ সেশন' : 'Scheduled Live'}
                  </div>
                </div>
                <div>
                  <div className="text-lg sm:text-2xl font-bold font-mono-num text-white">Class 5–12</div>
                  <div className="text-[11px] sm:text-xs text-slate-300 mt-0.5">
                    {lang === 'bn' ? 'বাংলা ও ইংরেজি মাধ্যম' : 'Bilingual Curriculum'}
                  </div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="relative h-full min-h-[280px] rounded-2xl overflow-hidden border border-white/15 bg-[#122452]">
                <img
                  src={HERO_ACADEMY_SRC}
                  alt="NEXT STEP modern classroom study environment"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0A1633]/80 via-transparent to-transparent" />
                <div className="absolute bottom-5 left-5 right-5 flex items-center justify-between text-xs text-white/90">
                  <span className="flex items-center gap-2 font-medium">
                    <ShieldCheck className="w-4 h-4 text-blue-300" />
                    {lang === 'bn'
                      ? 'সুরক্ষিত নিজস্ব ভিডিও হোস্টিং এবং ইনবিল্ট লাইভ ক্লাসরুম'
                      : 'Private Video Hosting & Inbuilt Live Classrooms'}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Explore Courses by Class 5-12 */}
      <section id="explore-courses" className="scroll-mt-24 max-w-7xl mx-auto px-4 sm:px-6 py-14">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#0A1633]">
              {t(lang, 'exploreCourses')}
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              {lang === 'bn'
                ? 'শ্রেণি অনুযায়ী আপনার পছন্দের কোর্স বেছে নিন'
                : 'Filter structured courses from Class 5 through Class 12'}
            </p>
          </div>
          <button
            onClick={() => onNavigate('all_courses')}
            className="text-sm font-semibold text-[#1D4ED8] hover:underline inline-flex items-center gap-1 self-start md:self-auto"
          >
            {t(lang, 'navAllCourses')} <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        {/* Interactive Class Filter Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-2 mb-8">
          <button
            onClick={() => setSelectedClass('all')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              selectedClass === 'all'
                ? 'bg-[#0A1633] text-white'
                : 'bg-white border border-slate-200 text-slate-700 hover:border-[#1D4ED8]'
            }`}
          >
            {lang === 'bn' ? 'সকল শ্রেণি' : 'All Classes'}
          </button>
          {CLASS_LEVELS.map((cls) => (
            <button
              key={cls}
              onClick={() => setSelectedClass(cls)}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                selectedClass === cls
                  ? 'bg-[#0A1633] text-white'
                  : 'bg-white border border-slate-200 text-slate-700 hover:border-[#1D4ED8]'
              }`}
            >
              {cls}
            </button>
          ))}
        </div>

        {catalogLoading && filteredCourses.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
            {t(lang, 'loading')}
          </div>
        ) : filteredCourses.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
            {t(lang, 'noCoursesFound')}
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredCourses.map((course) => (
              <CourseCard
                key={course.id}
                course={course}
                lang={lang}
                isEnrolled={enrolledCourseIds.has(course.id)}
                onSelect={onSelectCourse}
              />
            ))}
          </div>
        )}
      </section>

      {/* Popular Courses & Free Classes Split */}
      <section id="popular-courses" className="scroll-mt-24 bg-white border-y border-slate-200 py-14">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-14">
          <div>
            <div className="flex items-center justify-between mb-6">
              <h2 className="font-display text-2xl font-bold text-[#0A1633]">
                {t(lang, 'popularCourses')}
              </h2>
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {displayPopular.slice(0, 3).map((course) => (
                <CourseCard
                  key={`pop_${course.id}`}
                  course={course}
                  lang={lang}
                  isEnrolled={enrolledCourseIds.has(course.id)}
                  onSelect={onSelectCourse}
                />
              ))}
            </div>
          </div>

          <div id="free-classes" className="scroll-mt-28">
            <div className="flex items-center justify-between mb-6">
              <div>
                <h2 className="font-display text-2xl font-bold text-[#0A1633]">
                  {t(lang, 'freeClassesTitle')}
                </h2>
                <p className="text-sm text-slate-600 mt-1">
                  {lang === 'bn'
                    ? 'বিনামূল্যে অধ্যায়ভিত্তিক ক্লাস ও ডেমো লেসন দিয়ে শুরু করুন'
                    : 'Start learning immediately with open-access foundational courses'}
                </p>
              </div>
              <button
                onClick={() => onNavigate('free_classes')}
                className="text-sm font-semibold text-[#1D4ED8] hover:underline"
              >
                {t(lang, 'navFreeClasses')}
              </button>
            </div>
            {freeCourses.length === 0 ? (
              <p className="text-sm text-slate-500">
                {lang === 'bn' ? 'শীঘ্রই ফ্রি কোর্স যুক্ত হবে।' : 'Free courses will appear here once published.'}
              </p>
            ) : (
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {freeCourses.slice(0, 3).map((course) => (
                  <CourseCard
                    key={`free_${course.id}`}
                    course={course}
                    lang={lang}
                    isEnrolled={enrolledCourseIds.has(course.id)}
                    onSelect={onSelectCourse}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Latest Classes & Upcoming Live Classes */}
      <section id="upcoming-live" className="scroll-mt-24 max-w-7xl mx-auto px-4 sm:px-6 py-14">
        <div className="grid lg:grid-cols-2 gap-8">
          {/* Latest Video Classes */}
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex items-center justify-between mb-5">
              <h2 className="font-display text-xl font-bold text-[#0A1633] flex items-center gap-2">
                <Video className="w-5 h-5 text-[#1D4ED8]" />
                {t(lang, 'latestClassesTitle')}
              </h2>
            </div>
            {latestLessons.length === 0 ? (
              <p className="text-sm text-slate-500 py-6">
                {lang === 'bn' ? 'এখনো কোনো ভিডিও লেসন আপলোড করা হয়নি।' : 'No video lessons uploaded yet.'}
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {latestLessons.map((lesson) => {
                  const course = courses.find((c) => c.id === lesson.courseId);
                  return (
                    <div
                      key={lesson.id}
                      onClick={() => course && onSelectCourse(course)}
                      className="py-3.5 flex items-center justify-between gap-4 cursor-pointer hover:bg-slate-50 px-2 rounded-lg transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[#0A1633] truncate">
                          {lang === 'bn' && lesson.titleBn ? lesson.titleBn : lesson.title}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5 truncate">
                          {course ? `${course.classLevel} · ${course.subject}` : 'NEXT STEP'}
                          {lesson.isFreePreview ? ` · ${t(lang, 'freeLabel')}` : ''}
                        </div>
                      </div>
                      <span className="p-2 rounded-lg bg-blue-50 text-[#1D4ED8] shrink-0">
                        <Play className="w-4 h-4" />
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Upcoming Live Classes */}
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex items-center justify-between mb-5">
              <h2 className="font-display text-xl font-bold text-[#0A1633] flex items-center gap-2">
                <Radio className="w-5 h-5 text-[#1D4ED8]" />
                {t(lang, 'upcomingLiveTitle')}
              </h2>
              <button
                onClick={() => onNavigate('live_classes')}
                className="text-xs font-semibold text-[#1D4ED8] hover:underline"
              >
                {t(lang, 'navLiveClasses')}
              </button>
            </div>
            {catalogLoading && upcomingLive.length === 0 ? (
              <p className="text-sm text-slate-500 py-6">{t(lang, 'loading')}</p>
            ) : upcomingLive.length === 0 ? (
              <p className="text-sm text-slate-500 py-6">
                {lang === 'bn' ? 'এই মুহূর্তে কোনো নির্ধারিত লাইভ ক্লাস নেই।' : 'No upcoming live classes scheduled.'}
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {upcomingLive.slice(0, 6).map((lc) => {
                  const matchedCourse = courses.find((c) => c.id === lc.courseId);
                  const courseTitle =
                    lang === 'bn' && matchedCourse?.titleBn
                      ? matchedCourse.titleBn
                      : matchedCourse?.title;
                  return (
                    <div key={lc.id} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-semibold text-[#0A1633] truncate">
                          {lang === 'bn' && lc.titleBn ? lc.titleBn : lc.title}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          {courseTitle && <span className="truncate max-w-[160px] text-[#1D4ED8] font-medium">{courseTitle}</span>}
                          {lc.teacherName && <span className="truncate max-w-[130px] text-slate-600">{lc.teacherName}</span>}
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="w-3.5 h-3.5 shrink-0" />
                            <span className="font-mono-num">{formatSafeDateTime(lc.scheduledAt, lang)}</span>
                          </span>
                          <span className={lc.status === 'live' ? 'text-red-600 font-bold' : 'text-slate-600 font-medium'}>
                            {lc.status === 'live' ? '● LIVE NOW' : lang === 'bn' ? 'নির্ধারিত' : 'Scheduled'}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onJoinLiveClass(lc)}
                        className={`px-3.5 py-2 rounded-lg text-white text-xs font-semibold transition-colors shrink-0 w-full sm:w-auto ${
                          lc.status === 'live' ? 'bg-red-600 hover:bg-red-700' : 'bg-[#0A1633] hover:bg-[#1D4ED8]'
                        }`}
                      >
                        {t(lang, 'joinLive')}
                      </button>
                    </div>
                  );
                })}
                {upcomingLive.length > 6 && (
                  <div className="pt-3 text-right">
                    <button
                      type="button"
                      onClick={() => onNavigate('live_classes')}
                      className="text-xs font-semibold text-[#1D4ED8] hover:underline"
                    >
                      {lang === 'bn'
                        ? `আরও ${upcomingLive.length - 6}টি লাইভ ক্লাস দেখুন →`
                        : `View ${upcomingLive.length - 6} more live classes →`}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Announcements */}
      {announcements.filter((a) => a.isPublished).length > 0 && (
        <section className="bg-white border-t border-slate-200 py-14">
          <div className="max-w-7xl mx-auto px-4 sm:px-6">
            <h2 className="font-display text-2xl font-bold text-[#0A1633] mb-5 flex items-center gap-2">
              <BellRing className="w-5 h-5 text-[#1D4ED8]" />
              {t(lang, 'announcementsTitle')}
            </h2>
            <div className="grid md:grid-cols-2 gap-4">
              {announcements
                .filter((a) => a.isPublished)
                .slice(0, 4)
                .map((ann) => (
                  <div key={ann.id} className="border border-slate-200 rounded-xl p-5 bg-[#F4F6FA]">
                    <div className="text-xs text-[#1D4ED8] font-semibold mb-1">
                      {ann.isPinned ? (lang === 'bn' ? 'গুরুত্বপূর্ণ বিজ্ঞপ্তি' : 'Pinned Notice') : (lang === 'bn' ? 'বিজ্ঞপ্তি' : 'Announcement')}
                    </div>
                    <h3 className="text-base font-bold text-[#0A1633] mb-1.5">
                      {lang === 'bn' && ann.titleBn ? ann.titleBn : ann.title}
                    </h3>
                    <p className="text-sm text-slate-600 leading-relaxed">
                      {lang === 'bn' && ann.bodyBn ? ann.bodyBn : ann.body}
                    </p>
                  </div>
                ))}
            </div>
          </div>
        </section>
      )}

      {/* Contact Information & Footer */}
      <footer id="contact" className="scroll-mt-24 bg-[#0A1633] text-slate-300">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 grid md:grid-cols-3 gap-8">
          <div>
            <BrandLogo dark size="md" />
            <p className="text-sm text-slate-300 mt-3 max-w-xs">
              {settings?.taglineBn && lang === 'bn'
                ? settings.taglineBn
                : settings?.tagline || t(lang, 'tagline')}
            </p>
          </div>

          <div>
            <h3 className="text-sm font-bold text-white mb-3">{t(lang, 'contactTitle')}</h3>
            <div className="space-y-2 text-xs">
              {(settings ? settings.supportEmail?.trim() : ADMIN_EMAIL) && (
                <div className="flex items-center gap-2">
                  <Mail className="w-4 h-4 text-blue-400 shrink-0" />
                  <span>{settings ? settings.supportEmail?.trim() : ADMIN_EMAIL}</span>
                </div>
              )}
              {settings?.supportPhone?.trim() && (
                <div className="flex items-center gap-2">
                  <Phone className="w-4 h-4 text-blue-400 shrink-0" />
                  <span className="font-mono-num">{settings.supportPhone.trim()}</span>
                </div>
              )}
              {settings?.officeAddress?.trim() && (
                <div className="flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-blue-400 shrink-0" />
                  <span>{settings.officeAddress.trim()}</span>
                </div>
              )}
              {!settings?.supportEmail?.trim() &&
                !settings?.supportPhone?.trim() &&
                !settings?.officeAddress?.trim() &&
                settings && (
                  <p className="text-slate-400">
                    {lang === 'bn'
                      ? 'সহায়তার জন্য সাপোর্ট টিকেট ব্যবহার করুন।'
                      : 'Use the in-app Support section to reach us.'}
                  </p>
                )}
            </div>
          </div>

          <div>
            <h3 className="text-sm font-bold text-white mb-3">
              {lang === 'bn' ? 'প্ল্যাটফর্ম ও ভাষা' : 'Platform & Language'}
            </h3>
            <div className="flex flex-wrap gap-2 mb-4">
              <button
                onClick={() => onToggleLang(lang === 'bn' ? 'en' : 'bn')}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs text-white transition-colors"
              >
                <Globe className="w-3.5 h-3.5" />
                {lang === 'bn' ? 'Switch to English' : 'বাংলায় দেখুন'}
              </button>
              <button
                onClick={() => (user ? onNavigate('support') : onOpenAuth('login'))}
                className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs text-white transition-colors"
              >
                {t(lang, 'navSupport')}
              </button>
            </div>
            <p className="text-xs text-slate-400">
              © {new Date().getFullYear()} NEXT STEP Education. All rights reserved.
            </p>
          </div>
        </div>
      </footer>

      {/* Mobile Bottom Navigation Bar on Homepage */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white border-t border-slate-200 grid grid-cols-4 h-16" aria-label="Mobile bottom navigation">
        {[
          { id: 'home' as AppView, label: t(lang, 'mobHome'), icon: Home, active: true },
          { id: 'all_courses' as AppView, label: t(lang, 'mobCourses'), icon: BookOpen, active: false },
          { id: 'my_courses' as AppView, label: t(lang, 'mobMyCourses'), icon: GraduationCap, active: false },
          { id: 'account' as AppView, label: t(lang, 'mobAccount'), icon: User, active: false },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              type="button"
              key={item.id}
              onClick={() => handleNavClick(item.id)}
              className={`flex flex-col items-center justify-center gap-1 text-[11px] font-semibold ${
                item.active ? 'text-[#1D4ED8]' : 'text-slate-500 hover:text-[#0A1633]'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="truncate max-w-full px-1">{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
