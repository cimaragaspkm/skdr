import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  HardDrive,
  Loader2,
  Sparkles,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { fetchDriveFileBlob } from '../services/driveService';
import type { PmbPhotoItem } from '../types';

interface DrivePhotoViewerModalProps {
  photos: PmbPhotoItem[];
  initialIndex?: number;
  title?: string;
  driveToken: string | null;
  onConnectDrive: () => Promise<void>;
  onScanBlobWithAi?: (blob: Blob, photo: PmbPhotoItem) => void;
  onClose: () => void;
}

export function DrivePhotoViewerModal({
  photos,
  initialIndex = 0,
  title,
  driveToken,
  onConnectDrive,
  onScanBlobWithAi,
  onClose,
}: DrivePhotoViewerModalProps) {
  const [index, setIndex] = useState(
    Math.max(0, Math.min(photos.length - 1, initialIndex)),
  );
  const [blob, setBlob] = useState<Blob | null>(null);
  const [imgUrl, setImgUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const current = photos[index];

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight' && photos.length > 1) {
        setIndex((i) => (i + 1) % photos.length);
      } else if (e.key === 'ArrowLeft' && photos.length > 1) {
        setIndex((i) => (i - 1 + photos.length) % photos.length);
      }
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose, photos.length]);

  useEffect(() => {
    if (!current || !driveToken) {
      setBlob(null);
      setImgUrl('');
      setError('');
      return;
    }
    let cancelled = false;
    let objectUrl = '';
    setLoading(true);
    setError('');
    setBlob(null);

    fetchDriveFileBlob(driveToken, current.fileId)
      .then((fetched) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(fetched);
        setBlob(fetched);
        setImgUrl(objectUrl);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Gagal membuka foto dari Google Drive.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [current, driveToken]);

  if (!current) return null;

  return (
    <div
      className="fixed inset-0 z-[9990] bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={title || 'Pratinjau Foto Buku Kunjungan'}
    >
      <div className="bg-white rounded-xl max-w-4xl w-full max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-sm font-bold text-slate-900 truncate">
              {title || current.fileName}
            </div>
            <div className="text-xs text-slate-500 font-mono truncate">
              {current.folderPath ? `${current.folderPath}/` : ''}
              {current.fileName}
              {photos.length > 1 ? ` · Foto ${index + 1} dari ${photos.length}` : ''}
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {blob && onScanBlobWithAi && (
              <button
                type="button"
                onClick={() => onScanBlobWithAi(blob, current)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0f4c5c] hover:bg-[#0a3642] rounded-md"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Baca ke Form Pasien</span>
              </button>
            )}
            <a
              href={current.webViewLink}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#0f4c5c] bg-[#eef5f7] hover:bg-[#dcebef] rounded-md"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Buka di Drive</span>
            </a>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup pratinjau"
              className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md"
            >
              <X className="w-4.5 h-4.5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="relative flex-1 min-h-[280px] bg-slate-900 flex items-center justify-center overflow-auto p-3">
          {!driveToken ? (
            <div className="bg-white rounded-lg p-6 text-center max-w-sm space-y-3">
              <div className="w-11 h-11 mx-auto rounded-full bg-[#eef5f7] text-[#0f4c5c] flex items-center justify-center">
                <HardDrive className="w-5 h-5" />
              </div>
              <div className="text-sm font-semibold text-slate-900">
                Hubungkan Google Drive untuk Melihat Foto
              </div>
              <p className="text-xs text-slate-500 leading-relaxed">
                Foto buku kunjungan disimpan privat di folder SKDR Google Drive Anda agar data pasien
                tetap aman.
              </p>
              <button
                type="button"
                onClick={onConnectDrive}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#0f4c5c] hover:bg-[#0a3642] rounded-md"
              >
                Hubungkan Google Drive
              </button>
            </div>
          ) : loading ? (
            <div className="text-white/90 text-xs flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Memuat foto dari Google Drive...</span>
            </div>
          ) : error ? (
            <div className="bg-white rounded-lg p-5 text-center max-w-sm space-y-2.5">
              <p className="text-xs text-[#b91c1c] font-medium">{error}</p>
              <a
                href={current.webViewLink}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#0f4c5c] hover:underline"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Buka langsung di Google Drive</span>
              </a>
            </div>
          ) : imgUrl ? (
            <img
              src={imgUrl}
              alt={current.fileName}
              className="max-h-[72vh] w-auto object-contain rounded shadow"
            />
          ) : null}

          {photos.length > 1 && (
            <>
              <button
                type="button"
                aria-label="Foto sebelumnya"
                onClick={() => setIndex((i) => (i - 1 + photos.length) % photos.length)}
                className="absolute left-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-white/90 text-slate-900 hover:bg-white flex items-center justify-center shadow"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <button
                type="button"
                aria-label="Foto berikutnya"
                onClick={() => setIndex((i) => (i + 1) % photos.length)}
                className="absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-white/90 text-slate-900 hover:bg-white flex items-center justify-center shadow"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
