# Frontend review: Utenti e studi
Verdict: APPROVED. No blockers.

Evidence (diff + results, suites not re-run):
- Admin only: `sections.ts` marks `admin` as `adminOnly`. `sectionsForRole` and `moreSectionsFor(compact, role)` feed Sidebar and MorePage. The bottom bar is unchanged. Route `/utenti` is wrapped in `RequireAdmin`, which renders a 403 view for non-admins. The backend enforces roles too.
- Forced change: `Session.mustChangePassword` (old stored sessions read as false). `RequireAuth` redirects to `/imposta-password`, a top-level route outside the shell. `ForcedPasswordPage` has a logout button. `ChangePasswordForm` stores the fresh token via `replaceSession`. `http.ts` turns a 403 `PASSWORD_CHANGE_REQUIRED` into a flagged session, and `AuthProvider` reloads it. `safeNext` blocks open redirects and loops.
- Temporary password: `TemporaryPasswordDialog` shows it once in monospace with a copy button and a select fallback. Escape, outside click and the corner x do not close it. The mutations use `gcTime: 0`. Expiry and a warning are shown.
- Deactivation: `ConfirmDialog` states immediate loss of access and push removal. The studio variant shows the affected user count. Reactivation is available. Reset has a confirmation. Self-protections are disabled in the UI.
- i18n (`admin` namespace, registered) and design-system components and tokens are used. Light and dark mode are covered by the e2e specs.
- Tests: unit, mock handler, and e2e (4 projects, axe). Recorded gates: lint, typecheck, check:gaps and build pass. Unit 628/629, and the one flaky failure was fixed and its directory re-run 29/29 (test-only change). e2e 295 passed. The single failure is a PWA scope assertion tied to the private port 4181, unrelated to this change.

Non-blocking: manual `./dev.sh` check not done (stated in the results).
