# Verification reports

The app creates, opens, replays and saves verification reports:

- `.vep` - a Verification Evidence Package: the original files, the verification policy and the
  report about them.
- `.vepl` - the long-term chain around one package: endorsements of others and timestamps.

The format, the view and the replay come from `@open-charging-cloud/chargy-gui`. This document
describes what the app adds.

## Creating

After charging sessions were loaded, **Create verification report** appears below them. The app
checks the loaded files again, offline, and packages the result. The bytes are copied before
anything parses or merges them, so the package holds exactly what was loaded. The button is
missing where nothing can be packaged: for live links, and for more than the 50 MiB
chargy-core accepts.

The report is not a transcript of the screen. It states only what the files show on their own,
without POI data or trust decisions stored on the device.

A created report is **signed by nobody**, and says so. The app carries no key that identifies
its operator, no key of a verification service and no timestamp service. Every signature in an
opened chain is therefore listed as *not checked*. The app sends reports nowhere. The Chargy Web
App can additionally hand a package to a verification service; that is not part of this app.

## Opening

A report is opened like any other file, but on its own. Together with other files, or several at
once, the app asks for exactly one instead of guessing. A damaged file and one from a newer
version call for opposite things, and only the library can tell them apart, so its message is
shown as well, untranslated.

**Replay offline** checks the packaged files with the app's own rules, never with the policy the
package brings along.

## What a report says about the app

`src/ts/applicationIdentity.ts` states the name and version, the commit, the chargy-gui version,
SHA-256 and SHA-512 of `index.html`, `css/chargy.css` and `js/bundle.js`, the platform, and the
browser engine with its version. The full user agent is left out, because on Android it also
names the model of the phone.

All of this is a claim that helps to find the release for a replay. It does not prove which code
ran.

A report names a commit only when the build was given a full hash. For release builds set it
first; in PowerShell:

```powershell
$env:CHARGY_COMMIT = git rev-parse HEAD
```

## Saving

A WebView ignores a click on a download link, without any error. On Android and iOS files
therefore go through the local Cordova plugin `cordova-plugins/chargy-save-file`, which opens the
system's own save dialog (`ACTION_CREATE_DOCUMENT` on Android, the document picker on iOS). It
needs no storage permission. In a browser the file is downloaded. The export of a session with
its POI history uses the same path.

A cancelled dialog is reported as *not saved*. On iOS that includes swiping the dialog away, because
it shows no cancel button inside a folder. If writing fails on Android, the plugin removes the file
the dialog had already created.

## Tests

- `tests/verificationReportPanel.test.ts`, `tests/verificationReportFiles.test.ts`,
  `tests/applicationIdentity.test.ts`, `tests/saveFile.test.ts`
- `tests/verificationReportFixtures.test.ts` ties the copied fixtures to the exact chargy-core
  build. After an update of chargy-gui, copy them again from ChargyCore.TS when it fails.
- `npm run verify:verification-reports` drives the real app in a browser, after
  `npm run bundle:production`.

The native save dialogs are not covered by these tests and need a check on a device or emulator
after changes to the plugin.
