// Shared base-aware URL helper so public/ assets resolve cleanly both at
// localhost root (/) and on GitHub Pages subpaths (./ or /<repo>/).
const RAW_BASE = (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.BASE_URL) || '/';
const BASE = RAW_BASE.replace(/\/+$/, '');

export function publicUrl(relPath) {
  const clean = String(relPath || '').replace(/^\/+/, '');
  if (!BASE || BASE === '.') return `./${clean}`;
  return `${BASE}/${clean}`;
}
