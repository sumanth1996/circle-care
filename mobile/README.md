# Circle Care for iPhone

The first version of the Circle Care app, for your own iPhone. It opens with Face ID, shows Elder's day or Guardian's day,
and reminds Elder at medicine times with the app closed. Everyone in it is made up. Nothing leaves the phone.

## Put it on your iPhone

It costs nothing, and takes about an hour the first time, most of it downloads.

**You need:** a Mac with an Apple chip, an iPhone on iOS 17 or later with a passcode, a cable, and your Apple account (the
free kind).

1. **Get Xcode.** Install Xcode from the Mac App Store (version 26.4 or later; it needs a recent macOS, and the App Store
   says so if yours is too old). Open it once and let it install the iOS part.
2. **Sign in to Xcode.** Xcode, Settings, Accounts, then + and your Apple account. Apple shows its developer agreement:
   reading and accepting it is yours to do. Then choose Manage Certificates, + and Apple Development.
3. **Get Node.** Install version 22 or later from nodejs.org.
4. **Ready the iPhone.** Connect it to the Mac and tap Trust. On the iPhone, open Settings, Privacy & Security, Developer
   Mode, and turn it on. The phone restarts.
5. **Install Circle Care.** In Terminal, one line at a time:

   ```
   git clone https://github.com/sumanth1996/circle-care.git
   cd circle-care/mobile
   npm ci
   npm run iphone
   ```

   Pick your iPhone when it asks. If it offers to install CocoaPods, say yes: it puts Apple packages together. The first
   build takes a while.
6. **Trust it on the iPhone.** The first time, the phone won't open the app. Go to Settings, General, VPN & Device
   Management, tap your Apple account and tap Trust. Then open Circle Care.

## Every 7 days

An app installed with a free Apple account opens for 7 days. More, About Circle Care shows the last day. To keep going,
connect the iPhone and run this in `circle-care/mobile`. What you marked stays on the phone.

```
git pull
npm ci
npm run iphone
```

If the phone refuses the app with a message about its identifier, someone else has registered the same one. Change
`bundleIdentifier` in `app.json` to a name of your own and run the last line again.

## Try these on the phone

A simulator can't show them, so they are worth a look on the real one.

- Open it with Face ID, then once with your passcode (look away until the phone offers it).
- More, Test a reminder, then close the app and lock the phone. It comes in 1 minute.
- Turn on airplane mode and do the same.

## How it is made

- **Expo** (React Native) with Expo Router. Its packages are its own: `mobile/` isn't part of the website's install, build
  or deploy.
- **One set of care rules.** Medicines, late doses, sharing, wording and the made-up circle come straight from the
  website's `../src` (`shared-paths.js`). Don't copy a rule here; change it there.
- **The circle on the phone** is one encrypted file (AES-256-GCM) whose key stays in the iPhone's Keychain
  (`src/phone/vault.ts`). Nothing is read before the unlock (`src/phone/gate.ts`).
- **Reminders** are set on the phone itself (`src/phone/reminders.ts`). There are no push alerts, analytics, crash reports,
  over-the-air updates or Expo cloud builds, and the app calls no server.
- **Two bits of Apple code** are in `modules/circle-care-phone`: the logo cover in the app switcher, and asking for the
  passcode on its own.

## Checks

`npm run typecheck`, `npm run lint`, `npm test` and `npm run audit:deps` here. On GitHub, the iPhone app workflow also runs
the real app in an iPhone simulator (`ui-tests/`) and keeps pictures of its screens. On a Mac:
`npx expo prebuild --platform ios && ruby ui-tests/add-target.rb && ui-tests/run.sh`.

New versions of the app's packages aren't proposed automatically yet. Expo's packages move as one set: use
`npx expo install --fix` when going to a new Expo version.
