# ClassTrack – Live Student Management System

A real, database-backed attendance system: students, daily attendance (Present / Absent / Leave),
live dashboard, interactive graphs, reports and A4 PDF export. Everything is stored in
**Supabase (PostgreSQL)** and synchronised across devices with **Supabase Realtime**.
No fake data and no browser-storage database. Only the light/dark preference is kept in the browser.

**Stack:** Supabase (Postgres + Auth + Realtime + Row Level Security) · Chart.js · jsPDF + AutoTable.
The front end is plain HTML/CSS/JS loaded from CDNs, so there is **no build step**: you can host the folder as-is.

## Files

| File | Purpose |
|---|---|
| `app.html` (served at `/` by `api/index.js`), `styles.css`, `app.js` | The whole application |
| `scene3d.js` | 3D visuals (Three.js): dashboard attendance dial with floating gems, login-page campus scene (cap, books, globe, pencil, orbit rings) |
| `offline.js`, `sw.js`, `manifest.webmanifest`, `icons/` | Offline storage, service worker and install files for the mobile app |
| `ui.js` | Cosmetic polish: 3D card tilt with cursor glow, animated count-up numbers |
| `config.js` | **Your** Supabase URL + anon key (you fill this in) |
| `schema.sql` | Tables, constraints, security policies, realtime |
| `migration_idfield.sql` | Adds the *Student number type* setting (run once on an existing database) |
| `migration_master.sql` | **Master Control**: account freeze, activity log, password-locked admin functions (run once after `schema.sql`) |

---

## 0. Upgrading an existing database ("Late" became "Leave")

If you already ran an older `schema.sql`, run **`migration_leave.sql`** once in Supabase SQL Editor, then deploy the new files right away.
It converts every saved "late" record to "leave" and renames the setting. New installs only need `schema.sql`.

## 0a. Student number type (GR no. / Roll no. / Serial no.)

*Settings → Student number type* decides what the number on every student means. Default is **GR No.**; the choice changes every label (students list, attendance, reports, PDFs) and tells the PDF/CSV importer which column to read (a *GR No* column, a *Roll No* column or *S.No*). The number from the file is saved exactly as it is; only blank or repeated numbers get a new automatic one.
Existing databases: run **`migration_idfield.sql`** once in Supabase SQL Editor (also re-run-safe), then deploy the files. Until it is run the choice is only remembered on that device.

## 0b. Master Control (all accounts, freeze / unfreeze, activity, edits)

**Setup (once):** after `schema.sql`, run **`migration_master.sql`** in Supabase SQL Editor, then deploy the new files. It is safe to run again; data is never deleted.

**Use:** *Settings → Master Control* is locked. Type the master password (default **`zxcvbnm`**) and press *Unlock*.
- **Accounts**: every email that ever created an account, with students, records, join date, last sign-in and status.
- **Freeze / Unfreeze**: a frozen account is locked out at once (live, even if it is open on another device): it sees only a "This account is frozen" screen and the database refuses all its reads and writes. Nothing is deleted; unfreeze restores full access. While frozen nothing can change: no attendance, no students, no settings, no graphs (the device wipes its local copy and any changes still waiting offline, and an offline-opened frozen account stays on the frozen screen until it can confirm the unfreeze online). You cannot freeze your own account.
- **Email / Password** (inside *Manage*): change any account's login email and/or set a new password, even while it is frozen. A new password signs that account out on every device; the password is never written to the activity log. Re-run `migration_master.sql` once to get this.
- **New email = OTP verification**: when Master changes an email, that account is signed out everywhere and marked *Email not verified*. On the sign-in screen it enters its password, then a 6-digit code sent to the new email; only then it is in. If the email cannot be delivered, *Mark email verified* (Manage) lets Master confirm it by hand.
  **Email design (Vercel-style code mail):** ready-made templates are in `email-templates/` (see below).
  **One-time Supabase setup for the code:** Authentication → Emails → Templates → edit **Confirm signup** and **Magic Link** so the body contains `{{ .Token }}`, e.g. `Your code is {{ .Token }}`. Supabase's built-in mail sender allows only a few emails per hour; add your own SMTP under Authentication → SMTP Settings for daily use.
- **Logout of all devices**: at the top of Master Control (your own account, everywhere) and per account in *Manage* (*Logout of all devices* ends every session of that account; it must sign in again. A phone that is already open can keep working for up to about an hour until its short-lived key expires, unless the account is frozen).
- **Enter account**: opens the normal app (dashboard, students, attendance, history, reports, analytics, settings) with that account's data. A banner shows which account you are inside; every change is saved to that account and logged as *Master*. *Back to Master Control* / *Exit to my account* leaves it; locking Master Control also leaves it.
- **Manage** an account: add / edit / remove / restore students, set or clear attendance for any date, change its institution settings.
- **Activity**: automatic log of what each account does (students added / edited / removed, attendance saved / changed / deleted, settings changed, freezes). Master edits are tagged **Master**. *All activity* shows every account; each account also has its own tab.

**How it is protected:** the password is never in the app files. The database checks it (stored as a bcrypt hash) and returns a 2-hour token kept only in memory; reloading the page or pressing *Lock* locks it again. 5 wrong tries lock the attempt for 5 minutes. Other accounts' data can only be reached through these password-checked functions; normal users still see only their own rows.

**Change the master password** (Supabase SQL Editor):
```sql
update public.master_config set pw_hash = extensions.crypt('YOUR_NEW_PASSWORD', extensions.gen_salt('bf'));
```

## 0c. Session Control Panel (each email sees only the accounts the admin gives it)

**Setup (once):** run **`migration_session.sql`**, **`migration_session_v2.sql`** and **`migration_session_v3.sql`** in Supabase SQL Editor. Both apps use the same Supabase project and accounts.

- **Admin app → Admin Control Panel → Accounts:** on an email press *Allow session panel* (later *Session panel access*), type the emails of the accounts it may see (one per line, or tap from the list) and *Save access*. Empty = no access.
- **Without-admin app → Session Control Panel:** when that email signs in, its panel is **empty** until the admin adds accounts; then it shows **only those accounts** (live). It works exactly like the Admin Control Panel (Enter account, Freeze / Unfreeze, Email / Password, Logout of all devices, Delete account, students, attendance, settings, activity) but only on those accounts, and without the *Allow session panel* button. Needs `migration_session_v3.sql`.
- Stored in `public.session_grants (viewer, target)`; only `master_set_session_grants` (admin password) can change it.

## 1. Create the database (5 min)

1. Go to <https://supabase.com> → **New project** (free plan is enough). Choose a strong database password and the region closest to you.
2. When it is ready open **SQL Editor → New query**, paste the entire contents of `schema.sql`, press **Run**.
   It should end with “Success”. This creates:
   - `students`, `attendance`, `settings` tables
   - one-attendance-per-student-per-day and unique-active-roll-number rules
   - Row Level Security: each logged-in user can only ever read or write their own rows; anonymous visitors get nothing
   - realtime publication for all three tables
3. Verify under **Database → Replication** (or **Publications → supabase_realtime**) that `students`, `attendance` and `settings` are listed.

## 2. Configure authentication

1. **Authentication → Providers → Email**: keep *Email* enabled.
   - For quick testing you may turn **Confirm email** off. For daily use leave it on.
2. **Authentication → URL Configuration**:
   - **Site URL** = your deployed URL (e.g. `https://my-class.vercel.app`). Use `http://localhost:8000` while testing locally.
   - Add the same URL(s) under **Redirect URLs** (needed for email confirmation and password reset links).
3. Create your account from the app’s **Create account** tab (or **Authentication → Users → Add user**).
4. **Important once you have created your own account:** go to **Authentication → Sign In / Providers** and turn
   **off “Allow new users to sign up”**, so nobody else can register on your instance. Your data is
   isolated per account regardless, but this keeps your instance private.

## 3. Connect the app

Supabase **Project Settings → API**: copy the **Project URL** and the **anon public** key into `config.js`:

```js
window.APP_CONFIG = {
  SUPABASE_URL: "https://xxxxxxxx.supabase.co",
  SUPABASE_ANON_KEY: "eyJ...",
};
```

The anon key is meant to be public; Row Level Security protects the data. **Never** use the `service_role` key here.

## 4. Run locally (optional)

```bash
cd student-management-system
python3 -m http.server 8000      # then open http://localhost:8000
```

## 5. Deploy online

Any static host works. The folder is the site root; there is nothing to build.

**Vercel (recommended)**
1. Put the folder in a GitHub repo (or use `npx vercel` from inside the folder).
2. Vercel → *Add New Project* → import the repo → Framework Preset **Other**, Build Command **empty**, Output Directory **`.`** → Deploy.
3. Copy the resulting URL into Supabase **Site URL / Redirect URLs** (step 2.2).

**Netlify:** drag-and-drop the folder at <https://app.netlify.com/drop>, then do step 2.2.
**Cloudflare Pages / GitHub Pages:** upload or point at the repo, no build command, root directory.

## 6. Daily use

- **Students** → *Add student* (name, roll no., class). They instantly appear in **Attendance**.
- **Attendance** → pick a date, tap Present / Leave / Absent per student (or *Mark All Present / Absent*), then **Save Attendance**.
  Tap an active status again to un-mark. *Reset Attendance* clears marks (press Save to apply); *Discard changes* reverts to what is saved.
- **Dashboard** shows today’s counts, total records, overall % and recent trend, all computed from database rows.
- **Attendance History** lists every saved day; edit or delete a whole day.
- **Reports** filter by student, roll number, class and date range, with three live graphs (present vs absent, day by day, student-wise %) → *Download PDF*, *Complete Class Report*, *Print Report*, per-student PDF.
- **Analytics** has Today / This Week / This Month / Custom filters and six charts.
- Removing a student is a *soft delete*: they leave the class list but their history stays in reports (restore from **Settings**).
- Attendance % = (Present + Leave) ÷ records. Leave can be excluded in **Settings**.
- **Student-wise attendance** (Reports, Analytics and the Complete Class Report PDF) shows ONE line per student with two parts: the **blue** part is the leave %, the other part is the present % coloured by level (**red** 0–40%, **orange** 40–50%, **yellow** 50–70%, **green** 70–100%). The empty rest of the line is absent.

## 7. Test checklist (run through once after deploying)

1. Create account, sign in; refresh the page – still signed in, data intact.
2. Add 3 students; try a duplicate roll number (should be rejected); edit one.
3. Open the app on a **second device/browser**, sign in with the same account, keep it on *Dashboard*.
4. On device 1 mark attendance and save → device 2 dashboard numbers and charts update by themselves; the top-bar pill shows **Live**.
5. Edit a saved day, then check History, Reports and Analytics change.
6. Remove a student → list updates on both devices, old records still appear in reports.
7. Download the class PDF, the complete report and a student PDF; try Print.
8. Sign out, sign in again – everything is still there.

## Mobile app & offline mode (works like a Snapchat outbox)

ClassTrack is an installable app (PWA). Open the deployed **https** link on your phone:
- **Android / Chrome:** menu → *Install app* (or Settings → *Mobile app & offline* → *Install app*).
- **iPhone / Safari:** Share → *Add to Home Screen*.

Without internet you can still open the app, add or edit students, mark and save attendance, delete a day and change settings.
Each change is saved on the phone and shown at once. The top bar shows **Offline · 3 waiting**; as soon as the connection returns
the changes upload by themselves (**Uploading… → All uploaded**). Attendance saved offline shows a **Waiting to upload** chip.

- Sign in once while online. After that the app opens offline with your last synced data.
- If a waiting change is rejected by the server (for example the same roll number was added on another device) you get a message and the app refreshes to the server's version.
- PDFs, charts, import from PDF/photo, password change and sign-in need internet (or a library that was already loaded once).
- The service worker only runs on **https** (or localhost). After you deploy a new version, close and reopen the app once to update.
- Dashboard shows a 🔥 attendance streak: consecutive school days with attendance taken (Sunday is skipped).

## Graphs

Every graph, total and report counts **only students who are still enrolled**. Records of removed students stay in the database
(so you can restore them) but are left out of the dashboard, analytics and report charts. A removed student only appears in Reports if you pick them yourself.
Graphs: attendance heat-map (tap a day to open it), gradient daily/weekly/monthly bars, trend line with 7-day average,
donuts with the percentage in the middle, weekday radar, student attendance bands, class comparison (when you have 2+ classes),
star-students podium and sparklines on the dashboard tiles.

## Notes & limits

- **3D visuals:** the dashboard dial (one bead per student: green present, blue leave, red absent, grey not marked) and the login cap use Three.js r128 from cdnjs. If WebGL is unavailable or the user prefers reduced motion, the app shows the flat 2D ring instead and nothing else changes.

- PDF text uses the standard Latin fonts built into jsPDF, so names written in Urdu/Arabic script will not render in PDFs (they display fine in the app). Roman-script names work everywhere. Supporting non-Latin names would need an embedded TTF font.
- All records are loaded in pages of 1,000, so large classes with years of history work, but extremely large datasets (hundreds of thousands of rows) would call for server-side aggregation.
- Free Supabase projects pause after a week of inactivity; open the dashboard to resume.
- Take occasional backups: Supabase **Database → Backups** (paid plans) or export tables as CSV from **Table Editor**.

## Import students from old attendance files

Students page → **Upload student data**. Upload PDFs (text or scanned), photos (JPG/PNG), Excel (.xlsx/.xls), CSV or TXT files, or paste a Google Sheet link.
Names, roll numbers and class are read automatically, merged across files, and shown in an editable preview.
**Fixing wrong student details:** if a student in the file is already saved (same GR / roll number first, otherwise same name), the file **replaces the old record** (name, father name, number, class). The review table shows what will change (*Replaces old record · Father: “Imran” → “Imran Khan”*) and you can untick any row. Blank cells in the file never erase saved details. Students with nothing to change are left alone, new students are added, and nothing is saved until you press **Save**.
Scanned PDFs and photos use OCR (loaded on demand from a CDN), so check spelling in the preview. Text PDFs and CSV are the most accurate.

## Email templates (OTP / confirm code, Vercel style)

> **Sign-up shows a "Confirm email" button instead of a code?** The app now asks for the 6-digit code right after sign-up, but the email text comes from Supabase. Open **Authentication → Emails → Templates → Confirm signup**, paste `email-templates/confirm-signup.html` (it contains `{{ .Token }}`, not `{{ .ConfirmationURL }}`), set Subject to `Your ClassTrack security code: {{ .Token }}` and save.


Supabase keeps email designs in the dashboard, so paste these once: **Authentication → Emails → Templates**. For each template paste the file's HTML into *Message body* and set the *Subject*:

| Supabase template | File | Subject |
|---|---|---|
| Confirm signup | `email-templates/confirm-signup.html` | `Your ClassTrack security code: {{ .Token }}` |
| Magic Link (used for the sign-in / new-email OTP) | `email-templates/magic-link.html` | `Your ClassTrack security code: {{ .Token }}` |
| Reauthentication | `email-templates/reauthentication.html` | `Your ClassTrack security code: {{ .Token }}` |
| Reset Password | `email-templates/recovery.html` | `Reset your ClassTrack password` |
| Change Email Address | `email-templates/email-change.html` | `Confirm your new ClassTrack email` |

Having the code in the subject is what makes Gmail show its own **Code requested / Copy code** card, like Vercel. The code mails contain only `{{ .Token }}` (no link), so the user types (or pastes) the code into the app. The templates are a branded card with the code in a tap-and-hold-to-copy box.

## Import attendance file (CSV / Excel / Google Sheet)

*Attendance → Import attendance file*. Three ways, all read the same layouts and show the same review screen:

- **CSV**: choose one or more `.csv` files.
- **Excel**: choose `.xlsx`, `.xlsm`, `.xls` or `.ods` files. Every tab is read (tabs without a *Name* column are ignored). Title rows above the header are skipped. Real Excel date headers work.
- **Google Sheet**: paste the sheet link and press *Load Google Sheet*. The sheet must be shared as **Anyone with the link → Viewer**. Open the tab you want first so the link ends with `#gid=…`. (Or use *File → Download → Excel / CSV* in Google Sheets and upload that file.)

Students, dates and P / A / L marks are filled in automatically, matched to your students (by name, father name and register no.) and shown for review. Only students that already exist are filled in; names that are not found are skipped and never added as new students. Tap a mark to change it, untick a date to skip it, then Save.

**Fixing wrong attendance:** correct the CSV / Excel / Google Sheet and import it again. The marks in the file replace the saved ones; every saved mark that will change has an **orange outline** (hover to see what is saved now) and the Save button shows how many will be corrected. Tick *Blank cell removes the saved mark* if a wrongly marked cell should be removed (a day column that is completely blank never removes anything).

Accepted layouts (comma, semicolon or tab separated CSV; Excel "CSV UTF-8" is fine). Status can be `P`/`A`/`L`, `present`/`absent`/`leave`:

**1. One column per day (wide)**
```csv
S.No,Name,Father,2 Nov,3 Nov,4 Nov
27,M.Raheel,Deen Muhammad,A,P,P
```
Day headers can be `2 Nov`, `2 Nov 2026`, `2026-11-02`, `02/11/2026`, an Excel date, or just `2` (then the month / year picker in the import window is used). Extra columns such as Present / Absent / Percent are ignored.

**2. One row per record (long)**
```csv
no,name,father,class,date,status
27,M.Raheel,Deen Muhammad,CIT 3rd Year,2026-11-02,present
```
`date` can be `2026-11-02`, `02/11/2026` or `2 Nov 2026`.

Excel and the Google Sheet import need internet the first time (the Excel reader loads once from a CDN and is then cached).

## Phone storage mode and database-down behaviour

- **Guest account** button on the sign-in screen: everything is saved only on the phone. No account or database needed.
- **Signed-in accounts** keep working from the copy on the phone when the database is down; changes wait and upload when it is back.
- **Offline sign-in** works for an account that has signed in with its password on that phone at least once after this update.
- **Settings > Backup**: download all data as a file, restore it, or add phone-storage data to a database account.
- New accounts cannot be created while the database is down. Clearing browser data erases everything saved on the phone.
- To give data to someone, send them the **Download backup** file; they use *Restore from file*. The file holds all student details in plain text.
- **Delete all records** erases students and attendance from the database and this phone (a backup is downloaded first).
- **Create account while the database is down** makes an account on the phone (email + password). While the database works, accounts are created online only.
  When the database is back and the app is open, it registers by itself (the password is kept encrypted on the phone only until then); it shows as *Email not verified* until the emailed code is entered (needs *Confirm email* ON in Supabase).
