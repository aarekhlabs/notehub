// Window sizing for the desktop e2e tests.
//
// Resize the real app window; never use page.setViewportSize. Emulating a viewport fixes the page width whatever size the window is,
// so a smaller window (or a scaled display, where a maximised window is narrower in CSS pixels) cuts off the right side, and it also
// drops the display's scale factor. Resizing the window makes the test see exactly what a person would.
const resizeWindow = async (app, page, width, height) => {
  await app.evaluate(
    ({ BrowserWindow }, [w, h]) => {
      const all = BrowserWindow.getAllWindows(),
        win = all.find((b) => b.isVisible()) || all[0];
      if (win.isMaximized()) win.unmaximize();
      if (win.isFullScreen()) win.setFullScreen(false);
      // Narrow-layout checks go below the app's 900 x 600 minimum.
      win.setMinimumSize(Math.min(w, 900), Math.min(h, 600));
      win.setContentSize(w, h);
    },
    [width, height]
  );
  await page.waitForFunction(([w, h]) => innerWidth === w && innerHeight === h, [width, height]);
};

module.exports = { resizeWindow };
