import React, { useState } from 'react';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { AlertCircle, Building2, CheckCircle2, CreditCard, ShieldCheck, Smartphone, X } from 'lucide-react';
import { apiFetch, db } from '../firebase/client';
import { t } from '../i18n/translations';
import { type Course, type Enrollment, type Language, type UserProfile } from '../types/lms';

interface RazorpayCheckoutModalProps {
  course: Course | null;
  user: UserProfile;
  lang: Language;
  onClose: () => void;
  onSuccess: (enrollment: Enrollment) => void;
  onEnrollmentCreated?: (enrollment: Enrollment) => void;
}

interface RazorpayWindow extends Window {
  Razorpay?: new (opts: Record<string, unknown>) => { open: () => void };
}

export function RazorpayCheckoutModal({
  course,
  user,
  lang,
  onClose,
  onSuccess,
  onEnrollmentCreated,
}: RazorpayCheckoutModalProps) {
  const [method, setMethod] = useState<'upi' | 'card' | 'netbanking'>('upi');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [sandboxOrder, setSandboxOrder] = useState<{
    orderId: string;
    amount: number;
    keyId: string;
  } | null>(null);
  const [successMsg, setSuccessMsg] = useState('');

  if (!course) return null;

  const finalizeVerifiedEnrollment = async (
    orderId: string,
    paymentId: string,
    signature: string,
    verificationProof: string,
  ): Promise<Enrollment> => {
    const paymentDocId = `pay_${orderId.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
    const payRef = doc(db, 'payments', paymentDocId);
    const existingPay = await getDoc(payRef).catch(() => null);
    await setDoc(payRef, {
      id: paymentDocId,
      userId: user.uid,
      userName: (user.displayName || 'Student').slice(0, 120),
      userEmail: (user.email || '').slice(0, 160),
      courseId: course.id,
      courseTitle: (course.title || '').slice(0, 160),
      amount: course.price,
      currency: 'INR',
      method,
      razorpayOrderId: orderId,
      razorpayPaymentId: paymentId,
      razorpaySignature: signature,
      status: 'verified',
      createdAt: existingPay?.exists() ? existingPay.data()?.createdAt || serverTimestamp() : serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const enrollId = `enr_${user.uid}_${course.id}`;
    const enrollRef = doc(db, 'enrollments', enrollId);
    const existingEnroll = await getDoc(enrollRef).catch(() => null);
    const expiresDate = new Date();
    expiresDate.setDate(expiresDate.getDate() + (course.validityDays || 365));
    const expiresIso = expiresDate.toISOString();

    await setDoc(enrollRef, {
      id: enrollId,
      userId: user.uid,
      courseId: course.id,
      status: 'active',
      source: 'razorpay',
      paymentId: paymentDocId,
      verificationProof,
      expiresAt: expiresIso,
      createdAt: existingEnroll?.exists() ? existingEnroll.data()?.createdAt || serverTimestamp() : serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const notifId = `notif_pay_${Date.now()}`;
    try {
      await setDoc(doc(db, 'notifications', notifId), {
        id: notifId,
        userId: user.uid,
        type: 'payment_confirmed',
        title: `Payment confirmed: ${course.title}`.slice(0, 180),
        titleBn: `পেমেন্ট সফল হয়েছে: ${course.titleBn || course.title}`.slice(0, 200),
        message: `Receipt ${paymentId} verified. Course unlocked.`.slice(0, 600),
        messageBn: `রসিদ ${paymentId} যাচাই সম্পন্ন। কোর্সটি আপনার জন্য খোলা হয়েছে।`.slice(0, 600),
        isRead: false,
        linkView: 'my_courses',
        createdAt: serverTimestamp(),
      });
    } catch {
      // Non-critical notification
    }

    return {
      id: enrollId,
      userId: user.uid,
      courseId: course.id,
      status: 'active',
      source: 'razorpay',
      paymentId: paymentDocId,
      verificationProof,
      expiresAt: expiresIso,
    };
  };

  const handleStartPayment = async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const resp = await apiFetch('/api/payments/create-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          courseId: course.id,
          amount: course.price,
          method,
        }),
      });
      const orderData = await resp.json();
      if (!resp.ok) {
        throw new Error(orderData.error || 'Failed to initiate payment order.');
      }

      const win = window as RazorpayWindow;
      if (!orderData.sandboxMode && win.Razorpay) {
        const rzp = new win.Razorpay({
          key: orderData.keyId,
          amount: orderData.amountPaise,
          currency: orderData.currency,
          name: 'NEXT STEP',
          description: course.title,
          order_id: orderData.orderId,
          prefill: {
            name: user.displayName,
            email: user.email,
            contact: user.phone || '',
          },
          theme: { color: '#1D4ED8' },
          handler: async (rzResponse: {
            razorpay_order_id: string;
            razorpay_payment_id: string;
            razorpay_signature: string;
          }) => {
            try {
              const verifyResp = await apiFetch('/api/payments/verify', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  ...rzResponse,
                  courseId: course.id,
                }),
              });
              const vData = await verifyResp.json();
              if (!verifyResp.ok || !vData.verified) {
                throw new Error(vData.error || 'Server payment verification failed.');
              }
              const createdEnrollment = await finalizeVerifiedEnrollment(
                vData.orderId,
                vData.paymentId,
                vData.razorpaySignature,
                vData.verificationProof,
              );
              onEnrollmentCreated?.(createdEnrollment);
              setSuccessMsg(
                lang === 'bn'
                  ? 'পেমেন্ট যাচাই সম্পন্ন হয়েছে! কোর্সটি আমার কোর্স তালিকায় যুক্ত হয়েছে।'
                  : 'Payment verified on server! Course unlocked in My Courses.',
              );
              setTimeout(() => onSuccess(createdEnrollment), 900);
            } catch (verifyErr) {
              setErrorMsg(verifyErr instanceof Error ? verifyErr.message : String(verifyErr));
            }
          },
        });
        rzp.open();
        setLoading(false);
        return;
      }

      // Server-signed Razorpay Sandbox Verification UI when live merchant keys are not set in Secrets
      setSandboxOrder({
        orderId: orderData.orderId,
        amount: orderData.amount,
        keyId: orderData.keyId,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  const handleSandboxConfirm = async (simulateFail: boolean) => {
    if (!sandboxOrder) return;
    setLoading(true);
    setErrorMsg('');
    try {
      if (simulateFail) {
        await apiFetch('/api/payments/mark-failed', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ orderId: sandboxOrder.orderId }),
        });
        const failDocId = `pay_fail_${Date.now()}`;
        await setDoc(doc(db, 'payments', failDocId), {
          id: failDocId,
          userId: user.uid,
          userName: user.displayName,
          userEmail: user.email,
          courseId: course.id,
          courseTitle: course.title,
          amount: course.price,
          currency: 'INR',
          method,
          razorpayOrderId: sandboxOrder.orderId,
          status: 'failed',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setErrorMsg(
          lang === 'bn'
            ? 'পেমেন্ট ব্যর্থ হয়েছে। কোনো কোর্স অ্যাক্সেস দেওয়া হয়নি।'
            : 'Payment failed. Access was not granted; failure logged in Payment History.',
        );
        setSandboxOrder(null);
        return;
      }

      const verifyResp = await apiFetch('/api/payments/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          razorpay_order_id: sandboxOrder.orderId,
          courseId: course.id,
          simulateSandboxPayment: true,
        }),
      });
      const vData = await verifyResp.json();
      if (!verifyResp.ok || !vData.verified) {
        throw new Error(vData.error || 'Server payment verification failed.');
      }

      const createdEnrollment = await finalizeVerifiedEnrollment(
        vData.orderId,
        vData.paymentId,
        vData.razorpaySignature,
        vData.verificationProof,
      );
      onEnrollmentCreated?.(createdEnrollment);

      setSuccessMsg(
        lang === 'bn'
          ? 'সার্ভার পেমেন্ট যাচাই সম্পন্ন হয়েছে! কোর্সটি আমার কোর্স তালিকায় যুক্ত হয়েছে।'
          : 'Server payment verification passed! Course added to My Courses.',
      );
      setTimeout(() => onSuccess(createdEnrollment), 900);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A1633]/75 backdrop-blur-sm p-4">
      <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="bg-[#0A1633] px-6 py-4 flex items-center justify-between text-white">
          <div className="flex items-center gap-2 text-sm font-bold">
            <ShieldCheck className="w-5 h-5 text-blue-400" />
            <span>{t(lang, 'payWithRazorpay')}</span>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-white/10">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          <div className="bg-[#F4F6FA] border border-slate-200 rounded-xl p-4 flex items-center justify-between">
            <div className="min-w-0 pr-3">
              <div className="text-xs text-slate-500">{course.classLevel} · {course.subject}</div>
              <div className="text-sm font-bold text-[#0A1633] truncate">
                {lang === 'bn' && course.titleBn ? course.titleBn : course.title}
              </div>
            </div>
            <div className="text-xl font-extrabold font-mono-num text-[#1D4ED8] shrink-0">
              ₹{course.price}
            </div>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-700 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          {!sandboxOrder ? (
            <>
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-700">
                  {lang === 'bn' ? 'পেমেন্ট মাধ্যম নির্বাচন করুন' : 'Select Payment Method'}
                </label>
                <div className="grid gap-2">
                  {[
                    { id: 'upi' as const, label: t(lang, 'upiMethod'), icon: Smartphone },
                    { id: 'card' as const, label: t(lang, 'cardMethod'), icon: CreditCard },
                    { id: 'netbanking' as const, label: t(lang, 'netbankingMethod'), icon: Building2 },
                  ].map((opt) => {
                    const Icon = opt.icon;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setMethod(opt.id)}
                        className={`flex items-center gap-3 p-3 rounded-xl border text-left text-xs font-semibold transition-colors ${
                          method === opt.id
                            ? 'border-[#1D4ED8] bg-blue-50 text-[#0A1633]'
                            : 'border-slate-200 text-slate-600 hover:border-slate-300'
                        }`}
                      >
                        <Icon className="w-4 h-4 text-[#1D4ED8]" />
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="button"
                disabled={loading || Boolean(successMsg)}
                onClick={handleStartPayment}
                className="w-full py-3 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-sm font-semibold transition-colors disabled:opacity-60"
              >
                {loading
                  ? t(lang, 'loading')
                  : `${lang === 'bn' ? 'পেমেন্ট সম্পন্ন করুন' : 'Proceed to Pay'} ₹${course.price}`}
              </button>
            </>
          ) : (
            <div className="border border-blue-200 bg-blue-50/50 rounded-xl p-4 space-y-3">
              <div className="text-xs font-bold text-[#0A1633]">
                {lang === 'bn'
                  ? 'Razorpay সার্ভার-যাচাইকৃত টেস্ট চেকআউট'
                  : 'Razorpay Server-Verified Checkout'}
              </div>
              <div className="text-xs text-slate-600 font-mono-num">
                Order ID: {sandboxOrder.orderId}
              </div>
              <p className="text-xs text-slate-600">
                {lang === 'bn'
                  ? 'লাইভ Razorpay কী সেট না থাকায় সার্ভার HMAC সিগনেচার যাচাই মোডে পেমেন্ট সম্পন্ন বা ব্যর্থ পরীক্ষা করুন।'
                  : 'Server HMAC verification will sign and verify this payment before granting enrollment.'}
              </p>
              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => handleSandboxConfirm(false)}
                  className="py-2.5 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                >
                  {lang === 'bn' ? 'সফল পেমেন্ট যাচাই' : 'Verify & Pay'}
                </button>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => handleSandboxConfirm(true)}
                  className="py-2.5 px-3 rounded-lg bg-white border border-red-300 text-red-700 hover:bg-red-50 text-xs font-semibold"
                >
                  {lang === 'bn' ? 'ব্যর্থ পেমেন্ট টেস্ট' : 'Test Failed Payment'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
