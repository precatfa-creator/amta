<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/hero-dark.png">
  <img alt="Amta, a day planner that answers one question: when?" src="docs/images/hero-light.png">
</picture>

<br>

[![Release](https://img.shields.io/github/v/tag/precatfa-creator/amta?label=release&color=655A93)](https://github.com/precatfa-creator/amta/tags)
[![React 19](https://img.shields.io/badge/React-19-8F84B8?logo=react&logoColor=white)](https://react.dev)
[![TypeScript 7](https://img.shields.io/badge/TypeScript-7-8F84B8?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Supabase](https://img.shields.io/badge/Supabase-Postgres-8F84B8?logo=supabase&logoColor=white)](https://supabase.com)
[![PWA](https://img.shields.io/badge/PWA-installable-8F84B8?logo=pwa&logoColor=white)](docs/PWA_AND_PUSH.md)

**[Open the app](https://amta-alpha.vercel.app)** · [Quick start](#quick-start) · [Deploy your own](#deploy-your-own) · [How it works](#how-it-works)

</div>

---

**Amta** (أمتى) is Arabic for *“when?”*. It shows your day as an arc from midnight to midnight, counts down to what comes next, and tells you when you are free. Type a plan the way you would say it, in English or Arabic, and Amta fills in the rest.

## Features

<div align="center">

<img width="405" src="docs/images/features/arc.webp" alt="Your day as an arc. Drag along it to look at any moment.">
<img width="405" src="docs/images/features/quick-add.webp" alt="Plain-language Quick Add. Meeting with Ahmed tomorrow at 12 PM becomes a type, person, date and time.">
<img width="405" src="docs/images/features/calendar.webp" alt="A calendar you can grab. Day, week, month and agenda views.">
<img width="405" src="docs/images/features/assistant.webp" alt="Ask when you are free. Common questions need no AI at all.">
<img width="405" src="docs/images/features/reminders.webp" alt="Reminders that reach you, even with the app closed, and stay quiet at night.">
<img width="405" src="docs/images/features/offline.webp" alt="Works without internet. Changes sync when you are back.">
<img width="405" src="docs/images/features/languages.webp" alt="English and Arabic. Fully right to left, in light and dark.">
<img width="405" src="docs/images/features/safety.webp" alt="Hard to lose things. Undo, a 3-day Trash and backups.">

</div>

**And the small things:** overlap warnings, repeating items, drag to change the length, snooze, quiet hours, private lock-screen previews, JSON backup, and `.ics` export for other calendars.

## A look inside

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/calendar-dark.png">
  <img alt="Week view of the calendar" src="docs/images/calendar-light.png">
</picture>

<table>
  <tr>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/assistant-dark.png">
        <img alt="The assistant listing free slots for tomorrow" src="docs/images/assistant-light.png">
      </picture>
    </td>
    <td width="50%"><img alt="The Today page in Arabic" src="docs/images/today-arabic.png"></td>
  </tr>
  <tr>
    <td align="center">Ask when you are free</td>
    <td align="center">Arabic, right to left</td>
  </tr>
</table>

### On your phone

Simpler screens, tabs within reach of your thumb, and swipes between pages. Install it from the browser, with no app store.

<img alt="Four phone screens: Today, Calendar, Today in Arabic, and the assistant" src="docs/images/phones.png">

### Logging in

The question mark is the login button, and the way in. The password field never shows how long your password is.

<div align="center"><img alt="Logging in: the camera dives through the question mark and into the app" src="docs/images/login.gif" width="720"></div>

## Quick start

You need [Node.js](https://nodejs.org) 22.12 or newer.

```bash
git clone https://github.com/precatfa-creator/amta.git
cd amta
npm install
npm run dev
```

Open <http://localhost:3000>. Amta starts with a few sample items and saves everything in `data/` on your computer. No account or API key is needed.

> [!IMPORTANT]
> This local version has no login. Before you open it to a network, set a passcode in Settings or with `AMTA_PASSCODE`.

### Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Runs the app with live reload |
| `npm run dev:login` | Runs the version with accounts on port 3100, against a stand-in for Supabase that lives in memory |
| `npm test` | Runs the unit tests |
| `npm run lint` | Checks the types |
| `npm run build` then `npm start` | Builds and runs the production version |

### Settings

Every setting is optional for local use. Copy `.env.example` to `.env` to change them.

| Variable | Purpose |
| --- | --- |
| `GEMINI_API_KEY` | Free-form questions in the assistant, and Smart parse in Quick Add |
| `AMTA_PASSCODE` | Locks a version that runs without accounts |
| `AMTA_DATA_DIR` | Where the local version saves its data |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Your own Web Push keys. They are created for you when empty |
| `SUPABASE_URL`, `SUPABASE_SECRET_KEY` | Turns on accounts and stores the data in Supabase |

## Deploy your own

Amta runs on [Vercel](https://vercel.com) with [Supabase](https://supabase.com) for accounts and storage.

1. **Create the tables.** In a new Supabase project, run [`supabase/migrations/20270101190000_amta_store.sql`](supabase/migrations/20270101190000_amta_store.sql) in the SQL editor.
2. **Add a user** under Authentication → Users. Amta has no public sign-up.
3. **Import this repository in Vercel** and set `SUPABASE_URL` and `SUPABASE_SECRET_KEY`. Add `GEMINI_API_KEY` if you want it. The build settings come from `vercel.json`.
4. **Turn on reminders** by telling the database where the app lives:

   ```sql
   update public.amta_config set site_url = 'https://your-app.vercel.app' where id = 1;
   ```

> [!CAUTION]
> The Supabase secret key gives full access to your database. Keep it in Vercel's environment variables and never in the code.

## How it works

```mermaid
flowchart LR
  subgraph Device
    UI[React app] <--> IDB[(IndexedDB)]
    SW[Service worker]
  end
  UI <-->|sync| API[Express API]
  API --> Store{Where it runs}
  Store -->|your computer| File[(JSON file)]
  Store -->|Vercel| DB[(Supabase Postgres)]
  DB -->|every minute| API
  API -->|Web Push| SW
  API -.->|optional| AI[Gemini]
```

- **One app, two homes.** The same Express app runs on your computer with a JSON file, or as a Vercel function with Supabase.
- **Offline first.** The app reads from the device and queues changes. They are replayed when the connection returns.
- **The browser never talks to the database.** Row level security is on, public access is revoked, and only the server holds the key.
- **Updates itself.** Open apps look for a new version every minute and switch when nobody is typing.

```text
src/
  components/   Pages and interface parts
  lib/          Scheduling, language parsing, offline storage, animation
  hooks/        Swipe, mouse wheel, install and clock helpers
server/         API, accounts, storage, reminders, Gemini
supabase/       Database tables and the reminder timer
scripts/        Vercel build and local login test
docs/           Install and notification guide
brand/          Original logo files
```

Read more in the [install and notification guide](docs/PWA_AND_PUSH.md).

## Credits

- Arabic titles and numbers use **The Year of The Camel** by HadiType Foundry, [offered by the Saudi Ministry of Culture](https://x.com/MOCSaudi/status/1759554981135306810).
- Text uses [Tajawal](https://fonts.google.com/specimen/Tajawal) and [Plus Jakarta Sans](https://fonts.google.com/specimen/Plus+Jakarta+Sans). Icons are from [Lucide](https://lucide.dev).

<div align="center">
<br>

Developed by **Catfa**

</div>
