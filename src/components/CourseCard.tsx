import React from 'react';
import { BookOpen, Clock, PlayCircle } from 'lucide-react';
import { t } from '../i18n/translations';
import { type Course, type Language } from '../types/lms';
import { COURSE_LITERATURE_SRC, COURSE_MATH_SRC, COURSE_SCIENCE_SRC } from './BrandMark';

export function getCourseFallbackThumb(subject: string): string {
  const s = subject.toLowerCase();
  if (s.includes('math') || s.includes('গণিত')) return COURSE_MATH_SRC;
  if (s.includes('sci') || s.includes('phys') || s.includes('chem') || s.includes('bio') || s.includes('বিজ্ঞান')) {
    return COURSE_SCIENCE_SRC;
  }
  return COURSE_LITERATURE_SRC;
}

interface CourseCardProps {
  course: Course;
  lang: Language;
  isEnrolled?: boolean;
  progressPct?: number;
  onSelect: (course: Course) => void;
}

export function CourseCard({ course, lang, isEnrolled, progressPct, onSelect }: CourseCardProps) {
  const title = lang === 'bn' && course.titleBn ? course.titleBn : course.title;
  const subject = lang === 'bn' && course.subjectBn ? course.subjectBn : course.subject;
  const thumb = course.thumbnailUrl || getCourseFallbackThumb(course.subject);

  return (
    <article
      onClick={() => onSelect(course)}
      className="group bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col cursor-pointer hover:border-[#1D4ED8]/50 transition-colors"
    >
      <div className="relative aspect-[4/3] bg-[#0A1633] overflow-hidden">
        <img
          src={thumb}
          alt={title}
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200"
          onError={(e) => {
            (e.currentTarget as HTMLImageElement).style.display = 'none';
          }}
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0A1633]/85 via-[#0A1633]/20 to-transparent" />
        <div className="absolute bottom-3 left-4 right-4 flex items-center justify-between text-xs text-white/90">
          <span className="font-medium">{course.classLevel}</span>
          <span className="font-mono-num font-semibold">
            {course.isFree ? t(lang, 'freeLabel') : `₹${course.price}`}
          </span>
        </div>
      </div>

      <div className="p-5 flex-1 flex flex-col">
        <div className="flex items-center gap-2 text-xs text-slate-500 mb-1.5">
          <span>{subject}</span>
          <span aria-hidden="true">·</span>
          <span>{course.teacherName}</span>
          {course.durationLabel && (
            <>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" />
                {course.durationLabel}
              </span>
            </>
          )}
        </div>

        <h3 className="text-base font-bold text-[#0A1633] leading-snug mb-2 line-clamp-2 group-hover:text-[#1D4ED8] transition-colors">
          {title}
        </h3>

        <p className="text-xs text-slate-600 line-clamp-2 mb-4 flex-1">
          {lang === 'bn' && course.descriptionBn ? course.descriptionBn : course.description}
        </p>

        {typeof progressPct === 'number' && isEnrolled && (
          <div className="mb-3">
            <div className="flex items-center justify-between text-xs text-slate-600 mb-1">
              <span>{lang === 'bn' ? 'অগ্রগতি' : 'Progress'}</span>
              <span className="font-mono-num font-semibold text-[#1D4ED8]">{progressPct}%</span>
            </div>
            <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-[#1D4ED8] rounded-full transition-all"
                style={{ width: `${Math.min(100, Math.max(0, progressPct))}%` }}
              />
            </div>
          </div>
        )}

        <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
          <span className="text-xs font-semibold text-[#0A1633] flex items-center gap-1.5">
            {isEnrolled ? (
              <>
                <PlayCircle className="w-4 h-4 text-[#1D4ED8]" />
                {t(lang, 'continueLearning')}
              </>
            ) : (
              <>
                <BookOpen className="w-4 h-4 text-slate-500" />
                {t(lang, 'viewCourse')}
              </>
            )}
          </span>
          <span className="text-xs font-semibold text-[#1D4ED8] whitespace-nowrap">
            {isEnrolled ? t(lang, 'enrolledBadge') : course.isFree ? t(lang, 'enrollFree') : t(lang, 'buyCourse')}
          </span>
        </div>
      </div>
    </article>
  );
}
