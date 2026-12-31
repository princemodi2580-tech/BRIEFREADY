/**
 * Client-side draft persistence (always works zero-config via localStorage).
 * Optionally mirrors saves/deletes to the Express/MongoDB API when enabled.
 */

const DRAFTS_KEY = 'briefready_drafts_v1';
const THEME_KEY = 'briefready_theme_v1';
const INPUT_DRAFT_KEY = 'briefready_input_draft_v1';

export function loadInputDraft() {
  try {
    return localStorage.getItem(INPUT_DRAFT_KEY) || '';
  } catch {
    return '';
  }
}

export function saveInputDraft(text) {
  try {
    if (text && text.trim()) localStorage.setItem(INPUT_DRAFT_KEY, text.slice(0, 20000));
    else localStorage.removeItem(INPUT_DRAFT_KEY);
  } catch {
    // ignore storage errors
  }
}

export function loadLocalDrafts() {
  try {
    const raw = localStorage.getItem(DRAFTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLocalDrafts(drafts) {
  try {
    localStorage.setItem(DRAFTS_KEY, JSON.stringify(drafts.slice(0, 50)));
    return true;
  } catch {
    return false;
  }
}

export function clearLocalDrafts() {
  try {
    localStorage.removeItem(DRAFTS_KEY);
    return true;
  } catch {
    return false;
  }
}

export function loadTheme() {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
    return 'light';
  } catch {
    return 'light';
  }
}

export function saveTheme(theme) {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // ignore storage errors
  }
}

export async function syncDraftToServer(draft) {
  try {
    const res = await fetch('/api/drafts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ draft }),
    });
    if (!res.ok) return { persistedServer: false };
    return await res.json();
  } catch {
    return { persistedServer: false };
  }
}

export async function deleteDraftOnServer(id) {
  try {
    await fetch(`/api/drafts/${encodeURIComponent(id)}`, { method: 'DELETE' });
  } catch {
    // ignore offline fallback
  }
}

export function downloadFile(filename, content, mimeType = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 500);
}

export function formatRelativeDate(isoString) {
  if (!isoString) return 'Just now';
  const date = new Date(isoString);
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (Number.isNaN(diffSec) || diffSec < 45) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export function slugifyFilename(name) {
  return (
    String(name || 'briefready-draft')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'briefready-draft'
  );
}
