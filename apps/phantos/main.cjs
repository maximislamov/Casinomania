'use strict'

const path = require('node:path')
const { app, BrowserWindow } = require('electron')

app.setName('Phantos')

app.whenReady().then(async () => {
  const window = new BrowserWindow({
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

app.on('window-all-closed', () => app.quit())
