# Fastermall Partner

Delivery-partner app for Fastermall food deliveries (Expo, React Native, TypeScript).

## Run it

```
npm install
npx expo start
```

Some features need a development build instead of Expo Go (secure storage, network status). Use `eas build --profile development` or `npx expo run:android` / `run:ios`.

## Checks

```
npm run typecheck   # TypeScript
npm run lint        # ESLint (errors fail CI; a few warnings are known)
npm test            # Jest unit tests
```

The same three run on every push and pull request (`.github/workflows/ci.yml`).

## Configuration

The API address comes from `EXPO_PUBLIC_API_URL`. EAS builds read it from the build profile in `eas.json`; for local work copy `.env.example` to `.env`. It must be `https://` (plain `http://` is allowed only in development). Everything starting with `EXPO_PUBLIC_` is baked into the app, so never put a secret in it.

Crash reporting (Sentry) is off unless `EXPO_PUBLIC_SENTRY_DSN` is set, and it is always off in development. Reports are cleaned of personal details on the phone first (`src/utils/scrub.ts`). To upload readable stack traces from EAS builds, set `SENTRY_AUTH_TOKEN` (a secret), `SENTRY_ORG` and `SENTRY_PROJECT`. See `docs/DATA_NOTES.md` for what a report contains.

## What is real and what is not

Checked against the code on 8 Dec 2026. Almost everything talks to the backend now.

| Area | State |
|---|---|
| Applying to be a partner, setting a password | Real (`POST /partner-applications`, then the emailed setup code) |
| Sign-in, profile, online switch | Real. The access token (12 hours by default) is renewed with the refresh token, so a partner stays signed in; signing out ends the session on the server too (`src/services/api.ts`) |
| Forgot, reset and change password | Real |
| Job list, accepting, stages, handover code | Real. Paying the restaurant is sent to the server (`PAY_VENDOR`), which pays the food total back. Only the "type the customer's code" step is remembered on the phone |
| Rider's pay shown on a job | Real: the server's `partnerEarning` (a flat amount an admin sets). Never the order's delivery fee, which is what the customer paid (`src/utils/earning.ts`) |
| Wallet, ledger, cash-out, payout number | Real. An admin sends the money by hand, so a cash-out shows as pending until then |
| Documents | Real (upload and verification status) |
| Notifications | Real: list, read and unread, mark all read, delete, unread count |
| Push notifications | Real. The phone registers with `POST /notifications/devices`. Needs a build that includes `expo-notifications`, not Expo Go. Android also needs `google-services.json` (Firebase project `fastermall-8ebf7`) in the app and that project's FCM V1 key in the app's Expo credentials. If a phone can't register, Settings > Notifications says so |
| Notification switches | Real (`/logistics/me/preferences`). The server acts on new jobs, job updates, payments and sound. Vibration stays on the phone |
| Support chat | Real (`/support/tickets`). The help topics and their answers are text built into the app (`src/data/mockSupport.ts`) |
| "Call support" number | Real: the number an admin sets (`GET /settings`). Until one is set the buttons open the Support screen |
| Demand | Real: busiest restaurants and busy hours (`GET /logistics/demand`). A list, not a map |
| Update check | Real (`GET /app/config`). It only blocks once a minimum version is set on the server |
| Account deletion and data export | Real, in the app. Deletion happens 48 hours after the request and can be cancelled; money owed is paid out first |
| Delivery and navigation preferences, appearance | Saved on the phone only. The delivery ones do not change which jobs are offered (the screen says so) |
| Plate number on the profile | Real (`PATCH /logistics/me`). A new plate sends the vehicle registration and insurance back for a new upload. The Walking / Motorcycle switch on the same screen is still on the phone only |
| Two-factor sign-in, trusted devices | Not built (the Security screen says "Not available yet") |
| Partner location, live map | Removed. The map component is saved in `docs/maps/` |
| Privacy policy and terms links | Real: the addresses come from `GET /app/config` (`src/services/legal.ts`). Nothing is written into the app |

`BACKEND_CHANGES_NEEDED.md` lists what the app asked the backend for and where each item stands. How each route works is in the backend repo (`PARTNER_APP_INTEGRATION.md`, `APP_CHANGES.md`).

## Where things are

- `app/` — screens (Expo Router): `(auth)`, `(partner)`
- `src/stores/` — app state (zustand). Anything tied to one partner's account must be cleared in `src/stores/sessionReset.ts`
- `src/services/api.ts` — the API client (30 second timeout; on a 401 it renews the session once and only then ends it)
- `src/utils/` — small pure helpers, all covered by tests in `__tests__/`
- `src/theme/` — colours, spacing, motion
- `docs/` — release checklist, device test checklist, data notes, map restore steps
