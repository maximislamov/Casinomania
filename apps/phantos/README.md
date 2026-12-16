# Phantos

Phantos is a standalone Windows PC game. The Lucky8 browser prototype remains
an unchanged reference; Phantos does not load it or use its browser save.
Lucky 7 is playable with an independent local fictional-chip balance. A
round is saved before its animation, so restarting does not charge it twice.
The 3D world, remaining games, and four offline bot duels are not included yet.

From `apps/phantos` on Windows with Node.js and npm:

```powershell
npm ci
npm start
npm run package:win
```

The portable build starts from `dist/Phantos-win32-x64/Phantos.exe`; keep the
whole packaged folder. The current build is unsigned, has no installer, and
opens its own native window without a browser or web server. The build needs
Internet to fetch dependencies; running the packaged shell does not.
