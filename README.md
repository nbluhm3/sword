# Sword: setup

Sword uses three free accounts. GitHub shows the app at a web address. Supabase keeps your verses matching between devices. API.Bible supplies the words when you look up a verse. Websites move their buttons around, so if a name is slightly different, look for the closest match.

## 1. Set up the storage (Supabase)

1. At https://supabase.com, open the Sword project.
2. Open **SQL Editor**, paste in everything from `setup.sql`, and press **Run**.
3. Open **Authentication**, **Users**, **Add user**, **Create new user**. Enter an email and password, and leave **Auto confirm** ticked. Do this once for each person.
4. In **Authentication**, find **Sign In / Providers** and turn off **Allow new users to sign up**.
5. Find the **Project URL** (press **Connect** at the top) and the **Publishable key** (**Project Settings**, then **API Keys**). Put them between the quotes in `config.js` and save. **Never use a key marked secret or service_role.**

## 2. Set up verse lookup (API.Bible)

You can skip this and type passages yourself. One API.Bible account covers both of you.

1. At https://api.bible/sign-up, make a free account on the **Starter** plan. Say that the app is **non-commercial**: a private Bible memory app for two people.
2. In its dashboard, open **Plan**, **Edit Plan**, **Edit Bible Licenses**, and choose **NKJV**, **NLT** and **NIV**. The free plan allows three.
3. Copy your **API key** from the dashboard. Treat it like a password: don't put it in any of these files or on GitHub.
4. In Supabase, open **Edge Functions**, then **Secrets**. For **Key** enter `API_BIBLE_KEY`, for **Value** paste your key, and press **Save**.
5. Still in **Edge Functions**, press **Deploy a new function**, then **Via Editor**. Delete the example code and paste in everything from `bible-function.js`.
6. Name the function exactly `bible`, and press **Deploy function**.
7. In Sword, sign in, open **Add**, type `John 3:16`, and press **Find the verse**.

## 3. Set up daily reminders

You can skip this too. Setting it up once covers both of you.

1. In Supabase, open **SQL Editor**, paste in everything from `reminders.sql`, and press **Run**.
2. Open **Edge Functions**, press **Deploy a new function**, then **Via Editor**. Delete the example code and paste in everything from `remind-function.js`.
3. Name the function exactly `remind`, and press **Deploy function**. There is no key to add.
4. On each phone, open Sword from its home screen icon, sign in, and open **Menu**, then **Settings**. Under **Daily reminder**, choose a time, tick the box, and allow notifications.
5. Press **Send a test reminder**.

## 4. Set up the Us tab

This makes a shared area that only the accounts in your Sword project can open.

1. In Supabase, open **Authentication**, then **Users**, and check that both of you are listed. If someone is missing, add them the way section 1 describes.
2. Open **SQL Editor**, paste in everything from `us.sql`, and press **Run**. If you add an account later, run it again.
3. On each phone, sign in to Sword, open **Menu**, then **Us**, and enter your name.

## 5. Put the app online (GitHub)

1. At https://github.com, make a **New repository** called `sword`. Choose **Public**. Your verses are not in it.
2. Press **uploading an existing file**, drag in every file from this folder, and press **Commit changes**.
3. Open **Settings**, then **Pages**. Under **Branch** choose `main`, then **Save**.
4. After a few minutes, that page shows the app's address.

## 6. Use it on each phone and computer

1. Open the address in Chrome.
2. On a phone: the three-dot menu, then **Add to Home screen** or **Install app**.
3. In Sword, open **Menu**, then **Settings**, and sign in. Each person uses their own email and password.
4. The first time you practice **Out loud**, allow the microphone.

## Good to know

- **Word perfect.** Capital letters and punctuation don't count. Out loud, words that sound the same ("their" and "there"), "don't" and "do not", and close spellings of Bible names count as right. If it keeps mishearing a word in one verse, open **Did it mishear a word?** after reciting.
- **When verses come back.** Each good review makes the next wait longer: 1, 2, 4, 7, 14, then 30 days. A miss brings the verse back the next day. One correct recall makes it Familiar. Three on different days, with the last after a week's wait or more, makes it Memorized. First letters, fade out and blanks move the review along but don't count as recalling it.
- **Internet.** Practice works without it, except **Out loud**, **Squire**, **Say the word**, **Find the verse** and syncing.
- **Looked-up verses.** API.Bible requires saved text to be checked for changes at least every 30 days. Sword does this by itself when you open it signed in, with internet. If you change the words by hand, the verse becomes your own typed text and isn't checked again. Out loud reads the NLT back to you, but only shows NKJV and NIV passages, because API.Bible doesn't allow those to be read aloud.
- **Reminders.** They come within about five minutes of the time you choose, once a day, and only if verses are ready. A phone that is off or saving battery may show it later. Signing out turns the reminder off on that device.
- **Sharing.** In **Us** (under **Menu**), you can both change or delete a shared playlist. To practice one, add its verses to your own, which copies them. The bars count memorized verses. You see each other's name, and progress on shared playlists only. Notes and other verses stay private. Changing something shared needs internet. Shared playlists aren't in backups, but the verses you added from them are.
- **Squire.** The middle tab is a voice partner that quizzes you on today's verses, a playlist or one verse. With more than one verse, Squire says a reference, you say the verse and then its reference, and it goes straight to the next one. You hear how you did at the end. To see each result as you go, choose **Show how I did** in **Settings**, under **Squire**. **Quick quiz** asks what comes next, where a verse is found, and which verse fits a theme. Those answers don't change your reviews. **My progress**, or asking "how am I doing?", tells you about the last seven days. Your first try at each verse is saved, like the Out loud mode, so after a hint or a miss the verse comes back tomorrow. Hints build up: the theme, then the next word, then first letters. Say "hint", "skip", "next", "try again", "I'm done", "it misheard me" or "stop", or use the buttons. The microphone turns off when you leave the tab. In **Settings**, under **Squire**, you can choose the voice, speed and session length, turn off hints, or have it wait for a tap before listening. Those choices stay on that device. If Squire keeps going quiet or interrupts itself, turn off **Let me interrupt by talking** there.
- **Playlists.** They're in **Verses**, under **Playlists**. Each theme fills its own, and **New playlist** makes one you choose yourself. Playing a verse before it's due is extra practice and doesn't move its next review, unless you miss it.
- **Themes.** Sword suggests them from the words in a verse. Tick or untick them in the **Themes** drop-down on a verse. To make your own, type a name at the bottom of that list. It gets its own playlist, and it goes away when no verse uses it. To change the suggestions, edit the word lists in `themes.js`.
- **Privacy.** Each person sees only their own verses in the app, plus what you share in **Us**. Whoever owns the Supabase project can see everything in its dashboard. In the voice quiz and with Squire, Chrome usually sends your voice to Google to turn it into text. When a looked-up passage is shown, Sword tells API.Bible it was viewed, using random codes and not your name or email.
- **Pausing.** Supabase pauses free projects after about a week with little use. Verses stay on your device. Sign in to Supabase and press **Resume project** to sync again.
- **Backups.** Now and then, press **Download a backup** in Settings.
