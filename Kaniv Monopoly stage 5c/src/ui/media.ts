import { useSyncExternalStore } from 'react';

/** Маленьке сховище в localStorage, на яке можна підписатись з React. */
function makeStore(key: string) {
  let data: Record<string, string> = {};
  try { data = JSON.parse(localStorage.getItem(key) || '{}'); } catch { data = {}; }
  const subs = new Set<() => void>();
  return {
    get: () => data,
    set(k: string, v: string | null) {
      const next = { ...data };
      if (v === null) delete next[k]; else next[k] = v;
      data = next;
      try { localStorage.setItem(key, JSON.stringify(data)); } catch { /* немає місця — лишаємо лише в пам'яті */ }
      subs.forEach((f) => f());
    },
    subscribe(f: () => void) { subs.add(f); return () => { subs.delete(f); }; },
  };
}

export const avatarStore = makeStore('kaniv:avatars');       // 'p0'.. → JPEG-квадрат гравця
export const fieldPhotoStore = makeStore('kaniv:fieldphotos'); // '12' → скетч зі своєї фотографії поля

export const useStore = (s: ReturnType<typeof makeStore>) => useSyncExternalStore(s.subscribe, s.get);

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Не вдалося відкрити фото')); };
    img.src = url;
  });
}

function squareCanvas(img: HTMLImageElement, size: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const side = Math.min(img.naturalWidth, img.naturalHeight);
  const sx = (img.naturalWidth - side) / 2, sy = (img.naturalHeight - side) / 2;
  c.getContext('2d')!.drawImage(img, sx, sy, side, side, 0, 0, size, size);
  return c;
}

/** Фото гравця: квадратна обрізка по центру, 128×128. */
export async function avatarFromFile(file: File): Promise<string> {
  const img = await loadImage(file);
  return squareCanvas(img, 128).toDataURL('image/jpeg', 0.82);
}

function boxBlur(src: Float32Array, w: number, h: number, r: number): Float32Array {
  const tmp = new Float32Array(src.length), out = new Float32Array(src.length);
  for (let y = 0; y < h; y++) {
    let sum = 0;
    for (let x = -r; x <= r; x++) sum += src[y * w + Math.min(w - 1, Math.max(0, x))];
    for (let x = 0; x < w; x++) {
      tmp[y * w + x] = sum / (2 * r + 1);
      sum += src[y * w + Math.min(w - 1, x + r + 1)] - src[y * w + Math.max(0, x - r)];
    }
  }
  for (let x = 0; x < w; x++) {
    let sum = 0;
    for (let y = -r; y <= r; y++) sum += tmp[Math.min(h - 1, Math.max(0, y)) * w + x];
    for (let y = 0; y < h; y++) {
      out[y * w + x] = sum / (2 * r + 1);
      sum += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
    }
  }
  return out;
}

/** Фото поля → «олівцевий скетч»: сірий + розмиття + colour dodge, світле тло, графітові лінії. */
export async function sketchFromFile(file: File): Promise<string> {
  const img = await loadImage(file);
  const size = 256;
  const c = squareCanvas(img, size);
  const ctx = c.getContext('2d')!;
  const d = ctx.getImageData(0, 0, size, size);
  const gray = new Float32Array(size * size);
  for (let i = 0; i < gray.length; i++) gray[i] = 0.299 * d.data[i * 4] + 0.587 * d.data[i * 4 + 1] + 0.114 * d.data[i * 4 + 2];
  const blur = boxBlur(gray, size, size, 5);
  for (let i = 0; i < gray.length; i++) {
    let v = Math.min(255, (gray[i] * 255) / Math.max(1, blur[i]));      // colour dodge
    v = Math.max(0, Math.min(255, (v - 175) * 2.2 + 215));              // трохи контрасту й світлий папір
    d.data[i * 4] = v * 0.93; d.data[i * 4 + 1] = v * 0.93; d.data[i * 4 + 2] = v * 0.95;
  }
  ctx.putImageData(d, 0, 0);
  return c.toDataURL('image/jpeg', 0.8);
}
