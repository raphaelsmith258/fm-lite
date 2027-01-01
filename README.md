# Gaffer

_Formerly FM-Lite._

A football manager game with real leagues, clubs and players, built with React and Electron.

## Install

Download **Gaffer-Setup-x.y.z.exe** from the [latest release](https://github.com/raphaelsmith258/fm-lite/releases/latest) and run it. Windows may say "Windows protected your PC" because the app isn't signed: click **More info → Run anyway**.

FM-Lite updates itself: when a new version is out, it downloads in the background and offers to restart. Saves are kept in `Documents\FM-Lite\Saves`.

## Run from source

```
npm install
npm run start
```

## Releasing

Bump `version` in `package.json`, commit and push to `master`. The Release workflow builds the Windows installer and publishes it as release `vX.Y.Z`; installed copies update themselves.
