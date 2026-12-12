import React, { useCallback, useEffect, useRef, useState } from 'react';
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
  ArrowLeft,
  Camera,
  CheckCircle2,
  ExternalLink,
  Hand,
  HelpCircle,
  Lock,
  Maximize2,
  MessageSquare,
  Mic,
  MicOff,
  Minimize2,
  MonitorUp,
  Radio,
  RefreshCw,
  Send,
  ShieldCheck,
  SwitchCamera,
  Trash2,
  Upload,
  Users,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { db } from '../firebase/client';
import { t } from '../i18n/translations';
import {
  ADMIN_EMAIL,
  type AttendanceRecord,
  type Chapter,
  type Course,
  type Doubt,
  type Language,
  type Lesson,
  type LiveChatMessage,
  type LiveClass,
  type UserProfile,
} from '../types/lms';
import { disableProtectedScreen, enableProtectedScreen } from '../utils/capacitorSecurity';
import { uploadMediaWithProgress } from '../utils/mediaUpload';

interface LiveClassroomViewProps {
  liveClass: LiveClass;
  course: Course | undefined;
  chapters?: Chapter[];
  lessons?: Lesson[];
  user: UserProfile;
  isEnrolled: boolean;
  lang: Language;
  onExit: () => void;
}

const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
  { urls: 'stun:openrelay.metered.ca:80' },
  {
    urls: 'turn:openrelay.metered.ca:80',
    username: 'openrelayproject',
    credential: 'openrelayproject',
  },
  {
    urls: 'turn:openrelay.metered.ca:443',
    username: 'openrelayproject',
    credential: 'openrelayproject',
  },
  {
    urls: 'turn:openrelay.metered.ca:443?transport=tcp',
    username: 'openrelayproject',
    credential: 'openrelayproject',
  },
  {
    urls: 'turns:openrelay.metered.ca:443?transport=tcp',
    username: 'openrelayproject',
    credential: 'openrelayproject',
  },
];

interface AdminPeerEntry {
  pc: RTCPeerConnection;
  videoSender?: RTCRtpSender;
  audioSender?: RTCRtpSender;
  unsubDoc: () => void;
  unsubCand: () => void;
  pendingCandidates: RTCIceCandidateInit[];
  remoteSet: boolean;
  addedCandIds: Set<string>;
}

export function LiveClassroomView({
  liveClass,
  course,
  chapters = [],
  lessons = [],
  user,
  isEnrolled,
  lang,
  onExit,
}: LiveClassroomViewProps) {
  const isAdmin =
    user.role === 'admin' && user.email === ADMIN_EMAIL && user.emailVerified;
  const safeUserName =
    (user.displayName || user.email?.split('@')[0] || 'Student').trim().slice(0, 120) ||
    'Student';
  const safeChapterId =
    (liveClass.chapterId || 'ch_general').replace(/[^a-zA-Z0-9_-]/g, '_') || 'ch_general';

  const [liveState, setLiveState] = useState<LiveClass>(liveClass);
  const [messages, setMessages] = useState<LiveChatMessage[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [courseDoubts, setCourseDoubts] = useState<Doubt[]>([]);
  const [sideTab, setSideTab] = useState<'chat' | 'doubt'>('chat');

  // Fullscreen & Landscape mode state
  const [isFullScreen, setIsFullScreen] = useState(false);
  const [showFsChatDrawer, setShowFsChatDrawer] = useState(true);
  const stageContainerRef = useRef<HTMLDivElement | null>(null);
  const usingNativeFullscreenRef = useRef(false);

  // Chat inputs
  const [chatText, setChatText] = useState('');
  const [isQuestion, setIsQuestion] = useState(false);

  // Doubt box inputs inside live classroom
  const [doubtTitle, setDoubtTitle] = useState('');
  const [doubtText, setDoubtText] = useState('');
  const [doubtFile, setDoubtFile] = useState<File | null>(null);
  const [doubtSending, setDoubtSending] = useState(false);
  const [doubtNotice, setDoubtNotice] = useState('');

  // Admin Camera, Mic, Screen Share & Broadcaster WebRTC state
  const adminVideoRef = useRef<HTMLVideoElement | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const adminPeersRef = useRef<Map<string, AdminPeerEntry>>(new Map());
  const audioCtxRef = useRef<AudioContext | null>(null);
  const micMeterRafRef = useRef<number | null>(null);

  const [mediaReady, setMediaReady] = useState(false);
  const [mediaBusy, setMediaBusy] = useState(false);
  const [micEnabled, setMicEnabled] = useState(true);
  const [camEnabled, setCamEnabled] = useState(true);
  const camEnabledRef = useRef(true);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const facingModeRef = useRef<'user' | 'environment'>('user');
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const isScreenSharingRef = useRef(false);
  const [micLevel, setMicLevel] = useState(0);
  const [connectedStudentsCount, setConnectedStudentsCount] = useState(0);
  const [mediaError, setMediaError] = useState('');
  const [isInsideIframe, setIsInsideIframe] = useState(false);

  // Automatic Live Class Recording -> Course Chapter Video Saving
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const recTimerRef = useRef<number | null>(null);
  const recAudioCtxRef = useRef<AudioContext | null>(null);
  const recCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const recMimeTypeRef = useRef<string>('video/webm');
  const liveStartedAtMsRef = useRef<number>(0);
  const [isRecordingActive, setIsRecordingActive] = useState(false);
  const [savingRecording, setSavingRecording] = useState(false);
  const [saveProgress, setSaveProgress] = useState(0);
  const [saveNotice, setSaveNotice] = useState('');

  // Student Receiver WebRTC state (strictly watch & listen only — zero camera/mic)
  const studentVideoRef = useRef<HTMLVideoElement | null>(null);
  const studentRemoteStreamRef = useRef<MediaStream | null>(null);
  const studentMutedRef = useRef(false);
  const [studentConnState, setStudentConnState] = useState<
    'idle' | 'connecting' | 'connected' | 'reconnecting'
  >('idle');
  const [studentHasStream, setStudentHasStream] = useState(false);
  const [studentHasVideoTrack, setStudentHasVideoTrack] = useState(true);
  const [studentMuted, setStudentMuted] = useState(false);
  const [needsAudioTap, setNeedsAudioTap] = useState(false);
  const [reconnectTick, setReconnectTick] = useState(0);

  const [errorMsg, setErrorMsg] = useState('');
  const canAccess = isAdmin || isEnrolled || Boolean(course?.isFree);

  useEffect(() => {
    try {
      setIsInsideIframe(window.self !== window.top);
    } catch {
      setIsInsideIframe(true);
    }
  }, []);

  useEffect(() => {
    enableProtectedScreen();
    return () => {
      disableProtectedScreen();
    };
  }, []);

  // Sync browser native fullscreen exits + unlock orientation
  useEffect(() => {
    const handleFsChange = () => {
      const fsEl = document.fullscreenElement;
      if (!fsEl && usingNativeFullscreenRef.current) {
        usingNativeFullscreenRef.current = false;
        setIsFullScreen(false);
        try {
          (screen.orientation as { unlock?: () => void } | undefined)?.unlock?.();
        } catch {
          // Ignore unsupported orientation unlock
        }
      }
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFsChange);
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      }
      try {
        (screen.orientation as { unlock?: () => void } | undefined)?.unlock?.();
      } catch {
        // Ignore
      }
    };
  }, []);

  const enterFullScreen = async () => {
    setIsFullScreen(true);
    const el = stageContainerRef.current;
    if (el?.requestFullscreen) {
      try {
        await el.requestFullscreen();
        usingNativeFullscreenRef.current = true;
      } catch {
        usingNativeFullscreenRef.current = false;
      }
    }
    try {
      const orientation = screen.orientation as { lock?: (mode: string) => Promise<void> } | undefined;
      if (orientation?.lock) {
        await orientation.lock('landscape');
      }
    } catch {
      // Gracefully ignore on desktop browsers
    }
  };

  const exitFullScreen = async () => {
    setIsFullScreen(false);
    usingNativeFullscreenRef.current = false;
    if (document.fullscreenElement) {
      await document.exitFullscreen().catch(() => {});
    }
    try {
      (screen.orientation as { unlock?: () => void } | undefined)?.unlock?.();
    } catch {
      // Ignore
    }
  };

  const toggleFullScreen = () => {
    if (isFullScreen) {
      void exitFullScreen();
    } else {
      void enterFullScreen();
    }
  };

  // Real-time Firestore listener for live class status & WebRTC sessionId
  useEffect(() => {
    setLiveState(liveClass);
    const unsub = onSnapshot(
      doc(db, 'live_classes', liveClass.id),
      (snap) => {
        if (snap.exists()) {
          setLiveState(snap.data() as LiveClass);
        }
      },
      (err) => {
        console.warn('[LiveClassroom] live_classes listener error:', err);
        setErrorMsg(
          lang === 'bn'
            ? 'লাইভ ক্লাসের তথ্য লোড করা যায়নি। পুনরায় সংযোগ করার চেষ্টা করুন।'
            : 'Failed to sync live class state. Please check your connection.',
        );
      },
    );
    return unsub;
  }, [liveClass.id]);

  // Real-time live chat & questions listener
  useEffect(() => {
    if (!canAccess) return;
    const toMillis = (ts: unknown): number => {
      if (
        ts &&
        typeof ts === 'object' &&
        'toMillis' in ts &&
        typeof (ts as { toMillis: () => number }).toMillis === 'function'
      ) {
        return (ts as { toMillis: () => number }).toMillis();
      }
      return 0;
    };
    const q = query(
      collection(db, 'live_chat'),
      where('liveClassId', '==', liveClass.id),
      limit(100),
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setMessages(
          snap.docs
            .map((d) => d.data() as LiveChatMessage)
            .sort((a, b) => toMillis(a.createdAt) - toMillis(b.createdAt)),
        );
      },
      (err) => {
        console.warn('[LiveClassroom] live_chat listener error:', err);
        setErrorMsg(
          lang === 'bn'
            ? 'লাইভ চ্যাট লোড করতে সমস্যা হচ্ছে।'
            : 'Unable to sync live chat messages right now.',
        );
      },
    );
    return unsub;
  }, [liveClass.id, canAccess]);

  // Real-time doubt box listener
  useEffect(() => {
    if (!canAccess) return;
    const q = isAdmin
      ? query(collection(db, 'doubts'), where('courseId', '==', liveClass.courseId), limit(50))
      : query(collection(db, 'doubts'), where('userId', '==', user.uid), limit(50));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const items = snap.docs
          .map((d) => d.data() as Doubt)
          .filter((d) => d.courseId === liveClass.courseId);
        setCourseDoubts(items);
      },
      (err) => setErrorMsg(err.message),
    );
    return unsub;
  }, [canAccess, isAdmin, liveClass.courseId, user.uid]);

  // Attendance presence tracker
  useEffect(() => {
    if (!canAccess) return;
    const attId = `att_${liveClass.id}_${user.uid}`;
    setDoc(
      doc(db, 'attendance', attId),
      {
        id: attId,
        liveClassId: liveClass.id,
        courseId: liveClass.courseId,
        userId: user.uid,
        userName: safeUserName,
        userEmail: user.email || '',
        status: 'present',
        joinedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    ).catch(() => {});

    const q = isAdmin
      ? query(collection(db, 'attendance'), where('liveClassId', '==', liveClass.id), limit(100))
      : query(
          collection(db, 'attendance'),
          where('liveClassId', '==', liveClass.id),
          where('userId', '==', user.uid),
          limit(5),
        );
    const unsub = onSnapshot(q, (snap) => {
      setAttendance(snap.docs.map((d) => d.data() as AttendanceRecord));
    });

    return () => {
      unsub();
      updateDoc(doc(db, 'attendance', attId), {
        status: 'left',
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    };
  }, [liveClass.id, liveClass.courseId, user.uid, safeUserName, user.email, isAdmin, canAccess]);

  // Live microphone audio meter for Admin
  const startMicMeter = useCallback((stream: MediaStream) => {
    if (micMeterRafRef.current) cancelAnimationFrame(micMeterRafRef.current);
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    const audioTracks = stream.getAudioTracks();
    if (audioTracks.length === 0) return;

    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      source.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);

      const tick = () => {
        analyser.getByteFrequencyData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) sum += data[i];
        const avg = sum / data.length;
        setMicLevel(Math.min(100, Math.round((avg / 128) * 100)));
        micMeterRafRef.current = requestAnimationFrame(tick);
      };
      tick();
    } catch {
      // Ignore if AudioContext is unavailable
    }
  }, []);

  const cleanupRecorderResources = useCallback(() => {
    if (recTimerRef.current) {
      window.clearInterval(recTimerRef.current);
      recTimerRef.current = null;
    }
    if (recAudioCtxRef.current) {
      recAudioCtxRef.current.close().catch(() => {});
      recAudioCtxRef.current = null;
    }
    recCanvasRef.current = null;
    setIsRecordingActive(false);
  }, []);

  const stopAllAdminMedia = useCallback(() => {
    if (micMeterRafRef.current) {
      cancelAnimationFrame(micMeterRafRef.current);
      micMeterRafRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((tr) => tr.stop());
      screenStreamRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((tr) => tr.stop());
      localStreamRef.current = null;
    }
    if (adminVideoRef.current) {
      adminVideoRef.current.srcObject = null;
    }
    isScreenSharingRef.current = false;
    setIsScreenSharing(false);
    camEnabledRef.current = true;
    setMediaReady(false);
    setMicLevel(0);
  }, []);

  const closeAllAdminPeers = useCallback(() => {
    adminPeersRef.current.forEach((entry) => {
      entry.unsubDoc();
      entry.unsubCand();
      entry.pc.close();
    });
    adminPeersRef.current.clear();
    setConnectedStudentsCount(0);
  }, []);

  useEffect(() => {
    return () => {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // Ignore
        }
      }
      cleanupRecorderResources();
      closeAllAdminPeers();
      stopAllAdminMedia();
    };
  }, [cleanupRecorderResources, closeAllAdminPeers, stopAllAdminMedia]);

  // Attach localStream to admin <video> element whenever view/fullscreen switches
  useEffect(() => {
    if (isAdmin && mediaReady && adminVideoRef.current) {
      const displayStream =
        isScreenSharing && screenStreamRef.current
          ? screenStreamRef.current
          : localStreamRef.current;
      if (displayStream && adminVideoRef.current.srcObject !== displayStream) {
        adminVideoRef.current.srcObject = displayStream;
        adminVideoRef.current.play().catch(() => {});
      }
    }
  }, [isAdmin, mediaReady, isFullScreen, isScreenSharing]);

  // Keep student remote stream attached across fullscreen/layout switches
  useEffect(() => {
    if (!isAdmin && studentHasStream && studentVideoRef.current && studentRemoteStreamRef.current) {
      const videoEl = studentVideoRef.current;
      if (videoEl.srcObject !== studentRemoteStreamRef.current) {
        videoEl.srcObject = studentRemoteStreamRef.current;
      }
      videoEl.muted = studentMutedRef.current;
      if (videoEl.paused) {
        videoEl.play().catch(() => {});
      }
    }
  }, [isAdmin, studentHasStream, isFullScreen]);

  const explainMediaError = (err: unknown): string => {
    const name = err instanceof Error ? err.name : '';
    const msg = err instanceof Error ? err.message : String(err);
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
      if (isInsideIframe) {
        return lang === 'bn'
          ? 'প্রিভিউ ফ্রেম বা ব্রাউজার থেকে ক্যামেরা ও মাইকের অনুমতি ব্লক করা আছে। অনুগ্রহ করে নিচের "নতুন ট্যাবে খুলুন" বাটনে ক্লিক করে সরাসরি ব্রাউজারে ওপেন করুন অথবা ব্রাউজার পারমিশনে Camera ও Microphone Allow করুন।'
          : 'Camera/Microphone access was blocked by the browser or embedded preview frame. Click "Open in New Tab" below or allow Camera & Microphone in your browser site permissions.';
      }
      return lang === 'bn'
        ? 'ব্রাউজারে ক্যামেরা ও মাইক্রোফোনের অনুমতি (Allow) দিন। তারপর আবার চেষ্টা করুন।'
        : 'Camera & Microphone permission denied. Please allow Camera & Mic in browser site settings and try again.';
    }
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      return lang === 'bn'
        ? 'এই ডিভাইসে কোনো ক্যামেরা বা মাইক্রোফোন পাওয়া যায়নি।'
        : 'No camera or microphone hardware was detected on this device.';
    }
    if (name === 'NotReadableError' || name === 'TrackStartError') {
      return lang === 'bn'
        ? 'ক্যামেরা বা মাইক অন্য কোনো অ্যাপ ব্যবহার করছে। সেই অ্যাপ বন্ধ করে আবার চেষ্টা করুন।'
        : 'Camera or microphone is currently in use by another app. Close it and retry.';
    }
    return msg;
  };

  // Start Admin Camera & Mic directly on our origin (no Jitsi/external iframe!)
  const startAdminMedia = async (audioOnly = false): Promise<MediaStream | null> => {
    if (!isAdmin) return null;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setMediaError(
        lang === 'bn'
          ? 'এই ব্রাউজারে সরাসরি ক্যামেরা/মাইক সাপোর্ট করছে না। অনুগ্রহ করে Chrome বা Safari দিয়ে HTTPS লিংক খুলুন।'
          : 'Camera/Mic API is unavailable in this browser context. Please open the HTTPS app directly in Chrome or Safari.',
      );
      return null;
    }

    setMediaBusy(true);
    setMediaError('');
    try {
      let stream: MediaStream | null = null;
      if (!audioOnly) {
        const attempts: MediaStreamConstraints[] = [
          {
            video: { facingMode, width: { ideal: 1280 }, height: { ideal: 720 } },
            audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
          },
          { video: { facingMode }, audio: true },
          { video: true, audio: true },
        ];
        let lastErr: unknown = null;
        for (const constraints of attempts) {
          try {
            stream = await navigator.mediaDevices.getUserMedia(constraints);
            break;
          } catch (e) {
            lastErr = e;
            if (e instanceof Error && e.name === 'NotAllowedError') break;
          }
        }
        // Fallback: if camera fails/not available, try audio-only mic automatically
        if (!stream) {
          try {
            stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
            setMediaError(
              lang === 'bn'
                ? 'ক্যামেরা পাওয়া যায়নি বা ব্যস্ত আছে, তাই শুধুমাত্র মাইক্রোফোন (অডিও লাইভ) চালু করা হয়েছে।'
                : 'Camera unavailable, started with Microphone (Audio Live) mode.',
            );
          } catch {
            throw lastErr;
          }
        }
      } else {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
          video: false,
        });
      }

      if (!stream) return null;

      stopAllAdminMedia();
      localStreamRef.current = stream;

      const hasVideo = stream.getVideoTracks().length > 0;
      const hasAudio = stream.getAudioTracks().length > 0;
      const initialCamOn = hasVideo && stream.getVideoTracks()[0].enabled;
      camEnabledRef.current = initialCamOn;
      setCamEnabled(initialCamOn);
      setMicEnabled(hasAudio && stream.getAudioTracks()[0].enabled);
      setMediaReady(true);

      if (adminVideoRef.current) {
        adminVideoRef.current.srcObject = stream;
        adminVideoRef.current.play().catch(() => {});
      }
      startMicMeter(stream);

      // Update any existing connected peer senders if camera/mic was re-acquired
      const vTrack = stream.getVideoTracks()[0] || null;
      const aTrack = stream.getAudioTracks()[0] || null;
      adminPeersRef.current.forEach((entry) => {
        if (vTrack && entry.videoSender) {
          entry.videoSender.replaceTrack(vTrack).catch(() => {});
        }
        if (aTrack && entry.audioSender) {
          entry.audioSender.replaceTrack(aTrack).catch(() => {});
        }
      });

      // If live class was already 'live' (e.g. admin reconnected after refresh), rotate sessionId
      // so currently waiting students re-handshake cleanly with the fresh camera/mic stream.
      if (liveState.status === 'live' && adminPeersRef.current.size === 0) {
        const refreshedSessionId = `sess_${Date.now().toString(36)}`;
        updateDoc(doc(db, 'live_classes', liveClass.id), {
          sessionId: refreshedSessionId,
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }

      return stream;
    } catch (err) {
      setMediaError(explainMediaError(err));
      return null;
    } finally {
      setMediaBusy(false);
    }
  };

  const toggleAdminMic = async () => {
    if (!localStreamRef.current) {
      await startAdminMedia();
      return;
    }
    const audioTracks = localStreamRef.current.getAudioTracks();
    if (audioTracks.length === 0) {
      setMediaError(
        lang === 'bn' ? 'কোনো মাইক্রোফোন ট্র্যাক পাওয়া যায়নি।' : 'No microphone track available.',
      );
      return;
    }
    const next = !micEnabled;
    audioTracks.forEach((tr) => {
      tr.enabled = next;
    });
    setMicEnabled(next);
  };

  const toggleAdminCamera = async () => {
    if (!localStreamRef.current) {
      await startAdminMedia();
      return;
    }
    const videoTracks = localStreamRef.current.getVideoTracks();
    if (videoTracks.length === 0) {
      const newStream = await startAdminMedia(false);
      if (newStream && liveState.status === 'live') {
        const nextSessionId = `sess_${Date.now().toString(36)}`;
        await updateDoc(doc(db, 'live_classes', liveClass.id), {
          sessionId: nextSessionId,
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
      return;
    }
    const next = !camEnabled;
    camEnabledRef.current = next;
    videoTracks.forEach((tr) => {
      tr.enabled = next;
    });
    setCamEnabled(next);
  };

  const handleFlipCamera = async () => {
    if (!isAdmin || mediaBusy) return;
    const nextFacing: 'user' | 'environment' =
      facingModeRef.current === 'user' ? 'environment' : 'user';
    facingModeRef.current = nextFacing;
    setFacingMode(nextFacing);

    if (!localStreamRef.current) {
      await startAdminMedia(false);
      return;
    }

    setMediaBusy(true);
    setMediaError('');
    try {
      const oldVideoTracks = localStreamRef.current.getVideoTracks();
      const oldDeviceId = oldVideoTracks[0]?.getSettings?.().deviceId;

      // CRITICAL for Android/iOS: Stop active camera track BEFORE requesting the other camera sensor
      oldVideoTracks.forEach((oldTrack) => {
        localStreamRef.current?.removeTrack(oldTrack);
        oldTrack.stop();
      });

      // Allow mobile camera HAL to release cleanly
      await new Promise((resolve) => setTimeout(resolve, 160));

      let devices: MediaDeviceInfo[] = [];
      try {
        const allDevices = await navigator.mediaDevices.enumerateDevices();
        devices = allDevices.filter((d) => d.kind === 'videoinput');
      } catch {
        devices = [];
      }

      const candidateConstraints: MediaStreamConstraints[] = [];

      if (devices.length >= 2) {
        const desiredRegex =
          nextFacing === 'environment'
            ? /back|rear|environment|world|camera\s*0/i
            : /front|user|selfie|face|camera\s*1/i;
        const otherDevices = devices.filter((d) => d.deviceId && d.deviceId !== oldDeviceId);
        const labelMatched = otherDevices.find((d) => desiredRegex.test(d.label || ''));
        const nextIndexed =
          otherDevices[0] ||
          devices[(Math.max(0, devices.findIndex((d) => d.deviceId === oldDeviceId)) + 1) % devices.length];
        const targetDevice = labelMatched || nextIndexed;
        if (targetDevice?.deviceId) {
          candidateConstraints.push({
            video: { deviceId: { exact: targetDevice.deviceId } },
            audio: false,
          });
        }
      }

      candidateConstraints.push(
        { video: { facingMode: { exact: nextFacing } }, audio: false },
        { video: { facingMode: nextFacing }, audio: false },
        { video: true, audio: false },
      );

      let camStream: MediaStream | null = null;
      let lastErr: unknown = null;
      for (const constraints of candidateConstraints) {
        try {
          camStream = await navigator.mediaDevices.getUserMedia(constraints);
          if (camStream.getVideoTracks().length > 0) break;
        } catch (err) {
          lastErr = err;
        }
      }

      const newVideoTrack = camStream?.getVideoTracks()[0];
      if (!newVideoTrack) {
        throw lastErr || new Error('Could not switch camera.');
      }

      newVideoTrack.enabled = camEnabledRef.current;
      localStreamRef.current.addTrack(newVideoTrack);

      if (!isScreenSharingRef.current && adminVideoRef.current) {
        adminVideoRef.current.srcObject = localStreamRef.current;
        adminVideoRef.current.play().catch(() => {});
      }

      if (!isScreenSharingRef.current) {
        adminPeersRef.current.forEach((entry) => {
          entry.videoSender?.replaceTrack(newVideoTrack).catch(() => {});
        });
      }
    } catch (err) {
      setMediaError(explainMediaError(err));
    } finally {
      setMediaBusy(false);
    }
  };

  const stopScreenShare = useCallback(() => {
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((tr) => tr.stop());
      screenStreamRef.current = null;
    }
    isScreenSharingRef.current = false;
    setIsScreenSharing(false);
    const camTrack = localStreamRef.current?.getVideoTracks()[0] || null;
    adminPeersRef.current.forEach((entry) => {
      if (entry.videoSender && camTrack) {
        entry.videoSender.replaceTrack(camTrack).catch(() => {});
      }
    });
    if (adminVideoRef.current && localStreamRef.current) {
      adminVideoRef.current.srcObject = localStreamRef.current;
      adminVideoRef.current.play().catch(() => {});
    }
  }, []);

  const handleToggleScreenShare = async () => {
    if (!isAdmin) return;
    if (isScreenSharing) {
      stopScreenShare();
      return;
    }
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setMediaError(
        lang === 'bn'
          ? 'এই মোবাইল বা ব্রাউজারে স্ক্রিন শেয়ার সাপোর্ট করে না।'
          : 'Screen sharing is not supported in this browser.',
      );
      return;
    }
    try {
      const scrStream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: false,
      });
      const scrTrack = scrStream.getVideoTracks()[0];
      if (!scrTrack) return;
      screenStreamRef.current = scrStream;
      isScreenSharingRef.current = true;
      setIsScreenSharing(true);

      scrTrack.onended = () => {
        stopScreenShare();
      };

      adminPeersRef.current.forEach((entry) => {
        entry.videoSender?.replaceTrack(scrTrack).catch(() => {});
      });
      if (adminVideoRef.current) {
        adminVideoRef.current.srcObject = scrStream;
        adminVideoRef.current.play().catch(() => {});
      }
    } catch (err) {
      if (err instanceof Error && err.name !== 'AbortError') {
        setMediaError(explainMediaError(err));
      }
    }
  };

  // Admin WebRTC Broadcaster signaling loop
  useEffect(() => {
    if (!isAdmin || liveState.status !== 'live' || !liveState.sessionId || !mediaReady) {
      return;
    }
    const activeSessionId = liveState.sessionId;
    const peersQuery = query(
      collection(db, 'live_classes', liveClass.id, 'peers'),
      where('sessionId', '==', activeSessionId),
      limit(60),
    );

    const updatePeerCount = () => {
      let count = 0;
      adminPeersRef.current.forEach((p) => {
        if (
          p.pc.connectionState === 'connected' ||
          p.pc.iceConnectionState === 'connected' ||
          p.pc.iceConnectionState === 'completed'
        ) {
          count++;
        }
      });
      setConnectedStudentsCount(count);
    };

    const unsubPeers = onSnapshot(
      peersQuery,
      (snap) => {
        const stream = localStreamRef.current;
        if (!stream) return;

        snap.docs.forEach(async (peerDoc) => {
          const peerData = peerDoc.data() as {
            id: string;
            state: string;
            answer?: RTCSessionDescriptionInit;
          };
          const peerId = peerData.id;

          if (peerData.state !== 'waiting' || adminPeersRef.current.has(peerId)) {
            return;
          }

          const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS, iceCandidatePoolSize: 4 });
          let videoSender: RTCRtpSender | undefined;
          let audioSender: RTCRtpSender | undefined;

          const audioTrack = stream.getAudioTracks()[0];
          if (audioTrack) {
            audioSender = pc.addTrack(audioTrack, stream);
          }
          const activeVideoTrack =
            isScreenSharingRef.current && screenStreamRef.current
              ? screenStreamRef.current.getVideoTracks()[0]
              : stream.getVideoTracks()[0];
          if (activeVideoTrack) {
            videoSender = pc.addTrack(activeVideoTrack, stream);
          }

          const entry: AdminPeerEntry = {
            pc,
            videoSender,
            audioSender,
            unsubDoc: () => {},
            unsubCand: () => {},
            pendingCandidates: [],
            remoteSet: false,
            addedCandIds: new Set(),
          };
          adminPeersRef.current.set(peerId, entry);

          const cleanupPeer = () => {
            entry.unsubDoc();
            entry.unsubCand();
            pc.close();
            adminPeersRef.current.delete(peerId);
            updatePeerCount();
          };

          pc.onconnectionstatechange = () => {
            updatePeerCount();
            if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
              cleanupPeer();
            }
          };
          pc.oniceconnectionstatechange = () => {
            updatePeerCount();
            if (pc.iceConnectionState === 'failed' || pc.iceConnectionState === 'closed') {
              cleanupPeer();
            }
          };

          pc.onicecandidate = (ev) => {
            if (!ev.candidate || !ev.candidate.candidate) return;
            const candId = `ac_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
            setDoc(
              doc(db, 'live_classes', liveClass.id, 'peers', peerId, 'adminCandidates', candId),
              {
                candidate: ev.candidate.candidate,
                sdpMid: ev.candidate.sdpMid ?? null,
                sdpMLineIndex: ev.candidate.sdpMLineIndex ?? null,
                createdAt: serverTimestamp(),
              },
            ).catch(() => {});
          };

          entry.unsubDoc = onSnapshot(
            doc(db, 'live_classes', liveClass.id, 'peers', peerId),
            async (dSnap) => {
              if (!dSnap.exists()) {
                cleanupPeer();
                return;
              }
              const d = dSnap.data() as { answer?: RTCSessionDescriptionInit };
              if (d.answer && !entry.remoteSet) {
                entry.remoteSet = true;
                try {
                  await pc.setRemoteDescription(new RTCSessionDescription(d.answer));
                  for (const c of entry.pendingCandidates) {
                    await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
                  }
                  entry.pendingCandidates = [];
                } catch {
                  // Ignore negotiation race
                }
              }
            },
          );

          entry.unsubCand = onSnapshot(
            collection(db, 'live_classes', liveClass.id, 'peers', peerId, 'studentCandidates'),
            (cSnap) => {
              cSnap.docs.forEach((cd) => {
                if (entry.addedCandIds.has(cd.id)) return;
                entry.addedCandIds.add(cd.id);
                const cData = cd.data() as RTCIceCandidateInit;
                if (entry.remoteSet) {
                  pc.addIceCandidate(new RTCIceCandidate(cData)).catch(() => {});
                } else {
                  entry.pendingCandidates.push(cData);
                }
              });
            },
            (err) => {
              setMediaError((prev) => prev || err.message);
            },
          );

          try {
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            await updateDoc(doc(db, 'live_classes', liveClass.id, 'peers', peerId), {
              state: 'offered',
              offer: { type: offer.type, sdp: offer.sdp },
              updatedAt: serverTimestamp(),
            });
          } catch (err) {
            setMediaError(err instanceof Error ? err.message : String(err));
          }
        });
      },
      (err) => {
        setMediaError(err.message);
      },
    );

    return () => {
      unsubPeers();
      closeAllAdminPeers();
    };
  }, [
    isAdmin,
    liveClass.id,
    liveState.status,
    liveState.sessionId,
    mediaReady,
    closeAllAdminPeers,
  ]);

  // Student WebRTC Receiver signaling loop (Watch & Listen ONLY — Zero Mic/Camera)
  useEffect(() => {
    if (isAdmin || !canAccess || liveState.status !== 'live' || !liveState.sessionId) {
      setStudentConnState('idle');
      setStudentHasStream(false);
      studentRemoteStreamRef.current = null;
      return;
    }

    let disposed = false;
    let streamReceived = false;
    const sessionId = liveState.sessionId;
    const peerId = `p_${user.uid.slice(0, 20)}_${Date.now().toString(36)}_${Math.random()
      .toString(36)
      .slice(2, 5)}`;
    const peerRef = doc(db, 'live_classes', liveClass.id, 'peers', peerId);

    setStudentConnState('connecting');
    setStudentHasStream(false);
    setNeedsAudioTap(false);

    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS, iceCandidatePoolSize: 4 });
    const remoteStream = new MediaStream();
    studentRemoteStreamRef.current = remoteStream;
    let remoteOfferSet = false;
    const pendingAdminCands: RTCIceCandidateInit[] = [];
    const addedAdminCandIds = new Set<string>();
    let answerSent = false;
    let peerDocWritten = false;
    const queuedLocalCands: RTCIceCandidate[] = [];
    let unsubPeerDoc = () => {};
    let unsubAdminCands = () => {};
    let retryTimer: number | null = null;
    let watchdogTimer: number | null = null;

    const scheduleReconnect = (delayMs: number) => {
      if (disposed || retryTimer !== null) return;
      retryTimer = window.setTimeout(() => {
        if (!disposed) {
          setReconnectTick((k) => k + 1);
        }
      }, delayMs);
    };

    const flushLocalCandidate = (cand: RTCIceCandidate) => {
      if (disposed || !cand.candidate) return;
      const candId = `sc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      setDoc(
        doc(db, 'live_classes', liveClass.id, 'peers', peerId, 'studentCandidates', candId),
        {
          candidate: cand.candidate,
          sdpMid: cand.sdpMid ?? null,
          sdpMLineIndex: cand.sdpMLineIndex ?? null,
          createdAt: serverTimestamp(),
        },
      ).catch(() => {});
    };

    const attachAndPlayStream = () => {
      const hasVideo = remoteStream.getVideoTracks().some((tr) => tr.readyState === 'live');
      setStudentHasVideoTrack(hasVideo);
      setStudentHasStream(true);
      setStudentConnState('connected');

      const videoEl = studentVideoRef.current;
      if (!videoEl) return;

      if (videoEl.srcObject !== remoteStream) {
        videoEl.srcObject = remoteStream;
      }
      videoEl.volume = 1;
      videoEl.muted = studentMutedRef.current;

      if (videoEl.paused) {
        videoEl.play().catch(() => {
          // Browser autoplay policy blocked unmuted playback — fall back to muted + show tap to unmute
          studentMutedRef.current = true;
          videoEl.muted = true;
          setStudentMuted(true);
          setNeedsAudioTap(true);
          videoEl.play().catch(() => {});
        });
      }
    };

    pc.ontrack = (event) => {
      if (disposed) return;
      streamReceived = true;
      if (watchdogTimer !== null) {
        window.clearTimeout(watchdogTimer);
        watchdogTimer = null;
      }

      if (!remoteStream.getTracks().some((t) => t.id === event.track.id)) {
        remoteStream.addTrack(event.track);
      }

      event.track.onunmute = () => {
        if (!disposed) attachAndPlayStream();
      };

      attachAndPlayStream();
    };

    pc.onicecandidate = (ev) => {
      if (!ev.candidate || disposed) return;
      if (!peerDocWritten) {
        queuedLocalCands.push(ev.candidate);
        return;
      }
      flushLocalCandidate(ev.candidate);
    };

    pc.onconnectionstatechange = () => {
      if (disposed) return;
      if (pc.connectionState === 'connected') {
        setStudentConnState('connected');
      } else if (pc.connectionState === 'failed') {
        setStudentConnState('reconnecting');
        scheduleReconnect(2500);
      } else if (pc.connectionState === 'disconnected') {
        setStudentConnState('reconnecting');
        scheduleReconnect(5000);
      }
    };

    pc.oniceconnectionstatechange = () => {
      if (disposed) return;
      if (pc.iceConnectionState === 'connected' || pc.iceConnectionState === 'completed') {
        setStudentConnState('connected');
      } else if (pc.iceConnectionState === 'failed') {
        setStudentConnState('reconnecting');
        scheduleReconnect(2500);
      }
    };

    // Self-healing watchdog if initial offer/ICE stalls > 14s before media arrives
    watchdogTimer = window.setTimeout(() => {
      if (!disposed && !streamReceived) {
        setStudentConnState('reconnecting');
        setReconnectTick((k) => k + 1);
      }
    }, 14000);

    // Ensure peerRef is created on Firestore server BEFORE signaling/ICE candidates begin
    void (async () => {
      try {
        await setDoc(peerRef, {
          id: peerId,
          userId: user.uid,
          userName: safeUserName,
          sessionId,
          state: 'waiting',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        if (disposed) {
          deleteDoc(peerRef).catch(() => {});
          return;
        }
        peerDocWritten = true;
        while (queuedLocalCands.length > 0) {
          const nextCand = queuedLocalCands.shift();
          if (nextCand) flushLocalCandidate(nextCand);
        }

        unsubPeerDoc = onSnapshot(
          peerRef,
          async (snap) => {
            if (disposed || !snap.exists()) return;
            const data = snap.data() as { offer?: RTCSessionDescriptionInit };
            if (data.offer && !remoteOfferSet && !answerSent) {
              remoteOfferSet = true;
              answerSent = true;
              try {
                await pc.setRemoteDescription(new RTCSessionDescription(data.offer));
                for (const c of pendingAdminCands) {
                  await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
                }
                pendingAdminCands.length = 0;

                const answer = await pc.createAnswer();
                await pc.setLocalDescription(answer);
                await updateDoc(peerRef, {
                  state: 'connected',
                  answer: { type: answer.type, sdp: answer.sdp },
                  updatedAt: serverTimestamp(),
                });
              } catch (err) {
                if (!disposed) {
                  setErrorMsg(err instanceof Error ? err.message : String(err));
                  scheduleReconnect(3000);
                }
              }
            }
          },
          (err) => {
            if (!disposed) setErrorMsg(err.message);
          },
        );

        unsubAdminCands = onSnapshot(
          collection(db, 'live_classes', liveClass.id, 'peers', peerId, 'adminCandidates'),
          (cSnap) => {
            if (disposed) return;
            cSnap.docs.forEach((cd) => {
              if (addedAdminCandIds.has(cd.id)) return;
              addedAdminCandIds.add(cd.id);
              const cData = cd.data() as RTCIceCandidateInit;
              if (remoteOfferSet) {
                pc.addIceCandidate(new RTCIceCandidate(cData)).catch(() => {});
              } else {
                pendingAdminCands.push(cData);
              }
            });
          },
          (err) => {
            if (!disposed) setErrorMsg(err.message);
          },
        );
      } catch (err) {
        if (!disposed) {
          setErrorMsg(err instanceof Error ? err.message : String(err));
          scheduleReconnect(4000);
        }
      }
    })();

    return () => {
      disposed = true;
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      if (watchdogTimer !== null) window.clearTimeout(watchdogTimer);
      unsubPeerDoc();
      unsubAdminCands();
      pc.close();
      studentRemoteStreamRef.current = null;
      if (studentVideoRef.current) {
        studentVideoRef.current.srcObject = null;
      }
      deleteDoc(peerRef).catch(() => {});
    };
  }, [
    isAdmin,
    canAccess,
    liveClass.id,
    liveState.status,
    liveState.sessionId,
    user.uid,
    safeUserName,
    reconnectTick,
  ]);

  const handleTapUnmuteStudent = () => {
    studentMutedRef.current = false;
    setStudentMuted(false);
    setNeedsAudioTap(false);
    if (studentVideoRef.current) {
      studentVideoRef.current.muted = false;
      studentVideoRef.current.volume = 1;
      studentVideoRef.current.play().catch(() => {});
    }
  };

  const toggleStudentMute = () => {
    const next = !studentMuted;
    studentMutedRef.current = next;
    setStudentMuted(next);
    setNeedsAudioTap(false);
    if (studentVideoRef.current) {
      studentVideoRef.current.muted = next;
      studentVideoRef.current.volume = 1;
      if (!next) studentVideoRef.current.play().catch(() => {});
    }
  };

  const startLiveRecorder = useCallback(
    (stream: MediaStream) => {
      if (typeof MediaRecorder === 'undefined') return;
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') return;

      cleanupRecorderResources();
      recordedChunksRef.current = [];
      liveStartedAtMsRef.current = Date.now();

      const mimeCandidates = [
        'video/webm;codecs=vp8,opus',
        'video/webm;codecs=vp9,opus',
        'video/webm',
        'video/mp4',
      ];
      const chosenMime =
        mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';
      recMimeTypeRef.current = chosenMime || 'video/webm';

      let recordStream: MediaStream | null = null;
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 960;
        canvas.height = 540;
        recCanvasRef.current = canvas;
        const ctx = canvas.getContext('2d');

        if (ctx && typeof canvas.captureStream === 'function') {
          const drawFrame = () => {
            ctx.fillStyle = '#0A1633';
            ctx.fillRect(0, 0, canvas.width, canvas.height);

            const vid = adminVideoRef.current;
            const showVideo =
              vid &&
              vid.readyState >= 2 &&
              vid.videoWidth > 0 &&
              (camEnabledRef.current || isScreenSharingRef.current);

            if (showVideo && vid) {
              const vw = vid.videoWidth;
              const vh = vid.videoHeight;
              const scale = Math.min(canvas.width / vw, canvas.height / vh);
              const dw = vw * scale;
              const dh = vh * scale;
              const dx = (canvas.width - dw) / 2;
              const dy = (canvas.height - dh) / 2;
              ctx.drawImage(vid, dx, dy, dw, dh);
            } else {
              ctx.fillStyle = '#FFFFFF';
              ctx.font = 'bold 28px sans-serif';
              ctx.textAlign = 'center';
              ctx.fillText('NEXT STEP LIVE CLASS', canvas.width / 2, canvas.height / 2 - 12);
              ctx.fillStyle = '#93C5FD';
              ctx.font = '18px sans-serif';
              ctx.fillText(liveState.title.slice(0, 48), canvas.width / 2, canvas.height / 2 + 24);
            }

            ctx.fillStyle = 'rgba(10, 22, 51, 0.7)';
            ctx.fillRect(canvas.width - 148, 16, 132, 30);
            ctx.fillStyle = '#FFFFFF';
            ctx.font = 'bold 13px monospace';
            ctx.textAlign = 'center';
            ctx.fillText('NEXT STEP', canvas.width - 82, 36);
          };

          drawFrame();
          recTimerRef.current = window.setInterval(drawFrame, 50);

          const canvasStream = canvas.captureStream(20);
          const combined = new MediaStream();
          canvasStream.getVideoTracks().forEach((vt) => combined.addTrack(vt));

          const audioTrack = stream.getAudioTracks()[0];
          if (audioTrack) {
            const AudioCtx =
              window.AudioContext ||
              (window as unknown as { webkitAudioContext?: typeof AudioContext })
                .webkitAudioContext;
            if (AudioCtx) {
              const aCtx = new AudioCtx();
              recAudioCtxRef.current = aCtx;
              const src = aCtx.createMediaStreamSource(new MediaStream([audioTrack]));
              const dest = aCtx.createMediaStreamDestination();
              src.connect(dest);
              dest.stream.getAudioTracks().forEach((at) => combined.addTrack(at));
            } else {
              combined.addTrack(audioTrack);
            }
          }
          recordStream = combined;
        }
      } catch {
        cleanupRecorderResources();
        recordStream = null;
      }

      const finalStream = recordStream || stream;
      try {
        const recorder = chosenMime
          ? new MediaRecorder(finalStream, { mimeType: chosenMime, videoBitsPerSecond: 900000 })
          : new MediaRecorder(finalStream);
        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) {
            recordedChunksRef.current.push(ev.data);
          }
        };
        recorder.start(2000);
        mediaRecorderRef.current = recorder;
        setIsRecordingActive(true);
      } catch {
        cleanupRecorderResources();
      }
    },
    [cleanupRecorderResources, liveState.title],
  );

  const stopRecorderAndBuildBlob = useCallback(async (): Promise<Blob | null> => {
    const rec = mediaRecorderRef.current;
    if (!rec || rec.state === 'inactive') {
      cleanupRecorderResources();
      if (recordedChunksRef.current.length === 0) return null;
      const mime = recMimeTypeRef.current || 'video/webm';
      const blob = new Blob(recordedChunksRef.current, { type: mime });
      recordedChunksRef.current = [];
      return blob.size > 1024 ? blob : null;
    }

    const blob = await new Promise<Blob | null>((resolve) => {
      const finalize = () => {
        const mime = rec.mimeType || recMimeTypeRef.current || 'video/webm';
        const out = new Blob(recordedChunksRef.current, { type: mime });
        recordedChunksRef.current = [];
        mediaRecorderRef.current = null;
        cleanupRecorderResources();
        resolve(out.size > 1024 ? out : null);
      };
      rec.onstop = finalize;
      try {
        rec.stop();
      } catch {
        finalize();
      }
    });
    return blob;
  }, [cleanupRecorderResources]);

  const stripPartSuffix = (text: string): string =>
    text
      .trim()
      .replace(/[\s\-_:(]*(?:part|পর্ব|class|lec|lecture)[\s\-_.:]*\d+\s*\)?$/i, '')
      .trim();

  const resolveAndEnsureSaveChapterId = async (): Promise<string> => {
    const candidateId = (liveState.chapterId || liveClass.chapterId || '').trim();
    const courseChapters = chapters.filter((ch) => ch.courseId === liveClass.courseId);

    // 1. If a specific non-generic chapter already exists in course chapters, keep it
    if (candidateId && candidateId !== 'ch_general') {
      const existingById = courseChapters.find((ch) => ch.id === candidateId);
      if (existingById) return existingById.id;

      // Also verify directly in Firestore in case local list hasn't synced yet
      const chSnap = await getDoc(doc(db, 'chapters', candidateId)).catch(() => null);
      if (chSnap?.exists()) return candidateId;
    }

    // 2. Match existing chapter by base title (e.g. "Algebra Part 1" & "Algebra Part 2" -> "Algebra")
    const baseTitle = stripPartSuffix(liveState.title || liveClass.title).toLowerCase();
    if (baseTitle.length >= 2) {
      const matched = courseChapters.find((ch) => {
        const t1 = stripPartSuffix(ch.title).toLowerCase();
        const t2 = stripPartSuffix(ch.titleBn || '').toLowerCase();
        return t1 === baseTitle || (t2.length >= 2 && t2 === baseTitle);
      });
      if (matched) return matched.id;
    }

    // 3. Fallback to first existing chapter in the course or create a clean chapter doc
    if (courseChapters.length > 0) {
      return courseChapters[0].id;
    }

    const createdChId =
      candidateId && candidateId !== 'ch_general'
        ? candidateId
        : `ch_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const chLabel = (stripPartSuffix(liveState.title || liveClass.title) || 'Chapter 1').slice(0, 160);
    await setDoc(doc(db, 'chapters', createdChId), {
      id: createdChId,
      courseId: liveClass.courseId,
      title: chLabel,
      titleBn: chLabel,
      orderIndex: 1,
      isPublished: course?.isPublished ?? true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return createdChId;
  };

  const handleStartLive = async () => {
    if (!isAdmin) return;
    setErrorMsg('');
    setMediaError('');
    setSaveNotice('');

    let activeStream = localStreamRef.current;
    if (!activeStream) {
      activeStream = await startAdminMedia(false);
      if (!activeStream) return;
    }

    try {
      const nextSessionId = `sess_${Date.now().toString(36)}`;
      closeAllAdminPeers();

      await updateDoc(doc(db, 'live_classes', liveClass.id), {
        status: 'live',
        sessionId: nextSessionId,
        recordingStatus: 'recording',
        startedAt: new Date().toISOString(),
        updatedAt: serverTimestamp(),
      });

      startLiveRecorder(activeStream);

      const notifId = `notif_live_${liveClass.id}`;
      await setDoc(doc(db, 'notifications', notifId), {
        id: notifId,
        userId: 'all',
        type: 'live_started',
        title: `Live Started: ${liveClass.title}`,
        titleBn: `লাইভ ক্লাস শুরু হয়েছে: ${liveClass.titleBn || liveClass.title}`,
        message: 'Join the in-app Live Classroom now.',
        messageBn: 'এখনই অ্যাপের ভেতর থেকে লাইভ ক্লাসে যোগ দিন।',
        isRead: false,
        linkView: 'live_classes',
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  };

  const handleEndLive = async () => {
    if (!isAdmin) return;
    if (isFullScreen) {
      void exitFullScreen();
    }
    setErrorMsg('');
    setSaveNotice('');
    setSavingRecording(true);
    setSaveProgress(5);

    try {
      const recordedBlob = await stopRecorderAndBuildBlob();
      const durationSeconds = liveStartedAtMsRef.current
        ? Math.max(1, Math.round((Date.now() - liveStartedAtMsRef.current) / 1000))
        : 0;

      await updateDoc(doc(db, 'live_classes', liveClass.id), {
        status: 'ended',
        endedAt: new Date().toISOString(),
        recordingStatus: recordedBlob ? 'processing' : 'idle',
        updatedAt: serverTimestamp(),
      });

      closeAllAdminPeers();
      stopAllAdminMedia();

      if (recordedBlob) {
        const targetChapterId = await resolveAndEnsureSaveChapterId();

        // Check existing lessons in this exact chapter so repeated titles/parts group cleanly
        let chapterLessons = lessons.filter(
          (l) => l.courseId === liveClass.courseId && l.chapterId === targetChapterId,
        );
        if (chapterLessons.length === 0) {
          const snap = await getDocs(
            query(
              collection(db, 'lessons'),
              where('courseId', '==', liveClass.courseId),
              limit(200),
            ),
          ).catch(() => null);
          if (snap) {
            chapterLessons = snap.docs
              .map((d) => d.data() as Lesson)
              .filter((l) => l.chapterId === targetChapterId);
          }
        }

        const rawTitle = (liveState.title || liveClass.title || 'Live Class').trim();
        const rawTitleBn = (liveState.titleBn || liveClass.titleBn || rawTitle).trim();
        const hasExplicitPart = /(?:part|পর্ব|class|lec|lecture)[\s\-_.:]*\d+/i.test(rawTitle);
        const sameTitleCount = chapterLessons.filter(
          (l) => l.title.trim().toLowerCase() === rawTitle.toLowerCase(),
        ).length;

        const finalTitle = (
          !hasExplicitPart && sameTitleCount > 0
            ? `${rawTitle} (Part ${sameTitleCount + 1})`
            : rawTitle
        ).slice(0, 180);

        const finalTitleBn = (
          !hasExplicitPart && sameTitleCount > 0
            ? `${rawTitleBn} (Part ${sameTitleCount + 1})`
            : rawTitleBn
        ).slice(0, 200);

        const ext = (recordedBlob.type || '').includes('mp4') ? 'mp4' : 'webm';
        const safeFileName = `${finalTitle.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 60) || 'live_class'}_${Date.now()}.${ext}`;

        const up = await uploadMediaWithProgress(
          recordedBlob,
          'recording',
          liveClass.courseId,
          targetChapterId,
          Boolean(course?.isFree),
          (pct) => setSaveProgress(pct),
          safeFileName,
        );

        const recId = `rec_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        await setDoc(doc(db, 'recordings', recId), {
          id: recId,
          liveClassId: liveClass.id,
          courseId: liveClass.courseId,
          chapterId: targetChapterId,
          title: finalTitle,
          titleBn: finalTitleBn,
          status: 'completed',
          isPublished: true,
          storagePath: up.storagePath,
          durationSeconds,
          fileSizeBytes: up.sizeBytes,
          createdBy: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        const lessonId = `les_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        const nextOrder = chapterLessons.length + 1;
        await setDoc(doc(db, 'lessons', lessonId), {
          id: lessonId,
          courseId: liveClass.courseId,
          chapterId: targetChapterId,
          title: finalTitle,
          titleBn: finalTitleBn,
          orderIndex: nextOrder,
          durationSeconds,
          isFreePreview: Boolean(course?.isFree),
          isPublished: course?.isPublished ?? true,
          videoStoragePath: up.storagePath,
          videoMimeType: up.mimeType,
          videoFileName: up.fileName,
          videoSizeBytes: up.sizeBytes,
          createdBy: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        await updateDoc(doc(db, 'live_classes', liveClass.id), {
          recordingStatus: 'completed',
          updatedAt: serverTimestamp(),
        }).catch(() => {});

        const notifId = `notif_rec_${Date.now()}`;
        await setDoc(doc(db, 'notifications', notifId), {
          id: notifId,
          userId: 'all',
          type: 'recording_published',
          title: `Saved Class: ${finalTitle}`,
          titleBn: `লাইভ ক্লাস সেভ হয়েছে: ${finalTitleBn}`,
          message: 'Watch the recorded class inside the course chapter.',
          messageBn: 'কোর্সের অধ্যায়ে গিয়ে সেভ করা ক্লাসটি এখনই দেখতে পারবেন।',
          isRead: false,
          linkView: 'my_courses',
          createdAt: serverTimestamp(),
        }).catch(() => {});

        setSaveNotice(
          lang === 'bn'
            ? `"${finalTitleBn}" সফলভাবে কোর্সের অধ্যায়ে সেভ করা হয়েছে!`
            : `"${finalTitle}" has been saved directly into the course chapter!`,
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
      await updateDoc(doc(db, 'live_classes', liveClass.id), {
        recordingStatus: 'failed',
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    } finally {
      setSavingRecording(false);
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatText.trim()) return;
    setErrorMsg('');
    const msgId = `lcmsg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    try {
      await setDoc(doc(db, 'live_chat', msgId), {
        id: msgId,
        liveClassId: liveClass.id,
        userId: user.uid,
        userName: safeUserName,
        senderRole: isAdmin ? 'admin' : 'student',
        isQuestion,
        message: chatText.trim().slice(0, 1000),
        createdAt: serverTimestamp(),
      });
      setChatText('');
      setIsQuestion(false);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : lang === 'bn'
            ? 'চ্যাট বার্তা পাঠানো যায়নি।'
            : 'Failed to send chat message.',
      );
    }
  };

  const handleSubmitClassroomDoubt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!doubtTitle.trim() || !doubtText.trim()) return;
    setDoubtSending(true);
    setDoubtNotice('');
    setErrorMsg('');
    try {
      let imageUrl = '';
      if (doubtFile) {
        const up = await uploadMediaWithProgress(
          doubtFile,
          'image',
          liveClass.courseId,
          safeChapterId,
          false,
          () => {},
        );
        imageUrl = up.storagePath;
      }

      const id = `dbt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      await setDoc(doc(db, 'doubts', id), {
        id,
        userId: user.uid,
        userName: safeUserName,
        courseId: liveClass.courseId,
        chapterId: safeChapterId,
        title: doubtTitle.trim().slice(0, 180),
        questionText: doubtText.trim().slice(0, 3000),
        ...(imageUrl ? { imageUrl } : {}),
        status: 'open',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      setDoubtTitle('');
      setDoubtText('');
      setDoubtFile(null);
      setDoubtNotice(
        lang === 'bn'
          ? 'আপনার ডাউট পাঠানো হয়েছে! শিক্ষক উত্তর দিলে দেখতে পাবেন।'
          : 'Your doubt has been submitted to the teacher!',
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setDoubtSending(false);
    }
  };

  if (!canAccess) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center max-w-lg mx-auto">
        <ShieldCheck className="w-10 h-10 text-[#1D4ED8] mx-auto mb-3" />
        <h2 className="text-xl font-bold text-[#0A1633] mb-2">
          {lang === 'bn' ? 'কোর্স এনরোলমেন্ট প্রয়োজন' : 'Enrollment Required'}
        </h2>
        <p className="text-sm text-slate-600 mb-6">
          {lang === 'bn'
            ? 'এই লাইভ ক্লাসে যোগ দিতে সংশ্লিষ্ট কোর্সে এনরোল করুন।'
            : 'Only authorized enrolled students can join this live classroom.'}
        </p>
        <button
          onClick={onExit}
          className="px-5 py-2.5 rounded-xl bg-[#1D4ED8] text-white text-sm font-semibold"
        >
          {lang === 'bn' ? 'ফিরে যান' : 'Go Back'}
        </button>
      </div>
    );
  }

  const chatAndDoubtPanel = (
    <div
      className={
        isFullScreen
          ? 'bg-white flex flex-col w-full h-[46dvh] md:h-full md:w-80 lg:w-96 shrink-0 border-t md:border-t-0 md:border-l border-slate-200'
          : 'lg:col-span-4 bg-white border border-slate-200 rounded-2xl flex flex-col h-[540px]'
      }
    >
      <div className="flex items-center border-b border-slate-200">
        <div className="flex-1 grid grid-cols-2">
          <button
            type="button"
            onClick={() => setSideTab('chat')}
            className={`py-3 text-xs font-bold flex items-center justify-center gap-1.5 border-b-2 transition-colors ${
              sideTab === 'chat'
                ? 'border-[#1D4ED8] text-[#1D4ED8] bg-blue-50/40'
                : 'border-transparent text-slate-600 hover:text-[#0A1633]'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>{lang === 'bn' ? 'লাইভ চ্যাট' : 'Live Chat'}</span>
            <span className="text-[11px] font-mono-num text-slate-400">({messages.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSideTab('doubt')}
            className={`py-3 text-xs font-bold flex items-center justify-center gap-1.5 border-b-2 transition-colors ${
              sideTab === 'doubt'
                ? 'border-[#1D4ED8] text-[#1D4ED8] bg-blue-50/40'
                : 'border-transparent text-slate-600 hover:text-[#0A1633]'
            }`}
          >
            <HelpCircle className="w-3.5 h-3.5" />
            <span>{lang === 'bn' ? 'ডাউট বক্স' : 'Doubt Box'}</span>
            <span className="text-[11px] font-mono-num text-slate-400">
              ({courseDoubts.length})
            </span>
          </button>
        </div>
        {isFullScreen && (
          <button
            type="button"
            onClick={() => setShowFsChatDrawer(false)}
            className="p-2.5 text-slate-500 hover:text-[#0A1633]"
            aria-label="Hide chat panel"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {sideTab === 'chat' ? (
        <>
          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {messages.length === 0 ? (
              <p className="text-xs text-slate-400 text-center mt-8">
                {lang === 'bn'
                  ? 'ক্লাস চ্যাটে প্রশ্ন বা বার্তা লিখুন।'
                  : 'Ask a question or post in live chat.'}
              </p>
            ) : (
              messages.map((m) => (
                <div
                  key={m.id}
                  className={`p-3 rounded-xl text-xs ${
                    m.isQuestion
                      ? 'bg-amber-50 border border-amber-200'
                      : m.senderRole === 'admin'
                        ? 'bg-blue-50 border border-blue-200'
                        : 'bg-[#F4F6FA]'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-bold text-[#0A1633]">
                      {m.userName} {m.senderRole === 'admin' ? '(Teacher)' : ''}
                    </span>
                    {m.isQuestion && (
                      <span className="text-amber-700 font-semibold inline-flex items-center gap-1">
                        <Hand className="w-3 h-3" /> Q
                      </span>
                    )}
                  </div>
                  <p className="text-slate-700">{m.message}</p>
                </div>
              ))
            )}
          </div>

          <form onSubmit={handleSendChat} className="p-3 border-t border-slate-200 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <label className="inline-flex items-center gap-1.5 text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isQuestion}
                  onChange={(e) => setIsQuestion(e.target.checked)}
                />
                {lang === 'bn' ? 'প্রশ্ন হিসেবে চিহ্নিত করুন' : 'Mark as Student Question'}
              </label>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                maxLength={1000}
                value={chatText}
                onChange={(e) => setChatText(e.target.value)}
                placeholder={lang === 'bn' ? 'লাইভ চ্যাটে লিখুন...' : 'Type message...'}
                className="flex-1 px-3 py-2 rounded-lg border border-slate-300 text-xs focus:outline-none focus:border-[#1D4ED8]"
              />
              <button
                type="submit"
                className="px-3.5 py-2 rounded-lg bg-[#1D4ED8] text-white hover:bg-[#1E40AF]"
                aria-label="Send message"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>
          </form>
        </>
      ) : (
        <div className="flex-1 flex flex-col overflow-hidden">
          <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
            {doubtNotice && (
              <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{doubtNotice}</span>
              </div>
            )}
            {courseDoubts.length === 0 ? (
              <p className="text-xs text-slate-400 text-center mt-6">
                {lang === 'bn'
                  ? 'এই কোর্সের কোনো ডাউট এখনো জমা হয়নি।'
                  : 'No doubts submitted for this course yet.'}
              </p>
            ) : (
              courseDoubts.map((d) => (
                <div
                  key={d.id}
                  className="p-3 rounded-xl bg-[#F4F6FA] border border-slate-200 text-xs"
                >
                  <div className="flex items-center justify-between text-[11px] text-slate-500 mb-0.5 gap-2">
                    <span className="font-semibold text-[#0A1633]">{d.userName}</span>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="uppercase font-mono-num">{d.status}</span>
                      {(isAdmin || d.userId === user.uid) && (
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await deleteDoc(doc(db, 'doubts', d.id));
                            } catch (err) {
                              setErrorMsg(err instanceof Error ? err.message : String(err));
                            }
                          }}
                          className="text-red-600 hover:text-red-700"
                          aria-label="Delete doubt"
                          title={lang === 'bn' ? 'ডাউট মুছুন' : 'Delete doubt'}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="font-bold text-[#0A1633]">{d.title}</div>
                  <p className="text-slate-600 mt-1">{d.questionText}</p>
                </div>
              ))
            )}
          </div>

          <form
            onSubmit={handleSubmitClassroomDoubt}
            className="p-3 border-t border-slate-200 space-y-2 text-xs"
          >
            <input
              type="text"
              required
              value={doubtTitle}
              onChange={(e) => setDoubtTitle(e.target.value)}
              placeholder={lang === 'bn' ? 'প্রশ্নের শিরোনাম...' : 'Doubt title...'}
              className="w-full px-3 py-2 rounded-lg border border-slate-300"
            />
            <textarea
              rows={2}
              required
              value={doubtText}
              onChange={(e) => setDoubtText(e.target.value)}
              placeholder={
                lang === 'bn'
                  ? 'আপনার ডাউট বা সমস্যা বিস্তারিত লিখুন...'
                  : 'Describe your doubt in detail...'
              }
              className="w-full px-3 py-2 rounded-lg border border-slate-300"
            />
            <div className="flex items-center justify-between gap-2">
              <label className="cursor-pointer inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#1D4ED8] truncate">
                <Upload className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  {doubtFile ? doubtFile.name : lang === 'bn' ? 'ছবি যোগ করুন' : 'Attach Image'}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => setDoubtFile(e.target.files?.[0] || null)}
                />
              </label>
              <button
                type="submit"
                disabled={doubtSending}
                className="px-4 py-2 rounded-lg bg-[#1D4ED8] text-white font-semibold shrink-0 disabled:opacity-60"
              >
                {doubtSending
                  ? t(lang, 'loading')
                  : lang === 'bn'
                    ? 'ডাউট পাঠান'
                    : 'Submit Doubt'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );

  const presentCount = attendance.filter((a) => a.status === 'present').length;

  return (
    <div className="space-y-4">
      {/* Top Bar (shown in normal mode) */}
      {!isFullScreen && (
        <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl px-5 py-3.5">
          <div className="flex items-center gap-3">
            <button
              onClick={onExit}
              className="p-2 rounded-lg hover:bg-slate-100 text-slate-700"
              aria-label="Leave classroom"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <div className="text-xs text-slate-500 flex flex-wrap items-center gap-1.5">
                <span>{course?.title || 'NEXT STEP'}</span>
                {isAdmin && (
                  <>
                    <span>·</span>
                    <span className="font-mono-num text-[#1D4ED8]">
                      {lang === 'bn' ? `সংযুক্ত: ${connectedStudentsCount}` : `Watching: ${connectedStudentsCount}`}
                    </span>
                  </>
                )}
              </div>
              <h1 className="text-base font-bold text-[#0A1633]">{liveState.title}</h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            {liveState.status === 'live' && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-red-50 text-red-600 font-bold">
                <Radio className="w-3.5 h-3.5" />
                {isAdmin && isRecordingActive ? 'LIVE · REC' : 'LIVE'}
              </span>
            )}

            <span className="inline-flex items-center gap-1.5 text-slate-600 font-mono-num">
              <Users className="w-4 h-4" />
              {presentCount}
            </span>

            <button
              type="button"
              onClick={toggleFullScreen}
              className="px-3.5 py-2 rounded-lg bg-[#0A1633] hover:bg-[#1D4ED8] text-white font-semibold inline-flex items-center gap-1.5 transition-colors"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span>{lang === 'bn' ? 'ফুল স্ক্রিন' : 'Full Screen'}</span>
            </button>

            {isAdmin && liveState.status !== 'live' && (
              <button
                type="button"
                disabled={mediaBusy || savingRecording}
                onClick={handleStartLive}
                className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold inline-flex items-center gap-1.5 disabled:opacity-60"
              >
                <Radio className="w-3.5 h-3.5" />
                <span>
                  {mediaBusy
                    ? t(lang, 'loading')
                    : lang === 'bn'
                      ? 'ক্যামেরা ও লাইভ শুরু করুন'
                      : 'Go Live Now'}
                </span>
              </button>
            )}
            {isAdmin && liveState.status === 'live' && (
              <button
                type="button"
                disabled={savingRecording}
                onClick={handleEndLive}
                className="px-4 py-2 rounded-lg bg-red-700 hover:bg-red-800 text-white font-semibold disabled:opacity-60"
              >
                {savingRecording
                  ? lang === 'bn'
                    ? `সেভ হচ্ছে... ${saveProgress}%`
                    : `Saving... ${saveProgress}%`
                  : t(lang, 'endLive')}
              </button>
            )}
          </div>
        </div>
      )}

      {savingRecording && (
        <div className="p-4 rounded-xl bg-blue-50 border border-blue-200 text-xs text-[#0A1633] space-y-2">
          <div className="flex items-center justify-between font-bold">
            <span>
              {lang === 'bn'
                ? 'লাইভ ক্লাস কোর্সের অধ্যায়ে সেভ করা হচ্ছে...'
                : 'Saving recorded live class to course chapter...'}
            </span>
            <span className="font-mono-num">{saveProgress}%</span>
          </div>
          <div className="w-full h-2 rounded-full bg-blue-100 overflow-hidden">
            <div
              className="h-full bg-[#1D4ED8] transition-all duration-200"
              style={{ width: `${saveProgress}%` }}
            />
          </div>
        </div>
      )}

      {saveNotice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2 font-semibold">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
          <span>{saveNotice}</span>
        </div>
      )}

      {errorMsg && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
          {errorMsg}
        </div>
      )}

      {mediaError && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-3">
          <span>{mediaError}</span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => startAdminMedia(true)}
              className="px-3 py-1.5 rounded-lg bg-amber-700 text-white font-semibold"
            >
              {lang === 'bn' ? 'শুধু মাইক চালু করুন' : 'Use Mic Only'}
            </button>
            {isInsideIframe && (
              <a
                href={window.location.href}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1.5 rounded-lg bg-[#0A1633] text-white font-semibold inline-flex items-center gap-1"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>{lang === 'bn' ? 'নতুন ট্যাবে খুলুন' : 'Open in New Tab'}</span>
              </a>
            )}
          </div>
        </div>
      )}

      {/* Stage + Chat Container (PW-style Fullscreen + Landscape + Side Chat Drawer) */}
      <div
        ref={stageContainerRef}
        className={
          isFullScreen
            ? 'fixed inset-0 z-50 bg-[#070F24] flex flex-col w-screen h-[100dvh] overflow-hidden'
            : 'grid lg:grid-cols-12 gap-4'
        }
      >
        {/* Fullscreen Overlay Header Bar */}
        {isFullScreen && (
          <div className="px-4 py-2.5 bg-[#0A1633] border-b border-white/10 flex items-center justify-between gap-3 text-white shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              {liveState.status === 'live' && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-600 text-[11px] font-bold shrink-0">
                  <Radio className="w-3 h-3" />
                  LIVE
                </span>
              )}
              <span className="text-xs sm:text-sm font-bold truncate">{liveState.title}</span>
            </div>

            <div className="flex items-center gap-2 shrink-0 text-xs">
              {isAdmin && mediaReady && (
                <>
                  <button
                    type="button"
                    onClick={toggleAdminMic}
                    className={`p-1.5 rounded-lg ${micEnabled ? 'bg-emerald-600' : 'bg-red-600'}`}
                    aria-label="Toggle microphone"
                  >
                    {micEnabled ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={toggleAdminCamera}
                    className={`p-1.5 rounded-lg ${camEnabled ? 'bg-emerald-600' : 'bg-red-600'}`}
                    aria-label="Toggle camera"
                  >
                    {camEnabled ? <Video className="w-3.5 h-3.5" /> : <VideoOff className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    type="button"
                    disabled={mediaBusy}
                    onClick={handleFlipCamera}
                    className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25"
                    aria-label="Flip camera"
                  >
                    <SwitchCamera className="w-3.5 h-3.5" />
                  </button>
                  {isAdmin && liveState.status !== 'live' && (
                    <button
                      type="button"
                      disabled={mediaBusy || savingRecording}
                      onClick={handleStartLive}
                      className="px-2.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold"
                    >
                      {lang === 'bn' ? 'লাইভ শুরু করুন' : 'Go Live'}
                    </button>
                  )}
                  {liveState.status === 'live' && (
                    <button
                      type="button"
                      disabled={savingRecording}
                      onClick={handleEndLive}
                      className="px-2.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold"
                    >
                      {t(lang, 'endLive')}
                    </button>
                  )}
                </>
              )}

              <button
                type="button"
                onClick={() => setShowFsChatDrawer((prev) => !prev)}
                className={`px-3 py-1.5 rounded-lg font-semibold inline-flex items-center gap-1.5 transition-colors ${
                  showFsChatDrawer
                    ? 'bg-[#1D4ED8] text-white'
                    : 'bg-white/10 hover:bg-white/20 text-white'
                }`}
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>
                  {showFsChatDrawer
                    ? lang === 'bn'
                      ? 'চ্যাট লুকান'
                      : 'Hide Chat'
                    : lang === 'bn'
                      ? `চ্যাট (${messages.length})`
                      : `Live Chat (${messages.length})`}
                </span>
              </button>

              <button
                type="button"
                onClick={toggleFullScreen}
                className="px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white font-semibold inline-flex items-center gap-1.5 transition-colors"
              >
                <Minimize2 className="w-3.5 h-3.5" />
                <span>{lang === 'bn' ? 'ছোট করুন' : 'Exit Full Screen'}</span>
              </button>
            </div>
          </div>
        )}

        {/* Inner wrapper: flex-col on portrait, flex-row on landscape/desktop */}
        <div
          className={
            isFullScreen
              ? 'flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden'
              : 'contents'
          }
        >
          {/* Native In-App Video Stage */}
          <div
            className={
              isFullScreen
                ? 'flex-1 min-w-0 min-h-0 bg-black relative flex flex-col'
                : 'lg:col-span-8 bg-[#0A1633] rounded-2xl overflow-hidden border border-slate-800 flex flex-col'
            }
          >
            <div
              className={
                isFullScreen
                  ? 'relative flex-1 min-h-0 bg-black flex items-center justify-center'
                  : 'relative aspect-video bg-black flex items-center justify-center'
              }
            >
              {isAdmin ? (
                <>
                  <video
                    ref={adminVideoRef}
                    autoPlay
                    muted
                    playsInline
                    className={`w-full h-full object-contain ${
                      !mediaReady || (!camEnabled && !isScreenSharing)
                        ? 'opacity-0 pointer-events-none absolute inset-0'
                        : ''
                    }`}
                  />

                  {!mediaReady && (
                    <div className="p-6 text-center text-white space-y-4 max-w-md z-10">
                      <Camera className="w-11 h-11 text-blue-400 mx-auto" />
                      <h2 className="text-lg font-bold">
                        {lang === 'bn'
                          ? 'অ্যাডমিন ক্যামেরা ও মাইক স্টুডিও'
                          : 'Teacher Camera & Mic Studio'}
                      </h2>
                      <p className="text-xs text-slate-300">
                        {lang === 'bn'
                          ? 'স্টুডেন্টদের সাথে সরাসরি লাইভ ক্লাস শুরু করতে নিচের লাল বাটনে ক্লিক করুন।'
                          : 'Click Go Live below to turn on your Camera & Mic and start streaming to all students.'}
                      </p>
                      <div className="flex flex-wrap items-center justify-center gap-2.5">
                        {liveState.status !== 'live' ? (
                          <>
                            <button
                              type="button"
                              disabled={mediaBusy}
                              onClick={handleStartLive}
                              className="px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold inline-flex items-center gap-2 disabled:opacity-60"
                            >
                              <Radio className="w-4 h-4" />
                              <span>
                                {mediaBusy
                                  ? t(lang, 'loading')
                                  : lang === 'bn'
                                    ? 'ক্যামেরা চালু ও লাইভ শুরু করুন'
                                    : 'Open Camera & Go Live'}
                              </span>
                            </button>
                            <button
                              type="button"
                              disabled={mediaBusy}
                              onClick={() => startAdminMedia(false)}
                              className="px-4 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-semibold inline-flex items-center gap-2 disabled:opacity-60"
                            >
                              <Camera className="w-4 h-4" />
                              <span>
                                {lang === 'bn' ? 'শুধু ক্যামেরা টেস্ট' : 'Preview Camera'}
                              </span>
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            disabled={mediaBusy}
                            onClick={() => startAdminMedia(false)}
                            className="px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold inline-flex items-center gap-2 disabled:opacity-60"
                          >
                            <Camera className="w-4 h-4" />
                            <span>
                              {mediaBusy
                                ? t(lang, 'loading')
                                : lang === 'bn'
                                  ? 'ক্যামেরা ও মাইক পুনরায় চালু করুন'
                                  : 'Reconnect Camera & Broadcast'}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {mediaReady && !camEnabled && !isScreenSharing && (
                    <div className="p-6 text-center text-white space-y-2 z-10">
                      <VideoOff className="w-10 h-10 text-slate-400 mx-auto" />
                      <div className="text-sm font-bold">
                        {lang === 'bn'
                          ? 'ক্যামেরা বন্ধ আছে · মাইক্রোফোন চালু'
                          : 'Camera Off · Microphone Active'}
                      </div>
                    </div>
                  )}

                  {mediaReady && liveState.status !== 'live' && (
                    <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 flex flex-wrap items-center justify-center gap-2.5 bg-amber-950/90 border border-amber-400/50 text-white px-4 py-2.5 rounded-xl shadow-lg max-w-[92%]">
                      <span className="text-[11px] font-semibold text-amber-200">
                        {lang === 'bn'
                          ? 'প্রিভিউ মোড: স্টুডেন্টরা এখনো দেখছে না'
                          : 'Preview Mode: Students cannot see you yet'}
                      </span>
                      <button
                        type="button"
                        disabled={mediaBusy || savingRecording}
                        onClick={handleStartLive}
                        className="px-3.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0"
                      >
                        <Radio className="w-3.5 h-3.5" />
                        <span>{lang === 'bn' ? 'এখনই লাইভ শুরু করুন' : 'Go Live Now'}</span>
                      </button>
                    </div>
                  )}

                  {mediaReady && (
                    <div className="pointer-events-none absolute top-3 left-3 px-2.5 py-1 rounded bg-black/60 text-[11px] text-white flex items-center gap-2">
                      <Mic className={`w-3.5 h-3.5 ${micEnabled ? 'text-emerald-400' : 'text-red-400'}`} />
                      <div className="w-14 h-1.5 rounded-full bg-white/20 overflow-hidden">
                        <div
                          className="h-full bg-emerald-400 transition-all duration-75"
                          style={{ width: `${micEnabled ? Math.max(8, micLevel) : 0}%` }}
                        />
                      </div>
                    </div>
                  )}
                </>
              ) : liveState.status !== 'live' ? (
                <div className="p-8 text-center text-white space-y-3 max-w-md">
                  <Radio className="w-10 h-10 text-blue-400 mx-auto" />
                  <h2 className="text-lg font-bold">
                    {liveState.status === 'ended'
                      ? lang === 'bn'
                        ? 'লাইভ ক্লাসটি শেষ হয়েছে'
                        : 'Live Class Has Ended'
                      : lang === 'bn'
                        ? 'শিক্ষক লাইভ ক্লাস শুরু করার জন্য অপেক্ষা করা হচ্ছে...'
                        : 'Waiting for Teacher to Start Live Class...'}
                  </h2>
                  <p className="text-xs text-slate-300">
                    {lang === 'bn'
                      ? 'শিক্ষক ক্যামেরা ও মাইক চালু করলেই স্বয়ংক্রিয়ভাবে এখানে ক্লাস দেখা ও শোনা যাবে।'
                      : 'The live video and teacher voice will start automatically here as soon as the teacher goes live.'}
                  </p>
                </div>
              ) : (
                <>
                  <video
                    ref={studentVideoRef}
                    autoPlay
                    playsInline
                    muted={studentMuted}
                    className={`w-full h-full object-contain ${
                      !studentHasStream ? 'opacity-0 pointer-events-none absolute inset-0' : ''
                    }`}
                  />

                  {!studentHasStream && (
                    <div className="p-8 text-center text-white space-y-3 max-w-md z-10">
                      <RefreshCw className="w-9 h-9 text-blue-400 mx-auto animate-spin" />
                      <h2 className="text-base font-bold">
                        {lang === 'bn'
                          ? 'লাইভ ক্লাসে সংযোগ করা হচ্ছে...'
                          : 'Connecting to Teacher Live Stream...'}
                      </h2>
                      <p className="text-xs text-slate-300">
                        {lang === 'bn'
                          ? 'কয়েক সেকেন্ড অপেক্ষা করুন। ভিডিও বা সাউন্ড না এলে নিচের রিফ্রেশ বাটনে ক্লিক করুন।'
                          : 'Please wait a moment while we connect your live stream.'}
                      </p>
                      <button
                        type="button"
                        onClick={() => setReconnectTick((k) => k + 1)}
                        className="px-4 py-2 rounded-lg bg-[#1D4ED8] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>{lang === 'bn' ? 'পুনরায় সংযোগ করুন' : 'Reconnect'}</span>
                      </button>
                    </div>
                  )}

                  {studentHasStream && !studentHasVideoTrack && (
                    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-white gap-2 bg-[#0A1633]/80">
                      <Volume2 className="w-10 h-10 text-blue-400" />
                      <span className="text-sm font-bold">
                        {lang === 'bn'
                          ? 'শিক্ষকের অডিও লাইভ ক্লাস চলছে'
                          : 'Teacher Audio Live Class Active'}
                      </span>
                    </div>
                  )}

                  {studentHasStream && (needsAudioTap || studentMuted) && (
                    <button
                      type="button"
                      onClick={handleTapUnmuteStudent}
                      className="absolute bottom-4 left-1/2 -translate-x-1/2 px-4 py-2.5 rounded-xl bg-[#1D4ED8] hover:bg-[#2563EB] text-white text-xs font-bold shadow-lg inline-flex items-center gap-2 z-20"
                    >
                      <Volume2 className="w-4 h-4" />
                      <span>
                        {lang === 'bn'
                          ? 'শিক্ষকের কথা শুনতে এখানে ট্যাপ করুন'
                          : 'Tap to Hear Teacher Audio'}
                      </span>
                    </button>
                  )}
                </>
              )}

              <div className="pointer-events-none absolute top-3 right-4 px-2.5 py-1 rounded bg-[#0A1633]/65 text-[11px] font-bold font-mono-num text-white/75 select-none">
                NEXT STEP LIVE
              </div>
            </div>

            {!isFullScreen && (
              <div className="px-4 py-3 bg-[#122452] flex flex-wrap items-center justify-between gap-2.5 text-xs text-white">
                {isAdmin ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={toggleAdminMic}
                      className={`px-3 py-1.5 rounded-lg font-semibold inline-flex items-center gap-1.5 transition-colors ${
                        mediaReady && micEnabled
                          ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                          : 'bg-red-600 hover:bg-red-700 text-white'
                      }`}
                    >
                      {mediaReady && micEnabled ? (
                        <Mic className="w-3.5 h-3.5" />
                      ) : (
                        <MicOff className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {!mediaReady
                          ? lang === 'bn'
                            ? 'মাইক চালু'
                            : 'Start Mic'
                          : micEnabled
                            ? lang === 'bn'
                              ? 'মাইক অন'
                              : 'Mic On'
                            : lang === 'bn'
                              ? 'মাইক মিউট'
                              : 'Muted'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={toggleAdminCamera}
                      className={`px-3 py-1.5 rounded-lg font-semibold inline-flex items-center gap-1.5 transition-colors ${
                        mediaReady && camEnabled
                          ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                          : 'bg-slate-700 hover:bg-slate-600 text-white'
                      }`}
                    >
                      {mediaReady && camEnabled ? (
                        <Video className="w-3.5 h-3.5" />
                      ) : (
                        <VideoOff className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {!mediaReady
                          ? lang === 'bn'
                            ? 'ক্যামেরা চালু'
                            : 'Start Camera'
                          : camEnabled
                            ? lang === 'bn'
                              ? 'ক্যামেরা অন'
                              : 'Cam On'
                            : lang === 'bn'
                              ? 'ক্যামেরা অফ'
                              : 'Cam Off'}
                      </span>
                    </button>

                    {mediaReady && (
                      <button
                        type="button"
                        disabled={mediaBusy}
                        onClick={handleFlipCamera}
                        className="px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white font-semibold inline-flex items-center gap-1.5"
                      >
                        <SwitchCamera className="w-3.5 h-3.5" />
                        <span>{lang === 'bn' ? 'ক্যামেরা ঘোরান' : 'Flip Cam'}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={handleToggleScreenShare}
                      className={`px-3 py-1.5 rounded-lg font-semibold inline-flex items-center gap-1.5 ${
                        isScreenSharing
                          ? 'bg-amber-500 text-white'
                          : 'bg-white/15 hover:bg-white/25 text-white'
                      }`}
                    >
                      <MonitorUp className="w-3.5 h-3.5" />
                      <span>
                        {isScreenSharing
                          ? lang === 'bn'
                            ? 'শেয়ার বন্ধ'
                            : 'Stop Share'
                          : lang === 'bn'
                            ? 'স্ক্রিন শেয়ার'
                            : 'Share Screen'}
                      </span>
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2.5 text-blue-100">
                    <span className="inline-flex items-center gap-1.5">
                      <Lock className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                      <span>
                        {lang === 'bn'
                          ? 'শুধুমাত্র দেখা ও শোনার মোড · মাইক ও ক্যামেরা বন্ধ'
                          : 'Watch & Listen Mode · Mic & Camera Disabled'}
                      </span>
                    </span>
                    {liveState.status === 'live' && (
                      <>
                        <button
                          type="button"
                          onClick={toggleStudentMute}
                          className="px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-white font-semibold inline-flex items-center gap-1"
                        >
                          {studentMuted ? (
                            <VolumeX className="w-3.5 h-3.5 text-red-300" />
                          ) : (
                            <Volume2 className="w-3.5 h-3.5 text-emerald-300" />
                          )}
                          <span>
                            {studentMuted
                              ? lang === 'bn'
                                ? 'সাউন্ড চালু'
                                : 'Unmute'
                              : lang === 'bn'
                                ? 'সাউন্ড বন্ধ'
                                : 'Mute'}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setReconnectTick((k) => k + 1)}
                          className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white font-semibold inline-flex items-center gap-1"
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>
                            {studentConnState === 'connected'
                              ? lang === 'bn'
                                ? 'সংযুক্ত'
                                : 'Connected'
                              : lang === 'bn'
                                ? 'রিফ্রেশ'
                                : 'Reconnect'}
                          </span>
                        </button>
                      </>
                    )}
                  </div>
                )}

                <button
                  type="button"
                  onClick={toggleFullScreen}
                  className="px-3 py-1.5 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] text-white font-semibold inline-flex items-center gap-1.5 shrink-0 transition-colors"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                  <span>{lang === 'bn' ? 'ফুল স্ক্রিন মোড' : 'Expand Full Screen'}</span>
                </button>
              </div>
            )}
          </div>

          {/* Live Chat & Doubt Box Panel */}
          {(!isFullScreen || showFsChatDrawer) && chatAndDoubtPanel}
        </div>
      </div>
    </div>
  );
}
