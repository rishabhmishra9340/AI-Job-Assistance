import Profile from '../models/Profile.js';
import { buildSearchLinks } from '../services/search-links.service.js';
import { isOpen, closeBrowser } from '../services/browser-session.service.js';

// Links and search terms for LinkedIn, Naukri and Indeed, built from your search settings.
export async function searchLinks(_req, res) {
  const profile = await Profile.current();
  res.json(buildSearchLinks(profile?.preferences?.toObject?.() ?? {}));
}

// Whether the assistant browser window is open.
export function browserStatus(_req, res) {
  res.json({ open: isOpen() });
}

// Closes the assistant browser window. Logins made in it stay saved in its profile folder.
export async function closeBrowserWindow(_req, res) {
  await closeBrowser();
  res.json({ open: false });
}
