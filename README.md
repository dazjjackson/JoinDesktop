# Join Desktop (community fork)
An unofficial, community-maintained fork of the [Join Desktop](https://github.com/joaomgcd/JoinDesktop) app for [Join by Joaoapps](https://joaoapps.com/join/), built in [Electron](https://www.electronjs.org/).

This fork isn't affiliated with or endorsed by Joaoapps. All credit for Join and the original desktop app goes to [joaomgcd](https://github.com/joaomgcd). The app still talks to the Join service and needs the Join app on your Android device.

- Learn more about Join Desktop [here](https://joaoapps.com/join/desktop/).
- Download the Join app for Android [here](https://play.google.com/store/apps/details?id=com.joaomgcd.join).
- Download this fork's builds from the [Releases](https://github.com/dazjjackson/JoinDesktop/releases) page. The app checks this repository for updates.

## What's different in this fork
Everything is listed per version in [`changes.json`](changes.json), which is also what the app shows after an update. In short:

- **Updated base:** Electron 45, a Windows NSIS installer instead of Squirrel, and FCM v1.
- **Security:** the local server only accepts requests from the Join website and your devices, the saved Google sign-in token is encrypted on disk, and links open in your regular browser instead of inside the app.
- **Look and feel:** restyled header, device list, messages, settings, dialogs, notification popups and Push History.
- **Notifications:**
  - Notifications are kept across restarts (the latest 100) with a read/unread state and a Mark all read button.
  - Popups have a Dismiss all button, an optional sound, and stay above other windows.
  - Dismissing one notification no longer clears the others.
  - Dismiss Everywhere reaches your phone.
  - Clicking a native SMS notification brings Join to the front.
- **Fixes:** Alt-F4 hides to the tray instead of quitting, "Receive Links As Notifications Only" is respected for clipboard links, changing the encryption password takes effect immediately, file transfers use the local network when they can, and failed Google Drive uploads show the real error.

Fixes are made against the issues reported on the [original repository](https://github.com/joaomgcd/JoinDesktop/issues).

## Building
```
npm install
npm start       # builds the main process bundle and runs the app
npm run dist    # builds the installers
```
