'use strict'

const path = require('node:path')
const { app, BrowserWindow } = require('electron')

app.setName('Phantos')
const profile = app.commandLine.getSwitchValue('user-data-dir')
if (profile) app.setPath('userData', path.resolve(profile))

if (app.requestSingleInstanceLock()) {
  let window

  app.whenReady().then(async () => {
    window = new BrowserWindow({
      title: 'Phantos',
      width: 1100,
      height: 760,
      minWidth: 360,
      minHeight: 480,
      backgroundColor: '#16252a',
      autoHideMenuBar: true,
      webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
    })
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
