import {
  ChevronRight,
  ExternalLink,
  Folder,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import {
  listDriveFolderContents,
  SKDR_DRIVE_ROOT_FOLDER_URL,
  type DriveFolderItem,
} from '../services/driveService';
import type { PmbFacilityDoc, PmbPhotoItem } from '../types';
import { GoogleSignInMiniButton } from './PmbManagerPanel';
import { SearchSelect } from './SearchSelect';

interface PmbDriveGalleryPanelProps {
  facilities: PmbFacilityDoc[];
  selectedFacilityId: string;
  onSelectFacilityId: (id: string) => void;
  driveToken: string | null;
  connectingDrive: boolean;
  onConnectDrive: () => Promise<void>;
  onOpenPhotos: (photos: PmbPhotoItem[], startIndex: number, title: string) => void;
}

const FOLDER_MIME = 'application/vnd.google-apps.folder';

export function PmbDriveGalleryPanel({
  facilities,
  selectedFacilityId,
  onSelectFacilityId,
  driveToken,
  connectingDrive,
  onConnectDrive,
  onOpenPhotos,
}: PmbDriveGalleryPanelProps) {
  const facility = facilities.find((f) => f.id === selectedFacilityId) || facilities[0] || null;
  const [breadcrumbs, setBreadcrumbs] = useState<Array<{ id: string; name: string }>>([]);
  const [items, setItems] = useState<DriveFolderItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const loadFolder = useCallback(
    async (folderId: string) => {
      if (!driveToken || !folderId) return;
      setLoading(true);
      setError('');
      try {
        const list = await listDriveFolderContents(driveToken, folderId);
        setItems(list);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Gagal memuat isi folder Google Drive.');
        setItems([]);
      } finally {
        setLoading(false);
      }
    },
    [driveToken],
  );

  useEffect(() => {
    if (!facility?.driveFolderId || !driveToken) {
      setBreadcrumbs([]);
      setItems([]);
      setError('');
      return;
    }
    const rootCrumb = { id: facility.driveFolderId, name: facility.namaPmb };
    setBreadcrumbs([rootCrumb]);
    loadFolder(facility.driveFolderId);
  }, [facility?.id, facility?.driveFolderId, facility?.namaPmb, driveToken, loadFolder]);

  const currentFolder = breadcrumbs[breadcrumbs.length - 1] || null;
  const folders = items.filter((i) => i.mimeType === FOLDER_MIME);
  const images = items.filter((i) => i.mimeType.startsWith('image/'));

  const currentPathLabel = breadcrumbs
    .slice(1)
    .map((b) => b.name)
    .join('/');

  const imagePhotoItems: PmbPhotoItem[] = images.map((img) => ({
    fileId: img.id,
    fileName: img.name,
    mimeType: img.mimeType,
    folderPath: currentPathLabel,
    webViewLink: img.webViewLink || `https://drive.google.com/file/d/${img.id}/view`,
    uploadedAt: img.modifiedTime || img.createdTime || '',
  }));

  return (
    <section className="bg-white border border-slate-200 rounded-lg p-4 sm:p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="flex-1 min-w-0 max-w-sm">
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Pilih Folder PMB
          </label>
          <SearchSelect
            value={facility?.id || ''}
            onChange={(e) => onSelectFacilityId(e.target.value)}
            placeholder="Pilih PMB..."
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
          >
            {facilities.map((f) => (
              <option key={f.id} value={f.id}>
                {f.namaPmb} (Desa {f.desa})
              </option>
            ))}
          </SearchSelect>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {driveToken && currentFolder && (
            <button
              type="button"
              disabled={loading}
              onClick={() => loadFolder(currentFolder.id)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Segarkan</span>
            </button>
          )}
          <a
            href={
              currentFolder
                ? `https://drive.google.com/drive/folders/${currentFolder.id}`
                : SKDR_DRIVE_ROOT_FOLDER_URL
            }
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#0f4c5c] bg-[#eef5f7] hover:bg-[#dcebef] rounded-md"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Buka di Drive</span>
          </a>
        </div>
      </div>

      {!driveToken ? (
        <div className="p-8 border border-dashed border-slate-300 rounded-lg text-center space-y-3">
          <p className="text-sm font-semibold text-slate-800">
            Hubungkan Google Drive untuk Melihat Galeri Foto Buku Kunjungan
          </p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Foto buku kunjungan tersimpan rapi per folder <strong>PMB / Tahun / Bulan</strong>{' '}
            dan dinamai tanggal agar mudah diurutkan.
          </p>
          <GoogleSignInMiniButton loading={connectingDrive} onClick={onConnectDrive} />
        </div>
      ) : !facility ? (
        <div className="p-8 text-center text-xs text-slate-500">
          Tambahkan data PMB terlebih dahulu di tab <strong>Pengelola PMB</strong>.
        </div>
      ) : !facility.driveFolderId ? (
        <div className="p-8 text-center text-xs text-[#92400e] bg-[#fffbeb] border border-[#fde68a] rounded-lg">
          PMB <strong>{facility.namaPmb}</strong> belum memiliki folder Google Drive. Buka tab{' '}
          <strong>Pengelola PMB</strong> lalu klik <strong>Buat Folder Drive</strong>.
        </div>
      ) : (
        <div className="space-y-3">
          {/* Breadcrumb */}
          <div className="flex flex-wrap items-center gap-1 text-xs text-slate-600 bg-slate-50 px-3 py-2 rounded-md border border-slate-200">
            {breadcrumbs.map((crumb, idx) => (
              <span key={crumb.id} className="inline-flex items-center gap-1">
                {idx > 0 && <ChevronRight className="w-3.5 h-3.5 text-slate-400" />}
                <button
                  type="button"
                  onClick={() => {
                    setBreadcrumbs((prev) => prev.slice(0, idx + 1));
                    loadFolder(crumb.id);
                  }}
                  className={`hover:text-[#0f4c5c] hover:underline ${
                    idx === breadcrumbs.length - 1 ? 'font-bold text-slate-900' : ''
                  }`}
                >
                  {crumb.name}
                </button>
              </span>
            ))}
          </div>

          {error && (
            <div className="px-3 py-2.5 text-xs text-[#b91c1c] bg-[#fef2f2] border border-[#fecaca] rounded-md">
              {error}
            </div>
          )}

          {loading ? (
            <div className="py-10 text-xs text-slate-500 flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-[#0f4c5c]" />
              <span>Memuat isi folder Google Drive...</span>
            </div>
          ) : folders.length === 0 && images.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-lg">
              Folder ini masih kosong. Foto buku kunjungan yang dikirim dari <code>/pmb</code>{' '}
              akan tersusun otomatis di sini.
            </div>
          ) : (
            <div className="space-y-4">
              {folders.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                  {folders.map((folder) => (
                    <button
                      key={folder.id}
                      type="button"
                      onClick={() => {
                        setBreadcrumbs((prev) => [...prev, { id: folder.id, name: folder.name }]);
                        loadFolder(folder.id);
                      }}
                      className="p-3 rounded-lg border border-slate-200 hover:border-[#0f4c5c] hover:bg-[#eef5f7]/60 text-left flex items-center gap-2.5 transition-colors"
                    >
                      <Folder className="w-5 h-5 text-[#0f4c5c] shrink-0" />
                      <span className="text-xs font-semibold text-slate-800 truncate">
                        {folder.name}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {images.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                  {imagePhotoItems.map((photo, idx) => (
                    <button
                      key={photo.fileId}
                      type="button"
                      onClick={() =>
                        onOpenPhotos(
                          imagePhotoItems,
                          idx,
                          `${facility.namaPmb}${currentPathLabel ? ` — ${currentPathLabel}` : ''}`,
                        )
                      }
                      className="p-3 rounded-lg border border-slate-200 hover:border-[#0f4c5c] hover:bg-[#eef5f7]/60 text-left flex items-center gap-3 transition-colors"
                    >
                      <div className="w-10 h-10 rounded-md bg-[#eef5f7] text-[#0f4c5c] flex items-center justify-center shrink-0">
                        <ImageIcon className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-mono font-bold text-slate-900 truncate">
                          {photo.fileName}
                        </div>
                        <div className="text-[11px] text-slate-500">Klik untuk lihat &amp; baca AI</div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
