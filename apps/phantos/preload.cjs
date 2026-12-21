'use strict'

const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('casinoManiaWindow', {
  isVisible: () => ipcRenderer.invoke('casino-mania:window-visible').catch(() => false),
})
