import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  HardDrive,
  Loader2,
  RotateCw,
  Sparkles,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { fetchDriveFileBlob } from '../services/driveService';
import type { PmbPhotoItem } from '../types';
import { GoogleSignInMiniButton } from './PmbManagerPanel';

interface DrivePhotoSidePanelProps {
  title: string;
  drivePhotos: PmbPhotoItem[];
  localPreviewUrl?: string;
  localBlob?: Blob | null;
  driveToken: string | null;
  connectingDrive: boolean;
  scanningAi: boolean;
  onConnectDrive: () => Promise<void>;
  onScanBlobWithAi: (blob: Blob) => void;
  onClose: () => void;
}

const ZOOM_STEPS = [1, 1.6, 2.3] as const;

export function DrivePhotoSidePanel({
  title,
  drivePhotos,
  localPreviewUrl,
  localBlob,
  driveToken,
  connectingDrive,
  scanningAi,
  onConnectDrive,
  onScanBlobWithAi,
  onClose,
}: DrivePhotoSidePanelProps) {
  const hasDrivePhotos = drivePhotos.length > 0;
  const [index, setIndex] = useState(0);
  const [zoomIdx, setZoomIdx] = useState(0);
  const [rotation, setRotation] = useState(0);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [imgUrl, setImgUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setIndex(0);
    setZoomIdx(0);
    setRotation(0);
  }, [drivePhotos.length, localPreviewUrl]);

  const activeDrivePhoto = hasDrivePhotos ? drivePhotos[Math.min(index, drivePhotos.length - 1)] : null;

  useEffect(() => {
    if (!hasDrivePhotos) {
      setBlob(localBlob || null);
      setImgUrl(localPreviewUrl || '');
      setLoading(false);
      setError('');
      return;
    }

    if (!activeDrivePhoto || !driveToken) {
      setBlob(null);
      setImgUrl('');
      setLoading(false);
      setError('');
      return;
    }

    let cancelled = false;
    let objectUrl = '';
    setLoading(true);
    setError('');
    setBlob(null);

    fetchDriveFileBlob(driveToken, activeDrivePhoto.fileId)
      .then((fetched) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(fetched);
        setBlob(fetched);
        setImgUrl(objectUrl);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Gagal memuat foto dari Google Drive.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [hasDrivePhotos, activeDrivePhoto?.fileId, driveToken, localBlob, localPreviewUrl]);

  const zoom = ZOOM_STEPS[zoomIdx];
  const activeBlob = hasDrivePhotos ? blob : localBlob || null;

  return (
    <aside className="bg-white border border-[#cbdce1] rounded-lg overflow-hidden flex flex-col lg:sticky lg:top-20 max-h-[80vh]">
      {/* Header */}
      <div className="px-3.5 py-2.5 bg-[#eef5f7] border-b border-[#cbdce1] flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xs font-bold text-[#0f4c5c] truncate">
            Referensi Foto Buku: {title}
          </div>
          <div className="text-[11px] text-slate-600 truncate">
            {activeDrivePhoto
              ? `${activeDrivePhoto.fileName} (${Math.min(index, drivePhotos.length - 1) + 1}/${drivePhotos.length})`
              : 'Pratinjau foto lokal'}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup panel foto referensi"
          className="p-1 text-slate-500 hover:text-slate-900 rounded hover:bg-white/70 shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Toolbar */}
      <div className="px-3 py-2 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex items-center gap-1">
          {drivePhotos.length > 1 && (
            <>
              <button
                type="button"
                onClick={() => {
                  setIndex((i) => (i - 1 + drivePhotos.length) % drivePhotos.length);
                  setZoomIdx(0);
                  setRotation(0);
                }}
                aria-label="Foto sebelumnya"
                className="p-1.5 rounded border border-slate-300 bg-white text-slate-700 hover:border-[#0f4c5c]"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setIndex((i) => (i + 1) % drivePhotos.length);
                  setZoomIdx(0);
                  setRotation(0);
                }}
                aria-label="Foto berikutnya"
                className="p-1.5 rounded border border-slate-300 bg-white text-slate-700 hover:border-[#0f4c5c]"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => setZoomIdx((z) => Math.max(0, z - 1))}
            disabled={zoomIdx === 0}
            aria-label="Perkecil"
            className="p-1.5 rounded border border-slate-300 bg-white text-slate-700 hover:border-[#0f4c5c] disabled:opacity-40"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span className="text-[11px] font-mono text-slate-600 px-1">{Math.round(zoom * 100)}%</span>
          <button
            type="button"
            onClick={() => setZoomIdx((z) => Math.min(ZOOM_STEPS.length - 1, z + 1))}
            disabled={zoomIdx === ZOOM_STEPS.length - 1}
            aria-label="Perbesar"
            className="p-1.5 rounded border border-slate-300 bg-white text-slate-700 hover:border-[#0f4c5c] disabled:opacity-40"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setRotation((r) => (r + 90) % 360)}
            aria-label="Putar foto 90 derajat"
            title="Putar foto 90°"
            className="p-1.5 rounded border border-slate-300 bg-white text-slate-700 hover:border-[#0f4c5c]"
          >
            <RotateCw className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          {activeBlob && (
            <button
              type="button"
              disabled={scanningAi}
              onClick={() => onScanBlobWithAi(activeBlob)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-white bg-[#0f4c5c] rounded hover:bg-[#0a3642] disabled:opacity-60"
            >
              {scanningAi ? (
                <>
                  <Loader2 className="w-3 h-3 animate-spin" />
                  <span>Membaca...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-3 h-3" />
                  <span>Baca AI</span>
                </>
              )}
            </button>
          )}
          {activeDrivePhoto?.webViewLink && (
            <a
              href={activeDrivePhoto.webViewLink}
              target="_blank"
              rel="noreferrer"
              title="Buka foto di tab baru Google Drive"
              className="p-1.5 rounded border border-slate-300 bg-white text-slate-600 hover:text-[#0f4c5c]"
            >
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </div>
      </div>

      {/* Viewer Canvas */}
      <div className="flex-1 overflow-auto bg-slate-900/5 min-h-[280px] flex items-center justify-center p-2">
        {hasDrivePhotos && !driveToken ? (
          <div className="p-6 text-center space-y-3">
            <HardDrive className="w-8 h-8 text-[#0f4c5c] mx-auto" />
            <p className="text-xs text-slate-700 max-w-xs mx-auto leading-relaxed">
              Hubungkan Google Drive agar foto buku kunjungan dari PMB bisa tampil langsung di
              samping form input BNBA.
            </p>
            <div className="flex justify-center">
              <GoogleSignInMiniButton
                loading={connectingDrive}
                label="Hubungkan Google Drive"
                onClick={() => void onConnectDrive()}
              />
            </div>
          </div>
        ) : loading ? (
          <div className="flex items-center gap-2 text-xs text-slate-600 p-8">
            <Loader2 className="w-4 h-4 animate-spin text-[#0f4c5c]" />
            <span>Memuat foto dari Google Drive...</span>
          </div>
        ) : error ? (
          <div className="p-6 text-center text-xs text-[#b91c1c] space-y-2">
            <p>{error}</p>
            <button
              type="button"
              onClick={() => void onConnectDrive()}
              className="px-3 py-1.5 text-xs font-semibold text-white bg-[#0f4c5c] rounded"
            >
              Sambungkan Ulang Google Drive
            </button>
          </div>
        ) : imgUrl ? (
          <div className="w-full h-full overflow-auto flex items-start justify-center">
            <img
              src={imgUrl}
              alt={activeDrivePhoto?.fileName || 'Foto buku kunjungan'}
              className="rounded shadow-sm bg-white transition-transform origin-top-left"
              style={{
                width: `${zoom * 100}%`,
                maxWidth: zoom === 1 ? '100%' : 'none',
                transform: rotation ? `rotate(${rotation}deg)` : undefined,
              }}
            />
          </div>
        ) : (
          <p className="text-xs text-slate-500 p-6 text-center">Tidak ada foto tersedia.</p>
        )}
      </div>

      {/* Tip footer */}
      <div className="px-3 py-2 border-t border-slate-200 bg-white text-[11px] text-slate-500">
        Gunakan tombol <strong>+</strong> untuk memperbesar tulisan tangan, lalu isi kartu pasien
        di samping kanan (atau klik <strong>Baca AI</strong> untuk isi otomatis).
      </div>
    </aside>
  );
}
