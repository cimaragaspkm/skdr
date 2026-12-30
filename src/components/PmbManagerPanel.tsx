import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardCopy,
  ExternalLink,
  FolderOpen,
  FolderPlus,
  HardDrive,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { CIMARAGAS_VILLAGE_DIRECTORY } from '../data/sbmCatalog';
import {
  buildGoogleAppsScriptTemplate,
  createPmbDriveFolder,
  deleteDriveFolderPermanently,
  renameDriveFolder,
  SKDR_DRIVE_ROOT_FOLDER_URL,
  trashDriveFolder,
} from '../services/driveService';
import {
  createPmbFacility,
  deletePmbFacility,
  updatePmbFacility,
} from '../services/pmbService';
import type { PmbFacilityDoc } from '../types';
import { SearchSelect } from './SearchSelect';

interface PmbManagerPanelProps {
  facilities: PmbFacilityDoc[];
  driveToken: string | null;
  driveEmail: string | null;
  driveWebhookReady: boolean | null;
  connectingDrive: boolean;
  onConnectDrive: () => Promise<void>;
  onDisconnectDrive: () => void;
  onFacilitiesChanged: (next: PmbFacilityDoc[]) => void;
  onOpenGalleryForFacility: (facilityId: string) => void;
  onNotify: (text: string, kind?: 'ok' | 'err' | 'info') => void;
}

export function GoogleSignInMiniButton({
  loading,
  label = 'Hubungkan Google Drive',
  onClick,
}: {
  loading: boolean;
  label?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={loading}
      onClick={onClick}
      className="inline-flex items-center gap-2.5 px-4 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 shadow-2xs transition-colors disabled:opacity-60 cursor-pointer"
    >
      {loading ? (
        <Loader2 className="w-4 h-4 animate-spin text-[#0f4c5c]" />
      ) : (
        <svg viewBox="0 0 48 48" className="w-4 h-4 shrink-0" aria-hidden="true">
          <path
            fill="#EA4335"
            d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
          />
          <path
            fill="#4285F4"
            d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
          />
          <path
            fill="#FBBC05"
            d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
          />
          <path
            fill="#34A853"
            d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
          />
        </svg>
      )}
      <span>{label}</span>
    </button>
  );
}

export function PmbManagerPanel({
  facilities,
  driveToken,
  driveEmail,
  driveWebhookReady,
  connectingDrive,
  onConnectDrive,
  onDisconnectDrive,
  onFacilitiesChanged,
  onOpenGalleryForFacility,
  onNotify,
}: PmbManagerPanelProps) {
  const desaOptions = useMemo(() => CIMARAGAS_VILLAGE_DIRECTORY.map((v) => v.desa), []);

  // Form tambah PMB
  const [newNama, setNewNama] = useState('');
  const [newDesa, setNewDesa] = useState('');
  const [newBidan, setNewBidan] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Edit state + konfirmasi ganti nama folder Drive
  const [editing, setEditing] = useState<PmbFacilityDoc | null>(null);
  const [editNama, setEditNama] = useState('');
  const [editDesa, setEditDesa] = useState('');
  const [editBidan, setEditBidan] = useState('');
  const [editAktif, setEditAktif] = useState(true);
  const [confirmRenameModal, setConfirmRenameModal] = useState<{
    facility: PmbFacilityDoc;
    newNama: string;
    newDesa: string;
    newBidan: string;
    newAktif: boolean;
  } | null>(null);

  // Delete state + konfirmasi hapus Drive
  const [confirmDelete, setConfirmDelete] = useState<PmbFacilityDoc | null>(null);
  const [deletePermanent, setDeletePermanent] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Panduan Apps Script
  const [showScriptGuide, setShowScriptGuide] = useState(false);
  const [copiedScript, setCopiedScript] = useState(false);
  const scriptCode = useMemo(() => buildGoogleAppsScriptTemplate(), []);

  async function handleAddFacility(e: React.FormEvent) {
    e.preventDefault();
    const nama = newNama.trim();
    const desa = newDesa.trim();
    if (!nama || !desa) {
      onNotify('Nama PMB dan Desa wajib diisi.', 'err');
      return;
    }

    setSubmitting(true);
    try {
      let driveFolderId = '';
      if (driveToken) {
        try {
          const folder = await createPmbDriveFolder(driveToken, nama);
          driveFolderId = folder.id;
        } catch (err) {
          onNotify(
            `Data PMB disimpan, namun folder Drive gagal dibuat: ${
              err instanceof Error ? err.message : String(err)
            }`,
            'err',
          );
        }
      }
      const created = await createPmbFacility({
        namaPmb: nama,
        desa,
        namaBidan: newBidan.trim(),
        driveFolderId,
        aktif: true,
      });
      const next = [...facilities, created].sort((a, b) => a.namaPmb.localeCompare(b.namaPmb, 'id'));
      onFacilitiesChanged(next);
      setNewNama('');
      setNewDesa('');
      setNewBidan('');
      onNotify(
        driveFolderId
          ? `PMB "${nama}" ditambahkan & folder Google Drive berhasil dibuat.`
          : `PMB "${nama}" ditambahkan. Hubungkan Google Drive untuk membuat foldernya.`,
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menambahkan PMB.', 'err');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleEnsureFolder(f: PmbFacilityDoc) {
    if (!driveToken) {
      await onConnectDrive();
      return;
    }
    setBusyId(f.id);
    try {
      const folder = await createPmbDriveFolder(driveToken, f.namaPmb);
      await updatePmbFacility(f.id, { driveFolderId: folder.id });
      onFacilitiesChanged(
        facilities.map((it) => (it.id === f.id ? { ...it, driveFolderId: folder.id } : it)),
      );
      onNotify(`Folder Google Drive untuk "${f.namaPmb}" berhasil disinkronkan.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal membuat folder Google Drive.', 'err');
    } finally {
      setBusyId(null);
    }
  }

  function startEdit(f: PmbFacilityDoc) {
    setEditing(f);
    setEditNama(f.namaPmb);
    setEditDesa(f.desa);
    setEditBidan(f.namaBidan);
    setEditAktif(f.aktif);
  }

  async function applySaveEdit(params: {
    facility: PmbFacilityDoc;
    newNama: string;
    newDesa: string;
    newBidan: string;
    newAktif: boolean;
    renameInDrive: boolean;
  }) {
    setBusyId(params.facility.id);
    try {
      if (params.renameInDrive && params.facility.driveFolderId && driveToken) {
        await renameDriveFolder(driveToken, params.facility.driveFolderId, params.newNama);
      }
      await updatePmbFacility(params.facility.id, {
        namaPmb: params.newNama,
        desa: params.newDesa,
        namaBidan: params.newBidan,
        aktif: params.newAktif,
      });
      onFacilitiesChanged(
        facilities
          .map((it) =>
            it.id === params.facility.id
              ? {
                  ...it,
                  namaPmb: params.newNama,
                  desa: params.newDesa,
                  namaBidan: params.newBidan,
                  aktif: params.newAktif,
                }
              : it,
          )
          .sort((a, b) => a.namaPmb.localeCompare(b.namaPmb, 'id')),
      );
      setEditing(null);
      setConfirmRenameModal(null);
      onNotify(
        params.renameInDrive && params.facility.driveFolderId
          ? `PMB & folder Google Drive diganti menjadi "${params.newNama}".`
          : `Data PMB "${params.newNama}" berhasil diperbarui.`,
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan perubahan PMB.', 'err');
    } finally {
      setBusyId(null);
    }
  }

  function handleSubmitEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    const cleanName = editNama.trim();
    const cleanDesa = editDesa.trim();
    if (!cleanName || !cleanDesa) {
      onNotify('Nama PMB dan Desa wajib diisi.', 'err');
      return;
    }
    const nameChanged = cleanName !== editing.namaPmb;
    if (nameChanged && editing.driveFolderId) {
      if (!driveToken) {
        onNotify(
          'Hubungkan Google Drive terlebih dahulu agar nama folder Drive ikut terganti.',
          'err',
        );
        return;
      }
      setConfirmRenameModal({
        facility: editing,
        newNama: cleanName,
        newDesa: cleanDesa,
        newBidan: editBidan.trim(),
        newAktif: editAktif,
      });
      return;
    }
    applySaveEdit({
      facility: editing,
      newNama: cleanName,
      newDesa: cleanDesa,
      newBidan: editBidan.trim(),
      newAktif: editAktif,
      renameInDrive: false,
    });
  }

  async function handleConfirmDelete() {
    if (!confirmDelete) return;
    setBusyId(confirmDelete.id);
    try {
      let driveMsg = '';
      if (confirmDelete.driveFolderId) {
        if (!driveToken) {
          onNotify(
            'Hubungkan Google Drive terlebih dahulu agar folder PMB di Drive ikut terhapus.',
            'err',
          );
          setBusyId(null);
          return;
        }
        if (deletePermanent) {
          await deleteDriveFolderPermanently(driveToken, confirmDelete.driveFolderId);
          driveMsg = ' dan folder Google Drive dihapus permanen';
        } else {
          await trashDriveFolder(driveToken, confirmDelete.driveFolderId);
          driveMsg = ' dan folder Google Drive dipindahkan ke Sampah';
        }
      }
      await deletePmbFacility(confirmDelete.id);
      onFacilitiesChanged(facilities.filter((f) => f.id !== confirmDelete.id));
      onNotify(`PMB "${confirmDelete.namaPmb}" dihapus${driveMsg}.`);
      setConfirmDelete(null);
      setDeletePermanent(false);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menghapus PMB.', 'err');
    } finally {
      setBusyId(null);
    }
  }

  async function copyScript() {
    try {
      await navigator.clipboard.writeText(scriptCode);
      setCopiedScript(true);
      window.setTimeout(() => setCopiedScript(false), 2000);
      onNotify('Kode Google Apps Script disalin ke clipboard.');
    } catch {
      onNotify('Gagal menyalin kode otomatis.', 'err');
    }
  }

  return (
    <div className="space-y-4">
      {/* Status Koneksi Google Drive */}
      <section className="bg-white border border-slate-200 rounded-lg p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2">
            <HardDrive className={`w-4.5 h-4.5 ${driveToken ? 'text-[#15803d]' : 'text-slate-400'}`} />
            <h2 className="text-sm font-bold text-slate-900">
              Koneksi Folder Google Drive SKDR
            </h2>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            {driveToken ? (
              <>
                Terhubung sebagai <strong className="text-slate-900">{driveEmail || 'Akun Google Admin'}</strong>.
                Setiap tambah/edit/hapus PMB otomatis menyinkronkan folder di dalam folder SKDR.
              </>
            ) : (
              <>
                Belum terhubung di sesi browser ini. Klik tombol di samping untuk memberi izin
                pengelolaan folder per PMB di folder SKDR Google Drive Anda.
              </>
            )}
          </p>
          <a
            href={SKDR_DRIVE_ROOT_FOLDER_URL}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-xs font-medium text-[#0f4c5c] hover:underline"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Buka Folder Induk SKDR di Google Drive</span>
          </a>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {driveToken ? (
            <>
              <GoogleSignInMiniButton
                loading={connectingDrive}
                label="Ganti Akun Google"
                onClick={onConnectDrive}
              />
              <button
                type="button"
                onClick={onDisconnectDrive}
                className="px-3 py-2 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-md"
              >
                Putuskan Sesi
              </button>
            </>
          ) : (
            <GoogleSignInMiniButton loading={connectingDrive} onClick={onConnectDrive} />
          )}
        </div>
      </section>

      {/* Tambah PMB Baru */}
      <section className="bg-white border border-slate-200 rounded-lg p-4 sm:p-5 space-y-3">
        <div>
          <h2 className="text-sm font-bold text-slate-900">Tambah PMB Baru</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Daftar ini otomatis muncul sebagai dropdown di halaman publik <code>/pmb</code> dan
            membuat folder tersendiri di Google Drive.
          </p>
        </div>

        <form onSubmit={handleAddFacility} className="grid grid-cols-1 md:grid-cols-[1.4fr_1fr_1fr_auto] gap-3 items-end">
          <div>
            <label htmlFor="new-pmb-nama" className="block text-xs font-medium text-slate-700 mb-1">
              Nama PMB / Bidan <span className="text-[#b91c1c]">*</span>
            </label>
            <input
              id="new-pmb-nama"
              type="text"
              maxLength={100}
              value={newNama}
              onChange={(e) => setNewNama(e.target.value)}
              placeholder="Contoh: PMB Bd. Siti Aminah"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Desa <span className="text-[#b91c1c]">*</span>
            </label>
            <SearchSelect
              value={newDesa}
              onChange={(e) => setNewDesa(e.target.value)}
              placeholder="Pilih desa..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
            >
              <option value="">-- Pilih desa --</option>
              {desaOptions.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </SearchSelect>
          </div>
          <div>
            <label htmlFor="new-pmb-bidan" className="block text-xs font-medium text-slate-700 mb-1">
              Nama Bidan (opsional)
            </label>
            <input
              id="new-pmb-bidan"
              type="text"
              maxLength={80}
              value={newBidan}
              onChange={(e) => setNewBidan(e.target.value)}
              placeholder="Mis: Siti Aminah"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
            />
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-[#0f4c5c] hover:bg-[#0a3642] rounded-md whitespace-nowrap disabled:opacity-60"
          >
            {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
            <span>Tambah PMB</span>
          </button>
        </form>
      </section>

      {/* Daftar PMB */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900">
            Daftar PMB Terdaftar ({facilities.length})
          </h3>
          <span className="text-xs text-slate-500">
            Struktur Drive: <code className="text-[#0f4c5c]">SKDR / PMB / Tahun / 01. Jan / YYYY-MM-DD.jpg</code>
          </span>
        </div>

        {facilities.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            Belum ada data PMB terdaftar. Tambahkan minimal 1 PMB di atas agar muncul di dropdown{' '}
            <code>/pmb</code>.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {facilities.map((f) => {
              const isEditing = editing?.id === f.id;
              return (
                <div key={f.id} className="p-4 hover:bg-slate-50/60">
                  {isEditing ? (
                    <form onSubmit={handleSubmitEdit} className="grid grid-cols-1 md:grid-cols-[1.4fr_1fr_1fr_auto_auto] gap-2.5 items-end">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">Nama PMB</label>
                        <input
                          type="text"
                          value={editNama}
                          onChange={(e) => setEditNama(e.target.value)}
                          className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-md"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">Desa</label>
                        <SearchSelect
                          value={editDesa}
                          onChange={(e) => setEditDesa(e.target.value)}
                          className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-md bg-white"
                        >
                          {desaOptions.map((d) => (
                            <option key={d} value={d}>
                              {d}
                            </option>
                          ))}
                        </SearchSelect>
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">Nama Bidan</label>
                        <input
                          type="text"
                          value={editBidan}
                          onChange={(e) => setEditBidan(e.target.value)}
                          className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-md"
                        />
                      </div>
                      <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 pb-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={editAktif}
                          onChange={(e) => setEditAktif(e.target.checked)}
                          className="accent-[#0f4c5c]"
                        />
                        <span>Aktif di /pmb</span>
                      </label>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="submit"
                          disabled={busyId === f.id}
                          className="px-3 py-1.5 text-xs font-semibold text-white bg-[#0f4c5c] rounded-md"
                        >
                          Simpan
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditing(null)}
                          className="px-2.5 py-1.5 text-xs text-slate-600 bg-slate-100 rounded-md"
                        >
                          Batal
                        </button>
                      </div>
                    </form>
                  ) : (
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-slate-900">{f.namaPmb}</span>
                          {!f.aktif && (
                            <span className="px-1.5 py-0.5 text-[10px] font-medium bg-slate-100 text-slate-500 rounded">
                              Nonaktif
                            </span>
                          )}
                          {f.driveFolderId ? (
                            <span className="px-1.5 py-0.5 text-[10px] font-medium bg-[#ecfdf5] text-[#047857] border border-[#a7f3d0] rounded">
                              Folder Drive Terhubung
                            </span>
                          ) : (
                            <span className="px-1.5 py-0.5 text-[10px] font-medium bg-[#fffbeb] text-[#b45309] border border-[#fde68a] rounded">
                              Belum ada Folder Drive
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          Desa {f.desa}
                          {f.namaBidan ? ` · Bd. ${f.namaBidan}` : ''}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        {f.driveFolderId ? (
                          <>
                            <button
                              type="button"
                              onClick={() => onOpenGalleryForFacility(f.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#0f4c5c] bg-[#eef5f7] hover:bg-[#dcebef] rounded-md"
                            >
                              <FolderOpen className="w-3.5 h-3.5" />
                              <span>Lihat Arsip</span>
                            </button>
                            <a
                              href={`https://drive.google.com/drive/folders/${f.driveFolderId}`}
                              target="_blank"
                              rel="noreferrer"
                              title="Buka folder di Google Drive"
                              className="p-1.5 text-slate-500 hover:text-[#0f4c5c] rounded-md hover:bg-slate-100"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          </>
                        ) : (
                          <button
                            type="button"
                            disabled={busyId === f.id}
                            onClick={() => handleEnsureFolder(f)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#92400e] bg-[#fffbeb] border border-[#fde68a] hover:bg-[#fef3c7] rounded-md"
                          >
                            {busyId === f.id ? (
                              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <FolderPlus className="w-3.5 h-3.5" />
                            )}
                            <span>{driveToken ? 'Buat Folder Drive' : 'Hubungkan & Buat'}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => startEdit(f)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-100 rounded-md"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDelete(f);
                            setDeletePermanent(false);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#b91c1c] border border-[#fecaca] hover:bg-[#fef2f2] rounded-md"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Hapus</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Jembatan Upload Otomatis dari /pmb publik (Apps Script) */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <button
          type="button"
          onClick={() => setShowScriptGuide((v) => !v)}
          className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-slate-50"
        >
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-bold text-slate-900">
                Pengaturan Upload Otomatis Halaman Publik /pmb
              </span>
              {driveWebhookReady === true ? (
                <span className="px-2 py-0.5 text-[10px] font-semibold bg-[#ecfdf5] text-[#047857] border border-[#a7f3d0] rounded">
                  Aktif
                </span>
              ) : driveWebhookReady === false ? (
                <span className="px-2 py-0.5 text-[10px] font-semibold bg-[#fffbeb] text-[#b45309] border border-[#fde68a] rounded">
                  Perlu dipasang (1x saja)
                </span>
              ) : null}
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Agar bidan dapat mengunggah foto langsung ke folder privat Google Drive Anda tanpa
              login Google.
            </p>
          </div>
          {showScriptGuide ? (
            <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
          )}
        </button>

        {showScriptGuide && (
          <div className="px-4 pb-4 pt-2 border-t border-slate-100 space-y-3 text-xs text-slate-700">
            <ol className="list-decimal list-inside space-y-1.5 leading-relaxed">
              <li>
                Buka{' '}
                <a
                  href="https://script.google.com"
                  target="_blank"
                  rel="noreferrer"
                  className="text-[#0f4c5c] font-semibold hover:underline"
                >
                  script.google.com
                </a>{' '}
                menggunakan akun Google pemilik folder SKDR, lalu buat <strong>New project</strong>.
              </li>
              <li>
                Hapus isi bawaan, lalu <strong>tempel kode di bawah ini</strong> (folder SKDR Anda
                sudah terisi otomatis).
              </li>
              <li>
                Klik <strong>Deploy → New deployment → Web app</strong>. Pilih{' '}
                <strong>Execute as: Me</strong> dan <strong>Who has access: Anyone</strong>.
              </li>
              <li>
                Salin <strong>Web app URL</strong> yang muncul ke Secrets Cloudflare Pages (dan AI
                Studio bila perlu) dengan nama variabel <code>PMB_DRIVE_WEBHOOK_URL</code>. (Opsional:
                isi <code>SHARED_SECRET</code> yang sama dengan <code>PMB_DRIVE_SECRET</code>.)
              </li>
            </ol>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={copyScript}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0f4c5c] hover:bg-[#0a3642] rounded-md"
              >
                {copiedScript ? <Check className="w-3.5 h-3.5" /> : <ClipboardCopy className="w-3.5 h-3.5" />}
                <span>{copiedScript ? 'Kode Disalin' : 'Salin Kode Apps Script'}</span>
              </button>
            </div>
            <pre className="p-3 rounded-lg bg-slate-900 text-slate-100 text-[11px] overflow-x-auto max-h-60 leading-relaxed">
              {scriptCode}
            </pre>
          </div>
        )}
      </section>

      {/* Modal Konfirmasi Ganti Nama Folder Google Drive */}
      {confirmRenameModal && (
        <div
          className="fixed inset-0 z-[9995] bg-slate-950/60 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-xl max-w-md w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 text-[#0f4c5c]">
                <AlertTriangle className="w-5 h-5 shrink-0" />
                <h3 className="text-base font-bold text-slate-900">Ganti Nama Folder Drive?</h3>
              </div>
              <button
                type="button"
                onClick={() => setConfirmRenameModal(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Perubahan ini akan mengganti nama folder di Google Drive dari{' '}
              <strong className="text-slate-900">“{confirmRenameModal.facility.namaPmb}”</strong>{' '}
              menjadi <strong className="text-slate-900">“{confirmRenameModal.newNama}”</strong>.
              Seluruh isi subfolder tahun/bulan dan fotonya tetap aman.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmRenameModal(null)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={busyId === confirmRenameModal.facility.id}
                onClick={() =>
                  applySaveEdit({
                    ...confirmRenameModal,
                    renameInDrive: true,
                  })
                }
                className="px-4 py-2 text-xs font-semibold text-white bg-[#0f4c5c] hover:bg-[#0a3642] rounded-md disabled:opacity-60"
              >
                Ya, Ganti Nama di Drive
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Hapus PMB & Folder Google Drive */}
      {confirmDelete && (
        <div
          className="fixed inset-0 z-[9995] bg-slate-950/60 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-xl max-w-md w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 text-[#b91c1c]">
                <AlertTriangle className="w-5 h-5 shrink-0" />
                <h3 className="text-base font-bold text-slate-900">Hapus PMB &amp; Folder Drive?</h3>
              </div>
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Anda akan menghapus <strong className="text-slate-900">“{confirmDelete.namaPmb}”</strong>{' '}
              dari daftar Pengelola PMB (hilang dari dropdown <code>/pmb</code>).
              {confirmDelete.driveFolderId
                ? ' Folder PMB beserta seluruh foto buku kunjungan di Google Drive juga akan ikut ditindak.'
                : ''}
            </p>
            {confirmDelete.driveFolderId && (
              <label className="flex items-start gap-2 p-3 rounded-lg bg-[#fef2f2] border border-[#fecaca] text-xs text-[#991b1b] cursor-pointer">
                <input
                  type="checkbox"
                  checked={deletePermanent}
                  onChange={(e) => setDeletePermanent(e.target.checked)}
                  className="mt-0.5 accent-[#b91c1c]"
                />
                <span>
                  <strong>Hapus permanen</strong> dari Google Drive (tidak bisa dipulihkan). Jika
                  tidak dicentang, folder akan dipindahkan dengan aman ke <strong>Sampah Drive</strong>.
                </span>
              </label>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={busyId === confirmDelete.id}
                onClick={handleConfirmDelete}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#b91c1c] hover:bg-[#991b1b] rounded-md disabled:opacity-60"
              >
                {deletePermanent ? 'Hapus Permanen' : 'Ya, Hapus & Ke Sampah Drive'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
