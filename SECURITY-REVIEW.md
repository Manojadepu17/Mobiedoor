# MobieDoor Consolidated Release Review

## Scope

Read-only review of the consolidated MobieDoor release scope: Phase 3, Phase 4A, Phase 4B, and Phase 4C-1.

The documentation report was updated without changing application code or environment values. The existing repository worktree already contains separate uncommitted application and test changes. No production endpoints or databases were contacted. No migrations, staging, commits, pushes, merges, or deployments were performed.

The local review was performed on `feature/catalogue-reliability-phase-3`.

## Security findings

| Severity | Files | Lines | Finding / status | Confidence |
|---|---|---|---|---|
| Low | `apps/frontend/vercel.json` | 54-55 | `Content-Security-Policy-Report-Only` is retained but not enforced. This is a current defense-in-depth limitation, not evidence of a confirmed exploit. | 10/10 |

No confirmed application-code Critical or High severity finding was identified in the locally reviewed implementation.

## Phase completion

### Phase 3 - Catalogue reliability

**Status: COMPLETE locally.**

- Catalogue responses are validated before cache replacement.
- Complete multi-page catalogue responses replace the previous localStorage snapshot.
- Invalid, incomplete, timed out, or failed responses do not overwrite the last-known-good snapshot.
- Cache expiry and the per-query item cap are enforced.
- Duplicate IDs and slugs, inconsistent page metadata, missing fields, invalid prices and stock values, invalid URLs, and incomplete catalogues are rejected.
- React Query and network/HTTP retry behavior is covered.
- Product-image URL validation and image fallback behavior are covered.

### Phase 4A - Authentication and recovery

**Status: COMPLETE locally.**

- Login and registration duplicate submissions are guarded.
- Authentication failures and database dependencies have bounded, generic recovery behavior.
- Authentication recovery tests preserve public catalogue state.
- Unknown users and incorrect passwords use dummy/real bcrypt verification paths with equivalent invalid-credential responses.

### Phase 4B - Session and login reliability

**Status: COMPLETE locally.**

- Session cookies use HttpOnly cookies.
- Production cookies use SameSite=None and Secure.
- Expired and inactive sessions are rejected and cleaned up.
- Login request, login-failure, registration, setup, public-mutation, and admin-mutation limiters are preserved.
- Login request and login-failure limits are independently bounded.

### Phase 4C-1 - Database integration

**Status: COMPLETE locally against `mobiedoor_test`.**

- The database suite was run only against verified `localhost:3306/mobiedoor_test`.
- Twenty-five authenticated database workflow tests passed.
- Five initial setup integration tests passed.
- Password change and session revocation, rollback, Staff authorization, administrator self-session revocation, and last-active-Founder/Admin protection passed.
- The integration suite cleaned only tracked fixture data and passed 30/30 tests.
- No production database or production mutation API was used.

### Phase 4C-2 - Proxy trust and client IP

**Status: REMOVED FROM THE CONSOLIDATED RELEASE; RUNTIME-UNVERIFIED; DEFERRED.**

Current deployed configuration:

- Render `TRUST_PROXY=1`
- `ORIGIN_SECRET` absent from the deployed backend configuration

Excluded proposed configuration:

- Render `TRUST_PROXY=0` or `false`
- Matching `ORIGIN_SECRET` values in Render and Vercel

Do not change the deployed environment variables until a separately approved release. Current Vercel Previews use the existing production Render backend and are not isolated staging environments. They must not be used to validate or exercise the proposed proxy configuration against production.

Removed from this release:

- The dedicated client-IP resolver and its test file.
- Origin-secret production requirements and timing-safe secret comparison.
- Vercel route/header transforms that inject `x-origin-secret`.
- The origin-secret environment-example entries.
- Custom limiter wrappers that replace express-rate-limit's normal IP handling.

Remaining runtime assumptions and blockers:

- Render/Cloudflare must overwrite or sanitize client-supplied `CF-Connecting-IP`.
- Vercel must delete client-supplied `x-origin-secret`, expand `ORIGIN_SECRET`, and leave the correct visitor IP in XFF.
- Safe runtime verification requires an isolated test backend or another explicitly approved non-production arrangement.
- The live Vercel-to-Render header chain must not be tested against the production Render backend through Preview.

## Locally verified validation

| Check | Result |
|---|---|
| Frontend tests | 12 files passed, 106 tests passed |
| Backend unit tests | 65 passed, 2 database-gated placeholders skipped |
| Database integration tests | 30 passed, 0 failed |
| Backend TypeScript typecheck | Passed |
| Frontend TypeScript typecheck | Passed |
| Backend production build | Passed |
| Frontend production build | Passed with process-only `VITE_API_URL=/api` |
| Prisma schema validation | Passed |
| Vercel JSON parsing | Both configuration files parsed successfully |
| `git diff --check` | Passed |

The frontend initial build failure without `VITE_API_URL=/api` is an intentional production configuration guard. The process-only build setting was removed afterward and no `.env` file was changed.

Two backend database placeholders remain skipped in an invocation that does not set `TEST_DATABASE_URL`. They were separately executed successfully against `mobiedoor_test`.

## Remaining proxy blockers

1. Confirm that public Render ingress overwrites or rejects client-supplied `CF-Connecting-IP`.
2. Confirm Vercel deletes an incoming `x-origin-secret` and injects the environment value.
3. Confirm the first XFF address is Vercel's original visitor IP.
4. Use an isolated test backend for direct Render, Vercel-rewritten, forged-header, missing-header, and invalid-origin-secret verification.
5. Defer setting matching `ORIGIN_SECRET` values in Render and Vercel until explicit approval.
6. Defer setting Render `TRUST_PROXY=0` or `false` until explicit approval.

Until safe runtime verification is available and the release is explicitly approved, Phase 4C-2 is deferred. Its implementation is not included in the consolidated release.

## Production configuration that must remain unchanged

No production environment variables should be changed for this implementation until the separate release approval.

Current deployed proxy configuration:

- Render `TRUST_PROXY=1`
- `ORIGIN_SECRET` absent

The following proposed values are not yet deployed:

- Render `TRUST_PROXY=0` or `false`
- Matching `ORIGIN_SECRET` values in Render and Vercel

The following existing application behavior should not be altered during release:

- The frontend uses the Vercel `/api/*` rewrite to Render.
- The active Vercel Root Directory is `apps/frontend`.
- `/api/<suffix>` continues to map to Render `/<suffix>`.
- Non-API frontend routes continue to rewrite to `/index.html`.
- Existing response security headers are retained.
- Production authentication cookies remain HttpOnly.
- Production cookies remain SameSite=None and Secure.
- Existing login, registration, setup, public-mutation, and admin-mutation protections remain enabled.
- IPv6 subnet aggregation is out of scope and must not be added as part of this work.

## Coordinated environment variables

No origin-secret or proxy-trust environment change belongs to the consolidated release.

The deferred Phase 4C-2 variables are listed only as future, separately approved work:

### Render backend

Deferred future values after separately approved verification:

- `DATABASE_URL`
- `FRONTEND_URL=https://...`
- `NODE_ENV=production`
- `TRUST_PROXY=0`
- `ORIGIN_SECRET`
- `CLOUDINARY_CLOUD_NAME`
- `CLOUDINARY_API_KEY`
- `CLOUDINARY_API_SECRET`

Provisioning-only:

- `ADMIN_NAME`
- `ADMIN_EMAIL`
- `ADMIN_PASSWORD`
- `INITIAL_SETUP_SECRET`

`PORT` is supplied by Render. `TEST_DATABASE_URL` is test-only and must never be present in production.

### Vercel frontend

Deferred future values after separately approved verification:

- `VITE_API_URL=/api`
- `ORIGIN_SECRET`, matching the Render backend secret

Do not place `ORIGIN_SECRET` in `VITE_*` variables or frontend source. Vercel uses it in request-time route configuration to inject `x-origin-secret`. No proposed environment value should be changed until approval.

The backend and root `.env.example` files contain local development placeholders only. No origin secret is required by the consolidated release. Future Phase 4C-2 values must be entered only in the appropriate hosting secret/configuration manager after separate approval.

## Consolidated release checklist

- [ ] **BLOCKED:** Obtain explicit approval for the Phase 4C-2 proxy release.
- [ ] **BLOCKED:** Obtain a safe isolated verification backend; do not use the production Render backend through Preview.
- [ ] **BLOCKED:** Complete direct and Vercel proxy runtime verification without contacting production.
- [ ] Confirm the Vercel project Root Directory is `apps/frontend`.
- [ ] Only after approval: set Vercel `VITE_API_URL=/api`.
- [ ] Only after approval: set matching Vercel and Render `ORIGIN_SECRET` values.
- [ ] Only after approval: set Render `TRUST_PROXY=0`.
- [ ] Confirm production `DATABASE_URL`, `FRONTEND_URL`, and `NODE_ENV`.
- [ ] Confirm Cloudinary production variables are configured.
- [ ] Confirm proxy and origin-secret behavior only in the approved isolated environment.
- [ ] Confirm direct `CF-Connecting-IP` behavior only in the approved isolated environment.
- [ ] Confirm Vercel XFF visitor-IP behavior only in the approved isolated environment.
- [ ] Run backend unit tests.
- [ ] Run frontend tests.
- [ ] Run both workspace typechecks.
- [ ] Run both production builds.
- [ ] Run `git diff --check`.
- [ ] Run the 30-test local database integration suite if the local database is available.
- [ ] Confirm Prisma migrations are applied only to the intended database.
- [ ] Confirm no `TEST_DATABASE_URL` points at production.
- [ ] Verify SPA and `/api/*` routing in the approved verification environment.
- [ ] Verify auth cookies and CORS origin behavior.
- [ ] Verify login, registration, setup, logout, and password-change session revocation.
- [ ] Verify rate limits for direct and Vercel paths.
- [ ] Verify product catalogue and image delivery.
- [ ] Record the deployment commit and hosting configuration values without recording secrets.

## Rollback checklist

Rollback means restoring the actual previously deployed configuration. The consolidated release uses the compatible deployed baseline: Render `TRUST_PROXY=1` and no deployed `ORIGIN_SECRET`.

- [ ] Stop or roll back the frontend deployment if `/api/*` routing or SPA fallback breaks.
- [ ] Restore the previously deployed backend revision if startup, authentication, session, or proxy IP behavior regresses.
- [ ] Restore the actual previous `TRUST_PROXY=1` setting and absence of `ORIGIN_SECRET`.
- [ ] Do not infer rollback values from proposed configuration; restore the verified deployed values captured before release.
- [ ] Do not reset or push database migrations as an immediate rollback mechanism.
- [ ] Preserve the database and restore from a verified backup only if a genuine data defect is confirmed.
- [ ] Disable provisioning or setup flows if the initial setup state or founder protection regresses.
- [ ] Verify login, session lookup, logout, password change, catalogue GET, and image delivery after rollback.
- [ ] Keep database URLs and secrets out of logs and review output.
- [ ] Review rate-limit behavior after a multi-instance or configuration rollback.

## Other remaining risks

- Express MemoryStore is process-local and not shared across Render instances.
- IPv6 exact-IP keys remain without approved subnet aggregation.
- The frontend cache cap is per-query snapshot, not a global browser-localStorage cap.
- Cloudinary orphan cleanup is not enabled and requires a future dry-run review.
- A future database migration or production-data operation requires a separate approved, database-scoped process.

## Conclusion

Phase 3, Phase 4A, Phase 4B, and Phase 4C-1 are locally complete and included in the consolidated release scope. Phase 4C-2 is excluded. Isolated safe runtime verification of Render `CF-Connecting-IP` and Vercel origin-secret/XFF behavior remains a separate future release blocker. Current Vercel Previews must not be used against the production Render backend for that verification.
