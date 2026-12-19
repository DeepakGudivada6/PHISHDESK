# PhishDesk Security Specification

## 1. Data Invariants
- Verified campus alerts (`/alerts/{alertId}`) are readable by anyone for campus safety, and writable exclusively by verified admins (`isAdmin()`).
- Scam reports (`/reports/{reportId}`) must have `reporterId == request.auth.uid`, start in `verdict: 'Pending Review'`, use server timestamps (`request.time`), and reject shadow fields. Only the submitting reporter or an admin can read/list a report.
- Only admins may update a report's `verdict` or `reviewerNotes`, and `reporterId` / `createdAt` remain immutable.
- AI scan records (`/scans/{scanId}`) and quiz attempts (`/quizAttempts/{attemptId}`) are strictly scoped to `ownerId == request.auth.uid` (or `isAdmin()`).
- User profiles (`/users/{uid}`) store no email/phone PII and can only be read/written by the owning UID or an admin.
- Admin markers (`/admins/{uid}`) cannot be created, updated, or deleted via client SDKs.
- All document IDs match `^[a-zA-Z0-9_\-]+$` (`<= 128` chars), and every string/number field enforces explicit type and boundary limits.

## 2. The "Dirty Dozen" Attack Payloads
1. **Unauthenticated Alert Publish**: Anonymous write to `/alerts/alert-hack` -> `PERMISSION_DENIED`.
2. **Non-Admin Alert Delete**: Regular verified student deletes `/alerts/alert-1` -> `PERMISSION_DENIED`.
3. **Identity Spoofing on Report**: Student A submits `/reports/r1` with `reporterId: "studentB"` -> `PERMISSION_DENIED`.
4. **State Shortcutting on Report**: Student submits `/reports/r2` with `verdict: "Confirmed Scam"` -> `PERMISSION_DENIED`.
5. **Shadow Field Injection**: Report payload includes `isVerified: true` -> `PERMISSION_DENIED`.
6. **Non-Admin Triage Verdict**: Student calls `updateDoc` on `/reports/r1` to set `verdict: "Safe"` -> `PERMISSION_DENIED`.
7. **Timestamp Forgery**: Report created with client timestamp instead of `serverTimestamp()` -> `PERMISSION_DENIED`.
8. **ID Poisoning**: Document ID longer than 128 characters or containing special chars (`../../evil`) -> `PERMISSION_DENIED`.
9. **Cross-User Report Scrape**: Student A calls `list` on `/reports` without `where('reporterId', '==', uid)` -> `PERMISSION_DENIED`.
10. **Cross-User Scan Read**: Student A calls `get` on `/scans/scan-of-studentB` -> `PERMISSION_DENIED`.
11. **Self-Assigned Admin**: Student writes `/admins/{uid}` with `{ enabled: true }` -> `PERMISSION_DENIED`.
12. **Unverified Admin Email Spoof**: Request with `email: "sathwikgundu70@gmail.com"` and `email_verified: false` -> `PERMISSION_DENIED`.
