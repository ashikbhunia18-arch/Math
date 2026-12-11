import React, { useState } from 'react';
import {
  ArrowRight,
  BellRing,
  Calendar,
  Globe,
  Mail,
  MapPin,
  Phone,
  Play,
  Radio,
  ShieldCheck,
  Video,
} from 'lucide-react';
import { t } from '../i18n/translations';
import {
  ADMIN_EMAIL,
  CLASS_LEVELS,
  type Announcement,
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
  courses: Course[];
  lessons: Lesson[];
  liveClasses: LiveClass[];
  announcements: Announcement[];
  enrolledCourseIds: Set<string>;
  settings: WebsiteSettings | null;
  onOpenAuth: (mode: 'login' | 'signup') => void;
  onSelectCourse: (course: Course) => void;
  onNavigate: (view: 'dashboard' | 'all_courses' | 'free_classes' | 'live_classes' | 'support' | 'admin_dashboard') => void;
}

const REVIEWS = [
  {
    name: 'সৌম্যজিৎ মুখার্জি · Class 10',
    nameEn: 'Soumyajit Mukherjee · Class 10',
    school: 'WB Board Mathematics Batch',
    before: 'ত্রিকোণমিতি ও জ্যামিতিতে নিয়মিত সমস্যা হতো।',
    beforeEn: 'Struggled with trigonometry and geometry proofs before joining.',
    outcome: 'লাইভ ক্লাস ও রেকর্ডিং দেখে মাধ্যমিকে গণিতে ৯৬% নম্বর পেয়েছি।',
    outcomeEn: 'Scored 96% in Mathematics using live classrooms and instant chapter recordings.',
  },
  {
    name: 'আনুষ্কা দাস · Class 12',
    nameEn: 'Anushka Das · Class 12',
    school: 'Higher Secondary Science',
    before: 'অনলাইন ক্লাসে ডাউট সমাধানের সুযোগ পেতাম না।',
    beforeEn: 'Lacked direct feedback on numerical physics problems.',
    outcome: 'ছবি আপলোড করে ডাউট সেকশনে কয়েক ঘণ্টার মধ্যে সমাধান পেয়ে গেছি।',
    outcomeEn: 'Doubt Section image uploads gave me step-by-step teacher solutions the same day.',
  },
  {
    name: 'রিহান চৌধুরী · Class 8',
    nameEn: 'Rihan Chowdhury · Class 8',
    school: 'Foundation Math & Science',
    before: 'নিজস্ব গতিতে পুরনো ক্লাস রিভিশন করতে অসুবিধা হতো।',
    beforeEn: 'Needed a calm, distraction-free place to revise lessons on mobile.',
    outcome: 'অধ্যায়ভিত্তিক পিডিএফ নোটস এবং প্রাইভেট ভিডিও প্লেয়ার পড়াশোনা অনেক সহজ করেছে।',
    outcomeEn: 'Chapter-wise PDF notes and distraction-free video lessons built daily consistency.',
  },
];

export function HomePage({
  lang,
  onToggleLang,
  user,
  authReady,
  courses,
  lessons,
  liveClasses,
  announcements,
  enrolledCourseIds,
  settings,
  onOpenAuth,
  onSelectCourse,
  onNavigate,
}: HomePageProps) {
  const [selectedClass, setSelectedClass] = useState<'all' | string>('all');

  const publishedCourses = courses.filter((c) => c.isPublished);
  const filteredCourses =
    selectedClass === 'all'
      ? publishedCourses
      : publishedCourses.filter((c) => c.classLevel === selectedClass);

  const popularCourses = publishedCourses.filter((c) => c.isPopular).slice(0, 6);
  const displayPopular = popularCourses.length > 0 ? popularCourses : publishedCourses.slice(0, 6);
  const freeCourses = publishedCourses.filter((c) => c.isFree);
  const upcomingLive = liveClasses.filter((lc) => lc.status === 'scheduled' || lc.status === 'live');
  const latestLessons = [...lessons].slice(0, 4);

  return (
    <div className="min-h-screen bg-[#F4F6FA] text-[#0A1633]">
      {/* 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <a href="#top" className="shrink-0">
            <BrandLogo size="md" />
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <a
              href="#explore-courses"
              className="hover:text-[#0A1633] transition-colors whitespace-nowrap shrink-0"
            >
              {t(lang, 'exploreCourses')}
            </a>
            <a
              href="#free-classes"
              className="hover:text-[#0A1633] transition-colors whitespace-nowrap shrink-0"
            >
              {t(lang, 'navFreeClasses')}
            </a>
            <a
              href="#upcoming-live"
              className="hover:text-[#0A1633] transition-colors whitespace-nowrap shrink-0"
            >
              {t(lang, 'navLiveClasses')}
            </a>
            <a
              href="#contact"
              className="hover:text-[#0A1633] transition-colors whitespace-nowrap shrink-0"
            >
              {t(lang, 'navSupport')}
            </a>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            {!authReady ? (
              <div className="px-4 py-2 rounded-lg bg-slate-100 text-slate-500 text-xs font-semibold">
                {t(lang, 'loading')}
              </div>
            ) : user ? (
              (() => {
                const isVerifiedAdmin =
                  user.role === 'admin' && user.email === ADMIN_EMAIL && user.emailVerified;
                return (
                  <button
                    onClick={() => onNavigate(isVerifiedAdmin ? 'admin_dashboard' : 'dashboard')}
                    className="px-4 py-2 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
                  >
                    {isVerifiedAdmin ? t(lang, 'adminPanel') : t(lang, 'dashboard')}
                  </button>
                );
              })()
            ) : (
              <button
                onClick={() => onOpenAuth('login')}
                className="px-4 py-2 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
              >
                {t(lang, 'login')} / {t(lang, 'signup')}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Hero Banner */}
      <section id="top" className="bg-[#0A1633] text-white border-b border-[#122452]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 lg:py-16">
          <div className="flex items-center justify-between gap-4 mb-8 pb-4 border-b border-white/10">
            <p className="text-sm text-blue-200 font-medium">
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
                <a
                  href="#explore-courses"
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#1D4ED8] hover:bg-[#2563EB] text-white text-sm font-semibold transition-colors whitespace-nowrap"
                >
                  {t(lang, 'exploreCourses')}
                  <ArrowRight className="w-4 h-4" />
                </a>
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

              <div className="grid grid-cols-3 gap-6 mt-10 pt-8 border-t border-white/15">
                <div>
                  <div className="text-2xl font-bold font-mono-num text-white">
                    {publishedCourses.length}
                  </div>
                  <div className="text-xs text-slate-300 mt-0.5">
                    {lang === 'bn' ? 'সক্রিয় কোর্স' : 'Published Courses'}
                  </div>
                </div>
                <div>
                  <div className="text-2xl font-bold font-mono-num text-white">
                    {upcomingLive.length}
                  </div>
                  <div className="text-xs text-slate-300 mt-0.5">
                    {lang === 'bn' ? 'লাইভ সেশন' : 'Scheduled Live'}
                  </div>
                </div>
                <div>
                  <div className="text-2xl font-bold font-mono-num text-white">Class 5–12</div>
                  <div className="text-xs text-slate-300 mt-0.5">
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
                      ? 'সুরক্ষিত নিজস্ব ভিডিও হোস্টিং এবং LiveKit লাইভ ক্লাসরুম'
                      : 'Private Encrypted Video Hosting & LiveKit Classrooms'}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Explore Courses by Class 5-12 */}
      <section id="explore-courses" className="max-w-7xl mx-auto px-4 sm:px-6 py-14">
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

        {filteredCourses.length === 0 ? (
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
      <section id="free-classes" className="bg-white border-y border-slate-200 py-14">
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

          <div>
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
      <section id="upcoming-live" className="max-w-7xl mx-auto px-4 sm:px-6 py-14">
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
            {upcomingLive.length === 0 ? (
              <p className="text-sm text-slate-500 py-6">
                {lang === 'bn' ? 'এই মুহূর্তে কোনো নির্ধারিত লাইভ ক্লাস নেই।' : 'No upcoming live classes scheduled.'}
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {upcomingLive.slice(0, 4).map((lc) => (
                  <div key={lc.id} className="py-3.5 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#0A1633] truncate">
                        {lang === 'bn' && lc.titleBn ? lc.titleBn : lc.title}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5 flex items-center gap-2">
                        <Calendar className="w-3.5 h-3.5" />
                        <span className="font-mono-num">{new Date(lc.scheduledAt).toLocaleString()}</span>
                        <span>·</span>
                        <span className={lc.status === 'live' ? 'text-red-600 font-semibold' : 'text-slate-600'}>
                          {lc.status === 'live' ? 'LIVE NOW' : 'Scheduled'}
                        </span>
                      </div>
                    </div>
                    <button
                      onClick={() => (user ? onNavigate('live_classes') : onOpenAuth('login'))}
                      className="px-3 py-1.5 rounded-lg bg-[#0A1633] text-white text-xs font-semibold hover:bg-[#1D4ED8] transition-colors shrink-0"
                    >
                      {t(lang, 'joinLive')}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Student Reviews & Announcements */}
      <section className="bg-white border-t border-slate-200 py-14">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-12">
          <div>
            <h2 className="font-display text-2xl font-bold text-[#0A1633] mb-6">
              {t(lang, 'studentReviewsTitle')}
            </h2>
            <div className="grid md:grid-cols-3 gap-6">
              {REVIEWS.map((rev, idx) => (
                <div key={idx} className="bg-[#F4F6FA] border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
                  <div className="space-y-3">
                    <p className="text-xs text-slate-500">
                      {lang === 'bn' ? rev.before : rev.beforeEn}
                    </p>
                    <p className="text-sm font-medium text-[#0A1633] leading-relaxed">
                      “{lang === 'bn' ? rev.outcome : rev.outcomeEn}”
                    </p>
                  </div>
                  <div className="mt-5 pt-4 border-t border-slate-200">
                    <div className="text-sm font-bold text-[#0A1633]">
                      {lang === 'bn' ? rev.name : rev.nameEn}
                    </div>
                    <div className="text-xs text-slate-500">{rev.school}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {announcements.filter((a) => a.isPublished).length > 0 && (
            <div>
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
          )}
        </div>
      </section>

      {/* Contact Information & Footer */}
      <footer id="contact" className="bg-[#0A1633] text-slate-300">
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
              <div className="flex items-center gap-2">
                <Mail className="w-4 h-4 text-blue-400 shrink-0" />
                <span>{settings?.supportEmail || 'support@nextstep.edu.in'}</span>
              </div>
              <div className="flex items-center gap-2">
                <Phone className="w-4 h-4 text-blue-400 shrink-0" />
                <span className="font-mono-num">{settings?.supportPhone || '+91 98000 00065'}</span>
              </div>
              <div className="flex items-center gap-2">
                <MapPin className="w-4 h-4 text-blue-400 shrink-0" />
                <span>{settings?.officeAddress || 'Kolkata, West Bengal, India'}</span>
              </div>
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
    </div>
  );
}
