import {
  AlertTriangle,
  Camera,
  Check,
  ClipboardCopy,
  ClipboardPaste,
  ExternalLink,
  FileSpreadsheet,
  Image as ImageIcon,
  Loader2,
  MessageSquareShare,
  Plus,
  Save,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  makePmbBroadcastText,
  PMB_QUICK_DISEASE_NAMES,
  PMB_STATUS_LABELS,
} from '../data/pmbCatalog';
import { CIMARAGAS_VILLAGE_DIRECTORY } from '../data/sbmCatalog';
import { extractVisitBookFromImage } from '../services/aiService';
import type { PmbReportDoc, PmbStatus, SkdrCaseRecord } from '../types';
import { dmyToIsoDate, isoDateToDmy, parseDateToDmy } from '../utils/fileParser';
import { compressImageForVision } from '../utils/imageCompress';
import {
  buildErmVisitSummaryForFaskes,
  buildSkdrCasesFromBatchRows,
  makeBatchRowId,
  makeEmptyBatchRow,
  parsePastedRowsToBatch,
  type BatchEntryRow,
} from '../utils/pmbHelpers';
import type { ErmWeekVisitSummary } from '../utils/w2Report';
import { SearchSelect } from './SearchSelect';

const FASKES_HISTORY_KEY = 'pmb_faskes_history_v1';
const QUICK_CHIP_DISEASES = [
  'ISPA',
  'Diare Akut',
  'Pnemonia',
  'Suspek Demam Tifoid',
  'Suspek DBD',
  'Suspek Campak',
  'ILI',
  'Suspek HFMD',
] as const;

interface PmbQuickEntryViewProps {
  uid: string;
  existingFaskesNames: string[];
  pmbReports: PmbReportDoc[];
  saving: boolean;
  onSaveBatch: (
    casesToSave: Omit<SkdrCaseRecord, 'ebsStatus'>[],
    label: string,
    w2Visit?: ErmWeekVisitSummary | null,
  ) => Promise<{ ok: boolean; error?: string }>;
  onCreateEbsFromSavedBatch: (casesToOpen: SkdrCaseRecord[]) => void;
  onAcceptPmbReport: (report: PmbReportDoc) => Promise<void>;
  onUpdatePmbStatus: (
    id: string,
    updates: { status: PmbStatus; catatanPetugas?: string },
  ) => Promise<void>;
  onDeletePmbReport: (id: string) => Promise<void>;
  onNotify: (text: string, kind?: 'ok' | 'err' | 'info') => void;
}

export function PmbQuickEntryView({
  uid,
  existingFaskesNames,
  pmbReports,
  saving,
  onSaveBatch,
  onCreateEbsFromSavedBatch,
  onAcceptPmbReport,
  onUpdatePmbStatus,
  onDeletePmbReport,
  onNotify,
}: PmbQuickEntryViewProps) {
  const [subTab, setSubTab] = useState<'input' | 'inbox'>('input');

  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const [namaFaskes, setNamaFaskes] = useState('');
  const [defaultIsoDate, setDefaultIsoDate] = useState(todayIso);
  const [defaultDesa, setDefaultDesa] = useState('');
  const [totalKunjunganInput, setTotalKunjunganInput] = useState('');
  const [faskesHistory, setFaskesHistory] = useState<string[]>([]);

  const [rows, setRows] = useState<BatchEntryRow[]>(() =>
    Array.from({ length: 5 }, () => makeEmptyBatchRow(new Date().toISOString().slice(0, 10))),
  );
  const [rangeFrom, setRangeFrom] = useState('1');
  const [rangeTo, setRangeTo] = useState('4');
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [lastSavedIds, setLastSavedIds] = useState<Omit<SkdrCaseRecord, 'ebsStatus'>[]>([]);

  // Vision OCR state
  const photoInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const [photoPreview, setPhotoPreview] = useState('');
  const [photoBlob, setPhotoBlob] = useState<Blob | null>(null);
  const [scanningPhoto, setScanningPhoto] = useState(false);
  const [scanSummary, setScanSummary] = useState<{
    totalBaris: number;
    skdrCount: number;
    catatanUmum: string;
    tanggalTerdeteksi: string;
  } | null>(null);
  const [scanError, setScanError] = useState('');

  // Inbox state
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedWa, setCopiedWa] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const pmbUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/pmb`
      : 'https://skdr-pkmcimaragas.pages.dev/pmb';

  const desaOptions = useMemo(() => CIMARAGAS_VILLAGE_DIRECTORY.map((v) => v.desa), []);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(FASKES_HISTORY_KEY);
      if (raw) {
        const list = JSON.parse(raw) as string[];
        if (Array.isArray(list)) setFaskesHistory(list.filter(Boolean));
      }
    } catch {
      // abaikan
    }
  }, []);

  const allFaskesSuggestions = useMemo(() => {
    const set = new Set<string>();
    for (const n of faskesHistory) if (n.trim()) set.add(n.trim());
    for (const n of existingFaskesNames) if (n.trim()) set.add(n.trim());
    for (const r of pmbReports) if (r.namaPmb.trim()) set.add(r.namaPmb.trim());
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [faskesHistory, existingFaskesNames, pmbReports]);

  // Dukung paste screenshot (Ctrl+V) langsung dari WhatsApp Web!
  useEffect(() => {
    if (subTab !== 'input') return;
    function handlePaste(e: ClipboardEvent) {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        // Jangan ganggu paste teks ke sel input
        const items = e.clipboardData?.items;
        const hasImage = items && Array.from(items).some((it) => it.type.startsWith('image/'));
        if (!hasImage) return;
      }
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) {
            e.preventDefault();
            attachPhoto(blob);
            onNotify('Foto buku kunjungan ditempel dari clipboard. Klik "Baca Foto Jadi Tabel (AI)".', 'info');
            break;
          }
        }
      }
    }
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [subTab, onNotify]);

  function rememberFaskes(name: string) {
    const clean = name.trim();
    if (!clean) return;
    setFaskesHistory((prev) => {
      const next = [clean, ...prev.filter((x) => x.toLowerCase() !== clean.toLowerCase())].slice(0, 20);
      try {
        localStorage.setItem(FASKES_HISTORY_KEY, JSON.stringify(next));
      } catch {
        // abaikan
      }
      return next;
    });
  }

  function attachPhoto(blob: Blob) {
    setScanError('');
    setScanSummary(null);
    setPhotoBlob(blob);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setPhotoPreview(reader.result);
    };
    reader.readAsDataURL(blob);
  }

  async function handleScanPhoto() {
    if (!photoBlob) return;
    setScanningPhoto(true);
    setScanError('');
    setScanSummary(null);
    try {
      const compressed = await compressImageForVision(photoBlob, 1600, 0.8);
      const extracted = await extractVisitBookFromImage({
        imageBase64: compressed.imageBase64,
        mimeType: compressed.mimeType,
        defaultDateDmy: isoDateToDmy(defaultIsoDate),
        defaultDesa: defaultDesa || undefined,
      });

      const detectedIso = extracted.tanggalTerdeteksi
        ? dmyToIsoDate(parseDateToDmy(extracted.tanggalTerdeteksi)) || ''
        : '';
      const fallbackIso = detectedIso || defaultIsoDate;
      if (detectedIso) setDefaultIsoDate(detectedIso);

      const newRows: BatchEntryRow[] = (extracted.rows || []).map((r) => {
        const rowIso = r.tglPeriksa
          ? dmyToIsoDate(parseDateToDmy(r.tglPeriksa)) || fallbackIso
          : fallbackIso;
        const jk =
          r.jenisKelamin === 'L' || r.jenisKelamin === 'P' ? r.jenisKelamin : '';
        const desaClean = r.desa?.trim() || defaultDesa || '';
        return {
          rowId: makeBatchRowId(),
          selected: false,
          includeSkdr: Boolean(r.isSkdrSuspect && r.penyakitSkdr),
          nama: r.nama || '',
          jk,
          umurTahun: r.umurTahun > 0 ? String(Math.round(r.umurTahun)) : '',
          umurBulan: r.umurBulan > 0 ? String(Math.round(r.umurBulan)) : '',
          penyakit: r.penyakitSkdr || '',
          desa: desaClean,
          keluhan: r.keluhan || r.diagnosa || '',
          tglPeriksa: rowIso,
          catatan: r.catatan || '',
        };
      });

      if (newRows.length === 0) {
        setScanError('Tidak ada baris pasien yang terbaca dari foto. Coba foto lebih dekat, lurus, dan terang.');
        return;
      }

      setRows(newRows);
      const totalBaris = Math.max(extracted.totalBarisTerbaca || 0, newRows.length);
      setTotalKunjunganInput(String(totalBaris));
      const skdrCount = newRows.filter((r) => r.includeSkdr).length;
      setScanSummary({
        totalBaris,
        skdrCount,
        catatanUmum: extracted.catatanUmum || '',
        tanggalTerdeteksi: extracted.tanggalTerdeteksi || '',
      });
      onNotify(
        `Berhasil membaca ${newRows.length} baris dari foto (${skdrCount} terdeteksi SKDR). Silakan cek dulu lalu klik Simpan.`,
        'ok',
      );
    } catch (err) {
      setScanError(
        err instanceof Error ? err.message : 'Gagal membaca foto buku kunjungan. Coba ulang beberapa saat lagi.',
      );
    } finally {
      setScanningPhoto(false);
    }
  }

  function updateRow(rowId: string, patch: Partial<BatchEntryRow>) {
    setRows((prev) => prev.map((r) => (r.rowId === rowId ? { ...r, ...patch } : r)));
  }

  function addRows(count: number) {
    setRows((prev) => [
      ...prev,
      ...Array.from({ length: count }, () => makeEmptyBatchRow(defaultIsoDate, defaultDesa)),
    ]);
  }

  function removeRow(rowId: string) {
    setRows((prev) => (prev.length <= 1 ? [makeEmptyBatchRow(defaultIsoDate, defaultDesa)] : prev.filter((r) => r.rowId !== rowId)));
  }

  function selectRange() {
    const start = Math.max(1, Math.round(Number(rangeFrom) || 1));
    const end = Math.max(start, Math.round(Number(rangeTo) || start));
    setRows((prev) =>
      prev.map((r, i) => ({
        ...r,
        selected: i + 1 >= start && i + 1 <= end,
      })),
    );
  }

  const selectedCount = useMemo(() => rows.filter((r) => r.selected).length, [rows]);
  const skdrCheckedCount = useMemo(
    () => rows.filter((r) => r.includeSkdr && r.nama.trim() && r.penyakit.trim()).length,
    [rows],
  );

  function applyBulkToSelected(patch: Partial<BatchEntryRow>, autoCheckSkdr = false) {
    if (selectedCount === 0) {
      onNotify('Centang baris dulu (atau pakai tombol Pilih Rentang No. 1 s.d. 4).', 'info');
      return;
    }
    setRows((prev) =>
      prev.map((r) => {
        if (!r.selected) return r;
        return {
          ...r,
          ...patch,
          ...(autoCheckSkdr ? { includeSkdr: true } : {}),
        };
      }),
    );
  }

  function applyDefaultDateToAll() {
    setRows((prev) => prev.map((r) => ({ ...r, tglPeriksa: defaultIsoDate })));
    onNotify(`Tanggal ${isoDateToDmy(defaultIsoDate)} diterapkan ke semua baris.`);
  }

  function handlePasteExcel() {
    const parsed = parsePastedRowsToBatch(pasteText, defaultIsoDate, defaultDesa);
    if (parsed.length === 0) {
      onNotify('Tempel dulu minimal 1 baris teks dari Excel atau WhatsApp.', 'info');
      return;
    }
    const nonEmptyExisting = rows.filter((r) => r.nama.trim() || r.penyakit.trim());
    setRows([...nonEmptyExisting, ...parsed]);
    setPasteText('');
    setShowPasteBox(false);
    onNotify(`${parsed.length} baris ditambahkan dari tempelan Excel.`);
  }

  // Navigasi ala Excel: tekan Enter / Panah Atas-Bawah pindah lurus ke kolom yang sama di baris bawah/atas
  function handleGridKeyDown(
    e: React.KeyboardEvent<HTMLInputElement | HTMLSelectElement | HTMLButtonElement>,
    rowIndex: number,
    colIndex: number,
  ) {
    if (e.key === 'Enter') {
      e.preventDefault();
      const targetRow = rowIndex + 1;
      if (targetRow >= rows.length) {
        addRows(1);
        window.setTimeout(() => {
          const el = document.querySelector<HTMLElement>(
            `[data-grid-row="${targetRow}"][data-grid-col="${colIndex}"]`,
          );
          el?.focus();
        }, 30);
        return;
      }
      const el = document.querySelector<HTMLElement>(
        `[data-grid-row="${targetRow}"][data-grid-col="${colIndex}"]`,
      );
      el?.focus();
    } else if (e.key === 'ArrowDown' && e.currentTarget.tagName === 'INPUT') {
      const el = document.querySelector<HTMLElement>(
        `[data-grid-row="${rowIndex + 1}"][data-grid-col="${colIndex}"]`,
      );
      if (el) {
        e.preventDefault();
        el.focus();
      }
    } else if (e.key === 'ArrowUp' && e.currentTarget.tagName === 'INPUT') {
      const el = document.querySelector<HTMLElement>(
        `[data-grid-row="${rowIndex - 1}"][data-grid-col="${colIndex}"]`,
      );
      if (el) {
        e.preventDefault();
        el.focus();
      }
    }
  }

  async function handleSaveAll() {
    const faskes = namaFaskes.trim();
    if (!faskes) {
      onNotify('Isi dulu Nama Faskes / PMB di bagian atas (misal: PMB Bd. Siti).', 'err');
      return;
    }

    const casesToSave = buildSkdrCasesFromBatchRows({
      uid,
      rows,
      namaFaskes: faskes,
      defaultIsoDate,
      sourceLabel: `Input Cepat ${faskes}`,
    });

    const totalVisitNum = Math.max(0, Math.round(Number(totalKunjunganInput) || 0));
    const w2Visit = buildErmVisitSummaryForFaskes(
      faskes,
      isoDateToDmy(defaultIsoDate),
      totalVisitNum,
    );

    if (casesToSave.length === 0 && !w2Visit) {
      onNotify(
        'Belum ada baris SKDR yang lengkap (Nama + Penyakit + centang SKDR) ataupun Total Kunjungan (X).',
        'err',
      );
      return;
    }

    rememberFaskes(faskes);
    const res = await onSaveBatch(casesToSave, `Input Cepat ${faskes}`, w2Visit);
    if (res.ok) {
      setLastSavedIds(casesToSave);
      setRows(Array.from({ length: 5 }, () => makeEmptyBatchRow(defaultIsoDate, defaultDesa)));
      setTotalKunjunganInput('');
      setPhotoBlob(null);
      setPhotoPreview('');
      setScanSummary(null);
    }
  }

  async function copyText(text: string, kind: 'link' | 'wa') {
    try {
      await navigator.clipboard.writeText(text);
      if (kind === 'link') {
        setCopiedLink(true);
        window.setTimeout(() => setCopiedLink(false), 2000);
        onNotify('Tautan publik /pmb berhasil disalin.');
      } else {
        setCopiedWa(true);
        window.setTimeout(() => setCopiedWa(false), 2000);
        onNotify('Pesan broadcast WA untuk grup Bidan/PMB siap ditempel.');
      }
    } catch {
      onNotify('Browser membatasi salin otomatis. Silakan salin tautan secara manual.', 'err');
    }
  }

  const pmbBaruCount = pmbReports.filter((r) => r.status === 'baru').length;

  return (
    <div className="space-y-5">
      {/* Sub Tabs */}
      <div className="flex flex-wrap gap-2 bg-slate-200/70 p-1 rounded-lg w-fit">
        <button
          type="button"
          onClick={() => setSubTab('input')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-md transition-colors ${
            subTab === 'input'
              ? 'bg-white text-[#0f4c5c] shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <FileSpreadsheet className="w-4 h-4" />
          <span>Tabel Cepat &amp; Foto Buku (AI)</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('inbox')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-md transition-colors ${
            subTab === 'inbox'
              ? 'bg-white text-[#0f4c5c] shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <MessageSquareShare className="w-4 h-4" />
          <span>Laporan Masuk /pmb</span>
          {pmbBaruCount > 0 && (
            <span className="ml-1 px-1.5 py-0.5 text-[10px] font-mono font-bold rounded-full bg-[#b45309] text-white">
              {pmbBaruCount}
            </span>
          )}
        </button>
      </div>

      {subTab === 'input' ? (
        <div className="space-y-4">
          {/* Post-save shortcut to EBS */}
          {lastSavedIds.length > 0 && (
            <div className="bg-[#f0fdf4] border border-[#bbf7d0] rounded-lg px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 text-sm text-[#15803d]">
              <span>
                <strong>{lastSavedIds.length} kasus</strong> baru berhasil tersimpan dengan label
                faskes <strong>{lastSavedIds[0]?.namaFaskes}</strong>.
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onCreateEbsFromSavedBatch(
                      lastSavedIds.map((c) => ({ ...c, ebsStatus: 'belum' })),
                    );
                    setLastSavedIds([]);
                  }}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-[#15803d] rounded-md hover:bg-[#166534]"
                >
                  Langsung Buat Formulir EBS
                </button>
                <button
                  type="button"
                  onClick={() => setLastSavedIds([])}
                  className="px-2 py-1.5 text-xs text-[#15803d] hover:underline"
                >
                  Tutup
                </button>
              </div>
            </div>
          )}

          {/* Shared Batch Header */}
          <section className="bg-white border border-slate-200 rounded-lg p-4 sm:p-5">
            <h2 className="text-sm font-bold text-slate-900 mb-3">
              1. Info Bersama (Berlaku untuk Semua Baris)
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div>
                <label
                  htmlFor="batch-faskes"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Nama Faskes / PMB <span className="text-[#b91c1c]">*</span>
                </label>
                <input
                  id="batch-faskes"
                  type="text"
                  list="pmb-faskes-datalist"
                  value={namaFaskes}
                  onChange={(e) => setNamaFaskes(e.target.value)}
                  placeholder="Contoh: PMB Bd. Siti Aminah"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                />
                <datalist id="pmb-faskes-datalist">
                  {allFaskesSuggestions.map((name) => (
                    <option key={name} value={name} />
                  ))}
                </datalist>
              </div>

              <div>
                <label
                  htmlFor="batch-date"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Tanggal Kunjungan Default
                </label>
                <div className="flex gap-1.5">
                  <input
                    id="batch-date"
                    type="date"
                    value={defaultIsoDate}
                    onChange={(e) => setDefaultIsoDate(e.target.value)}
                    className="flex-1 min-w-0 px-2.5 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                  />
                  <button
                    type="button"
                    onClick={applyDefaultDateToAll}
                    title="Terapkan tanggal ini ke seluruh baris"
                    className="px-2.5 py-2 text-xs font-medium text-[#0f4c5c] bg-[#eef5f7] border border-[#cbdce1] rounded-md hover:bg-[#dcecef] shrink-0"
                  >
                    Semua
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="batch-desa"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Desa Default (opsional)
                </label>
                <SearchSelect
                  id="batch-desa"
                  value={defaultDesa}
                  onChange={(e) => setDefaultDesa(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                >
                  <option value="">-- Bebas --</option>
                  {desaOptions.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </SearchSelect>
              </div>

              <div>
                <label
                  htmlFor="batch-total-x"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Total Kunjungan Hari Ini (X)
                </label>
                <input
                  id="batch-total-x"
                  type="number"
                  min={0}
                  max={500}
                  value={totalKunjunganInput}
                  onChange={(e) => setTotalKunjunganInput(e.target.value)}
                  placeholder="Mis: 10 (sinkron W2)"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                />
              </div>
            </div>
          </section>

          {/* AI Photo Reader Card */}
          <section className="bg-white border border-[#cbdce1] rounded-lg p-4 sm:p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-[#0f4c5c] flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4" />
                  <span>2. Scan Foto Buku Kunjungan Jadi Tabel Otomatis (AI)</span>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                  Pilih foto dari WA, potret langsung, atau tekan <strong>Ctrl+V</strong> untuk
                  menempel screenshot. Foto hanya diproses sementara &amp;{' '}
                  <strong>tidak disimpan di server/database</strong>.
                </p>
              </div>

              <div className="flex flex-wrap gap-2 shrink-0">
                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) attachPhoto(f);
                    e.target.value = '';
                  }}
                />
                <input
                  ref={cameraInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) attachPhoto(f);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => photoInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#0f4c5c] bg-[#eef5f7] border border-[#cbdce1] rounded-md hover:bg-[#dcecef]"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Pilih Foto</span>
                </button>
                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>Kamera</span>
                </button>
              </div>
            </div>

            {photoPreview && (
              <div className="flex flex-col sm:flex-row gap-3 items-start bg-slate-50 border border-slate-200 rounded-lg p-3">
                <img
                  src={photoPreview}
                  alt="Pratinjau foto buku kunjungan"
                  className="w-full sm:w-44 h-32 object-cover rounded-md border border-slate-200 bg-white shrink-0"
                />
                <div className="flex-1 space-y-2 min-w-0">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
                    <ImageIcon className="w-3.5 h-3.5 text-[#0f4c5c]" />
                    <span>Foto siap dibaca AI menjadi baris tabel di bawah.</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={scanningPhoto}
                      onClick={handleScanPhoto}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0f4c5c] rounded-md hover:bg-[#0a3642] disabled:opacity-60"
                    >
                      {scanningPhoto ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Membaca foto buku...</span>
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>Baca Foto Jadi Tabel (AI)</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={scanningPhoto}
                      onClick={() => {
                        setPhotoBlob(null);
                        setPhotoPreview('');
                        setScanSummary(null);
                        setScanError('');
                      }}
                      className="inline-flex items-center gap-1 px-3 py-2 text-xs text-slate-600 hover:text-[#b91c1c]"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Buang Foto</span>
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Hasil bacaan otomatis selalu masuk ke tabel pratinjau dulu agar Anda bisa koreksi
                    ejaan nama / umur tulisan tangan sebelum disimpan.
                  </p>
                </div>
              </div>
            )}

            {scanSummary && (
              <div className="px-3.5 py-2.5 text-xs bg-[#ecfdf5] border border-[#a7f3d0] text-[#065f46] rounded-md">
                <strong>Selesai dibaca:</strong> {scanSummary.totalBaris} baris kunjungan (
                <strong>{scanSummary.skdrCount}</strong> otomatis tercentang SKDR).
                {scanSummary.tanggalTerdeteksi && (
                  <span> Tanggal header: {scanSummary.tanggalTerdeteksi}.</span>
                )}
                {scanSummary.catatanUmum && (
                  <span className="block mt-1 text-[#047857]">
                    Catatan AI: {scanSummary.catatanUmum}
                  </span>
                )}
              </div>
            )}

            {scanError && (
              <div className="px-3.5 py-2.5 text-xs bg-[#fef2f2] border border-[#fecaca] text-[#b91c1c] rounded-md flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{scanError}</span>
              </div>
            )}
          </section>

          {/* Excel-like Toolbar & Fill-Down */}
          <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="p-3.5 sm:p-4 border-b border-slate-200 space-y-3">
              <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    3. Tabel Input Cepat (Ala Excel)
                  </h2>
                  <p className="text-xs text-slate-500">
                    Tekan <strong>Enter</strong> untuk turun lurus di kolom yang sama (tulis semua
                    nama → JK → usia → isi massal penyakit!).
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setShowPasteBox((v) => !v)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#0f4c5c] bg-[#eef5f7] border border-[#cbdce1] rounded-md hover:bg-[#dcecef]"
                  >
                    <ClipboardPaste className="w-3.5 h-3.5" />
                    <span>Tempel dari Excel</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => addRows(1)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>+1 Baris</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => addRows(5)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>+5 Baris</span>
                  </button>
                </div>
              </div>

              {showPasteBox && (
                <div className="p-3 rounded-md bg-slate-50 border border-slate-200 space-y-2">
                  <div className="text-xs font-medium text-slate-700">
                    Salin baris dari Excel / Google Sheets lalu tempel di sini (urutan kolom:{' '}
                    <code>Nama | JK | Usia | Penyakit | Desa | Keluhan</code>):
                  </div>
                  <textarea
                    rows={4}
                    value={pasteText}
                    onChange={(e) => setPasteText(e.target.value)}
                    placeholder={'An. Budi\tL\t5 th\tISPA\tCimaragas\tBatuk pilek 2 hari\nNy. Ani\tP\t32\tISPA\tBeber\tPilek'}
                    className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={handlePasteExcel}
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-[#0f4c5c] rounded-md"
                    >
                      Masukkan ke Tabel
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowPasteBox(false)}
                      className="px-3 py-1.5 text-xs text-slate-600 hover:underline"
                    >
                      Tutup
                    </button>
                  </div>
                </div>
              )}

              {/* Range Selector & Fill-Down Bar */}
              <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-md bg-[#eef5f7]/70 border border-[#cbdce1]/70 text-xs">
                <span className="font-semibold text-[#0f4c5c]">Pilih Rentang:</span>
                <span className="text-slate-600">No.</span>
                <input
                  type="number"
                  min={1}
                  max={rows.length}
                  value={rangeFrom}
                  onChange={(e) => setRangeFrom(e.target.value)}
                  className="w-12 px-1.5 py-1 text-center font-mono bg-white border border-slate-300 rounded"
                />
                <span className="text-slate-600">s.d.</span>
                <input
                  type="number"
                  min={1}
                  max={rows.length}
                  value={rangeTo}
                  onChange={(e) => setRangeTo(e.target.value)}
                  className="w-12 px-1.5 py-1 text-center font-mono bg-white border border-slate-300 rounded"
                />
                <button
                  type="button"
                  onClick={selectRange}
                  className="px-2.5 py-1 font-medium text-white bg-[#0f4c5c] rounded hover:bg-[#0a3642]"
                >
                  Pilih
                </button>
                <button
                  type="button"
                  onClick={() => setRows((prev) => prev.map((r) => ({ ...r, selected: true })))}
                  className="px-2 py-1 text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50"
                >
                  Semua
                </button>
                {selectedCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setRows((prev) => prev.map((r) => ({ ...r, selected: false })))}
                    className="px-2 py-1 text-slate-600 hover:underline"
                  >
                    Batal ({selectedCount})
                  </button>
                )}

                <div className="w-full border-t border-[#cbdce1]/60 pt-2 mt-0.5 flex flex-wrap items-center gap-1.5">
                  <span className="font-semibold text-slate-700 mr-1">
                    Isi massal ({selectedCount} baris terpilih):
                  </span>
                  {QUICK_CHIP_DISEASES.map((name) => (
                    <button
                      key={name}
                      type="button"
                      onClick={() => applyBulkToSelected({ penyakit: name }, true)}
                      className="px-2 py-1 text-[11px] font-medium bg-white text-[#0f4c5c] border border-[#0f4c5c]/30 rounded hover:bg-[#0f4c5c] hover:text-white transition-colors"
                    >
                      {name}
                    </button>
                  ))}
                  <SearchSelect
                    aria-label="Isi massal jenis kelamin"
                    defaultValue=""
                    resetAfterSelect
                    onChange={(e) => {
                      const val = e.target.value as 'L' | 'P' | '';
                      if (val) applyBulkToSelected({ jk: val });
                    }}
                    className="px-2 py-1 text-[11px] bg-white border border-slate-300 rounded min-w-[78px]"
                  >
                    <option value="">JK...</option>
                    <option value="L">Laki-laki (L)</option>
                    <option value="P">Perempuan (P)</option>
                  </SearchSelect>
                  <SearchSelect
                    aria-label="Isi massal desa"
                    defaultValue=""
                    resetAfterSelect
                    onChange={(e) => {
                      if (e.target.value) applyBulkToSelected({ desa: e.target.value });
                    }}
                    className="px-2 py-1 text-[11px] bg-white border border-slate-300 rounded min-w-[92px]"
                  >
                    <option value="">Desa...</option>
                    {desaOptions.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </SearchSelect>
                </div>
              </div>
            </div>

            {/* Spreadsheet Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse min-w-[960px]">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="py-2 px-2 w-8 text-center">Pilih</th>
                    <th className="py-2 px-2 w-10 text-center">SKDR</th>
                    <th className="py-2 px-1 w-8 text-center">No</th>
                    <th className="py-2 px-2 text-left min-w-[170px]">Nama Pasien</th>
                    <th className="py-2 px-1 w-16 text-center">JK</th>
                    <th className="py-2 px-1 w-14 text-center">Thn</th>
                    <th className="py-2 px-1 w-14 text-center">Bln</th>
                    <th className="py-2 px-2 text-left min-w-[155px]">Penyakit SKDR</th>
                    <th className="py-2 px-2 text-left min-w-[125px]">Desa</th>
                    <th className="py-2 px-2 text-left min-w-[165px]">Keluhan Singkat</th>
                    <th className="py-2 px-2 text-left w-32">Tanggal</th>
                    <th className="py-2 px-2 w-9" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map((r, rowIdx) => (
                    <tr
                      key={r.rowId}
                      className={`${
                        r.selected
                          ? 'bg-[#eef5f7]/80'
                          : r.includeSkdr
                            ? 'bg-white'
                            : 'bg-slate-50/50 text-slate-500'
                      }`}
                    >
                      <td className="py-1.5 px-2 text-center">
                        <input
                          type="checkbox"
                          checked={r.selected}
                          aria-label={`Pilih baris ${rowIdx + 1}`}
                          onChange={(e) => updateRow(r.rowId, { selected: e.target.checked })}
                          className="accent-[#0f4c5c] w-3.5 h-3.5"
                        />
                      </td>
                      <td className="py-1.5 px-2 text-center">
                        <input
                          type="checkbox"
                          checked={r.includeSkdr}
                          title="Centang jika baris ini disimpan sebagai kasus SKDR"
                          aria-label={`Masukkan baris ${rowIdx + 1} ke SKDR`}
                          onChange={(e) => updateRow(r.rowId, { includeSkdr: e.target.checked })}
                          className="accent-[#15803d] w-3.5 h-3.5"
                        />
                      </td>
                      <td className="py-1.5 px-1 text-center font-mono text-slate-400">
                        {rowIdx + 1}
                      </td>
                      <td className="py-1 px-1.5">
                        <input
                          type="text"
                          data-grid-row={rowIdx}
                          data-grid-col={0}
                          value={r.nama}
                          onChange={(e) => updateRow(r.rowId, { nama: e.target.value })}
                          onKeyDown={(e) => handleGridKeyDown(e, rowIdx, 0)}
                          placeholder="Nama / inisial"
                          className="w-full px-2 py-1.5 text-xs text-slate-900 bg-white border border-slate-200 rounded focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                        />
                      </td>
                      <td className="py-1 px-1">
                        <SearchSelect
                          data-grid-row={rowIdx}
                          data-grid-col={1}
                          value={r.jk}
                          onChange={(e) =>
                            updateRow(r.rowId, { jk: e.target.value as 'L' | 'P' | '' })
                          }
                          onKeyDown={(e) => handleGridKeyDown(e, rowIdx, 1)}
                          className="w-full px-1 py-1.5 text-xs text-slate-900 bg-white border border-slate-200 rounded focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                        >
                          <option value="">-</option>
                          <option value="L">L</option>
                          <option value="P">P</option>
                        </SearchSelect>
                      </td>
                      <td className="py-1 px-1">
                        <input
                          type="number"
                          min={0}
                          max={150}
                          data-grid-row={rowIdx}
                          data-grid-col={2}
                          value={r.umurTahun}
                          onChange={(e) => updateRow(r.rowId, { umurTahun: e.target.value })}
                          onKeyDown={(e) => handleGridKeyDown(e, rowIdx, 2)}
                          placeholder="0"
                          className="w-full px-1.5 py-1.5 text-xs text-center font-mono text-slate-900 bg-white border border-slate-200 rounded focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                        />
                      </td>
                      <td className="py-1 px-1">
                        <input
                          type="number"
                          min={0}
                          max={11}
                          data-grid-row={rowIdx}
                          data-grid-col={3}
                          value={r.umurBulan}
                          onChange={(e) => updateRow(r.rowId, { umurBulan: e.target.value })}
                          onKeyDown={(e) => handleGridKeyDown(e, rowIdx, 3)}
                          placeholder="0"
                          className="w-full px-1.5 py-1.5 text-xs text-center font-mono text-slate-900 bg-white border border-slate-200 rounded focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                        />
                      </td>
                      <td className="py-1 px-1.5">
                        <SearchSelect
                          data-grid-row={rowIdx}
                          data-grid-col={4}
                          value={r.penyakit}
                          onChange={(e) =>
                            updateRow(r.rowId, {
                              penyakit: e.target.value,
                              includeSkdr: Boolean(e.target.value),
                            })
                          }
                          onKeyDown={(e) => handleGridKeyDown(e, rowIdx, 4)}
                          className="w-full px-1.5 py-1.5 text-xs text-slate-900 bg-white border border-slate-200 rounded focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                        >
                          <option value="">-- Non-SKDR --</option>
                          {PMB_QUICK_DISEASE_NAMES.map((name) => (
                            <option key={name} value={name}>
                              {name}
                            </option>
                          ))}
                        </SearchSelect>
                      </td>
                      <td className="py-1 px-1.5">
                        <input
                          type="text"
                          list="pmb-desa-datalist"
                          data-grid-row={rowIdx}
                          data-grid-col={5}
                          value={r.desa}
                          onChange={(e) => updateRow(r.rowId, { desa: e.target.value })}
                          onKeyDown={(e) => handleGridKeyDown(e, rowIdx, 5)}
                          placeholder="Desa"
                          className="w-full px-2 py-1.5 text-xs text-slate-900 bg-white border border-slate-200 rounded focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                        />
                      </td>
                      <td className="py-1 px-1.5">
                        <input
                          type="text"
                          data-grid-row={rowIdx}
                          data-grid-col={6}
                          value={r.keluhan}
                          onChange={(e) => updateRow(r.rowId, { keluhan: e.target.value })}
                          onKeyDown={(e) => handleGridKeyDown(e, rowIdx, 6)}
                          placeholder={r.catatan || 'Keluhan singkat'}
                          className="w-full px-2 py-1.5 text-xs text-slate-900 bg-white border border-slate-200 rounded focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                        />
                      </td>
                      <td className="py-1 px-1.5">
                        <input
                          type="date"
                          data-grid-row={rowIdx}
                          data-grid-col={7}
                          value={r.tglPeriksa}
                          onChange={(e) => updateRow(r.rowId, { tglPeriksa: e.target.value })}
                          onKeyDown={(e) => handleGridKeyDown(e, rowIdx, 7)}
                          className="w-full px-1.5 py-1.5 text-[11px] text-slate-900 bg-white border border-slate-200 rounded focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                        />
                      </td>
                      <td className="py-1 px-1 text-center">
                        <button
                          type="button"
                          onClick={() => removeRow(r.rowId)}
                          aria-label={`Hapus baris ${rowIdx + 1}`}
                          className="p-1 text-slate-400 hover:text-[#b91c1c]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <datalist id="pmb-desa-datalist">
                {desaOptions.map((d) => (
                  <option key={d} value={d} />
                ))}
              </datalist>
            </div>

            {/* Footer Save Bar */}
            <div className="p-3.5 sm:p-4 border-t border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="text-xs text-slate-600">
                Siap simpan: <strong className="text-slate-900 font-mono">{skdrCheckedCount}</strong>{' '}
                kasus SKDR (centang hijau + Nama + Penyakit)
                {Number(totalKunjunganInput) > 0 && (
                  <span>
                    {' '}
                    · Total Kunjungan W2 (X):{' '}
                    <strong className="text-[#0f4c5c] font-mono">{totalKunjunganInput}</strong>
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setRows(Array.from({ length: 5 }, () => makeEmptyBatchRow(defaultIsoDate, defaultDesa)))
                  }
                  className="px-3 py-2 text-xs font-medium text-slate-600 bg-white border border-slate-300 rounded-md hover:bg-slate-100"
                >
                  Kosongkan Tabel
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSaveAll}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0f4c5c] rounded-md hover:bg-[#0a3642] disabled:opacity-60"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{saving ? 'Menyimpan...' : 'Simpan ke Kasus SKDR & W2'}</span>
                </button>
              </div>
            </div>
          </section>
        </div>
      ) : (
        /* SubTab 2: Inbox Laporan Tap-Tap /pmb */
        <div className="space-y-4">
          <section className="bg-white border border-slate-200 rounded-lg p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-slate-900">
                Tautan Publik Tap-Tap untuk Bidan Desa / PMB
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                Kirim ke grup WA Bidan Desa / PMB. Cukup tap + / − kurang dari 1 menit tanpa login,
                dan nama PMB tersimpan otomatis di HP masing-masing.
              </p>
              <div className="mt-2 inline-flex items-center gap-2 px-3 py-1.5 rounded-md bg-[#eef5f7] border border-[#cbdce1] text-xs font-mono text-[#0f4c5c] max-w-full overflow-x-auto">
                <span className="truncate">{pmbUrl}</span>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 shrink-0">
              <button
                type="button"
                onClick={() => copyText(pmbUrl, 'link')}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#0f4c5c] bg-white border border-[#0f4c5c]/40 rounded-md hover:bg-[#eef5f7]"
              >
                {copiedLink ? <Check className="w-3.5 h-3.5" /> : <ClipboardCopy className="w-3.5 h-3.5" />}
                <span>{copiedLink ? 'Tersalin' : 'Salin Link'}</span>
              </button>
              <button
                type="button"
                onClick={() => copyText(makePmbBroadcastText(pmbUrl), 'wa')}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-[#0f4c5c] rounded-md hover:bg-[#0a3642]"
              >
                {copiedWa ? <Check className="w-3.5 h-3.5" /> : <MessageSquareShare className="w-3.5 h-3.5" />}
                <span>{copiedWa ? 'Pesan WA Disalin' : 'Salin Pesan WA'}</span>
              </button>
              <a
                href="/pmb"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Buka /pmb</span>
              </a>
            </div>
          </section>

          {pmbReports.length === 0 ? (
            <section className="bg-white border border-slate-200 rounded-lg p-10 text-center">
              <p className="text-sm font-medium text-slate-700">
                Belum ada laporan tap-tap masuk dari PMB / Bidan Desa.
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Salin tautan /pmb atau pesan WhatsApp di atas untuk disebarkan ke bidan.
              </p>
            </section>
          ) : (
            <div className="space-y-3">
              {pmbReports.map((r) => {
                const countEntries = Object.entries(r.counts || {}).filter(([, v]) => v > 0);
                const statusClass =
                  r.status === 'diterima'
                    ? 'bg-[#ecfdf5] text-[#047857] border-[#a7f3d0]'
                    : r.status === 'discarded'
                      ? 'bg-slate-100 text-slate-600 border-slate-200'
                      : 'bg-[#fffbeb] text-[#b45309] border-[#fde68a]';
                return (
                  <article
                    key={r.id}
                    className="bg-white border border-slate-200 rounded-lg p-4 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-mono font-semibold text-slate-500">
                          {r.tiketKode}
                        </span>
                        <span className="text-xs text-slate-400">·</span>
                        <span className="text-xs text-slate-500 tabular-nums">
                          {r.tanggalLaporan}
                        </span>
                        <span className={`px-2 py-0.5 text-[11px] font-medium rounded border ${statusClass}`}>
                          {PMB_STATUS_LABELS[r.status]}
                        </span>
                      </div>
                      <span className="text-xs font-mono font-semibold text-[#0f4c5c]">
                        Total Kunjungan (X): {r.totalKunjungan}
                      </span>
                    </div>

                    <div>
                      <h3 className="text-base font-bold text-slate-900">{r.namaPmb}</h3>
                      <div className="text-xs text-slate-500">
                        Desa {r.desa}
                        {r.kontakBidan ? ` · WA: ${r.kontakBidan}` : ''}
                      </div>
                    </div>

                    {countEntries.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {countEntries.map(([name, cnt]) => (
                          <span
                            key={name}
                            className="px-2 py-0.5 text-xs font-medium bg-[#eef5f7] text-[#0f4c5c] border border-[#cbdce1] rounded"
                          >
                            {name}: <strong>{cnt}</strong>
                          </span>
                        ))}
                      </div>
                    )}

                    {r.patients.length > 0 && (
                      <div className="text-xs bg-slate-50 border border-slate-200 rounded-md p-2.5 space-y-1">
                        <div className="font-semibold text-slate-700">
                          Daftar Pasien Singkat ({r.patients.length}):
                        </div>
                        {r.patients.map((p, idx) => (
                          <div key={`${r.id}-p-${idx}`} className="text-slate-600">
                            {idx + 1}. <strong>{p.nama || 'Tanpa nama'}</strong>
                            {p.jk ? `, ${p.jk}` : ''}
                            {p.umurTahun > 0 || p.umurBulan > 0
                              ? `, ${p.umurTahun > 0 ? `${p.umurTahun} th` : ''}${p.umurBulan > 0 ? ` ${p.umurBulan} bln` : ''}`
                              : ''}{' '}
                            — <span className="text-[#0f4c5c] font-medium">{p.penyakit}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {r.catatan && (
                      <p className="text-xs text-slate-700 bg-white border border-slate-200 rounded px-2.5 py-1.5">
                        <strong>Catatan:</strong> {r.catatan}
                      </p>
                    )}

                    <div className="pt-1.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap gap-2">
                        {r.status !== 'diterima' && (
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => onAcceptPmbReport(r)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0f4c5c] rounded-md hover:bg-[#0a3642] disabled:opacity-60"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Terima &amp; Sinkron ke W2 / SKDR</span>
                          </button>
                        )}
                        {r.status === 'baru' && (
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => onUpdatePmbStatus(r.id, { status: 'discarded' })}
                            className="px-3 py-1.5 text-xs text-slate-600 border border-slate-300 rounded-md hover:bg-slate-50"
                          >
                            Abaikan
                          </button>
                        )}
                      </div>

                      {confirmDeleteId === r.id ? (
                        <div className="inline-flex items-center gap-1.5">
                          <span className="text-xs text-[#b91c1c] font-medium">Hapus?</span>
                          <button
                            type="button"
                            disabled={saving}
                            onClick={async () => {
                              await onDeletePmbReport(r.id);
                              setConfirmDeleteId(null);
                            }}
                            className="px-2.5 py-1 text-xs font-semibold text-white bg-[#b91c1c] rounded"
                          >
                            Ya
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2.5 py-1 text-xs text-slate-600 bg-slate-100 rounded"
                          >
                            Batal
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(r.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-slate-500 hover:text-[#b91c1c]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Hapus</span>
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
