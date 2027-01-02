# Amta (أمتى) — PWA & Web Push Architecture Guide

This document describes the production-grade Progressive Web App (PWA) and Web Push notification system implemented in Amta using open web standards (`web-push`, VAPID, RFC 8030, Declarative Web Push format, Server-Sent Events, IndexedDB, Workbox).

## 1. Architecture Overview

### Modular Notification System (`/server/notifications/`)
- **`validation.ts`** — Pure, unit-tested helpers for:
  - Strict HTTPS **SSRF endpoint validation** against an allowlist of official push services (`fcm.googleapis.com`, `updates.push.services.mozilla.com`, `web.push.apple.com`, `notify.windows.com`, `*.push.services.mozilla.com`, `*.notify.windows.com`, `*.push.apple.com`, `*.push.samsungosp.com`). Rejects HTTP, loopback/private/link-local IPs, raw IPs, and non-443 ports.
  - Base64/Base64URL push encryption key validation (`p256dh`, `auth`).
  - Same-origin relative deep-link sanitization (blocks open redirects).
  - Exponential backoff scheduling (`30s -> 90s -> 270s -> capped 30m`).
  - RFC 8030 `Topic` header formatting (<= 32 URL-safe chars) and `Urgency` mapping.
  - Lock-screen privacy redaction and midnight-wrapping quiet hours evaluation.
- **`adapters.ts`** — Provider-adapter interface (`NotificationChannelAdapter`) with:
  - **`WebPushAdapter`** (active): Supports **Declarative Web Push (`web_push: 8030`)** alongside traditional Service Worker payloads, `dir`/`lang`, `TTL`, `urgency`, `topic`, action buttons (`Open`, `Snooze 15m`, `Mark Done`), active-window deduplication hint, and privacy redaction.
  - **`InAppAdapter`** (active): Tracks in-app delivery status honestly.
  - **Extensible Stubs**: `email`, `whatsapp`, `telegram`, and `sms` return explicit `skipped` results until provider credentials are configured server-side.
- **`queue.ts`** — Persistent queue & observability:
  - Deduplicates jobs via idempotency keys (`${idempotencyKey}:${subscriptionId}`).
  - Retries transient push failures with exponential backoff (up to 4 attempts).
  - Moves exhausted jobs to a bounded **dead-letter queue** (last 100).
  - Records bounded **delivery attempt logs** (last 300) and latency/status counters.
  - Auto-removes HTTP `404`/`410` invalid push subscriptions and increments `invalidSubscriptionsRemoved`.
- **`events.ts`** — Lightweight **Server-Sent Events (SSE)** broadcaster (`/api/events`) sending live `notification:created`, `notification:updated`, `notification:read-all`, `badge:update`, and `devices:updated` events with 25-second heartbeats.
- **`service.ts`** — Orchestrates reminder scheduling (20-second server tick, 3-minute delivery window for restart resilience), snooze re-delivery, morning/evening summaries, SSE broadcast, and Web Push dispatch.

### Store Schema (`v2`, `/server/store.ts`)
Backward-compatible migration automatically upgrades existing `data/amta-store.json` files while preserving user schedules and settings. Added collections: `notificationQueue`, `deadLetterQueue`, `deliveryLogs`, `auditLogs`, `swErrors`, `metrics`, and enriched `pushSubscriptions` (never exposing `keys` to clients).

### Service Worker (`/public/push-sw.js`) & Manifest (`/vite.config.ts`)
- Manifest includes `id`, `name`, `short_name`, `lang: 'en'`, `dir: 'ltr'`, `display: 'standalone'`, `display_override: ['standalone', 'window-controls-overlay']`, `launch_handler: { client_mode: 'focus-existing' }`, `prefer_related_applications: false`, maskable/any icons, and app shortcuts. The `any` icons are transparent, for computers. The maskable ones and the Apple icon keep a background, because phones add their own behind a transparent icon.
- Workbox cleans outdated caches (`cleanupOutdatedCaches: true`), caches static shell assets and Google Fonts, and explicitly excludes `/api/*` from navigation fallback and caching so sensitive/authenticated responses are never blindly cached.
- Custom Service Worker extension handles:
  - Declarative `web_push: 8030` and traditional Web Push payloads with `dir`, `lang`, `tag`/`renotify`, `requireInteraction`, and action buttons.
  - **Duplicate suppression**: When `suppressPushWhenActive` is enabled and a focused visible client exists, updates the in-app Notification Center live without popping a duplicate OS banner.
  - **Apple devices are never held back**: Safari can cancel a subscription after a few pushes that show no banner, so the server turns suppression off for `*.push.apple.com`.
  - **Mutable declarative pushes**: The browser passes them as `event.notification` with no `event.data`. The worker reads the details from its `data`. If the worker fails, the browser shows the notification by itself.
  - **`notificationclick`**: Validates same-origin paths, handles `snooze-15` and `done` (opening the app safely if HTTP `401` locked), and sends best-effort open/acknowledged pings (`/api/notifications/:id/ack`).
  - **Which window a tap opens**: The installed app if it answers, then a visible window. Android otherwise opens a new window, which lands in the installed app.
  - **`pushsubscriptionchange`**: Automatically renews and reconciles rotated subscriptions via `/api/push/reconcile`.
  - **While the app is open**: When the system banner is held back, the app shows its own card with the full details and plays a chime (`public/sounds`, made by `scripts/make-sounds.py`). While the app is closed, the system picks the sound, and a website cannot change it.
  - **Icon badge**: Reading, snoozing or removing a notification in the app also takes it off the system's list. Android's icon badge counts that list, because Chrome on Android has no Badging API.
  - **Urgency**: Reminders are sent as `high`, so a phone in deep sleep does not hold them back.
  - **Changes from other devices** (`src/hooks/useLiveRefresh.ts`): While on screen, the app asks `/api/changes` for the data version every 20 seconds and on focus, and downloads the data only when it changed. This works on Vercel, which has no live events.
  - **SW Error Reporting**: Forwards unhandled SW errors via `postMessage` (`AMTA_SW_ERROR`) so the app logs them to `/api/telemetry/sw-error`.

## 2. Deployment, HTTPS & VAPID Setup

1. **HTTPS Requirement**: Service Workers, Web Push, Badging API, and `navigator.storage.persist()` require a secure context (`https://` in production, or `http://localhost` for local development).
2. **Environment Variables** (see `.env.example`):
   - `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY`: Optional in dev (auto-generated into server-only `data/vapid.json`). **Recommended for production**: generate once via `npx web-push generate-vapid-keys` and store as server environment secrets so keys persist across ephemeral containers.
   - `VAPID_SUBJECT`: Contact URI (`mailto:you@domain.com` or `https://your-domain.com`).
   - `APP_URL`: The public address people open and install Amta from. Declarative Web Push needs full URLs, so without it (or Vercel's production address) plain pushes are sent instead.
   - `AMTA_PASSCODE`: Optional server-managed passcode protecting all `/api/*` routes.
   - `AMTA_DATA_DIR`: Optional persistent volume path for `amta-store.json` and `vapid.json`.
   - `APP_VERSION`: Optional release tag surfaced in `/api/health` and diagnostics.
3. **SSE Behind Reverse Proxies**: `/api/events` sends `X-Accel-Buffering: no` and `Cache-Control: no-cache, no-transform` to prevent proxy buffering.
4. **Build & Run**:
   ```bash
   npm run build
   NODE_ENV=production node server.ts
   ```

## 3. Security & Privacy Safeguards

- **Private VAPID keys** remain strictly server-side (`process.env` or `data/vapid.json`); clients only receive the public key and safe device projections without `p256dh`/`auth` keys.
- **Session Bearer tokens** live solely in JS/React memory (never `localStorage`/`sessionStorage`). When passcode lock is enabled, SSE connects using `fetch()` streaming with the `Authorization: Bearer` header rather than placing tokens in query strings.
- **SSRF Protection**: `/api/push/subscribe` and `/api/push/reconcile` enforce HTTPS and allowlisted official push service hosts.
- **Open-Redirect Protection**: Both server (`sanitizeNotificationUrl`) and Service Worker (`sanitizeSameOriginPath`) restrict notification URLs to same-origin relative paths.
- **Rate Limiting**: Per-IP sliding-window limits protect `/api/auth/login`, `/api/auth/setup`, `/api/push/*`, `/api/notifications/test`, `/api/parse`, and `/api/assistant`.
- **Security Headers**: `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, and `Content-Security-Policy` (note: `X-Frame-Options` / `frame-ancestors` is currently omitted).
- **Lock-Screen Privacy Mode**: Optional `hideSensitivePreviews` masks event titles and locations on lock screens, sending only a generic reminder notice.
- **Honest Delivery Status**: Distinguishes `queued`, `sent` (in-app), `accepted` (accepted by push service HTTP 2xx — does *not* guarantee OS display), `opened`, `acknowledged`, `failed`, and `skipped`.
- **Audit Logs**: Auth events, push subscribe/remove actions, and backup imports are recorded in bounded audit logs.
- **Automatic updates** (`src/lib/appUpdate.ts`): Open apps look for a new version every minute and whenever they return to the screen, then switch to it by themselves. The switch waits while text is typed, a window is open, or a chat is on screen, so nothing is lost.
- **Transitive Dependency Note**: Build-time dev tooling (`vite-plugin-pwa > workbox-build > glob/minimatch`) may report build-time advisories in package audits; they are not shipped to runtime paths.

## 4. Browser Compatibility Matrix

| Capability | Chrome / Edge (Desktop & Android) | Firefox (Desktop) | Safari (macOS 16.4+) | iOS / iPadOS (16.4+ Home Screen PWA) | iOS Safari (Browser Tab) |
| --- | --- | --- | --- | --- | --- |
| Installable PWA & Standalone | Full | Partial (desktop Limited) | Full (Add to Dock) | Full | N/A |
| Service Worker & Offline Cache | Full | Full | Full | Full | Full |
| Web Push (VAPID) | Full | Full | Full | Full (installed only) | Unsupported (guide shown) |
| Declarative Web Push (`8030`) | Fallback via SW | Fallback via SW | Supported in recent Safari/WebKit | Supported in recent iOS/iPadOS | Unsupported |
| Notification Actions | Full | Limited | Limited | Limited | Unsupported |
| Badging API | Desktop only. Android counts the notifications shown | Unsupported | Full | Full | Unsupported |
| Background Sync API | Full | Unsupported (online fallback) | Unsupported (online fallback) | Unsupported (online fallback) | Unsupported |
| Persistent Storage (`storage.persist`) | Full | Full | Partial | Partial | Partial |
| View Transitions API | Full | Progressive fallback | Progressive fallback | Progressive fallback | Progressive fallback |
| Web Share API | Android/OS dependent | OS dependent | Full | Full | Full |

## 5. Verification Scope & Honest Limitations

- **Verified in this environment**: Unit tests (`node:test`), TypeScript compilation (`tsc --noEmit`), Vite production build (`npm run build`), Express API security/SSRF/SSE/pagination smoke tests, and headless Chromium desktop & mobile UI checks.
- **Not physically tested here**: Native delivery on physical iOS/iPadOS devices, physical Android hardware, real-world Safari/Firefox desktop push daemons, and live OS lock-screen rendering (these require real HTTPS production deployment with user-granted OS permissions and physical devices).
- **Single-process persistence**: The default store uses atomic JSON files (`data/amta-store.json`) suitable for single-instance personal hosting; multi-instance horizontal scaling would swap the store layer for PostgreSQL or Redis.
- **Third-party channels**: Email, WhatsApp, Telegram, and SMS adapters are architected as pluggable stubs and require external provider API keys/webhooks to deliver messages.
- **Passcode lock in closed-tab SW actions**: Because Bearer tokens live strictly in memory, `Snooze`/`Mark Done` clicked directly from a locked OS notification banner cannot attach a Bearer token; the Service Worker detects HTTP `401` and opens the app so you can unlock first.
