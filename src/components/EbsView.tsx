import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  FileText,
  Printer,
  RefreshCw,
  Save,
  Search,
  Split,
  Trash2,
  Zap,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { SearchSelect } from './SearchSelect';
import {
  AGE_BUCKET_KEYS,
  HASIL_LAB_OPTIONS,
  KAB_KOTA_OPTIONS,
  PENYAKIT_EBS_OPTIONS,
  PROVINSI_OPTIONS,
  SKDR_STATUS_LABELS,
  STATUS_KEJADIAN_OPTIONS,
  SUMBER_INFORMASI_OPTIONS,
} from '../data/skdrCatalog';
import type {
  EbsFormPayload,
  EbsReportDoc,
  SkdrCaseRecord,
  SkdrSyncStatus,
  UnitProfile,
} from '../types';
import {
  computeDomisiliFromCases,
  downloadCsvFile,
  formatBnbaAsCsv,
  formatBnbaAsTsv,
  formatEbsFullCopyText,
  formatFaskesBreakdown,
  sumBuckets,
} from '../utils/surveillanceCopy';
import {
  collectUniqueDesaFromBnba,
  detectMissingFaskesInKronologi,
  detectStaleEbsKronologiCount,
  findUnlinkedNewCasesForEbs,
  getEbsReportFaskesScope,
  hasPendingSkdrUpdateFlag,
  mergeCasesIntoEbsDraft,
  normalizeFaskesKey,
  previewEbsFaskesSplit,
  rebuildEbsSummaryFromBnba,
  stripUpdateSkdrTag,
} from '../utils/ebsSyncCheck';
import { dmySortKey, formatAgeLabel, titleCasePlace } from '../utils/fileParser';
import { downloadEbsPdf } from '../utils/pdfExport';
import { scanTextForPotentialPii } from '../utils/videoBulletin';
import { isSbmEbsReport } from '../utils/sbmToEbs';
import {
  buildStandardKlbAndActions,
  findFaskesContact,
  formatPelaporLabel,
  inferSumberInformasiFromFaskes,
  normalizeFaskesContacts,
  resolvePelaporAndSource,
} from '../utils/faskesDirectory';
import { generateAiFormNarrative } from '../services/aiService';
import { CopyButton } from './CopyButton';
import { PrintEbsForm } from './PrintEbsForm';
import { SkdrAutoFillModal } from './SkdrAutoFillModal';
import { StaffAiNarrativePanel } from './StaffAiNarrativePanel';

interface EbsDraft {
  id?: string;
  nomorEbsResmi: string;
  tahun: number;
  minggu: number;
  skdrStatus: SkdrSyncStatus;
  skdrInputTanggal: string;
  catatanPetugas: string;
  payload: EbsFormPayload;
  linkedCaseIds: string[];
}

interface EbsViewProps {
  reports: EbsReportDoc[];
  cases: SkdrCaseRecord[];
  draft: EbsDraft | null;
  profile: UnitProfile;
  onSelectReport: (report: EbsReportDoc) => void;
  onUpdateDraft: (draft: EbsDraft) => void;
  onSaveDraft: (draft: EbsDraft) => Promise<void>;
  onQuickStatus: (
    report: EbsReportDoc,
    nextStatus: SkdrSyncStatus,
    nomorEbsResmi: string,
  ) => Promise<void>;
  onDeleteReport: (id: string) => Promise<void>;
  onSplitByFaskes: (draft: EbsDraft) => Promise<void>;
  onPrint: () => void;
  onNotify?: (text: string, kind?: 'ok' | 'err') => void;
  onGoToUpload: () => void;
  onGoToSettings?: () => void;
  onSaveProfile?: (next: UnitProfile) => Promise<void>;
  saving: boolean;
}

function StatusBadge({
  status,
  needsUpdate,
}: {
  status: SkdrSyncStatus;
  needsUpdate?: boolean;
}) {
  if (needsUpdate) {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-[#b45309]">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
        <span>Perlu update di SKDR</span>
      </span>
    );
  }
  const colorClass =
    status === 'sudah_diverifikasi'
      ? 'text-[#15803d]'
      : status === 'sudah_diinput'
        ? 'text-[#0f4c5c]'
        : 'text-[#b91c1c]';
  const Icon = status === 'belum_diinput' ? Clock : CheckCircle2;
  return (
    <span className={`inline-flex items-center gap-1 text-xs font-medium ${colorClass}`}>
      <Icon className="w-3.5 h-3.5 shrink-0" />
      <span>{SKDR_STATUS_LABELS[status]}</span>
    </span>
  );
}

export function EbsView({
  reports,
  cases,
  draft,
  profile,
  onSelectReport,
  onUpdateDraft,
  onSaveDraft,
  onQuickStatus,
  onDeleteReport,
  onSplitByFaskes,
  onPrint,
  onNotify,
  onGoToUpload,
  onGoToSettings,
  onSaveProfile,
  saving,
}: EbsViewProps) {
  const [filterStatus, setFilterStatus] = useState<'semua' | 'perlu_update' | SkdrSyncStatus>('semua');
  const [filterFaskes, setFilterFaskes] = useState('semua');
  const [archiveSearch, setArchiveSearch] = useState('');
  const [archiveOpen, setArchiveOpen] = useState(true);
  const [viewMode, setViewMode] = useState<'edit' | 'bnba' | 'preview'>('edit');
  const [includeBnbaPrint, setIncludeBnbaPrint] = useState(true);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [confirmSplit, setConfirmSplit] = useState(false);
  const [statusInputNo, setStatusInputNo] = useState('');
  const [showAutoFill, setShowAutoFill] = useState(false);
  const editorRef = useRef<HTMLElement>(null);

  const reportCheckMap = useMemo(() => {
    const m = new Map<
      string,
      {
        unlinkedExact: number;
        hasFlag: boolean;
        faskesLabel: string;
        faskesKeys: Set<string>;
        isPuskesmas: boolean;
        isMultiFaskes: boolean;
      }
    >();
    for (const r of reports) {
      const check = findUnlinkedNewCasesForEbs(r, cases);
      const scope = getEbsReportFaskesScope(r, cases);
      m.set(r.id, {
        unlinkedExact: check.exactDateCases.length,
        hasFlag: hasPendingSkdrUpdateFlag(r),
        faskesLabel: scope.label,
        faskesKeys: scope.keys,
        isPuskesmas: scope.isPuskesmas,
        isMultiFaskes: scope.isMultiFaskes,
      });
    }
    return m;
  }, [reports, cases]);

  const reportFaskesOptions = useMemo(() => {
    const map = new Map<string, { key: string; label: string; count: number }>();
    for (const r of reports) {
      const scope = getEbsReportFaskesScope(r, cases);
      for (const name of scope.names) {
        const key = normalizeFaskesKey(name);
        if (!key) continue;
        const prev = map.get(key) || { key, label: name, count: 0 };
        prev.count += 1;
        map.set(key, prev);
      }
    }
    return Array.from(map.values()).sort(
      (a, b) => b.count - a.count || a.label.localeCompare(b.label),
    );
  }, [reports, cases]);

  const needUpdateCount = useMemo(() => {
    let n = 0;
    for (const info of reportCheckMap.values()) {
      if (info.unlinkedExact > 0 || info.hasFlag) n += 1;
    }
    return n;
  }, [reportCheckMap]);

  const draftUnlinked = useMemo(() => {
    if (!draft) return { exactDateCases: [], sameWeekOtherCases: [], allCandidates: [] };
    return findUnlinkedNewCasesForEbs(
      {
        tanggalLaporan: draft.payload.tanggalLaporan,
        tahun: draft.tahun,
        minggu: draft.minggu,
        penyakitRumor: draft.payload.penyakitRumor,
        penyakitTerverifikasi: draft.payload.penyakitTerverifikasi,
        linkedCaseIds: draft.linkedCaseIds,
        payload: draft.payload,
      },
      cases,
    );
  }, [draft, cases]);

  const draftFaskesScope = useMemo(() => {
    if (!draft) return null;
    return getEbsReportFaskesScope(
      { linkedCaseIds: draft.linkedCaseIds, payload: draft.payload },
      cases,
    );
  }, [draft, cases]);

  const splitPreviewGroups = useMemo(() => {
    if (!draft || !draftFaskesScope?.isMultiFaskes) return [];
    return previewEbsFaskesSplit(draft, cases);
  }, [draft, draftFaskesScope?.isMultiFaskes, cases]);

  const draftNeedsUpdateFlag = useMemo(() => {
    if (!draft) return false;
    return hasPendingSkdrUpdateFlag({
      skdrStatus: draft.skdrStatus,
      catatanPetugas: draft.catatanPetugas,
      nomorEbsResmi: draft.nomorEbsResmi,
    });
  }, [draft]);

  const filteredReports = useMemo(() => {
    const q = archiveSearch.trim().toLowerCase();
    const list = reports.filter((r) => {
      const info = reportCheckMap.get(r.id);
      if (filterStatus === 'perlu_update') {
        if (!info || (info.unlinkedExact === 0 && !info.hasFlag)) return false;
      } else if (filterStatus !== 'semua' && r.skdrStatus !== filterStatus) {
        return false;
      }
      if (filterFaskes !== 'semua') {
        if (!info || !info.faskesKeys.has(filterFaskes)) return false;
      }
      if (q) {
        const sbmTag = isSbmEbsReport(r) ? 'sbm masyarakat' : '';
        const hay = `${r.penyakitRumor} ${r.tanggalLaporan} ${r.nomorEbsResmi || ''} w${r.minggu} ${info?.faskesLabel || ''} ${sbmTag}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    return [...list].sort(
      (a, b) =>
        dmySortKey(b.tanggalLaporan) - dmySortKey(a.tanggalLaporan) ||
        b.minggu - a.minggu,
    );
  }, [reports, filterStatus, filterFaskes, archiveSearch, reportCheckMap]);

  function updatePayload<K extends keyof EbsFormPayload>(key: K, value: EbsFormPayload[K]) {
    if (!draft) return;
    onUpdateDraft({
      ...draft,
      payload: {
        ...draft.payload,
        [key]: value,
      },
    });
  }

  function updateBucket(sex: 'pria' | 'wanita', bucket: (typeof AGE_BUCKET_KEYS)[number], raw: string) {
    if (!draft) return;
    const val = Math.max(0, parseInt(raw || '0', 10) || 0);
    onUpdateDraft({
      ...draft,
      payload: {
        ...draft.payload,
        [sex]: {
          ...draft.payload[sex],
          [bucket]: val,
        },
      },
    });
  }

  const totalPria = draft ? sumBuckets(draft.payload.pria) : 0;
  const totalWanita = draft ? sumBuckets(draft.payload.wanita) : 0;
  const totalGrid = totalPria + totalWanita;
  const ageMismatch = draft ? totalGrid !== Number(draft.payload.jumlahKasus) : false;

  const caseFaskesMap = useMemo(() => {
    const byId = new Map<string, string>();
    const byNameDate = new Map<string, string>();
    for (const c of cases) {
      const f = (c.namaFaskes || '').trim();
      if (!f) continue;
      if (c.idSkdr) byId.set(c.idSkdr, f);
      if (c.namaPasien && c.tglPeriksa) {
        byNameDate.set(`${c.namaPasien.trim().toLowerCase()}|${c.tglPeriksa}`, f);
      }
    }
    return { byId, byNameDate };
  }, [cases]);

  const fullCopyText = draft ? formatEbsFullCopyText(draft.payload, draft.nomorEbsResmi) : '';
  const bnbaList = useMemo(() => {
    const raw = draft?.payload.bnbaSnapshot || [];
    return raw.map((item) => {
      const fromId = item.idSkdr ? caseFaskesMap.byId.get(item.idSkdr) : undefined;
      const fromKey =
        item.namaPasien && item.tglPeriksa
          ? caseFaskesMap.byNameDate.get(`${item.namaPasien.trim().toLowerCase()}|${item.tglPeriksa}`)
          : undefined;
      const liveFaskes = fromId || fromKey || '';
      const nextFaskes = liveFaskes || (item.namaFaskes || '').trim();
      return nextFaskes ? { ...item, namaFaskes: nextFaskes } : item;
    });
  }, [draft?.payload.bnbaSnapshot, caseFaskesMap]);

  const bnbaFaskesSummary = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of bnbaList) {
      const label = (item.namaFaskes || '').trim() || 'Belum tercatat';
      counts.set(label, (counts.get(label) || 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [bnbaList]);

  const payloadWithEnrichedBnba = useMemo(() => {
    if (!draft) return null;
    if (!draft.payload.bnbaSnapshot || draft.payload.bnbaSnapshot.length === 0) return draft.payload;
    return { ...draft.payload, bnbaSnapshot: bnbaList };
  }, [draft, bnbaList]);

  const effectivePayload = draft ? payloadWithEnrichedBnba || draft.payload : null;
  const staleKronologiCount = effectivePayload
    ? detectStaleEbsKronologiCount(effectivePayload)
    : null;
  const missingFaskesInKronologi = effectivePayload
    ? detectMissingFaskesInKronologi(effectivePayload)
    : false;
  const bnbaTsvText = useMemo(
    () => (bnbaList.length > 0 ? formatBnbaAsTsv(bnbaList) : ''),
    [bnbaList],
  );

  function handleDownloadBnbaCsv() {
    if (!draft || bnbaList.length === 0) return;
    const diseaseSlug = draft.payload.penyakitRumor
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_');
    downloadCsvFile(
      `BNBA_EBS_${diseaseSlug}_${draft.payload.tanggalLaporan || 'arsip'}.csv`,
      formatBnbaAsCsv(bnbaList),
    );
  }

  async function handleDownloadPdf() {
    if (!draft || !payloadWithEnrichedBnba || exportingPdf) return;
    setExportingPdf(true);
    try {
      const filename = await downloadEbsPdf(
        payloadWithEnrichedBnba,
        profile,
        draft.nomorEbsResmi,
        includeBnbaPrint,
      );
      onNotify?.(`PDF berhasil diunduh: ${filename}`, 'ok');
    } catch (err) {
      onNotify?.(
        err instanceof Error ? `Gagal membuat PDF: ${err.message}` : 'Gagal membuat file PDF.',
        'err',
      );
    } finally {
      setExportingPdf(false);
    }
  }

  async function handleAiEbsNarrative(officerNote: string) {
    if (!draft || !effectivePayload) return;
    const syncedPayload =
      staleKronologiCount !== null || missingFaskesInKronologi
        ? rebuildEbsSummaryFromBnba(effectivePayload)
        : effectivePayload;
    const desaUnik = collectUniqueDesaFromBnba(syncedPayload.bnbaSnapshot || []);
    const sumberFaskes = formatFaskesBreakdown(syncedPayload.bnbaSnapshot || []);
    const syncedPria = sumBuckets(syncedPayload.pria);
    const syncedWanita = sumBuckets(syncedPayload.wanita);
    const effectiveTotal = Math.max(
      Number(syncedPayload.jumlahKasus) || 0,
      syncedPria + syncedWanita,
      (syncedPayload.bnbaSnapshot || []).length,
    );

    const fieldsToCheck = [
      syncedPayload.gejala,
      syncedPayload.informasiKronologi,
      syncedPayload.dataPendukung,
      syncedPayload.uraianPengendalianRisiko,
    ].join('\n');
    const piiHits = scanTextForPotentialPii(fieldsToCheck);
    if (piiHits.length > 0) {
      const labels = piiHits.map((h) => h.kind).join(', ');
      throw new Error(
        `Terdeteksi pola mirip data pribadi (${labels}) di isian narasi EBS. Mohon hapus terlebih dahulu sebelum memakai AI.`,
      );
    }
    const result = await generateAiFormNarrative({
      formType: 'ebs',
      officerNote,
      contextData: {
        penyakit: syncedPayload.penyakitTerverifikasi || syncedPayload.penyakitRumor,
        jumlahKasus: effectiveTotal,
        jumlahKematian: syncedPayload.jumlahKematian,
        statusKejadian: syncedPayload.statusKejadian,
        tanggalMulaiBergejala: syncedPayload.tanggalMulaiBergejala,
        tanggalDatangFaskes: syncedPayload.tanggalDatangFaskes,
        ringkasanUmurJk: `Laki-laki: ${syncedPria}, Perempuan: ${syncedWanita}`,
        sumberFaskes,
        desaTersebar: desaUnik.join(', '),
        gejalaSaatIni: syncedPayload.gejala,
        kronologiSaatIni: syncedPayload.informasiKronologi,
        dataPendukungSaatIni: syncedPayload.dataPendukung,
        pengendalianSaatIni: syncedPayload.uraianPengendalianRisiko,
        jenisTatalaksana: syncedPayload.jenisTatalaksana,
        hasilLab: syncedPayload.hasilLaboratorium,
      },
    });
    onUpdateDraft({
      ...draft,
      payload: {
        ...syncedPayload,
        gejala: result.gejala || syncedPayload.gejala,
        informasiKronologi: result.informasiKronologi || syncedPayload.informasiKronologi,
        dataPendukung: result.dataPendukung || syncedPayload.dataPendukung,
        uraianPengendalianRisiko:
          result.uraianPengendalianRisiko || syncedPayload.uraianPengendalianRisiko,
      },
    });
    onNotify?.('Isian narasi EBS dirapikan sesuai data terbaru dengan bahasa sederhana ala petugas.', 'ok');
  }

  function handleRefreshEbsSummary() {
    if (!draft || !effectivePayload) return;
    const refreshed = rebuildEbsSummaryFromBnba(effectivePayload);
    onUpdateDraft({
      ...draft,
      payload: refreshed,
    });
    onNotify?.(
      `Ringkasan gejala, kronologi & sumber faskes diperbarui ke ${refreshed.jumlahKasus} kasus terbaru. Jangan lupa klik Simpan.`,
      'ok',
    );
  }

  return (
    <div className="space-y-6">
      {/* Screen Workspace */}
      <div className="no-print grid grid-cols-1 lg:grid-cols-[280px_1fr] gap-5 items-start">
        {/* Left: Saved EBS Reports List (sticky on desktop, compact & collapsible on narrow screens) */}
        <aside className="bg-white border border-slate-200 rounded-lg overflow-hidden lg:sticky lg:top-[92px]">
          <div className="p-3.5 border-b border-slate-200">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-slate-900">Arsip Formulir EBS</h2>
                <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                  {reports.length} tersimpan ·{' '}
                  {reports.filter((r) => r.skdrStatus === 'belum_diinput').length} belum diinput
                  {needUpdateCount > 0 ? (
                    <span className="text-[#b45309] font-medium">
                      {' '}
                      · {needUpdateCount} perlu update
                    </span>
                  ) : null}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setArchiveOpen((v) => !v)}
                aria-label={archiveOpen ? 'Ciutkan arsip' : 'Tampilkan arsip'}
                className="lg:hidden inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded transition-colors shrink-0"
              >
                <span>{archiveOpen ? 'Ciutkan' : 'Lihat'}</span>
                {archiveOpen ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
            </div>

            <div className={`${archiveOpen ? 'block' : 'hidden lg:block'} mt-2.5 space-y-2`}>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={archiveSearch}
                  onChange={(e) => setArchiveSearch(e.target.value)}
                  placeholder="Cari penyakit, tgl, no EBS..."
                  className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                />
              </div>

              <div className="flex flex-wrap gap-1 bg-slate-100 p-1 rounded-md">
                {(
                  [
                    ['semua', 'Semua'],
                    ['belum_diinput', 'Belum'],
                    ['sudah_diinput', 'Sudah'],
                    ['perlu_update', needUpdateCount > 0 ? `Update (${needUpdateCount})` : 'Update'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setFilterStatus(key)}
                    className={`flex-1 px-1.5 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                      filterStatus === key
                        ? key === 'perlu_update'
                          ? 'bg-[#fffbeb] text-[#b45309] shadow-xs'
                          : 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {reportFaskesOptions.length > 1 && (
                <SearchSelect
                  value={filterFaskes}
                  onChange={(e) => setFilterFaskes(e.target.value)}
                  aria-label="Filter arsip EBS per faskes"
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                >
                  <option value="semua">Semua Faskes ({reports.length})</option>
                  {reportFaskesOptions.map((opt) => (
                    <option key={opt.key} value={opt.key}>
                      {opt.label} ({opt.count})
                    </option>
                  ))}
                </SearchSelect>
              )}
            </div>
          </div>

          <div className={archiveOpen ? 'block' : 'hidden lg:block'}>
            {filteredReports.length === 0 ? (
              <div className="p-5 text-center">
                <FileText className="w-6 h-6 text-slate-300 mx-auto" />
                <p className="mt-2 text-xs text-slate-600">
                  {archiveSearch
                    ? 'Tidak ada arsip yang cocok dengan pencarian.'
                    : 'Belum ada formulir EBS di daftar ini.'}
                </p>
                {!archiveSearch && (
                  <button
                    type="button"
                    onClick={onGoToUpload}
                    className="mt-3 px-3 py-1.5 text-xs font-medium text-[#0f4c5c] border border-[#0f4c5c]/30 rounded-md hover:bg-[#eef5f7] transition-colors"
                  >
                    Pilih kasus dari Upload &amp; Kasus
                  </button>
                )}
              </div>
            ) : (
              <ul className="divide-y divide-slate-200 max-h-[240px] lg:max-h-[calc(100vh-290px)] overflow-y-auto">
                {filteredReports.map((r) => {
                  const isSelected = draft?.id === r.id;
                  const info = reportCheckMap.get(r.id);
                  return (
                    <li key={r.id}>
                      <button
                        type="button"
                        onClick={() => {
                          onSelectReport(r);
                          setStatusInputNo(r.nomorEbsResmi || '');
                          setConfirmSplit(false);
                          if (window.innerWidth < 1024) {
                            setArchiveOpen(false);
                            window.setTimeout(() => {
                              editorRef.current?.scrollIntoView({
                                behavior: 'smooth',
                                block: 'start',
                              });
                            }, 50);
                          }
                        }}
                        className={`w-full text-left px-3.5 py-2.5 transition-colors ${
                          isSelected ? 'bg-[#eef5f7]' : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-sm font-semibold text-slate-900 leading-snug">
                            {r.penyakitRumor}
                          </span>
                          <span className="text-xs font-mono text-slate-500 tabular-nums shrink-0">
                            {r.jumlahKasus} kss
                          </span>
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                          {r.tanggalLaporan} · W{r.minggu}
                          {r.nomorEbsResmi ? ` · ${r.nomorEbsResmi}` : ''}
                        </div>
                        {(info?.faskesLabel || isSbmEbsReport(r)) && (
                          <div className="mt-1 flex flex-wrap items-center gap-1">
                            {isSbmEbsReport(r) && (
                              <span className="inline-block px-1.5 py-0.5 text-[10px] font-semibold rounded border leading-tight bg-[#ecfdf5] text-[#047857] border-[#a7f3d0]">
                                SBM
                              </span>
                            )}
                            {info?.faskesLabel && (
                              <span
                                className={`inline-block px-1.5 py-0.5 text-[10px] font-medium rounded border leading-tight ${
                                  info.isPuskesmas
                                    ? 'bg-[#eef5f7] text-[#0f4c5c] border-[#cbdce1]'
                                    : 'bg-[#fffbeb] text-[#92400e] border-[#fde68a]'
                                }`}
                              >
                                {info.faskesLabel}
                              </span>
                            )}
                          </div>
                        )}
                        <div className="mt-1 flex items-center justify-between gap-2">
                          <StatusBadge
                            status={r.skdrStatus}
                            needsUpdate={Boolean(info?.hasFlag)}
                          />
                          {r.skdrStatus === 'belum_diinput' && (
                            <span
                              role="button"
                              tabIndex={0}
                              onClick={(e) => {
                                e.stopPropagation();
                                onQuickStatus(r, 'sudah_diinput', r.nomorEbsResmi || statusInputNo);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.stopPropagation();
                                  onQuickStatus(r, 'sudah_diinput', r.nomorEbsResmi || statusInputNo);
                                }
                              }}
                              className="text-xs font-medium text-[#0f4c5c] hover:underline whitespace-nowrap"
                            >
                              {reportCheckMap.get(r.id)?.hasFlag
                                ? 'Sudah diupdate'
                                : 'Tandai sudah input'}
                            </span>
                          )}
                        </div>
                        {(reportCheckMap.get(r.id)?.unlinkedExact || 0) > 0 && (
                          <div className="mt-1.5 inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-[#b45309] bg-[#fffbeb] border border-[#fde68a] rounded">
                            <AlertTriangle className="w-3 h-3 shrink-0" />
                            <span>
                              Ada +{reportCheckMap.get(r.id)?.unlinkedExact} kasus tgl ini
                            </span>
                          </div>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </aside>

        {/* Right: Editor / Monochrome Preview */}
        <section
          ref={editorRef}
          className="bg-white border border-slate-200 rounded-lg min-w-0 scroll-mt-[84px]"
        >
          {!draft ? (
            <div className="p-10 text-center">
              <FileText className="w-10 h-10 text-slate-300 mx-auto" />
              <h3 className="mt-3 text-base font-semibold text-slate-900">
                Belum ada formulir EBS yang dibuka
              </h3>
              <p className="mt-1 text-sm text-slate-500 max-w-md mx-auto">
                Pilih satu arsip di sebelah kiri, atau buka menu Upload &amp; Kasus lalu klik
                &ldquo;Buat EBS&rdquo; pada kasus maupun kelompok penyakit.
              </p>
              <button
                type="button"
                onClick={onGoToUpload}
                className="mt-4 px-4 py-2 text-sm font-medium text-white bg-[#0f4c5c] rounded-md hover:bg-[#0a3642] transition-colors"
              >
                Buka Upload &amp; Kasus
              </button>
            </div>
          ) : (
            <>
              {/* Toolbar (sticky so Isi & Salin / Data BNBA / Pratinjau Cetak stay visible while scrolling) */}
              <div className="sticky top-[61px] lg:top-[76px] z-10 bg-white rounded-t-lg px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <div className="inline-flex bg-slate-100 p-1 rounded-md">
                    <button
                      type="button"
                      onClick={() => setViewMode('edit')}
                      className={`px-3 py-1 text-xs font-medium rounded whitespace-nowrap transition-colors ${
                        viewMode === 'edit'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Isi &amp; Salin
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode('bnba')}
                      className={`px-3 py-1 text-xs font-medium rounded whitespace-nowrap transition-colors tabular-nums ${
                        viewMode === 'bnba'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Data BNBA ({bnbaList.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode('preview')}
                      className={`px-3 py-1 text-xs font-medium rounded whitespace-nowrap transition-colors ${
                        viewMode === 'preview'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Pratinjau Cetak (Hitam-Putih)
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAutoFill(true)}
                    title="Auto-isi formulir EBS di skdr.kemkes.go.id (Ekstensi Chrome & Script Console)"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0f4c5c] rounded-md hover:bg-[#0a3642] transition-colors whitespace-nowrap"
                  >
                    <Zap className="w-3.5 h-3.5" />
                    <span>Auto-Isi SKDR</span>
                  </button>
                  <CopyButton text={fullCopyText} label="Salin Semua" />
                  <button
                    type="button"
                    disabled={exportingPdf}
                    onClick={() => void handleDownloadPdf()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0f4c5c] bg-[#eef5f7] border border-[#0f4c5c]/30 rounded-md hover:bg-[#dcebef] transition-colors whitespace-nowrap disabled:opacity-60"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{exportingPdf ? 'Membuat PDF...' : 'Unduh PDF'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onPrint}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Cetak</span>
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => onSaveDraft(draft)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-[#0f4c5c] rounded-md hover:bg-[#0a3642] transition-colors whitespace-nowrap disabled:opacity-60"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{saving ? 'Menyimpan...' : 'Simpan'}</span>
                  </button>
                  {draft.id && (
                    <button
                      type="button"
                      onClick={() => onDeleteReport(draft.id!)}
                      title="Hapus formulir EBS ini"
                      className="inline-flex items-center justify-center p-1.5 text-slate-400 hover:text-[#b91c1c] rounded-md transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              {/* Penanda Status Input ke Web SKDR Resmi */}
              <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Penanda Input Web SKDR
                  </label>
                  <SearchSelect
                    value={draft.skdrStatus}
                    onChange={(e) => {
                      const next = e.target.value as SkdrSyncStatus;
                      const today = new Date();
                      const dmy = `${String(today.getDate()).padStart(2, '0')}-${String(today.getMonth() + 1).padStart(2, '0')}-${today.getFullYear()}`;
                      onUpdateDraft({
                        ...draft,
                        skdrStatus: next,
                        skdrInputTanggal:
                          next !== 'belum_diinput' && !draft.skdrInputTanggal
                            ? dmy
                            : draft.skdrInputTanggal,
                        catatanPetugas:
                          next === 'belum_diinput'
                            ? draft.catatanPetugas
                            : stripUpdateSkdrTag(draft.catatanPetugas),
                      });
                    }}
                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                  >
                    <option value="belum_diinput">Belum diinput ke SKDR</option>
                    <option value="sudah_diinput">Sudah diinput ke SKDR</option>
                    <option value="sudah_diverifikasi">Sudah diverifikasi SKDR</option>
                  </SearchSelect>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    No. EBS dari Web SKDR
                  </label>
                  <input
                    type="text"
                    value={draft.nomorEbsResmi}
                    onChange={(e) => onUpdateDraft({ ...draft, nomorEbsResmi: e.target.value })}
                    placeholder="Contoh: EBS-3207-2026-001"
                    className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Tanggal Input SKDR
                  </label>
                  <input
                    type="text"
                    value={draft.skdrInputTanggal}
                    onChange={(e) => onUpdateDraft({ ...draft, skdrInputTanggal: e.target.value })}
                    placeholder="DD-MM-YYYY"
                    className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Catatan Petugas
                  </label>
                  <input
                    type="text"
                    value={draft.catatanPetugas}
                    onChange={(e) => onUpdateDraft({ ...draft, catatanPetugas: e.target.value })}
                    placeholder="Sudah lapor WA Dinkes..."
                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                  />
                </div>
              </div>

              {/* Peringatan Kasus Baru Susulan (khusus tanggal laporan yang sama) */}
              {draftUnlinked.exactDateCases.length > 0 && (
                <div className="px-5 py-3.5 bg-[#fffbeb] border-b border-[#fde68a] space-y-2.5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <AlertTriangle className="w-4 h-4 text-[#b45309] shrink-0 mt-0.5" />
                      <div className="text-xs text-slate-800 space-y-0.5">
                        <div className="font-semibold text-[#92400e]">
                          Ada +{draftUnlinked.exactDateCases.length} kasus{' '}
                          {draft.payload.penyakitRumor} baru di tanggal{' '}
                          {draft.payload.tanggalLaporan}
                        </div>
                        <p className="text-[#92400e]/90">
                          Kasus berikut berada pada <strong>tanggal yang sama</strong>
                          {draftFaskesScope?.label ? (
                            <>
                              {' '}
                              untuk faskes <strong>{draftFaskesScope.label}</strong>
                            </>
                          ) : null}{' '}
                          tetapi belum masuk formulir EBS ini (kasus dari tanggal atau faskes lain
                          tidak ikut digabung). Total akan berubah dari{' '}
                          <strong>{draft.payload.jumlahKasus}</strong> menjadi{' '}
                          <strong>
                            {draft.payload.jumlahKasus + draftUnlinked.exactDateCases.length}
                          </strong>{' '}
                          kasus.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const { updatedDraft, addedCount, wasAlreadySubmitted } =
                          mergeCasesIntoEbsDraft(draft, draftUnlinked.exactDateCases);
                        if (addedCount > 0) {
                          onUpdateDraft(updatedDraft);
                          onNotify?.(
                            `+${addedCount} kasus tgl ${draft.payload.tanggalLaporan} digabungkan & ringkasan kronologi/gejala ikut diperbarui.${
                              wasAlreadySubmitted
                                ? ' Formulir ditandai Perlu Update di SKDR — klik Simpan lalu sesuaikan di skdr.kemenkes.go.id.'
                                : ' Jangan lupa klik Simpan.'
                            }`,
                            'ok',
                          );
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-[#b45309] rounded-md hover:bg-[#92400e] transition-colors whitespace-nowrap shrink-0"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>
                        Tambahkan {draftUnlinked.exactDateCases.length} Kasus Tgl{' '}
                        {draft.payload.tanggalLaporan}
                      </span>
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5 pl-6">
                    {draftUnlinked.exactDateCases.slice(0, 10).map((c) => (
                      <span
                        key={c.id}
                        className="px-2 py-0.5 text-[11px] bg-white border border-[#fde68a] text-slate-700 rounded tabular-nums"
                      >
                        <strong>{c.inisial}</strong> · {formatAgeLabel(c)}/{c.jenisKelamin || '-'}{' '}
                        · {c.tglPeriksa}
                        {c.kelurahan ? ` · ${titleCasePlace(c.kelurahan)}` : ''}
                        {c.namaFaskes ? ` · ${c.namaFaskes}` : ''}
                      </span>
                    ))}
                    {draftUnlinked.exactDateCases.length > 10 && (
                      <span className="px-2 py-0.5 text-[11px] text-[#92400e]">
                        +{draftUnlinked.exactDateCases.length - 10} lainnya
                      </span>
                    )}
                  </div>
                </div>
              )}

              {draftNeedsUpdateFlag && (
                <div className="px-5 py-2.5 bg-[#fffbeb] border-b border-[#fde68a] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-start gap-2 text-xs text-[#92400e] min-w-0">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <div className="space-y-0.5">
                      <div>
                        <strong>Perlu disesuaikan di skdr.kemenkes.go.id</strong>
                        {draft.nomorEbsResmi ? ` (No. EBS: ${draft.nomorEbsResmi})` : ''}. Setelah
                        selesai memperbarui data di web SKDR, klik tombol di kanan.
                      </div>
                      {stripUpdateSkdrTag(draft.catatanPetugas) && (
                        <div className="text-[11px] font-medium text-slate-800">
                          {stripUpdateSkdrTag(draft.catatanPetugas)}
                        </div>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const today = new Date();
                      const dmy = `${String(today.getDate()).padStart(2, '0')}-${String(today.getMonth() + 1).padStart(2, '0')}-${today.getFullYear()}`;
                      onUpdateDraft({
                        ...draft,
                        skdrStatus: 'sudah_diinput',
                        skdrInputTanggal: dmy,
                        catatanPetugas: stripUpdateSkdrTag(draft.catatanPetugas),
                      });
                      onNotify?.(
                        'Ditandai sudah diperbarui di SKDR. Jangan lupa klik Simpan.',
                        'ok',
                      );
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium text-white bg-[#0f4c5c] rounded-md hover:bg-[#0a3642] transition-colors whitespace-nowrap"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Tandai Sudah Diperbarui</span>
                  </button>
                </div>
              )}

              {splitPreviewGroups.length > 1 && (
                <div className="px-5 py-3 bg-[#eef5f7] border-b border-[#cbdce1] flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5 text-xs text-slate-800 min-w-0">
                    <Split className="w-4 h-4 text-[#0f4c5c] shrink-0 mt-0.5" />
                    <div className="space-y-0.5">
                      <div className="font-semibold text-[#0f4c5c]">
                        Arsip gabungan ({splitPreviewGroups.length} faskes):{' '}
                        {splitPreviewGroups.map((g) => `${g.faskesLabel} (${g.count})`).join(' · ')}
                      </div>
                      <p className="text-slate-600">
                        Bisa dipisahkan jadi {splitPreviewGroups.length} formulir EBS terpisah.
                        Status &amp; No. EBS lama tetap terjaga pada formulir Puskesmas, sedangkan
                        klinik lain dibuat terpisah berstatus <em>Belum diinput</em>.
                      </p>
                    </div>
                  </div>
                  {!confirmSplit ? (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => setConfirmSplit(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#0f4c5c] rounded-md hover:bg-[#0a3642] transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
                    >
                      <Split className="w-3.5 h-3.5" />
                      <span>Pisahkan jadi {splitPreviewGroups.length} Formulir</span>
                    </button>
                  ) : (
                    <div className="inline-flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => {
                          setConfirmSplit(false);
                          void onSplitByFaskes(draft);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#0f4c5c] rounded-md hover:bg-[#0a3642] transition-colors whitespace-nowrap disabled:opacity-60"
                      >
                        <span>{saving ? 'Memisahkan...' : 'Ya, Pisahkan Sekarang'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => setConfirmSplit(false)}
                        className="px-2.5 py-1.5 text-xs text-slate-600 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
                      >
                        Batal
                      </button>
                    </div>
                  )}
                </div>
              )}

              {viewMode === 'preview' ? (
                <div className="p-6 bg-slate-100 overflow-x-auto space-y-3">
                  <div className="max-w-[780px] mx-auto flex flex-wrap items-center justify-between gap-2 bg-white border border-slate-200 rounded-md px-3.5 py-2">
                    <span className="text-xs text-slate-600">
                      Jika dialog <strong>Cetak</strong> tidak terbuka di pratinjau, gunakan tombol{' '}
                      <strong>Unduh PDF</strong> untuk menyimpan dokumen hitam-putih A4.
                    </span>
                    <div className="flex flex-wrap items-center gap-3">
                      {bnbaList.length > 0 && (
                        <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={includeBnbaPrint}
                            onChange={(e) => setIncludeBnbaPrint(e.target.checked)}
                            className="rounded border-slate-300 text-[#0f4c5c] focus:ring-[#0f4c5c]"
                          />
                          <span>Sertakan BNBA ({bnbaList.length})</span>
                        </label>
                      )}
                      <button
                        type="button"
                        disabled={exportingPdf}
                        onClick={() => void handleDownloadPdf()}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-[#0f4c5c] bg-[#eef5f7] border border-[#0f4c5c]/30 rounded hover:bg-[#dcebef] transition-colors whitespace-nowrap disabled:opacity-60"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>{exportingPdf ? 'Membuat PDF...' : 'Unduh PDF'}</span>
                      </button>
                    </div>
                  </div>
                  <div className="max-w-[780px] mx-auto bg-white border border-black p-8 shadow-xs">
                    <PrintEbsForm
                      payload={payloadWithEnrichedBnba || draft.payload}
                      profile={profile}
                      nomorEbsResmi={draft.nomorEbsResmi}
                      includeBnba={includeBnbaPrint}
                    />
                  </div>
                </div>
              ) : viewMode === 'bnba' ? (
                <div className="p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">
                        Arsip By Name By Address (BNBA)
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                        {bnbaList.length > 0
                          ? `${bnbaList.length} kasus ikut tersimpan rapi di arsip EBS ini saat disimpan.`
                          : 'Belum ada lampiran BNBA pada formulir EBS lama ini. Buat ulang dari menu Upload & Kasus agar BNBA otomatis terlampir.'}
                      </p>
                      {bnbaList.length > 0 && bnbaFaskesSummary.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                          {bnbaFaskesSummary.map(([faskes, count]) => {
                            const isPuskesmas = /^pkm|puskesmas/i.test(faskes);
                            return (
                              <span
                                key={faskes}
                                className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded border tabular-nums ${
                                  isPuskesmas
                                    ? 'bg-[#eef5f7] text-[#0f4c5c] border-[#d1e3e8]'
                                    : faskes === 'Belum tercatat'
                                      ? 'bg-slate-50 text-slate-500 border-slate-200'
                                      : 'bg-[#fffbeb] text-[#92400e] border-[#fde68a]'
                                }`}
                              >
                                <span>{faskes}</span>
                                <span className="font-mono font-semibold">{count}</span>
                              </span>
                            );
                          })}
                        </div>
                      )}
                    </div>
                    {bnbaList.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 mr-1 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={includeBnbaPrint}
                            onChange={(e) => setIncludeBnbaPrint(e.target.checked)}
                            className="rounded border-slate-300 text-[#0f4c5c] focus:ring-[#0f4c5c]"
                          />
                          <span>Ikut cetak</span>
                        </label>
                        <CopyButton compact label="Salin BNBA (Excel)" text={bnbaTsvText} />
                        <button
                          type="button"
                          onClick={handleDownloadBnbaCsv}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Unduh CSV</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {bnbaList.length > 0 && (
                    <div className="overflow-x-auto border border-slate-200 rounded-md">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead className="bg-slate-50 text-slate-600">
                          <tr className="border-b border-slate-200">
                            <th className="py-2 px-2.5 font-medium text-center">No</th>
                            <th className="py-2 px-2.5 font-medium whitespace-nowrap">Tgl / Mgg / Faskes</th>
                            <th className="py-2 px-2.5 font-medium">Nama Lengkap / eRM</th>
                            <th className="py-2 px-2.5 font-medium text-center">L/P</th>
                            <th className="py-2 px-2.5 font-medium text-center">Umur</th>
                            <th className="py-2 px-2.5 font-medium">Alamat Lengkap / Telp</th>
                            <th className="py-2 px-2.5 font-medium">Penyakit / ICD-X</th>
                            <th className="py-2 px-2.5 font-medium">Keluhan, Vital &amp; Terapi</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {bnbaList.map((b) => (
                            <tr key={`${b.idSkdr}-${b.no}`} className="hover:bg-slate-50">
                              <td className="py-2 px-2.5 text-center font-mono tabular-nums align-top text-slate-500">
                                {b.no}
                              </td>
                              <td className="py-2 px-2.5 align-top whitespace-nowrap text-slate-700">
                                <div className="font-mono tabular-nums">{b.tglPeriksa}</div>
                                <div className="font-mono tabular-nums text-slate-400">W{b.minggu}/{b.tahun}</div>
                                {b.namaFaskes ? (
                                  <div
                                    className={`mt-1 text-[11px] font-medium leading-tight whitespace-normal max-w-[140px] ${
                                      /^pkm|puskesmas/i.test(b.namaFaskes)
                                        ? 'text-[#0f4c5c]'
                                        : 'text-[#b45309]'
                                    }`}
                                  >
                                    {b.namaFaskes}
                                  </div>
                                ) : (
                                  <div className="mt-1 text-[10px] text-slate-400">Faskes -</div>
                                )}
                              </td>
                              <td className="py-2 px-2.5 align-top">
                                <div className="font-medium text-slate-900">{b.namaPasien}</div>
                                {b.noErm && (
                                  <div className="text-slate-500 font-mono">eRM: {b.noErm}</div>
                                )}
                                {b.nikMasked && (
                                  <div className="text-slate-400 font-mono">NIK: {b.nikMasked}</div>
                                )}
                              </td>
                              <td className="py-2 px-2.5 text-center align-top text-slate-700">
                                {b.jenisKelamin || '-'}
                              </td>
                              <td className="py-2 px-2.5 text-center align-top whitespace-nowrap tabular-nums text-slate-700">
                                {b.umur}
                              </td>
                              <td className="py-2 px-2.5 align-top max-w-[230px]">
                                <div className="text-slate-700">{b.alamatLengkap}</div>
                                {b.noTelp && (
                                  <div className="text-slate-500 font-mono mt-0.5">{b.noTelp}</div>
                                )}
                              </td>
                              <td className="py-2 px-2.5 align-top">
                                <div className="font-medium text-slate-900">{b.kasus}</div>
                                {b.icdX && (
                                  <div className="text-slate-500 font-mono">{b.icdX}</div>
                                )}
                              </td>
                              <td className="py-2 px-2.5 align-top max-w-[260px] text-slate-600 space-y-0.5">
                                {b.keluhanUtama && <div>{b.keluhanUtama}</div>}
                                {b.tandaVital && (
                                  <div className="text-slate-500">{b.tandaVital}</div>
                                )}
                                {b.terapi && (
                                  <div className="text-slate-700">Tx: {b.terapi}</div>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              ) : (
                <div className="p-6 space-y-6">
                  {/* BAGIAN I */}
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 pb-2 border-b border-slate-200">
                      Bagian I. Informasi Dasar
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 mt-4">
                      <div>
                        <label className="block text-xs text-slate-600 mb-1">Tanggal Laporan</label>
                        <input
                          type="text"
                          value={draft.payload.tanggalLaporan}
                          onChange={(e) => updatePayload('tanggalLaporan', e.target.value)}
                          className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-600 mb-1">Tanggal Rumor Diketahui *</label>
                        <input
                          type="text"
                          value={draft.payload.tanggalRumorDiketahui}
                          onChange={(e) => updatePayload('tanggalRumorDiketahui', e.target.value)}
                          className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-600 mb-1">Status Kejadian</label>
                        <SearchSelect
                          value={draft.payload.statusKejadian}
                          onChange={(e) => updatePayload('statusKejadian', e.target.value)}
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                        >
                          {STATUS_KEJADIAN_OPTIONS.map((opt) => (
                            <option key={opt} value={opt}>{opt}</option>
                          ))}
                        </SearchSelect>
                      </div>
                      <div>
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <label className="block text-xs text-slate-600">
                            Nama &amp; Institusi Pelapor *
                          </label>
                          {onGoToSettings && (
                            <button
                              type="button"
                              onClick={onGoToSettings}
                              className="text-[11px] font-medium text-[#0f4c5c] hover:underline whitespace-nowrap"
                            >
                              Kelola Faskes
                            </button>
                          )}
                        </div>
                        {normalizeFaskesContacts(profile.faskesContacts).length > 0 && (
                          <div className="mb-1.5">
                            <SearchSelect
                              value=""
                              placeholder="Ambil cepat dari Direktori Faskes..."
                              onChange={(e) => {
                                const picked = normalizeFaskesContacts(profile.faskesContacts).find(
                                  (c) => c.id === e.target.value,
                                );
                                if (!picked) return;
                                onUpdateDraft({
                                  ...draft,
                                  payload: {
                                    ...draft.payload,
                                    namaInstitusiPelapor: formatPelaporLabel(picked),
                                    noHpPelapor: picked.noHp || draft.payload.noHpPelapor,
                                    sumberInformasi:
                                      picked.sumberInformasi || draft.payload.sumberInformasi,
                                    sumberVerifikasi: 'Petugas Puskesmas',
                                  },
                                });
                                onNotify?.(
                                  `Pelapor diisi dari "${picked.namaFaskes}" (${picked.sumberInformasi}).`,
                                  'ok',
                                );
                              }}
                              className="w-full px-2.5 py-1.5 text-xs border border-[#0f4c5c]/30 bg-[#eef5f7] text-[#0f4c5c] rounded-md"
                            >
                              <option value="">-- Ambil cepat dari Direktori Faskes --</option>
                              {normalizeFaskesContacts(profile.faskesContacts).map((c) => (
                                <option key={c.id} value={c.id}>
                                  {formatPelaporLabel(c)} ({c.sumberInformasi})
                                </option>
                              ))}
                            </SearchSelect>
                          </div>
                        )}
                        <div className="flex gap-1.5">
                          <input
                            type="text"
                            value={draft.payload.namaInstitusiPelapor}
                            onChange={(e) => updatePayload('namaInstitusiPelapor', e.target.value)}
                            placeholder="Demmy - Klinik Assyifa"
                            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                          />
                          <CopyButton compact label="Salin" text={draft.payload.namaInstitusiPelapor} />
                        </div>
                      </div>
                      <div>
                        {(() => {
                          const faskesTarget =
                            (draftFaskesScope?.label || '').trim() ||
                            (draft.payload.unitPelapor || '').trim() ||
                            profile.unitPelapor ||
                            'PKM. CIMARAGAS';
                          const isPkm = /\bpkm\b|puskesmas/i.test(faskesTarget);
                          const contacts = normalizeFaskesContacts(profile.faskesContacts);
                          const matched =
                            findFaskesContact(faskesTarget, contacts) ||
                            findFaskesContact(draft.payload.namaInstitusiPelapor || '', contacts);
                          const resolved = resolvePelaporAndSource(faskesTarget, profile);
                          const savedDefaultHp = (matched?.noHp || (isPkm ? profile.noHpPelapor : '') || resolved.noHpPelapor || '').trim();
                          const currentHp = (draft.payload.noHpPelapor || '').trim();
                          const draftNamaPelapor = draft.payload.namaInstitusiPelapor || '';
                          const draftSumberInfo = draft.payload.sumberInformasi || '';
                          const canSaveDefault =
                            Boolean(onSaveProfile) &&
                            Boolean(currentHp) &&
                            currentHp !== savedDefaultHp;
                          const canApplyDefault = !currentHp && Boolean(savedDefaultHp);

                          async function handleSaveDefaultHp() {
                            if (!onSaveProfile || !currentHp) return;
                            const nextContacts = matched
                              ? contacts.map((c) =>
                                  c.id === matched.id ? { ...c, noHp: currentHp } : c,
                                )
                              : [
                                  ...contacts,
                                  {
                                    id: `fk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
                                    namaFaskes: faskesTarget.slice(0, 120),
                                    namaKontak: (
                                      draftNamaPelapor.split(/\s+-\s+/)[0]?.trim() ||
                                      (isPkm ? profile.namaPelapor || '' : '')
                                    ).slice(0, 80),
                                    noHp: currentHp.slice(0, 30),
                                    sumberInformasi:
                                      draftSumberInfo ||
                                      inferSumberInformasiFromFaskes(faskesTarget),
                                  },
                                ];
                            await onSaveProfile({
                              ...profile,
                              noHpPelapor: isPkm ? currentHp.slice(0, 30) : profile.noHpPelapor,
                              faskesContacts: nextContacts,
                            });
                            onNotify?.(
                              `Nomor ${currentHp} disimpan sebagai default untuk "${faskesTarget}". Laporan berikutnya terisi otomatis.`,
                              'ok',
                            );
                          }

                          return (
                            <>
                              <div className="flex items-center justify-between gap-2 mb-1">
                                <label className="block text-xs text-slate-600">
                                  No. HP / WA Pelapor
                                </label>
                                {canSaveDefault && (
                                  <button
                                    type="button"
                                    disabled={saving}
                                    onClick={() => void handleSaveDefaultHp()}
                                    className="text-[11px] font-medium text-[#0f4c5c] hover:underline whitespace-nowrap disabled:opacity-50"
                                  >
                                    Simpan sbg Default {isPkm ? 'PKM' : faskesTarget.slice(0, 18)}
                                  </button>
                                )}
                              </div>
                              <div className="flex gap-1.5">
                                <input
                                  type="text"
                                  value={draft.payload.noHpPelapor}
                                  onChange={(e) => updatePayload('noHpPelapor', e.target.value)}
                                  placeholder={savedDefaultHp || '08xxxxxxxxxx'}
                                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
                                />
                                <CopyButton compact label="Salin" text={draft.payload.noHpPelapor} />
                              </div>
                              {canApplyDefault && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    updatePayload('noHpPelapor', savedDefaultHp);
                                    onNotify?.(
                                      `No. HP default "${faskesTarget}" (${savedDefaultHp}) diterapkan.`,
                                      'ok',
                                    );
                                  }}
                                  className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-[#0f4c5c] bg-[#eef5f7] border border-[#0f4c5c]/25 rounded hover:bg-[#dcebef] transition-colors"
                                >
                                  Pakai tersimpan: <span className="font-mono">{savedDefaultHp}</span>
                                </button>
                              )}
                            </>
                          );
                        })()}
                      </div>
                      <div>
                        <label className="block text-xs text-slate-600 mb-1">Unit Pelapor *</label>
                        <input
                          type="text"
                          value={draft.payload.unitPelapor}
                          onChange={(e) => updatePayload('unitPelapor', e.target.value)}
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-600 mb-1">Sumber Informasi</label>
                        <SearchSelect
                          value={draft.payload.sumberInformasi}
                          onChange={(e) => updatePayload('sumberInformasi', e.target.value)}
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                        >
                          {SUMBER_INFORMASI_OPTIONS.map((opt) => (
                            <option key={opt} value={opt}>{opt}</option>
                          ))}
                        </SearchSelect>
                      </div>
                      <div>
                        <label className="block text-xs text-slate-600 mb-1">Sumber Verifikasi</label>
                        <SearchSelect
                          value={draft.payload.sumberVerifikasi}
                          onChange={(e) => updatePayload('sumberVerifikasi', e.target.value)}
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                        >
                          {SUMBER_INFORMASI_OPTIONS.map((opt) => (
                            <option key={opt} value={opt}>{opt}</option>
                          ))}
                        </SearchSelect>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-xs text-slate-600 mb-1">14. Provinsi Domisili</label>
                          <SearchSelect
                            value={draft.payload.provinsiDomisili}
                            onChange={(e) => updatePayload('provinsiDomisili', e.target.value)}
                            placeholder="Kosongkan jika campuran"
                            className="w-full px-2 py-2 text-xs border border-slate-300 rounded-md bg-white"
                          >
                            <option value="">-- Kosong (luar / campuran) --</option>
                            {PROVINSI_OPTIONS.map((opt) => (
                              <option key={opt} value={opt}>{opt}</option>
                            ))}
                          </SearchSelect>
                        </div>
                        <div>
                          <label className="block text-xs text-slate-600 mb-1">15. Kab/Kota Domisili</label>
                          <SearchSelect
                            value={draft.payload.kabKotaDomisili}
                            onChange={(e) => updatePayload('kabKotaDomisili', e.target.value)}
                            placeholder="Kosongkan jika campuran"
                            className="w-full px-2 py-2 text-xs border border-slate-300 rounded-md bg-white"
                          >
                            <option value="">-- Kosong (luar / campuran) --</option>
                            {KAB_KOTA_OPTIONS.map((opt) => (
                              <option key={opt} value={opt}>{opt}</option>
                            ))}
                          </SearchSelect>
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs text-slate-600 mb-1">16. Kecamatan Domisili Kasus</label>
                        <input
                          type="text"
                          value={draft.payload.kecamatanDomisili || ''}
                          onChange={(e) => updatePayload('kecamatanDomisili', e.target.value)}
                          placeholder="Otomatis Cimaragas jika dalam wilayah (kosong jika campuran)"
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                        />
                      </div>
                      <div className="md:col-span-2 lg:col-span-3">
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                          <label className="text-xs font-medium text-slate-700">
                            17. Alamat Domisili Kasus <span className="text-slate-400 font-normal">(mix dari BNBA)</span>
                          </label>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                const linkedSet = new Set(draft.linkedCaseIds || []);
                                const matchedCases = cases.filter((c) => linkedSet.has(c.id));
                                const fallbackCases =
                                  matchedCases.length > 0
                                    ? matchedCases
                                    : (draft.payload.bnbaSnapshot || []).map((b, i) => ({
                                        id: b.idSkdr || `snap-${i}`,
                                        ownerId: '',
                                        idSkdr: b.idSkdr || '',
                                        tahun: b.tahun || draft.tahun,
                                        minggu: b.minggu || draft.minggu,
                                        tglPeriksa: b.tglPeriksa || '',
                                        namaPasien: b.namaPasien || '',
                                        inisial: b.inisial || '',
                                        jenisKelamin: (b.jenisKelamin === 'L' || b.jenisKelamin === 'P'
                                          ? b.jenisKelamin
                                          : '') as '' | 'L' | 'P',
                                        umurTahun: 0,
                                        umurBulan: 0,
                                        umurHari: 0,
                                        kasus: b.kasus || '',
                                        keluhanUtama: '',
                                        keluhanTambahan: '',
                                        lamaSakit: '',
                                        icdX: '',
                                        diagnosa: '',
                                        alertFlagSkdr: '',
                                        noEbsSkdr: '',
                                        matchedErm: b.matchedErm,
                                        alamat:
                                          b.alamatLengkap === 'Belum terdata di eRM'
                                            ? ''
                                            : b.alamatLengkap || '',
                                        rt: '',
                                        rw: '',
                                        kelurahan: b.kelurahan || '',
                                        noTelp: '',
                                        poli: '',
                                        triage: '',
                                        kesadaran: '',
                                        suhu: '',
                                        nafas: '',
                                        nadi: '',
                                        tekananDarah: '',
                                        terapi: '',
                                        resep: '',
                                        edukasi: '',
                                        noErm: '',
                                        nikMasked: '',
                                        sourceFile: '',
                                        ebsStatus: 'belum' as const,
                                      }));
                                if (fallbackCases.length === 0) {
                                  onNotify?.('Belum ada data BNBA pada formulir EBS ini.', 'err');
                                  return;
                                }
                                const dom = computeDomisiliFromCases(fallbackCases, profile);
                                onUpdateDraft({
                                  ...draft,
                                  payload: {
                                    ...draft.payload,
                                    provinsiDomisili: dom.provinsiDomisili,
                                    kabKotaDomisili: dom.kabKotaDomisili,
                                    kecamatanDomisili: dom.kecamatanDomisili,
                                    alamatDomisiliKasus: dom.alamatDomisiliKasus,
                                  },
                                });
                                onNotify?.(
                                  dom.allInsideWilayah
                                    ? 'Semua kasus dalam wilayah: Prov/Kab/Kecamatan (Cimaragas) & Alamat no. 17 terisi otomatis.'
                                    : 'Campuran/luar wilayah terdeteksi: Prov/Kab/Kec dikosongkan, Alamat no. 17 tetap terisi mix BNBA.',
                                  'ok',
                                );
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-[#0f4c5c] bg-[#eef5f7] border border-[#cbdce1] rounded hover:bg-[#dcecef]"
                            >
                              <RefreshCw className="w-3 h-3" />
                              <span>Isi Otomatis dari BNBA</span>
                            </button>
                            <CopyButton
                              text={draft.payload.alamatDomisiliKasus || ''}
                              label="Salin"
                            />
                          </div>
                        </div>
                        <textarea
                          rows={2}
                          value={draft.payload.alamatDomisiliKasus || ''}
                          onChange={(e) => updatePayload('alamatDomisiliKasus', e.target.value)}
                          placeholder="Gabungan alamat dari BNBA (mis. Dsn. Karanganyar RT 02/01, Ds. Bojongmalang; ...)"
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                        />
                        <p className="mt-1 text-[11px] text-slate-500">
                          Otomatis: jika semua kasus berada di 5 desa wilayah kerja Puskesmas,{' '}
                          <strong>Provinsi, Kab/Kota, &amp; Kecamatan (Cimaragas)</strong> terisi otomatis.
                          Jika campuran dengan luar wilayah, ketiga pilihan itu boleh dikosongkan — cukup{' '}
                          <strong>nomor 17</strong> yang diisi.
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* BAGIAN II */}
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 pb-2 border-b border-slate-200">
                      Bagian II. Informasi Penyakit &amp; Kolom Siap Tempel ke SKDR
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mt-4">
                      <div>
                        <label className="block text-xs text-slate-600 mb-1">Penyakit Rumor *</label>
                        <SearchSelect
                          value={draft.payload.penyakitRumor}
                          onChange={(e) => updatePayload('penyakitRumor', e.target.value)}
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                        >
                          {PENYAKIT_EBS_OPTIONS.map((opt) => (
                            <option key={opt} value={opt}>{opt}</option>
                          ))}
                        </SearchSelect>
                      </div>
                      <div>
                        <label className="block text-xs text-slate-600 mb-1">Penyakit Terverifikasi</label>
                        <SearchSelect
                          value={draft.payload.penyakitTerverifikasi}
                          onChange={(e) => updatePayload('penyakitTerverifikasi', e.target.value)}
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                        >
                          {PENYAKIT_EBS_OPTIONS.map((opt) => (
                            <option key={opt} value={opt}>{opt}</option>
                          ))}
                        </SearchSelect>
                      </div>
                      <div>
                        <label className="block text-xs text-slate-600 mb-1">Jumlah Kasus *</label>
                        <input
                          type="number"
                          min={0}
                          value={draft.payload.jumlahKasus}
                          onChange={(e) => updatePayload('jumlahKasus', Number(e.target.value) || 0)}
                          className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-600 mb-1">Jumlah Kematian</label>
                        <input
                          type="number"
                          min={0}
                          value={draft.payload.jumlahKematian}
                          onChange={(e) => updatePayload('jumlahKematian', Number(e.target.value) || 0)}
                          className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md"
                        />
                      </div>
                    </div>

                    {/* Tabel Usia & Jenis Kelamin */}
                    <div className="mt-4">
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="text-xs font-medium text-slate-700">
                          5. Data Usia dan Jenis Kelamin
                        </span>
                        <span
                          className={`text-xs font-mono tabular-nums ${
                            ageMismatch ? 'text-[#b91c1c] font-semibold' : 'text-[#15803d]'
                          }`}
                        >
                          Total tabel: {totalGrid} / Jumlah Kasus: {draft.payload.jumlahKasus}
                          {ageMismatch ? ' (belum cocok)' : ' (cocok)'}
                        </span>
                      </div>
                      <div className="overflow-x-auto border border-slate-200 rounded-md">
                        <table className="w-full text-xs border-collapse">
                          <thead className="bg-slate-50">
                            <tr>
                              <th className="text-left px-2 py-1.5 border-b border-r border-slate-200 font-medium text-slate-600">
                                Kelompok
                              </th>
                              {AGE_BUCKET_KEYS.map((k) => (
                                <th
                                  key={k}
                                  className="px-1.5 py-1.5 border-b border-r border-slate-200 font-medium text-slate-600 whitespace-nowrap"
                                >
                                  {k}
                                </th>
                              ))}
                              <th className="px-2 py-1.5 border-b border-slate-200 font-semibold text-slate-800">
                                Total
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            {(['pria', 'wanita'] as const).map((sex) => (
                              <tr key={sex} className="border-b last:border-b-0 border-slate-200">
                                <td className="px-2 py-1.5 border-r border-slate-200 font-semibold uppercase text-slate-700">
                                  {sex}
                                </td>
                                {AGE_BUCKET_KEYS.map((k) => (
                                  <td key={k} className="p-0.5 border-r border-slate-200">
                                    <input
                                      type="number"
                                      min={0}
                                      value={draft.payload[sex][k]}
                                      onChange={(e) => updateBucket(sex, k, e.target.value)}
                                      className="w-11 text-center py-1 text-xs font-mono tabular-nums focus:outline-none focus:bg-[#eef5f7]"
                                    />
                                  </td>
                                ))}
                                <td className="px-2 py-1.5 text-center font-mono font-semibold tabular-nums">
                                  {sex === 'pria' ? totalPria : totalWanita}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    {/* Dates */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-4">
                      <div>
                        <label className="block text-xs text-slate-600 mb-1">Tanggal Mulai Bergejala</label>
                        <div className="flex gap-1.5">
                          <input
                            type="text"
                            value={draft.payload.tanggalMulaiBergejala}
                            onChange={(e) => updatePayload('tanggalMulaiBergejala', e.target.value)}
                            className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
                          />
                          <CopyButton compact text={draft.payload.tanggalMulaiBergejala} />
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs text-slate-600 mb-1">Tanggal Datang ke Faskes</label>
                        <div className="flex gap-1.5">
                          <input
                            type="text"
                            value={draft.payload.tanggalDatangFaskes}
                            onChange={(e) => updatePayload('tanggalDatangFaskes', e.target.value)}
                            className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
                          />
                          <CopyButton compact text={draft.payload.tanggalDatangFaskes} />
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs text-slate-600 mb-1">Tanggal Meninggal (bila ada)</label>
                        <input
                          type="text"
                          value={draft.payload.tanggalMeninggal}
                          onChange={(e) => updatePayload('tanggalMeninggal', e.target.value)}
                          placeholder="DD-MM-YYYY"
                          className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
                        />
                      </div>
                    </div>

                    {/* Copy-ready narratives */}
                    <div className="space-y-4 mt-5">
                      <StaffAiNarrativePanel
                        title="Rapikan Narasi EBS (Bahasa Sederhana Ala Petugas)"
                        description="Biar tidak terasa template dan tetap terdengar wajar seperti ketikan sendiri petugas Puskesmas."
                        placeholder="Masukan opsional (mis: 1 kasus suspek campak warga luar Kecamatan Cimaragas, pasien rawat jalan dan sudah diberi edukasi)"
                        onGenerate={handleAiEbsNarrative}
                      />
                      {(staleKronologiCount !== null || missingFaskesInKronologi) && (
                        <div className="px-3.5 py-2.5 bg-[#fffbeb] border border-[#fde68a] rounded-md flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-start gap-2 text-xs text-[#92400e] min-w-0">
                            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                            <span>
                              {staleKronologiCount !== null && missingFaskesInKronologi ? (
                                <>
                                  Teks kronologi masih menyebut{' '}
                                  <strong>{staleKronologiCount} kasus</strong> dan belum mencantumkan{' '}
                                  <strong>sumber faskes</strong> (data terbaru:{' '}
                                  <strong>{Math.max(draft.payload.jumlahKasus, totalGrid, bnbaList.length)} kasus</strong>
                                  , L: {totalPria}, P: {totalWanita}).
                                </>
                              ) : staleKronologiCount !== null ? (
                                <>
                                  Teks kronologi masih menyebut{' '}
                                  <strong>{staleKronologiCount} kasus</strong>, sedangkan data terbaru
                                  sudah <strong>{Math.max(draft.payload.jumlahKasus, totalGrid, bnbaList.length)} kasus</strong>{' '}
                                  (L: {totalPria}, P: {totalWanita}).
                                </>
                              ) : (
                                <>
                                  Teks kronologi belum mencantumkan <strong>sumber faskes</strong>{' '}
                                  ({formatFaskesBreakdown(bnbaList)}). Klik tombol di kanan agar asal
                                  rekap terlihat jelas.
                                </>
                              )}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={handleRefreshEbsSummary}
                            className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium text-white bg-[#b45309] rounded-md hover:bg-[#92400e] transition-colors whitespace-nowrap shrink-0"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                            <span>
                              Perbarui Ringkasan ({Math.max(draft.payload.jumlahKasus, totalGrid, bnbaList.length)} kasus)
                            </span>
                          </button>
                        </div>
                      )}
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-xs font-medium text-slate-700">6. Gejala</label>
                          <CopyButton compact label="Salin Gejala" text={draft.payload.gejala} />
                        </div>
                        <textarea
                          rows={2}
                          value={draft.payload.gejala}
                          onChange={(e) => updatePayload('gejala', e.target.value)}
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                        />
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                          <label className="text-xs font-medium text-slate-700">
                            10. Informasi dan Kronologi Kejadian
                          </label>
                          <div className="flex items-center gap-1.5">
                            {bnbaList.length > 0 && (
                              <button
                                type="button"
                                onClick={handleRefreshEbsSummary}
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#0f4c5c] bg-[#eef5f7] border border-[#d1e3e8] rounded hover:bg-[#dcebef] transition-colors whitespace-nowrap"
                              >
                                <RefreshCw className="w-3 h-3" />
                                <span>Segarkan dari Data</span>
                              </button>
                            )}
                            <CopyButton
                              compact
                              label="Salin Kronologi"
                              text={draft.payload.informasiKronologi}
                            />
                          </div>
                        </div>
                        <textarea
                          rows={4}
                          value={draft.payload.informasiKronologi}
                          onChange={(e) => updatePayload('informasiKronologi', e.target.value)}
                          className="w-full px-3 py-2 text-sm leading-relaxed border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                        />
                      </div>
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-xs font-medium text-slate-700">11. Data Pendukung</label>
                          <CopyButton
                            compact
                            label="Salin Data Pendukung"
                            text={draft.payload.dataPendukung}
                          />
                        </div>
                        <input
                          type="text"
                          value={draft.payload.dataPendukung}
                          onChange={(e) => updatePayload('dataPendukung', e.target.value)}
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                        />
                      </div>
                    </div>

                    {/* A & B: Lab & Tatalaksana */}
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mt-5 pt-4 border-t border-slate-200">
                      <div>
                        <label className="block text-xs text-slate-600 mb-1">Pengambilan Spesimen</label>
                        <SearchSelect
                          value={draft.payload.pengambilanSpesimen}
                          onChange={(e) =>
                            updatePayload('pengambilanSpesimen', e.target.value as '' | 'Tidak' | 'Ya')
                          }
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                        >
                          <option value="Tidak">Tidak</option>
                          <option value="Ya">Ya</option>
                        </SearchSelect>
                      </div>
                      <div>
                        <label className="block text-xs text-slate-600 mb-1">Hasil Laboratorium</label>
                        <SearchSelect
                          value={draft.payload.hasilLaboratorium}
                          onChange={(e) => updatePayload('hasilLaboratorium', e.target.value)}
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                        >
                          {HASIL_LAB_OPTIONS.map((opt) => (
                            <option key={opt} value={opt}>{opt}</option>
                          ))}
                        </SearchSelect>
                      </div>
                      <div>
                        <label className="block text-xs text-slate-600 mb-1">Jenis Tata Laksana</label>
                        <SearchSelect
                          value={draft.payload.jenisTatalaksana}
                          onChange={(e) =>
                            updatePayload(
                              'jenisTatalaksana',
                              e.target.value as '' | 'Isolasi' | 'Karantina' | 'Pengobatan' | 'Rujukan',
                            )
                          }
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                        >
                          <option value="Pengobatan">Pengobatan</option>
                          <option value="Isolasi">Isolasi</option>
                          <option value="Karantina">Karantina</option>
                          <option value="Rujukan">Rujukan</option>
                        </SearchSelect>
                      </div>
                      <div>
                        <label className="block text-xs text-slate-600 mb-1">Tanggal Tatalaksana</label>
                        <input
                          type="text"
                          value={draft.payload.tanggalTatalaksana}
                          onChange={(e) => updatePayload('tanggalTatalaksana', e.target.value)}
                          className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
                        />
                      </div>
                    </div>

                    {/* C. STATUS KLB & D. TINDAKAN YANG SUDAH DILAKUKAN */}
                    <div className="mt-5 pt-4 border-t border-slate-200 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h4 className="text-xs font-bold uppercase tracking-wide text-[#0f4c5c]">
                          C. Status KLB (22–30) &amp; D. Tindakan yang Sudah Dilakukan (34–40)
                        </h4>
                        <button
                          type="button"
                          onClick={() => {
                            const baseDate =
                              draft.payload.tanggalLaporan ||
                              draft.payload.tanggalRumorDiketahui ||
                              '';
                            const std = buildStandardKlbAndActions(
                              baseDate,
                              draft.payload.uraianPengendalianRisiko,
                            );
                            onUpdateDraft({
                              ...draft,
                              payload: {
                                ...draft.payload,
                                ...std,
                              },
                            });
                            onNotify?.(
                              `Bagian C & D diisi standar SKDR (acuan tanggal ${baseDate || '-'}). Jangan lupa klik Simpan.`,
                              'ok',
                            );
                          }}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium text-[#0f4c5c] bg-[#eef5f7] border border-[#0f4c5c]/30 rounded hover:bg-[#dcebef] transition-colors whitespace-nowrap"
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>Isi Standar C &amp; D</span>
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                        <div>
                          <label className="block text-xs text-slate-600 mb-1">22. Kriteria KLB?</label>
                          <SearchSelect
                            value={draft.payload.memenuhiKriteriaKlb}
                            onChange={(e) =>
                              updatePayload('memenuhiKriteriaKlb', e.target.value as '' | 'Tidak' | 'Ya')
                            }
                            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
                          >
                            <option value="Tidak">Tidak</option>
                            <option value="Ya">Ya</option>
                          </SearchSelect>
                        </div>
                        <div>
                          <label className="block text-xs text-slate-600 mb-1">23. Formulir W1</label>
                          <SearchSelect
                            value={draft.payload.formulirW1}
                            onChange={(e) => {
                              const next = e.target.value as '' | 'Tidak' | 'Ya';
                              onUpdateDraft({
                                ...draft,
                                payload: {
                                  ...draft.payload,
                                  formulirW1: next,
                                  sumberW1: next === 'Ya' ? draft.payload.sumberW1 : '',
                                  tanggalFormulirW1:
                                    next === 'Ya' ? draft.payload.tanggalFormulirW1 : '',
                                },
                              });
                            }}
                            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
                          >
                            <option value="Tidak">Tidak</option>
                            <option value="Ya">Ya</option>
                          </SearchSelect>
                        </div>
                        <div>
                          <label className="block text-xs text-slate-600 mb-1">26. SK KLB</label>
                          <SearchSelect
                            value={draft.payload.skKlb}
                            onChange={(e) =>
                              updatePayload('skKlb', e.target.value as '' | 'Tidak' | 'Ya')
                            }
                            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
                          >
                            <option value="Tidak">Tidak</option>
                            <option value="Ya">Ya</option>
                          </SearchSelect>
                        </div>
                        <div>
                          <label className="block text-xs text-slate-600 mb-1">28. Tanggal PE</label>
                          <input
                            type="text"
                            value={draft.payload.tanggalPe}
                            onChange={(e) => updatePayload('tanggalPe', e.target.value)}
                            placeholder="DD-MM-YYYY"
                            className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md"
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-slate-600 mb-1">29. Mobilisasi TGC</label>
                          <SearchSelect
                            value={draft.payload.mobilisasiTgc}
                            onChange={(e) =>
                              updatePayload('mobilisasiTgc', e.target.value as '' | 'Tidak' | 'Ya')
                            }
                            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
                          >
                            <option value="Ya">Ya</option>
                            <option value="Tidak">Tidak</option>
                          </SearchSelect>
                        </div>
                        <div>
                          <label className="block text-xs text-slate-600 mb-1">30. Tgl Mobilisasi TGC</label>
                          <input
                            type="text"
                            value={draft.payload.tanggalMobilisasiTgc}
                            onChange={(e) => updatePayload('tanggalMobilisasiTgc', e.target.value)}
                            placeholder="DD-MM-YYYY"
                            className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md"
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-slate-600 mb-1">
                            34. Pengendalian Faktor Risiko
                          </label>
                          <SearchSelect
                            value={draft.payload.pengendalianFaktorRisiko}
                            onChange={(e) =>
                              updatePayload(
                                'pengendalianFaktorRisiko',
                                e.target.value as '' | 'Tidak' | 'Ya',
                              )
                            }
                            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
                          >
                            <option value="Ya">Ya</option>
                            <option value="Tidak">Tidak</option>
                          </SearchSelect>
                        </div>
                        <div>
                          <label className="block text-xs text-slate-600 mb-1">
                            35. Tgl Pengendalian Risiko
                          </label>
                          <input
                            type="text"
                            value={draft.payload.tanggalPengendalianRisiko}
                            onChange={(e) =>
                              updatePayload('tanggalPengendalianRisiko', e.target.value)
                            }
                            placeholder="DD-MM-YYYY"
                            className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md"
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-slate-600 mb-1">
                            37. Komunikasi Risiko
                          </label>
                          <SearchSelect
                            value={draft.payload.komunikasiRisiko}
                            onChange={(e) =>
                              updatePayload('komunikasiRisiko', e.target.value as '' | 'Tidak' | 'Ya')
                            }
                            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
                          >
                            <option value="Ya">Ya</option>
                            <option value="Tidak">Tidak</option>
                          </SearchSelect>
                        </div>
                        <div>
                          <label className="block text-xs text-slate-600 mb-1">
                            38. Tanggal Penyuluhan
                          </label>
                          <input
                            type="text"
                            value={draft.payload.tanggalPenyuluhan}
                            onChange={(e) => updatePayload('tanggalPenyuluhan', e.target.value)}
                            placeholder="DD-MM-YYYY"
                            className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md"
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-slate-600 mb-1">
                            39. Koordinasi Lintas Sektor / LP
                          </label>
                          <SearchSelect
                            value={draft.payload.koordinasiLintasSektor}
                            onChange={(e) =>
                              updatePayload(
                                'koordinasiLintasSektor',
                                e.target.value as '' | 'Tidak' | 'Ya',
                              )
                            }
                            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
                          >
                            <option value="Ya">Ya</option>
                            <option value="Tidak">Tidak</option>
                          </SearchSelect>
                        </div>
                        <div>
                          <label className="block text-xs text-slate-600 mb-1">
                            40. Tgl Koordinasi LP/LS
                          </label>
                          <input
                            type="text"
                            value={draft.payload.tanggalKoordinasiLpLs}
                            onChange={(e) =>
                              updatePayload('tanggalKoordinasiLpLs', e.target.value)
                            }
                            placeholder="DD-MM-YYYY"
                            className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md"
                          />
                        </div>
                      </div>

                      {draft.payload.formulirW1 === 'Ya' && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                          <div>
                            <label className="block text-xs text-slate-600 mb-1">24. Sumber W1</label>
                            <SearchSelect
                              value={draft.payload.sumberW1}
                              onChange={(e) =>
                                updatePayload(
                                  'sumberW1',
                                  e.target.value as '' | 'Dinkes Kako' | 'Puskesmas',
                                )
                              }
                              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
                            >
                              <option value="">- Pilih -</option>
                              <option value="Puskesmas">Puskesmas</option>
                              <option value="Dinkes Kako">Dinkes Kako</option>
                            </SearchSelect>
                          </div>
                          <div>
                            <label className="block text-xs text-slate-600 mb-1">
                              25. Tanggal Formulir W1
                            </label>
                            <input
                              type="text"
                              value={draft.payload.tanggalFormulirW1}
                              onChange={(e) => updatePayload('tanggalFormulirW1', e.target.value)}
                              placeholder="DD-MM-YYYY"
                              className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md"
                            />
                          </div>
                        </div>
                      )}

                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-xs font-medium text-slate-700">
                            36. Uraian Pengendalian Faktor Risiko
                          </label>
                          <CopyButton
                            compact
                            label="Salin Uraian"
                            text={draft.payload.uraianPengendalianRisiko}
                          />
                        </div>
                        <textarea
                          rows={2}
                          value={draft.payload.uraianPengendalianRisiko}
                          onChange={(e) => updatePayload('uraianPengendalianRisiko', e.target.value)}
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </section>
      </div>

      {/* Dedicated Monochrome Print Target */}
      {draft && (
        <div className="print-only">
          <PrintEbsForm
            payload={payloadWithEnrichedBnba || draft.payload}
            profile={profile}
            nomorEbsResmi={draft.nomorEbsResmi}
            includeBnba={includeBnbaPrint}
          />
        </div>
      )}

      {/* Modal Auto-Isi SKDR (Semi Auto-Pilot) */}
      {draft && (
        <SkdrAutoFillModal
          open={showAutoFill}
          onClose={() => setShowAutoFill(false)}
          payload={payloadWithEnrichedBnba || draft.payload}
          profile={profile}
          nomorEbsResmi={draft.nomorEbsResmi}
          onNotify={onNotify}
        />
      )}
    </div>
  );
}
