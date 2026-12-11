import React, { useEffect, useState } from 'react';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { ImagePlus, LifeBuoy, Send } from 'lucide-react';
import { db } from '../firebase/client';
import { uploadMediaWithProgress } from '../utils/mediaUpload';
import { t } from '../i18n/translations';
import {
  SUPPORT_CATEGORIES,
  type Language,
  type SupportCategory,
  type SupportMessage,
  type SupportTicket,
  type UserProfile,
} from '../types/lms';

interface SupportViewProps {
  user: UserProfile;
  lang: Language;
  tickets: SupportTicket[];
}

export function SupportView({ user, lang, tickets }: SupportViewProps) {
  const [category, setCategory] = useState<SupportCategory>('Payment Problem');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [uploadPct, setUploadPct] = useState(0);
  const [selectedTicket, setSelectedTicket] = useState<SupportTicket | null>(null);
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [replyText, setReplyText] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [sendingReply, setSendingReply] = useState(false);

  const toMillis = (ts: unknown): number => {
    if (ts && typeof ts === 'object' && 'toMillis' in ts && typeof (ts as { toMillis: () => number }).toMillis === 'function') {
      return (ts as { toMillis: () => number }).toMillis();
    }
    return 0;
  };

  useEffect(() => {
    if (!selectedTicket) {
      setMessages([]);
      return;
    }
    const q = query(
      collection(db, 'support_messages'),
      where('ownerId', '==', user.uid),
      where('ticketId', '==', selectedTicket.id),
      limit(50),
    );
    const unsub = onSnapshot(
      q,
      (snap) =>
        setMessages(
          snap.docs
            .map((d) => d.data() as SupportMessage)
            .sort((a, b) => toMillis(a.createdAt) - toMillis(b.createdAt)),
        ),
      (err) => {
        console.warn('[SupportView] messages listener failed:', err);
        setErrorMsg(
          lang === 'bn'
            ? 'সাপোর্ট মেসেজ লোড করা যায়নি। পুনরায় চেষ্টা করুন।'
            : 'Unable to load support messages right now.',
        );
      },
    );
    return unsub;
  }, [selectedTicket, user.uid]);

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setUploadPct(0);
    setErrorMsg('');
    try {
      let imageUrl = '';
      if (imageFile) {
        const up = await uploadMediaWithProgress(
          imageFile,
          'image',
          'support',
          'general',
          false,
          setUploadPct,
        );
        imageUrl = up.storagePath;
      }

      const ticketId = `tkt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      await setDoc(doc(db, 'support_tickets', ticketId), {
        id: ticketId,
        userId: user.uid,
        userName: user.displayName,
        userEmail: user.email,
        category,
        subject: subject.trim().slice(0, 180),
        description: description.trim().slice(0, 3000),
        ...(imageUrl ? { imageUrl } : {}),
        status: 'open',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setSubject('');
      setDescription('');
      setImageFile(null);
      setUploadPct(0);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicket || !replyText.trim() || selectedTicket.status === 'closed' || sendingReply) return;
    const msgId = `smsg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setSendingReply(true);
    setErrorMsg('');
    try {
      await setDoc(doc(db, 'support_messages', msgId), {
        id: msgId,
        ticketId: selectedTicket.id,
        ownerId: selectedTicket.userId,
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
            ? 'রিপ্লাই পাঠানো যায়নি।'
            : 'Failed to send reply.',
      );
    } finally {
      setSendingReply(false);
    }
  };

  const myTickets = tickets.filter((tk) => tk.userId === user.uid);

  return (
    <div className="grid lg:grid-cols-12 gap-6">
      <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-6 h-fit">
        <h1 className="font-display text-xl font-bold text-[#0A1633] mb-1 flex items-center gap-2">
          <LifeBuoy className="w-5 h-5 text-[#1D4ED8]" />
          {t(lang, 'navSupport')}
        </h1>
        <p className="text-xs text-slate-500 mb-5">
          {lang === 'bn'
            ? 'পেমেন্ট, লগইন, কোর্স অ্যাক্সেস বা কারিগরি সমস্যার জন্য টিকিট খুলুন'
            : 'Create a support ticket for payments, login, video, or technical issues'}
        </p>

        {errorMsg && (
          <div className="mb-3 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleCreateTicket} className="space-y-3.5">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {lang === 'bn' ? 'সমস্যার ধরন' : 'Category'}
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as SupportCategory)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
            >
              {SUPPORT_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {lang === 'bn' ? 'বিষয়' : 'Subject'}
            </label>
            <input
              type="text"
              required
              maxLength={180}
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {lang === 'bn' ? 'বিস্তারিত বিবরণ' : 'Description'}
            </label>
            <textarea
              required
              rows={4}
              maxLength={3000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
            />
          </div>

          <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#1D4ED8] cursor-pointer">
            <ImagePlus className="w-4 h-4" />
            <span>{imageFile ? imageFile.name : lang === 'bn' ? 'স্ক্রিনশট যুক্ত করুন' : 'Attach Screenshot'}</span>
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => setImageFile(e.target.files?.[0] || null)}
            />
          </label>

          {submitting && imageFile && (
            <div className="text-xs text-[#1D4ED8] font-mono-num">
              {lang === 'bn' ? `ছবি আপলোড হচ্ছে: ${uploadPct}%` : `Uploading screenshot: ${uploadPct}%`}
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
          {lang === 'bn' ? 'আমার সাপোর্ট টিকিটসমূহ' : 'My Support Tickets'}
        </h2>
        {myTickets.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
            {lang === 'bn' ? 'কোনো সাপোর্ট টিকিট নেই।' : 'No support tickets opened yet.'}
          </div>
        ) : (
          myTickets.map((tk) => {
            const active = selectedTicket?.id === tk.id;
            return (
              <div key={tk.id} className="bg-white border border-slate-200 rounded-xl p-5">
                <div
                  onClick={() => setSelectedTicket(active ? null : tk)}
                  className="flex items-start justify-between gap-4 cursor-pointer"
                >
                  <div>
                    <div className="text-xs text-[#1D4ED8] font-semibold">{tk.category}</div>
                    <h3 className="text-sm font-bold text-[#0A1633]">{tk.subject}</h3>
                    <p className="text-xs text-slate-600 mt-1">{tk.description}</p>
                  </div>
                  <span
                    className={`text-xs font-semibold ${
                      tk.status === 'closed'
                        ? 'text-slate-500'
                        : tk.status === 'in_progress'
                          ? 'text-[#1D4ED8]'
                          : 'text-amber-700'
                    }`}
                  >
                    {tk.status}
                  </span>
                </div>

                {tk.imageUrl && (
                  <img src={tk.imageUrl} alt="Ticket attachment" className="mt-3 max-h-40 rounded-lg border" />
                )}

                {active && (
                  <div className="mt-4 pt-4 border-t border-slate-200 space-y-3">
                    {messages.map((m) => (
                      <div
                        key={m.id}
                        className={`p-3 rounded-lg text-xs ${
                          m.senderRole === 'admin' ? 'bg-blue-50 border border-blue-200' : 'bg-[#F4F6FA]'
                        }`}
                      >
                        <div className="font-bold text-[#0A1633]">
                          {m.userName} {m.senderRole === 'admin' ? '(Support Team)' : ''}
                        </div>
                        <p className="text-slate-700 mt-0.5">{m.message}</p>
                      </div>
                    ))}

                    {tk.status !== 'closed' ? (
                      <form onSubmit={handleReply} className="flex gap-2">
                        <input
                          type="text"
                          value={replyText}
                          onChange={(e) => setReplyText(e.target.value)}
                          placeholder={lang === 'bn' ? 'সাপোর্ট টিমকে উত্তর দিন...' : 'Reply to support...'}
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
                    ) : (
                      <p className="text-xs text-slate-500">
                        {lang === 'bn' ? 'এই টিকিটটি বন্ধ করা হয়েছে।' : 'This support ticket is closed.'}
                      </p>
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
