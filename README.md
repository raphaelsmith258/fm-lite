# FM-Lite

A football manager game with real leagues, clubs and players, built with React and Electron.

## Install

Download **FM-Lite-Setup-x.y.z.exe** from the [latest release](https://github.com/raphaelsmith258/fm-lite/releases/latest) and run it. Windows may say "Windows protected your PC" because the app isn't signed: click **More info → Run anyway**.

FM-Lite updates itself: when a new version is out, it downloads in the background and offers to restart. Saves are kept in `Documents\FM-Lite\Saves`.

## Run from source

```
npm install
npm run start
```

## Releasing

Bump `version` in `package.json`, commit, then tag and push (`git tag v2.46.0 && git push origin v2.46.0`). The Release workflow builds the Windows installer and publishes it; installed copies update themselves.
