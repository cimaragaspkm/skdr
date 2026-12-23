import type { KopTtdConfig, UnitProfile } from '../types';

export const DEFAULT_PRINT_ASSET_URLS = {
  logo: '/assets/aistudio/Logo_Kop_Surat_Ciamis_77ea6282.png',
  ttdKepala: '/assets/aistudio/TTD_KAPUS_WIDIA_86e3857e.png',
  ttdPelapor: '/assets/aistudio/TTD_Rian_2025_Hitam_9fd67fb9.png',
  stempel: '/assets/aistudio/Stempel_PKM_New_158_bf87430b.png',
} as const;

export const DEFAULT_KOP_TTD_CONFIG: KopTtdConfig = {
  showLogo: true,
  logoWidthMm: 15,
  logoOffsetXMm: 0,
  logoOffsetYMm: 0,
  logoGrayscale: false,

  showTtdKepala: true,
  ttdKepalaWidthMm: 42,
  ttdKepalaOffsetXMm: 0,
  ttdKepalaOffsetYMm: 0,

  showTtdPelapor: true,
  ttdPelaporWidthMm: 34,
  ttdPelaporOffsetXMm: 0,
  ttdPelaporOffsetYMm: 0,

  showStempel: true,
  stempelTarget: 'kepala',
  stempelSizeMm: 31,
  stempelOffsetXMm: -17,
  stempelOffsetYMm: -3,
  stempelOpacity: 0.85,
  ttdGrayscale: false,
};

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function normalizeKopTtdConfig(raw?: Partial<KopTtdConfig>): KopTtdConfig {
  const d = DEFAULT_KOP_TTD_CONFIG;
  return {
    showLogo: typeof raw?.showLogo === 'boolean' ? raw.showLogo : d.showLogo,
    logoWidthMm: clampNum(raw?.logoWidthMm, 8, 32, d.logoWidthMm),
    logoOffsetXMm: clampNum(raw?.logoOffsetXMm, -20, 25, d.logoOffsetXMm),
    logoOffsetYMm: clampNum(raw?.logoOffsetYMm, -12, 16, d.logoOffsetYMm),
    logoGrayscale: typeof raw?.logoGrayscale === 'boolean' ? raw.logoGrayscale : d.logoGrayscale,

    showTtdKepala: typeof raw?.showTtdKepala === 'boolean' ? raw.showTtdKepala : d.showTtdKepala,
    ttdKepalaWidthMm: clampNum(raw?.ttdKepalaWidthMm, 14, 72, d.ttdKepalaWidthMm),
    ttdKepalaOffsetXMm: clampNum(raw?.ttdKepalaOffsetXMm, -35, 35, d.ttdKepalaOffsetXMm),
    ttdKepalaOffsetYMm: clampNum(raw?.ttdKepalaOffsetYMm, -25, 20, d.ttdKepalaOffsetYMm),

    showTtdPelapor:
      typeof raw?.showTtdPelapor === 'boolean' ? raw.showTtdPelapor : d.showTtdPelapor,
    ttdPelaporWidthMm: clampNum(raw?.ttdPelaporWidthMm, 14, 72, d.ttdPelaporWidthMm),
    ttdPelaporOffsetXMm: clampNum(raw?.ttdPelaporOffsetXMm, -35, 35, d.ttdPelaporOffsetXMm),
    ttdPelaporOffsetYMm: clampNum(raw?.ttdPelaporOffsetYMm, -25, 20, d.ttdPelaporOffsetYMm),

    showStempel: typeof raw?.showStempel === 'boolean' ? raw.showStempel : d.showStempel,
    stempelTarget: raw?.stempelTarget === 'pelapor' ? 'pelapor' : 'kepala',
    stempelSizeMm: clampNum(raw?.stempelSizeMm, 14, 58, d.stempelSizeMm),
    stempelOffsetXMm: clampNum(raw?.stempelOffsetXMm, -50, 50, d.stempelOffsetXMm),
    stempelOffsetYMm: clampNum(raw?.stempelOffsetYMm, -25, 20, d.stempelOffsetYMm),
    stempelOpacity: clampNum(raw?.stempelOpacity, 0.2, 1, d.stempelOpacity),
    ttdGrayscale: typeof raw?.ttdGrayscale === 'boolean' ? raw.ttdGrayscale : d.ttdGrayscale,
  };
}

export function resolvePrintAssets(profile: UnitProfile) {
  return {
    logoUrl: profile.logoDataUrl || DEFAULT_PRINT_ASSET_URLS.logo,
    ttdKepalaUrl: profile.ttdKepalaDataUrl || DEFAULT_PRINT_ASSET_URLS.ttdKepala,
    ttdPelaporUrl: profile.ttdPelaporDataUrl || DEFAULT_PRINT_ASSET_URLS.ttdPelapor,
    stempelUrl: profile.stempelDataUrl || DEFAULT_PRINT_ASSET_URLS.stempel,
    config: normalizeKopTtdConfig(profile.kopTtdConfig),
  };
}

export function resizeImageFileToDataUrl(file: File, maxDim = 560, maxChars = 190000): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('File gambar tidak valid atau rusak.'));
      img.onload = () => {
        const tryEncode = (limit: number): string => {
          const ratio = Math.min(1, limit / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
          const w = Math.max(1, Math.round((img.naturalWidth || 1) * ratio));
          const h = Math.max(1, Math.round((img.naturalHeight || 1) * ratio));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) throw new Error('Kanvas gambar tidak tersedia.');
          ctx.clearRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          return canvas.toDataURL('image/png');
        };

        try {
          let out = tryEncode(maxDim);
          if (out.length > maxChars) out = tryEncode(Math.round(maxDim * 0.72));
          if (out.length > maxChars) out = tryEncode(Math.round(maxDim * 0.5));
          if (out.length > maxChars) {
            reject(
              new Error(
                'Ukuran file gambar terlalu besar setelah dikompres. Gunakan PNG transparan yang lebih kecil (< 500 KB).',
              ),
            );
            return;
          }
          resolve(out);
        } catch (err) {
          reject(err instanceof Error ? err : new Error('Gagal memproses gambar.'));
        }
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export interface LoadedPdfImage {
  dataUrl: string;
  width: number;
  height: number;
}

export function loadImageForPdf(
  url: string,
  options?: { grayscale?: boolean; opacity?: number },
): Promise<LoadedPdfImage | null> {
  return new Promise((resolve) => {
    if (!url) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const w = img.naturalWidth || 1;
        const h = img.naturalHeight || 1;
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.clearRect(0, 0, w, h);
        const alpha =
          typeof options?.opacity === 'number'
            ? Math.max(0.05, Math.min(1, options.opacity))
            : 1;
        ctx.globalAlpha = alpha;
        ctx.drawImage(img, 0, 0, w, h);
        ctx.globalAlpha = 1;

        if (options?.grayscale) {
          const imageData = ctx.getImageData(0, 0, w, h);
          const d = imageData.data;
          for (let i = 0; i < d.length; i += 4) {
            if (d[i + 3] === 0) continue;
            const lum = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
            d[i] = lum;
            d[i + 1] = lum;
            d[i + 2] = lum;
          }
          ctx.putImageData(imageData, 0, 0);
        }

        resolve({ dataUrl: canvas.toDataURL('image/png'), width: w, height: h });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}
