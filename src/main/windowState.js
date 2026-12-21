// Window state persistence: saves and restores window bounds and maximized state.
// Handles screen changes gracefully (bounds outside screens are repositioned).
// Tracks display ID so windows return to their original screen when switching workspaces.

const { screen } = require('electron');

function isValidBounds(bounds) {
  if (!bounds || typeof bounds !== 'object') return false;
  if (typeof bounds.x !== 'number' || typeof bounds.y !== 'number') return false;
  if (typeof bounds.width !== 'number' || typeof bounds.height !== 'number') return false;
  if (bounds.width < 100 || bounds.height < 100) return false;
  return true;
}

function getDisplayAtBounds(bounds) {
  const displays = screen.getAllDisplays();
  for (const display of displays) {
    const { x, y, width, height } = display.bounds;
    if (
      bounds.x >= x &&
      bounds.y >= y &&
      bounds.x + bounds.width <= x + width &&
      bounds.y + bounds.height <= y + height
    ) {
      return display.id;
    }
  }
  // If not fully contained, find the display with most overlap
  let maxOverlap = 0;
  let bestDisplay = null;
  for (const display of displays) {
    const { x, y, width, height } = display.bounds;
    const overlapX = Math.max(0, Math.min(bounds.x + bounds.width, x + width) - Math.max(bounds.x, x));
    const overlapY = Math.max(0, Math.min(bounds.y + bounds.height, y + height) - Math.max(bounds.y, y));
    const overlap = overlapX * overlapY;
    if (overlap > maxOverlap) {
      maxOverlap = overlap;
      bestDisplay = display.id;
    }
  }
  return bestDisplay || screen.getPrimaryDisplay().id;
}

function isBoundsOnScreen(bounds) {
  const displays = screen.getAllDisplays();
  return displays.some((display) => {
    const { x, y, width, height } = display.bounds;
    return (
      bounds.x < x + width &&
      bounds.x + bounds.width > x &&
      bounds.y < y + height &&
      bounds.y + bounds.height > y
    );
  });
}

function getRestoreBounds(savedBounds, displayId) {
  if (!isValidBounds(savedBounds)) return null;

  let targetDisplay = null;
  if (displayId) {
    try {
      targetDisplay = screen.getDisplayById(displayId);
    } catch (e) {
      // getDisplayById may not be available in all Electron versions; fall back
      targetDisplay = null;
    }
  }

  if (!targetDisplay || !isBoundsOnScreen(savedBounds)) {
    // Display disconnected or bounds invalid; restore to primary display
    targetDisplay = screen.getPrimaryDisplay();
  }

  if (!isBoundsOnScreen(savedBounds)) {
    // Off every screen: center it on the target display, no larger than its work area. Electron needs whole pixels.
    const { x, y, width, height } = targetDisplay.workArea || targetDisplay.bounds,
      w = Math.min(savedBounds.width, width),
      h = Math.min(savedBounds.height, height);
    return { x: Math.round(x + (width - w) / 2), y: Math.round(y + (height - h) / 2), width: Math.round(w), height: Math.round(h) };
  }

  return {
    x: Math.round(savedBounds.x),
    y: Math.round(savedBounds.y),
    width: Math.round(savedBounds.width),
    height: Math.round(savedBounds.height)
  };
}

function saveBoundsFromWindow(win) {
  if (win.isDestroyed()) return null;
  return win.getNormalBounds();
}

function saveStateFromWindow(win) {
  if (win.isDestroyed()) return { bounds: null, isMaximized: false, displayId: null };
  const bounds = saveBoundsFromWindow(win);
  return {
    bounds,
    isMaximized: win.isMaximized(),
    displayId: bounds ? getDisplayAtBounds(bounds) : null
  };
}

module.exports = { getRestoreBounds, saveStateFromWindow, isValidBounds, getDisplayAtBounds };
