export const etb = (n: number | undefined | null) =>
  n == null || Number.isNaN(n) ? '—' : `ETB ${Math.round(n).toLocaleString('en-US')}`;

export const etbShort = (n: number) =>
  n >= 1000 ? `${(n / 1000).toFixed(n >= 100000 ? 0 : 1).replace(/\.0$/, '')}k` : `${Math.round(n)}`;

export const pct = (n: number, digits = 1) => `${(n * 100).toFixed(digits)}%`;

export function hoursSince(iso: string, now = Date.now()) {
  return (now - new Date(iso).getTime()) / 3600_000;
}

export function isFresh(iso: string, now = Date.now()) {
  const h = hoursSince(iso, now);
  return h >= 0 && h < 5;
}

export function relTime(iso?: string, now = Date.now()) {
  if (!iso) return 'never';
  const s = Math.round((now - new Date(iso).getTime()) / 1000);
  if (s < 0) return 'just now';
  if (s < 60) return `${s}s ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h}h ago`;
  const d = Math.round(h / 24);
  if (d < 60) return `${d}d ago`;
  return new Date(iso).toLocaleDateString();
}

export const uid = (p = 'id') => `${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export function median(nums: number[]) {
  if (!nums.length) return 0;
  const a = [...nums].sort((x, y) => x - y);
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}

export const avg = (nums: number[]) => (nums.length ? nums.reduce((s, n) => s + n, 0) / nums.length : 0);

export function isValidHttpUrl(s: string) {
  try {
    const u = new URL(s.trim());
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

/** Rejects placeholder hosts so we never show a synthetic link as if it were a real post. */
export function isPlaceholderUrl(s: string) {
  try {
    const h = new URL(s).hostname.toLowerCase();
    return /(^|\.)example\.(com|org|net)$/.test(h) || h === 'localhost' || h.endsWith('.test') || h.endsWith('.invalid');
  } catch {
    return true;
  }
}

export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through to legacy path */
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export function hashColor(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  const palette = ['#2563eb', '#059669', '#d97706', '#e11d48', '#7c3aed', '#0891b2', '#4f46e5', '#ca8a04'];
  return palette[Math.abs(h) % palette.length];
}

export const initials = (s: string) =>
  s.replace(/\(.*?\)/g, '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || '?';

export function downloadFile(name: string, content: string, mime = 'text/plain') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
