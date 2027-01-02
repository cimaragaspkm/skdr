import {
  CalendarRange,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Clock,
  Download,
  Layers,
  Plus,
  Printer,
  RefreshCw,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { SearchSelect } from './SearchSelect';
import { SKDR_STATUS_LABELS } from '../data/skdrCatalog';
import type {
  SkdrCaseRecord,
  SkdrSyncStatus,
  UnitProfile,
  W2Counts,
  W2ReportDoc,
} from '../types';
import { dmySortKey, dmyToIsoDate, isoDateToDmy, pad2 } from '../utils/fileParser';
import { downloadW2Pdf } from '../utils/pdfExport';
import {
  aggregateCasesToW2,
  combineW2Reports,
  dailyCountsToIsoMap,
  formatW2AsTsv,
  formatW2SummaryText,
  getEpiWeekFromDmy,
  getEpiWeekFromYearWeek,
  getEpiWeekSunSat,
  getWeekDaySlots,
  importFileForW2,
  makeEmptyW2Counts,
  mergeDailyVisits,
  normalizeDailyVisits,
  normalizeFaskesName,
  sumDailyVisits,
  sumW2DiseaseCases,
  W2_DISEASES,
  W2_TOTAL_ROW,
  type EpiWeekInfo,
  type ErmWeekVisitSummary,
  type ImportedW2Bundle,
} from '../utils/w2Report';
import { CopyButton } from './CopyButton';
import { PrintW2Form } from './PrintW2Form';

export interface W2DraftState {
  id?: string;
  namaFaskes: string;
  tahun: number;
  minggu: number;
  periodeMulai: string;
  periodeSelesai: string;
  hariTanggalKunjungan: string;
  periodePengambilanData: string;
  counts: W2Counts;
  totalKunjungan: number;
  dailyVisits?: Record<string, number>;
  sumberData: string;
  skdrStatus: SkdrSyncStatus;
  skdrInputTanggal: string;
  catatanPetugas: string;
}

interface UnifiedW2Item {
  key: string;
  tahun: number;
  minggu: number;
  week: EpiWeekInfo;
  namaFaskes: string;
  saved?: W2ReportDoc;
  caseCount: number;
  unmappedCaseCount: number;
  effectiveCounts: W2Counts;
  totalKasusPenyakit: number;
  savedTotalKasus: number;
  hasStaleSavedCounts: boolean;
  dailyVisits: Record<string, number>;
  hasDailyVisits: boolean;
  totalKunjungan: number;
  skdrStatus: SkdrSyncStatus;
  dailyRows: Array<{
    iso: string;
    dmy: string;
    dayName: string;
    shortLabel: string;
    kasusCount: number;
    kunjunganCount: number | null;
  }>;
}

interface W2ReportViewProps {
  reports: W2ReportDoc[];
  cases: SkdrCaseRecord[];
  profile: UnitProfile;
  saving: boolean;
  onSaveReport: (draft: W2DraftState) => Promise<string | null>;
  onDeleteReport: (id: string) => Promise<void>;
  onSyncErmVisitsOnly?: (
    entries: ErmWeekVisitSummary[],
    sourceFileName: string,
  ) => Promise<{ ok: boolean; created: number; updated: number; totalX: number; error?: string }>;
  onPrint: () => void;
  onNotify: (text: string, kind?: 'ok' | 'err' | 'info') => void;
}

type SortKey = 'terbaru' | 'terlama' | 'faskes_az' | 'kunjungan_desc' | 'kasus_desc';

function makeDraftFromWeekAndFaskes(
  tahun: number,
  minggu: number,
  namaFaskes: string,
  counts?: W2Counts,
  totalKunjungan = 0,
  sumberData = '',
  dailyVisits: Record<string, number> = {},
): W2DraftState {
  const wk = getEpiWeekFromYearWeek(tahun, minggu);
  const safeCounts = counts ? { ...counts } : makeEmptyW2Counts();
  return {
    namaFaskes,
    tahun: wk.tahun,
    minggu: wk.minggu,
    periodeMulai: wk.startDmy,
    periodeSelesai: wk.endDmy,
    hariTanggalKunjungan: wk.hariTanggalLabel,
    periodePengambilanData: wk.periodeLabel,
    counts: safeCounts,
    totalKunjungan,
    dailyVisits: normalizeDailyVisits(dailyVisits),
    sumberData,
    skdrStatus: 'belum_diinput',
    skdrInputTanggal: '',
    catatanPetugas: '',
  };
}

function StatusBadge({ status }: { status: SkdrSyncStatus }) {
  const cls =
    status === 'sudah_diverifikasi'
      ? 'text-[#15803d]'
      : status === 'sudah_diinput'
        ? 'text-[#0f4c5c]'
        : 'text-[#b91c1c]';
  const Icon = status === 'belum_diinput' ? Clock : CheckCircle2;
  return (
    <span className={`inline-flex items-center gap-1 text-xs font-medium ${cls}`}>
      <Icon className="w-3.5 h-3.5 shrink-0" />
      <span>{SKDR_STATUS_LABELS[status]}</span>
    </span>
  );
}

export function W2ReportView({
  reports,
  cases,
  profile,
  saving,
  onSaveReport,
  onDeleteReport,
  onSyncErmVisitsOnly,
  onPrint,
  onNotify,
}: W2ReportViewProps) {
  const defaultFaskes = profile.unitPelapor || 'PKM. CIMARAGAS';

  const [filterFaskes, setFilterFaskes] = useState<string>('ALL');
  const [filterWeekKey, setFilterWeekKey] = useState<string>('ALL');
  const [viewMode, setViewMode] = useState<'edit' | 'rekap' | 'preview'>('edit');
  const [importing, setImporting] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [importedErmBanner, setImportedErmBanner] = useState<ImportedW2Bundle | null>(null);
  const [importedErmFaskes, setImportedErmFaskes] = useState<string>('');
  const [syncingErmAll, setSyncingErmAll] = useState(false);

  const [showDailyEditor, setShowDailyEditor] = useState(false);
  const [showBnbaList, setShowBnbaList] = useState(false);
  const [showSyncConfirm, setShowSyncConfirm] = useState(false);
  const [syncingBatch, setSyncingBatch] = useState(false);

  const [draft, setDraft] = useState<W2DraftState>(() => {
    if (reports.length > 0) {
      const sorted = [...reports].sort((a, b) => b.tahun * 100 + b.minggu - (a.tahun * 100 + a.minggu));
      const r = sorted[0];
      const wk = getEpiWeekFromYearWeek(r.tahun, r.minggu);
      const isCombined = r.namaFaskes.trim().toLowerCase() === 'seluruh faskes (gabungan)';
      const agg = isCombined ? null : aggregateCasesToW2(cases, wk, r.namaFaskes, defaultFaskes);
      const useLive = Boolean(agg && agg.rowCount > 0);
      const dailyVisits = normalizeDailyVisits(r.dailyVisits);
      return {
        id: r.id,
        namaFaskes: r.namaFaskes,
        tahun: r.tahun,
        minggu: r.minggu,
        periodeMulai: r.periodeMulai || wk.startDmy,
        periodeSelesai: r.periodeSelesai || wk.endDmy,
        hariTanggalKunjungan: r.hariTanggalKunjungan || wk.hariTanggalLabel,
        periodePengambilanData: r.periodePengambilanData || wk.periodeLabel,
        counts: useLive && agg ? { ...agg.counts } : { ...r.counts },
        totalKunjungan:
          Object.keys(dailyVisits).length > 0 ? sumDailyVisits(dailyVisits) : r.totalKunjungan,
        dailyVisits,
        sumberData: r.sumberData,
        skdrStatus: r.skdrStatus,
        skdrInputTanggal: r.skdrInputTanggal,
        catatanPetugas: r.catatanPetugas,
      };
    }
    const nowWk = getEpiWeekSunSat(new Date());
    const agg = aggregateCasesToW2(cases, nowWk, defaultFaskes, defaultFaskes);
    return makeDraftFromWeekAndFaskes(
      nowWk.tahun,
      nowWk.minggu,
      defaultFaskes,
      agg.counts,
      agg.rowCount,
      agg.rowCount > 0 ? `Data tersimpan (${agg.rowCount} kasus)` : '',
    );
  });

  // Semua nama faskes unik dari arsip W2, kasus tersimpan, dan profil unit
  const faskesOptions = useMemo(() => {
    const map = new Map<string, string>();
    const add = (raw?: string) => {
      const cleaned = (raw || '').trim();
      if (!cleaned) return;
      if (cleaned.toLowerCase() === 'seluruh faskes (gabungan)') return;
      const key = cleaned.toLowerCase();
      if (!map.has(key)) map.set(key, cleaned);
    };
    add(defaultFaskes);
    for (const r of reports) add(r.namaFaskes);
    for (const c of cases) add(c.namaFaskes);
    for (const fc of profile.faskesContacts || []) add(fc.namaFaskes);
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
  }, [defaultFaskes, reports, cases, profile.faskesContacts]);

  // Semua minggu surveilans (Minggu–Sabtu) dari arsip W2 + kasus tersimpan
  const weekOptions = useMemo(() => {
    const map = new Map<string, ReturnType<typeof getEpiWeekFromYearWeek>>();
    for (const r of reports) {
      const wk = getEpiWeekFromYearWeek(r.tahun, r.minggu);
      map.set(wk.key, wk);
    }
    for (const c of cases) {
      const wk = getEpiWeekFromDmy(c.tglPeriksa);
      if (wk) map.set(wk.key, wk);
    }
    return Array.from(map.values()).sort((a, b) => b.startIso.localeCompare(a.startIso));
  }, [reports, cases]);

  // Gabungkan Arsip W2 tersimpan + Data Kasus SKDR menjadi SATU entri per (Tahun, Minggu, Faskes)
  const unifiedItems = useMemo<UnifiedW2Item[]>(() => {
    const bucketMap = new Map<
      string,
      {
        tahun: number;
        minggu: number;
        namaFaskes: string;
        saved?: W2ReportDoc;
        casesInWeek: SkdrCaseRecord[];
      }
    >();

    for (const r of reports) {
      const cleanFaskes = r.namaFaskes.trim() || defaultFaskes;
      const key = `${r.tahun}-W${pad2(r.minggu)}|${cleanFaskes.toLowerCase()}`;
      const existing = bucketMap.get(key);
      if (existing) {
        existing.saved = r;
      } else {
        bucketMap.set(key, {
          tahun: r.tahun,
          minggu: r.minggu,
          namaFaskes: cleanFaskes,
          saved: r,
          casesInWeek: [],
        });
      }
    }

    for (const c of cases) {
      const wk = getEpiWeekFromDmy(c.tglPeriksa);
      if (!wk) continue;
      const faskes = normalizeFaskesName(c.namaFaskes || '', defaultFaskes);
      const key = `${wk.key}|${faskes.toLowerCase()}`;
      const existing = bucketMap.get(key);
      if (existing) {
        existing.casesInWeek.push(c);
      } else {
        bucketMap.set(key, {
          tahun: wk.tahun,
          minggu: wk.minggu,
          namaFaskes: faskes,
          casesInWeek: [c],
        });
      }
    }

    const items: UnifiedW2Item[] = [];
    for (const [key, b] of bucketMap.entries()) {
      const week = getEpiWeekFromYearWeek(b.tahun, b.minggu);
      const isCombined = b.namaFaskes.toLowerCase() === 'seluruh faskes (gabungan)';
      const caseList = isCombined
        ? cases.filter((c) => getEpiWeekFromDmy(c.tglPeriksa)?.key === week.key)
        : b.casesInWeek;
      const agg =
        caseList.length > 0 && !isCombined
          ? aggregateCasesToW2(caseList, week, b.namaFaskes, defaultFaskes)
          : null;
      const effectiveCounts =
        agg && agg.rowCount > 0
          ? agg.counts
          : b.saved
            ? { ...b.saved.counts }
            : makeEmptyW2Counts();
      const totalKasusPenyakit = sumW2DiseaseCases(effectiveCounts);
      const savedTotalKasus = b.saved ? sumW2DiseaseCases(b.saved.counts) : 0;
      const hasStaleSavedCounts = Boolean(
        b.saved &&
          agg &&
          agg.rowCount > 0 &&
          (b.saved.totalKasusPenyakit !== totalKasusPenyakit || savedTotalKasus !== totalKasusPenyakit),
      );

      const dailyVisits = normalizeDailyVisits(b.saved?.dailyVisits);
      const hasDailyVisits = Object.keys(dailyVisits).length > 0;
      const totalKunjungan = b.saved
        ? hasDailyVisits
          ? sumDailyVisits(dailyVisits)
          : b.saved.totalKunjungan
        : 0;

      // Hitung kasus SKDR per tanggal ISO (YYYY-MM-DD)
      const caseByIso = new Map<string, number>();
      for (const c of caseList) {
        const iso = dmyToIsoDate(c.tglPeriksa);
        if (!iso) continue;
        caseByIso.set(iso, (caseByIso.get(iso) || 0) + 1);
      }

      const slots = getWeekDaySlots(b.tahun, b.minggu);
      const dailyRows = slots.map((s) => ({
        ...s,
        kasusCount: caseByIso.get(s.iso) || 0,
        kunjunganCount: Object.prototype.hasOwnProperty.call(dailyVisits, s.iso)
          ? dailyVisits[s.iso]
          : null,
      }));

      items.push({
        key,
        tahun: b.tahun,
        minggu: b.minggu,
        week,
        namaFaskes: b.namaFaskes,
        saved: b.saved,
        caseCount: caseList.length,
        unmappedCaseCount: agg?.unmappedCount || 0,
        effectiveCounts,
        totalKasusPenyakit,
        savedTotalKasus,
        hasStaleSavedCounts,
        dailyVisits,
        hasDailyVisits,
        totalKunjungan,
        skdrStatus: b.saved?.skdrStatus || 'belum_diinput',
        dailyRows,
      });
    }

    return items;
  }, [reports, cases, defaultFaskes]);

  const filteredItems = useMemo(() => {
    const list = unifiedItems.filter((item) => {
      if (filterFaskes !== 'ALL' && item.namaFaskes.toLowerCase() !== filterFaskes.toLowerCase()) {
        return false;
      }
      if (filterWeekKey !== 'ALL' && item.week.key !== filterWeekKey) {
        return false;
      }
      return true;
    });

    return [...list].sort(
      (a, b) =>
        b.tahun * 100 + b.minggu - (a.tahun * 100 + a.minggu) ||
        a.namaFaskes.localeCompare(b.namaFaskes),
    );
  }, [unifiedItems, filterFaskes, filterWeekKey]);

  const combinedStats = useMemo(() => {
    const counts = makeEmptyW2Counts();
    let totalKunjungan = 0;
    const faskesSet = new Set<string>();
    for (const item of filteredItems) {
      faskesSet.add(item.namaFaskes.trim().toLowerCase());
      totalKunjungan += item.totalKunjungan;
      for (const def of W2_DISEASES) {
        counts[def.kode] += Number(item.effectiveCounts?.[def.kode] || 0);
      }
    }
    return {
      counts,
      totalKasusPenyakit: sumW2DiseaseCases(counts),
      totalKunjungan,
      faskesCount: faskesSet.size,
    };
  }, [filteredItems]);

  const staleW2Items = useMemo(
    () =>
      filteredItems.filter(
        (item) =>
          Boolean(item.saved) &&
          item.namaFaskes.trim().toLowerCase() !== 'seluruh faskes (gabungan)' &&
          (item.hasStaleSavedCounts || (item.caseCount === 0 && item.totalKasusPenyakit > 0)),
      ),
    [filteredItems],
  );

  async function handleSyncAllStaleToBnba() {
    if (staleW2Items.length === 0) return;
    setSyncingBatch(true);
    let okCount = 0;
    try {
      for (const item of staleW2Items) {
        const agg = aggregateCasesToW2(cases, item.week, item.namaFaskes, defaultFaskes);
        const saved = item.saved!;
        const payload: W2DraftState = {
          id: saved.id,
          namaFaskes: item.namaFaskes,
          tahun: item.tahun,
          minggu: item.minggu,
          periodeMulai: saved.periodeMulai || item.week.startDmy,
          periodeSelesai: saved.periodeSelesai || item.week.endDmy,
          hariTanggalKunjungan: saved.hariTanggalKunjungan || item.week.hariTanggalLabel,
          periodePengambilanData: saved.periodePengambilanData || item.week.periodeLabel,
          counts: { ...agg.counts },
          totalKunjungan: item.totalKunjungan, // Pertahankan X & rincian harian agar tidak hilang!
          dailyVisits: { ...item.dailyVisits },
          sumberData:
            agg.rowCount > 0
              ? `Disinkronkan dari BNBA (${agg.rowCount} pasien)`
              : 'Disinkronkan ke BNBA (0 pasien, X dipertahankan)',
          skdrStatus: saved.skdrStatus,
          skdrInputTanggal: saved.skdrInputTanggal,
          catatanPetugas: saved.catatanPetugas,
        };
        const res = await onSaveReport(payload);
        if (res) okCount += 1;
      }
      setShowSyncConfirm(false);
      onNotify(
        `${okCount} rekap W2 berhasil disamakan dengan data BNBA (Total Kunjungan X tetap aman).`,
        'ok',
      );
    } finally {
      setSyncingBatch(false);
    }
  }

  const draftDayRows = useMemo(() => {
    const slots = getWeekDaySlots(draft.tahun, draft.minggu);
    const isCombined = draft.namaFaskes.trim().toLowerCase() === 'seluruh faskes (gabungan)';
    const caseByIso = new Map<string, number>();
    for (const c of cases) {
      const faskes = normalizeFaskesName(c.namaFaskes || '', defaultFaskes);
      if (!isCombined && faskes.toLowerCase() !== draft.namaFaskes.trim().toLowerCase()) continue;
      const iso = dmyToIsoDate(c.tglPeriksa);
      if (!iso) continue;
      caseByIso.set(iso, (caseByIso.get(iso) || 0) + 1);
    }
    const dv = draft.dailyVisits || {};
    return slots.map((s) => ({
      ...s,
      kasusCount: caseByIso.get(s.iso) || 0,
      kunjunganValue: Object.prototype.hasOwnProperty.call(dv, s.iso) ? dv[s.iso] : '',
    }));
  }, [draft.tahun, draft.minggu, draft.namaFaskes, draft.dailyVisits, cases, defaultFaskes]);

  const draftBnbaCases = useMemo(() => {
    const wk = getEpiWeekFromYearWeek(draft.tahun, draft.minggu);
    const isCombined = draft.namaFaskes.trim().toLowerCase() === 'seluruh faskes (gabungan)';
    return cases
      .filter((c) => {
        const cWk = getEpiWeekFromDmy(c.tglPeriksa);
        if (!cWk || cWk.key !== wk.key) return false;
        if (isCombined) return true;
        const faskes = normalizeFaskesName(c.namaFaskes || '', defaultFaskes);
        return faskes.toLowerCase() === draft.namaFaskes.trim().toLowerCase();
      })
      .sort(
        (a, b) =>
          (dmyToIsoDate(a.tglPeriksa) || '').localeCompare(dmyToIsoDate(b.tglPeriksa) || '') ||
          (a.namaPasien || a.inisial || '').localeCompare(b.namaPasien || b.inisial || ''),
      );
  }, [cases, draft.tahun, draft.minggu, draft.namaFaskes, defaultFaskes]);

  const draftDailySum = useMemo(() => sumDailyVisits(draft.dailyVisits), [draft.dailyVisits]);
  const draftHasDailyVisits = useMemo(
    () => Object.keys(draft.dailyVisits || {}).length > 0,
    [draft.dailyVisits],
  );
  const totalKasusPenyakit = useMemo(() => sumW2DiseaseCases(draft.counts), [draft.counts]);
  const tsvText = useMemo(() => formatW2AsTsv(draft), [draft]);
  const summaryText = useMemo(() => formatW2SummaryText(draft), [draft]);

  function loadUnifiedIntoDraft(item: UnifiedW2Item) {
    setDraft({
      id: item.saved?.id,
      namaFaskes: item.namaFaskes,
      tahun: item.tahun,
      minggu: item.minggu,
      periodeMulai: item.saved?.periodeMulai || item.week.startDmy,
      periodeSelesai: item.saved?.periodeSelesai || item.week.endDmy,
      hariTanggalKunjungan: item.saved?.hariTanggalKunjungan || item.week.hariTanggalLabel,
      periodePengambilanData: item.saved?.periodePengambilanData || item.week.periodeLabel,
      counts: { ...item.effectiveCounts },
      totalKunjungan: item.totalKunjungan,
      dailyVisits: { ...item.dailyVisits },
      sumberData: item.saved?.sumberData
        ? item.saved.sumberData
        : item.caseCount > 0
          ? `Dari ${item.caseCount} kasus SKDR tersimpan (unggah eRM untuk angka X sebenarnya)`
          : '',
      skdrStatus: item.skdrStatus,
      skdrInputTanggal: item.saved?.skdrInputTanggal || '',
      catatanPetugas: item.saved?.catatanPetugas || '',
    });
  }

  function handleNewDraft() {
    const pickWeek =
      filterWeekKey !== 'ALL'
        ? weekOptions.find((w) => w.key === filterWeekKey)
        : getEpiWeekSunSat(new Date());
    const wk = pickWeek || getEpiWeekSunSat(new Date());
    const targetFaskes = filterFaskes === 'ALL' ? defaultFaskes : filterFaskes;
    const existingItem = unifiedItems.find(
      (item) =>
        item.week.key === wk.key &&
        item.namaFaskes.toLowerCase() === targetFaskes.trim().toLowerCase(),
    );
    if (existingItem) {
      loadUnifiedIntoDraft(existingItem);
      setViewMode('edit');
      return;
    }
    const agg = aggregateCasesToW2(cases, wk, filterFaskes, defaultFaskes);
    setDraft(
      makeDraftFromWeekAndFaskes(
        wk.tahun,
        wk.minggu,
        targetFaskes,
        agg.counts,
        agg.rowCount,
        agg.rowCount > 0 ? `Otomatis dari ${agg.rowCount} kasus tersimpan` : '',
      ),
    );
    setViewMode('edit');
  }

  function handlePickDateForWeek(isoDate: string) {
    if (!isoDate) return;
    const dmy = isoDateToDmy(isoDate);
    const wk = getEpiWeekFromDmy(dmy);
    if (!wk) return;
    const existingItem = unifiedItems.find(
      (item) =>
        item.week.key === wk.key &&
        item.namaFaskes.toLowerCase() === draft.namaFaskes.trim().toLowerCase(),
    );
    if (existingItem) {
      loadUnifiedIntoDraft(existingItem);
      return;
    }
    const agg = aggregateCasesToW2(cases, wk, draft.namaFaskes, defaultFaskes);
    setDraft((prev) => ({
      ...prev,
      id: undefined,
      tahun: wk.tahun,
      minggu: wk.minggu,
      periodeMulai: wk.startDmy,
      periodeSelesai: wk.endDmy,
      hariTanggalKunjungan: wk.hariTanggalLabel,
      periodePengambilanData: wk.periodeLabel,
      counts: agg.rowCount > 0 ? agg.counts : makeEmptyW2Counts(),
      dailyVisits: {},
      totalKunjungan: 0,
      skdrStatus: 'belum_diinput',
      skdrInputTanggal: '',
      catatanPetugas: '',
    }));
  }

  function handleAutoCountFromCases(scope: 'draft_faskes' | 'all') {
    const wk = getEpiWeekFromYearWeek(draft.tahun, draft.minggu);
    const faskesFilter = scope === 'all' ? 'ALL' : draft.namaFaskes;
    const agg = aggregateCasesToW2(cases, wk, faskesFilter, defaultFaskes);
    setDraft((prev) => ({
      ...prev,
      namaFaskes: scope === 'all' ? 'Seluruh Faskes (Gabungan)' : prev.namaFaskes,
      periodeMulai: wk.startDmy,
      periodeSelesai: wk.endDmy,
      hariTanggalKunjungan: wk.hariTanggalLabel,
      periodePengambilanData: wk.periodeLabel,
      counts: agg.counts,
      totalKunjungan: Math.max(prev.totalKunjungan, agg.rowCount),
      sumberData:
        agg.rowCount > 0
          ? `Hitung otomatis dari ${agg.rowCount} kasus tersimpan${agg.unmappedCount > 0 ? ` (${agg.unmappedCount} di luar kode W2)` : ''}`
          : 'Tidak ada kasus tersimpan pada minggu ini',
    }));
    onNotify(
      agg.rowCount > 0
        ? `Berhasil menghitung ${agg.totalKasusPenyakit} kasus penyakit W2 dari ${agg.rowCount} data pada Minggu ke-${wk.minggu}. Periksa angka Total Kunjungan (X) bila perlu.`
        : `Belum ada kasus tersimpan untuk Minggu ke-${wk.minggu} (${wk.startDmy} s.d. ${wk.endDmy}).`,
      agg.rowCount > 0 ? 'ok' : 'info',
    );
  }

  function handleBuildCombinedFromSaved(targetWeekKey?: string) {
    const rawPool =
      targetWeekKey && targetWeekKey !== 'ALL'
        ? unifiedItems.filter((item) => item.week.key === targetWeekKey)
        : filteredItems;
    const pool = rawPool.filter(
      (item) => item.namaFaskes.trim().toLowerCase() !== 'seluruh faskes (gabungan)',
    );
    if (pool.length === 0) {
      onNotify('Belum ada laporan W2 per faskes yang bisa digabungkan.', 'info');
      return;
    }
    const first = pool[0];
    const wk = getEpiWeekFromYearWeek(first.tahun, first.minggu);
    const pseudoReports: W2ReportDoc[] = pool.map((item) => ({
      id: item.saved?.id || item.key,
      ownerId: item.saved?.ownerId || '',
      namaFaskes: item.namaFaskes,
      tahun: item.tahun,
      minggu: item.minggu,
      periodeMulai: item.week.startDmy,
      periodeSelesai: item.week.endDmy,
      hariTanggalKunjungan: item.week.hariTanggalLabel,
      periodePengambilanData: item.week.periodeLabel,
      counts: item.effectiveCounts,
      totalKasusPenyakit: item.totalKasusPenyakit,
      totalKunjungan: item.totalKunjungan,
      sumberData: '',
      skdrStatus: item.skdrStatus,
      skdrInputTanggal: '',
      catatanPetugas: '',
    }));
    const combined = combineW2Reports(pseudoReports);
    const allSameWeek = pool.every((r) => r.tahun === first.tahun && r.minggu === first.minggu);
    const sortedStarts = [...pool].sort(
      (a, b) => dmySortKey(a.week.startDmy) - dmySortKey(b.week.startDmy),
    );
    const rangeStart = sortedStarts[0].week.startDmy;
    const rangeEnd = [...pool].sort(
      (a, b) => dmySortKey(b.week.endDmy) - dmySortKey(a.week.endDmy),
    )[0].week.endDmy;

    setDraft({
      id: undefined,
      namaFaskes: 'Seluruh Faskes (Gabungan)',
      tahun: wk.tahun,
      minggu: wk.minggu,
      periodeMulai: allSameWeek ? wk.startDmy : rangeStart,
      periodeSelesai: allSameWeek ? wk.endDmy : rangeEnd,
      hariTanggalKunjungan: allSameWeek
        ? wk.hariTanggalLabel
        : `${rangeStart} s.d. ${rangeEnd}`,
      periodePengambilanData: allSameWeek
        ? wk.periodeLabel
        : `Gabungan ${pool.length} Minggu/Faskes (${rangeStart} s.d. ${rangeEnd})`,
      counts: combined.counts,
      totalKunjungan: combined.totalKunjungan,
      dailyVisits: {},
      sumberData: `Gabungan ${combined.faskesCount} faskes (${pool.length} rekap mingguan)`,
      skdrStatus: 'belum_diinput',
      skdrInputTanggal: '',
      catatanPetugas: '',
    });
    setViewMode('edit');
    onNotify(`Rekap gabungan dari ${pool.length} rekap (${combined.faskesCount} faskes) siap ditinjau dan dicetak.`, 'ok');
  }

  function applyErmGroupToDraft(
    group: ImportedW2Bundle['groups'][number],
    sourceFileName: string,
    overrideFaskes?: string,
  ) {
    const targetFaskes = (overrideFaskes || importedErmFaskes || group.namaFaskes || defaultFaskes).trim();
    const existingSaved = reports.find(
      (r) =>
        r.tahun === group.week.tahun &&
        r.minggu === group.week.minggu &&
        r.namaFaskes.trim().toLowerCase() === targetFaskes.toLowerCase(),
    );
    const agg = aggregateCasesToW2(cases, group.week, targetFaskes, defaultFaskes);
    const incomingDaily = dailyCountsToIsoMap(group.dailyCounts);
    const mergedDaily = mergeDailyVisits(existingSaved?.dailyVisits, incomingDaily);
    const mergedTotal =
      Object.keys(mergedDaily).length > 0 ? sumDailyVisits(mergedDaily) : group.totalKunjungan;
    const totalDays = Object.keys(mergedDaily).length;

    if (existingSaved) {
      setDraft({
        id: existingSaved.id,
        namaFaskes: existingSaved.namaFaskes,
        tahun: existingSaved.tahun,
        minggu: existingSaved.minggu,
        periodeMulai: group.week.startDmy,
        periodeSelesai: group.week.endDmy,
        hariTanggalKunjungan: group.week.hariTanggalLabel,
        periodePengambilanData: group.week.periodeLabel,
        counts: agg.rowCount > 0 ? agg.counts : { ...existingSaved.counts },
        totalKunjungan: mergedTotal,
        dailyVisits: mergedDaily,
        sumberData: `X dari eRM: ${sourceFileName} (${totalDays} tanggal unik digabung tanpa duplikat)`,
        skdrStatus: existingSaved.skdrStatus,
        skdrInputTanggal: existingSaved.skdrInputTanggal,
        catatanPetugas: existingSaved.catatanPetugas,
      });
    } else {
      setDraft({
        id: undefined,
        namaFaskes: targetFaskes,
        tahun: group.week.tahun,
        minggu: group.week.minggu,
        periodeMulai: group.week.startDmy,
        periodeSelesai: group.week.endDmy,
        hariTanggalKunjungan: group.week.hariTanggalLabel,
        periodePengambilanData: group.week.periodeLabel,
        counts: agg.counts,
        totalKunjungan: mergedTotal,
        dailyVisits: mergedDaily,
        sumberData: `X dari eRM: ${sourceFileName} (${totalDays} tanggal unik)`,
        skdrStatus: 'belum_diinput',
        skdrInputTanggal: '',
        catatanPetugas: '',
      });
    }
    setViewMode('edit');
  }

  async function handleSyncAllImportedErmWeeks() {
    if (!importedErmBanner || importedErmBanner.sourceType !== 'erm' || !onSyncErmVisitsOnly) return;
    const targetFaskes = (importedErmFaskes || importedErmBanner.namaFaskes || defaultFaskes).trim();
    const entries: ErmWeekVisitSummary[] = importedErmBanner.groups.map((g) => ({
      week: g.week,
      namaFaskes: targetFaskes,
      totalKunjungan: g.totalKunjungan,
      rawRows: g.rawRows ?? g.totalKunjungan,
      duplicateDropped: g.duplicateDropped ?? 0,
      dailyCounts: g.dailyCounts ?? [],
    }));
    setSyncingErmAll(true);
    try {
      const res = await onSyncErmVisitsOnly(entries, importedErmBanner.sourceFileName);
      if (res.ok) {
        setImportedErmBanner(null);
        setFilterFaskes(targetFaskes);
      }
    } finally {
      setSyncingErmAll(false);
    }
  }

  async function handleImportCsv(file: File | undefined) {
    if (!file) return;
    setImporting(true);
    try {
      const bundle = await importFileForW2(file, defaultFaskes);
      if (bundle.groups.length === 0) {
        onNotify('File terbaca tetapi tidak ditemukan baris tanggal kunjungan yang valid.', 'info');
        return;
      }

      if (bundle.sourceType === 'erm') {
        const initialFaskes = (bundle.namaFaskes || defaultFaskes).trim();
        setImportedErmBanner(bundle);
        setImportedErmFaskes(initialFaskes);
        // Prefer currently open draft week if present; otherwise pick the week with the most visits
        // (avoids grabbing a 1-day Sunday tail like Dec 20 when the file covers Dec 13–20).
        const matchingCurrent = bundle.groups.find(
          (g) => g.week.tahun === draft.tahun && g.week.minggu === draft.minggu,
        );
        const largest = [...bundle.groups].sort(
          (a, b) => b.totalKunjungan - a.totalKunjungan,
        )[0];
        const picked = matchingCurrent || largest;
        applyErmGroupToDraft(picked, bundle.sourceFileName, initialFaskes);

        const weekSummaryText = bundle.groups
          .map((g) => `Mgg ${g.week.minggu}: X=${g.totalKunjungan}`)
          .join(', ');
        const skippedNote =
          bundle.skippedNoDate && bundle.skippedNoDate > 0
            ? ` (${bundle.skippedNoDate} baris tanpa tanggal valid dilewati)`
            : '';
        onNotify(
          `File ePus/eKlinik terbaca (${initialFaskes}): ${weekSummaryText}${skippedNote}. Cek faskes lalu klik "Simpan Semua Minggu" bila ingin langsung mengisi semua minggu sekaligus.`,
          bundle.groups.length > 1 || (bundle.skippedNoDate || 0) > 0 ? 'info' : 'ok',
        );
      } else {
        setImportedErmBanner(null);
        const first = bundle.groups[0];
        const existingSaved = reports.find(
          (r) =>
            r.tahun === first.week.tahun &&
            r.minggu === first.week.minggu &&
            r.namaFaskes.trim().toLowerCase() === first.namaFaskes.trim().toLowerCase(),
        );
        const existingDaily = normalizeDailyVisits(existingSaved?.dailyVisits);
        const hasExistingDaily = Object.keys(existingDaily).length > 0;
        const keptTotalX = existingSaved
          ? hasExistingDaily
            ? sumDailyVisits(existingDaily)
            : Math.max(existingSaved.totalKunjungan, first.totalKunjungan)
          : Math.max(first.totalKunjungan, sumW2DiseaseCases(first.counts));
        setDraft({
          id: existingSaved?.id,
          namaFaskes: existingSaved?.namaFaskes || first.namaFaskes,
          tahun: first.week.tahun,
          minggu: first.week.minggu,
          periodeMulai: first.week.startDmy,
          periodeSelesai: first.week.endDmy,
          hariTanggalKunjungan: first.week.hariTanggalLabel,
          periodePengambilanData: first.week.periodeLabel,
          counts: first.counts,
          totalKunjungan: keptTotalX,
          dailyVisits: existingDaily,
          sumberData: `Impor SKDR: ${bundle.sourceFileName} (${first.rowCount} kasus SKDR${hasExistingDaily ? ' · X eRM tetap terjaga' : ' — impor eRM untuk angka X sebenarnya'})`,
          skdrStatus: existingSaved?.skdrStatus || 'belum_diinput',
          skdrInputTanggal: existingSaved?.skdrInputTanggal || '',
          catatanPetugas:
            existingSaved?.catatanPetugas ||
            (bundle.groups.length > 1
              ? `File memuat ${bundle.groups.length} kelompok minggu/faskes; ditampilkan yang terbaru.`
              : ''),
        });
        onNotify(
          `File SKDR terbaca: ${sumW2DiseaseCases(first.counts)} kasus W2 pada Minggu ke-${first.week.minggu} (${first.namaFaskes}).${hasExistingDaily ? ' Rincian X per tanggal dari eRM tetap terjaga.' : ' Impor file eRM untuk Total Kunjungan (X) yang sebenarnya.'}`,
          'ok',
        );
        setViewMode('edit');
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal membaca file untuk W2.', 'err');
    } finally {
      setImporting(false);
    }
  }

  async function handleSave() {
    if (!draft.namaFaskes.trim()) {
      onNotify('Nama Faskes wajib diisi sebelum menyimpan.', 'err');
      return;
    }
    const savedId = await onSaveReport(draft);
    if (savedId) {
      setDraft((prev) => ({ ...prev, id: savedId }));
    }
  }

  async function handleDownloadPdf() {
    if (exportingPdf) return;
    setExportingPdf(true);
    try {
      const filename = await downloadW2Pdf(
        {
          namaFaskes: draft.namaFaskes,
          hariTanggalKunjungan: draft.hariTanggalKunjungan,
          periodePengambilanData: draft.periodePengambilanData,
          tanggalTtd: draft.periodeSelesai || draft.periodeMulai,
          counts: draft.counts,
          totalKunjungan: draft.totalKunjungan,
        },
        profile,
      );
      onNotify(`PDF W2 berhasil diunduh: ${filename}`, 'ok');
    } catch (err) {
      onNotify(
        err instanceof Error ? `Gagal membuat PDF W2: ${err.message}` : 'Gagal membuat file PDF W2.',
        'err',
      );
    } finally {
      setExportingPdf(false);
    }
  }

  function updateCount(kode: string, raw: string) {
    const val = Math.max(0, parseInt(raw || '0', 10) || 0);
    setDraft((prev) => ({
      ...prev,
      counts: {
        ...prev.counts,
        [kode]: val,
      },
    }));
  }

  function updateDailyVisit(iso: string, raw: string) {
    setDraft((prev) => {
      const nextDaily: Record<string, number> = { ...(prev.dailyVisits || {}) };
      if (raw.trim() === '') {
        delete nextDaily[iso];
      } else {
        nextDaily[iso] = Math.max(0, parseInt(raw, 10) || 0);
      }
      const nextTotal =
        Object.keys(nextDaily).length > 0 ? sumDailyVisits(nextDaily) : prev.totalKunjungan;
      return {
        ...prev,
        dailyVisits: nextDaily,
        totalKunjungan: nextTotal,
      };
    });
  }

  const pickerIso = dmyToIsoDate(draft.periodeMulai) || '';

  return (
    <div className="space-y-6">
      <div className="no-print space-y-5">
        {/* Baris Filter & Aksi Utama (Disederhanakan) */}
        <section className="bg-white border border-slate-200 rounded-lg p-3.5 flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                1. Pilih Minggu
              </label>
              <SearchSelect
                value={filterWeekKey}
                onChange={(e) => setFilterWeekKey(e.target.value)}
                className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md min-w-[215px]"
              >
                <option value="ALL">Semua Minggu</option>
                {weekOptions.map((wk) => (
                  <option key={wk.key} value={wk.key}>
                    W{wk.minggu}/{wk.tahun} ({wk.startDmy} s.d. {wk.endDmy})
                  </option>
                ))}
              </SearchSelect>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                2. Filter Faskes
              </label>
              <SearchSelect
                value={filterFaskes}
                onChange={(e) => setFilterFaskes(e.target.value)}
                className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md min-w-[190px]"
              >
                <option value="ALL">Semua Faskes</option>
                {faskesOptions.map((f) => (
                  <option key={f} value={f}>{f}</option>
                ))}
              </SearchSelect>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {filteredItems.length >= 2 && (
              <button
                type="button"
                onClick={() => handleBuildCombinedFromSaved(filterWeekKey)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0f4c5c] rounded-md hover:bg-[#0a3642] whitespace-nowrap"
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Lihat Gabungan SKDR</span>
              </button>
            )}
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer whitespace-nowrap">
              <Upload className="w-3.5 h-3.5" />
              <span>{importing ? 'Membaca...' : 'Impor Excel'}</span>
              <input
                type="file"
                accept=".csv,.xlsx,.xls"
                className="sr-only"
                onChange={(e) => {
                  void handleImportCsv(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </label>
            <button
              type="button"
              onClick={handleNewDraft}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0f4c5c] bg-[#eef5f7] border border-[#0f4c5c]/30 rounded-md hover:bg-[#dcecef] whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>W2 Baru</span>
            </button>
          </div>
        </section>

        {/* Main Split: Sidebar Rekap Mingguan Tunggal + Editor/Rekap/Preview */}
        <div className="grid grid-cols-1 lg:grid-cols-[330px_1fr] gap-6 items-start">
          {/* Left: Satu Kartu per Minggu & Faskes dengan Accordion Rincian per Tanggal */}
          <aside className="bg-white border border-slate-200 rounded-lg overflow-hidden lg:sticky lg:top-20">
            <div className="p-4 border-b border-slate-200">
              <h2 className="text-sm font-semibold text-slate-900">Rekap Mingguan W2</h2>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                {filteredItems.length} minggu · Kasus:{' '}
                <strong className="text-slate-800">{combinedStats.totalKasusPenyakit}</strong> · X:{' '}
                <strong className="text-slate-800">{combinedStats.totalKunjungan}</strong>
              </p>
              <p className="text-[11px] text-slate-400 mt-1">
                Klik faskes untuk lihat daftar pasien BNBA &amp; isi form.
              </p>

              {staleW2Items.length > 0 && (
                <div className="mt-2.5 rounded-md border border-amber-300 bg-amber-50 p-2.5 text-[11px] text-amber-900 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold">
                      {staleW2Items.length} arsip perlu disinkronkan
                    </span>
                    {!showSyncConfirm && (
                      <button
                        type="button"
                        disabled={saving || syncingBatch}
                        onClick={() => setShowSyncConfirm(true)}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-white bg-amber-700 rounded hover:bg-amber-800 disabled:opacity-50 shrink-0"
                      >
                        <RefreshCw className="w-3 h-3" />
                        <span>Rapikan Otomatis</span>
                      </button>
                    )}
                  </div>
                  {showSyncConfirm && (
                    <div className="space-y-2 pt-1.5 border-t border-amber-200">
                      <ul className="space-y-1 text-[11px] text-amber-950">
                        {staleW2Items.slice(0, 6).map((it) => {
                          const nextShown = it.caseCount === 0 ? 0 : it.totalKasusPenyakit;
                          const savedShown = it.saved
                            ? it.saved.totalKasusPenyakit !== nextShown
                              ? it.saved.totalKasusPenyakit
                              : it.savedTotalKasus
                            : 0;
                          return (
                            <li key={it.key} className="flex justify-between gap-2 tabular-nums">
                              <span className="truncate">
                                {it.namaFaskes} (W{it.minggu})
                              </span>
                              <span className="font-mono shrink-0">
                                {savedShown !== nextShown
                                  ? `${savedShown} → ${nextShown} kss`
                                  : `perbarui arsip (${nextShown} kss)`}{' '}
                                · X:{it.totalKunjungan}
                              </span>
                            </li>
                          );
                        })}
                        {staleW2Items.length > 6 && (
                          <li className="text-amber-800">
                            +{staleW2Items.length - 6} rekap lainnya
                          </li>
                        )}
                      </ul>
                      <p className="text-[10px] text-amber-800 leading-snug">
                        Hanya angka penyakit (A–AC) yang disamakan ke pasien BNBA. Total Kunjungan
                        (X) tetap aman dan tidak terhapus.
                      </p>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={saving || syncingBatch}
                          onClick={() => void handleSyncAllStaleToBnba()}
                          className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1 text-[11px] font-semibold text-white bg-amber-700 rounded hover:bg-amber-800 disabled:opacity-60"
                        >
                          <RefreshCw className={`w-3 h-3 ${syncingBatch ? 'animate-spin' : ''}`} />
                          <span>{syncingBatch ? 'Merapikan...' : 'Ya, Rapikan Semua'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={syncingBatch}
                          onClick={() => setShowSyncConfirm(false)}
                          className="px-2 py-1 text-[11px] font-medium text-amber-900 bg-white border border-amber-300 rounded hover:bg-amber-100"
                        >
                          Batal
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {filteredItems.length === 0 ? (
              <div className="p-5 text-center text-xs text-slate-500">
                <ClipboardList className="w-7 h-7 text-slate-300 mx-auto mb-2" />
                Belum ada data W2 yang sesuai filter. Unggah data SKDR/eRM atau klik{' '}
                <strong>Buat W2 Baru</strong>.
              </div>
            ) : (
              <ul className="divide-y divide-slate-200 max-h-[calc(100vh-220px)] overflow-y-auto">
                {filteredItems.map((item) => {
                  const selected =
                    (item.saved && draft.id === item.saved.id) ||
                    (!draft.id &&
                      draft.tahun === item.tahun &&
                      draft.minggu === item.minggu &&
                      draft.namaFaskes.trim().toLowerCase() === item.namaFaskes.toLowerCase());
                  return (
                    <li key={item.key}>
                      <button
                        type="button"
                        onClick={() => {
                          loadUnifiedIntoDraft(item);
                          setViewMode('edit');
                        }}
                        className={`w-full text-left px-4 py-3 transition-colors ${
                          selected
                            ? 'bg-[#eef5f7] border-l-4 border-l-[#0f4c5c]'
                            : 'bg-white hover:bg-slate-50 border-l-4 border-l-transparent'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-sm font-semibold text-slate-900 leading-snug truncate">
                            {item.namaFaskes}
                          </span>
                          <span className="text-xs font-mono font-semibold tabular-nums text-slate-700 shrink-0">
                            X: {item.totalKunjungan}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                          W{item.minggu}/{item.tahun} · {item.week.startDmy} – {item.week.endDmy}
                        </div>
                        <div className="mt-1.5 flex items-center justify-between gap-2">
                          {item.saved ? (
                            <StatusBadge status={item.skdrStatus} />
                          ) : (
                            <span className="text-[11px] font-medium text-amber-700">
                              Belum disimpan
                            </span>
                          )}
                          <span className="text-xs font-mono text-slate-700 tabular-nums shrink-0 text-right">
                            {item.totalKasusPenyakit} kasus
                            {item.caseCount === 0 && item.totalKasusPenyakit > 0 && (
                              <span className="block text-[10px] font-sans font-semibold text-amber-700">
                                Arsip · 0 BNBA
                              </span>
                            )}
                            {item.caseCount > 0 && item.hasStaleSavedCounts && (
                              <span className="block text-[10px] font-sans font-medium text-amber-700">
                                BNBA: {item.caseCount}
                              </span>
                            )}
                          </span>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </aside>

          {/* Right: Editor / Rekap Per Faskes / Preview */}
          <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            {/* Toolbar (Disederhanakan) */}
            <div className="p-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
              <div className="inline-flex bg-slate-100 p-1 rounded-md">
                {(
                  [
                    ['edit', 'Form W2'],
                    ['rekap', `Per Faskes (${filteredItems.length})`],
                    ['preview', 'Cetak PDF'],
                  ] as const
                ).map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setViewMode(k)}
                    className={`px-3 py-1 text-xs font-medium rounded whitespace-nowrap transition-colors tabular-nums ${
                      viewMode === k
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={exportingPdf}
                  onClick={() => void handleDownloadPdf()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0f4c5c] bg-[#eef5f7] border border-[#0f4c5c]/30 rounded-md hover:bg-[#dcebef] whitespace-nowrap disabled:opacity-60"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{exportingPdf ? 'Membuat...' : 'Unduh PDF'}</span>
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSave()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#0f4c5c] rounded-md hover:bg-[#0a3642] whitespace-nowrap disabled:opacity-60"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{saving ? 'Menyimpan...' : 'Simpan'}</span>
                </button>
                {draft.id && (
                  <button
                    type="button"
                    onClick={() => void onDeleteReport(draft.id!)}
                    title="Hapus laporan W2 ini"
                    className="p-1.5 text-slate-400 hover:text-[#b91c1c]"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            {viewMode === 'preview' ? (
              <div className="p-5 bg-slate-100 overflow-x-auto space-y-3">
                <div className="max-w-[780px] mx-auto flex flex-wrap items-center justify-between gap-2 bg-white border border-slate-200 rounded-md px-3.5 py-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <CopyButton compact text={tsvText} label="Salin Excel" />
                    <CopyButton compact text={summaryText} label="Salin Ringkas" />
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={onPrint}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 whitespace-nowrap"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>Cetak</span>
                    </button>
                    <button
                      type="button"
                      disabled={exportingPdf}
                      onClick={() => void handleDownloadPdf()}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-[#0f4c5c] bg-[#eef5f7] border border-[#0f4c5c]/30 rounded hover:bg-[#dcebef] whitespace-nowrap disabled:opacity-60"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Unduh PDF</span>
                    </button>
                  </div>
                </div>
                <div className="max-w-[780px] mx-auto bg-white border border-black p-8 shadow-xs">
                  <PrintW2Form
                    namaFaskes={draft.namaFaskes}
                    hariTanggalKunjungan={draft.hariTanggalKunjungan}
                    periodePengambilanData={draft.periodePengambilanData}
                    tanggalTtd={draft.periodeSelesai || draft.periodeMulai}
                    counts={draft.counts}
                    totalKunjungan={draft.totalKunjungan}
                    profile={profile}
                  />
                </div>
              </div>
            ) : viewMode === 'rekap' ? (
              <div className="p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      Rekapitulasi Per Nama Faskes &amp; Seluruhnya
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                      Menampilkan {filteredItems.length} rekap mingguan · Total Kasus (A–AC):{' '}
                      <strong className="text-slate-800">{combinedStats.totalKasusPenyakit}</strong>{' '}
                      · Total Kunjungan (X):{' '}
                      <strong className="text-slate-800">{combinedStats.totalKunjungan}</strong>
                    </p>
                  </div>
                  {filteredItems.length >= 1 && (
                    <button
                      type="button"
                      onClick={() => handleBuildCombinedFromSaved(filterWeekKey)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#0f4c5c] rounded-md hover:bg-[#0a3642] whitespace-nowrap"
                    >
                      <Layers className="w-3.5 h-3.5" />
                      <span>Muat Sebagai W2 Seluruhnya</span>
                    </button>
                  )}
                </div>

                {filteredItems.length === 0 ? (
                  <div className="py-10 text-center text-sm text-slate-500 border border-dashed border-slate-200 rounded-md">
                    Belum ada laporan W2 sesuai filter di atas.
                  </div>
                ) : (
                  <div className="overflow-x-auto border border-slate-200 rounded-md">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="bg-slate-50 text-slate-600">
                        <tr className="border-b border-slate-200">
                          <th className="py-2.5 px-3 font-medium">Nama Faskes</th>
                          <th className="py-2.5 px-3 font-medium">Minggu (Minggu–Sabtu)</th>
                          <th className="py-2.5 px-3 font-medium text-right">Kasus (A–AC)</th>
                          <th className="py-2.5 px-3 font-medium text-right">Kunjungan (X)</th>
                          <th className="py-2.5 px-3 font-medium">Status SKDR</th>
                          <th className="py-2.5 px-3 font-medium text-right">Aksi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredItems.map((item) => (
                          <tr key={item.key} className="hover:bg-slate-50">
                            <td className="py-2.5 px-3 font-semibold text-slate-900">
                              {item.namaFaskes}
                            </td>
                            <td className="py-2.5 px-3 text-slate-600 tabular-nums">
                              W{item.minggu}/{item.tahun} ({item.week.startDmy} s.d.{' '}
                              {item.week.endDmy})
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                              {item.totalKasusPenyakit}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono font-semibold tabular-nums text-slate-900">
                              {item.totalKunjungan}
                            </td>
                            <td className="py-2.5 px-3">
                              {item.saved ? (
                                <StatusBadge status={item.skdrStatus} />
                              ) : (
                                <span className="text-[11px] text-amber-700">Belum disimpan</span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              <button
                                type="button"
                                onClick={() => {
                                  loadUnifiedIntoDraft(item);
                                  setViewMode('edit');
                                }}
                                className="text-xs font-medium text-[#0f4c5c] hover:underline"
                              >
                                Buka
                              </button>
                            </td>
                          </tr>
                        ))}
                        <tr className="bg-slate-50 font-semibold border-t border-slate-300">
                          <td className="py-2.5 px-3 text-slate-900">
                            Total Seluruhnya ({combinedStats.faskesCount} faskes)
                          </td>
                          <td className="py-2.5 px-3 text-slate-600">—</td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900">
                            {combinedStats.totalKasusPenyakit}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#0f4c5c]">
                            {combinedStats.totalKunjungan}
                          </td>
                          <td colSpan={2} />
                        </tr>
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            ) : (
              <div className="p-6 space-y-5">
                {importedErmBanner && importedErmBanner.sourceType === 'erm' && (() => {
                  const totalImportedX = importedErmBanner.groups.reduce(
                    (sum, g) => sum + g.totalKunjungan,
                    0,
                  );
                  const bannerFaskesOptions = Array.from(
                    new Set(
                      [
                        ...faskesOptions,
                        importedErmBanner.namaFaskes,
                        importedErmFaskes,
                      ]
                        .map((s) => (s || '').trim())
                        .filter(Boolean),
                    ),
                  )
                    .sort((a, b) => a.localeCompare(b))
                    .map((name) => ({ value: name, label: name }));
                  return (
                    <div className="p-3.5 bg-[#eef5f7] border border-[#cbdce1] rounded-md space-y-2.5 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-[#0f4c5c]">
                          Hasil Impor ePuskesmas / eKlinik: {importedErmBanner.sourceFileName} (
                          {importedErmBanner.groups.length} minggu · Total X = {totalImportedX})
                        </span>
                        <button
                          type="button"
                          onClick={() => setImportedErmBanner(null)}
                          className="text-slate-500 hover:text-slate-800"
                        >
                          Tutup
                        </button>
                      </div>
                      <div className="flex flex-wrap items-end justify-between gap-2.5">
                        <div className="min-w-[220px] flex-1 max-w-xs">
                          <label className="block text-[11px] font-medium text-slate-600 mb-1">
                            Simpan X ke Faskes
                          </label>
                          <SearchSelect
                            value={importedErmFaskes || importedErmBanner.namaFaskes || defaultFaskes}
                            onValueChange={(val) => {
                              setImportedErmFaskes(val);
                              const activeGrp = importedErmBanner.groups.find(
                                (g) => g.week.tahun === draft.tahun && g.week.minggu === draft.minggu,
                              );
                              if (activeGrp) {
                                applyErmGroupToDraft(activeGrp, importedErmBanner.sourceFileName, val);
                              }
                            }}
                            options={bannerFaskesOptions}
                            allowCustom
                            placeholder="Pilih faskes tujuan..."
                            searchPlaceholder="Cari atau ketik nama faskes..."
                            className="w-full px-2.5 py-1.5 text-xs bg-white text-slate-800 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                          />
                        </div>
                        {onSyncErmVisitsOnly && (
                          <button
                            type="button"
                            disabled={saving || syncingErmAll}
                            onClick={() => void handleSyncAllImportedErmWeeks()}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0f4c5c] rounded-md hover:bg-[#0a3642] disabled:opacity-60 whitespace-nowrap"
                          >
                            <Save className="w-3.5 h-3.5" />
                            <span>
                              {syncingErmAll
                                ? 'Menyimpan...'
                                : `Simpan Semua (${importedErmBanner.groups.length} Minggu · X = ${totalImportedX}) ke W2`}
                            </span>
                          </button>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {importedErmBanner.groups.map((g) => {
                          const isActive =
                            draft.tahun === g.week.tahun && draft.minggu === g.week.minggu;
                          return (
                            <button
                              key={g.week.key}
                              type="button"
                              onClick={() =>
                                applyErmGroupToDraft(
                                  g,
                                  importedErmBanner.sourceFileName,
                                  importedErmFaskes,
                                )
                              }
                              className={`px-2.5 py-1.5 rounded border text-left tabular-nums transition-colors ${
                                isActive
                                  ? 'bg-[#0f4c5c] text-white border-[#0f4c5c]'
                                  : 'bg-white text-slate-700 border-slate-300 hover:border-[#0f4c5c]'
                              }`}
                            >
                              <div className="font-semibold">
                                Mgg {g.week.minggu}/{g.week.tahun} · X = {g.totalKunjungan}
                              </div>
                              <div className={`text-[11px] ${isActive ? 'text-white/80' : 'text-slate-500'}`}>
                                {g.week.startDmy} s.d. {g.week.endDmy}
                                {(g.duplicateDropped || 0) > 0
                                  ? ` · ${g.duplicateDropped} duplikat file diabaikan`
                                  : ''}
                              </div>
                              {g.dailyCounts && g.dailyCounts.length > 0 && (
                                <div className={`text-[10px] mt-0.5 ${isActive ? 'text-white/75' : 'text-slate-500'}`}>
                                  {g.dailyCounts
                                    .map((d) => `${d.dateDmy.slice(0, 5)}: ${d.count}`)
                                    .join(' · ')}
                                </div>
                              )}
                            </button>
                          );
                        })}
                      </div>
                      {(importedErmBanner.skippedNoDate || 0) > 0 && (
                        <div className="text-[#b91c1c] font-medium">
                          {importedErmBanner.skippedNoDate} baris eRM dilewati karena kolom tanggal kosong/tidak terbaca.
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* Identitas Faskes & Periode Minggu-Sabtu */}
                <div className="space-y-3">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Nama Faskes
                      </label>
                      <input
                        type="text"
                        list="w2-faskes-list"
                        value={draft.namaFaskes}
                        onChange={(e) => setDraft({ ...draft, namaFaskes: e.target.value })}
                        placeholder="Contoh: PKM. CIMARAGAS"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                      />
                      <datalist id="w2-faskes-list">
                        <option value="Seluruh Faskes (Gabungan)" />
                        {faskesOptions.map((f) => (
                          <option key={f} value={f} />
                        ))}
                      </datalist>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Tanggal Acuan (Auto Minggu–Sabtu)
                      </label>
                      <input
                        type="date"
                        value={pickerIso}
                        onChange={(e) => handlePickDateForWeek(e.target.value)}
                        className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Status Web SKDR
                      </label>
                      <SearchSelect
                        value={draft.skdrStatus}
                        onChange={(e) => {
                          const next = e.target.value as SkdrSyncStatus;
                          const today = new Date();
                          const dmy = `${pad2(today.getDate())}-${pad2(today.getMonth() + 1)}-${today.getFullYear()}`;
                          setDraft({
                            ...draft,
                            skdrStatus: next,
                            skdrInputTanggal:
                              next !== 'belum_diinput' && !draft.skdrInputTanggal
                                ? dmy
                                : draft.skdrInputTanggal,
                          });
                        }}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                      >
                        <option value="belum_diinput">Belum diinput</option>
                        <option value="sudah_diinput">Sudah diinput</option>
                        <option value="sudah_diverifikasi">Terverifikasi</option>
                      </SearchSelect>
                    </div>
                  </div>

                  <details className="rounded-md border border-slate-200 bg-slate-50/70 px-3 py-2">
                    <summary className="text-xs font-medium text-slate-600 cursor-pointer select-none">
                      Detail Periode, Tanggal Input &amp; Catatan (opsional)
                    </summary>
                    <div className="mt-3 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                      <div className="md:col-span-2">
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Hari/Tanggal Kunjungan
                        </label>
                        <input
                          type="text"
                          value={draft.hariTanggalKunjungan}
                          onChange={(e) =>
                            setDraft({ ...draft, hariTanggalKunjungan: e.target.value })
                          }
                          className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-md"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Tanggal Input SKDR
                        </label>
                        <input
                          type="text"
                          value={draft.skdrInputTanggal}
                          onChange={(e) => setDraft({ ...draft, skdrInputTanggal: e.target.value })}
                          placeholder="DD-MM-YYYY"
                          className="w-full px-3 py-1.5 text-sm font-mono bg-white border border-slate-300 rounded-md"
                        />
                      </div>
                      <div className="md:col-span-2">
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Periode Pengambilan Data
                        </label>
                        <input
                          type="text"
                          value={draft.periodePengambilanData}
                          onChange={(e) =>
                            setDraft({ ...draft, periodePengambilanData: e.target.value })
                          }
                          className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-md"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Catatan Petugas
                        </label>
                        <input
                          type="text"
                          value={draft.catatanPetugas}
                          onChange={(e) => setDraft({ ...draft, catatanPetugas: e.target.value })}
                          placeholder="Opsional..."
                          className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-md"
                        />
                      </div>
                    </div>
                  </details>
                </div>

                {/* Strip Ringkas + 1 Tombol Hitung Ulang */}
                <div className="flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-md">
                  <div className="flex items-center gap-2 text-xs text-slate-700">
                    <CalendarRange className="w-4 h-4 text-[#0f4c5c] shrink-0" />
                    <span>
                      <strong>W{draft.minggu}/{draft.tahun}</strong> ({draft.periodeMulai} –{' '}
                      {draft.periodeSelesai}) · Total Kasus:{' '}
                      <strong className="font-mono tabular-nums text-slate-900">
                        {totalKasusPenyakit}
                      </strong>
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      handleAutoCountFromCases(
                        draft.namaFaskes.trim().toLowerCase() === 'seluruh faskes (gabungan)'
                          ? 'all'
                          : 'draft_faskes',
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-[#0f4c5c] bg-white border border-[#0f4c5c]/30 rounded hover:bg-[#eef5f7] whitespace-nowrap"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Hitung Ulang dari BNBA</span>
                  </button>
                </div>

                {(() => {
                  const bnbaCountInDraft = draftDayRows.reduce((s, r) => s + r.kasusCount, 0);
                  const isCombinedDraft =
                    draft.namaFaskes.trim().toLowerCase() === 'seluruh faskes (gabungan)';
                  if (totalKasusPenyakit === bnbaCountInDraft) return null;
                  const diff = totalKasusPenyakit - bnbaCountInDraft;
                  return (
                    <div className="rounded-md border border-amber-300 bg-amber-50 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-amber-900">
                      <span className="leading-relaxed">
                        <strong>Selisih data W2 vs BNBA:</strong> Rekap ini tertulis{' '}
                        <strong className="font-mono">{totalKasusPenyakit} kasus</strong>, sedangkan
                        data pasien (BNBA) yang ada di minggu ini berjumlah{' '}
                        <strong className="font-mono">{bnbaCountInDraft} pasien</strong>
                        {diff > 0
                          ? ` (+${diff} dari arsip W2 tanpa baris pasien BNBA).`
                          : ` (ada ${Math.abs(diff)} pasien BNBA belum terhitung di rekap ini).`}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleAutoCountFromCases(isCombinedDraft ? 'all' : 'draft_faskes')}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-amber-700 rounded hover:bg-amber-800 shrink-0 whitespace-nowrap"
                      >
                        <RefreshCw className="w-3 h-3" />
                        <span>Samakan ke Data BNBA ({bnbaCountInDraft})</span>
                      </button>
                    </div>
                  );
                })()}

                {/* Daftar Pasien BNBA pada Minggu & Faskes ini */}
                <div className="border border-slate-200 rounded-md overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setShowBnbaList((v) => !v)}
                    className="w-full px-4 py-2.5 bg-[#eef5f7]/60 hover:bg-[#eef5f7] flex items-center justify-between gap-2 text-xs font-semibold text-[#0f4c5c]"
                  >
                    <span>
                      Lihat Daftar Pasien BNBA ({draftBnbaCases.length} pasien)
                    </span>
                    {showBnbaList ? (
                      <ChevronUp className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </button>
                  {showBnbaList && (
                    <div className="bg-white border-t border-slate-200">
                      {draftBnbaCases.length === 0 ? (
                        <div className="px-4 py-3 text-xs text-slate-500">
                          Tidak ada baris pasien BNBA tersimpan untuk{' '}
                          <strong>{draft.namaFaskes}</strong> di <strong>W{draft.minggu}/{draft.tahun}</strong>.
                        </div>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-xs border-collapse min-w-[520px]">
                            <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                              <tr>
                                <th className="py-1.5 px-2.5 text-left">Tgl</th>
                                <th className="py-1.5 px-2.5 text-left">Nama Pasien</th>
                                <th className="py-1.5 px-2.5 text-center">L/P · Umur</th>
                                <th className="py-1.5 px-2.5 text-left">Penyakit</th>
                                <th className="py-1.5 px-2.5 text-left">Desa / Faskes</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {draftBnbaCases.map((c) => (
                                <tr key={c.id} className="hover:bg-slate-50">
                                  <td className="py-1.5 px-2.5 whitespace-nowrap font-mono text-slate-600">
                                    {c.tglPeriksa}
                                  </td>
                                  <td className="py-1.5 px-2.5 font-medium text-slate-900">
                                    {c.namaPasien || c.inisial}
                                  </td>
                                  <td className="py-1.5 px-2.5 text-center whitespace-nowrap text-slate-600">
                                    {c.jenisKelamin || '-'} · {c.umurTahun || 0}t
                                    {c.umurBulan ? ` ${c.umurBulan}b` : ''}
                                    {c.umurHari ? ` ${c.umurHari}h` : ''}
                                  </td>
                                  <td className="py-1.5 px-2.5 text-slate-800 font-medium">
                                    {c.kasus}
                                  </td>
                                  <td className="py-1.5 px-2.5 text-slate-500">
                                    {c.kelurahan || '-'}
                                    {draft.namaFaskes.trim().toLowerCase() === 'seluruh faskes (gabungan)' &&
                                      c.namaFaskes && ` · ${c.namaFaskes}`}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Rincian Kunjungan (X) & Kasus per Tanggal (Minggu–Sabtu) */}
                <div className="border border-slate-200 rounded-md overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setShowDailyEditor((v) => !v)}
                    className="w-full px-4 py-2.5 bg-slate-50 hover:bg-slate-100 flex items-center justify-between gap-2 text-xs font-semibold text-slate-800"
                  >
                    <span className="flex items-center gap-2">
                      <span>Rincian per Tanggal — Minggu ke-{draft.minggu}/{draft.tahun}</span>
                      <span className="font-normal text-slate-500 tabular-nums">
                        ({draft.periodeMulai} s.d. {draft.periodeSelesai})
                      </span>
                    </span>
                    <span className="inline-flex items-center gap-2 font-mono tabular-nums text-[#0f4c5c]">
                      <span>
                        X: {draftHasDailyVisits ? draftDailySum : draft.totalKunjungan}
                      </span>
                      {showDailyEditor ? (
                        <ChevronUp className="w-4 h-4 text-slate-500" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-slate-500" />
                      )}
                    </span>
                  </button>
                  {showDailyEditor && (
                    <div className="p-3 bg-white border-t border-slate-200 space-y-2">
                      <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2">
                        {draftDayRows.map((row) => (
                          <div
                            key={row.iso}
                            className={`p-2 rounded border text-center space-y-1 ${
                              row.kasusCount > 0 || (Number(row.kunjunganValue) || 0) > 0
                                ? 'border-[#cbdce1] bg-[#eef5f7]/40'
                                : 'border-slate-200 bg-slate-50/50'
                            }`}
                          >
                            <div className="text-[11px] font-semibold text-slate-700">
                              {row.shortLabel}
                            </div>
                            <div className="text-[10px] text-slate-500 tabular-nums">
                              Kasus: <strong className="text-slate-800">{row.kasusCount}</strong>
                            </div>
                            <input
                              type="number"
                              min={0}
                              placeholder="X"
                              value={row.kunjunganValue}
                              onChange={(e) => updateDailyVisit(row.iso, e.target.value)}
                              aria-label={`Total kunjungan tanggal ${row.dmy}`}
                              className="w-full py-1 px-1.5 text-center text-xs font-mono tabular-nums bg-white border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                            />
                          </div>
                        ))}
                      </div>
                      <p className="text-[11px] text-slate-500">
                        Mengunggah ulang file eRM untuk tanggal yang sama akan menimpa angka di
                        tanggal tersebut (tidak duplikat), sementara tanggal lain di minggu yang
                        sama tetap tersimpan.
                      </p>
                    </div>
                  )}
                </div>

                {/* Tabel 24 Kode Epid + X Total Kunjungan */}
                <div className="overflow-x-auto border border-slate-200 rounded-md">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead className="bg-slate-50 text-slate-700 text-xs">
                      <tr className="border-b border-slate-200">
                        <th className="py-2.5 px-3 font-semibold text-center w-24">Kode Epid</th>
                        <th className="py-2.5 px-3 font-semibold">Nama Penyakit</th>
                        <th className="py-2.5 px-3 font-semibold text-center w-36">Kasus</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {W2_DISEASES.map((d) => {
                        const val = draft.counts[d.kode] ?? 0;
                        return (
                          <tr
                            key={d.kode}
                            className={val > 0 ? 'bg-[#eef5f7]/50' : 'hover:bg-slate-50'}
                          >
                            <td className="py-1.5 px-3 text-center font-mono font-semibold text-slate-800">
                              {d.kode}
                            </td>
                            <td className="py-1.5 px-3 text-slate-800">{d.nama}</td>
                            <td className="py-1 px-3 text-center">
                              <input
                                type="number"
                                min={0}
                                value={val}
                                onChange={(e) => updateCount(d.kode, e.target.value)}
                                className={`w-24 text-center py-1 text-sm font-mono tabular-nums border rounded focus:outline-none focus:ring-2 focus:ring-[#0f4c5c] ${
                                  val > 0
                                    ? 'border-[#0f4c5c]/40 bg-white font-semibold text-[#0f4c5c]'
                                    : 'border-slate-200 bg-white text-slate-700'
                                }`}
                              />
                            </td>
                          </tr>
                        );
                      })}
                      <tr className="bg-slate-100 border-t-2 border-slate-300">
                        <td className="py-2.5 px-3 text-center font-mono font-bold text-slate-900">
                          {W2_TOTAL_ROW.kode}
                        </td>
                        <td className="py-2.5 px-3 font-bold text-slate-900">
                          <div>{W2_TOTAL_ROW.nama}</div>
                          <button
                            type="button"
                            onClick={() =>
                              setDraft((prev) => ({
                                ...prev,
                                totalKunjungan: totalKasusPenyakit,
                              }))
                            }
                            className="text-[11px] font-normal text-[#0f4c5c] hover:underline mt-0.5"
                          >
                            Samakan dengan jumlah kasus A–AC ({totalKasusPenyakit})
                          </button>
                        </td>
                        <td className="py-2 px-3 text-center">
                          <input
                            type="number"
                            min={0}
                            value={draft.totalKunjungan}
                            onChange={(e) =>
                              setDraft((prev) => ({
                                ...prev,
                                totalKunjungan: Math.max(0, parseInt(e.target.value || '0', 10) || 0),
                              }))
                            }
                            className="w-24 text-center py-1.5 text-sm font-mono font-bold tabular-nums border border-slate-400 bg-white rounded focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                          />
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Print Target */}
      <div className="print-only">
        <PrintW2Form
          namaFaskes={draft.namaFaskes}
          hariTanggalKunjungan={draft.hariTanggalKunjungan}
          periodePengambilanData={draft.periodePengambilanData}
          tanggalTtd={draft.periodeSelesai || draft.periodeMulai}
          counts={draft.counts}
          totalKunjungan={draft.totalKunjungan}
          profile={profile}
        />
      </div>
    </div>
  );
}
