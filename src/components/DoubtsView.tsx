import React, { useEffect, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { CheckCircle2, ImagePlus, MessageSquare, Send, Trash2 } from 'lucide-react';
import { db } from '../firebase/client';
import { uploadMediaWithProgress } from '../utils/mediaUpload';
import { t } from '../i18n/translations';
import {
  ADMIN_EMAIL,
  type Chapter,
  type Course,
  type Doubt,
  type DoubtReply,
  type Language,
  type UserProfile,
} from '../types/lms';

interface DoubtsViewProps {
  user: UserProfile;
  lang: Language;
  courses: Course[];
  chapters: Chapter[];
  doubts: Doubt[];
}

export function DoubtsView({ user, lang, courses, chapters, doubts }: DoubtsViewProps) {
  const [courseId, setCourseId] = useState(courses[0]?.id || '');
  const [chapterId, setChapterId] = useState('');
  const [title, setTitle] = useState('');
  const [questionText, setQuestionText] = useState('');
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [uploadPct, setUploadPct] = useState(0);
  const [selectedDoubt, setSelectedDoubt] = useState<Doubt | null>(null);
  const [replies, setReplies] = useState<DoubtReply[]>([]);
  const [replyText, setReplyText] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [sendingReply, setSendingReply] = useState(false);

  const isAdmin = user.role === 'admin' && user.email === ADMIN_EMAIL && user.emailVerified;
  const courseChapters = chapters.filter((c) => c.courseId === courseId);

  useEffect(() => {
    if (!courseId && courses[0]?.id) setCourseId(courses[0].id);
  }, [courses, courseId]);

  useEffect(() => {
    if (courseChapters.length > 0 && !courseChapters.some((c) => c.id === chapterId)) {
      setChapterId(courseChapters[0].id);
    }
  }, [courseId, courseChapters, chapterId]);

  const toMillis = (ts: unknown): number => {
    if (ts && typeof ts === 'object' && 'toMillis' in ts && typeof (ts as { toMillis: () => number }).toMillis === 'function') {
      return (ts as { toMillis: () => number }).toMillis();
    }
    return 0;
  };

  useEffect(() => {
    if (!selectedDoubt) {
      setReplies([]);
      return;
    }
    const q = query(
      collection(db, 'doubt_replies'),
      where('ownerId', '==', user.uid),
      where('doubtId', '==', selectedDoubt.id),
      limit(50),
    );
    const unsub = onSnapshot(
      q,
      (snap) =>
        setReplies(
          snap.docs
            .map((d) => d.data() as DoubtReply)
            .sort((a, b) => toMillis(a.createdAt) - toMillis(b.createdAt)),
        ),
      (err) => {
        console.warn('[DoubtsView] replies listener failed:', err);
        setErrorMsg(
          lang === 'bn'
            ? 'উত্তরগুলো লোড করা যায়নি। দয়া করে পুনরায় চেষ্টা করুন।'
            : 'Unable to load replies right now. Please try again.',
        );
      },
    );
    return unsub;
  }, [selectedDoubt, user.uid]);

  const uploadImage = async (file: File): Promise<string> => {
    const data = await uploadMediaWithProgress(
      file,
      'image',
      courseId || 'general',
      chapterId || 'general',
      false,
      setUploadPct,
    );
    return data.storagePath;
  };

  const handleSubmitDoubt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!courseId) {
      setErrorMsg(
        lang === 'bn'
          ? 'প্রথমে অন্তত একটি কোর্স তৈরি/প্রকাশিত থাকতে হবে।'
          : 'Please wait until a course is published before submitting a course doubt.',
      );
      return;
    }
    const effectiveChapterId = chapterId || courseChapters[0]?.id || 'general';
    const safeUserName =
      (user.displayName || user.email?.split('@')[0] || 'Student').trim().slice(0, 120) || 'Student';
    setSubmitting(true);
    setUploadPct(0);
    setErrorMsg('');
    try {
      let imageUrl = '';
      if (imageFile) {
        imageUrl = await uploadImage(imageFile);
      }
      const doubtId = `dbt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      await setDoc(doc(db, 'doubts', doubtId), {
        id: doubtId,
        userId: user.uid,
        userName: safeUserName,
        courseId,
        chapterId: effectiveChapterId,
        title: title.trim().slice(0, 180),
        questionText: questionText.trim().slice(0, 3000),
        ...(imageUrl ? { imageUrl } : {}),
        status: 'open',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setTitle('');
      setQuestionText('');
      setImageFile(null);
      setUploadPct(0);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDoubt || !replyText.trim() || sendingReply) return;
    const replyId = `drep_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setSendingReply(true);
    setErrorMsg('');
    try {
      await setDoc(doc(db, 'doubt_replies', replyId), {
        id: replyId,
        doubtId: selectedDoubt.id,
        ownerId: selectedDoubt.userId,
        userId: user.uid,
        userName: user.displayName,
        senderRole: 'student',
        message: replyText.trim().slice(0, 3000),
        createdAt: serverTimestamp(),
      });
      setReplyText('');
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : lang === 'bn'
            ? 'উত্তর পাঠানো যায়নি।'
            : 'Failed to send reply.',
      );
    } finally {
      setSendingReply(false);
    }
  };

  const handleDeleteDoubt = async (dbt: Doubt) => {
    if (!isAdmin && dbt.userId !== user.uid) return;
    setDeletingId(dbt.id);
    setErrorMsg('');
    try {
      const repSnap = await getDocs(
        query(
          collection(db, 'doubt_replies'),
          where('ownerId', '==', dbt.userId),
          where('doubtId', '==', dbt.id),
          limit(100),
        ),
      ).catch(() => null);
      if (repSnap) {
        await Promise.all(
          repSnap.docs.map((repDoc) => deleteDoc(doc(db, 'doubt_replies', repDoc.id)).catch(() => {})),
        );
      }
      await deleteDoc(doc(db, 'doubts', dbt.id));
      if (selectedDoubt?.id === dbt.id) {
        setSelectedDoubt(null);
      }
      setConfirmDeleteId(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setDeletingId(null);
    }
  };

  const myDoubts = doubts.filter((d) => d.userId === user.uid);

  return (
    <div className="grid lg:grid-cols-12 gap-6">
      <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-6 h-fit">
        <h1 className="font-display text-xl font-bold text-[#0A1633] mb-1">
          {t(lang, 'navDoubts')}
        </h1>
        <p className="text-xs text-slate-500 mb-5">
          {lang === 'bn'
            ? 'গণিত বা বিষয়ের যেকোনো প্রশ্ন ও ছবি আপলোড করুন'
            : 'Submit mathematical or subject questions with optional problem images'}
        </p>

        {errorMsg && (
          <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmitDoubt} className="space-y-3.5">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {lang === 'bn' ? 'কোর্স নির্বাচন' : 'Select Course'}
            </label>
            <select
              value={courseId}
              onChange={(e) => setCourseId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
            >
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.classLevel} · {lang === 'bn' && c.titleBn ? c.titleBn : c.title}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {lang === 'bn' ? 'অধ্যায় নির্বাচন' : 'Select Chapter'}
            </label>
            <select
              value={chapterId}
              onChange={(e) => setChapterId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
            >
              {courseChapters.map((ch) => (
                <option key={ch.id} value={ch.id}>
                  {lang === 'bn' && ch.titleBn ? ch.titleBn : ch.title}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {lang === 'bn' ? 'প্রশ্নের শিরোনাম' : 'Question Title'}
            </label>
            <input
              type="text"
              required
              maxLength={180}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={lang === 'bn' ? 'যেমন: দ্বিঘাত সমীকরণের মূল নির্ণয়' : 'e.g. Quadratic roots proof'}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {lang === 'bn' ? 'বিস্তারিত প্রশ্ন' : 'Question Details'}
            </label>
            <textarea
              required
              rows={4}
              maxLength={3000}
              value={questionText}
              onChange={(e) => setQuestionText(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
            />
          </div>

          <div>
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#1D4ED8] cursor-pointer">
              <ImagePlus className="w-4 h-4" />
              <span>{imageFile ? imageFile.name : lang === 'bn' ? 'প্রশ্নের ছবি আপলোড (ঐচ্ছিক)' : 'Attach Question Image'}</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => setImageFile(e.target.files?.[0] || null)}
              />
            </label>
          </div>

          {submitting && imageFile && (
            <div className="text-xs text-[#1D4ED8] font-mono-num">
              {lang === 'bn' ? `ছবি আপলোড হচ্ছে: ${uploadPct}%` : `Uploading image: ${uploadPct}%`}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-semibold disabled:opacity-60"
          >
            {submitting ? t(lang, 'loading') : t(lang, 'submit')}
          </button>
        </form>
      </div>

      <div className="lg:col-span-7 space-y-4">
        <h2 className="font-display text-lg font-bold text-[#0A1633]">
          {lang === 'bn' ? 'আমার পূর্ববর্তী প্রশ্নসমূহ' : 'My Previous Questions'}
        </h2>

        {myDoubts.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
            {lang === 'bn' ? 'এখনো কোনো ডাউট জমা দেওয়া হয়নি।' : 'No doubts submitted yet.'}
          </div>
        ) : (
          myDoubts.map((dbt) => {
            const isSelected = selectedDoubt?.id === dbt.id;
            return (
              <div key={dbt.id} className="bg-white border border-slate-200 rounded-xl p-5">
                <div
                  onClick={() => setSelectedDoubt(isSelected ? null : dbt)}
                  className="flex items-start justify-between gap-4 cursor-pointer"
                >
                  <div>
                    <div className="text-xs text-slate-500 mb-1">
                      {courses.find((c) => c.id === dbt.courseId)?.title || dbt.courseId}
                    </div>
                    <h3 className="text-sm font-bold text-[#0A1633]">{dbt.title}</h3>
                    <p className="text-xs text-slate-600 mt-1">{dbt.questionText}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`text-xs font-semibold flex items-center gap-1 ${
                        dbt.status === 'resolved'
                          ? 'text-emerald-700'
                          : dbt.status === 'answered'
                            ? 'text-[#1D4ED8]'
                            : 'text-amber-700'
                      }`}
                    >
                      {dbt.status === 'resolved' && <CheckCircle2 className="w-3.5 h-3.5" />}
                      {dbt.status}
                    </span>

                    {(isAdmin || dbt.userId === user.uid) && (
                      <div onClick={(e) => e.stopPropagation()} className="flex items-center gap-1">
                        {confirmDeleteId === dbt.id ? (
                          <>
                            <button
                              type="button"
                              disabled={deletingId === dbt.id}
                              onClick={() => handleDeleteDoubt(dbt)}
                              className="px-2.5 py-1 rounded-lg bg-red-600 text-white text-[11px] font-semibold disabled:opacity-50"
                            >
                              {deletingId === dbt.id
                                ? t(lang, 'loading')
                                : lang === 'bn'
                                  ? 'নিশ্চিত'
                                  : 'Confirm'}
                            </button>
                            <button
                              type="button"
                              disabled={deletingId === dbt.id}
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1 rounded-lg border border-slate-300 bg-white text-slate-600 text-[11px] font-semibold"
                            >
                              {lang === 'bn' ? 'বাতিল' : 'Cancel'}
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(dbt.id)}
                            className="p-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 transition-colors"
                            aria-label="Delete doubt"
                            title={lang === 'bn' ? 'ডাউট মুছুন' : 'Delete doubt'}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {dbt.imageUrl && (
                  <img
                    src={dbt.imageUrl}
                    alt="Question attachment"
                    className="mt-3 max-h-48 rounded-lg border border-slate-200 object-contain"
                  />
                )}

                {isSelected && (
                  <div className="mt-4 pt-4 border-t border-slate-200 space-y-3">
                    <div className="text-xs font-bold text-[#0A1633] flex items-center gap-1.5">
                      <MessageSquare className="w-4 h-4 text-[#1D4ED8]" />
                      {lang === 'bn' ? 'সমাধান ও উত্তর' : 'Teacher Answers & Thread'}
                    </div>
                    {replies.length === 0 ? (
                      <p className="text-xs text-slate-500">
                        {lang === 'bn' ? 'শিক্ষকের উত্তরের জন্য অপেক্ষা করা হচ্ছে।' : 'Awaiting teacher reply.'}
                      </p>
                    ) : (
                      replies.map((r) => (
                        <div
                          key={r.id}
                          className={`p-3 rounded-lg text-xs ${
                            r.senderRole === 'admin' ? 'bg-blue-50 border border-blue-200' : 'bg-[#F4F6FA]'
                          }`}
                        >
                          <div className="font-bold text-[#0A1633] mb-1">
                            {r.userName} {r.senderRole === 'admin' ? '(Admin / Teacher)' : ''}
                          </div>
                          <p className="text-slate-700">{r.message}</p>
                          {r.solutionImageUrl && (
                            <img
                              src={r.solutionImageUrl}
                              alt="Solution"
                              className="mt-2 max-h-52 rounded-lg border border-slate-200"
                            />
                          )}
                        </div>
                      ))
                    )}

                    {dbt.status !== 'resolved' && (
                      <form onSubmit={handleSendReply} className="flex gap-2">
                        <input
                          type="text"
                          value={replyText}
                          onChange={(e) => setReplyText(e.target.value)}
                          placeholder={lang === 'bn' ? 'উত্তরে লিখুন...' : 'Reply to answer...'}
                          className="flex-1 px-3 py-2 rounded-lg border border-slate-300 text-xs"
                        />
                        <button
                          type="submit"
                          disabled={sendingReply || !replyText.trim()}
                          className="px-3 py-2 rounded-lg bg-[#1D4ED8] text-white disabled:opacity-50"
                        >
                          <Send className="w-3.5 h-3.5" />
                        </button>
                      </form>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
