import React from 'react';

export const APP_LOGO_SRC = '/src/assets/images/app_logo_mark_1796967793788.jpg';
export const SPLASH_BANNER_SRC = '/src/assets/images/splash_brand_banner_1796967795790.jpg';
export const HERO_ACADEMY_SRC = '/src/assets/images/hero_learning_academy_1796967793608.jpg';
export const COURSE_MATH_SRC = '/src/assets/images/course_mathematics_1796967793988.jpg';
export const COURSE_SCIENCE_SRC = '/src/assets/images/course_science_lab_1796967793638.jpg';
export const COURSE_LITERATURE_SRC = '/src/assets/images/course_bengali_english_1796967793592.jpg';

export function BrandLogo({
  dark = false,
  size = 'md',
}: {
  dark?: boolean;
  size?: 'sm' | 'md' | 'lg';
}) {
  const imgSize = size === 'sm' ? 'w-8 h-8' : size === 'lg' ? 'w-11 h-11' : 'w-9 h-9';
  const textSize = size === 'sm' ? 'text-base' : size === 'lg' ? 'text-xl' : 'text-lg';

  return (
    <div className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 select-none">
      <img
        src={APP_LOGO_SRC}
        alt="NEXT STEP logo"
        referrerPolicy="no-referrer"
        className={`${imgSize} rounded-lg object-cover border ${
          dark ? 'border-white/20' : 'border-slate-200'
        }`}
      />
      <span
        className={`font-display font-extrabold tracking-tight ${textSize} ${
          dark ? 'text-white' : 'text-[#0A1633]'
        }`}
      >
        NEXT STEP
      </span>
    </div>
  );
}
