// Storage for rack layouts. This is the only module that calls bunsen.docs.
//
// Each layout (its racks, unracked gear and units) is one Bunsen document:
//   { kind: 'layout', name, example, units, pool, racks }
// A layout is a few KB, far under Bunsen's 1 MB limit per document.

const KIND = 'layout';
const LEGACY_KEY = 'studio-rack-planner-v1'; // where the pre-Bunsen app kept its one layout

const toLayout = doc => ({
  id: doc.id,
  role: doc.role,
  updatedAt: doc.updatedAt,
  layout: doc.data,
});

/** All layouts the user owns or that are shared with them, newest first. */
export async function listLayouts() {
  const docs = await bunsen.docs.list();
  return docs
    .filter(d => d.data && d.data.kind === KIND)
    .map(toLayout)
    .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
}

export async function loadLayout(id) {
  return toLayout(await bunsen.docs.get(id));
}

export async function createLayout(layout) {
  return toLayout(await bunsen.docs.create({ ...layout, kind: KIND }));
}

/** Replaces the stored layout with `layout`, which must be the whole layout. */
export async function saveLayout(id, layout) {
  return toLayout(await bunsen.docs.save(id, { ...layout, kind: KIND }));
}

/** Owner only. */
export function deleteLayout(id) {
  return bunsen.docs.remove(id);
}

export const shareLayout = (id, email, role) => bunsen.docs.share(id, email, role);
export const unshareLayout = (id, email) => bunsen.docs.unshare(id, email);
export const layoutShares = id => bunsen.docs.shares(id);

/** What kind of failure an error from this module is: 'conflict', 'auth', 'too-large' or 'other'. */
export function errorKind(err) {
  if (err instanceof bunsen.ConflictError) return 'conflict';
  if (err instanceof bunsen.AuthError) return 'auth';
  if (err instanceof bunsen.BunsenError && err.status === 413) return 'too-large';
  return 'other';
}

/* ---------- one-time import of the layout the old app kept in localStorage ---------- */

export function readLegacyLayout() {
  try { return JSON.parse(localStorage.getItem(LEGACY_KEY)); } catch { return null; }
}

export function clearLegacyLayout() {
  try { localStorage.removeItem(LEGACY_KEY); } catch { /* storage unavailable: nothing to clear */ }
}
