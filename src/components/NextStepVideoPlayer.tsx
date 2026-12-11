import React, { useEffect, useRef, useState } from 'react';
import { Gauge, RotateCcw, RotateCw } from 'lucide-react';

interface NextStepVideoPlayerProps {
  src: string;
  title?: string;
  onTimeUpdate?: (video: HTMLVideoElement) => void;
  onEnded?: (video: HTMLVideoElement) => void;
}

const SPEED_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

export function NextStepVideoPlayer({
  src,
  title,
  onTimeUpdate,
  onEnded,
}: NextStepVideoPlayerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [playbackRate, setPlaybackRate] = useState<number>(1);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate, src]);

  const handleSkip = (deltaSeconds: number) => {
    const el = videoRef.current;
    if (!el) return;
    const nextTime = Math.max(
      0,
      Math.min(el.duration || Number.MAX_SAFE_INTEGER, el.currentTime + deltaSeconds),
    );
    el.currentTime = nextTime;
  };

  return (
    <div className="w-full bg-black">
      <div
        className="relative aspect-video bg-black flex items-center justify-center select-none"
        onContextMenu={(e) => e.preventDefault()}
      >
        <video
          ref={videoRef}
          src={src}
          title={title}
          controls
          playsInline
          controlsList="nodownload"
          disablePictureInPicture
          onLoadedMetadata={() => {
            if (videoRef.current) {
              videoRef.current.playbackRate = playbackRate;
            }
          }}
          onTimeUpdate={() => {
            if (videoRef.current && onTimeUpdate) onTimeUpdate(videoRef.current);
          }}
          onEnded={() => {
            if (videoRef.current && onEnded) onEnded(videoRef.current);
          }}
          className="w-full h-full object-contain"
        />
        {/* Dynamic brand-only watermark */}
        <div className="pointer-events-none absolute top-4 right-5 px-2.5 py-1 rounded bg-[#0A1633]/50 text-[11px] font-bold tracking-wider font-mono-num text-white/60 select-none">
          NEXT STEP
        </div>
      </div>

      {/* Custom Inbuilt Speed & Seek Controls */}
      <div className="px-4 py-2.5 bg-[#0F1E45] border-t border-white/10 flex flex-wrap items-center justify-between gap-3 text-xs text-white">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => handleSkip(-10)}
            className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white font-mono-num inline-flex items-center gap-1 transition-colors"
            title="Rewind 10 seconds"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            -10s
          </button>
          <button
            type="button"
            onClick={() => handleSkip(10)}
            className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white font-mono-num inline-flex items-center gap-1 transition-colors"
            title="Forward 10 seconds"
          >
            +10s
            <RotateCw className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 text-[11px] text-blue-200 mr-1">
            <Gauge className="w-3.5 h-3.5" />
            Speed
          </span>
          {SPEED_OPTIONS.map((rate) => (
            <button
              key={rate}
              type="button"
              onClick={() => setPlaybackRate(rate)}
              className={`px-2 py-1 rounded-md font-mono-num text-[11px] font-semibold transition-colors ${
                playbackRate === rate
                  ? 'bg-[#1D4ED8] text-white'
                  : 'bg-white/10 text-slate-200 hover:bg-white/20'
              }`}
            >
              {rate}x
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
