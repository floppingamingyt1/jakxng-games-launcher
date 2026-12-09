# Jakxng Games Launcher (desktop app)

The launcher page is `web/index.html` (the original look). `npm start` copies it to `ui/`, bundles the Supabase
library so it works offline, and opens it in a desktop window at `jgl://app/index.html`.

## Run it
    npm install
    npm start

## Build the Windows installer
    npm run dist          # makes dist/*.exe (installer and portable)
or push a tag like `v0.1.0` and GitHub Actions builds it and attaches the .exe files to the release.

## Folders
Everything is created inside `Documents/Jakxng Games Launcher/`:
- `Games/`     installed games (each in its own folder with a `game.json`), served at `jgl://game/<id>/`
- `Captures/`  screenshots and clips

## From the page
`window.jakxngApp` exists only inside the app: `isApp`, `info()`, `openFolder('root'|'games'|'captures')`, `installed()`, `toggleFullscreen()`.

## Offline play (step 1)
- The page bridge (`extra/app-bridge.js`) asks Supabase to confirm the login whenever the app is online and tells the app.
- The app keeps an encrypted offline pass (`offline-pass.bin` in the app's data folder) with who signed in and when.
- Offline: 7 days of play since the last confirmation. Days 5 to 7 show an orange warning. After that, or if the computer clock was moved back, or if nobody has signed in, the page is locked until the player goes online.
- The rules are in `offline.js`. Tests: `npm test` (rules) and `node test/bridge.test.js` (page behaviour, needs Playwright).

## Still to do
Installer for games, the Cloudflare Worker, game updates, play window.


## Installing games (step 5)
- Set your Worker's address in **config.json** (`downloadUrl`) before building. Until then, Install says the download service is not set up.
- The launcher lists only games whose **Available on** is *Launcher* or *Both* and that have a **published build** (admin panel > Launcher).
- Install: checks free space, downloads from the Worker (resumes if interrupted), checks the checksum, unpacks to a temporary folder, then swaps it in. A failed update leaves the old version playable.
- Games live in `Documents/Jakxng Games Launcher/Games/<game id>/current/`. Partial downloads are kept in `.downloads` so they can resume.
- `npm test` runs the rule tests (offline play, zip safety, downloads, installs). `npm run test:ui` runs the page tests in a browser.

## Playing (step 6)
- Play opens the game in its **own window** (F11 = fullscreen). Closing the window ends the play session and records the playtime.
- Each game has its own address (`jgl://g<hash>/current/...`), so games cannot read each other's files, saves or storage. Only the game's own folder is reachable.
- Games run with cross-origin isolation (SharedArrayBuffer and multi-threaded WebAssembly work), file serving supports Range requests (video/audio seeking, big models), and the window is not throttled in the background.
- A game can tell it's in the launcher: `window.jakxngGame` exists (`inLauncher`, `getAuth()` -> `{userId, username, accessToken}`, `onAuth(cb)`), and the page address has `?launcher=1`. Use either to load the HD assets.
- Games get fullscreen, pointer lock, gamepad and clipboard-write. Camera, microphone and screen capture are refused.


## Self-updating (step 7)
- The installed app (not the portable one) checks the newest GitHub release 20 seconds after it opens and every 4 hours, downloads a newer version quietly in the background, and shows **Restart to update**. If the player ignores it, it installs when they close the launcher. It won't restart while a game window is open.
- To publish an update: create a release with a tag like `v0.2.1` on the launcher repo. The workflow uses the tag as the version and attaches the installer, `latest.yml` and the `.blockmap` file. The release must be public and not a draft. `latest.yml` is what the apps look at, so never delete it from a release.
- The launcher repo must be **public** (the app reads releases without a key). Never put a secret in it.
- **Minimum version:** `launcher-update-setup.sql` adds the `min_version` setting in `site_settings`. Set it to `{"version":"0.2.0","message":"..."}` and every launcher older than that is locked on an "Update required" screen until it updates. The last value is remembered, so it also applies offline.
- Per-game minimums (`min_launcher` on a build) are separate and are checked by the Worker when installing.
- Versions 0.1.0 and earlier have no updater, so install the first updatable version by hand once.
