# Vite+ toolchain standard

Status: required toolchain direction for Profily. The repository still has transitional Biome scripts/dependencies until M0 (#13) completes the pinned Vite+ migration and CI parity check; this document defines the target, not a claim that migration has already shipped.

## Standard

Adopt [Vite+](https://viteplus.dev/) and its `vp` CLI as the unified JavaScript/TypeScript toolchain. Use one root `vite.config.ts` for shared lint/format/test/task configuration where supported.

- `vp fmt` / `vp fmt --write`: formatting through Oxfmt.
- `vp lint`: linting through Oxlint.
- `vp check`: combined formatting, linting and configured type checks. Enable type-aware lint and type-check options; verify the command actually performs each enabled check.
- `vp test`: Vitest-powered tests after the existing test suites have been migrated and validated.
- `vp run`: dependency-aware monorepo task execution/caching where useful.
- `vp install` / `vp toolchain`: reproducible package/toolchain management and version inspection.

## Replacement boundary

Vite+ replaces Biome for formatting/linting and may replace overlapping JS/TS formatting, lint, test orchestration and task-runner tools after parity is demonstrated. Remove Biome rather than maintaining two competing format/lint authorities. Do not blindly replace test runners before migrating their semantics and proving parity.

Profily's web app is Next.js, not a Vite application. Keep Next.js-specific dev/build/export commands and verify compatibility with Next.js before changing those commands. Vite+ does not replace Next.js, Azure Functions tooling/runtime, Terraform, Azure deployment tooling, database migration tooling or browser infrastructure. Keep TypeScript compiler checks where needed for Next.js and package build semantics until Vite+'s configured type-check path has demonstrated equivalent coverage.

## Migration and CI acceptance

1. Pin a compatible Vite+ release and supported Node version; record `vp --version` and `vp toolchain` in CI evidence.
2. Add root configuration and configure Oxfmt/Oxlint plus type-aware/type-check options.
3. Run old Biome and new Vite+ checks on the same source tree; review differences and resolve them without weakening rules.
4. Migrate existing Node test suites only where required; retain their current assertions/coverage during transition.
5. Update package scripts, lockfile, CI and contributor docs together.
6. Remove Biome dependency/config/scripts only after Vite+ parity is green and CI uses Vite+ as the sole formatting/lint authority.
7. Keep framework-specific build, cloud integration, physical browser and production acceptance checks independent; `vp check` is not proof of runtime correctness.

No toolchain migration permits dummy data outside CI or any fallback path.
