import React, { useEffect, useRef, useState } from 'react';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { Room, RoomEvent } from 'livekit-client';
import {
  ArrowLeft,
  CircleDot,
  Hand,
  Mic,
  MicOff,
  MonitorUp,
  Send,
  ShieldCheck,
  Users,
  Video,
  VideoOff,
} from 'lucide-react';
import { apiFetch, db, handleFirestoreError, OperationType } from '../firebase/client';
import { t } from '../i18n/translations';
import {
  ADMIN_EMAIL,
  type AttendanceRecord,
  type Course,
  type Language,
  type LiveChatMessage,
  type LiveClass,
  type UserProfile,
} from '../types/lms';
import { disableProtectedScreen, enableProtectedScreen } from '../utils/capacitorSecurity';

interface LiveClassroomViewProps {
  liveClass: LiveClass;
  course: Course | undefined;
  user: UserProfile;
  isEnrolled: boolean;
  lang: Language;
  onExit: () => void;
}

export function LiveClassroomView({
  liveClass,
  course,
  user,
  isEnrolled,
  lang,
  onExit,
}: LiveClassroomViewProps) {
  const isAdmin =
    user.role === 'admin' && user.email === ADMIN_EMAIL && user.emailVerified;
  const [liveState, setLiveState] = useState<LiveClass>(liveClass);
  const [messages, setMessages] = useState<LiveChatMessage[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [chatText, setChatText] = useState('');
  const [isQuestion, setIsQuestion] = useState(false);
  const [micOn, setMicOn] = useState(false);
  const [camOn, setCamOn] = useState(false);
  const [screenOn, setScreenOn] = useState(false);
  const [hostMutedAll, setHostMutedAll] = useState(false);
  const [connectionMode, setConnectionMode] = useState<string>('connecting');
  const [errorMsg, setErrorMsg] = useState('');
  const [activeRecordingId, setActiveRecordingId] = useState<string>('');
  const [activeEgressId, setActiveEgressId] = useState<string>(liveClass.egressId || '');
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const roomRef = useRef<Room | null>(null);
  const startTimeRef = useRef<number>(Date.now());
  const chunkQueueRef = useRef<Promise<void>>(Promise.resolve());

  const canAccess = isAdmin || isEnrolled || Boolean(course?.isFree);

  useEffect(() => {
    enableProtectedScreen();
    return () => {
      disableProtectedScreen();
    };
  }, []);

  // Listen to live class doc updates
  useEffect(() => {
    const unsub = onSnapshot(
      doc(db, 'live_classes', liveClass.id),
      (snap) => {
        if (snap.exists()) {
          setLiveState(snap.data() as LiveClass);
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `live_classes/${liveClass.id}`),
    );
    return unsub;
  }, [liveClass.id]);

  // Listen to live chat & questions
  useEffect(() => {
    if (!canAccess) return;
    const toMillis = (ts: unknown): number => {
      if (ts && typeof ts === 'object' && 'toMillis' in ts && typeof (ts as { toMillis: () => number }).toMillis === 'function') {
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
      (err) => handleFirestoreError(err, OperationType.LIST, 'live_chat'),
    );
    return unsub;
  }, [liveClass.id, canAccess]);

  // Listen to attendance (Admin sees full list, Student logs own presence)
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
        userName: user.displayName,
        userEmail: user.email,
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
  }, [liveClass.id, liveClass.courseId, user.uid, user.displayName, user.email, isAdmin, canAccess]);

  // Connect LiveKit token + SSE signaling
  useEffect(() => {
    if (!canAccess) return;
    let active = true;
    const evtSource = new EventSource(`/api/live/events/${encodeURIComponent(liveClass.id)}`);
    evtSource.addEventListener('mute_all', (ev) => {
      try {
        const data = JSON.parse((ev as MessageEvent).data) as { muted: boolean };
        setHostMutedAll(data.muted);
        if (data.muted && !isAdmin) {
          setMicOn(false);
          mediaStreamRef.current?.getAudioTracks().forEach((tr) => {
            tr.enabled = false;
          });
        }
      } catch {}
    });

    (async () => {
      try {
        const resp = await apiFetch('/api/livekit/token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            roomName: liveClass.roomName,
            courseId: liveClass.courseId,
            courseIsFree: Boolean(course?.isFree),
            participantName: user.displayName,
          }),
        });
        const data = await resp.json();
        if (!resp.ok) throw new Error(data.error || 'Failed to join live room.');
        if (!active) return;

        if (data.mode === 'livekit-cloud' && data.livekitUrl && data.token) {
          const room = new Room();
          room.on(RoomEvent.Disconnected, () => setConnectionMode('disconnected'));
          await room.connect(data.livekitUrl, data.token);
          roomRef.current = room;
          setConnectionMode('livekit-cloud');
        } else {
          setConnectionMode('in-app-webrtc-relay');
        }
      } catch (err) {
        if (active) setErrorMsg(err instanceof Error ? err.message : String(err));
      }
    })();

    return () => {
      active = false;
      evtSource.close();
      roomRef.current?.disconnect();
      mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, [liveClass.id, liveClass.roomName, liveClass.courseId, course?.isFree, user.displayName, isAdmin, canAccess]);

  // Recording duration ticker
  useEffect(() => {
    if (liveState.recordingStatus !== 'recording') return;
    const timer = window.setInterval(() => {
      setElapsedSeconds(Math.floor((Date.now() - startTimeRef.current) / 1000));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [liveState.recordingStatus]);

  // Draw clean classroom fallback canvas when camera is off so automatic recording always captures valid video frames
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    let raf = 0;
    const draw = () => {
      ctx.fillStyle = '#0A1633';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#1D4ED8';
      ctx.fillRect(0, 0, canvas.width, 6);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 28px sans-serif';
      ctx.fillText('NEXT STEP — Live Classroom', 48, 86);
      ctx.fillStyle = '#93C5FD';
      ctx.font = '20px sans-serif';
      ctx.fillText(liveState.title, 48, 128);
      ctx.fillStyle = '#CBD5E1';
      ctx.font = '16px monospace';
      ctx.fillText(`Instructor: ${liveState.teacherName || user.displayName}`, 48, 168);
      ctx.fillText(`Session Time: ${new Date().toLocaleTimeString()}`, 48, 198);
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [liveState.title, liveState.teacherName, user.displayName]);

  const toggleMedia = async (wantVideo: boolean, wantAudio: boolean) => {
    if (!isAdmin && hostMutedAll && wantAudio) {
      setErrorMsg(lang === 'bn' ? 'হোস্ট মাইক্রোফোন মিউট করে রেখেছেন।' : 'Host has muted participant microphones.');
      return;
    }
    try {
      mediaStreamRef.current?.getTracks().forEach((tr) => tr.stop());
      if (!wantVideo && !wantAudio) {
        mediaStreamRef.current = null;
        if (localVideoRef.current) localVideoRef.current.srcObject = null;
        setCamOn(false);
        setMicOn(false);
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({ video: wantVideo, audio: wantAudio });
      mediaStreamRef.current = stream;
      if (localVideoRef.current) localVideoRef.current.srcObject = stream;
      setCamOn(wantVideo);
      setMicOn(wantAudio);
    } catch {
      setErrorMsg(
        lang === 'bn'
          ? 'ক্যামেরা বা মাইক্রোফোন অনুমতি পাওয়া যায়নি।'
          : 'Camera or microphone permission was denied.',
      );
    }
  };

  const toggleScreenShare = async () => {
    if (!isAdmin) return;
    try {
      if (screenOn) {
        mediaStreamRef.current?.getTracks().forEach((tr) => tr.stop());
        if (localVideoRef.current) localVideoRef.current.srcObject = null;
        setScreenOn(false);
        await updateDoc(doc(db, 'live_classes', liveClass.id), {
          isScreenSharing: false,
          updatedAt: serverTimestamp(),
        });
        return;
      }
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
      mediaStreamRef.current = stream;
      if (localVideoRef.current) localVideoRef.current.srcObject = stream;
      setScreenOn(true);
      await updateDoc(doc(db, 'live_classes', liveClass.id), {
        isScreenSharing: true,
        updatedAt: serverTimestamp(),
      });
    } catch {
      setErrorMsg(lang === 'bn' ? 'স্ক্রিন শেয়ার বাতিল করা হয়েছে।' : 'Screen sharing cancelled.');
    }
  };

  const handleStartLive = async () => {
    if (!isAdmin) return;
    setErrorMsg('');
    try {
      const resp = await apiFetch('/api/livekit/start-live', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          liveClassId: liveClass.id,
          roomName: liveClass.roomName,
          courseId: liveClass.courseId,
          chapterId: liveClass.chapterId,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Failed to start live class.');

      const recId = data.recordingId as string;
      const egId = data.egressId as string;
      setActiveRecordingId(recId);
      setActiveEgressId(egId);
      startTimeRef.current = Date.now();

      // Update live_classes doc + create Firestore recording doc in 'recording' state
      await updateDoc(doc(db, 'live_classes', liveClass.id), {
        status: 'live',
        egressId: egId,
        recordingStatus: 'recording',
        startedAt: new Date().toISOString(),
        updatedAt: serverTimestamp(),
      });

      await setDoc(doc(db, 'recordings', recId), {
        id: recId,
        liveClassId: liveClass.id,
        courseId: liveClass.courseId,
        chapterId: liveClass.chapterId,
        title: liveClass.title,
        titleBn: liveClass.titleBn || liveClass.title,
        status: 'recording',
        isPublished: false,
        egressId: egId,
        createdBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      // Notify students that Live Class Started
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

      // Start automatic client->server MediaRecorder egress stream
      const captureStream =
        mediaStreamRef.current && mediaStreamRef.current.getVideoTracks().length > 0
          ? mediaStreamRef.current
          : canvasRef.current?.captureStream(15);

      if (captureStream && typeof MediaRecorder !== 'undefined') {
        const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus')
          ? 'video/webm;codecs=vp8,opus'
          : 'video/webm';
        const recorder = new MediaRecorder(captureStream, { mimeType });
        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) {
            chunkQueueRef.current = chunkQueueRef.current.then(async () => {
              await apiFetch(`/api/livekit/egress-chunk/${recId}`, {
                method: 'POST',
                headers: { 'Content-Type': 'video/webm' },
                body: ev.data,
              });
            });
          }
        };
        recorder.start(1500);
        recorderRef.current = recorder;
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  };

  const handleEndLive = async () => {
    if (!isAdmin) return;
    setErrorMsg('');
    try {
      const recId = activeRecordingId || `rec_${liveClass.id}`;
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        await new Promise<void>((resolve) => {
          const rec = recorderRef.current!;
          rec.onstop = () => resolve();
          rec.stop();
        });
      }
      await chunkQueueRef.current;

      await updateDoc(doc(db, 'live_classes', liveClass.id), {
        status: 'ended',
        recordingStatus: 'processing',
        endedAt: new Date().toISOString(),
        updatedAt: serverTimestamp(),
      });

      if (activeRecordingId) {
        await updateDoc(doc(db, 'recordings', recId), {
          status: 'processing',
          updatedAt: serverTimestamp(),
        });
      }

      const durationSeconds = Math.max(1, Math.floor((Date.now() - startTimeRef.current) / 1000));
      const resp = await apiFetch('/api/livekit/end-live', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          liveClassId: liveClass.id,
          recordingId: recId,
          egressId: activeEgressId,
          courseId: liveClass.courseId,
          chapterId: liveClass.chapterId,
          title: liveClass.title,
          durationSeconds,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Failed to finalize recording.');

      await updateDoc(doc(db, 'live_classes', liveClass.id), {
        recordingStatus: data.status,
        updatedAt: serverTimestamp(),
      });

      if (activeRecordingId) {
        await updateDoc(doc(db, 'recordings', recId), {
          status: data.status,
          storagePath: data.storagePath || '',
          fileSizeBytes: data.fileSizeBytes || 0,
          durationSeconds: data.durationSeconds || durationSeconds,
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  };

  const handleHostMuteAll = async () => {
    if (!isAdmin) return;
    const nextMuted = !hostMutedAll;
    setHostMutedAll(nextMuted);
    await apiFetch(`/api/live/signal/${liveClass.id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event: 'mute_all', payload: { muted: nextMuted } }),
    });
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatText.trim()) return;
    const msgId = `lcmsg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    try {
      await setDoc(doc(db, 'live_chat', msgId), {
        id: msgId,
        liveClassId: liveClass.id,
        userId: user.uid,
        userName: user.displayName,
        senderRole: isAdmin ? 'admin' : 'student',
        isQuestion,
        message: chatText.trim().slice(0, 1000),
        createdAt: serverTimestamp(),
      });
      setChatText('');
      setIsQuestion(false);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `live_chat/${msgId}`);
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

  return (
    <div className="space-y-4">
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
            <div className="text-xs text-slate-500">
              {course?.title || 'NEXT STEP'} · {connectionMode}
            </div>
            <h1 className="text-base font-bold text-[#0A1633]">{liveState.title}</h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          {liveState.recordingStatus === 'recording' && (
            <span className="inline-flex items-center gap-1.5 font-semibold text-red-600 font-mono-num">
              <CircleDot className="w-4 h-4" />
              REC {Math.floor(elapsedSeconds / 60)}:{String(elapsedSeconds % 60).padStart(2, '0')}
            </span>
          )}
          {liveState.recordingStatus === 'processing' && (
            <span className="font-semibold text-amber-700">{t(lang, 'recordingProcessing')}</span>
          )}
          <span className="inline-flex items-center gap-1.5 text-slate-600 font-mono-num">
            <Users className="w-4 h-4" />
            {attendance.filter((a) => a.status === 'present').length}
          </span>

          {isAdmin && liveState.status !== 'live' && (
            <button
              onClick={handleStartLive}
              className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold"
            >
              {t(lang, 'startLive')}
            </button>
          )}
          {isAdmin && liveState.status === 'live' && (
            <button
              onClick={handleEndLive}
              className="px-4 py-2 rounded-lg bg-[#0A1633] hover:bg-slate-800 text-white font-semibold"
            >
              {t(lang, 'endLive')}
            </button>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
          {errorMsg}
        </div>
      )}

      <div className="grid lg:grid-cols-12 gap-4">
        {/* Video & Classroom Controls Stage */}
        <div className="lg:col-span-8 bg-[#0A1633] rounded-2xl overflow-hidden border border-slate-800 flex flex-col">
          <div className="relative aspect-video bg-black flex items-center justify-center">
            <video
              ref={localVideoRef}
              autoPlay
              muted
              playsInline
              className={`w-full h-full object-contain ${camOn || screenOn ? 'block' : 'hidden'}`}
            />
            <canvas
              ref={canvasRef}
              width={960}
              height={540}
              className={`w-full h-full object-contain ${camOn || screenOn ? 'hidden' : 'block'}`}
            />
            <div className="absolute bottom-3 left-4 text-xs text-white/80 font-mono-num">
              {liveState.status === 'live' ? 'LIVE CLASSROOM ACTIVE' : 'WAITING FOR HOST'}
            </div>
          </div>

          <div className="px-5 py-3.5 bg-[#122452] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                onClick={() => toggleMedia(camOn, !micOn)}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 ${
                  micOn ? 'bg-[#1D4ED8] text-white' : 'bg-white/10 text-white hover:bg-white/20'
                }`}
              >
                {micOn ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
                {micOn ? 'Mic On' : 'Mic Off'}
              </button>
              <button
                onClick={() => toggleMedia(!camOn, micOn)}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 ${
                  camOn ? 'bg-[#1D4ED8] text-white' : 'bg-white/10 text-white hover:bg-white/20'
                }`}
              >
                {camOn ? <Video className="w-4 h-4" /> : <VideoOff className="w-4 h-4" />}
                {camOn ? 'Camera On' : 'Camera Off'}
              </button>
              {isAdmin && (
                <button
                  onClick={toggleScreenShare}
                  className={`px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 ${
                    screenOn ? 'bg-emerald-600 text-white' : 'bg-white/10 text-white hover:bg-white/20'
                  }`}
                >
                  <MonitorUp className="w-4 h-4" />
                  {screenOn ? 'Stop Share' : 'Share Screen'}
                </button>
              )}
            </div>

            {isAdmin && (
              <button
                onClick={handleHostMuteAll}
                className="px-3.5 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-semibold"
              >
                {hostMutedAll ? 'Unmute Students' : 'Mute All Students'}
              </button>
            )}
          </div>
        </div>

        {/* Live Chat & Student Questions Panel */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl flex flex-col h-[520px]">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#0A1633]">
              {lang === 'bn' ? 'লাইভ চ্যাট ও প্রশ্ন' : 'Live Chat & Q&A'}
            </h2>
            <span className="text-xs text-slate-500 font-mono-num">{messages.length}</span>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {messages.length === 0 ? (
              <p className="text-xs text-slate-400 text-center mt-8">
                {lang === 'bn' ? 'ক্লাস চ্যাটে প্রশ্ন বা বার্তা লিখুন।' : 'Ask a question or post in live chat.'}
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
                placeholder={lang === 'bn' ? 'বার্তা লিখুন...' : 'Type message...'}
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
        </div>
      </div>
    </div>
  );
}
