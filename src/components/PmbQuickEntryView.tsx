import {
  AlertTriangle,
  Building2,
  Camera,
  Check,
  ClipboardCopy,
  ClipboardPaste,
  Copy,
  Download,
  ExternalLink,
  FolderOpen,
  HardDrive,
  Image as ImageIcon,
  Loader2,
  MessageSquareShare,
  PanelLeft,
  Plus,
  Save,
  Sparkles,
  Trash2,
  Upload,
  UserPlus,
  X,
  Table2,
  LayoutList,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  makePmbBroadcastText,
  PMB_QUICK_DISEASE_NAMES,
  PMB_STATUS_LABELS,
} from '../data/pmbCatalog';
import {
  CIMARAGAS_VILLAGE_DIRECTORY,
  SBM_EXTRA_DESA_OPTIONS,
  SBM_RT_OPTIONS,
  SBM_RW_OPTIONS,
} from '../data/sbmCatalog';
import { extractVisitBookFromImage } from '../services/aiService';
import { uploadPhotoToDrive } from '../services/driveService';
import { checkPublicPmbDriveConfig } from '../services/pmbService';
import type {
  PmbFacilityDoc,
  PmbPhotoItem,
  PmbReportDoc,
  PmbStatus,
  SkdrCaseRecord,
  UnitProfile,
  W2ReportDoc,
} from '../types';
import {
  getAddressEntryKey,
  hasDusunRegistered,
  loadCustomDusunMappings,
  normalizeCustomDusuns,
  normalizeVillageKey,
  OFFICIAL_DESA_NAMES,
  resolveDesaFromDusunOrAlias,
  saveCustomDusunMappings,
  type CustomDusunMapping,
} from '../utils/addressNormalizer';
import { dmyToIsoDate, isoDateToDmy, parseDateToDmy } from '../utils/fileParser';
import { compressImageForVision } from '../utils/imageCompress';
import {
  buildErmVisitSummaryForFaskes,
  buildMonthlyIsoDate,
  buildSkdrCasesFromBatchRows,
  buildTemplateRowsFromPmbReport,
  buildWeeklyVisitSummariesFromDailyMap,
  countPmbReportTargetCases,
  formatSbmStyleAddress,
  getDaysInMonth,
  makeBatchRowId,
  makeEmptyBatchRow,
  MONTH_NAMES_ID,
  parsePastedRowsToBatch,
  type BatchEntryRow,
} from '../utils/pmbHelpers';
import type { ErmWeekVisitSummary } from '../utils/w2Report';
import {
  downloadSkdrTemplateExcel,
  filterCasesForSkdrTemplate,
} from '../utils/skdrTemplateExport';
import { DrivePhotoSidePanel } from './DrivePhotoSidePanel';
import { DrivePhotoViewerModal } from './DrivePhotoViewerModal';
import { PmbDriveGalleryPanel } from './PmbDriveGalleryPanel';
import { PmbManagerPanel } from './PmbManagerPanel';
import { PmbMonthlyGrid } from './PmbMonthlyGrid';
import { SearchableSelect } from './SearchableSelect';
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

type PmbSubTab = 'input' | 'inbox' | 'manager' | 'gallery';

interface ViewerState {
  photos: PmbPhotoItem[];
  initialIndex: number;
  title: string;
  sourceReport?: PmbReportDoc;
}

interface PmbQuickEntryViewProps {
  uid: string;
  cases: SkdrCaseRecord[];
  w2Reports?: W2ReportDoc[];
  profile?: UnitProfile;
  onSaveCustomDusuns?: (next: CustomDusunMapping[]) => Promise<void>;
  facilities: PmbFacilityDoc[];
  existingFaskesNames: string[];
  pmbReports: PmbReportDoc[];
  saving: boolean;
  driveToken: string | null;
  driveEmail: string | null;
  connectingDrive: boolean;
  onConnectDrive: () => Promise<void>;
  onDisconnectDrive: () => void;
  onFacilitiesChanged: (next: PmbFacilityDoc[]) => void;
  onSaveBatch: (
    casesToSave: Omit<SkdrCaseRecord, 'ebsStatus'>[],
    label: string,
    w2Visit?: ErmWeekVisitSummary | ErmWeekVisitSummary[] | null,
  ) => Promise<{ ok: boolean; error?: string }>;
  onCreateEbsFromSavedBatch: (casesToOpen: SkdrCaseRecord[]) => void;
  onAcceptPmbReport: (report: PmbReportDoc) => Promise<void>;
  onUpdatePmbStatus: (
    id: string,
    updates: { status: PmbStatus; catatanPetugas?: string; photos?: PmbPhotoItem[] },
  ) => Promise<void>;
  onDeletePmbReport: (id: string) => Promise<void>;
  onNotify: (text: string, kind?: 'ok' | 'err' | 'info') => void;
}

export function PmbQuickEntryView({
  uid,
  cases,
  w2Reports = [],
  profile,
  onSaveCustomDusuns,
  facilities,
  existingFaskesNames,
  pmbReports,
  saving,
  driveToken,
  driveEmail,
  connectingDrive,
  onConnectDrive,
  onDisconnectDrive,
  onFacilitiesChanged,
  onSaveBatch,
  onCreateEbsFromSavedBatch,
  onAcceptPmbReport,
  onUpdatePmbStatus,
  onDeletePmbReport,
  onNotify,
}: PmbQuickEntryViewProps) {
  const [subTab, setSubTab] = useState<PmbSubTab>('input');
  const [driveWebhookReady, setDriveWebhookReady] = useState<boolean | null>(null);
  const [galleryFacilityId, setGalleryFacilityId] = useState('');
  const [viewer, setViewer] = useState<ViewerState | null>(null);
  const [activePmbSource, setActivePmbSource] = useState<PmbReportDoc | null>(null);
  const [showSidePhoto, setShowSidePhoto] = useState(false);

  const todayObj = useMemo(() => new Date(), []);
  const todayIso = useMemo(() => todayObj.toISOString().slice(0, 10), [todayObj]);
  const [entryMode, setEntryMode] = useState<'monthly' | 'card'>('monthly');
  const [selectedMonth, setSelectedMonth] = useState<number>(() => todayObj.getMonth());
  const [selectedYear, setSelectedYear] = useState<number>(() => todayObj.getFullYear());
  const [customDusunMap, setCustomDusunMap] = useState<CustomDusunMapping[]>(() =>
    normalizeCustomDusuns([
      ...(profile?.customDusuns || []),
      ...loadCustomDusunMappings(),
    ]),
  );

  // Sinkronkan Master Alamat dari akun cloud bila berubah/selesai dimuat
  useEffect(() => {
    const cloudList = normalizeCustomDusuns(profile?.customDusuns || []);
    const localList = loadCustomDusunMappings();
    const merged = normalizeCustomDusuns([...cloudList, ...localList]);
    setCustomDusunMap((prev) => {
      const same =
        prev.length === merged.length &&
        prev.every(
          (p, i) =>
            getAddressEntryKey(p) === getAddressEntryKey(merged[i]) &&
            (p.catatan || '') === (merged[i].catatan || '') &&
            (p.kecamatan || '') === (merged[i].kecamatan || '') &&
            (p.kabKota || '') === (merged[i].kabKota || '') &&
            (p.provinsi || '') === (merged[i].provinsi || ''),
        );
      return same ? prev : merged;
    });
  }, [profile?.customDusuns]);

  const [namaFaskes, setNamaFaskes] = useState('');
  const [defaultIsoDate, setDefaultIsoDate] = useState(todayIso);
  const [defaultPenyakit, setDefaultPenyakit] = useState('ISPA');
  const [defaultDesa, setDefaultDesa] = useState('');
  const [totalKunjunganInput, setTotalKunjunganInput] = useState('');
  const [dailyVisitsInput, setDailyVisitsInput] = useState<Record<string, string>>({});
  const [faskesHistory, setFaskesHistory] = useState<string[]>([]);

  const monthPrefix = `${selectedYear}-${String(selectedMonth + 1).padStart(2, '0')}-`;
  const registeredPmbNameSet = useMemo(
    () => new Set(facilities.map((f) => f.namaPmb.trim().toLowerCase()).filter(Boolean)),
    [facilities],
  );
  const pmbPicByName = useMemo(() => {
    const map: Record<string, string> = {};
    for (const c of profile?.faskesContacts || []) {
      const k = (c.namaFaskes || '').trim().toLowerCase();
      if (k && (c.namaKontak || '').trim()) map[k] = c.namaKontak.trim();
    }
    for (const f of facilities) {
      const k = (f.namaPmb || '').trim().toLowerCase();
      if (k && (f.namaBidan || '').trim()) map[k] = f.namaBidan.trim();
    }
    return map;
  }, [facilities, profile?.faskesContacts]);
  const activeFaskesFilter = namaFaskes.trim();
  const monthPmbTemplateCases = useMemo(
    () =>
      filterCasesForSkdrTemplate({
        cases,
        year: selectedYear,
        monthIndex0: selectedMonth,
        onlyPmb: true,
        faskesFilter: activeFaskesFilter || '__all__',
        registeredPmbNames: registeredPmbNameSet,
      }),
    [cases, selectedYear, selectedMonth, activeFaskesFilter, registeredPmbNameSet],
  );
  const savedMonthDailyMap = useMemo(() => {
    const out: Record<string, number> = {};
    const targetFaskes = namaFaskes.trim().toLowerCase();
    if (!targetFaskes) return out;
    for (const r of w2Reports) {
      if ((r.namaFaskes || '').trim().toLowerCase() !== targetFaskes) continue;
      for (const [iso, count] of Object.entries(r.dailyVisits || {})) {
        if (!iso.startsWith(monthPrefix)) continue;
        out[iso] = Math.max(0, Math.round(Number(count) || 0));
      }
    }
    return out;
  }, [w2Reports, namaFaskes, monthPrefix]);

  useEffect(() => {
    const next: Record<string, string> = {};
    for (const [iso, count] of Object.entries(savedMonthDailyMap)) {
      if (count > 0) next[iso] = String(count);
    }
    setDailyVisitsInput(next);
  }, [savedMonthDailyMap]);

  const [rows, setRows] = useState<BatchEntryRow[]>(() => [
    makeEmptyBatchRow(
      buildMonthlyIsoDate(todayObj.getFullYear(), todayObj.getMonth(), todayObj.getDate()),
      '',
      'ISPA',
    ),
  ]);

  // Pastikan seluruh baris di mode Tabel Bulanan selalu berada di Bulan & Tahun yang sedang dipilih
  // agar nomor minggu epidemiologi (W1–W53) tidak pernah meleset antara baris lama dan baris baru.
  useEffect(() => {
    if (entryMode !== 'monthly') return;
    setRows((prev) => {
      let changed = false;
      const next = prev.map((r) => {
        if (r.tglPeriksa && r.tglPeriksa.startsWith(monthPrefix)) return r;
        const m = String(r.tglPeriksa || '').match(/^\d{4}-\d{2}-(\d{2})$/);
        const day = m ? Number(m[1]) || 1 : 1;
        const syncedIso = buildMonthlyIsoDate(selectedYear, selectedMonth, day);
        if (syncedIso !== r.tglPeriksa) changed = true;
        return syncedIso === r.tglPeriksa ? r : { ...r, tglPeriksa: syncedIso };
      });
      return changed ? next : prev;
    });
  }, [entryMode, selectedYear, selectedMonth, monthPrefix]);
  const [pendingFocusRowId, setPendingFocusRowId] = useState<string | null>(null);
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [lastSavedIds, setLastSavedIds] = useState<Omit<SkdrCaseRecord, 'ebsStatus'>[]>([]);

  // Vision OCR + Drive archive state
  const photoInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const [photoPreview, setPhotoPreview] = useState('');
  const [photoBlob, setPhotoBlob] = useState<Blob | null>(null);
  const [scanningPhoto, setScanningPhoto] = useState(false);
  const [uploadingToDrive, setUploadingToDrive] = useState(false);
  const [uploadedDrivePhoto, setUploadedDrivePhoto] = useState<PmbPhotoItem | null>(null);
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
  const [inboxUploadReportId, setInboxUploadReportId] = useState<string | null>(null);
  const inboxPhotoRef = useRef<HTMLInputElement>(null);
  const [inboxUploadingId, setInboxUploadingId] = useState<string | null>(null);

  const pmbUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/pmb`
      : 'https://skdr-pkmcimaragas.pages.dev/pmb';

  const desaOptions = useMemo(
    () => [
      ...CIMARAGAS_VILLAGE_DIRECTORY.map((v) => v.desa),
      ...SBM_EXTRA_DESA_OPTIONS,
    ],
    [],
  );

  function getDusunOptions(desaValue: string): string[] {
    const cleanDesa = desaValue.trim().toLowerCase();
    const found = CIMARAGAS_VILLAGE_DIRECTORY.find(
      (v) => v.desa.toLowerCase() === cleanDesa,
    );
    const builtIn = found ? found.dusuns : [];
    const customMatches = customDusunMap
      .filter((m) => !cleanDesa || m.desa.trim().toLowerCase() === cleanDesa)
      .map((m) => m.dusun);
    const unique = Array.from(new Set([...builtIn, ...customMatches]));
    return ['Tidak tahu', ...unique];
  }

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

  useEffect(() => {
    checkPublicPmbDriveConfig()
      .then((res) => setDriveWebhookReady(res.driveWebhookConfigured))
      .catch(() => setDriveWebhookReady(false));
  }, []);

  useEffect(() => {
    if (!galleryFacilityId && facilities.length > 0) {
      setGalleryFacilityId(facilities[0].id);
    }
  }, [facilities, galleryFacilityId]);

  useEffect(() => {
    if (!pendingFocusRowId) return;
    const id = pendingFocusRowId;
    setPendingFocusRowId(null);
    window.setTimeout(() => {
      const el = document.querySelector<HTMLInputElement>(`[data-patient-name="${id}"]`);
      if (el) {
        el.focus();
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 40);
  }, [pendingFocusRowId, rows.length]);

  const allFaskesSuggestions = useMemo(() => {
    const set = new Set<string>();
    for (const f of facilities) if (f.namaPmb.trim()) set.add(f.namaPmb.trim());
    for (const n of faskesHistory) if (n.trim()) set.add(n.trim());
    for (const n of existingFaskesNames) if (n.trim()) set.add(n.trim());
    for (const r of pmbReports) if (r.namaPmb.trim()) set.add(r.namaPmb.trim());
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [facilities, faskesHistory, existingFaskesNames, pmbReports]);

  const matchedFacility = useMemo(
    () =>
      facilities.find(
        (f) => f.namaPmb.trim().toLowerCase() === namaFaskes.trim().toLowerCase(),
      ) || null,
    [facilities, namaFaskes],
  );

  // Dukung paste screenshot (Ctrl+V) langsung dari WhatsApp Web
  useEffect(() => {
    if (subTab !== 'input') return;
    function handlePaste(e: ClipboardEvent) {
      const target = e.target as HTMLElement | null;
      const items = e.clipboardData?.items;
      if (!items) return;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        const hasImage = Array.from(items).some((it) => it.type.startsWith('image/'));
        if (!hasImage) return;
      }
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) {
            e.preventDefault();
            attachPhoto(blob);
            onNotify(
              'Foto buku kunjungan ditempel dari clipboard. Klik "Baca Foto Jadi Form Pasien (AI)".',
              'info',
            );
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
      const next = [clean, ...prev.filter((x) => x.toLowerCase() !== clean.toLowerCase())].slice(
        0,
        20,
      );
      try {
        localStorage.setItem(FASKES_HISTORY_KEY, JSON.stringify(next));
      } catch {
        // abaikan
      }
      return next;
    });
  }

  function handleSelectFaskes(name: string) {
    setNamaFaskes(name);
    const fac = facilities.find(
      (f) => f.namaPmb.trim().toLowerCase() === name.trim().toLowerCase(),
    );
    if (fac && fac.desa) {
      setDefaultDesa(fac.desa);
      setRows((prev) =>
        prev.length === 1 && !prev[0].nama.trim() && !prev[0].desa
          ? [{ ...prev[0], desa: fac.desa }]
          : prev,
      );
    }
  }

  function attachPhoto(blob: Blob) {
    setScanError('');
    setScanSummary(null);
    setUploadedDrivePhoto(null);
    setPhotoBlob(blob);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setPhotoPreview(reader.result);
    };
    reader.readAsDataURL(blob);
  }

  async function scanBlobWithAi(
    blob: Blob,
    overrides?: { isoDate?: string; desa?: string },
  ) {
    setScanningPhoto(true);
    setScanError('');
    setScanSummary(null);
    const activeIso = overrides?.isoDate || defaultIsoDate;
    const activeDesa = overrides?.desa !== undefined ? overrides.desa : defaultDesa;
    try {
      const compressed = await compressImageForVision(blob, 1600, 0.8);
      const extracted = await extractVisitBookFromImage({
        imageBase64: compressed.imageBase64,
        mimeType: compressed.mimeType,
        defaultDateDmy: isoDateToDmy(activeIso),
        defaultDesa: activeDesa || undefined,
      });

      const detectedIso = extracted.tanggalTerdeteksi
        ? dmyToIsoDate(parseDateToDmy(extracted.tanggalTerdeteksi)) || ''
        : '';
      const fallbackIso = detectedIso || activeIso;
      if (detectedIso) {
        setDefaultIsoDate(detectedIso);
        const [yy, mm] = detectedIso.split('-').map(Number);
        if (yy >= 2000 && mm >= 1 && mm <= 12) {
          setSelectedYear(yy);
          setSelectedMonth(mm - 1);
        }
      }

      const newRows: BatchEntryRow[] = (extracted.rows || []).map((r) => {
        const rowIso = r.tglPeriksa
          ? dmyToIsoDate(parseDateToDmy(r.tglPeriksa)) || fallbackIso
          : fallbackIso;
        const jk =
          r.jenisKelamin === 'L' || r.jenisKelamin === 'P' ? r.jenisKelamin : '';
        const rawAddr = (r.desa || '').trim();
        const resolvedDesa = rawAddr
          ? resolveDesaFromDusunOrAlias(rawAddr, customDusunMap)
          : null;
        const desaClean = resolvedDesa || (rawAddr && CIMARAGAS_VILLAGE_DIRECTORY.some((v) => v.desa.toLowerCase() === rawAddr.toLowerCase()) ? rawAddr : activeDesa || '');
        const dusunClean =
          rawAddr && (!resolvedDesa || rawAddr.toLowerCase() !== resolvedDesa.toLowerCase())
            ? rawAddr
            : '';
        return {
          rowId: makeBatchRowId(),
          selected: false,
          includeSkdr: Boolean(r.isSkdrSuspect && r.penyakitSkdr),
          nama: r.nama || '',
          jk,
          umurTahun: r.umurTahun > 0 ? String(Math.round(r.umurTahun)) : '',
          umurBulan: r.umurBulan > 0 ? String(Math.round(r.umurBulan)) : '',
          penyakit: r.penyakitSkdr || defaultPenyakit || 'ISPA',
          desa: desaClean,
          dusun: dusunClean,
          rw: '',
          rt: '',
          patokanLokasi: '',
          keluhan: r.keluhan || r.diagnosa || '',
          tglPeriksa: rowIso,
          catatan: r.catatan || '',
        };
      });

      if (newRows.length === 0) {
        setScanError(
          'Tidak ada baris pasien yang terbaca dari foto. Coba foto lebih dekat, lurus, dan terang.',
        );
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
        `Berhasil membaca ${newRows.length} pasien dari foto (${skdrCount} terdeteksi SKDR). Lengkapi alamat bila perlu lalu simpan.`,
        'ok',
      );
    } catch (err) {
      setScanError(
        err instanceof Error
          ? err.message
          : 'Gagal membaca foto buku kunjungan. Coba ulang beberapa saat lagi.',
      );
    } finally {
      setScanningPhoto(false);
    }
  }

  async function handleSaveAttachedPhotoToDrive() {
    if (!photoBlob) return;
    if (!driveToken) {
      await onConnectDrive();
      return;
    }
    if (!matchedFacility?.driveFolderId) {
      onNotify(
        'Pilih PMB yang sudah memiliki folder Google Drive di Pengelola PMB terlebih dahulu.',
        'err',
      );
      return;
    }
    setUploadingToDrive(true);
    try {
      const compressed = await compressImageForVision(photoBlob, 1600, 0.82);
      const binStr = atob(compressed.imageBase64);
      const bytes = new Uint8Array(binStr.length);
      for (let i = 0; i < binStr.length; i += 1) bytes[i] = binStr.charCodeAt(i);
      const uploadBlob = new Blob([bytes], { type: compressed.mimeType });
      const saved = await uploadPhotoToDrive(driveToken, {
        pmbFolderId: matchedFacility.driveFolderId,
        isoDate: defaultIsoDate,
        blob: uploadBlob,
        mimeType: compressed.mimeType,
      });
      setUploadedDrivePhoto(saved);
      onNotify(
        `Foto tersimpan di Google Drive: ${matchedFacility.namaPmb}/${saved.folderPath}/${saved.fileName}`,
        'ok',
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Gagal menyimpan foto ke Google Drive.',
        'err',
      );
    } finally {
      setUploadingToDrive(false);
    }
  }

  function updateRow(rowId: string, patch: Partial<BatchEntryRow>) {
    setRows((prev) => prev.map((r) => (r.rowId === rowId ? { ...r, ...patch } : r)));
  }

  function addRepeatPatient(fromRow?: BatchEntryRow) {
    const ref = fromRow || rows[rows.length - 1];
    const nextIso = ref?.tglPeriksa || defaultIsoDate;
    const nextPenyakit = ref?.penyakit || defaultPenyakit || 'ISPA';
    const nextDesa = ref?.desa || defaultDesa || '';
    const next = makeEmptyBatchRow(nextIso, nextDesa, nextPenyakit);
    setRows((prev) => [...prev, next]);
    setPendingFocusRowId(next.rowId);
  }

  function removeRow(rowId: string) {
    setRows((prev) =>
      prev.length <= 1
        ? [makeEmptyBatchRow(defaultIsoDate, defaultDesa, defaultPenyakit)]
        : prev.filter((r) => r.rowId !== rowId),
    );
  }

  function applyDefaultsToAllCards() {
    setRows((prev) =>
      prev.map((r) => ({
        ...r,
        tglPeriksa: defaultIsoDate,
        penyakit: defaultPenyakit || r.penyakit,
        desa: defaultDesa || r.desa,
      })),
    );
    onNotify(
      `Tanggal ${isoDateToDmy(defaultIsoDate)}, penyakit ${defaultPenyakit || '-'}${defaultDesa ? `, dan Desa ${defaultDesa}` : ''} diterapkan ke semua kartu pasien.`,
    );
  }

  function handlePasteExcel() {
    const parsed = parsePastedRowsToBatch(
      pasteText,
      defaultIsoDate,
      defaultDesa,
      defaultPenyakit || 'ISPA',
    );
    if (parsed.length === 0) {
      onNotify('Tempel dulu minimal 1 baris teks dari Excel atau WhatsApp.', 'info');
      return;
    }
    const nonEmptyExisting = rows.filter((r) => r.nama.trim());
    setRows([...nonEmptyExisting, ...parsed]);
    setPasteText('');
    setShowPasteBox(false);
    onNotify(`${parsed.length} kartu pasien ditambahkan dari tempelan teks.`);
  }

  const readySkdrCount = useMemo(
    () => rows.filter((r) => r.includeSkdr && r.nama.trim() && r.penyakit.trim()).length,
    [rows],
  );

  async function handleSaveMonthlyTotalOnly() {
    const faskes = namaFaskes.trim();
    if (!faskes) {
      onNotify('Pilih atau isi dulu Nama Faskes / PMB.', 'err');
      return;
    }
    const weeklySummaries = buildWeeklyVisitSummariesFromDailyMap(
      faskes,
      dailyVisitsInput,
      savedMonthDailyMap,
    );
    if (weeklySummaries.length === 0) {
      onNotify('Isi minimal 1 tanggal kunjungan terlebih dahulu.', 'err');
      return;
    }
    rememberFaskes(faskes);
    const monthName = MONTH_NAMES_ID[selectedMonth] || '';
    const grandTotal = weeklySummaries.reduce((acc, w) => acc + w.totalKunjungan, 0);
    const breakdown = weeklySummaries
      .map((w) => `W${w.week.minggu} (${w.totalKunjungan})`)
      .join(', ');
    const res = await onSaveBatch(
      [],
      `Total Kunjungan ${faskes} (${monthName} ${selectedYear})`,
      weeklySummaries,
    );
    if (res.ok) {
      onNotify(
        `Total Kunjungan ${monthName} ${selectedYear} (${grandTotal}) tersimpan ke ${weeklySummaries.length} minggu: ${breakdown}.`,
        'ok',
      );
    }
  }

  function handleAutoSaveDusun(dusun: string, desa: string) {
    const cleanDusun = dusun.trim();
    const cleanDesa = desa.trim();
    if (!cleanDusun || !cleanDesa) return;
    if (hasDusunRegistered(cleanDusun, cleanDesa, customDusunMap)) return;
    const isWithinArea = OFFICIAL_DESA_NAMES.some(
      (n) => normalizeVillageKey(n) === normalizeVillageKey(cleanDesa),
    );
    const newEntry: CustomDusunMapping = {
      id: `addr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      dusun: cleanDusun,
      desa: cleanDesa,
      ...(isWithinArea
        ? {
            kecamatan: profile?.kecamatan || 'Cimaragas',
            kabKota: profile?.kabKota || 'KAB. CIAMIS',
            provinsi: profile?.provinsi || 'JAWA BARAT',
          }
        : {}),
    };
    const next = normalizeCustomDusuns([...customDusunMap, newEntry]);
    setCustomDusunMap(next);
    saveCustomDusunMappings(next);
    if (onSaveCustomDusuns) {
      void onSaveCustomDusuns(next);
    }
    onNotify(
      `Dusun "${cleanDusun}" (${cleanDesa}) otomatis tersimpan ke Master Alamat.`,
      'info',
    );
  }

  function autoRegisterDusunsFromRows(targetRows: BatchEntryRow[]) {
    const additions: CustomDusunMapping[] = [];
    let running = [...customDusunMap];
    for (const r of targetRows) {
      const cleanDusun = (r.dusun || '').trim();
      const cleanDesa = (r.desa || '').trim();
      if (!cleanDusun || !cleanDesa) continue;
      if (hasDusunRegistered(cleanDusun, cleanDesa, running)) continue;
      const isWithinArea = OFFICIAL_DESA_NAMES.some(
        (n) => normalizeVillageKey(n) === normalizeVillageKey(cleanDesa),
      );
      const entry: CustomDusunMapping = {
        id: `addr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        dusun: cleanDusun,
        desa: cleanDesa,
        ...(isWithinArea
          ? {
              kecamatan: profile?.kecamatan || 'Cimaragas',
              kabKota: profile?.kabKota || 'KAB. CIAMIS',
              provinsi: profile?.provinsi || 'JAWA BARAT',
            }
          : {}),
      };
      additions.push(entry);
      running = [...running, entry];
    }
    if (additions.length === 0) return;
    const next = normalizeCustomDusuns(running);
    setCustomDusunMap(next);
    saveCustomDusunMappings(next);
    if (onSaveCustomDusuns) {
      void onSaveCustomDusuns(next);
    }
  }

  async function handleSaveAll() {
    const faskes = namaFaskes.trim();
    if (!faskes) {
      onNotify('Pilih atau isi dulu Nama Faskes / PMB di bagian atas.', 'err');
      return;
    }

    const monthlyAnchorIso = buildMonthlyIsoDate(
      selectedYear,
      selectedMonth,
      getDaysInMonth(selectedYear, selectedMonth),
    );
    const effectiveDefaultIso = entryMode === 'monthly' ? monthlyAnchorIso : defaultIsoDate;

    const casesToSave = buildSkdrCasesFromBatchRows({
      uid,
      rows,
      namaFaskes: faskes,
      defaultIsoDate: effectiveDefaultIso,
      sourceLabel: `Input Cepat ${faskes}`,
    });

    const w2VisitsToSave: ErmWeekVisitSummary[] =
      entryMode === 'monthly'
        ? buildWeeklyVisitSummariesFromDailyMap(faskes, dailyVisitsInput, savedMonthDailyMap)
        : (() => {
            const totalVisitNum = Math.max(0, Math.round(Number(totalKunjunganInput) || 0));
            const single = buildErmVisitSummaryForFaskes(
              faskes,
              isoDateToDmy(effectiveDefaultIso),
              totalVisitNum,
            );
            return single ? [single] : [];
          })();

    if (casesToSave.length === 0 && w2VisitsToSave.length === 0) {
      onNotify(
        'Isi minimal 1 pasien lengkap (Nama + Penyakit + centang SKDR) atau Total Kunjungan per tanggal.',
        'err',
      );
      return;
    }

    rememberFaskes(faskes);
    autoRegisterDusunsFromRows(rows);
    const res = await onSaveBatch(
      casesToSave,
      activePmbSource ? `PMB ${activePmbSource.tiketKode}` : `Input Cepat ${faskes}`,
      w2VisitsToSave.length > 0 ? w2VisitsToSave : null,
    );
    if (res.ok) {
      if (activePmbSource) {
        await onUpdatePmbStatus(activePmbSource.id, {
          status: 'diterima',
          catatanPetugas: `BNBA sudah dientri (${casesToSave.length} pasien).`,
        });
      }
      setLastSavedIds(casesToSave);
      setActivePmbSource(null);
      setShowSidePhoto(false);
      setRows([
        makeEmptyBatchRow(
          entryMode === 'monthly'
            ? buildMonthlyIsoDate(selectedYear, selectedMonth, 1)
            : defaultIsoDate,
          defaultDesa,
          defaultPenyakit,
        ),
      ]);
      setTotalKunjunganInput('');
      setPhotoBlob(null);
      setPhotoPreview('');
      setUploadedDrivePhoto(null);
      setScanSummary(null);
    }
  }

  function openReportForBnbaEntry(report: PmbReportDoc) {
    const parsedIso =
      dmyToIsoDate(parseDateToDmy(report.tanggalLaporan)) || todayIso;
    const templateRows = buildTemplateRowsFromPmbReport(report);
    const firstDisease = Object.keys(report.counts || {}).find(
      (k) => (report.counts?.[k] || 0) > 0,
    );

    setActivePmbSource(report);
    setNamaFaskes(report.namaPmb);
    setDefaultDesa(report.desa || '');
    setDefaultIsoDate(parsedIso);
    if (firstDisease) setDefaultPenyakit(firstDisease);
    setTotalKunjunganInput(
      report.totalKunjungan > 0 ? String(report.totalKunjungan) : '',
    );
    setRows(templateRows);
    setPhotoBlob(null);
    setPhotoPreview('');
    setUploadedDrivePhoto(null);
    setScanSummary(null);
    setScanError('');
    setShowSidePhoto((report.photos || []).length > 0);
    setEntryMode('card');
    setSubTab('input');
    if (templateRows[0]) {
      setPendingFocusRowId(templateRows[0].rowId);
    }
    const targetTotal = countPmbReportTargetCases(report);
    onNotify(
      targetTotal > 0
        ? `Dibuat ${templateRows.length} kartu BNBA sesuai angka laporan ${report.namaPmb}. Lengkapi nama/JK/usia/alamat sambil melihat foto di samping.`
        : `Siap mengisi BNBA untuk ${report.namaPmb}.`,
      'info',
    );
  }

  function countSavedBnbaForReport(report: PmbReportDoc): number {
    const normPmb = report.namaPmb.trim().toLowerCase();
    const normDate = parseDateToDmy(report.tanggalLaporan) || report.tanggalLaporan;
    return cases.filter((c) => {
      const sameTicket =
        Boolean(report.tiketKode) &&
        ((c.keluhanTambahan || '').includes(report.tiketKode) ||
          (c.sourceFile || '').includes(report.tiketKode));
      if (sameTicket) return true;
      const sameFaskes = (c.namaFaskes || '').trim().toLowerCase() === normPmb;
      const sameDate = (parseDateToDmy(c.tglPeriksa) || c.tglPeriksa) === normDate;
      return sameFaskes && sameDate;
    }).length;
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

  async function handleAttachPhotoToInboxReport(report: PmbReportDoc, file: File) {
    if (!driveToken) {
      await onConnectDrive();
      return;
    }
    const fac =
      facilities.find((f) => f.id === report.facilityId) ||
      facilities.find(
        (f) => f.namaPmb.trim().toLowerCase() === report.namaPmb.trim().toLowerCase(),
      );
    const folderId = report.driveFolderId || fac?.driveFolderId || '';
    if (!folderId) {
      onNotify(
        `PMB "${report.namaPmb}" belum memiliki folder Google Drive. Hubungkan dulu di tab Pengelola PMB.`,
        'err',
      );
      return;
    }

    setInboxUploadingId(report.id);
    try {
      const compressed = await compressImageForVision(file, 1600, 0.82);
      const binStr = atob(compressed.imageBase64);
      const bytes = new Uint8Array(binStr.length);
      for (let i = 0; i < binStr.length; i += 1) bytes[i] = binStr.charCodeAt(i);
      const blob = new Blob([bytes], { type: compressed.mimeType });
      const isoDate =
        dmyToIsoDate(parseDateToDmy(report.tanggalLaporan)) ||
        new Date().toISOString().slice(0, 10);

      const uploaded = await uploadPhotoToDrive(driveToken, {
        pmbFolderId: folderId,
        isoDate,
        blob,
        mimeType: compressed.mimeType,
      });
      const nextPhotos = [...(report.photos || []), uploaded].slice(0, 5);
      await onUpdatePmbStatus(report.id, { status: report.status, photos: nextPhotos });
      onNotify(`Foto buku kunjungan ditambahkan ke Google Drive (${uploaded.fileName}).`, 'ok');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Gagal mengunggah foto ke Google Drive.',
        'err',
      );
    } finally {
      setInboxUploadingId(null);
      setInboxUploadReportId(null);
    }
  }

  function handleScanFromViewer(blob: Blob, _photo: PmbPhotoItem) {
    const srcReport = viewer?.sourceReport;
    setViewer(null);
    setSubTab('input');
    attachPhoto(blob);

    let isoOverride = defaultIsoDate;
    let desaOverride = defaultDesa;
    if (srcReport) {
      setActivePmbSource(srcReport);
      setShowSidePhoto((srcReport.photos || []).length > 0);
      setNamaFaskes(srcReport.namaPmb);
      if (srcReport.desa) {
        desaOverride = srcReport.desa;
        setDefaultDesa(srcReport.desa);
      }
      const parsedIso = dmyToIsoDate(parseDateToDmy(srcReport.tanggalLaporan));
      if (parsedIso) {
        isoOverride = parsedIso;
        setDefaultIsoDate(parsedIso);
      }
      if (srcReport.totalKunjungan > 0) {
        setTotalKunjunganInput(String(srcReport.totalKunjungan));
      }
    }

    onNotify('Membaca foto buku kunjungan ke kartu pasien...', 'info');
    void scanBlobWithAi(blob, { isoDate: isoOverride, desa: desaOverride });
  }

  const pmbBaruCount = pmbReports.filter((r) => r.status === 'baru').length;
  const lastRow = rows[rows.length - 1];

  return (
    <div className="space-y-5">
      {/* Input tersembunyi untuk unggah foto susulan di Kotak Masuk */}
      <input
        ref={inboxPhotoRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          const report = pmbReports.find((r) => r.id === inboxUploadReportId);
          if (file && report) {
            void handleAttachPhotoToInboxReport(report, file);
          }
          e.target.value = '';
        }}
      />

      {/* Sub Tabs */}
      <div className="flex flex-wrap gap-1.5 bg-slate-200/70 p-1 rounded-lg w-fit">
        <button
          type="button"
          onClick={() => setSubTab('input')}
          className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-semibold rounded-md transition-colors ${
            subTab === 'input'
              ? 'bg-white text-[#0f4c5c] shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <UserPlus className="w-4 h-4" />
          <span>Input Pasien</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('inbox')}
          className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-semibold rounded-md transition-colors ${
            subTab === 'inbox'
              ? 'bg-white text-[#0f4c5c] shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <MessageSquareShare className="w-4 h-4" />
          <span>Kotak Masuk /pmb</span>
          {pmbBaruCount > 0 && (
            <span className="ml-0.5 px-1.5 py-0.5 text-[10px] font-mono font-bold rounded-full bg-[#b45309] text-white">
              {pmbBaruCount}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setSubTab('manager')}
          className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-semibold rounded-md transition-colors ${
            subTab === 'manager'
              ? 'bg-white text-[#0f4c5c] shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Building2 className="w-4 h-4" />
          <span>Pengelola PMB</span>
          <span className="text-[11px] font-mono text-slate-400">{facilities.length}</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('gallery')}
          className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-semibold rounded-md transition-colors ${
            subTab === 'gallery'
              ? 'bg-white text-[#0f4c5c] shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <FolderOpen className="w-4 h-4" />
          <span>Galeri Drive</span>
        </button>
      </div>

      {/* ================= SUBTAB 1: INPUT PASIEN ALA SBM ================= */}
      {subTab === 'input' && (
        <div className="space-y-4">
          {lastSavedIds.length > 0 && (() => {
            const grouped = new Map<string, Omit<SkdrCaseRecord, 'ebsStatus'>[]>();
            for (const c of lastSavedIds) {
              const key = c.kasus || 'Lainnya';
              const arr = grouped.get(key) || [];
              arr.push(c);
              grouped.set(key, arr);
            }
            const diseaseEntries = Array.from(grouped.entries());
            return (
              <div className="bg-[#f0fdf4] border border-[#bbf7d0] rounded-lg px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 text-sm text-[#15803d]">
                <span>
                  <strong>{lastSavedIds.length} kasus BNBA</strong> berhasil tersimpan untuk{' '}
                  <strong>{lastSavedIds[0]?.namaFaskes}</strong>.
                  {diseaseEntries.length > 1
                    ? ' Pilih penyakit untuk langsung membuka Formulir EBS:'
                    : ''}
                </span>
                <div className="flex flex-wrap gap-2">
                  {diseaseEntries.map(([penyakit, items]) => (
                    <button
                      key={penyakit}
                      type="button"
                      onClick={() => {
                        onCreateEbsFromSavedBatch(
                          items.map((c) => ({ ...c, ebsStatus: 'belum' })),
                        );
                        setLastSavedIds((prev) => prev.filter((x) => (x.kasus || 'Lainnya') !== penyakit));
                      }}
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-[#15803d] rounded-md hover:bg-[#166534]"
                    >
                      Buat EBS: {penyakit} ({items.length})
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setLastSavedIds([])}
                    className="px-2 py-1.5 text-xs text-[#15803d] hover:underline"
                  >
                    Tutup
                  </button>
                </div>
              </div>
            );
          })()}

          {/* Banner Sumber Laporan PMB yang sedang dilengkapi BNBA-nya */}
          {activePmbSource && (
            <div className="bg-[#eef5f7] border border-[#b7d3da] rounded-lg px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
              <div className="min-w-0 text-xs text-[#0f4c5c] space-y-0.5">
                <div className="font-bold text-sm">
                  Melengkapi BNBA dari Laporan {activePmbSource.namaPmb} ({activePmbSource.tiketKode})
                </div>
                <div>
                  Tanggal <strong>{activePmbSource.tanggalLaporan}</strong> · Total Kunjungan (X):{' '}
                  <strong>{activePmbSource.totalKunjungan}</strong>
                  {Object.entries(activePmbSource.counts || {})
                    .filter(([, v]) => v > 0)
                    .map(([k, v]) => ` · ${k}: ${v}`)
                    .join('')}
                </div>
              </div>
              <div className="flex flex-wrap gap-2 shrink-0">
                {(activePmbSource.photos || []).length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowSidePhoto((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0f4c5c] bg-white border border-[#0f4c5c]/40 rounded-md hover:bg-slate-50"
                  >
                    <PanelLeft className="w-3.5 h-3.5" />
                    <span>{showSidePhoto ? 'Sembunyikan Foto' : 'Tampilkan Foto Samping Form'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setActivePmbSource(null);
                    setShowSidePhoto(false);
                  }}
                  className="px-2.5 py-1.5 text-xs text-slate-600 hover:text-slate-900 hover:underline"
                >
                  Lepas Sumber
                </button>
              </div>
            </div>
          )}

          {/* Switcher Mode Input: Tabel Bulanan (Cepat) vs Mode Kartu Lengkap */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 bg-white border border-slate-200 rounded-lg px-3.5 py-2.5">
            <div className="text-xs text-slate-600">
              <strong className="text-slate-800">Mode Input:</strong>{' '}
              {entryMode === 'monthly'
                ? 'Tabel cepat bulanan untuk buku register PMB lintas tanggal.'
                : 'Kartu lengkap dengan RT/RW, patokan lokasi, & foto samping.'}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const monthLabel = `${MONTH_NAMES_ID[selectedMonth]} ${selectedYear}`;
                  if (monthPmbTemplateCases.length === 0) {
                    onNotify(
                      activeFaskesFilter
                        ? `Belum ada data tersimpan untuk ${activeFaskesFilter} di ${monthLabel}.`
                        : `Belum ada data PMB tersimpan untuk ${monthLabel}.`,
                      'info',
                    );
                    return;
                  }
                  const res = downloadSkdrTemplateExcel({
                    cases: monthPmbTemplateCases,
                    year: selectedYear,
                    monthIndex0: selectedMonth,
                    unitPelapor: profile?.unitPelapor,
                    onlyPmb: true,
                    faskesLabel: activeFaskesFilter || '__all__',
                    useAutoCleanDesa: true,
                    pmbPicByName,
                  });
                  const pic = activeFaskesFilter
                    ? pmbPicByName[activeFaskesFilter.toLowerCase()]
                    : '';
                  onNotify(
                    `File "${res.fileName}" berhasil diunduh (${res.rowCount} pasien${
                      activeFaskesFilter ? ` · ${activeFaskesFilter}` : ' · Semua PMB'
                    }${pic ? ` · PJ: ${pic}` : ''}).`,
                    'ok',
                  );
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-[#0f4c5c] bg-[#eef5f7] border border-[#0f4c5c]/30 rounded-md hover:bg-[#dcecef] whitespace-nowrap"
                title={
                  activeFaskesFilter
                    ? `Download Excel format upload SKDR Kemenkes khusus ${activeFaskesFilter} di ${MONTH_NAMES_ID[selectedMonth]} ${selectedYear}`
                    : `Download Excel format upload SKDR Kemenkes berisi SEMUA PMB di ${MONTH_NAMES_ID[selectedMonth]} ${selectedYear}`
                }
              >
                <Download className="w-3.5 h-3.5" />
                <span>
                  {activeFaskesFilter ? 'Excel PMB Ini' : 'Excel Semua PMB'} (
                  {MONTH_NAMES_ID[selectedMonth].slice(0, 3)} {selectedYear} ·{' '}
                  {monthPmbTemplateCases.length})
                </span>
              </button>
              <div className="inline-flex gap-1 bg-slate-100 p-0.5 rounded-md">
                <button
                  type="button"
                  onClick={() => setEntryMode('monthly')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded transition-colors ${
                    entryMode === 'monthly'
                      ? 'bg-[#0f4c5c] text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Table2 className="w-3.5 h-3.5" />
                  <span>Tabel Bulanan (Cepat)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setEntryMode('card')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded transition-colors ${
                    entryMode === 'card'
                      ? 'bg-[#0f4c5c] text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <LayoutList className="w-3.5 h-3.5" />
                  <span>Kartu Lengkap</span>
                </button>
              </div>
            </div>
          </div>

          {entryMode === 'monthly' && (
            <PmbMonthlyGrid
              namaFaskes={namaFaskes}
              onSelectFaskes={handleSelectFaskes}
              allFaskesSuggestions={allFaskesSuggestions}
              matchedFacility={matchedFacility}
              desaOptions={desaOptions}
              w2Reports={w2Reports}
              saving={saving}
              rows={rows}
              onChangeRows={setRows}
              selectedMonth={selectedMonth}
              selectedYear={selectedYear}
              onChangeMonth={setSelectedMonth}
              onChangeYear={setSelectedYear}
              defaultPenyakit={defaultPenyakit}
              onChangeDefaultPenyakit={setDefaultPenyakit}
              dailyVisitsInput={dailyVisitsInput}
              savedMonthDailyMap={savedMonthDailyMap}
              onChangeDailyVisitsInput={setDailyVisitsInput}
              onSaveMonthlyTotalOnly={handleSaveMonthlyTotalOnly}
              onSaveAll={handleSaveAll}
              customDusunMap={customDusunMap}
              onAutoSaveDusun={handleAutoSaveDusun}
              onNotify={onNotify}
            />
          )}

          {/* 1. Info Bersama / Default untuk Pasien Baru (Mode Kartu Lengkap) */}
          {entryMode === 'card' && (
          <section className="bg-white border border-slate-200 rounded-lg p-4 sm:p-5 space-y-3.5">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  1. Pengaturan Bersama (Tanggal &amp; Penyakit Otomatis Sama)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Atur sekali di sini. Setiap kali Anda menekan{' '}
                  <strong>+ Tambah Pasien</strong>, tanggal dan penyakit otomatis sama sehingga
                  tinggal mengisi nama, JK, usia, dan alamat.
                </p>
              </div>
              <button
                type="button"
                onClick={applyDefaultsToAllCards}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0f4c5c] bg-[#eef5f7] border border-[#cbdce1] rounded-md hover:bg-[#dcecef] shrink-0"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Terapkan ke Semua Kartu</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <div className="lg:col-span-2">
                <label
                  htmlFor="batch-faskes"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Nama Faskes / PMB <span className="text-[#b91c1c]">*</span>
                </label>
                <SearchSelect
                  id="batch-faskes"
                  value={namaFaskes}
                  allowCustom
                  placeholder="-- Pilih / ketik PMB --"
                  searchPlaceholder="Cari nama PMB atau faskes..."
                  onValueChange={handleSelectFaskes}
                  options={allFaskesSuggestions}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                />
                {matchedFacility?.driveFolderId && (
                  <p className="mt-1 text-[11px] text-[#047857] flex items-center gap-1">
                    <HardDrive className="w-3 h-3 shrink-0" />
                    <span>Folder Google Drive PMB terhubung</span>
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="batch-date"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Tanggal Default
                </label>
                <input
                  id="batch-date"
                  type="date"
                  value={defaultIsoDate}
                  onChange={(e) => setDefaultIsoDate(e.target.value)}
                  className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                />
              </div>

              <div>
                <label
                  htmlFor="batch-penyakit"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Penyakit Default
                </label>
                <SearchSelect
                  id="batch-penyakit"
                  value={defaultPenyakit}
                  allowCustom
                  placeholder="Pilih penyakit..."
                  searchPlaceholder="Cari penyakit SKDR..."
                  onValueChange={(v) => setDefaultPenyakit(v)}
                  options={PMB_QUICK_DISEASE_NAMES}
                  className="w-full px-2.5 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                />
              </div>

              <div>
                <label
                  htmlFor="batch-total-x"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Total Kunjungan (X)
                </label>
                <input
                  id="batch-total-x"
                  type="number"
                  min={0}
                  max={500}
                  value={totalKunjunganInput}
                  onChange={(e) => setTotalKunjunganInput(e.target.value)}
                  placeholder="Mis: 10 (W2)"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end pt-1 border-t border-slate-100">
              <div>
                <SearchableSelect
                  label="Desa Default (opsional)"
                  value={defaultDesa}
                  options={desaOptions}
                  placeholder="Pilih desa awal..."
                  searchPlaceholder="Ketik nama desa..."
                  allowCustom
                  onChange={(val) => setDefaultDesa(val)}
                />
              </div>
              <div className="sm:col-span-2">
                <span className="block text-xs font-medium text-slate-600 mb-1.5">
                  Pilih cepat penyakit default:
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_CHIP_DISEASES.map((name) => {
                    const active = defaultPenyakit === name;
                    return (
                      <button
                        key={name}
                        type="button"
                        onClick={() => setDefaultPenyakit(name)}
                        className={`px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors ${
                          active
                            ? 'bg-[#0f4c5c] text-white border-[#0f4c5c]'
                            : 'bg-white text-slate-700 border-slate-200 hover:border-[#0f4c5c] hover:text-[#0f4c5c]'
                        }`}
                      >
                        {name}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </section>
          )}

          {/* 2. Scan Foto Buku Kunjungan (AI) + Arsip ke Drive */}
          <section className="bg-white border border-[#cbdce1] rounded-lg p-4 sm:p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-[#0f4c5c] flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4" />
                  <span>
                    {entryMode === 'monthly' ? '3.' : '2.'} Scan Foto Buku Kunjungan Jadi Kartu Pasien (AI)
                  </span>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                  Ambil foto, pilih dari perangkat, atau tekan <strong>Ctrl+V</strong> untuk
                  menempel gambar dari WA. Bila perlu, foto juga bisa diarsipkan ke folder Google
                  Drive PMB.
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
                    <span>Foto siap dibaca AI menjadi kartu pasien di bawah.</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={scanningPhoto}
                      onClick={() => void scanBlobWithAi(photoBlob!)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0f4c5c] rounded-md hover:bg-[#0a3642] disabled:opacity-60"
                    >
                      {scanningPhoto ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Membaca foto...</span>
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>Baca Foto Jadi Form Pasien (AI)</span>
                        </>
                      )}
                    </button>

                    {matchedFacility?.driveFolderId && !uploadedDrivePhoto && (
                      <button
                        type="button"
                        disabled={uploadingToDrive || connectingDrive}
                        onClick={() => void handleSaveAttachedPhotoToDrive()}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#047857] bg-white border border-[#a7f3d0] rounded-md hover:bg-[#ecfdf5] disabled:opacity-60"
                      >
                        {uploadingToDrive ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            <span>Mengunggah...</span>
                          </>
                        ) : (
                          <>
                            <HardDrive className="w-3.5 h-3.5" />
                            <span>Arsipkan ke Drive PMB</span>
                          </>
                        )}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setShowSidePhoto((v) => !v)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#0f4c5c] bg-white border border-[#cbdce1] rounded-md hover:bg-[#eef5f7]"
                    >
                      <PanelLeft className="w-3.5 h-3.5" />
                      <span>{showSidePhoto ? 'Tutup Foto Samping' : 'Tampilkan di Samping Form'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={scanningPhoto || uploadingToDrive}
                      onClick={() => {
                        setPhotoBlob(null);
                        setPhotoPreview('');
                        setUploadedDrivePhoto(null);
                        setScanSummary(null);
                        setScanError('');
                        if (!(activePmbSource?.photos?.length)) setShowSidePhoto(false);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-2 text-xs text-slate-600 hover:text-[#b91c1c]"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Buang</span>
                    </button>
                  </div>

                  {uploadedDrivePhoto && (
                    <div className="text-xs text-[#047857] flex flex-wrap items-center gap-1.5">
                      <Check className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        Tersimpan: <strong>{uploadedDrivePhoto.folderPath}/{uploadedDrivePhoto.fileName}</strong>
                      </span>
                      <a
                        href={uploadedDrivePhoto.webViewLink}
                        target="_blank"
                        rel="noreferrer"
                        className="underline inline-flex items-center gap-0.5"
                      >
                        Buka <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  )}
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

          {/* 3. Form Kartu Pasien + Alamat Lengkap ala SBM (+ Panel Foto Samping Opsional) */}
          {entryMode === 'card' && (() => {
            const sideDrivePhotos = activePmbSource?.photos || [];
            const sideVisible =
              showSidePhoto && (sideDrivePhotos.length > 0 || Boolean(photoPreview));
            return (
              <div
                className={
                  sideVisible
                    ? 'grid grid-cols-1 lg:grid-cols-12 gap-4 items-start'
                    : 'space-y-3'
                }
              >
                {sideVisible && (
                  <div className="lg:col-span-5">
                    <DrivePhotoSidePanel
                      title={
                        activePmbSource
                          ? `${activePmbSource.namaPmb} · ${activePmbSource.tanggalLaporan}`
                          : namaFaskes || 'Buku Kunjungan'
                      }
                      drivePhotos={sideDrivePhotos}
                      localPreviewUrl={sideDrivePhotos.length === 0 ? photoPreview : undefined}
                      localBlob={sideDrivePhotos.length === 0 ? photoBlob : undefined}
                      driveToken={driveToken}
                      connectingDrive={connectingDrive}
                      scanningAi={scanningPhoto}
                      onConnectDrive={onConnectDrive}
                      onScanBlobWithAi={(blob) => void scanBlobWithAi(blob)}
                      onClose={() => setShowSidePhoto(false)}
                    />
                  </div>
                )}

                <section className={`space-y-3 ${sideVisible ? 'lg:col-span-7 min-w-0' : ''}`}>
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  3. Data Pasien ({rows.length} kartu · {readySkdrCount} siap simpan ke SKDR)
                </h2>
                <p className="text-xs text-slate-500">
                  Format alamat lengkap sama seperti formulir SBM:{' '}
                  <strong>Desa → Dusun → RW → RT</strong> + patokan lokasi.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setShowPasteBox((v) => !v)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#0f4c5c] bg-white border border-[#cbdce1] rounded-md hover:bg-[#eef5f7]"
                >
                  <ClipboardPaste className="w-3.5 h-3.5" />
                  <span>Tempel dari WA / Excel</span>
                </button>
                <button
                  type="button"
                  onClick={() => addRepeatPatient()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0f4c5c] rounded-md hover:bg-[#0a3642]"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Tambah Pasien (Tgl &amp; Penyakit Sama)</span>
                </button>
              </div>
            </div>

            {showPasteBox && (
              <div className="p-3.5 rounded-lg bg-white border border-slate-200 space-y-2">
                <div className="text-xs font-medium text-slate-700">
                  Tempel baris teks (urutan: <code>Nama | JK | Usia | Penyakit | Desa | Keluhan</code>
                  ) untuk langsung diubah menjadi kartu pasien:
                </div>
                <textarea
                  rows={3}
                  value={pasteText}
                  onChange={(e) => setPasteText(e.target.value)}
                  placeholder={'An. Budi\tL\t5 th\tISPA\tCimaragas\tBatuk pilek 2 hari\nNy. Ani\tP\t32\tISPA\tBeber\tPilek'}
                  className="w-full px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={handlePasteExcel}
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-[#0f4c5c] rounded-md"
                  >
                    Ubah Jadi Kartu Pasien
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

            <div className="space-y-3">
              {rows.map((r, idx) => {
                const dusunOpts = getDusunOptions(r.desa);
                const addrPreview = formatSbmStyleAddress({
                  desa: r.desa,
                  dusun: r.dusun,
                  rw: r.rw,
                  rt: r.rt,
                  patokanLokasi: r.patokanLokasi,
                });

                return (
                  <article
                    key={r.rowId}
                    className={`bg-white border rounded-lg p-4 space-y-3.5 transition-colors ${
                      r.includeSkdr ? 'border-slate-200' : 'border-dashed border-slate-300 opacity-80'
                    }`}
                  >
                    {/* Header Kartu */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                      <div className="flex items-center gap-3">
                        <span className="text-xs font-mono font-bold text-[#0f4c5c] bg-[#eef5f7] border border-[#cbdce1] px-2 py-0.5 rounded">
                          Pasien #{idx + 1}
                        </span>
                        <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={r.includeSkdr}
                            onChange={(e) =>
                              updateRow(r.rowId, { includeSkdr: e.target.checked })
                            }
                            className="w-4 h-4 accent-[#15803d]"
                          />
                          <span>Masukkan ke SKDR</span>
                        </label>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => addRepeatPatient(r)}
                          title="Tambah pasien baru dengan tanggal, penyakit & desa yang sama"
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#0f4c5c] bg-[#eef5f7] rounded hover:bg-[#dcecef]"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">Lanjut Tgl &amp; Penyakit Sama</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => removeRow(r.rowId)}
                          aria-label={`Hapus pasien ${idx + 1}`}
                          className="p-1.5 text-slate-400 hover:text-[#b91c1c] rounded hover:bg-[#fef2f2]"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {/* Baris 1: Nama, JK, Usia */}
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                      <div className="sm:col-span-5">
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Nama Pasien / Inisial <span className="text-[#b91c1c]">*</span>
                        </label>
                        <input
                          type="text"
                          data-patient-name={r.rowId}
                          value={r.nama}
                          onChange={(e) => updateRow(r.rowId, { nama: e.target.value })}
                          placeholder="Contoh: An. Budi Santoso"
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                        />
                      </div>

                      <div className="sm:col-span-3">
                        <span className="block text-xs font-medium text-slate-700 mb-1">
                          Jenis Kelamin
                        </span>
                        <div className="grid grid-cols-2 gap-1.5">
                          {(['L', 'P'] as const).map((jkVal) => {
                            const active = r.jk === jkVal;
                            return (
                              <button
                                key={jkVal}
                                type="button"
                                onClick={() => updateRow(r.rowId, { jk: jkVal })}
                                className={`py-2 text-xs font-semibold rounded-md border transition-colors ${
                                  active
                                    ? 'bg-[#0f4c5c] text-white border-[#0f4c5c]'
                                    : 'bg-white text-slate-700 border-slate-300 hover:border-[#0f4c5c]'
                                }`}
                              >
                                {jkVal === 'L' ? 'Laki-laki' : 'Perempuan'}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="sm:col-span-2">
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Usia (Thn)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={150}
                          value={r.umurTahun}
                          onChange={(e) => updateRow(r.rowId, { umurTahun: e.target.value })}
                          placeholder="0"
                          className="w-full px-3 py-2 text-sm font-mono text-center border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Bulan (Bln)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={11}
                          value={r.umurBulan}
                          onChange={(e) => updateRow(r.rowId, { umurBulan: e.target.value })}
                          placeholder="0"
                          className="w-full px-3 py-2 text-sm font-mono text-center border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                        />
                      </div>
                    </div>

                    {/* Baris 2: Tanggal, Penyakit SKDR, Keluhan */}
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                      <div className="sm:col-span-3">
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Tanggal Periksa
                        </label>
                        <input
                          type="date"
                          value={r.tglPeriksa}
                          onChange={(e) => updateRow(r.rowId, { tglPeriksa: e.target.value })}
                          className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                        />
                      </div>

                      <div className="sm:col-span-4">
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Penyakit SKDR <span className="text-[#b91c1c]">*</span>
                        </label>
                        <SearchSelect
                          value={r.penyakit}
                          allowCustom
                          placeholder="Pilih penyakit..."
                          searchPlaceholder="Ketik penyakit SKDR..."
                          onValueChange={(val) =>
                            updateRow(r.rowId, {
                              penyakit: val,
                              includeSkdr: Boolean(val),
                            })
                          }
                          options={PMB_QUICK_DISEASE_NAMES}
                          className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                        />
                      </div>

                      <div className="sm:col-span-5">
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Keluhan Singkat (opsional)
                        </label>
                        <input
                          type="text"
                          value={r.keluhan}
                          onChange={(e) => updateRow(r.rowId, { keluhan: e.target.value })}
                          placeholder={r.catatan || 'Misal: Demam 3 hari, batuk pilek'}
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                        />
                      </div>
                    </div>

                    {/* Baris 3: Alamat Lengkap ala SBM (Desa -> Dusun -> RW -> RT + Patokan) */}
                    <div className="bg-slate-50 border border-slate-200/80 rounded-lg p-3 space-y-2.5">
                      <div className="text-xs font-semibold text-slate-700 flex flex-wrap items-center justify-between gap-2">
                        <span>Alamat Lengkap (Desa → Dusun → RW → RT)</span>
                        {addrPreview && (
                          <span className="font-normal text-[#0f4c5c] truncate max-w-full">
                            {addrPreview}
                          </span>
                        )}
                      </div>
                      <div
                        className={`grid grid-cols-1 sm:grid-cols-2 gap-2.5 ${
                          sideVisible ? '' : 'lg:grid-cols-4'
                        }`}
                      >
                        <SearchableSelect
                          label="Desa"
                          value={r.desa}
                          options={desaOptions}
                          placeholder="Pilih desa..."
                          searchPlaceholder="Ketik nama desa..."
                          allowCustom
                          onChange={(val) =>
                            updateRow(r.rowId, {
                              desa: val,
                              dusun: val !== r.desa ? '' : r.dusun,
                            })
                          }
                        />
                        <SearchableSelect
                          label="Dusun"
                          value={r.dusun}
                          options={dusunOpts}
                          placeholder="Pilih dusun..."
                          searchPlaceholder="Ketik nama dusun..."
                          allowCustom
                          onChange={(val) => updateRow(r.rowId, { dusun: val })}
                        />
                        <SearchableSelect
                          label="RW"
                          value={r.rw}
                          options={SBM_RW_OPTIONS}
                          placeholder="Pilih RW..."
                          searchPlaceholder="Cari nomor RW..."
                          allowCustom
                          onChange={(val) => updateRow(r.rowId, { rw: val })}
                        />
                        <SearchableSelect
                          label="RT"
                          value={r.rt}
                          options={SBM_RT_OPTIONS}
                          placeholder="Pilih RT..."
                          searchPlaceholder="Cari nomor RT..."
                          allowCustom
                          onChange={(val) => updateRow(r.rowId, { rt: val })}
                        />
                      </div>
                      <input
                        type="text"
                        value={r.patokanLokasi}
                        onChange={(e) => updateRow(r.rowId, { patokanLokasi: e.target.value })}
                        placeholder="Patokan rumah / jalan (opsional, mis: dekat Masjid Al-Ikhlas)"
                        className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                      />
                    </div>
                  </article>
                );
              })}
            </div>

            {/* Tombol Cepat Tambah Pasien di Bawah */}
            <button
              type="button"
              onClick={() => addRepeatPatient()}
              className="w-full py-3 px-4 border-2 border-dashed border-[#0f4c5c]/40 rounded-lg bg-[#eef5f7]/50 hover:bg-[#eef5f7] text-sm font-semibold text-[#0f4c5c] flex items-center justify-center gap-2 transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>
                Tambah Pasien Baru (Tgl {isoDateToDmy(lastRow?.tglPeriksa || defaultIsoDate)} ·{' '}
                {lastRow?.penyakit || defaultPenyakit || 'ISPA'})
              </span>
            </button>

            {/* Footer Save Bar */}
            <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="text-xs text-slate-600">
                Siap simpan:{' '}
                <strong className="text-slate-900 font-mono">{readySkdrCount}</strong> kasus SKDR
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
                    setRows([makeEmptyBatchRow(defaultIsoDate, defaultDesa, defaultPenyakit)])
                  }
                  className="px-3 py-2 text-xs font-medium text-slate-600 bg-white border border-slate-300 rounded-md hover:bg-slate-100"
                >
                  Kosongkan Form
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
            );
          })()}
        </div>
      )}

      {/* ================= SUBTAB 2: KOTAK MASUK /pmb ================= */}
      {subTab === 'inbox' && (
        <div className="space-y-4">
          <section className="bg-white border border-slate-200 rounded-lg p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-slate-900">
                Tautan Publik /pmb untuk Bidan Desa / PMB
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                Bidan cukup memilih nama PMB, isi jumlah kunjungan &amp; kasus, lalu{' '}
                <strong>wajib unggah foto buku kunjungan</strong>. Foto tersimpan otomatis ke Google
                Drive sesuai folder PMB / Tahun / Bulan.
              </p>
              <div className="mt-2 inline-flex items-center gap-2 px-3 py-1.5 rounded-md bg-[#eef5f7] border border-[#cbdce1] text-xs font-mono text-[#0f4c5c] max-w-full overflow-x-auto">
                <span className="truncate">{pmbUrl}</span>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void copyText(pmbUrl, 'link')}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#0f4c5c] bg-white border border-[#0f4c5c]/40 rounded-md hover:bg-[#eef5f7]"
              >
                {copiedLink ? (
                  <Check className="w-3.5 h-3.5" />
                ) : (
                  <ClipboardCopy className="w-3.5 h-3.5" />
                )}
                <span>{copiedLink ? 'Tersalin' : 'Salin Link'}</span>
              </button>
              <button
                type="button"
                onClick={() => void copyText(makePmbBroadcastText(pmbUrl), 'wa')}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-[#0f4c5c] rounded-md hover:bg-[#0a3642]"
              >
                {copiedWa ? (
                  <Check className="w-3.5 h-3.5" />
                ) : (
                  <MessageSquareShare className="w-3.5 h-3.5" />
                )}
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
                Belum ada laporan masuk dari PMB / Bidan Desa.
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Tambahkan daftar PMB di tab <strong>Pengelola PMB</strong> lalu bagikan tautan /pmb.
              </p>
            </section>
          ) : (
            <div className="space-y-3">
              {pmbReports.map((r) => {
                const countEntries = Object.entries(r.counts || {}).filter(([, v]) => v > 0);
                const photos = r.photos || [];
                const targetCases = countPmbReportTargetCases(r);
                const savedBnba = countSavedBnbaForReport(r);
                const bnbaComplete = targetCases > 0 && savedBnba >= targetCases;
                const statusClass =
                  r.status === 'diterima'
                    ? 'bg-[#ecfdf5] text-[#047857] border-[#a7f3d0]'
                    : r.status === 'discarded'
                      ? 'bg-slate-100 text-slate-600 border-slate-200'
                      : 'bg-[#fffbeb] text-[#b45309] border-[#fde68a]';
                return (
                  <article
                    key={r.id}
                    className="bg-white border border-slate-200 rounded-lg p-4 space-y-3"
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
                        <span
                          className={`px-2 py-0.5 text-[11px] font-medium rounded border ${statusClass}`}
                        >
                          {PMB_STATUS_LABELS[r.status]}
                        </span>
                        {targetCases > 0 && (
                          <span
                            className={`px-2 py-0.5 text-[11px] font-mono font-medium rounded border ${
                              bnbaComplete
                                ? 'bg-[#ecfdf5] text-[#047857] border-[#a7f3d0]'
                                : 'bg-[#fef2f2] text-[#b91c1c] border-[#fecaca]'
                            }`}
                          >
                            BNBA: {savedBnba}/{targetCases} {bnbaComplete ? 'lengkap' : 'belum lengkap'}
                          </span>
                        )}
                      </div>
                      <span className="text-xs font-mono font-semibold text-[#0f4c5c]">
                        Total Kunjungan (X): {r.totalKunjungan}
                      </span>
                    </div>

                    <div>
                      <h3 className="text-base font-bold text-slate-900">{r.namaPmb}</h3>
                      <div className="text-xs text-slate-500">
                        Desa {r.desa}
                        {r.namaBidan ? ` · ${r.namaBidan}` : ''}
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

                    {/* Foto Buku Kunjungan dari Google Drive */}
                    <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5">
                          <HardDrive className="w-3.5 h-3.5 text-[#0f4c5c]" />
                          <span>Foto Buku Kunjungan ({photos.length})</span>
                        </span>
                        {photos.length < 5 && (
                          <button
                            type="button"
                            disabled={inboxUploadingId === r.id}
                            onClick={() => {
                              setInboxUploadReportId(r.id);
                              inboxPhotoRef.current?.click();
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#0f4c5c] bg-white border border-[#cbdce1] rounded hover:bg-[#eef5f7] disabled:opacity-60"
                          >
                            {inboxUploadingId === r.id ? (
                              <>
                                <Loader2 className="w-3 h-3 animate-spin" />
                                <span>Mengunggah...</span>
                              </>
                            ) : (
                              <>
                                <Plus className="w-3 h-3" />
                                <span>Tambah Foto ke Drive</span>
                              </>
                            )}
                          </button>
                        )}
                      </div>
                      {photos.length === 0 ? (
                        <p className="text-xs text-slate-500">
                          Laporan lama (sebelum fitur wajib foto buku aktif).
                        </p>
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          {photos.map((photo, idx) => (
                            <button
                              key={`${r.id}-ph-${photo.fileId}`}
                              type="button"
                              onClick={() =>
                                setViewer({
                                  photos,
                                  initialIndex: idx,
                                  title: `${r.namaPmb} · ${r.tanggalLaporan}`,
                                  sourceReport: r,
                                })
                              }
                              className="inline-flex items-center gap-2 px-3 py-2 text-xs bg-white border border-slate-200 hover:border-[#0f4c5c] rounded-md transition-colors text-left"
                            >
                              <ImageIcon className="w-4 h-4 text-[#0f4c5c] shrink-0" />
                              <div className="min-w-0">
                                <div className="font-mono font-semibold text-slate-800 truncate">
                                  {photo.fileName}
                                </div>
                                <div className="text-[11px] text-slate-500 truncate">
                                  {photo.folderPath || 'Google Drive'}
                                </div>
                              </div>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    {r.patients.length > 0 && (
                      <div className="text-xs bg-slate-50 border border-slate-200 rounded-md p-2.5 space-y-1">
                        <div className="font-semibold text-slate-700">
                          Daftar Pasien Laporan Lama ({r.patients.length}):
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
                        <button
                          type="button"
                          onClick={() => openReportForBnbaEntry(r)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0f4c5c] rounded-md hover:bg-[#0a3642]"
                        >
                          <PanelLeft className="w-3.5 h-3.5" />
                          <span>
                            {targetCases > 0 && !bnbaComplete
                              ? `Isi BNBA (${targetCases} kartu + Foto)`
                              : 'Input BNBA (Lihat Foto)'}
                          </span>
                        </button>
                        {r.status !== 'diterima' && (
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => void onAcceptPmbReport(r)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0f4c5c] bg-white border border-[#0f4c5c]/40 rounded-md hover:bg-[#eef5f7] disabled:opacity-60"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Terima Angka Saja (W2)</span>
                          </button>
                        )}
                        {r.status === 'baru' && (
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => void onUpdatePmbStatus(r.id, { status: 'discarded' })}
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

      {/* ================= SUBTAB 3: PENGELOLA PMB & DRIVE ================= */}
      {subTab === 'manager' && (
        <PmbManagerPanel
          facilities={facilities}
          driveToken={driveToken}
          driveEmail={driveEmail}
          driveWebhookReady={driveWebhookReady}
          connectingDrive={connectingDrive}
          onConnectDrive={onConnectDrive}
          onDisconnectDrive={onDisconnectDrive}
          onFacilitiesChanged={onFacilitiesChanged}
          onOpenGalleryForFacility={(facilityId) => {
            setGalleryFacilityId(facilityId);
            setSubTab('gallery');
          }}
          onNotify={onNotify}
        />
      )}

      {/* ================= SUBTAB 4: GALERI ARSIP GOOGLE DRIVE ================= */}
      {subTab === 'gallery' && (
        <PmbDriveGalleryPanel
          facilities={facilities}
          selectedFacilityId={galleryFacilityId}
          onSelectFacilityId={setGalleryFacilityId}
          driveToken={driveToken}
          connectingDrive={connectingDrive}
          onConnectDrive={onConnectDrive}
          onOpenPhotos={(photos, startIndex, title) =>
            setViewer({
              photos,
              initialIndex: startIndex,
              title,
            })
          }
        />
      )}

      {/* Modal Pratinjau Foto Google Drive */}
      {viewer && (
        <DrivePhotoViewerModal
          photos={viewer.photos}
          initialIndex={viewer.initialIndex}
          title={viewer.title}
          driveToken={driveToken}
          onConnectDrive={onConnectDrive}
          onScanBlobWithAi={handleScanFromViewer}
          onClose={() => setViewer(null)}
        />
      )}
    </div>
  );
}
