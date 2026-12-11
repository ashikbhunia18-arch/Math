export type Language = 'bn' | 'en';

export type ClassLevel =
  | 'Class 5'
  | 'Class 6'
  | 'Class 7'
  | 'Class 8'
  | 'Class 9'
  | 'Class 10'
  | 'Class 11'
  | 'Class 12';

export const CLASS_LEVELS: ClassLevel[] = [
  'Class 5',
  'Class 6',
  'Class 7',
  'Class 8',
  'Class 9',
  'Class 10',
  'Class 11',
  'Class 12',
];

export const ADMIN_EMAIL = 'mathclass065@gmail.com';

// Blueprint-synchronized validation limits
export const VALIDATION_LIMITS = {
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  ID_MAX: 128,
  NAME_MAX: 120,
  TITLE_MAX: 160,
  TITLE_BN_MAX: 200,
  DESCRIPTION_MAX: 3000,
  SHORT_TEXT_MAX: 500,
  MESSAGE_MAX: 3000,
  MAX_PRICE: 500000,
};

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL?: string;
  role: 'student' | 'admin';
  classLevel?: string;
  phone?: string;
  preferredLanguage: Language;
  emailVerified: boolean;
  authProvider?: string;
  lastLoginAt?: unknown;
  loginCount?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Course {
  id: string;
  title: string;
  titleBn?: string;
  classLevel: ClassLevel;
  subject: string;
  subjectBn?: string;
  teacherName: string;
  description: string;
  descriptionBn?: string;
  thumbnailUrl?: string;
  durationLabel?: string;
  price: number;
  isFree: boolean;
  isPublished: boolean;
  isPopular?: boolean;
  validityDays?: number;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Chapter {
  id: string;
  courseId: string;
  title: string;
  titleBn?: string;
  orderIndex: number;
  description?: string;
  isPublished?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Lesson {
  id: string;
  courseId: string;
  chapterId: string;
  title: string;
  titleBn?: string;
  orderIndex: number;
  durationSeconds?: number;
  isFreePreview: boolean;
  isPublished?: boolean;
  videoStoragePath: string;
  videoMimeType?: string;
  videoFileName?: string;
  videoSizeBytes?: number;
  thumbnailUrl?: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Enrollment {
  id: string;
  userId: string;
  courseId: string;
  status: 'active' | 'expired' | 'refunded';
  source: 'free' | 'razorpay' | 'admin';
  paymentId?: string;
  verificationProof?: string;
  expiresAt?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PaymentRecord {
  id: string;
  userId: string;
  userName?: string;
  userEmail?: string;
  courseId: string;
  courseTitle?: string;
  amount: number;
  currency: string;
  method: 'upi' | 'card' | 'netbanking';
  razorpayOrderId: string;
  razorpayPaymentId?: string;
  razorpaySignature?: string;
  status: 'created' | 'verified' | 'failed' | 'refund_requested' | 'refunded';
  refundReason?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LiveClass {
  id: string;
  courseId: string;
  chapterId: string;
  title: string;
  titleBn?: string;
  teacherName?: string;
  scheduledAt: string;
  status: 'scheduled' | 'live' | 'ended';
  roomName: string;
  sessionId?: string;
  egressId?: string;
  recordingStatus: 'idle' | 'recording' | 'processing' | 'completed' | 'failed';
  isScreenSharing?: boolean;
  hostMutedAll?: boolean;
  startedAt?: string;
  endedAt?: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Recording {
  id: string;
  liveClassId: string;
  courseId: string;
  chapterId: string;
  title: string;
  titleBn?: string;
  status: 'recording' | 'processing' | 'completed' | 'failed';
  isPublished: boolean;
  storagePath?: string;
  durationSeconds?: number;
  fileSizeBytes?: number;
  egressId?: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Doubt {
  id: string;
  userId: string;
  userName: string;
  courseId: string;
  chapterId: string;
  title: string;
  questionText: string;
  imageUrl?: string;
  status: 'open' | 'answered' | 'resolved';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DoubtReply {
  id: string;
  doubtId: string;
  ownerId?: string;
  userId: string;
  userName: string;
  senderRole: 'student' | 'admin';
  message: string;
  solutionImageUrl?: string;
  createdAt?: unknown;
}

export type SupportCategory =
  | 'Payment Problem'
  | 'Login Problem'
  | 'Course Access'
  | 'Video Problem'
  | 'Technical Problem'
  | 'Other';

export const SUPPORT_CATEGORIES: SupportCategory[] = [
  'Payment Problem',
  'Login Problem',
  'Course Access',
  'Video Problem',
  'Technical Problem',
  'Other',
];

export interface SupportTicket {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  category: SupportCategory;
  subject: string;
  description: string;
  imageUrl?: string;
  status: 'open' | 'in_progress' | 'closed';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SupportMessage {
  id: string;
  ticketId: string;
  ownerId?: string;
  userId: string;
  userName: string;
  senderRole: 'student' | 'admin';
  message: string;
  createdAt?: unknown;
}

export type MaterialType =
  | 'pdf_note'
  | 'chapter_note'
  | 'practice_sheet'
  | 'worksheet'
  | 'image_resource';

export interface StudyMaterial {
  id: string;
  courseId: string;
  chapterId: string;
  title: string;
  titleBn?: string;
  materialType: MaterialType;
  fileUrl: string;
  fileName: string;
  isFree: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AppNotification {
  id: string;
  userId: string;
  type:
    | 'new_course'
    | 'new_video'
    | 'upcoming_live'
    | 'live_started'
    | 'recording_published'
    | 'payment_confirmed'
    | 'doubt_answered'
    | 'announcement';
  title: string;
  titleBn?: string;
  message: string;
  messageBn?: string;
  isRead: boolean;
  linkView?: string;
  createdAt?: unknown;
}

export interface Announcement {
  id: string;
  title: string;
  titleBn?: string;
  body: string;
  bodyBn?: string;
  isPinned: boolean;
  isPublished: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LessonProgress {
  id: string;
  userId: string;
  courseId: string;
  lessonId: string;
  watchedSeconds: number;
  durationSeconds: number;
  completed: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AttendanceRecord {
  id: string;
  liveClassId: string;
  courseId: string;
  userId: string;
  userName: string;
  userEmail?: string;
  status: 'present' | 'left';
  joinedAt?: unknown;
  updatedAt?: unknown;
}

export interface LiveChatMessage {
  id: string;
  liveClassId: string;
  userId: string;
  userName: string;
  senderRole: 'student' | 'admin';
  isQuestion: boolean;
  isMuted?: boolean;
  message: string;
  createdAt?: unknown;
}

export interface WebsiteSettings {
  id: string;
  siteName: string;
  tagline: string;
  taglineBn?: string;
  supportEmail?: string;
  supportPhone?: string;
  officeAddress?: string;
  defaultLanguage: Language;
  updatedAt?: unknown;
}

export type AppView =
  | 'home'
  | 'all_courses'
  | 'course_detail'
  | 'my_courses'
  | 'live_classes'
  | 'live_classroom'
  | 'recorded_classes'
  | 'free_classes'
  | 'doubts'
  | 'study_materials'
  | 'notifications'
  | 'support'
  | 'account'
  | 'dashboard'
  | 'admin_dashboard'
  | 'admin_courses'
  | 'admin_add_course'
  | 'admin_video_upload'
  | 'admin_live_classes'
  | 'admin_recorded_classes'
  | 'admin_students'
  | 'admin_enrollments'
  | 'admin_payments'
  | 'admin_doubts'
  | 'admin_materials'
  | 'admin_support'
  | 'admin_notifications'
  | 'admin_announcements'
  | 'admin_settings'
  | 'admin_profile';
