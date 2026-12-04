# Security Specification — Thai Synonym Garden Firestore Rules

## 1. Data Invariants
1. **Identity Binding**: Every `LearnerResult` and `TestAttempt` document must set `uid == request.auth.uid` on create and keep `uid` immutable on update.
2. **Email Verification**: All writes require `request.auth != null && request.auth.token.email_verified == true`.
3. **Referential Integrity**: Every `TestAttempt` must reference an existing `/learnerResults/{learnerId}` document owned by the same `request.auth.uid`.
4. **Immutable Attempt Logs**: `TestAttempt` records are append-only (`update` and `delete` forbidden for regular users).
5. **Temporal Integrity**: `createdAt` and `updatedAt` must equal `request.time`; `createdAt` is immutable on update.
6. **PII Isolation**: No email, phone number, or home address fields are stored or permitted in `learnerResults` or `testAttempts`.
7. **Volumetric & Type Bounds**: `displayName` is 1..60 chars, `schoolName` is 1..80 chars, `groupName` is 0..40 chars, percentages are 0..100, `modeSize` is in `[20, 100]`, `phase` is in `['pre', 'post']`, and IDs match `^[a-zA-Z0-9_\-]+$` (`<= 128` chars).
8. **Admin-Only Vocabulary Overrides (`WordOverride`)**: Only `isAdmin()` (`request.auth.token.email == 'siwapon.4748@gmail.com'` with `email_verified == true`) may `create`, `update`, or `delete` `/wordOverrides/{overrideId}`. `action` must be `'add' | 'edit' | 'delete'`, `catId` matches `^[a-zA-Z0-9_\-]+$` (`1..64`), `word` (`<= 80`), `targetWord` (`<= 80`), `reading` (`<= 120`), `meaning` (`<= 240`), `example` (`<= 320`), `updatedByUid == request.auth.uid`, and no raw email/PII fields are permitted.
9. **Visitor Feedback Board (`VisitorFeedback`)**: Verified signed-in users (`isVerifiedUser()`) may read and create `/visitorFeedback/{feedbackId}` entries bound to `uid == request.auth.uid` with `createdAt == request.time`, `displayName` (`1..60`), `schoolName` (`0..80`), `category` in `['praise', 'suggestion', 'vocabulary']`, integer `rating` (`1..5`), `message` (`1..500`), and strict field allowlist (no email PII). Updates are forbidden (`allow update: if false`), and deletion is restricted to the document owner (`existing().uid == request.auth.uid`) or `isAdmin()`.

## 2. The "Dirty Dozen+" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated Create**: Creating `/learnerResults/id1` without auth (`request.auth == null`).
2. **Unverified Email Create**: Creating `/learnerResults/id1` with `email_verified: false`.
3. **UID Spoofing**: Authenticated as `uidA` attempting to create `/learnerResults/id1` with `uid: "uidB"`.
4. **Shadow Field Injection**: Creating `/learnerResults/id1` with an extra undeclared field `isAdmin: true` or `email: "leak@example.com"`.
5. **Oversized DisplayName (DoW)**: Creating `/learnerResults/id1` with a 500-character `displayName`.
6. **Poisoned Document ID**: Creating `/learnerResults/bad..id$1` failing `^[a-zA-Z0-9_\-]+$`.
7. **Forged Timestamp**: Creating `/learnerResults/id1` with a client-supplied past timestamp instead of `request.time`.
8. **Score Range Tampering**: Creating `/learnerResults/id1` with `preScore: 999` or negative `exploredCount: -5`.
9. **Immutable Field Mutation**: Updating `/learnerResults/id1` to change `uid` or `createdAt`.
10. **Cross-Owner Update**: Authenticated as `uidB` attempting to update `uidA`'s `/learnerResults/id1`.
11. **Orphaned TestAttempt**: Creating `/testAttempts/att1` pointing to a non-existent `learnerId` or another user's `learnerId`.
12. **Attempt Tampering**: Attempting to `update` or `delete` an existing `/testAttempts/att1` document.
13. **Non-Admin Word Override**: Regular verified learner attempting to `create`, `update`, or `delete` `/wordOverrides/ov1`.
14. **Word Override PII/Oversize Injection**: Admin attempting to inject `updatedByEmail` or a 1000-char `meaning` into `/wordOverrides/ov1`.
15. **Feedback Spoofing / Oversized Message**: Creating `/visitorFeedback/fb1` with `uid` of another user, `rating: 99`, an email field, or a 600-char `message`.
16. **Unauthorized Feedback Delete**: Regular user `uidB` attempting to `delete` or `update` `uidA`'s `/visitorFeedback/fb1`.

