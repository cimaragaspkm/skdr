# Security Spec — Sistem Surveilans EBS & Alert SKDR PKM Cimaragas

## 1. Data Invariants
1. Setiap dokumen (`profiles`, `skdrCases`, `alertRules`, `ebsReports`, `alertVerifications`) dimiliki secara eksklusif oleh `ownerId == request.auth.uid` dengan email terverifikasi (`request.auth.token.email_verified == true`).
2. Tidak ada pembacaan lintas pengguna; setiap `get` dan `list` wajib memverifikasi `resource.data.ownerId == request.auth.uid` (atau `userId == request.auth.uid` pada `/profiles/{userId}`).
3. Field `ownerId` dan `createdAt` bersifat immutable setelah pembuatan; `createdAt` dan `updatedAt` wajib memakai `request.time`.
4. Semua dokumen ID wajib memenuhi `^[a-zA-Z0-9_\-]+$` dan panjang <= 128 karakter.
5. Semua array (`manualWeeks`, `linkedCaseIds`) dibatasi ukurannya untuk mencegah serangan volume berlebih.
6. Field PII pasien (`alamat`, `noTelp`, `nikMasked`, `namaPasien`) terisolasi ketat kepada pemilik akun (`ownerId == request.auth.uid`).

## 2. "Dirty Dozen" Adversarial Payloads
1. Cross-user read on `/skdrCases/{id}` belonging to User B. -> DENIED
2. Blanket `list` query on `/ebsReports` without `where('ownerId', '==', uid)`. -> DENIED
3. Create `skdrCases` with spoofed `ownerId` matching another UID. -> DENIED
4. Update `ebsReports` injecting shadow field `isAdminApproved: true`. -> DENIED
5. Create `alertRules` with `manualWeeks` array exceeding 50 items. -> DENIED
6. Create `ebsReports` with unverified email token (`email_verified: false`). -> DENIED
7. Update `skdrCases` changing `ownerId` or `createdAt`. -> DENIED
8. Create `profiles/bad$id/extra` with invalid ID characters or >128 bytes. -> DENIED
9. Create `ebsReports` with client-spoofed `createdAt` != `request.time`. -> DENIED
10. Update `alertVerifications` setting `skdrStatus` to invalid enum `"bypassed"`. -> DENIED
11. Delete `alertVerifications` owned by another user. -> DENIED
12. Create `ebsReports` with `linkedCaseIds` size > 100 or `namaPasien` string > 160 chars. -> DENIED
