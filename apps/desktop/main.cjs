/**
 * FactoryOS as a desktop application.
 *
 * The demo happens in a room with no network, from a laptop that may be
 * someone else's. A packaged .exe removes the last two things that can go
 * wrong on the day: no dev server to start, and no browser to configure.
 *
 * The window loads the same built bundle the web deployment serves. There is
 * no separate desktop codebase and no desktop-only behaviour, so what is
 * demonstrated here is what is deployed there.
 */

const { app, BrowserWindow, shell, Menu } = require('electron');
const path = require('node:path');
const fs = require('node:fs');

/* Two layouts to support: packaged, where the bundle sits beside this file,
 * and run-from-the-repo, where it is still in the web workspace. */
const DIST = [
  path.join(__dirname, 'dist'),
  path.join(__dirname, '..', 'web', 'dist'),
].find((dir) => fs.existsSync(path.join(dir, 'index.html')));

if (!DIST) {
  throw new Error('No web bundle found. Run "npm run build -w @factoryos/web" first.');
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1480,
    height: 920,
    minWidth: 1040,
    minHeight: 680,
    // Matches --bg, so the window never flashes white before the app paints.
    backgroundColor: '#06070a',
    show: false,
    title: 'FactoryOS',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      // The renderer is our own bundle and needs no Node access. Turning these
      // off means a bug in the page cannot reach the filesystem.
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  win.once('ready-to-show', () => win.show());
  win.loadFile(path.join(DIST, 'index.html'));

  // Anything not in the app opens in the real browser, never in this window.
  win.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url);
    return { action: 'deny' };
  });

  win.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('file://')) {
      event.preventDefault();
      void shell.openExternal(url);
    }
  });

  return win;
}

/* A trimmed menu: the defaults offer a lot that means nothing here. */
function buildMenu() {
  return Menu.buildFromTemplate([
    {
      label: 'File',
      submenu: [{ role: 'quit' }],
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
  ]);
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(buildMenu());
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
