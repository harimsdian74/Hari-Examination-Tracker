# Setup and Google AI Studio Prompts

## A. Accounts
1. **Firebase console:** create a project (decline Analytics), stay on Spark.
   - Authentication > Sign-in method: enable Email/Password and Google.
   - Firestore: create in `asia-south1`, production mode; paste the rules from file 05 and Publish.
   - Project settings > add a Web app; copy the config. Cloud Messaging > generate the Web Push (VAPID) key.
2. **GitHub:** create a private repository; connect or export the AI Studio project to it.
3. **Cloudflare:** Workers & Pages > Pages > connect the repository. Build command `npm run build`, output `dist`. Project name `hari-examination-tracker` (if free).
4. Firebase > Authentication > Settings > Authorized domains: add your `.pages.dev` address.

## B. Prompts (one at a time)
First attach files 01-05, `seed-data.json` and your tick screenshot. If the JSON won't attach, paste its text.

**Prompt 0**
> Read these files. Build "Hari Examination Tracker" exactly as written, one step at a time when I ask. Use my own Firebase project (config below), only free Spark features, no Cloud Storage, Functions or Analytics. Never invent or change question counts; use seed-data.json. Do not write code yet; list anything unclear.
> [paste Firebase web config]

**Prompt 1**
> Create the React + Vite + TypeScript + Tailwind project with routing, left sidebar (drawer on phones), all pages as placeholders, light/dark/system themes and accent colours.

**Prompt 2**
> Add sign up, sign in (username or email, and Google), email verification, password reset link and the Firestore offline cache, following files 02, 03 and 05.

**Prompt 3**
> Build Subjects: chapter list, number grids with ticks, counts, and additional questions.

**Prompt 4**
> Build the live countdown to the second (10:00 AM IST), side timer and colourful editable timetable from seed-data.json.

**Prompt 5**
> Make it an installable PWA with an Install App button, working offline.

**Prompt 6**
> Build subject copies (+), Dashboard tables, Revision manager, and the Tamil/English section builder.

**Prompt 7**
> Build the daily planner and calendar, including the "Also tick in subject?" question and unfinished-item prompt.

**Prompt 8**
> Build the focus timer with questions mode, alarm, user music in IndexedDB and the focus calendar.

**Prompt 9**
> Build Analysis, streaks, badges, Exam Records and the progress graph.

**Prompt 10**
> Add FCM web push: ask permission with a button, save the token under users/{uid}/tokens, handle messages in the PWA service worker. Create scripts/notify.mjs (firebase-admin) that sends days left until 3 March 2027 10:00 IST to all tokens (collectionGroup "tokens", batches of 500, remove invalid ones), and .github/workflows/notify.yml with cron "30 0,12 * * *" (6 AM and 6 PM IST), manual run enabled, reading secret FIREBASE_SERVICE_ACCOUNT.

**Prompt 11**
> Add the 3D and scroll effects from file 04, lazy-loaded, with the off switch.

**Prompt 12**
> Add backup download and full account deletion (file 05). Then review security, offline behaviour and mobile layout, and list and fix problems.

## C. After Prompt 10
Firebase > Project settings > Service accounts > generate a key. Put the whole JSON in GitHub > Settings > Secrets > Actions as `FIREBASE_SERVICE_ACCOUNT`, then delete the downloaded file. Scheduled runs can be a few minutes late.

## D. When something fails
> This step fails: [what I did, what I expected, exact error]. Fix only this; do not change other features.
