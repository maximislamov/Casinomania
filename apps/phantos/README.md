# Phantos

Phantos is a standalone Windows PC game. The Lucky8 browser prototype remains
an unchanged reference. This shell does not load it, depend on its browser
save, or include any minigames yet. The app will adopt the minigames selectively;
the four duels are intended to run offline against bots on fictional chips.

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
