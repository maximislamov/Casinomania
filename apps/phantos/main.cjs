'use strict'

const fs = require('node:fs')
const path = require('node:path')
const { app, BrowserWindow } = require('electron')

app.setName('Casino Mania')
const profile = app.commandLine.getSwitchValue('user-data-dir')
const userData = profile ? path.resolve(profile) : path.join(app.getPath('appData'), 'Phantos')
fs.mkdirSync(userData, { recursive: true })
app.setPath('userData', userData)

if (app.requestSingleInstanceLock()) {
  let window

  app.whenReady().then(async () => {
    window = new BrowserWindow({
      title: 'Casino Mania',
      width: 1100,
      height: 760,
      minWidth: 360,
      minHeight: 480,
      backgroundColor: '#16252a',
      autoHideMenuBar: true,
      webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true },
    })
    const contents = window.webContents
    contents.ipc.handle('casino-mania:window-visible', (event) =>
      event.senderFrame === contents.mainFrame && window.isVisible() && !window.isMinimized())
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    window.webContents.on('will-navigate', (event) => event.preventDefault())
    await window.loadFile(path.join(__dirname, 'renderer', 'index.html'))
  }).catch((error) => {
    console.error(error)
    app.exit(1)
  })

  app.on('second-instance', () => {
    if (window?.isMinimized()) window.restore()
    window?.focus()
  })
} else {
  app.quit()
}

app.on('window-all-closed', () => app.quit())
