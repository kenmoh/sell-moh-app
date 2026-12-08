# 0001. Manage mobile app updates with a backend release gate

**Date**: 2026-12-08
**Status**: In Progress

## Summary

StoreFlow will ask Android users to update when a newer build is available, and it will block users only when the backend marks their build as too old. A new superadmin page publishes each build, writes the release notes, and sets the lowest supported version code. The app reads its installed version code, checks a public backend endpoint, then uses the Google Play in app update flow, with the Play Store listing as a fallback. The check fails open, so a server outage does not stop stores from selling.

## Context

> ⚠️ Premise note: this feature cannot reach installs that predate it. The first production build that contains the update gate is the baseline, because older installs have no code to check for updates. Set a minimum version above that baseline only after the gate build has been adopted.

Mobile users stay on old StoreFlow builds because nothing tells them that a newer build exists. Store owners and cashiers then report problems that are already fixed, and the support team cannot retire a build with a broken checkout or a bad migration. The app is distributed through Google Play on Android, and EAS is configured with a remote version code that increments on every production build. The user facing version name is still set by hand, so the Android version code is the reliable value to compare.

The app has no update prompt today. `expo-updates` is installed, but it only delivers JavaScript and asset changes, and it has no mandatory release rule. A native build is required before any new native module can help existing users. The same is true for the in app update module: it must ship in a production build before it can prompt anyone.

Google Play in app updates only work for installs that came from Play. The immediate flow is not a true force because the user can cancel it. A backend minimum version is therefore the only reliable way to stop an unsupported build, and the app must still handle the period when the backend knows about a release but Google Play has not offered it to that device yet. That staging delay is normal during a staged rollout, and it must not lock users out.

## Requirements

**User stories**:

- As a store owner or cashier, I want to be told when a newer StoreFlow build is available so that I can update and get the latest fixes.
- As a store owner on a build that is no longer supported, I want a clear blocking message so that I know why I cannot continue and what to do.
- As a platform superadmin, I want to publish a build, set the lowest supported version, and roll back a bad release so that I can retire broken builds without shipping another app build.
- As a platform operator, I want the app to keep working when the update check is unavailable so that a server outage does not stop sales.

**Acceptance criteria** (the contract, each criterion is IDed and independently checkable):

- **AC-1**: A superadmin can create an Android release with a version name, a version code, a minimum supported version code, and plain text release notes. The backend rejects a duplicate platform and version code with 409, and rejects a minimum version code below 1 or above the release version code with 422. Release notes are capped at 2000 characters.
- **AC-2**: The web admin has a Releases page that lists active, retired, and draft releases, shows the current active release, and supports create, edit draft, edit active release notes, delete draft, publish, and rollback by publishing an older release. Publishing a release with a lower version code than the active release requires an explicit rollback confirmation.
- **AC-3**: Activating a release retires the previous active release for the same platform in one transaction. Exactly one active release per platform always holds, including when two superadmins activate releases at the same time.
- **AC-4**: Only superadmins can read or change releases. A platform admin without the release permissions receives 403, and the Releases navigation item and page actions are hidden without the matching permission.
- **AC-5**: The public update check endpoint requires no authentication, accepts a platform and an installed version code, and returns update availability, the mandatory flag, the latest version name and code, the minimum supported version code, and the plain text release notes. It is rate limited, sends `Cache-Control: no-store`, and never exposes draft or retired releases.
- **AC-6**: The backend computes `mandatory` when the installed version code is below the active release minimum, `update_available` when it is below the active release version code, and no update when it is at or above the active release version code or no release is active. `mandatory` is never true when `update_available` is false.
- **AC-7**: On Android, the app checks on cold start and when the app returns to the foreground, at most once every 24 hours unless a confirmed mandatory release is cached. When an optional update exists, the app shows a modal with the version name, release notes, Update now, and Later.
- **AC-8**: Update now starts the Google Play flexible in app update for an optional release and the immediate in app update for a mandatory release. If the native flow cannot start, the app opens the Play Store listing for the StoreFlow package instead.
- **AC-9**: Tapping Later, or cancelling the optional Play flow after tapping Update now, dismisses the optional modal, records the version, and does not show that version again for 24 hours. A newer release version shows a new prompt without waiting for the 24 hours to pass.
- **AC-10**: A mandatory release shows a blocking screen with no Later action. The Android back button cannot dismiss it, and if the user cancels the Play immediate flow, the blocking screen remains with an Update now retry and an Open Play Store fallback.
- **AC-11**: The app shows an update only when Google Play reports that an update is available to that device. If the backend says the update is mandatory but Play has not offered a build at or above the minimum version code, the app does not block, records a retry, and checks again after one hour.
- **AC-12**: If the update check fails because of a network or server error, the app lets the user continue and does not show an optional prompt. A previously confirmed mandatory release remains blocking only while the installed build is below its cached minimum version code.
- **AC-13**: The app never checks for updates or blocks on web, iOS in this first version, Expo Go, or development builds, and it fails open when the installed version code cannot be read.
- **AC-14**: A successful check clears a cached mandatory release when the backend no longer requires it or when the installed build is at or above the cached minimum version code, so lowering the minimum version or installing an intermediate Play build unblocks users.

## Options considered

### Option 1: Backend gate with the Play Store listing only

The backend owns the latest and minimum versions, and the app opens the Play Store listing for StoreFlow when the user taps Update now.

**Pros**:
- No third party native module and no Play Core integration.
- The listing works for Play installs and as a browser fallback.
- The backend still provides a hard minimum version and release notes.

**Cons**:
- The user leaves the app, and the store page may show Open instead of Update during a staged rollout.
- No flexible background download and no native immediate flow.
- The gate itself still needs a new native build before it can reach users.

### Option 2: Google Play Console update priority only

Play Console marks a build with an update priority, and the app uses Play Core decisions without a backend release record.

**Pros**:
- No new table, admin page, or public endpoint.
- Play handles the prompt and the download.

**Cons**:
- No exact minimum version, so the app cannot enforce a hard block from the backend.
- No release notes, history, rollback, or audit trail.
- Priority is advisory, and the user can ignore or cancel the prompt.

### Option 3: Native in app update plus backend release gate

The backend stores releases and decides whether an update is optional or mandatory. The app uses the Play in app update flow for the download and keeps the backend minimum as the hard block.

**Pros**:
- Flexible updates for optional releases and immediate updates for mandatory releases.
- One place controls the minimum version, release notes, history, rollback, and audit.
- The app can wait for Play availability before blocking, which avoids locking users out during a staged rollout.

**Cons**:
- Adds a community native module with one maintainer.
- Every future prompt depends on a new native build that contains the module.
- The superadmin must enter the version code that EAS assigned after each production build.

### Option 4: Add Expo Updates for JavaScript only releases

`expo-updates` ships JavaScript and asset changes without a store review, while native releases continue to use the backend gate.

**Pros**:
- Fast delivery for JavaScript fixes and small asset changes.
- Fewer store builds for non native changes.

**Cons**:
- Adds runtime version, channel, and update policy work that this feature does not need.
- It does not replace native build prompts, because native changes still require the store.
- Two release paths increase operational complexity for a small team.

## Decision

**Chosen option**: Option 3: Native in app update plus backend release gate

The backend owns the release record and the minimum supported version, while the app uses Google Play in app updates for optional and mandatory releases and falls back to the Play Store listing when the native flow cannot start.

## Rationale

The app is on Google Play, and Play Core is the only path that can download an update without sending the user to a store page. Flexible updates fit optional releases because the user can keep working while the download runs. Immediate updates fit mandatory releases because they are full screen and restart the app when the install completes. The backend gate is still required because the immediate flow can be cancelled, and because a staged rollout can leave a device without the new build even after the release is published.

The release record also gives the superadmin a rollback path. A bad minimum version can be lowered by activating an older release, and the app clears the cached block on the next successful check. Play Console priority alone cannot provide that control, and it has no release notes or audit history. Expo Updates is present in the project, but it solves a different problem, so this decision leaves it for a later spec.

The main accepted tradeoff is the community module. It wraps the official Play Core library, its API is small, and the fallback is a plain Play Store listing, so the failure mode stays understandable. The alternative without the module is simpler, but it gives a worse update experience for every release.

## Feature design

**Data model sketch**:

| Entity | Field | Type | Rules |
|---|---|---|---|
| `app_releases` | `id` | UUID | Primary key |
| `app_releases` | `platform` | string, 16 | Required, `android` or `ios` |
| `app_releases` | `version_name` | string, 32 | Required, display name such as `1.2.0` |
| `app_releases` | `version_code` | integer | Required, 1 or more, unique per platform |
| `app_releases` | `minimum_version_code` | integer | Required, 1 or more, no higher than `version_code` |
| `app_releases` | `release_notes` | text | Optional, plain text, maximum 2000 characters |
| `app_releases` | `is_active` | boolean | Required, default false |
| `app_releases` | `published_at` | timestamp with time zone | Null for a draft, set on every activation |
| `app_releases` | `created_by` | UUID | Nullable foreign key to `platform_admins.id`, on delete set null |
| `app_releases` | `created_at` | timestamp with time zone | Server default, UTC |
| `app_releases` | `updated_at` | timestamp with time zone | Server default, UTC, updated on change |

Indexes and constraints:

- Unique constraint on `(platform, version_code)`.
- Partial unique index on `platform` where `is_active` is true, so the database also enforces one active release per platform.
- Index on `(platform, is_active)` for the public read.
- Check constraint `platform IN ('android', 'ios')`.
- Check constraint `version_code >= 1`.
- Check constraint `minimum_version_code >= 1 AND minimum_version_code <= version_code`.

**State transitions**:

- `draft` to `active`: a superadmin publishes the release.
- `active` to `retired`: another release is activated for the same platform.
- `retired` to `active`: a superadmin rolls back by publishing the older release.
- `draft` to `deleted`: a superadmin deletes an unwanted draft.
- `active` or `retired` to `deleted`: not allowed.

`published_at` is set to the server time of the latest activation. A draft has `published_at = null`. A retired release keeps its last `published_at`. Only a draft can change its version fields. An active release can change only its `release_notes`, so a typo can be corrected without a rollback. A retired release cannot change.

**API surface**:

| Endpoint | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `/app/updates/check` | GET | `platform`: string (req), `version_code`: integer (req) | `update_available`, `mandatory`, `latest_version_name`, `latest_version_code`, `minimum_version_code`, `release_notes` | Public | 422 invalid input, 429 rate limited |
| `/platform/app-releases` | GET | `platform`: string (opt), `status`: `all`, `draft`, `active`, `retired` (opt), `page`, `page_size` | Paginated release list with computed `status`, `created_by_name` | Platform bearer, `platform:releases:read` | 403, 422 |
| `/platform/app-releases` | POST | `platform`, `version_name`, `version_code`, `minimum_version_code`, `release_notes` (opt) | Created draft release | Platform bearer, `platform:releases:manage`, superadmin | 403, 409 duplicate version code, 422 invalid range |
| `/platform/app-releases/{id}` | PATCH | Any draft field, or `release_notes` only when active | Updated release | Platform bearer, `platform:releases:manage`, superadmin | 403, 404, 409 not editable, 409 duplicate, 422 |
| `/platform/app-releases/{id}/activate` | POST | `confirm_rollback`: boolean (opt, default false) | Activated release | Platform bearer, `platform:releases:manage`, superadmin | 403, 404, 409 rollback confirmation required, 409 activation race |
| `/platform/app-releases/{id}` | DELETE | None | Empty body | Platform bearer, `platform:releases:manage`, superadmin | 403, 404, 409 not a draft |

The public response shape is:

```json
{
  "message": "ok",
  "data": {
    "update_available": true,
    "mandatory": false,
    "latest_version_name": "1.2.0",
    "latest_version_code": 43,
    "minimum_version_code": 40,
    "release_notes": "Faster checkout and a fix for tips."
  }
}
```

When no release is active, the same shape is returned with both flags false and every release field set to null. The endpoint sends `Cache-Control: no-store`.

The list endpoint returns the existing project pagination envelope, with `data` as the release array plus `total`, `page`, and `page_size`. Releases are sorted by `version_code` descending. `page_size` defaults to 50 and is capped at 100.

**Value sourcing** (every value each action produces, computes, or displays):

| Action | Value produced or displayed | Source |
|---|---|---|
| Mobile check | `platform` query value | `Platform.OS` mapped to `android` in the app, guarded to Android only in this version |
| Mobile check | `version_code` query value | `Application.nativeBuildVersion` parsed as an integer |
| Public check | `update_available` | Derived from active `app_releases.version_code` and the supplied installed version code |
| Public check | `mandatory` | Derived from active `app_releases.minimum_version_code` and the supplied installed version code |
| Public check | `latest_version_name`, `latest_version_code` | Active `app_releases` row |
| Public check | `minimum_version_code` | Active `app_releases.minimum_version_code` |
| Public check | `release_notes` | Active `app_releases.release_notes`, plain text |
| Optional modal | Version label | Backend `latest_version_name` |
| Optional modal | Release notes | Backend `release_notes` |
| Update action | Play flow type | Backend `mandatory`: true starts immediate, false starts flexible |
| Update fallback | Play Store URL | Derived from `Application.applicationId` as the package name |
| Play availability | `updateAvailable`, `storeVersion` | `expo-in-app-updates.checkForUpdate()` |
| Check cadence | Last check time | `app_update.last_check_at` in `expo-sqlite/kv-store` |
| Later action | `snoozed_until` | Device clock plus 24 hours, stored in `app_update.snoozed_until` |
| Later action | `snoozed_version_code` | Backend `latest_version_code`, stored in `app_update.snoozed_version_code` |
| Mandatory cache | Cached release | Backend release fields, with `minimum_version_code` as the offline blocking value, stored in `app_update.forced_release` only after Play confirms availability |
| Mandatory blocker | Minimum supported version label | Backend `minimum_version_code` |
| Staged rollout retry | `store_retry_after` | Device clock plus 1 hour, stored in `app_update.store_retry_after` |
| Admin list | `status` | Derived from `is_active` and `published_at` |
| Admin list | `created_by_name` | `platform_admins.full_name` joined through `created_by` |
| Create release | `created_by` | Authenticated platform admin id from the request context |
| Activate release | `published_at` | Server UTC time at activation |
| Activate release | `is_active` values | Target set true, every other release for the platform set false in one transaction |
| Admin page | Create, edit, publish, and rollback visibility | `platform:releases:manage` in the current platform admin permissions plus the superadmin role |

**Mobile gate rules**:

- Optional prompt: only when the backend returns `update_available = true`, `mandatory = false`, Play reports `updateAvailable = true`, and Play `storeVersion` is at least the backend `latest_version_code`. This keeps the release notes aligned with the build the user will install.
- Mandatory block: only when the backend returns `mandatory = true`, Play reports `updateAvailable = true`, and Play `storeVersion` is at least the backend `minimum_version_code`. The blocker shows a generic required update message and the minimum supported version code. It does not promise the latest version name, because Play may offer an intermediate build during a staged rollout.
- If Play reports `updateInProgress` without a store version, treat the update as available and let `startUpdate` resume it.
- If Play `storeVersion` is below the required threshold, show nothing, record `store_retry_after` one hour ahead, and check again after that time.
- The optional modal shows the backend `latest_version_name` and `release_notes`. The mandatory blocker uses a generic message and the backend `minimum_version_code`.
- Cache a mandatory release only after Play confirms availability. The cached block compares the installed build to the cached `minimum_version_code`, never to the latest version code. Clear the cache when the installed build reaches that minimum or a successful check returns `mandatory = false`.
- A cancelled optional Play flow is treated as Later for that version. A cancelled mandatory Play flow leaves the blocker in place.
- When a mandatory release is cached, re-check at most once per hour on foreground so a rollback can unblock the device.
- The backend request uses a 5 second timeout and fails open. A slow or failed request never delays the app or shows an optional prompt.
- Optional prompts wait until onboarding is complete. A mandatory block can appear during onboarding.
- Internal preview builds are not installed from Play, so the Play check fails and the app fails open. They are not a supported path for testing the gate.

**Key invariants**:

- Exactly one active release exists per platform at all times, enforced by the partial unique index and the activation transaction.
- `1 <= minimum_version_code <= version_code` for every release.
- `(platform, version_code)` is unique across drafts, active, and retired releases.
- A draft has `published_at = null`, an active or retired release has a non null `published_at`.
- Only a draft can change version fields or be deleted.
- An active release can change only `release_notes`.
- `mandatory` is always false when `update_available` is false.
- The public endpoint reads only the active release and never returns a draft or retired record.
- Activation is atomic and idempotent. Activating the already active release returns it without changes.
- The mobile app never computes the minimum decision itself. It uses the backend `mandatory` value.
- The mobile app never shows a mandatory block for a Play version below the backend minimum.
- The mobile app never blocks on unknown server or Play state, except while the installed build is below the cached minimum version code of a previously confirmed mandatory release.
- Release notes are rendered as plain text, never as HTML or Markdown.
- Releases are platform wide records. They are not tenant scoped.

**Security model**:

- The public update check is unauthenticated and read only. It returns no user, tenant, or device data. It is limited to 120 requests per minute per IP and is exempted from the general anonymous limiter so a shared store network is not limited to 30 requests per minute. The dedicated limiter fails open if Redis is unavailable, matching the existing middleware.
- Release list access requires a platform bearer token and `platform:releases:read`. Create, update, activate, and delete require `platform:releases:manage` and the `super_admin` role.
- No tenant user, cashier, or store manager can call the release management endpoints.
- Every create, update, activation, and delete writes a platform audit entry with the admin id, action, release id, and a short before and after summary.
- Release notes are public. They must not contain customer data, credentials, or any secret.
- No new secrets or environment variables are introduced.

**Configuration required**:

- No new environment variables or credentials.
- Add `expo-in-app-updates` version `~0.13.0` with `npx expo install`, then produce a new Android production build. The module is native, so it cannot be added to an already installed build.
- The Google Play listing for package `com.kenmoh.sellmoh` must be live. Play internal app sharing is the test path for in app updates.
- No `app.json` change is required for Android in this version. An iOS `AppStoreID` is deferred with iOS support.
- `expo-updates` remains installed but is not used by this feature.

**Critical test scenarios** (each maps to an acceptance criterion):

- Happy optional path: active release 43 with minimum 40, installed build 41, Play offers 43. The app shows the modal with notes, Later, and Update now, verifies **AC-7**, **AC-8**.
- Mandatory path: installed build 39, minimum 40. The backend returns mandatory and the app shows the blocking screen, verifies **AC-6**, **AC-10**.
- No update: installed build 43 with active release 43. The backend returns both flags false and the app shows nothing, verifies **AC-6**.
- No active release: the endpoint returns both flags false and null release fields, verifies **AC-5**.
- Staged rollout: backend says mandatory, Play reports no update or an update below the minimum. The app does not block and records a one hour retry, verifies **AC-11**.
- Intermediate Play build: backend latest is 45 with minimum 43, Play offers 44. The blocker appears, the user installs 44, and the next launch does not block because 44 is at or above the cached minimum. This verifies **AC-11**, **AC-14**.
- Server failure: the endpoint returns 500 or the network is offline. The app stays usable and shows no optional prompt, verifies **AC-12**.
- Cached mandatory offline: a confirmed mandatory release is cached, then the device goes offline. The blocker still appears, verifies **AC-12**.
- Rollback clears the block: the superadmin activates an older release with a lower minimum. The next successful check clears the cached mandatory state, verifies **AC-14**.
- Later snooze: tapping Later hides the prompt for 24 hours, while a newer release version prompts immediately, verifies **AC-9**.
- Permission denied: a platform admin without release permissions gets 403 from the API and does not see the Releases navigation item, verifies **AC-4**.
- Concurrent activation: two superadmins activate different releases for the same platform. One activation succeeds, the other returns 409 or a retry, and the database still has one active row, verifies **AC-3**.
- Duplicate version code: creating the same platform and version code twice returns 409, verifies **AC-1**.
- Rollback confirmation: activating a lower version code without `confirm_rollback` returns 409, verifies **AC-2**, **AC-3**.
- Rate limit: the 121st public check from one IP in a minute returns 429, verifies **AC-5**.
- Unsupported runtime: web, iOS, Expo Go, development builds, and an unreadable version code all skip the gate, verifies **AC-13**.
- Cancelled immediate flow: the user cancels the Play immediate flow. The blocking screen remains and the Update now retry still works, verifies **AC-10**.

## Build plan

The project has no recorded build approach, so this plan uses end to end tracer bullet slices. Slice 1 makes an optional prompt work from the admin page to the mobile modal. Slice 2 adds the hard block and the resilience rules. Each task names the acceptance criteria it satisfies.

**Slice 1: optional update end to end**

- [x] 1. Create the Alembic migration for `app_releases` with its unique constraint, partial active index, check constraints, and the `platform:releases:read` and `platform:releases:manage` permission rows. Add the `AppRelease` model to `app/platform/models.py`. Satisfies **AC-1**, **AC-3**, **AC-4**.
- [x] 2. Add `app/platform/releases.py` with the release decision service and the public `GET /app/updates/check` endpoint. Add the dedicated rate limiter, the no store header, and the global limiter exemption in `app/middleware/rate_limiter.py`. Register the router in `app/main.py`. Satisfies **AC-5**, **AC-6**.
- [x] 3. Add the platform release endpoints in the same module: paginated list, create draft, patch, activate with rollback confirmation, and delete draft. Add audit entries and transaction locking. Register the router. Satisfies **AC-1**, **AC-2**, **AC-3**, **AC-4**.
- [x] 4. Add the mobile dependency with `npx expo install expo-in-app-updates`, the `AppUpdateCheck` type, the API client in `src/api/app-updates.ts`, the key value storage helpers in `src/lib/app-update-storage.ts`, and the check hook in `src/lib/use-app-update.ts`. Satisfies **AC-7**, **AC-9**, **AC-12**.
- [x] 5. Add `src/components/app-update-gate.tsx` with the optional modal, the Play availability check, the 24 hour cadence, the Later snooze, the cancelled optional flow handling, the flexible update action, the 5 second request timeout, and the Play Store listing fallback. Mount the gate around `RootNavigator` in `src/app/_layout.tsx` with the onboarding, web, iOS, Expo Go, and development guards. Satisfies **AC-7**, **AC-8**, **AC-9**, **AC-11**, **AC-13**.
- [x] 6. Add the admin release types, `src/data/releases.ts`, `src/hooks/use-releases.ts`, the `admin.releases.tsx` page, and the App releases item in `src/components/app-sidebar.tsx`. Show the active release, the paginated history table, the create dialog with a helper that the version code must match the EAS production build, notes editing, publish and rollback confirmations, and permission based actions. Keep the page Android only in this version and regenerate the route tree. Satisfies **AC-2**, **AC-4**.

**Slice 2: forced updates and resilience**

- [x] 7. Add the mandatory blocking screen to `src/components/app-update-gate.tsx`. It replaces the navigator, starts the immediate Play flow, blocks Android back, keeps an Update now retry after cancellation, and offers the Play Store listing fallback. Satisfies **AC-10**, **AC-12**.
- [x] 8. Add the confirmed mandatory cache with `minimum_version_code` as the offline blocking value, the Play rollout wait with a one hour retry, the Play version comparison against the minimum, the rollback and installed build clearing on a successful check, and the unreadable version code guard. Satisfies **AC-11**, **AC-12**, **AC-13**, **AC-14**.
- [ ] 9. Add backend pytest coverage for validation, decision logic, activation races, permissions, audit entries, and rate limiting. Add mobile checks for the gate state transitions, then run `npx tsc --noEmit`, lint, and an Android export. Verify a real update with Play internal app sharing on a device with an older build. Satisfies **AC-1** through **AC-14**.

Progress note: the backend tests pass, and the mobile typecheck, lint, and Android export pass. The project has no mobile test runner, so the gate transitions were not unit tested. Device verification with Play internal app sharing is still pending and needs a production build that contains the native module.

## Consequences

**Positive**:

- Users can update inside the app, and optional releases use a flexible download that lets them keep working.
- The superadmin can retire a broken build, write release notes, audit changes, and roll back without shipping another app build.
- The backend minimum is the hard block, so cancelling the Play immediate flow does not bypass it.
- Waiting for Play availability avoids locking users out during a staged rollout.
- Fail open behavior keeps stores selling when the update service is unavailable.

**Negative / tradeoffs**:

- The first build with the gate is the baseline. Installs older than that build cannot be prompted, so a minimum version above the baseline would be invisible to them until they update through the store by other means.
- The superadmin must enter the version code that EAS assigned after each production build. A typo can produce a wrong gate, which is why validation, confirmation, audit, and rollback are part of the design.
- `expo-in-app-updates` is a community native module with one maintainer. A breaking change or an abandoned package would require replacing the native layer.
- A wrongly high minimum version can block stores until a rollback is published. The Play availability wait prevents a block before the build exists, but it does not prevent a bad minimum from being published.
- The app now depends on one more public request at launch, and a slow response can delay the optional prompt, though it never delays the app because the check fails open.
- The immediate Play flow is still cancellable. The block is our own screen, which is stricter but can feel harsh if the Play download fails.

**Neutral**:

- A new table, two permissions, one admin page, and one native module are added.
- iOS is represented in the data model but not enforced or prompted in this version.
- `expo-updates` stays installed but unused by this feature.
- The user facing version name remains manual. The version code is the comparison value.
- Internal preview builds and sideloaded builds fail open because Play does not recognize them as store installs.
- Play internal app sharing replaces the normal store path for testing.

## Follow-up

- [ ] Ship a production build that contains the update gate before setting a minimum version above that build. This is the baseline build for the feature.
- [ ] Verify the full flow with Play internal app sharing on a device that has an older build installed, including the cancel path on the immediate update.
- [ ] Confirm that the Play Store listing for `com.kenmoh.sellmoh` is live before publishing the first release record.
- [ ] Consider automating the version code lookup from the EAS API after each production build, so the superadmin does not type it by hand.
- [ ] Decide iOS support in a later spec, including the App Store ID and the store sheet behavior.
- [ ] Decide whether `expo-updates` should be configured for JavaScript only fixes in a separate spec. This feature does not use it.
