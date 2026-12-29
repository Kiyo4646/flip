import type { FlipTopic } from './types';

export const AVATAR_PALETTE = [
  '#1E56FF',
  '#FF5A26',
  '#0E9F6E',
  '#1D4ED8',
  '#C2410C',
  '#0F766E',
  '#334155',
  '#B45309',
] as const;

export const TOPIC_META: Array<{ id: FlipTopic; label: string; blurb: string; image: string }> = [
  { id: 'dinners', label: 'dinners', blurb: 'Homemade or takeout?', image: '/images/noodles.jpg' },
  { id: 'thrift', label: 'thrift', blurb: 'Steal or skip?', image: '/images/jacket.jpg' },
  { id: 'desks', label: 'desks', blurb: 'Real or staged?', image: '/images/desk.jpg' },
  { id: 'views', label: 'views', blurb: 'City breaks & rooftops', image: '/images/chai.jpg' },
  { id: 'daily', label: 'daily', blurb: 'Morning rituals & chaos', image: '/images/dosa.jpg' },
  { id: 'fits', label: 'fits', blurb: 'Keep it or donate?', image: '/images/jacket.jpg' },
];

export const SAMPLE_PHOTOS = [
  { label: 'Noodles', url: '/images/noodles.jpg', topic: 'dinners' as FlipTopic },
  { label: 'Desk', url: '/images/desk.jpg', topic: 'desks' as FlipTopic },
  { label: 'Jacket', url: '/images/jacket.jpg', topic: 'thrift' as FlipTopic },
  { label: 'Chai', url: '/images/chai.jpg', topic: 'views' as FlipTopic },
  { label: 'Dosa', url: '/images/dosa.jpg', topic: 'daily' as FlipTopic },
];

export function toMillis(value: unknown): number {
  if (!value) return 0;
  if (typeof value === 'number') return value;
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  if (typeof value === 'object') {
    const maybe = value as { toMillis?: () => number; seconds?: number; _seconds?: number };
    if (typeof maybe.toMillis === 'function') return maybe.toMillis();
    if (typeof maybe.seconds === 'number') return maybe.seconds * 1000;
    if (typeof maybe._seconds === 'number') return maybe._seconds * 1000;
  }
  return 0;
}

export function formatRelativeTime(value: unknown): string {
  const ms = toMillis(value);
  if (!ms) return 'just now';
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 45) return 'now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d`;
  const diffWk = Math.floor(diffDay / 7);
  return `${diffWk}w`;
}

export function computeSplit(votesA: number, votesB: number): {
  total: number;
  pctA: number;
  pctB: number;
} {
  const a = Math.max(0, Math.floor(votesA || 0));
  const b = Math.max(0, Math.floor(votesB || 0));
  const total = a + b;
  if (total === 0) return { total: 0, pctA: 50, pctB: 50 };
  const pctA = Math.round((a / total) * 100);
  return { total, pctA, pctB: 100 - pctA };
}

export function initialsFromName(name: string): string {
  const cleaned = name.trim().replace(/[^a-zA-Z0-9\s]/g, '');
  if (!cleaned) return 'FL';
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

export const HANDLE_RE = /^[a-zA-Z0-9._-]{2,30}$/;

export function sanitizeHandle(raw: string, fallbackUid = ''): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/^@+/, '')
    .replace(/[^a-z0-9._-]/g, '')
    .slice(0, 30);
  if (HANDLE_RE.test(cleaned)) {
    return cleaned;
  }
  const suffix = fallbackUid.replace(/[^a-zA-Z0-9]/g, '').slice(0, 6).toLowerCase() || 'member';
  return `user_${suffix}`;
}

export function colorFromString(input: string): string {
  let hash = 0;
  for (let i = 0; i < input.length; i += 1) {
    hash = (hash * 31 + input.charCodeAt(i)) | 0;
  }
  return AVATAR_PALETTE[Math.abs(hash) % AVATAR_PALETTE.length];
}

export function formatCount(n: number): string {
  const safe = Math.max(0, Math.floor(n || 0));
  if (safe >= 1000) return `${(safe / 1000).toFixed(safe >= 10000 ? 0 : 1)}k`;
  return String(safe);
}

export async function compressImageFileToDataUrl(
  file: File,
  maxWidth = 840,
  maxChars = 138000,
): Promise<{ dataUrl: string; width: number; height: number }> {
  const img = await loadImageFromFile(file);
  const scale = img.naturalWidth > maxWidth ? maxWidth / img.naturalWidth : 1;
  const targetW = Math.max(1, Math.round(img.naturalWidth * scale));
  const targetH = Math.max(1, Math.round(img.naturalHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable in this browser.');
  ctx.drawImage(img, 0, 0, targetW, targetH);
  const dataUrl = exportCompressedCanvas(canvas, maxChars);
  return { dataUrl, width: targetW, height: targetH };
}

export function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image.'));
    reader.onload = () => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Unsupported image format.'));
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function loadImageFromSrc(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not load image preview.'));
    img.src = src;
  });
}

export function exportCompressedCanvas(
  sourceCanvas: HTMLCanvasElement,
  maxChars = 138000,
): string {
  const formats: Array<{ mime: string; qualities: number[] }> = [
    { mime: 'image/webp', qualities: [0.78, 0.72, 0.64, 0.54, 0.44] },
    { mime: 'image/jpeg', qualities: [0.76, 0.68, 0.58, 0.48, 0.38] },
  ];

  for (const fmt of formats) {
    for (const q of fmt.qualities) {
      const url = sourceCanvas.toDataURL(fmt.mime, q);
      if (url.startsWith(`data:${fmt.mime};base64,`) && url.length <= maxChars) {
        return url;
      }
    }
  }

  // Fallback: scale down slightly and re-encode JPEG
  const down = document.createElement('canvas');
  down.width = Math.max(320, Math.round(sourceCanvas.width * 0.7));
  down.height = Math.max(320, Math.round(sourceCanvas.height * 0.7));
  const ctx = down.getContext('2d');
  if (ctx) {
    ctx.drawImage(sourceCanvas, 0, 0, down.width, down.height);
    for (const q of [0.68, 0.55, 0.42, 0.32]) {
      const url = down.toDataURL('image/jpeg', q);
      if (url.length <= maxChars) return url;
    }
    return down.toDataURL('image/jpeg', 0.28);
  }
  return sourceCanvas.toDataURL('image/jpeg', 0.3);
}

export interface BlurStroke {
  points: Array<{ x: number; y: number }>;
  radius: number;
}

export function renderBlurredCanvas(
  targetCanvas: HTMLCanvasElement,
  baseCanvas: HTMLCanvasElement,
  strokes: BlurStroke[],
): void {
  const w = baseCanvas.width;
  const h = baseCanvas.height;
  if (targetCanvas.width !== w) targetCanvas.width = w;
  if (targetCanvas.height !== h) targetCanvas.height = h;
  const ctx = targetCanvas.getContext('2d');
  if (!ctx) return;

  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(baseCanvas, 0, 0, w, h);
  if (strokes.length === 0) return;

  // Build a genuine pixelated mosaic copy once for crisp hardware-consistent privacy redaction
  const blockSize = Math.max(12, Math.round(Math.min(w, h) / 28));
  const tiny = document.createElement('canvas');
  tiny.width = Math.max(1, Math.round(w / blockSize));
  tiny.height = Math.max(1, Math.round(h / blockSize));
  const tctx = tiny.getContext('2d');
  if (!tctx) return;
  tctx.imageSmoothingEnabled = true;
  tctx.drawImage(baseCanvas, 0, 0, tiny.width, tiny.height);

  const mosaic = document.createElement('canvas');
  mosaic.width = w;
  mosaic.height = h;
  const mctx = mosaic.getContext('2d');
  if (!mctx) return;
  mctx.imageSmoothingEnabled = false;
  mctx.drawImage(tiny, 0, 0, w, h);

  // Subtle translucent frosted tint on top of mosaic for clear privacy cue
  mctx.fillStyle = 'rgba(20, 24, 30, 0.14)';
  mctx.fillRect(0, 0, w, h);

  // Mask canvas holds painted brush strokes
  const mask = document.createElement('canvas');
  mask.width = w;
  mask.height = h;
  const maskCtx = mask.getContext('2d');
  if (!maskCtx) return;

  maskCtx.fillStyle = '#000';
  maskCtx.strokeStyle = '#000';
  maskCtx.lineCap = 'round';
  maskCtx.lineJoin = 'round';

  for (const stroke of strokes) {
    if (stroke.points.length === 0) continue;
    const r = Math.max(10, stroke.radius);
    if (stroke.points.length === 1) {
      const p = stroke.points[0];
      maskCtx.beginPath();
      maskCtx.arc(p.x, p.y, r, 0, Math.PI * 2);
      maskCtx.fill();
    } else {
      maskCtx.lineWidth = r * 2;
      maskCtx.beginPath();
      maskCtx.moveTo(stroke.points[0].x, stroke.points[0].y);
      for (let i = 1; i < stroke.points.length; i += 1) {
        maskCtx.lineTo(stroke.points[i].x, stroke.points[i].y);
      }
      maskCtx.stroke();
    }
  }

  // Keep only mosaic inside the painted mask
  maskCtx.globalCompositeOperation = 'source-in';
  maskCtx.drawImage(mosaic, 0, 0, w, h);

  // Composite onto target canvas
  ctx.drawImage(mask, 0, 0, w, h);
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to execCommand fallback
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export function getShareUrl(postId: string): string {
  return `${window.location.origin}/f/${encodeURIComponent(postId)}`;
}

export function parseDeepLinkPostId(): string | null {
  const match = window.location.pathname.match(/^\/f\/([^/]+)\/?$/);
  if (!match) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}
