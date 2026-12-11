# NEXT STEP Security Specification (Phase 0)

## Data Invariants
1. **Verified Admin Boundary**: Only `request.auth.token.email == 'mathclass065@gmail.com' && request.auth.token.email_verified == true` grants Admin privileges. Unverified emails or any other email never passes `isAdmin()`.
2. **No Self-Assigned Roles**: Students creating `/users/{userId}` can only set `role: 'student'` and `uid == request.auth.uid`. Non-admins cannot mutate `role`, `uid`, or `email`.
3. **PII Isolation**: `/users/{userId}`, `/payments/{paymentId}`, and `/support_tickets/{ticketId}` contain PII (`email`, `phone`) and are strictly readable only by `isOwner` or `isAdmin()`.
4. **Paid Enrollment Integrity**: Students cannot create `'razorpay'` or `'admin'` enrollments without a server-issued 64-char HMAC `verificationProof`. Free enrollments strictly validate `get(/databases/$(database)/documents/courses/$(courseId)).data.isFree == true`.
5. **Immutable Audit & Ownership Fields**: `createdAt`, `userId`, `courseId`, and `razorpayOrderId` are immutable on update. Timestamps (`createdAt`, `updatedAt`) match `request.time`.
6. **Terminal State Locking**: Closed support tickets, resolved doubts, and refunded payments cannot be modified by students once terminal.
7. **ID & Payload Bounds**: Every document ID matches `^[a-zA-Z0-9_\-]+$` (`<= 128` chars), and every string field enforces explicit `.size()` limits to prevent storage/denial-of-wallet abuse.

## The Dirty Dozen Payloads
1. **Admin Role Escalation**: Student attempts `setDoc('/users/stu1', { ..., role: 'admin' })`. -> `PERMISSION_DENIED`
2. **Email Spoofing**: Unverified account with `email: 'mathclass065@gmail.com', email_verified: false` tries to create a course. -> `PERMISSION_DENIED`
3. **Ghost Field Injection (Shadow Update)**: Student updates `/users/stu1` with `{ displayName: 'A', isVerifiedAdmin: true }`. -> `PERMISSION_DENIED`
4. **Cross-User PII Read**: Student A calls `getDoc('/users/stuB')`. -> `PERMISSION_DENIED`
5. **Fake Paid Enrollment Bypass**: Student creates `/enrollments/e1` with `source: 'free'` pointing to a paid course (`isFree: false`). -> `PERMISSION_DENIED`
6. **Direct Razorpay Enrollment Spoof**: Student creates `/enrollments/e2` with `source: 'razorpay'` and empty `verificationProof`. -> `PERMISSION_DENIED`
7. **Orphaned Doubt Submission**: Student creates `/doubts/d1` referencing a non-existent `courseId`. -> `PERMISSION_DENIED`
8. **Unauthenticated Payment Scraping**: Unauthenticated user or other student queries `list` on `/payments`. -> `PERMISSION_DENIED`
9. **Closed Ticket Tampering**: Student edits `status` back to `'open'` on a `'closed'` support ticket. -> `PERMISSION_DENIED`
10. **ID Poisoning**: Attacker writes `/doubts/<200-char-invalid-id>` or `../evil`. -> `PERMISSION_DENIED`
11. **Timestamp Forgery**: Student writes `/doubts/d2` with backdated `createdAt` not equal to `request.time`. -> `PERMISSION_DENIED`
12. **Unpublished Recording Access**: Student reads `/recordings/rec1` where `isPublished == false`. -> `PERMISSION_DENIED`
