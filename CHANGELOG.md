# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

The project follows [Semantic Versioning](https://semver.org/). The current
generation of the app ("version 3") began with the 2024 React Router
reimplementation (3.0.0); the Create React App generation before it was 2.x,
and version 1 was the AngularJS/Django app in the `job-queue-api` repository.
Each release carries both a SemVer tag (`vX.Y.Z`) and a legacy date tag
(`release-YYYY-MM-DD`); both are kept. The `version` field in `package.json`
tracks the SemVer.

## [Unreleased]

### Security

- A `clb-collab-id` in the app's URL that is not a valid collab id is ignored,
  rather than used to build a redirect. A value such as `%09/evil.example`
  produced a redirect path of the form that recent React Router advisories
  describe as an open redirect.
- Updated `react-router-dom` to 6.30.6, which fixes an open redirect
  (Dependabot alert 190).

## [3.5.0] — 2026-12-09

This release lets administrators approve or decline each platform of a resource
request separately, creating the quotas as they do so, and updates dependencies
to fix security advisories.

### Added

- `codemeta.json`, for registration in the EBRAINS Knowledge Graph.

### Changed

- In the administration section, each platform of a resource request is
  approved or declined separately, so that, for example, SpiNNaker and
  BrainScaleS administrators can each decide on their own platform. Approving
  a platform creates its quota, with the requested limit or one set by the
  administrator, and a decline can be undone. A request is accepted when its
  first platform is approved, so its quota can be used straight away, and
  rejected when every platform is declined. Declined platforms are recorded in
  the request's description, which needs Job Queue API 2026D or later.
- The "under review" view of the administration section also lists accepted
  requests that still have a platform to decide, and each request shows the
  state of each requested platform.
- The code editor loads Monaco 0.58.0 from jsDelivr, the version of the
  `monaco-editor` dependency in `package.json`, instead of the default of
  `@monaco-editor/loader` (0.55.1), whose bundled DOMPurify has known security
  advisories.
- Updated development dependencies (Vite 8.4, Vitest 4.1 and transitive
  dependencies) to fix security advisories.
- Docker image builds always pull the latest base image, so base-image security
  fixes reach the deployed images.
- The "Request a compute quota" card now comes first on the quota requests
  page, so it no longer has to be found by scrolling past existing requests.

### Fixed

- Accepting a resource request did not create the requested quotas (#79); they
  are now created as each platform is approved (see above).
- The "Add quota" row in the administration section posted a limit of 0 unless
  the limit field was edited, rather than the default limit it displayed.
- A requested Demo quota was loaded into the BrainScaleS field when reopening a
  quota request, and a description that was not the expected JSON stopped the
  dialog opening.
- Clearing a quota field to type a new value in the quota request dialog
  deselected the system and hid the field.

## [3.4.0] — 2026-06-25

This release covers the move to TypeScript, the React 19 / MUI 6 toolchain
upgrade, and the absorption of the former standalone administration app.

### Added

- **Administration section.** A new `/admin` route lists resource (quota)
  requests, filterable by status, and lets administrators accept or reject them
  and grant quotas. This merges the former standalone `neuromorphic-admin-app`
  into this app. The section is shown only to users whose IAM roles mark them as
  administrators (`auth.isAdmin`); everyone else sees an "administrators only"
  message. The new components live under `src/components/admin/`.
- Substantially expanded the test suite: unit tests for `auth.ts`,
  `datastore.ts`, and `utils.ts`, plus render tests for components across the
  feature areas.

### Changed

- **Migrated the entire codebase to strict TypeScript.** Sources are now
  `*.ts` / `*.tsx`, with a `tsconfig.json`, shared types in `src/types.ts`, a
  `tsc --noEmit` typecheck wired into `npm run build` (and a standalone
  `npm run typecheck`), and `@typescript-eslint` rules added to ESLint.
- Upgraded to **React 19** (with `@testing-library/react` 16 and
  `@monaco-editor/react` 4.7).
- Upgraded **MUI to v6** (`@mui/material` / `@mui/icons-material` 6.5.0,
  `@mui/lab` 6.0.1-beta.36).
- Upgraded `react-router-dom` to 6.30.4 and `react-syntax-highlighter` to v16.
- Bumped the build/test toolchain: Vite 8, Vitest 4, `@vitejs/plugin-react` 6,
  `@vitest/coverage-v8` 4.
- Production and staging nginx now run as the non-root user `1001` and listen
  on port 8080, for the EBRAINS Kubernetes deployment.
- The staging Docker build temporarily targets the production Job Queue API
  until the staging API is deployed.

### Fixed

- Comment rendering used a React `key` referencing a non-existent `comment_id`
  field.
- Updated the `keycloak-js` test mock for Vitest 4 compatibility.

## [3.3.0] — 2025-11-28

### Added

- Display the EBRAINS Neuromorphic server status on the home page, with a
  warning banner and disabled "Submit job" buttons when the relevant hardware
  is unavailable.

### Security

- Move the local development IAM token out of source code into a gitignored
  `.env.local` (`VITE_DEV_TOKEN`). Added a pre-commit hook
  (`scripts/pre-commit`, installed via `scripts/install-hooks.sh`) that blocks
  commits containing JWT-shaped strings.

## [3.2.0] — 2025-08-26

### Changed

- Hide the "Copy to Drive" and "Copy to Bucket" buttons for jobs that were
  submitted from a user's private space (not associated with a Collab).
- Update the CORS-proxy URL used for EBRAINS Drive/Bucket calls.

### Fixed

- Restore Matomo analytics tracking, which had been broken by the React
  Router rewrite.

## [3.1.0] — 2025-02-14

### Changed

- Upgrade to Keycloak v26.
- Production and staging deployments now serve on port 80 (SSL is terminated
  by the EBRAINS Kubernetes ingress).

### Added

- Organise component code and tests into per-feature subdirectories.
- Run the test suite on every push and pull request via GitHub Actions.

### Fixed

- All ESLint errors and warnings cleared; CI now enforces `--max-warnings 0`.

---

Earlier releases — 3.0.0 (`release-2024-01-26`, the React Router
reimplementation) and the 2.x Create React App series before it — predate this
changelog and are documented only in `git log`.

[Unreleased]: https://github.com/HumanBrainProject/nmpi-job-manager-app/compare/v3.5.0...HEAD
[3.5.0]: https://github.com/HumanBrainProject/nmpi-job-manager-app/compare/v3.4.0...v3.5.0
[3.4.0]: https://github.com/HumanBrainProject/nmpi-job-manager-app/compare/v3.3.0...v3.4.0
[3.3.0]: https://github.com/HumanBrainProject/nmpi-job-manager-app/compare/v3.2.0...v3.3.0
[3.2.0]: https://github.com/HumanBrainProject/nmpi-job-manager-app/compare/v3.1.0...v3.2.0
[3.1.0]: https://github.com/HumanBrainProject/nmpi-job-manager-app/compare/v3.0.0...v3.1.0
