/**
 * The preload runs with context isolation on and exposes one thing: a flag
 * saying the app is running on the desktop. There is deliberately no bridge
 * to the filesystem or to Node -- FactoryOS keeps its data in the renderer's
 * own storage and exports through an ordinary download, exactly as it does
 * on the web, so the desktop build needs no extra privilege.
 */

const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('factoryos', {
  platform: 'desktop',
  version: process.versions.electron,
});
