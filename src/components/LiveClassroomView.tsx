import React, { useEffect, useMemo, useState } from 'react';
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
import {
  ArrowLeft,
  CheckCircle2,
  Hand,
  HelpCircle,
  Lock,
  MessageSquare,
  Mic,
  Radio,
  Send,
  ShieldCheck,
  Upload,
  Users,
  Video,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase/client';
import { t } from '../i18n/translations';
import {
  ADMIN_EMAIL,
  type AttendanceRecord,
  type Course,
  type Doubt,
  type Language,
  type LiveChatMessage,
  type LiveClass,
  type UserProfile,
} from '../types/lms';
import { disableProtectedScreen, enableProtectedScreen } from '../utils/capacitorSecurity';
import { uploadMediaWithProgress } from '../utils/mediaUpload';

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
  const [courseDoubts, setCourseDoubts] = useState<Doubt[]>([]);
  const [sideTab, setSideTab] = useState<'chat' | 'doubt'>('chat');

  // Chat inputs
  const [chatText, setChatText] = useState('');
  const [isQuestion, setIsQuestion] = useState(false);

  // Doubt box inputs inside live classroom
  const [doubtTitle, setDoubtTitle] = useState('');
  const [doubtText, setDoubtText] = useState('');
  const [doubtFile, setDoubtFile] = useState<File | null>(null);
  const [doubtSending, setDoubtSending] = useState(false);
  const [doubtNotice, setDoubtNotice] = useState('');

  // Admin room name override before starting live
  const [customRoomInput, setCustomRoomInput] = useState(liveClass.roomName || '');
  const [errorMsg, setErrorMsg] = useState('');

  const canAccess = isAdmin || isEnrolled || Boolean(course?.isFree);

  useEffect(() => {
    enableProtectedScreen();
    return () => {
      disableProtectedScreen();
    };
  }, []);

  // Real-time Firestore listener for live class status & room name
  useEffect(() => {
    const unsub = onSnapshot(
      doc(db, 'live_classes', liveClass.id),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as LiveClass;
          setLiveState(data);
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `live_classes/${liveClass.id}`),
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
      (err) => handleFirestoreError(err, OperationType.LIST, 'live_chat'),
    );
    return unsub;
  }, [liveClass.id, canAccess]);

  // Real-time doubt box listener (Admin sees all course doubts; student sees own doubts for this course)
  useEffect(() => {
    if (!canAccess) return;
    const q = isAdmin
      ? query(collection(db, 'doubts'), where('courseId', '==', liveClass.courseId), limit(50))
      : query(collection(db, 'doubts'), where('userId', '==', user.uid), limit(50));
    const unsub = onSnapshot(q, (snap) => {
      const items = snap.docs
        .map((d) => d.data() as Doubt)
        .filter((d) => d.courseId === liveClass.courseId);
      setCourseDoubts(items);
    });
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

  const sanitizedRoomName = useMemo(() => {
    const raw = (liveState.roomName || liveClass.roomName || `NextStep_${liveClass.id}`)
      .trim()
      .replace(/[^a-zA-Z0-9_-]/g, '');
    return raw || `NextStep_${liveClass.id}`;
  }, [liveState.roomName, liveClass.roomName, liveClass.id]);

  // Build strict role-based Jitsi Meet embed URL
  // Admin: Mic + Camera + Screen Share enabled
  // Student: Watch & Listen ONLY — Mic, Camera, and Screen Share completely disabled
  const jitsiEmbedUrl = useMemo(() => {
    const displayLabel = isAdmin ? `${user.displayName} (Teacher)` : user.displayName;
    const adminToolbar = [
      'microphone',
      'camera',
      'desktop',
      'fullscreen',
      'fodeviceselection',
      'settings',
      'tileview',
    ];
    const studentToolbar = ['fullscreen', 'tileview'];

    const params: string[] = [
      `userInfo.displayName=${encodeURIComponent(JSON.stringify(displayLabel))}`,
      'config.prejoinPageEnabled=false',
      'config.disableDeepLinking=true',
      'config.disableInviteFunctions=true',
      'config.disableThirdPartyRequests=true',
      'config.startSilent=false',
      'interfaceConfig.SHOW_JITSI_WATERMARK=false',
      'interfaceConfig.SHOW_WATERMARK_FOR_GUESTS=false',
      'interfaceConfig.SHOW_BRAND_WATERMARK=false',
      'interfaceConfig.SHOW_POWERED_BY=false',
      'interfaceConfig.MOBILE_APP_PROMO=false',
    ];

    if (isAdmin) {
      params.push(
        'config.startWithAudioMuted=false',
        'config.startWithVideoMuted=false',
        'config.disableInitialGUM=false',
        `config.toolbarButtons=${encodeURIComponent(JSON.stringify(adminToolbar))}`,
        `interfaceConfig.TOOLBAR_BUTTONS=${encodeURIComponent(JSON.stringify(adminToolbar))}`,
      );
    } else {
      params.push(
        'config.startWithAudioMuted=true',
        'config.startWithVideoMuted=true',
        'config.disableInitialGUM=true',
        'config.disableShortcuts=true',
        `config.toolbarButtons=${encodeURIComponent(JSON.stringify(studentToolbar))}`,
        `interfaceConfig.TOOLBAR_BUTTONS=${encodeURIComponent(JSON.stringify(studentToolbar))}`,
      );
    }

    return `https://meet.jit.si/${encodeURIComponent(sanitizedRoomName)}#${params.join('&')}`;
  }, [sanitizedRoomName, isAdmin, user.displayName]);

  const handleStartLive = async () => {
    if (!isAdmin) return;
    setErrorMsg('');
    try {
      const cleanedRoom =
        customRoomInput.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120) || sanitizedRoomName;

      await updateDoc(doc(db, 'live_classes', liveClass.id), {
        status: 'live',
        roomName: cleanedRoom,
        startedAt: new Date().toISOString(),
        updatedAt: serverTimestamp(),
      });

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
    setErrorMsg('');
    try {
      await updateDoc(doc(db, 'live_classes', liveClass.id), {
        status: 'ended',
        endedAt: new Date().toISOString(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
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

  const handleSubmitClassroomDoubt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!doubtTitle.trim() || !doubtText.trim()) return;
    setDoubtSending(true);
    setDoubtNotice('');
    try {
      let imageUrl = '';
      if (doubtFile) {
        const up = await uploadMediaWithProgress(
          doubtFile,
          'image',
          liveClass.courseId,
          liveClass.chapterId,
          false,
          () => {},
        );
        imageUrl = up.storagePath;
      }

      const id = `dbt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      await setDoc(doc(db, 'doubts', id), {
        id,
        userId: user.uid,
        userName: user.displayName,
        courseId: liveClass.courseId,
        chapterId: liveClass.chapterId,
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
            <div className="text-xs text-slate-500 flex flex-wrap items-center gap-1.5">
              <span>{course?.title || 'NEXT STEP'}</span>
              <span>·</span>
              <span className="font-mono-num">Room: {sanitizedRoomName}</span>
            </div>
            <h1 className="text-base font-bold text-[#0A1633]">{liveState.title}</h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          {liveState.status === 'live' && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-red-50 text-red-600 font-bold">
              <Radio className="w-3.5 h-3.5" />
              LIVE
            </span>
          )}

          <span className="inline-flex items-center gap-1.5 text-slate-600 font-mono-num">
            <Users className="w-4 h-4" />
            {attendance.filter((a) => a.status === 'present').length}
          </span>

          {isAdmin && liveState.status !== 'live' && (
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={customRoomInput}
                onChange={(e) => setCustomRoomInput(e.target.value)}
                placeholder="Room Name"
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-mono-num w-44"
              />
              <button
                onClick={handleStartLive}
                className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold"
              >
                {t(lang, 'startLive')}
              </button>
            </div>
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
        {/* Inbuilt Jitsi Meet Video Stage */}
        <div className="lg:col-span-8 bg-[#0A1633] rounded-2xl overflow-hidden border border-slate-800 flex flex-col">
          <div className="relative aspect-video bg-black flex items-center justify-center">
            {!isAdmin && liveState.status !== 'live' ? (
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
                    ? 'ক্লাস শুরু হলে স্বয়ংক্রিয়ভাবে এখানে ভিডিও ও অডিও চালু হয়ে যাবে।'
                    : 'The live classroom video and audio will appear automatically here as soon as the teacher starts.'}
                </p>
              </div>
            ) : (
              <>
                <iframe
                  key={`${sanitizedRoomName}_${isAdmin ? 'admin' : 'student'}`}
                  title={`NEXT STEP Live Classroom - ${liveState.title}`}
                  src={jitsiEmbedUrl}
                  allow={
                    isAdmin
                      ? 'camera; microphone; display-capture; autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture'
                      : 'autoplay; encrypted-media; fullscreen; picture-in-picture'
                  }
                  allowFullScreen
                  className="w-full h-full border-0"
                />
                <div className="pointer-events-none absolute top-3 right-4 px-2.5 py-1 rounded bg-[#0A1633]/65 text-[11px] font-bold font-mono-num text-white/75 select-none">
                  NEXT STEP LIVE
                </div>
              </>
            )}
          </div>

          <div className="px-5 py-3 bg-[#122452] flex flex-wrap items-center justify-between gap-3 text-xs text-white">
            {isAdmin ? (
              <div className="flex flex-wrap items-center gap-3">
                <span className="inline-flex items-center gap-1.5 text-emerald-300 font-semibold">
                  <Mic className="w-3.5 h-3.5" />
                  <Video className="w-3.5 h-3.5" />
                  {lang === 'bn'
                    ? 'অ্যাডমিন কন্ট্রোল: মাইক, ক্যামেরা ও স্ক্রিন শেয়ার সক্রিয়'
                    : 'Admin Controls: Mic, Camera & Screen Share enabled inside room'}
                </span>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2 text-blue-100">
                <Lock className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                <span>
                  {lang === 'bn'
                    ? 'শুধুমাত্র দেখা ও শোনার মোড · শিক্ষার্থীদের জন্য মাইক ও ক্যামেরা বন্ধ। প্রশ্ন করতে পাশের লাইভ চ্যাট বা ডাউট বক্স ব্যবহার করুন।'
                    : 'Watch & Listen Mode · Mic and Camera are disabled for students. Use Live Chat or Doubt Box to ask questions.'}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Live Chat & Doubt Box Panel */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl flex flex-col h-[540px]">
          <div className="grid grid-cols-2 border-b border-slate-200">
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
              <span className="text-[11px] font-mono-num text-slate-400">({courseDoubts.length})</span>
            </button>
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
                    <div key={d.id} className="p-3 rounded-xl bg-[#F4F6FA] border border-slate-200 text-xs">
                      <div className="flex items-center justify-between text-[11px] text-slate-500 mb-0.5">
                        <span className="font-semibold text-[#0A1633]">{d.userName}</span>
                        <span className="uppercase font-mono-num">{d.status}</span>
                      </div>
                      <div className="font-bold text-[#0A1633]">{d.title}</div>
                      <p className="text-slate-600 mt-1">{d.questionText}</p>
                    </div>
                  ))
                )}
              </div>

              <form onSubmit={handleSubmitClassroomDoubt} className="p-3 border-t border-slate-200 space-y-2 text-xs">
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
      </div>
    </div>
  );
}
