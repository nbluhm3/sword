# Sword: setup

Sword uses two free accounts. GitHub shows the app at a web address. Supabase keeps your verses matching between devices. Websites move their buttons around, so if a name is slightly different, look for the closest match.

## 1. Set up the storage (Supabase)

1. At https://supabase.com, open the Sword project.
2. Open **SQL Editor**, paste in everything from `setup.sql`, and press **Run**.
3. Open **Authentication**, **Users**, **Add user**, **Create new user**. Enter an email and password, and leave **Auto confirm** ticked. Do this once for each person.
4. In **Authentication**, find **Sign In / Providers** and turn off **Allow new users to sign up**.
5. Find the **Project URL** (press **Connect** at the top) and the **Publishable key** (**Project Settings**, then **API Keys**). Put them between the quotes in `config.js` and save. **Never use a key marked secret or service_role.**

## 2. Put the app online (GitHub)

1. At https://github.com, make a **New repository** called `sword`. Choose **Public**. Your verses are not in it.
2. Press **uploading an existing file**, drag in every file from this folder, and press **Commit changes**.
3. Open **Settings**, then **Pages**. Under **Branch** choose `main`, then **Save**.
4. After a few minutes, that page shows the app's address.

## 3. Use it on each phone and computer

1. Open the address in Chrome.
2. On a phone: the three-dot menu, then **Add to Home screen** or **Install app**.
3. Open **Settings** in Sword and sign in. Each person uses their own email and password.
4. The first time you practice **Out loud**, allow the microphone.

## Good to know

- **Word perfect.** Capital letters and punctuation don't count. In the voice quiz, words that sound the same ("their" and "there") both count as right.
- **When verses come back.** Each good review makes the next wait longer: 1, 2, 4, 7, 14, then 30 days. A miss brings the verse back the next day. One correct recall makes it Familiar. Three on different days, with the last after a week's wait or more, makes it Memorized. First letters, fade out and blanks move the review along but don't count as recalling it.
- **Internet.** Practice works without it, except **Out loud**, **Say the word** and syncing.
- **Privacy.** Each person sees only their own verses in the app. Whoever owns the Supabase project can see everything in its dashboard. In the voice quiz, Chrome usually sends your voice to Google to turn it into text.
- **Pausing.** Supabase pauses free projects after about a week with little use. Verses stay on your device. Sign in to Supabase and press **Resume project** to sync again.
- **Backups.** Now and then, press **Download a backup** in Settings.
