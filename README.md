# Free SmartMail — Bulk Email Sender & Tracking Platform

100% free, open-source bulk email sender and Mailtrack-style analytics dashboard powered by React, Express, SQLite, SheetJS, and the Gmail API.

## 1. Architecture & Free-Tier Limits
- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Lucide Icons
- **Backend**: Node.js (v22+), Express, Multer, SheetJS (`xlsx`), Better-SQLite3
- **Database**: Local SQLite (`./data/smartmail.db`, WAL mode)
- **Authentication & Email Transport**: Firebase Google OAuth 2.0 + Gmail API (`gmail.send`, `gmail.readonly`)
- **Free-Tier Limits**:
  - **Campaign Recipient Cap**: Up to 100 unique recipients per campaign (individualized `To:` delivery; no CC/BCC leaks).
  - **Gmail Sending Quotas**: Standard free `@gmail.com` accounts allow ~500 recipients per rolling 24-hour window (Google Workspace allows ~2,000/day).
  - **Attachments**: Up to 10 MB per file and 18 MB total per campaign (within Gmail's 25 MB encoded MIME ceiling).
  - **Tracking Accuracy**: Open tracking uses a 1×1 GIF pixel and click tracking uses HMAC-signed redirect URLs. Apple Mail Privacy Protection, Gmail's image proxy, Outlook, and security scanners may block or preload pixels, so open metrics are directional estimates.

## 2. Database Structure (`server/db.ts`)
- `user_settings`: Stores default sender name, HTML signature, tracking toggles, unsubscribe link preference, and timezone per `owner_uid`.
- `campaigns`: Stores campaign metadata, HTML body, scheduling timestamp (`scheduled_at`), follow-up configuration (`1`, `2`, `3`, or `7` days), and aggregate send counters.
- `recipients`: Stores per-recipient email, name, unique `tracking_id`, Gmail `gmail_message_id`/`gmail_thread_id`, `open_count`, `first_opened_at`, `last_opened_at`, `click_count`, `last_clicked_at`, bounce/error details, and follow-up status.
- `attachments`: Tracks uploaded file metadata (`original_name`, `stored_name`, `mime_type`, `size_bytes`) stored under `./data/uploads`.
- `tracking_events`: Chronological event log (`sent`, `open`, `click`, `bounce`, `failed`, `unsubscribe`, `followup_sent`).
- `unsubscribes`: Per-sender suppression list checked automatically before every initial and follow-up send.

## 3. Environment Variables (`.env.example`)
- `APP_URL`: Public HTTPS URL of the deployed app (used for tracking pixel, click redirect, and unsubscribe URLs).
- `PORT`: Server port (defaults to `3000`).
- `TRACKING_SIGNING_SECRET` *(optional)*: HMAC secret for signing redirect tracking URLs (automatically generated and persisted in SQLite `app_meta` if omitted).

## 4. Google OAuth Setup
1. Firebase Authentication & Google OAuth (`gen-lang-client-0061932200`) are configured in `firebase-applet-config.json` with scopes:
   - `https://www.googleapis.com/auth/gmail.send`
   - `https://www.googleapis.com/auth/gmail.readonly`
2. Users sign in directly inside Free SmartMail via the Google account chooser (supporting any Gmail account such as `yxman89990@gmail.com`) without ever entering a password. Access tokens remain strictly in browser memory.

## 5. Installation & Running Locally
```bash
npm install
npm run dev
```
For production:
```bash
npm run build
NODE_ENV=production npm start
```

## 6. Deployment Instructions
- Deploy to any Node.js host with persistent disk for `./data` (e.g., Render, Railway, Fly.io, Cloud Run with mounted volume, or a VPS).
- Set `APP_URL` to your HTTPS deployment URL so email tracking pixels and unsubscribe links resolve publicly.
- Ensure your deployment domain is added to Firebase Authentication Authorized Domains.

## 7. Testing Checklist
1. Sign in with your Gmail account (e.g., `yxman89990@gmail.com`) via **Sign in with Google**.
2. Open **Compose & Import**, import a `.csv` or `.xlsx` file (verifying duplicate detection and 100-recipient cap), and attach a photo + PDF/DOCX/XLSX file.
3. Click **Preview Email**, verify personalization (`{{name}}`), and send a test campaign to 1–3 addresses you own.
4. Open the received email in a client that loads remote images, click a link in the email, and refresh **Tracking Analytics** to verify `open_count`, `first_opened_at`, `last_opened_at`, and `click_count`.
5. Click **Sync Gmail Bounces** to scan for any `mailer-daemon` Delivery Status Notifications, and click **Export Excel** to download the multi-sheet `.xlsx` report.
6. Test **Unsubscribe** on a test recipient and verify they are skipped on subsequent sends and follow-ups.
