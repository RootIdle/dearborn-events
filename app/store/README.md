# App Store submission

The listing text (English + Arabic), categories, age rating and review info live in
[../store.config.js](../store.config.js) and are pushed with EAS Metadata. Everything EAS
can't push is below: enter it once in App Store Connect.

## Order of steps (once the Apple Developer account is active)

1. **Demo account** (see below) exists in hosted Supabase.
2. First build + upload: `eas build -p ios --profile production --auto-submit`.
   EAS asks for your Apple ID, creates the certificates and the App Store Connect app record.
3. Put the App Store Connect app ID (`ascAppId`) into `eas.json` → `submit.production.ios`.
4. Push the listing: `APPLE_REVIEW_PASSWORD=… APPLE_REVIEW_PHONE=… npx eas-cli metadata:push`
5. In App Store Connect, fill in **App Privacy**, **Content Rights**, the **age rating** questions EAS
   doesn't cover, **pricing** (Free), and upload **screenshots**.
6. Select the build, then Submit for Review. Release is manual (`automaticRelease: false`).

## Demo account for App Review

Apple can't receive our sign-in emails, so `appreview@exploredearborn.com` signs in with a
6-digit password typed into the code field (no email is sent; see `src/lib/auth.tsx`).
The address doesn't need a real mailbox.

Create it in the Supabase dashboard (project "Explore Dearborn - App"):

1. Authentication → Users → **Add user → Create new user**
   - Email `appreview@exploredearborn.com`, password = any 6 digits, **Auto Confirm User** on
2. SQL Editor:
   ```sql
   update profiles set display_name = 'App Review', show_attendance = false
   where id = (select id from auth.users where email = 'appreview@exploredearborn.com');
   ```

Keep the password out of git. After the app is approved, change it (Users → the user → reset password)
and clear anything the reviewer saved. If a reviewer deletes the account, just create it again.

## App Privacy (App Store Connect → App Privacy)

"Do you or your third-party partners collect data from this app?" **Yes.** Tracking: **No** for every type.

| Data type | Linked to user | Used for tracking | Purpose |
|---|---|---|---|
| Contact Info → **Email Address** | Yes | No | App Functionality |
| Contact Info → **Name** | Yes | No | App Functionality |
| User Content → **Other User Content** (saved events, Interested / Going, likes, hearts sent to people going) | Yes | No | App Functionality |
| Identifiers → **Device ID** (random per-install ID: guest likes, sponsor counts, daily active devices) | **No** | No | App Functionality, Analytics, Third-Party Advertising |
| Usage Data → **Product Interaction** (last time a signed-in user opened the app) | Yes | No | Analytics |
| Usage Data → **Advertising Data** (views/taps on featured and boosted events) | **No** | No | Analytics, Third-Party Advertising |

Not collected: location, contacts, photos, browsing history, purchases, diagnostics/crash data,
financial info, health. Calendar access is write-only (we never read it), so it isn't "collected".
Language preference stays on the device. Weather comes from the National Weather Service for a fixed
Dearborn location; nothing about the user is sent, so it isn't "collected".

Profile photos (uploaded, or from Google sign-in): add User Content → **Photos or Videos**, linked, App Functionality.
When we add **push notifications**, nothing new to declare (a push token is not a listed data type).
If we ever add crash reporting or analytics SDKs, update this.

Privacy policy URL: https://exploredearborn.com/privacy/ (already matches the table above).

## Other App Store Connect answers

- **Content Rights:** "Does your app contain, show, or access third-party content?" **Yes**, and we
  have the rights: public calendars (City, library, venues) and events organizers submit
  themselves, shown with their source.
- **Age rating:** 4+. Answer "None" to everything. If asked about advertising: yes (paid Featured
  and boosted events, sold on the website). User-generated content: **yes** (names and profile photos on Going lists), moderated: report and block on every Going list, reports in the portal Review queue, two photo reports remove a photo automatically.
  Web access: no unrestricted browser.
- **Encryption:** handled. `usesNonExemptEncryption: false` in app.json (HTTPS only).
- **Sign in with Apple:** on, alongside Google (guideline 4.8). ✓
- **Account deletion:** Profile → Delete account (guideline 5.1.1(v)). ✓
- **Price:** Free. Availability: United States to start.

## Screenshots

Required: **6.9" iPhone** (1320 × 2868 portrait). Apple scales these down for smaller iPhones.
Up to 10; 5 is plenty. Take them on an iPhone 16/17 Pro Max-size screen, or from the simulator
on an EAS build. No Expo Go UI may be visible.

Suggested set (English, then the same set in Arabic for the ar-SA listing):

1. **Discover**: today's events and the featured card
2. **Event detail**: a city event with time, place, "N going"
3. **Explore**: category tiles
4. **Saved**: a few saved events
5. **Arabic**: Discover in Arabic (shows RTL)

Avoid screenshots that show the fake local test data (e.g. "Live Jazz Night", Sarah Kassem).
Use the hosted data in a preview or production build.

## Version 2.0.0 (November 2026)

### App Privacy: add these to the existing answers (App Store Connect > App Privacy)
| Data type | Collected | Linked to the person | Tracking | Purpose |
| --- | --- | --- | --- | --- |
| Precise Location | Yes, only when the person taps "Check in here" (kept 30 days, never for under-18s). "Near me" on the Map stays on the phone. | Yes | No | App Functionality |
| Photos or Videos | Yes, Moments photos they choose to post (deleted after 24 hours) | Yes | No | App Functionality |
| Other User Content | Yes, Circle posts, event wall posts, crew plans | Yes | No | App Functionality |
| Contacts | No (friends are found by username) | | | |
Everything already declared for 1.0.2 (email, user ID, name/username, profile photo, product interaction) stays.

### Age rating (App Store Connect > App Information > Age Rating)
- User-generated content: Yes (Circle posts, Moments, event walls), with reporting, blocking and moderation.
- Messaging and chat: No (no direct messages).
- The app's own minimum age is 13 (onboarding asks for a birth year).

### Screenshots
The files in store/screenshots/ show the 1.0 design. Replace them with 2.0 screens taken from TestFlight
build 33 on a 6.9" or 6.7" iPhone (1320 x 2868 or 1290 x 2796), English and Arabic. Suggested set: Home,
event page, City tab, Circle, crew plan, Passport. Until they're replaced, don't run `eas metadata:push`
(it uploads whatever is in that folder); edit text in App Store Connect instead, or ask Claude to push text only.

### Release steps
1. Build 33 to TestFlight (`eas build -p ios --profile production --auto-submit`), test it.
2. App Store Connect: + Version 2.0.0, choose build 33, paste What's New / description from store.config.js
   (or push metadata once screenshots are ready), update App Privacy and Age Rating above, review notes.
3. Submit for review. Release is manual (`automaticRelease: false`): press Release when approved.
