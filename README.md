# Jakxng Games Launcher (desktop app)

The launcher page is `web/index.html` (the original look). `npm start` copies it to `ui/`, bundles the Supabase
library so it works offline, and opens it in a desktop window at `jgl://app/index.html`.

## Run it
    npm install
    npm start

## Build the Windows installer
    npm run dist          # makes dist/*.exe (the Windows installer, named Jakxng-Games-Launcher-Setup.exe)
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
- The installed app checks the newest GitHub release 20 seconds after it opens and every 4 hours, downloads a newer version quietly in the background, and shows **Restart to update**. If the player ignores it, it installs when they close the launcher. It won't restart while a game window is open.
- To publish an update: create a release with a tag like `v0.2.1` on the launcher repo. The workflow uses the tag as the version and attaches the installer, `latest.yml` and the `.blockmap` file. The release must be public and not a draft. `latest.yml` is what the apps look at, so never delete it from a release.
- The launcher repo must be **public** (the app reads releases without a key). Never put a secret in it.
- **Minimum version:** `launcher-update-setup.sql` adds the `min_version` setting in `site_settings`. Set it to `{"version":"0.2.0","message":"..."}` and every launcher older than that is locked on an "Update required" screen until it updates. The last value is remembered, so it also applies offline.
- Per-game minimums (`min_launcher` on a build) are separate and are checked by the Worker when installing.
- Versions 0.1.0 and earlier have no updater, so install the first updatable version by hand once.

## Download link for the website
The installer has no version in its name, so this address always gives players the newest one:
`https://github.com/floppingamingyt1/jakxng-games-launcher/releases/latest/download/Jakxng-Games-Launcher-Setup.exe`
It only works once a release built with this setup exists (older releases used versioned names). Releases marked "pre-release" or "draft" are not counted as the latest.

## Captures (screenshots)

- Press **F12** in the launcher or in any game window. A PNG is saved to `Documents/Jakxng Games Launcher/Captures/<game>/<game> - <date time>.png` and a small notification appears.
- Open the gallery from the account menu (top right), **Captures**. It lists everything in that folder, newest first, with a filter by game, **Show in folder** and **Delete**.
- Put pictures in a game's folder by hand and they show up too (png, jpg, webp, and webm/mp4 clips).
- Screenshots only for now. Recording game windows is not built.

## Fonts

The Inter font is bundled in `assets/fonts` (SIL Open Font License, see `OFL.txt`), so the launcher looks the same offline. The seasonal holiday fonts still need internet and fall back to a system font without it.

## Home screen

The launcher opens on the **Library**: every game you can play, with the ones installed on this computer first. Click an installed game to start it straight away. Click one that isn't installed to see its Install button. The Store tab is still there.

## Admin panel

Admins get the same full-screen dashboard as the website: Overview, Games, Launcher builds, Banner, Analytics, Team, Appearance and Site. Open it from Settings, then Admin panel. The Launcher builds page is where you add a zip build and set the lowest allowed launcher version.

## Web games

The **Web games** tab (under Library) lists games set to "Website" in the admin panel. Press Play and the game runs inside the launcher's player, no install. Playtime counts toward your account like on the website. Press Esc to leave full screen, then Back to return. Web games need the internet. Launcher games (set to "Launcher") are installed and show in the Library instead.

## Offline

The launcher saves the last game list it loaded. With no internet it opens on that saved list, with a note, and installed games still start (within the 7 day offline limit). Web games need the internet: with no connection the Web games tab says so and Play shows a message instead of opening.

## Website, launcher, or both

In the admin panel, **Edit** a game and pick **Available on**:
- **Website**: plays in a browser and shows in the launcher's Web games tab.
- **Launcher app**: installed from a zip (Launcher builds). It shows in the Library. It has no web link or file.
- **Both**: one game with two versions. The web version (a link or an uploaded .html file) plays on the website and in Web games. The desktop version (the zip) installs from the Library. Edit the web version with **Edit** or **New web version**, and the desktop version with **Desktop builds**.

For the web version you can switch between a **link to a hosted game** and an **uploaded .html file** at any time from Edit. Switching publishes a new version, and the old uploaded file is removed.

## Tray and start with Windows
- A tray icon (the yellow Jakxng tile) sits by the clock. Click it to open the launcher. Right-click for Open, Downloads, Start with Windows, Keep running in the tray, and Quit. Hovering shows the current download and its speed.
- **Closing the window hides it to the tray** (so downloads keep going). The first time, a note says so. Turn it off in Settings > Launcher app, or in the tray menu. Quit from the tray menu to really exit. If Windows is shutting down, the launcher never blocks it.
- **Start with Windows** is off until you turn it on. It then opens quietly in the tray (`--hidden`) at sign-in. It only exists in the installed app: not in `npm start`, and not in the portable exe (which runs from a temporary folder). If you switch it off in Windows (Task Manager > Startup), the launcher notices on its next start.
- A desktop notification says when a download finishes, only if the launcher is not in front. Settings are saved in `settings.json` in the app's data folder.

## Downloads
- Every install and update goes into one queue, shown on the **Downloads** page in the left bar (a badge counts what is still going). One game downloads at a time. Each row has **Pause / Resume**, **Cancel**, and **Download next** (move a waiting game to the front), plus speed and time left. Pause all / Resume all are at the top. Finished downloads stay listed until you press Clear.
- **Pause keeps the partly downloaded files**, so Resume carries on. Cancel deletes them (after asking, if it is well under way).
- A download that stopped because the launcher could not reach the server is retried by itself when the connection comes back. Other failures show their reason with a Try again button. Signing out pauses everything.
- The queue lives in memory. If the launcher is quit, running downloads stop and their partial files stay, so pressing Install again carries on from where it was.

## Smaller updates
When a game is already installed and the new version is a single zip, the launcher does not download the whole zip.
1. It asks the file host for the end of the zip (its file list, a few KB), by byte range.
2. It compares that list with what is installed (a `manifest.json` written at install; older installs are scanned once).
3. It downloads only the files that changed, links the unchanged ones from the old folder (instant, no extra disk space; copies if the drive cannot link), builds the new version beside the old one, then swaps. A failure never touches the installed game.
- You still upload **one full game zip** each time. Nothing changes in the admin panel.
- It falls back to the normal full download when the file host does not support byte ranges, when more than 60% of the zip changed, when the zip is not the size the admin panel says, or when anything about the zip looks wrong. A missing or cut-short local file is simply fetched again (this also repairs an install).
- **Integrity:** a normal download is checked against the zip's SHA-256. A smaller update never holds the whole zip, so it checks each file's CRC-32 and size against the zip's file list instead, and checks the zip's total size against the admin panel. CRC-32 catches damage and wrong files but is not a defence against someone who can swap the zip itself; the download link is private and HTTPS, as for full downloads.
- Not covered: a game file changed on disk **without changing its size** is only noticed on installs that have no manifest (they are scanned), not on later ones.

## Admin tools
- **Publish tool** (`tools/publish-game.js`): `node tools/publish-game.js "path/to/game" --version 1.0.1 --repo you/games --notes "What's new"` zips the folder (skipping .git and junk), re-opens the zip to check it, uploads it to a release in your private games repo and prints one `JGL-PUBLISH {...}` line. Paste that line into Admin > Launcher builds > Add build > "Paste from the publish tool". Needs Node 18+ and a GitHub token with Contents: Read and write (`--token` or `GITHUB_TOKEN`). Run it with `--help` for all options. A single file must be under 4 GB and the zip under 4 GB.
- **Games repo workflow** (`tools/publish-game.workflow.yml`): copy it to `.github/workflows/` in the private games repo, plus `tools/publish-game.js`, and run it from the Actions tab. Not yet run on GitHub.
- **Stats**: the app records one row in `launcher_installs` for each finished install, update or failure (no cancels, no offline pauses). Admin > Overview and Launcher builds show totals, a daily chart and a per-version table; Manage > Activity shows one game. Needs the newest `launcher-everything.sql`.
- **Release notes**: the "What's new" text of a build shows on the game's page and can be edited later from Admin. For the launcher itself, the build workflow asks GitHub to write the release notes; edit the release description on GitHub to change what players see in the update prompt.
- **Manage page**: Admin > Games > Manage is one page per game with Overview, Web, Desktop and Activity.

## Web games in the app
- Press Play on a web game and it opens in its own window, like an installed game. It has no launcher panel, no Alt+C game centre and no side bar. F11 is fullscreen and F12 takes a screenshot into the Captures folder.
- A hosted link opens that site in the window and stays on it. Any other link opens in the normal browser. An uploaded html file is read by the launcher and shown on its own private address, so its saves stay apart from every other game.
- Saves for these games stay on this computer. The website still syncs saves to the account, but the app does not sync a web game's saves yet.
- Web games need the internet. Offline, the launcher says so and does not open a window.

## The Store
- A featured banner with an info panel (version, date, size, one big Install / Update / Play button, Favourite and Details), then Browse games with tabs (All, New and updated, Installed, Favourites), then rows for Continue playing, Play instantly (web games) and your favourites.
- Tiles show the game's state under the title (Free and its size, Installed, Update ready or Downloading). Hover a tile for its button. Clicking a tile opens its details.
- Starting, finishing or pausing a download updates the Store without a reload.

## Names and covers on game windows
- A game window (web or installed) shows the game's name and cover from the launcher, not the page's own title or icon. The launcher turns the cover into a small PNG and sends it with Play.

## Setup guide in the admin
- Admin > Launcher builds > Open the setup guide. Eight steps with copy-and-paste PowerShell commands that fill in from your own details. The details are remembered in that browser only. There is an optional GitHub token box (a hidden field). The token is saved only if you tick Remember my token, and unticking wipes it. The token line shows most of the token as dots, and Copy gives the full line. A Forget everything button clears it all.

## Game updates before you play
- **Check for updates:** every installed game's three-dots menu has it, right under Play. It reloads the games list and says "up to date" or offers the update. Offline it says it cannot check.
- **Before launching an out-of-date game** a box offers **Update now**, **Play without internet** and **Cancel**. Update now starts the download and does not start the game. If the update is already downloading, only Play without internet and Cancel show.
- **Play without internet:** the game window's web requests (http, https, websocket, ftp) are cancelled by the launcher (`nonet.js`, hooked to `session.webRequest.onBeforeRequest`), and WebRTC is limited to proxied traffic. The game's own files still load, and games can read `window.jakxngGame.offline` to show an offline message. The block ends when that window closes, so the next launch asks again until the game is updated.
- **Not covered:** web games always need the internet, so this does not apply to them. It could not be tried in real Electron here, so check it once on Windows: play an out-of-date game without the update and confirm its online features fail.


## Friends playing now
- The Store and the Library show a **Friends playing now** row when friends are in a game. Each tile has the friend, the game and one button: Play if it is installed, Install or Update if not, or the download progress. Web games use the web player.
- A game's page says who is playing it. Friends who are offline or in no game never show.
- Settings has **Don't show what I'm playing**. When it is on, your status stops saying the game straight away.

## Keeping Supabase log volume low
The app and the website used to ask Supabase for updates every 1.5 to 6 seconds, about 136 requests a minute. Now:
- Friends and chat refresh about every 20 s in front, 45 s when a game or the window is in the background, and every 2 minutes after 5 idle minutes. Profiles, blocks and groups reload only every 3 to 10 minutes.
- The call check runs every 5 s in front, 12 s in the background and 1.5 s during a call or party.
- The session check runs every 5 minutes and the online signal every 60 s.
- Nothing refreshes while offline, and returning to the window refreshes once.
- In the test harness this was about 25 requests a minute in front and 10 in the background. Check Supabase's usage page after a few days for the real number.
- Not done: Realtime push, which would remove most polling but needs a database change and a test on your real project.

## Launch screen, file check and full screen
Set per game in the admin panel: **Manage, Launch** (website admin and the launcher's own admin). Run `launcher-everything.sql` once to add the columns (`launch_check`, `launch_fullscreen`, `prescreen_path`).
- **Open in full screen:** the game window opens full screen. F11 leaves it. Works for launcher and web games.
- **Launch screen: Off** opens the game straight away, as before. **Pre-screen only** shows a small window with a picture, "Initializing" and "Starting game" and a progress bar, then the game. **Pre-screen and file check** adds "Checking game files".
- **Picture:** the pre-screen picture you upload, else the game's banner, else its cover, else the game title on a dark background. The last picture is kept on the computer, so it still shows offline.
- **File check:** compares the files in `current` with `manifest.json`, the list saved when the game was installed or updated. The first check reads every file once and writes `verified.json` (size and modified time of each verified file). After that only files whose size or time changed are read, so a big game is checked in a moment. Files the game creates itself (saves, caches) are not in the list and are ignored.
- **If files are missing or changed:** the pre-screen offers **Repair**, **Play anyway** and **Close**. Repair downloads just those files again (the same smaller-update download, with the bad files forced). Games installed by a very old launcher have no saved list and are let through.
- **Limits:** this stops casual edits, not a determined person, who can also change the saved list. A game that rewrites its own shipped files will show as changed, so Play anyway is always there. If the check itself breaks, the game still starts.

## Settings window
Settings opens a window with a left menu (General, Social and privacy, Notifications, Launcher app, Account, Admin) and on/off switches. The Launcher app tab only shows in the desktop app and Admin only for admins. Every setting keeps its old id, so nothing else changed.

## Pre-screen testing time and preview (admins, desktop app only)
- **Settings, then Admin, then Pre-screen testing.** A slider sets the least time (0 to 30 seconds) the launch pre-screen stays up. It is saved on this computer only, so other computers and accounts are not affected. 0 means the old behaviour: it closes as soon as the game window is ready.
- **How the time works:** it counts from the moment the pre-screen opens, so a launch that already took 4 seconds with 10 set only waits 6 more. While it waits the bar creeps along "Starting game" and stops short of 100%, and then fills and the game appears. Closing the pre-screen while it waits cancels the launch.
- **Only games that use the pre-screen:** a game whose Launch screen is Off has no pre-screen, so the time does nothing for it.
- **Preview:** pick any game (or a sample with no picture) and press **Preview** to see the pre-screen on its own, with a yellow "Preview" label. It runs the three steps over the set time (3 seconds when the time is 0) and closes. **Preview repair prompt** shows the made-up "files need repairing" question. Nothing is launched, repaired or downloaded. A new preview replaces an open one, and the cross closes it.
- The setting is `prescreenSeconds` in the launcher's settings file. Normal players never see this card.

## Game presets in the upload guide
In Admin, Launcher builds, Open the setup guide, "Your details" has a Game preset box. Fill a game's details in once and press Save as preset. Picking it later fills in the game folder, copy folder, zip name, version and notes, and changes save to it by themselves. Raise the version with +0.0.1, +0.1.0 or +1.0.0, and "Fill the zip name and folder from the game folder" works them out from the path. Node folder, tool path, repo and the token are shared by every game and are never stored in a preset. Presets live in this browser only.

## Making a release (release.bat)
Double-click `release.bat` (or run `node tools/release.js`). It checks that `.github/workflows/build.yml` really is on GitHub (and puts it back if it is missing), makes the next version (2.1.8 becomes 2.1.9), then waits and tells you whether the installer and `latest.yml` were attached. `release.bat --check` only looks. `release.bat --rebuild v2.1.8` builds an existing version again. It needs a fine-grained GitHub token for this repo with Contents, Actions and Workflows set to Read and write; it asks for it (hidden) or reads `GITHUB_TOKEN`. Settings > Admin > Launcher releases shows the same status inside the app and the website.

## Launcher extras
- **Check files** (a game's page, installed games): compares the game with its saved file list and offers to repair only the damaged or missing files.
- **When it opens** (a game's page): always fullscreen, always windowed, or the game's own setting. Saved on this computer.
- **Update my games automatically** (Settings > Launcher app, off by default): when the launcher opens, installed games with a newer version download by themselves, one at a time.
- **Launcher updates** (Settings > Launcher app): version, Check for updates, and what's new in the update that was found.

## Library, game pages and installing (v2.2)
- **Store game page**: click a game in the Store. Admins use "Edit this page" (or the card menu > Edit store page) to change photos, logo, tagline, text, genres, features, rating, developer/publisher, price text, add-ons, FAQ and the licence text. Run `setup-game-page.sql` once in Supabase first.
- **Get** (free): Checkout -> Place order -> refund notice -> Thank you -> "Thanks for your order" -> the game is in the Library.
- **Library** only lists games you have got or installed. **Install** asks for the folder, then the licence (once per game). Folders must be on a drive inside the computer: USB/portable drives, memory cards and network shares are refused (`drives.js`).
- Card colour fills in left to right as a game downloads. The **Downloads** button is bottom-left (there is no Downloads tab).
- Card menu: Manage (Verify, Auto Update, Priority Downloads, desktop shortcut, open install folder, Uninstall, Launch Options).

## Also in v2.2
- **Downloads panel** shows real disk numbers: Disk read, Disk write and Files written per second. The installer measures them while it downloads, checks and unpacks (`queue.js`).
- **Game page editor**: drag photos or .mp4/.webm trailers (up to 45 MB) onto the box, reorder with the arrows, press the star to make a photo the store cover. Removed photos are deleted from storage.
- **What's new**: when the launcher updates itself, its release notes are shown once on the first start of the new version.
- Old unused code from the earlier layout was removed (page-style Downloads view, filter panel, unused helpers).
