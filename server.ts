import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { Readable } from 'node:stream';
import type { ReadableStream as NodeWebReadableStream } from 'node:stream/web';
import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import { getApp, getApps, initializeApp as initializeAdminApp } from 'firebase-admin/app';
import { getAuth as getAdminAuth, type DecodedIdToken } from 'firebase-admin/auth';
import { AccessToken, EgressClient, EncodedFileOutput, EncodedFileType, WebhookReceiver } from 'livekit-server-sdk';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const ADMIN_EMAIL = 'mathclass065@gmail.com';
const MEDIA_ROOT = path.resolve(__dirname, 'private_media');
const VIDEOS_DIR = path.resolve(MEDIA_ROOT, 'videos');
const RECORDINGS_DIR = path.resolve(MEDIA_ROOT, 'recordings');
const MATERIALS_DIR = path.resolve(MEDIA_ROOT, 'materials');
const UPLOADS_DIR = path.resolve(MEDIA_ROOT, 'uploads');
const TMP_UPLOADS_DIR = path.resolve(MEDIA_ROOT, 'tmp_uploads');
const LEDGER_PATH = path.resolve(MEDIA_ROOT, 'ledger.json');
const SERVER_KEY_PATH = path.resolve(MEDIA_ROOT, '.server_signing_key');

for (const dir of [MEDIA_ROOT, VIDEOS_DIR, RECORDINGS_DIR, MATERIALS_DIR, UPLOADS_DIR, TMP_UPLOADS_DIR]) {
  fs.mkdirSync(dir, { recursive: true });
}

// Load Firebase client config safely for projectId verification (no IAM required for verifyIdToken)
const firebaseConfigPath = path.resolve(__dirname, 'firebase-applet-config.json');
const firebaseConfig = fs.existsSync(firebaseConfigPath)
  ? JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf8'))
  : { projectId: '' };

const adminApp = firebaseConfig.projectId
  ? (getApps().length ? getApp() : initializeAdminApp({ projectId: firebaseConfig.projectId }))
  : null;

function getServerSigningKey(): string {
  if (process.env.RAZORPAY_KEY_SECRET) return process.env.RAZORPAY_KEY_SECRET;
  if (fs.existsSync(SERVER_KEY_PATH)) {
    return fs.readFileSync(SERVER_KEY_PATH, 'utf8').trim();
  }
  const generated = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(SERVER_KEY_PATH, generated, { mode: 0o600 });
  return generated;
}

const SERVER_SIGNING_KEY = getServerSigningKey();

interface ServerEnrollment {
  userId: string;
  courseId: string;
  source: 'free' | 'razorpay' | 'admin';
  paymentId?: string;
  verificationProof: string;
  status: 'active' | 'refunded';
  verifiedAt: string;
}

interface ServerPayment {
  orderId: string;
  userId: string;
  courseId: string;
  amount: number;
  currency: string;
  method: 'upi' | 'card' | 'netbanking';
  status: 'created' | 'verified' | 'failed' | 'refund_requested' | 'refunded';
  paymentId?: string;
  signature?: string;
  sandboxMode: boolean;
  createdAt: string;
  updatedAt: string;
}

interface ServerMediaRecord {
  mediaId: string;
  kind: 'video' | 'recording' | 'material' | 'image';
  ownerId: string;
  courseId: string;
  chapterId: string;
  isFree: boolean;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  diskPath: string;
  createdAt: string;
}

interface LedgerData {
  enrollments: Record<string, ServerEnrollment>;
  payments: Record<string, ServerPayment>;
  media: Record<string, ServerMediaRecord>;
}

function readLedger(): LedgerData {
  if (!fs.existsSync(LEDGER_PATH)) {
    return { enrollments: {}, payments: {}, media: {} };
  }
  try {
    const raw = fs.readFileSync(LEDGER_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<LedgerData>;
    return {
      enrollments: parsed.enrollments || {},
      payments: parsed.payments || {},
      media: parsed.media || {},
    };
  } catch {
    return { enrollments: {}, payments: {}, media: {} };
  }
}

function writeLedger(data: LedgerData): void {
  fs.writeFileSync(LEDGER_PATH, JSON.stringify(data, null, 2), 'utf8');
}

function signHmac(payload: string, secret = SERVER_SIGNING_KEY): string {
  return crypto.createHmac('sha256', secret).update(payload).digest('hex');
}

function safeEqualHex(a: string, b: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  return crypto.timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
}

function sanitizeId(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 128);
}

function resolveConfinedPath(baseDir: string, fileName: string): string {
  const safeName = path.basename(fileName).replace(/[^a-zA-Z0-9._\-]/g, '_');
  const resolved = path.resolve(baseDir, safeName);
  if (!resolved.startsWith(baseDir + path.sep)) {
    throw new Error('Invalid file path');
  }
  return resolved;
}

function decodeHeaderFileName(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function inferExtension(fileName: string, mimeType: string, kind: ServerMediaRecord['kind']): string {
  const ext = path.extname(fileName).toLowerCase();
  if (ext) return ext;
  const mt = mimeType.toLowerCase();
  if (mt.includes('mp4')) return '.mp4';
  if (mt.includes('quicktime')) return '.mov';
  if (mt.includes('webm')) return '.webm';
  if (mt.includes('matroska') || mt.includes('mkv')) return '.mkv';
  if (mt.includes('3gpp')) return '.3gp';
  if (mt.includes('avi') || mt.includes('msvideo')) return '.avi';
  if (mt.includes('pdf')) return '.pdf';
  if (mt.includes('png')) return '.png';
  if (mt.includes('jpeg') || mt.includes('jpg')) return '.jpg';
  if (mt.includes('webp')) return '.webp';
  if (mt.includes('gif')) return '.gif';
  if (mt.includes('heic')) return '.heic';
  if (mt.includes('heif')) return '.heif';
  if (mt.includes('plain')) return '.txt';
  if (kind === 'video' || kind === 'recording') return '.mp4';
  if (kind === 'material') return '.pdf';
  return '.png';
}

function validateUploadRequest(
  user: DecodedIdToken | undefined,
  kind: ServerMediaRecord['kind'],
  rawFileName: string,
  mimeType: string,
): { fileName: string; ext: string; error?: string; status?: number } {
  if (!['video', 'recording', 'material', 'image'].includes(kind)) {
    return { fileName: '', ext: '', error: 'Unsupported media kind.', status: 400 };
  }
  if ((kind === 'video' || kind === 'recording' || kind === 'material') && !isVerifiedAdmin(user)) {
    return { fileName: '', ext: '', error: 'Only Admin can upload course videos or study materials.', status: 403 };
  }
  const decodedName = decodeHeaderFileName(rawFileName || 'upload.bin');
  const ext = inferExtension(decodedName, mimeType, kind);
  const allowedExts =
    kind === 'video' || kind === 'recording'
      ? ['.mp4', '.mov', '.webm', '.m4v', '.mkv', '.3gp', '.avi', '.mpeg', '.mpg', '.ogv']
      : kind === 'material'
        ? ['.pdf', '.png', '.jpg', '.jpeg', '.webp', '.gif', '.doc', '.docx', '.ppt', '.pptx', '.txt']
        : ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.heic', '.heif', '.bmp'];

  if (!allowedExts.includes(ext)) {
    return {
      fileName: decodedName,
      ext,
      error: `Unsupported file extension ${ext || '(none)'} for ${kind}.`,
      status: 400,
    };
  }
  const cleanDisplayName = path.basename(decodedName).slice(0, 180) || `upload${ext}`;
  return { fileName: cleanDisplayName, ext };
}

function getMediaTargetDir(kind: ServerMediaRecord['kind']): string {
  return kind === 'video'
    ? VIDEOS_DIR
    : kind === 'recording'
      ? RECORDINGS_DIR
      : kind === 'material'
        ? MATERIALS_DIR
        : UPLOADS_DIR;
}

interface AuthenticatedRequest extends Request {
  user?: DecodedIdToken;
}

async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  if (!adminApp) {
    res.status(503).json({ error: 'Authentication service is not configured.' });
    return;
  }
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Missing Bearer authentication token.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  try {
    const decoded = await getAdminAuth(adminApp).verifyIdToken(token);
    req.user = decoded;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired authentication token.' });
  }
}

function isVerifiedAdmin(user?: DecodedIdToken): boolean {
  return Boolean(user && user.email === ADMIN_EMAIL && user.email_verified === true);
}

function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!isVerifiedAdmin(req.user)) {
    res.status(403).json({ error: 'Admin privileges restricted to verified mathclass065@gmail.com account.' });
    return;
  }
  next();
}

// SSE client registry for live classroom real-time host controls & signals
const liveRoomClients = new Map<string, Set<Response>>();

function broadcastLiveSignal(liveClassId: string, event: string, payload: Record<string, unknown>): void {
  const clients = liveRoomClients.get(liveClassId);
  if (!clients) return;
  const msg = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of clients) {
    res.write(msg);
  }
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 1000,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
  });

  const sensitiveLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 60,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
  });

  app.use('/api', apiLimiter);

  // Raw binary upload route MUST come before express.json()
  app.post(
    '/api/media/upload',
    sensitiveLimiter,
    requireAuth,
    express.raw({ type: '*/*', limit: '50mb' }),
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const kind = String(req.headers['x-media-kind'] || 'video') as ServerMediaRecord['kind'];
        const rawFileName = String(req.headers['x-file-name'] || 'upload.bin');
        const mimeType = String(req.headers['x-mime-type'] || 'application/octet-stream').slice(0, 80);
        const courseId = sanitizeId(req.headers['x-course-id'] || 'general') || 'general';
        const chapterId = sanitizeId(req.headers['x-chapter-id'] || 'general') || 'general';
        const isFree = String(req.headers['x-is-free'] || 'false') === 'true';

        const check = validateUploadRequest(req.user, kind, rawFileName, mimeType);
        if (check.error) {
          res.status(check.status || 400).json({ error: check.error });
          return;
        }

        const buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
        if (buffer.length === 0) {
          res.status(400).json({ error: 'Empty upload payload.' });
          return;
        }
        if ((kind === 'image' || kind === 'material') && buffer.length > 50 * 1024 * 1024) {
          res.status(413).json({ error: 'File exceeds 50MB limit.' });
          return;
        }

        const mediaId = `med_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`;
        const targetDir = getMediaTargetDir(kind);
        const storedFileName = `${mediaId}${check.ext}`;
        const diskPath = resolveConfinedPath(targetDir, storedFileName);
        fs.writeFileSync(diskPath, buffer);

        const ledger = readLedger();
        ledger.media[mediaId] = {
          mediaId,
          kind,
          ownerId: req.user!.uid,
          courseId,
          chapterId,
          isFree,
          fileName: check.fileName,
          mimeType,
          sizeBytes: buffer.length,
          diskPath,
          createdAt: new Date().toISOString(),
        };
        writeLedger(ledger);

        res.json({
          mediaId,
          storagePath: `/api/media/stream/${mediaId}`,
          fileName: check.fileName,
          mimeType,
          sizeBytes: buffer.length,
        });
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : 'Upload failed' });
      }
    },
  );

  // Chunked binary upload receiver (bypasses Cloud Run 32MB per-request limit)
  app.post(
    '/api/media/upload-chunk/:uploadId',
    requireAuth,
    express.raw({ type: '*/*', limit: '16mb' }),
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const uploadId = sanitizeId(req.params.uploadId);
        if (!uploadId) {
          res.status(400).json({ error: 'Invalid uploadId.' });
          return;
        }
        const metaPath = resolveConfinedPath(TMP_UPLOADS_DIR, `${uploadId}.json`);
        if (!fs.existsSync(metaPath)) {
          res.status(404).json({ error: 'Upload session not found.' });
          return;
        }
        const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as {
          ownerId: string;
          tmpDataPath: string;
          bytesReceived: number;
        };
        if (meta.ownerId !== req.user!.uid) {
          res.status(403).json({ error: 'Upload session ownership mismatch.' });
          return;
        }
        const chunk = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
        if (chunk.length === 0) {
          res.status(400).json({ error: 'Empty chunk payload.' });
          return;
        }
        fs.appendFileSync(meta.tmpDataPath, chunk);
        meta.bytesReceived += chunk.length;
        fs.writeFileSync(metaPath, JSON.stringify(meta));
        res.json({ ok: true, bytesReceived: meta.bytesReceived });
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : 'Chunk upload failed' });
      }
    },
  );

  // LiveKit Egress chunk receiver for in-app live classroom automatic recording
  app.post(
    '/api/livekit/egress-chunk/:recordingId',
    requireAuth,
    requireAdmin,
    express.raw({ type: ['application/octet-stream', 'video/webm', 'video/mp4'], limit: '50mb' }),
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const recordingId = sanitizeId(req.params.recordingId);
        if (!recordingId) {
          res.status(400).json({ error: 'Invalid recordingId.' });
          return;
        }
        const chunk = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
        if (chunk.length === 0) {
          res.status(400).json({ error: 'Empty media chunk.' });
          return;
        }
        const diskPath = resolveConfinedPath(RECORDINGS_DIR, `${recordingId}.webm`);
        fs.appendFileSync(diskPath, chunk);
        res.json({ ok: true, bytesAppended: chunk.length });
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to append recording chunk' });
      }
    },
  );

  // LiveKit Webhook endpoint (raw body required by WebhookReceiver)
  app.post('/api/livekit/webhook', express.raw({ type: 'application/webhook+json', limit: '1mb' }), async (req: Request, res: Response) => {
    try {
      const apiKey = process.env.LIVEKIT_API_KEY;
      const apiSecret = process.env.LIVEKIT_API_SECRET;
      if (!apiKey || !apiSecret) {
        res.status(200).json({ received: true, mode: 'local-egress' });
        return;
      }
      const receiver = new WebhookReceiver(apiKey, apiSecret);
      const authHeader = req.get('Authorization') || '';
      const event = await receiver.receive(req.body.toString('utf8'), authHeader);
      res.status(200).json({ received: true, event: event.event });
    } catch {
      res.status(401).json({ error: 'Invalid LiveKit webhook signature.' });
    }
  });

  app.use(express.json({ limit: '2mb' }));

  // Chunked upload initialization & finalization
  app.post('/api/media/upload-init', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const kind = String(req.body?.kind || 'video') as ServerMediaRecord['kind'];
      const rawFileName = String(req.body?.fileName || 'upload.bin');
      const mimeType = String(req.body?.mimeType || 'application/octet-stream').slice(0, 80);
      const courseId = sanitizeId(req.body?.courseId || 'general') || 'general';
      const chapterId = sanitizeId(req.body?.chapterId || 'general') || 'general';
      const isFree = Boolean(req.body?.isFree);
      const totalBytes = Number(req.body?.totalBytes || 0);

      const check = validateUploadRequest(req.user, kind, rawFileName, mimeType);
      if (check.error) {
        res.status(check.status || 400).json({ error: check.error });
        return;
      }
      if ((kind === 'image' || kind === 'material') && totalBytes > 50 * 1024 * 1024) {
        res.status(413).json({ error: 'File exceeds 50MB limit.' });
        return;
      }
      if (totalBytes > 1024 * 1024 * 1024) {
        res.status(413).json({ error: 'Video exceeds 1GB limit.' });
        return;
      }

      const uploadId = `upl_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`;
      const tmpDataPath = resolveConfinedPath(TMP_UPLOADS_DIR, `${uploadId}${check.ext}`);
      const metaPath = resolveConfinedPath(TMP_UPLOADS_DIR, `${uploadId}.json`);
      fs.writeFileSync(tmpDataPath, Buffer.alloc(0));
      fs.writeFileSync(
        metaPath,
        JSON.stringify({
          uploadId,
          kind,
          ownerId: req.user!.uid,
          courseId,
          chapterId,
          isFree,
          fileName: check.fileName,
          mimeType,
          ext: check.ext,
          tmpDataPath,
          bytesReceived: 0,
        }),
      );

      res.json({ uploadId });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to initialize upload' });
    }
  });

  app.post('/api/media/upload-complete/:uploadId', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const uploadId = sanitizeId(req.params.uploadId);
      if (!uploadId) {
        res.status(400).json({ error: 'Invalid uploadId.' });
        return;
      }
      const metaPath = resolveConfinedPath(TMP_UPLOADS_DIR, `${uploadId}.json`);
      if (!fs.existsSync(metaPath)) {
        res.status(404).json({ error: 'Upload session not found.' });
        return;
      }
      const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as {
        kind: ServerMediaRecord['kind'];
        ownerId: string;
        courseId: string;
        chapterId: string;
        isFree: boolean;
        fileName: string;
        mimeType: string;
        ext: string;
        tmpDataPath: string;
        bytesReceived: number;
      };
      if (meta.ownerId !== req.user!.uid) {
        res.status(403).json({ error: 'Upload session ownership mismatch.' });
        return;
      }
      if (!fs.existsSync(meta.tmpDataPath)) {
        res.status(404).json({ error: 'Uploaded data missing on server.' });
        return;
      }

      const stat = fs.statSync(meta.tmpDataPath);
      if (stat.size === 0) {
        res.status(400).json({ error: 'Uploaded file is empty.' });
        return;
      }

      const mediaId = `med_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`;
      const targetDir = getMediaTargetDir(meta.kind);
      const diskPath = resolveConfinedPath(targetDir, `${mediaId}${meta.ext}`);
      fs.renameSync(meta.tmpDataPath, diskPath);
      fs.unlinkSync(metaPath);

      const ledger = readLedger();
      ledger.media[mediaId] = {
        mediaId,
        kind: meta.kind,
        ownerId: meta.ownerId,
        courseId: meta.courseId,
        chapterId: meta.chapterId,
        isFree: meta.isFree,
        fileName: meta.fileName,
        mimeType: meta.mimeType,
        sizeBytes: stat.size,
        diskPath,
        createdAt: new Date().toISOString(),
      };
      writeLedger(ledger);

      res.json({
        mediaId,
        storagePath: `/api/media/stream/${mediaId}`,
        fileName: meta.fileName,
        mimeType: meta.mimeType,
        sizeBytes: stat.size,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to finalize upload' });
    }
  });

  // Health & role verification endpoint
  app.get('/api/auth/verify-role', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const isAdmin = isVerifiedAdmin(req.user);
    res.json({
      uid: req.user!.uid,
      email: req.user!.email || null,
      emailVerified: Boolean(req.user!.email_verified),
      role: isAdmin ? 'admin' : 'student',
      isAdmin,
    });
  });

  // --- Razorpay Payment Routes ---
  app.get('/api/payments/config', (_req: Request, res: Response) => {
    const keyId = process.env.RAZORPAY_KEY_ID || '';
    const hasLiveOrTestKeys = Boolean(keyId && process.env.RAZORPAY_KEY_SECRET);
    res.json({
      configured: hasLiveOrTestKeys,
      keyId: hasLiveOrTestKeys ? keyId : 'rzp_test_nextstep_sandbox',
      sandboxMode: !hasLiveOrTestKeys,
    });
  });

  app.post('/api/payments/create-order', sensitiveLimiter, requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const courseId = sanitizeId(req.body?.courseId);
      const amount = Number(req.body?.amount);
      const method = String(req.body?.method || 'upi') as ServerPayment['method'];

      if (!courseId || !Number.isFinite(amount) || amount <= 0 || amount > 500000) {
        res.status(400).json({ error: 'Valid courseId and positive amount are required.' });
        return;
      }
      if (!['upi', 'card', 'netbanking'].includes(method)) {
        res.status(400).json({ error: 'Invalid payment method.' });
        return;
      }

      const keyId = process.env.RAZORPAY_KEY_ID;
      const keySecret = process.env.RAZORPAY_KEY_SECRET;
      const amountPaise = Math.round(amount * 100);
      let orderId = '';
      let sandboxMode = true;

      if (keyId && keySecret) {
        const auth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
        const rzResp = await fetch('https://api.razorpay.com/v1/orders', {
          method: 'POST',
          headers: {
            Authorization: `Basic ${auth}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            amount: amountPaise,
            currency: 'INR',
            receipt: `ns_${courseId.slice(0, 12)}_${Date.now()}`,
            notes: {
              courseId,
              userId: req.user.uid,
            },
          }),
        });
        if (!rzResp.ok) {
          const text = await rzResp.text();
          res.status(502).json({ error: `Razorpay order creation failed: ${text}` });
          return;
        }
        const orderData = (await rzResp.json()) as { id: string };
        orderId = orderData.id;
        sandboxMode = false;
      } else {
        orderId = `order_ns_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
      }

      const ledger = readLedger();
      const now = new Date().toISOString();
      ledger.payments[orderId] = {
        orderId,
        userId: req.user.uid,
        courseId,
        amount,
        currency: 'INR',
        method,
        status: 'created',
        sandboxMode,
        createdAt: now,
        updatedAt: now,
      };
      writeLedger(ledger);

      res.json({
        orderId,
        amount,
        amountPaise,
        currency: 'INR',
        keyId: keyId || 'rzp_test_nextstep_sandbox',
        sandboxMode,
        sandboxChallengeToken: sandboxMode ? signHmac(`${orderId}|${req.user.uid}|${courseId}`) : undefined,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Order creation error' });
    }
  });

  app.post('/api/payments/verify', sensitiveLimiter, requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const orderId = String(req.body?.razorpay_order_id || '');
      const paymentId = String(req.body?.razorpay_payment_id || '');
      const signature = String(req.body?.razorpay_signature || '');
      const courseId = sanitizeId(req.body?.courseId);
      const simulateSandboxPayment = Boolean(req.body?.simulateSandboxPayment);

      const ledger = readLedger();
      const order = ledger.payments[orderId];
      if (!order) {
        res.status(404).json({ error: 'Order not found on server.' });
        return;
      }
      if (order.userId !== req.user!.uid) {
        res.status(403).json({ error: 'Order ownership mismatch.' });
        return;
      }
      if (order.courseId !== courseId) {
        res.status(400).json({ error: 'Course ID mismatch.' });
        return;
      }

      let verified = false;
      let finalPaymentId = paymentId;
      let finalSignature = signature;

      if (order.sandboxMode && simulateSandboxPayment) {
        finalPaymentId = finalPaymentId || `pay_ns_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
        const expected = signHmac(`${orderId}|${finalPaymentId}`, SERVER_SIGNING_KEY);
        finalSignature = expected;
        verified = true;
      } else {
        const secret = order.sandboxMode ? SERVER_SIGNING_KEY : (process.env.RAZORPAY_KEY_SECRET || '');
        const expected = signHmac(`${orderId}|${paymentId}`, secret);
        verified = safeEqualHex(expected, signature);
      }

      const now = new Date().toISOString();
      if (!verified) {
        order.status = 'failed';
        order.updatedAt = now;
        writeLedger(ledger);
        res.status(400).json({ verified: false, error: 'Payment signature verification failed.' });
        return;
      }

      order.status = 'verified';
      order.paymentId = finalPaymentId;
      order.signature = finalSignature;
      order.updatedAt = now;

      const verificationProof = signHmac(`ENROLL:${req.user!.uid}:${courseId}:${finalPaymentId}`);
      ledger.enrollments[`${req.user!.uid}:${courseId}`] = {
        userId: req.user!.uid,
        courseId,
        source: 'razorpay',
        paymentId: finalPaymentId,
        verificationProof,
        status: 'active',
        verifiedAt: now,
      };
      writeLedger(ledger);

      res.json({
        verified: true,
        orderId,
        paymentId: finalPaymentId,
        razorpaySignature: finalSignature,
        verificationProof,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Verification error' });
    }
  });

  app.post('/api/payments/mark-failed', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const orderId = String(req.body?.orderId || '');
    const ledger = readLedger();
    const order = ledger.payments[orderId];
    if (order && order.userId === req.user!.uid) {
      order.status = 'failed';
      order.updatedAt = new Date().toISOString();
      writeLedger(ledger);
    }
    res.json({ ok: true });
  });

  app.post('/api/payments/refund-request', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const orderId = String(req.body?.orderId || '');
    const ledger = readLedger();
    const order = ledger.payments[orderId];
    if (!order || order.userId !== req.user!.uid) {
      res.status(404).json({ error: 'Payment record not found.' });
      return;
    }
    if (order.status !== 'verified') {
      res.status(400).json({ error: 'Only verified payments can request a refund.' });
      return;
    }
    order.status = 'refund_requested';
    order.updatedAt = new Date().toISOString();
    writeLedger(ledger);
    res.json({ ok: true });
  });

  app.post('/api/payments/admin-refund', requireAuth, requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const orderId = String(req.body?.orderId || '');
    const userId = sanitizeId(req.body?.userId);
    const courseId = sanitizeId(req.body?.courseId);
    const ledger = readLedger();
    if (orderId && ledger.payments[orderId]) {
      ledger.payments[orderId].status = 'refunded';
      ledger.payments[orderId].updatedAt = new Date().toISOString();
    }
    if (userId && courseId && ledger.enrollments[`${userId}:${courseId}`]) {
      ledger.enrollments[`${userId}:${courseId}`].status = 'refunded';
    }
    writeLedger(ledger);
    res.json({ ok: true });
  });

  // Sync free/admin enrollment to server ledger for media access checks
  app.post('/api/enrollments/register-access', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const courseId = sanitizeId(req.body?.courseId);
    const targetUserId = sanitizeId(req.body?.userId) || req.user!.uid;
    const source = String(req.body?.source || 'free');
    const isFreeCourse = Boolean(req.body?.isFreeCourse);

    if (!courseId) {
      res.status(400).json({ error: 'courseId required.' });
      return;
    }

    if (source === 'admin') {
      if (!isVerifiedAdmin(req.user)) {
        res.status(403).json({ error: 'Only Admin can grant manual enrollment.' });
        return;
      }
    } else if (source === 'free') {
      if (!isFreeCourse || targetUserId !== req.user!.uid) {
        res.status(403).json({ error: 'Free access only allowed on free courses for the signed-in user.' });
        return;
      }
    } else {
      res.status(403).json({ error: 'Paid enrollments require server payment verification.' });
      return;
    }

    const ledger = readLedger();
    const proof = signHmac(`ENROLL:${targetUserId}:${courseId}:${source}`);
    ledger.enrollments[`${targetUserId}:${courseId}`] = {
      userId: targetUserId,
      courseId,
      source: source as 'free' | 'admin',
      verificationProof: proof,
      status: 'active',
      verifiedAt: new Date().toISOString(),
    };
    writeLedger(ledger);
    res.json({ ok: true, verificationProof: proof });
  });

  app.post('/api/enrollments/admin-revoke', requireAuth, requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const userId = sanitizeId(req.body?.userId);
    const courseId = sanitizeId(req.body?.courseId);
    if (!userId) {
      res.status(400).json({ error: 'userId required.' });
      return;
    }

    const ledger = readLedger();
    let removedCount = 0;
    if (courseId) {
      const key = `${userId}:${courseId}`;
      if (ledger.enrollments[key]) {
        delete ledger.enrollments[key];
        removedCount += 1;
      }
    } else {
      const prefix = `${userId}:`;
      for (const key of Object.keys(ledger.enrollments)) {
        if (key.startsWith(prefix)) {
          delete ledger.enrollments[key];
          removedCount += 1;
        }
      }
    }
    writeLedger(ledger);
    res.json({ ok: true, removedCount });
  });

  // --- Private Cloud Media Token & HTTP Range Streaming ---
  app.post('/api/media/access-token', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const mediaId = sanitizeId(req.body?.mediaId);
    const courseId = sanitizeId(req.body?.courseId);
    const isFreePreview = Boolean(req.body?.isFreePreview);
    const courseIsFree = Boolean(req.body?.courseIsFree);
    const enrollmentProof = String(req.body?.verificationProof || '');
    const paymentId = String(req.body?.paymentId || '');

    const ledger = readLedger();
    const media = ledger.media[mediaId];
    if (!media) {
      res.status(404).json({ error: 'Media asset not found in private cloud storage.' });
      return;
    }

    const isAdmin = isVerifiedAdmin(req.user);
    const serverEnrolled = ledger.enrollments[`${req.user!.uid}:${courseId}`]?.status === 'active';
    const hasValidRazorpayProof =
      Boolean(paymentId && enrollmentProof) &&
      safeEqualHex(signHmac(`ENROLL:${req.user!.uid}:${courseId}:${paymentId}`), enrollmentProof);
    const isImageParticipant =
      media.kind === 'image' && media.ownerId === req.user!.uid;

    if (!isAdmin && !isFreePreview && !courseIsFree && !media.isFree && !serverEnrolled && !hasValidRazorpayProof && !isImageParticipant) {
      res.status(403).json({ error: 'Enrollment required to access this restricted resource.' });
      return;
    }

    const ttlMs = media.kind === 'image' ? 365 * 24 * 60 * 60 * 1000 : 15 * 60 * 1000;
    const exp = Date.now() + ttlMs;
    const sig = signHmac(`MEDIA:${mediaId}:${req.user!.uid}:${exp}`);
    const token = Buffer.from(JSON.stringify({ mediaId, uid: req.user!.uid, exp, sig })).toString('base64url');
    res.json({
      streamUrl: `/api/media/stream/${mediaId}?token=${encodeURIComponent(token)}`,
      expiresAt: new Date(exp).toISOString(),
    });
  });

  app.get('/api/media/stream/:mediaId', (req: Request, res: Response) => {
    try {
      const mediaId = sanitizeId(req.params.mediaId);
      const tokenRaw = String(req.query.token || '');
      if (!mediaId || !tokenRaw) {
        res.status(401).json({ error: 'Signed media access token required.' });
        return;
      }

      const decoded = JSON.parse(Buffer.from(tokenRaw, 'base64url').toString('utf8')) as {
        mediaId: string;
        uid: string;
        exp: number;
        sig: string;
      };
      if (decoded.mediaId !== mediaId || Date.now() > decoded.exp) {
        res.status(403).json({ error: 'Expired or invalid media token.' });
        return;
      }
      const expected = signHmac(`MEDIA:${decoded.mediaId}:${decoded.uid}:${decoded.exp}`);
      if (!safeEqualHex(expected, decoded.sig)) {
        res.status(403).json({ error: 'Invalid media token signature.' });
        return;
      }

      const ledger = readLedger();
      const media = ledger.media[mediaId];
      if (!media || !fs.existsSync(media.diskPath)) {
        res.status(404).json({ error: 'Media file not found.' });
        return;
      }
      if (!media.diskPath.startsWith(MEDIA_ROOT + path.sep)) {
        res.status(403).json({ error: 'Invalid media location.' });
        return;
      }

      const stat = fs.statSync(media.diskPath);
      const fileSize = stat.size;
      const range = req.headers.range;

      res.setHeader('Cache-Control', 'private, no-store');
      res.setHeader('Accept-Ranges', 'bytes');

      if (range) {
        const parts = range.replace(/bytes=/, '').split('-');
        const start = parseInt(parts[0], 10);
        const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
        if (Number.isNaN(start) || start >= fileSize || end >= fileSize || start > end) {
          res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end();
          return;
        }
        const chunkSize = end - start + 1;
        res.writeHead(206, {
          'Content-Range': `bytes ${start}-${end}/${fileSize}`,
          'Content-Length': chunkSize,
          'Content-Type': media.mimeType || 'video/mp4',
        });
        fs.createReadStream(media.diskPath, { start, end }).pipe(res);
      } else {
        res.writeHead(200, {
          'Content-Length': fileSize,
          'Content-Type': media.mimeType || 'video/mp4',
        });
        fs.createReadStream(media.diskPath).pipe(res);
      }
    } catch {
      res.status(403).json({ error: 'Unauthorized media stream request.' });
    }
  });

  app.delete('/api/media/:mediaId', requireAuth, requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const mediaId = sanitizeId(req.params.mediaId);
    const ledger = readLedger();
    const media = ledger.media[mediaId];
    if (media) {
      if (media.diskPath.startsWith(MEDIA_ROOT + path.sep) && fs.existsSync(media.diskPath)) {
        fs.unlinkSync(media.diskPath);
      }
      delete ledger.media[mediaId];
      writeLedger(ledger);
    }
    res.json({ ok: true });
  });

  // --- Strictly Admin-Only Video Download (Saves to Phone Gallery / Downloads) ---
  const isPrivateOrLoopbackHost = (hostname: string): boolean => {
    const h = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
    if (!h || h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) {
      return true;
    }
    const ipVer = net.isIP(h);
    if (ipVer === 4) {
      const parts = h.split('.').map(Number);
      if (parts[0] === 10 || parts[0] === 127 || parts[0] === 0) return true;
      if (parts[0] === 169 && parts[1] === 254) return true;
      if (parts[0] === 192 && parts[1] === 168) return true;
      if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    } else if (ipVer === 6) {
      if (h === '::1' || h.startsWith('fe80:') || h.startsWith('fc') || h.startsWith('fd')) return true;
    }
    return false;
  };

  const toCloudinaryMp4Url = (rawUrl: string): string | null => {
    try {
      const u = new URL(rawUrl);
      if (!u.hostname.endsWith('res.cloudinary.com') || !u.pathname.includes('/video/upload/')) {
        return null;
      }
      if (/\.(webm|mkv|avi|mov)(\?.*)?$/i.test(u.pathname)) {
        u.pathname = u.pathname.replace(/\.(webm|mkv|avi|mov)$/i, '.mp4');
        return u.toString();
      }
      return null;
    } catch {
      return null;
    }
  };

  const sanitizeDownloadFileName = (rawTitle: string, fallbackExt: string): string => {
    const base = rawTitle
      .replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ')
      .replace(/\s+/g, '_')
      .replace(/^[._]+|[._]+$/g, '')
      .slice(0, 80) || 'next_step_video';
    const cleanExt = fallbackExt.startsWith('.') ? fallbackExt : `.${fallbackExt}`;
    return base.toLowerCase().endsWith(cleanExt.toLowerCase()) ? base : `${base}${cleanExt}`;
  };

  app.post('/api/media/admin-download-token', sensitiveLimiter, requireAuth, requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    try {
      const source = String(req.body?.source || '').trim();
      const title = String(req.body?.title || 'next_step_video').trim().slice(0, 120);
      if (!source || source.length > 2000) {
        res.status(400).json({ error: 'Valid video source required.' });
        return;
      }

      let mode: 'local' | 'remote' = 'remote';
      let localMediaId = '';
      let remoteUrl = '';
      let ext = '.mp4';

      const localMatch = source.match(/^\/api\/media\/stream\/([a-zA-Z0-9_\-]+)$/);
      if (localMatch) {
        mode = 'local';
        localMediaId = sanitizeId(localMatch[1]);
        const ledger = readLedger();
        const media = ledger.media[localMediaId];
        if (!media || !fs.existsSync(media.diskPath)) {
          res.status(404).json({ error: 'Video file not found on server.' });
          return;
        }
        ext = path.extname(media.diskPath) || '.mp4';
      } else {
        let parsed: URL;
        try {
          parsed = new URL(source);
        } catch {
          res.status(400).json({ error: 'Invalid video URL.' });
          return;
        }
        if ((parsed.protocol !== 'https:' && parsed.protocol !== 'http:') || isPrivateOrLoopbackHost(parsed.hostname)) {
          res.status(400).json({ error: 'Unsupported or restricted video host.' });
          return;
        }
        const cloudinaryMp4 = toCloudinaryMp4Url(parsed.toString());
        remoteUrl = cloudinaryMp4 || parsed.toString();
        const urlExt = path.extname(new URL(remoteUrl).pathname).toLowerCase();
        if (['.mp4', '.webm', '.mov', '.m4v', '.mkv'].includes(urlExt)) {
          ext = urlExt;
        }
      }

      const fileName = sanitizeDownloadFileName(title, ext);
      const exp = Date.now() + 5 * 60 * 1000;
      const payload = JSON.stringify({
        purpose: 'ADMIN_DOWNLOAD',
        uid: req.user!.uid,
        mode,
        localMediaId,
        remoteUrl,
        fallbackRemoteUrl: remoteUrl !== source && mode === 'remote' ? source : '',
        fileName,
        exp,
      });
      const encodedPayload = Buffer.from(payload, 'utf8').toString('base64url');
      const sig = signHmac(`ADMIN_DOWNLOAD:${encodedPayload}`);
      const token = `${encodedPayload}.${sig}`;
      res.json({
        downloadUrl: `/api/media/admin-download?token=${encodeURIComponent(token)}`,
        fileName,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to prepare admin download.' });
    }
  });

  app.get('/api/media/admin-download', async (req: Request, res: Response) => {
    try {
      const tokenRaw = String(req.query.token || '');
      const dotIdx = tokenRaw.lastIndexOf('.');
      if (dotIdx <= 0) {
        res.status(401).json({ error: 'Admin download token required.' });
        return;
      }
      const encodedPayload = tokenRaw.slice(0, dotIdx);
      const sig = tokenRaw.slice(dotIdx + 1);
      const expected = signHmac(`ADMIN_DOWNLOAD:${encodedPayload}`);
      if (!safeEqualHex(expected, sig)) {
        res.status(403).json({ error: 'Invalid admin download signature.' });
        return;
      }

      const decoded = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8')) as {
        purpose: string;
        uid: string;
        mode: 'local' | 'remote';
        localMediaId: string;
        remoteUrl: string;
        fallbackRemoteUrl?: string;
        fileName: string;
        exp: number;
      };
      if (decoded.purpose !== 'ADMIN_DOWNLOAD' || Date.now() > decoded.exp) {
        res.status(403).json({ error: 'Admin download link expired. Please click Download again.' });
        return;
      }

      const asciiFileName =
        decoded.fileName
          .replace(/[^\x20-\x7E]/g, '')
          .replace(/["\\;]/g, '_')
          .replace(/^_+|_+$/g, '') || 'next_step_video.mp4';
      const finalAsciiName = /\.[a-z0-9]{2,5}$/i.test(asciiFileName)
        ? asciiFileName
        : `${asciiFileName}${path.extname(decoded.fileName) || '.mp4'}`;
      const encodedUtf8Name = encodeURIComponent(decoded.fileName);

      res.setHeader('Cache-Control', 'private, no-store');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${finalAsciiName}"; filename*=UTF-8''${encodedUtf8Name}`,
      );

      if (decoded.mode === 'local') {
        const ledger = readLedger();
        const media = ledger.media[sanitizeId(decoded.localMediaId)];
        if (!media || !media.diskPath.startsWith(MEDIA_ROOT + path.sep) || !fs.existsSync(media.diskPath)) {
          res.status(404).json({ error: 'Media file not found.' });
          return;
        }
        const stat = fs.statSync(media.diskPath);
        res.setHeader('Content-Type', media.mimeType || 'video/mp4');
        res.setHeader('Content-Length', String(stat.size));
        fs.createReadStream(media.diskPath).pipe(res);
        return;
      }

      const fetchCandidate = async (candidateUrl: string): Promise<globalThis.Response | null> => {
        const u = new URL(candidateUrl);
        if ((u.protocol !== 'https:' && u.protocol !== 'http:') || isPrivateOrLoopbackHost(u.hostname)) {
          return null;
        }
        const upstream = await fetch(u.toString(), { redirect: 'follow' });
        if (!upstream.ok || !upstream.body) return null;
        return upstream;
      };

      let upstreamRes = await fetchCandidate(decoded.remoteUrl);
      if (!upstreamRes && decoded.fallbackRemoteUrl) {
        upstreamRes = await fetchCandidate(decoded.fallbackRemoteUrl);
      }
      if (!upstreamRes || !upstreamRes.body) {
        res.status(502).json({ error: 'Unable to fetch video file for download.' });
        return;
      }

      const contentType = upstreamRes.headers.get('content-type') || 'video/mp4';
      const contentLen = upstreamRes.headers.get('content-length');
      res.setHeader('Content-Type', contentType.startsWith('video/') ? contentType : 'video/mp4');
      if (contentLen) res.setHeader('Content-Length', contentLen);

      Readable.fromWeb(upstreamRes.body as unknown as NodeWebReadableStream).pipe(res);
    } catch {
      res.status(403).json({ error: 'Unauthorized download request.' });
    }
  });

  // --- LiveKit Classroom & Automatic Egress Recording ---
  app.get('/api/livekit/status', (_req: Request, res: Response) => {
    const livekitUrl = process.env.LIVEKIT_URL || '';
    const configured = Boolean(livekitUrl && process.env.LIVEKIT_API_KEY && process.env.LIVEKIT_API_SECRET);
    res.json({
      configured,
      livekitUrl: configured ? livekitUrl : null,
      mode: configured ? 'livekit-cloud' : 'in-app-webrtc-relay',
    });
  });

  app.post('/api/livekit/token', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (!req.user?.email_verified) {
        res.status(403).json({ error: 'Verified email required to join live classes.' });
        return;
      }
      const roomName = sanitizeId(req.body?.roomName);
      const courseId = sanitizeId(req.body?.courseId);
      const courseIsFree = Boolean(req.body?.courseIsFree);
      const participantName = String(req.body?.participantName || req.user.name || req.user.email || 'Student').slice(0, 80);

      if (!roomName || !courseId) {
        res.status(400).json({ error: 'roomName and courseId required.' });
        return;
      }

      const isAdmin = isVerifiedAdmin(req.user);
      const ledger = readLedger();
      const enrolled = ledger.enrollments[`${req.user.uid}:${courseId}`]?.status === 'active';

      if (!isAdmin && !courseIsFree && !enrolled) {
        res.status(403).json({ error: 'Only enrolled students can join this live classroom.' });
        return;
      }

      const apiKey = process.env.LIVEKIT_API_KEY;
      const apiSecret = process.env.LIVEKIT_API_SECRET;
      const livekitUrl = process.env.LIVEKIT_URL;

      if (apiKey && apiSecret && livekitUrl) {
        const at = new AccessToken(apiKey, apiSecret, {
          identity: req.user.uid,
          name: participantName,
          ttl: '4h',
        });
        at.addGrant({
          roomJoin: true,
          room: roomName,
          canPublish: true,
          canSubscribe: true,
          canPublishData: true,
          roomAdmin: isAdmin,
        });
        const jwt = await at.toJwt();
        res.json({
          token: jwt,
          livekitUrl,
          mode: 'livekit-cloud',
          role: isAdmin ? 'host' : 'student',
        });
        return;
      }

      // Built-in LiveKit-compatible room token when external LiveKit Cloud keys aren't set
      const relayToken = signHmac(`LK:${roomName}:${req.user.uid}:${isAdmin ? 'host' : 'student'}`);
      res.json({
        token: relayToken,
        livekitUrl: null,
        mode: 'in-app-webrtc-relay',
        role: isAdmin ? 'host' : 'student',
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to issue LiveKit token' });
    }
  });

  app.post('/api/livekit/start-live', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const liveClassId = sanitizeId(req.body?.liveClassId);
      const roomName = sanitizeId(req.body?.roomName);
      const courseId = sanitizeId(req.body?.courseId);
      const chapterId = sanitizeId(req.body?.chapterId);

      if (!liveClassId || !roomName || !courseId || !chapterId) {
        res.status(400).json({ error: 'Missing required live class fields.' });
        return;
      }

      const recordingId = `rec_${liveClassId}_${Date.now()}`;
      let egressId = `egress_srv_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;

      const livekitUrl = process.env.LIVEKIT_URL;
      const apiKey = process.env.LIVEKIT_API_KEY;
      const apiSecret = process.env.LIVEKIT_API_SECRET;

      if (livekitUrl && apiKey && apiSecret) {
        try {
          const egressClient = new EgressClient(livekitUrl, apiKey, apiSecret);
          const output = new EncodedFileOutput({
            fileType: EncodedFileType.MP4,
            filepath: `recordings/${courseId}/${recordingId}.mp4`,
          });
          const info = await egressClient.startRoomCompositeEgress(roomName, output);
          if (info?.egressId) {
            egressId = info.egressId;
          }
        } catch (egressErr) {
          console.warn('LiveKit Cloud Egress fallback to server recorder:', egressErr);
        }
      }

      // Prepare server recording destination file
      const recFilePath = resolveConfinedPath(RECORDINGS_DIR, `${recordingId}.webm`);
      if (fs.existsSync(recFilePath)) fs.unlinkSync(recFilePath);

      broadcastLiveSignal(liveClassId, 'live_started', { liveClassId, recordingId, egressId });

      res.json({
        ok: true,
        recordingId,
        egressId,
        recordingStatus: 'recording',
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to start live recording' });
    }
  });

  app.post('/api/livekit/end-live', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const liveClassId = sanitizeId(req.body?.liveClassId);
      const recordingId = sanitizeId(req.body?.recordingId);
      const egressId = String(req.body?.egressId || '');
      const courseId = sanitizeId(req.body?.courseId);
      const chapterId = sanitizeId(req.body?.chapterId);
      const title = String(req.body?.title || 'Live Class Recording').slice(0, 180);
      const durationSeconds = Math.max(1, Number(req.body?.durationSeconds || 0));

      if (!liveClassId || !recordingId || !courseId || !chapterId) {
        res.status(400).json({ error: 'Missing required fields to finalize recording.' });
        return;
      }

      const livekitUrl = process.env.LIVEKIT_URL;
      const apiKey = process.env.LIVEKIT_API_KEY;
      const apiSecret = process.env.LIVEKIT_API_SECRET;
      if (livekitUrl && apiKey && apiSecret && egressId && !egressId.startsWith('egress_srv_')) {
        try {
          const egressClient = new EgressClient(livekitUrl, apiKey, apiSecret);
          await egressClient.stopEgress(egressId);
        } catch {
          // Continue finalizing local server capture
        }
      }

      const recFilePath = resolveConfinedPath(RECORDINGS_DIR, `${recordingId}.webm`);
      let fileSizeBytes = 0;
      let finalStatus: 'completed' | 'failed' = 'failed';
      let storagePath = '';

      if (fs.existsSync(recFilePath)) {
        const stat = fs.statSync(recFilePath);
        fileSizeBytes = stat.size;
        if (fileSizeBytes > 0) {
          finalStatus = 'completed';
          const mediaId = recordingId;
          const ledger = readLedger();
          ledger.media[mediaId] = {
            mediaId,
            kind: 'recording',
            ownerId: req.user!.uid,
            courseId,
            chapterId,
            isFree: false,
            fileName: `${title.replace(/[^a-zA-Z0-9_\- ]/g, '').trim() || recordingId}.webm`,
            mimeType: 'video/webm',
            sizeBytes: fileSizeBytes,
            diskPath: recFilePath,
            createdAt: new Date().toISOString(),
          };
          writeLedger(ledger);
          storagePath = `/api/media/stream/${mediaId}`;
        }
      }

      broadcastLiveSignal(liveClassId, 'live_ended', { liveClassId, recordingId, status: finalStatus });

      res.json({
        ok: true,
        recordingId,
        status: finalStatus,
        storagePath,
        fileSizeBytes,
        durationSeconds,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to finalize recording' });
    }
  });

  // SSE endpoint for real-time live classroom controls (mute/unmute, screen share, live status)
  app.get('/api/live/events/:liveClassId', (req: Request, res: Response) => {
    const liveClassId = sanitizeId(req.params.liveClassId);
    if (!liveClassId) {
      res.status(400).end();
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    if (!liveRoomClients.has(liveClassId)) {
      liveRoomClients.set(liveClassId, new Set());
    }
    liveRoomClients.get(liveClassId)!.add(res);
    res.write(`event: connected\ndata: ${JSON.stringify({ liveClassId })}\n\n`);

    req.on('close', () => {
      const set = liveRoomClients.get(liveClassId);
      if (set) {
        set.delete(res);
        if (set.size === 0) liveRoomClients.delete(liveClassId);
      }
    });
  });

  app.post('/api/live/signal/:liveClassId', requireAuth, requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const liveClassId = sanitizeId(req.params.liveClassId);
    const event = String(req.body?.event || 'host_control');
    const payload = typeof req.body?.payload === 'object' && req.body.payload ? req.body.payload : {};
    broadcastLiveSignal(liveClassId, event, payload);
    res.json({ ok: true });
  });

  // SEO endpoints: robots.txt and sitemap.xml using APP_URL or current host
  app.get('/robots.txt', (req: Request, res: Response) => {
    const baseUrl = (process.env.APP_URL || `${req.protocol}://${req.get('host') || 'nextstep.in'}`).replace(/\/+$/, '');
    res.type('text/plain').send(`User-agent: *\nAllow: /\nDisallow: /api/\nSitemap: ${baseUrl}/sitemap.xml\n`);
  });

  app.get('/sitemap.xml', (req: Request, res: Response) => {
    const baseUrl = (process.env.APP_URL || `${req.protocol}://${req.get('host') || 'nextstep.in'}`).replace(/\/+$/, '');
    const today = new Date().toISOString().split('T')[0];
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${baseUrl}/</loc>
    <lastmod>${today}</lastmod>
    <changefreq>daily</changefreq>
    <priority>1.0</priority>
  </url>
  <url>
    <loc>${baseUrl}/?view=all_courses</loc>
    <lastmod>${today}</lastmod>
    <changefreq>daily</changefreq>
    <priority>0.9</priority>
  </url>
</urlset>`;
    res.type('application/xml').send(xml);
  });

  // Mount Vite middleware in dev or serve static dist in production
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(path.resolve(__dirname, 'dist', 'index.html'));
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.resolve(__dirname, 'dist')));
    app.get('/{*splat}', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(__dirname, 'dist', 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`NEXT STEP server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
