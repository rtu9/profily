# Production readiness status

## Status

The repository has been repaired to remove the known code-level blockers that were identifiable without installing dependencies or calling external providers. It is **release-candidate code, not externally certified production** until the remaining gates below pass in an environment with package/network/cloud access.

## Fixed in this pass

- Candidate dashboard no longer uses demo storage in production mode. It loads authenticated profile settings, application history, completion and current attestations from the API; discoverability and auto-apply settings persist server-side.
- Recruiter search no longer uses demo storage in production mode. It searches only discoverable candidates, returns recruiter-visible fields, supports current-verification filtering and persists recruiter hide/blacklist actions.
- Google onboarding now sends the selected persona through OAuth, persists the immutable role, signs the resulting role into the session and redirects to the correct product area.
- Admin forms for Dodo credentials, BGV settings, plans, plan versions, coupons and verification commercial settings now submit correctly.
- Broken API entrypoint imports were fixed (`functions/portals` did not exist; `../http` was the wrong path).
- Branding/contact/social configuration is public configuration rather than operator identity in source.
- Responsive semantic navigation, mobile menu, skip link, footer, theme selector and optional feedback actions were added.
- X feedback uses X intent URLs. LinkedIn uses only the supported URL-sharing flow and does not pretend arbitrary post text can be prefilled.
- CI environment variable typos were fixed and CI now uses the committed lockfile via `npm ci`.
- Playwright coverage now includes desktop and Pixel 7 projects plus onboarding, candidate, recruiter, theme, navigation and footer smoke checks.
- The repository contract now statically guards the new branding/navigation/feedback and production-vs-demo wiring requirements.
- Verification purchase/checkout is limited to approved recruiter identities; verifier work is limited to approved verifier identities.
- Verifier onboarding now creates its required profile, and admin moderation can approve/suspend/reject recruiter and verifier access.
- Admin profile-schema management now has API and UI coverage rather than a dead/navigation-only surface.
- Docker and production deployment workflow now forward optional contact/social/default-theme configuration, and the production workflow uses `npm ci`.

## Offline checks executed here

- Node: v22.16.0.
- npm: 10.9.2.
- Parsed all 84 `.ts`/`.tsx` files with the TypeScript compiler API: **0 syntax errors**.
- `node --experimental-strip-types scripts/verify-repo-contract.ts`: **passed**.
- Relative-import audit found no unexpected missing source module; the only unresolved paths are generated files (`.next/types/routes.d.ts` and Prisma generated client) that appear after their normal generation steps.
- Admin form audit found no `onSubmit` form file without a submit button.
- CI environment typo scan found no previously identified `APPP`/`SLLUG` misspellings.

## Gates that still must run before a production claim

1. `npm ci` — blocked in this execution environment by npm-registry DNS resolution (`EAI_AGAIN` for `registry.npmjs.org`), so installed-dependency checks could not be completed here.
2. `npm run lint`.
3. `npm run typecheck` (includes Prisma generation).
4. `npm test`.
5. `npm run build`.
6. `npm run test:e2e`.
7. Validate the committed SQL Server migration against a real development SQL Server and then run `prisma migrate deploy` on the target.
8. Run Terraform formatting/init/validate/plan with the real Terraform CLI.
9. Validate Static Web Apps + Azure Functions workspace packaging with generated Prisma runtime artifacts.
10. Run Google OAuth end-to-end with the real OAuth project. Gmail restricted-scope functionality requires the applicable Google verification/security approval before a public launch that uses that scope.
11. Run Dodo checkout/webhook/refund flows in test mode. Verifier third-party disbursement remains intentionally capability-gated until Dodo provides the owner a documented Distribution recipient/send interface; no undocumented endpoint should be invented.
12. Run the production deploy dry-run, then the real Azure deployment only after all gates are green.

## Deployment rule

Do not describe the release as production-certified until every required dependency, migration, provider and cloud gate above has an actual passing result recorded in the handoff.

CI/source hosting is provider-neutral: do not add source-host repository owner/name or other CI-provider identifiers to application `.env` configuration. CI may derive the provider-neutral `WORKER_IMAGE` from its own runtime context before invoking deployment; repository identity is never application configuration.
