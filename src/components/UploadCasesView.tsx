import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Download,
  FilePlus2,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import type { EbsReportDoc, ErmRow, SkdrCaseRecord } from '../types';
import type { ParsedSkdrRow } from '../utils/fileParser';
import {
  dmySortKey,
  dmyToIsoDate,
  formatAgeLabel,
  formatReadableAddress,
  isDmyInRange,
  isoDateToDmy,
  matchSkdrWithErm,
  parseErmRows,
  parseSkdrRows,
  readTableFromFile,
} from '../utils/fileParser';
import {
  buildBnbaSnapshot,
  downloadCsvFile,
  formatBnbaAsCsv,
  formatBnbaAsTsv,
} from '../utils/surveillanceCopy';
import {
  countErmRowsWithoutValidDate,
  extractErmHeaderFaskes,
  summarizeErmVisitsByWeek,
  type ErmWeekVisitSummary,
} from '../utils/w2Report';
import { getEbsReportsNeedingAttention, normalizeFaskesKey } from '../utils/ebsSyncCheck';
import { CopyButton } from './CopyButton';
import { SearchSelect } from './SearchSelect';

interface UploadCasesViewProps {
  uid: string;
  defaultFaskes: string;
  faskesNames?: string[];
  cases: SkdrCaseRecord[];
  ebsReports: EbsReportDoc[];
  onGoToEbsReport: (report: EbsReportDoc) => void;
  onSaveMergedCases: (
    merged: Omit<SkdrCaseRecord, 'ebsStatus'>[],
    label: string,
    ermVisitUpdates?: ErmWeekVisitSummary[],
    ermSourceFile?: string,
  ) => Promise<{
    ok: boolean;
    count: number;
    created?: number;
    updated?: number;
    w2Created?: number;
    w2Updated?: number;
    error?: string;
  }>;
  onSyncErmVisitsOnly: (
    entries: ErmWeekVisitSummary[],
    sourceFileName: string,
  ) => Promise<{ ok: boolean; created: number; updated: number; totalX: number; error?: string }>;
  onCreateEbsFromCases: (selected: SkdrCaseRecord[]) => void;
  onDeleteCase: (id: string) => Promise<void>;
  onDeleteCasesBulk: (ids: string[]) => Promise<void>;
  saving: boolean;
}

function getIsoBounds(datesDmy: string[]): { min: string; max: string } {
  const isoList = datesDmy.map(dmyToIsoDate).filter(Boolean).sort();
  if (isoList.length === 0) return { min: '', max: '' };
  return { min: isoList[0], max: isoList[isoList.length - 1] };
}

export function UploadCasesView({
  uid,
  defaultFaskes,
  faskesNames = [],
  cases,
  ebsReports,
  onGoToEbsReport,
  onSaveMergedCases,
  onSyncErmVisitsOnly,
  onCreateEbsFromCases,
  onDeleteCase,
  onDeleteCasesBulk,
  saving,
}: UploadCasesViewProps) {
  const ebsAttentionList = useMemo(
    () => getEbsReportsNeedingAttention(ebsReports, cases),
    [ebsReports, cases],
  );
  const skdrInputRef = useRef<HTMLInputElement>(null);
  const ermInputRef = useRef<HTMLInputElement>(null);

  const [skdrFileName, setSkdrFileName] = useState('');
  const [ermFileName, setErmFileName] = useState('');
  const [ermFaskes, setErmFaskes] = useState('');
  const [skdrBuffer, setSkdrBuffer] = useState<ParsedSkdrRow[]>([]);
  const [ermBuffer, setErmBuffer] = useState<ErmRow[]>([]);
  const [syncErmToW2, setSyncErmToW2] = useState(true);
  const [uploadStartDate, setUploadStartDate] = useState('');
  const [uploadEndDate, setUploadEndDate] = useState('');
  const [parseError, setParseError] = useState('');
  const [infoNotice, setInfoNotice] = useState('');

  // Saved cases filters
  const [search, setSearch] = useState('');
  const [filterWeek, setFilterWeek] = useState('semua');
  const [filterDisease, setFilterDisease] = useState('semua');
  const [filterMatch, setFilterMatch] = useState<'semua' | 'cocok' | 'belum'>('semua');
  const [filterFaskes, setFilterFaskes] = useState('semua');
  const [savedStartDate, setSavedStartDate] = useState('');
  const [savedEndDate, setSavedEndDate] = useState('');
  const [confirmPruneSaved, setConfirmPruneSaved] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Smart auto-selection for EBS per Faskes (pick date + disease + faskes -> auto-marks cases)
  const [smartDate, setSmartDate] = useState('');
  const [smartDisease, setSmartDisease] = useState('');
  const [smartFaskes, setSmartFaskes] = useState('');
  const [skipAlreadyInput, setSkipAlreadyInput] = useState(true);

  const skdrDateBounds = useMemo(
    () => getIsoBounds(skdrBuffer.map((r) => r.tglPeriksa)),
    [skdrBuffer],
  );

  const ermDateBounds = useMemo(
    () => getIsoBounds(ermBuffer.map((r) => r.tanggal)),
    [ermBuffer],
  );

  async function handleSkdrUpload(file: File | undefined) {
    if (!file) return;
    setParseError('');
    setInfoNotice('');
    try {
      const table = await readTableFromFile(file);
      const parsed = parseSkdrRows(table);
      const bounds = getIsoBounds(parsed.map((r) => r.tglPeriksa));
      setSkdrBuffer(parsed);
      setSkdrFileName(file.name);
      const skdrRangeLabel =
        bounds.min && bounds.max
          ? `${isoDateToDmy(bounds.min)} s.d. ${isoDateToDmy(bounds.max)}`
          : 'tanggal belum terbaca';

      if (ermBuffer.length > 0 && ermDateBounds.min && ermDateBounds.max) {
        const overlapCount = parsed.filter((r) =>
          isDmyInRange(r.tglPeriksa, ermDateBounds.min, ermDateBounds.max),
        ).length;
        if (overlapCount > 0) {
          setUploadStartDate(ermDateBounds.min);
          setUploadEndDate(ermDateBounds.max);
          setInfoNotice(
            `File SKDR "${file.name}" terbaca: ${parsed.length} baris (${skdrRangeLabel}). Rentang otomatis disamakan dengan eRM (${overlapCount} kasus cocok rentang tanggal).`,
          );
        } else {
          setUploadStartDate(bounds.min);
          setUploadEndDate(bounds.max);
          setInfoNotice(
            `File SKDR "${file.name}" terbaca: ${parsed.length} baris (${skdrRangeLabel}). Tanggal eRM (${isoDateToDmy(ermDateBounds.min)} s.d. ${isoDateToDmy(ermDateBounds.max)}) berbeda, jadi seluruh ${parsed.length} kasus SKDR tetap ditampilkan (pencocokan nama/NIK tetap dijalankan).`,
          );
        }
      } else {
        setUploadStartDate(bounds.min);
        setUploadEndDate(bounds.max);
        setInfoNotice(
          `File SKDR "${file.name}" terbaca: ${parsed.length} baris (${skdrRangeLabel}). Atur rentang tanggal bila hanya ingin memakai tanggal tertentu.`,
        );
      }
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Gagal membaca file SKDR.');
    }
  }

  async function handleErmUpload(file: File | undefined) {
    if (!file) return;
    setParseError('');
    setInfoNotice('');
    try {
      const table = await readTableFromFile(file);
      const parsed = parseErmRows(table);
      const detectedFaskes = extractErmHeaderFaskes(table, defaultFaskes);
      const bounds = getIsoBounds(parsed.map((r) => r.tanggal));
      setErmBuffer(parsed);
      setErmFileName(file.name);
      setErmFaskes(detectedFaskes);
      setSyncErmToW2(true);
      const ermRangeLabel =
        bounds.min && bounds.max
          ? `${isoDateToDmy(bounds.min)} s.d. ${isoDateToDmy(bounds.max)}`
          : 'tanggal belum terbaca';

      if (bounds.min && bounds.max && skdrBuffer.length > 0) {
        const overlapCount = skdrBuffer.filter((r) =>
          isDmyInRange(r.tglPeriksa, bounds.min, bounds.max),
        ).length;
        if (overlapCount > 0) {
          setUploadStartDate(bounds.min);
          setUploadEndDate(bounds.max);
          setInfoNotice(
            `Laporan Harian eRM "${file.name}" terbaca: ${parsed.length} kunjungan (${detectedFaskes}, ${ermRangeLabel}). Rentang SKDR disesuaikan ke tanggal eRM (${overlapCount} dari ${skdrBuffer.length} kasus). Klik "Semua Tanggal" jika ingin memakai seluruh isi SKDR.`,
          );
        } else {
          // Keep SKDR range so cases are never silently hidden when dates do not overlap
          setUploadStartDate(skdrDateBounds.min);
          setUploadEndDate(skdrDateBounds.max);
          const skdrRangeLabel =
            skdrDateBounds.min && skdrDateBounds.max
              ? `${isoDateToDmy(skdrDateBounds.min)} s.d. ${isoDateToDmy(skdrDateBounds.max)}`
              : 'tanggal SKDR belum terbaca';
          setInfoNotice(
            `Laporan Harian eRM "${file.name}" terbaca: ${parsed.length} kunjungan (${detectedFaskes}, ${ermRangeLabel}). Rentang eRM tidak beririsan dengan SKDR (${skdrRangeLabel}), sehingga seluruh ${skdrBuffer.length} kasus SKDR tetap ditampilkan dan tidak dibuang.`,
          );
        }
      } else {
        setInfoNotice(
          `Laporan Harian eRM "${file.name}" terbaca: ${parsed.length} kunjungan (${detectedFaskes}, ${ermRangeLabel}). Data di luar SKDR tidak disimpan ke daftar kasus dan hanya dihitung sebagai Total Kunjungan (X) di Laporan W2.`,
        );
      }
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Gagal membaca file eRM.');
    }
  }

  const skdrInRange = useMemo(
    () =>
      skdrBuffer.filter((row) => isDmyInRange(row.tglPeriksa, uploadStartDate, uploadEndDate)),
    [skdrBuffer, uploadStartDate, uploadEndDate],
  );

  const discardedUploadCount = skdrBuffer.length - skdrInRange.length;

  const previewMerged = useMemo(() => {
    if (skdrInRange.length === 0) return [];
    return matchSkdrWithErm(
      skdrInRange,
      ermBuffer,
      uid,
      skdrFileName || 'upload-skdr',
      ermFaskes,
    );
  }, [skdrInRange, ermBuffer, uid, skdrFileName, ermFaskes]);

  const previewMatchedCount = useMemo(
    () => previewMerged.filter((m) => m.matchedErm).length,
    [previewMerged],
  );

  const existingCaseKeys = useMemo(() => {
    const idSet = new Set<string>();
    const skdrIdSet = new Set<string>();
    for (const c of cases) {
      idSet.add(c.id);
      if (c.idSkdr) skdrIdSet.add(c.idSkdr);
    }
    return { idSet, skdrIdSet };
  }, [cases]);

  const { previewNewCount, previewExistingCount } = useMemo(() => {
    let existingCount = 0;
    let newCount = 0;
    for (const m of previewMerged) {
      if (
        existingCaseKeys.idSet.has(m.id) ||
        (m.idSkdr && existingCaseKeys.skdrIdSet.has(m.idSkdr))
      ) {
        existingCount += 1;
      } else {
        newCount += 1;
      }
    }
    return { previewNewCount: newCount, previewExistingCount: existingCount };
  }, [previewMerged, existingCaseKeys]);

  const ermFaskesOptions = useMemo(() => {
    const map = new Map<string, string>();
    const add = (raw?: string) => {
      const cleaned = (raw || '').trim();
      if (!cleaned || cleaned.toLowerCase() === 'seluruh faskes (gabungan)') return;
      const key = cleaned.toLowerCase();
      if (!map.has(key)) map.set(key, cleaned);
    };
    add(defaultFaskes);
    add(ermFaskes);
    for (const f of faskesNames) add(f);
    for (const c of cases) add(c.namaFaskes);
    return Array.from(map.values())
      .sort((a, b) => a.localeCompare(b))
      .map((name) => ({ value: name, label: name }));
  }, [defaultFaskes, ermFaskes, faskesNames, cases]);

  const ermWeekSummaries = useMemo(
    () => summarizeErmVisitsByWeek(ermBuffer, ermFaskes || defaultFaskes),
    [ermBuffer, ermFaskes, defaultFaskes],
  );

  const ermUniqueTotal = useMemo(
    () => ermWeekSummaries.reduce((sum, g) => sum + g.totalKunjungan, 0),
    [ermWeekSummaries],
  );

  const ermDuplicateDropped = useMemo(
    () => ermWeekSummaries.reduce((sum, g) => sum + g.duplicateDropped, 0),
    [ermWeekSummaries],
  );

  const ermSkippedNoDate = useMemo(
    () => countErmRowsWithoutValidDate(ermBuffer),
    [ermBuffer],
  );

  const discardedNonSkdrErmCount = Math.max(0, ermUniqueTotal - previewMatchedCount);

  function clearUploadBuffers() {
    setSkdrBuffer([]);
    setErmBuffer([]);
    setSkdrFileName('');
    setErmFileName('');
    setErmFaskes('');
    setUploadStartDate('');
    setUploadEndDate('');
  }

  function handlePruneUploadBuffer() {
    if (discardedUploadCount <= 0) return;
    const kept = skdrInRange;
    const removed = discardedUploadCount;
    setSkdrBuffer(kept);
    setInfoNotice(
      `${removed} baris di luar rentang sudah dibuang. Tersisa ${kept.length} kasus siap disimpan.`,
    );
  }

  async function handleCommitPreview() {
    if (previewMerged.length === 0) return;
    setParseError('');
    setInfoNotice('');
    const matchedCount = previewMatchedCount;
    const discarded = discardedUploadCount;
    const nonSkdrErm = discardedNonSkdrErmCount;
    const totalX = ermUniqueTotal;
    const shouldSyncW2 = syncErmToW2 && ermWeekSummaries.length > 0;
    const result = await onSaveMergedCases(
      previewMerged,
      skdrFileName || 'upload-skdr',
      shouldSyncW2 ? ermWeekSummaries : undefined,
      ermFileName || undefined,
    );
    if (!result.ok) {
      setParseError(result.error || 'Gagal menyimpan kasus ke database. Coba ulangi beberapa saat lagi.');
      return;
    }
    const created = result.created ?? result.count;
    const updated = result.updated ?? 0;
    // Clear saved-table filters so newly saved records are immediately visible
    setSearch('');
    setFilterWeek('semua');
    setFilterDisease('semua');
    setFilterMatch('semua');
    setSavedStartDate('');
    setSavedEndDate('');

    const parts: string[] = [
      `${result.count} kasus SKDR diproses (${created} baru, ${updated} sudah ada & diperbarui tanpa duplikat; ${matchedCount} cocok eRM).`,
    ];
    if (discarded > 0) {
      parts.push(`${discarded} baris SKDR di luar rentang dibuang.`);
    }
    if (ermBuffer.length > 0) {
      parts.push(
        `${nonSkdrErm} kunjungan eRM di luar Data SKDR tidak disimpan ke daftar kasus${
          shouldSyncW2 ? ` dan Total Kunjungan (X = ${totalX}) disinkronkan ke Laporan W2` : ''
        }.`,
      );
    }
    parts.push('Status EBS & Verifikasi Alert tidak berubah.');
    setInfoNotice(parts.join(' '));
    clearUploadBuffers();
  }

  async function handleCommitErmVisitsOnly() {
    if (ermWeekSummaries.length === 0) return;
    setParseError('');
    setInfoNotice('');
    const dupNote = ermDuplicateDropped;
    const result = await onSyncErmVisitsOnly(ermWeekSummaries, ermFileName || 'upload-erm');
    if (!result.ok) {
      setParseError(result.error || 'Gagal memperbarui Total Kunjungan (X) ke Laporan W2.');
      return;
    }
    setInfoNotice(
      `Total Kunjungan (X = ${result.totalX}) berhasil disinkronkan ke Laporan W2 (${result.updated} minggu diperbarui, ${result.created} minggu baru).${
        dupNote > 0 ? ` ${dupNote} baris duplikat dalam file eRM otomatis diabaikan.` : ''
      } Data kasus SKDR, status EBS, dan Verifikasi Alert tidak berubah.`,
    );
    clearUploadBuffers();
  }

  const weeks = useMemo(() => {
    const s = Array.from(new Set(cases.map((c) => `${c.tahun}-W${c.minggu}`)));
    return s.sort().reverse();
  }, [cases]);

  const diseases = useMemo(() => {
    return Array.from(new Set(cases.map((c) => c.kasus))).sort();
  }, [cases]);

  const availableFaskes = useMemo(() => {
    const map = new Map<string, { key: string; label: string; count: number }>();
    for (const c of cases) {
      const label = (c.namaFaskes || '').trim() || defaultFaskes || 'Belum tercatat';
      const key = normalizeFaskesKey(label) || '__blank__';
      const prev = map.get(key) || { key, label, count: 0 };
      prev.count += 1;
      map.set(key, prev);
    }
    return Array.from(map.values()).sort(
      (a, b) => b.count - a.count || a.label.localeCompare(b.label),
    );
  }, [cases, defaultFaskes]);

  const savedRangeActive = Boolean(savedStartDate || savedEndDate);

  const savedOutsideRangeIds = useMemo(() => {
    if (!savedRangeActive) return [];
    return cases
      .filter((c) => !isDmyInRange(c.tglPeriksa, savedStartDate, savedEndDate))
      .map((c) => c.id);
  }, [cases, savedStartDate, savedEndDate, savedRangeActive]);

  const filteredCases = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...cases]
      .filter((c) => {
        if (!isDmyInRange(c.tglPeriksa, savedStartDate, savedEndDate)) return false;
        if (filterWeek !== 'semua' && `${c.tahun}-W${c.minggu}` !== filterWeek) return false;
        if (filterDisease !== 'semua' && c.kasus !== filterDisease) return false;
        if (filterMatch === 'cocok' && !c.matchedErm) return false;
        if (filterMatch === 'belum' && c.matchedErm) return false;
        if (filterFaskes !== 'semua') {
          const label = (c.namaFaskes || '').trim() || defaultFaskes || 'Belum tercatat';
          const key = normalizeFaskesKey(label) || '__blank__';
          if (key !== filterFaskes) return false;
        }
        if (q) {
          const hay = `${c.namaPasien} ${c.kasus} ${c.icdX} ${c.kelurahan} ${c.tglPeriksa} ${c.namaFaskes || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => dmySortKey(b.tglPeriksa) - dmySortKey(a.tglPeriksa));
  }, [cases, search, filterWeek, filterDisease, filterMatch, filterFaskes, defaultFaskes, savedStartDate, savedEndDate]);

  async function handleConfirmPruneSaved() {
    if (savedOutsideRangeIds.length === 0) return;
    await onDeleteCasesBulk(savedOutsideRangeIds);
    setConfirmPruneSaved(false);
    setSelectedIds(new Set());
  }

  const availableDates = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of cases) {
      if (!c.tglPeriksa) continue;
      if (smartFaskes) {
        const label = (c.namaFaskes || '').trim() || defaultFaskes || 'Belum tercatat';
        const fKey = normalizeFaskesKey(label) || '__blank__';
        if (fKey !== smartFaskes) continue;
      }
      map.set(c.tglPeriksa, (map.get(c.tglPeriksa) || 0) + 1);
    }
    return Array.from(map.entries())
      .sort(([a], [b]) => dmySortKey(b) - dmySortKey(a))
      .map(([date, count]) => ({ date, count }));
  }, [cases, smartFaskes, defaultFaskes]);

  const diseasesForSmartDate = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of cases) {
      if (smartDate && c.tglPeriksa !== smartDate) continue;
      if (smartFaskes) {
        const label = (c.namaFaskes || '').trim() || defaultFaskes || 'Belum tercatat';
        const fKey = normalizeFaskesKey(label) || '__blank__';
        if (fKey !== smartFaskes) continue;
      }
      if (skipAlreadyInput && c.ebsStatus === 'sudah_diinput') continue;
      map.set(c.kasus, (map.get(c.kasus) || 0) + 1);
    }
    return Array.from(map.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([disease, count]) => ({ disease, count }));
  }, [cases, smartDate, smartFaskes, defaultFaskes, skipAlreadyInput]);

  const quickGroups = useMemo(() => {
    const map = new Map<
      string,
      {
        tglPeriksa: string;
        kasus: string;
        faskesKey: string;
        faskesLabel: string;
        isPuskesmas: boolean;
        ids: string[];
        matchedCount: number;
        alreadyInput: number;
      }
    >();
    for (const c of cases) {
      const faskesLabel = (c.namaFaskes || '').trim() || defaultFaskes || 'Belum tercatat';
      const faskesKey = normalizeFaskesKey(faskesLabel) || '__blank__';
      const key = `${c.tglPeriksa}|${c.kasus}|${faskesKey}`;
      const existing = map.get(key) || {
        tglPeriksa: c.tglPeriksa,
        kasus: c.kasus,
        faskesKey,
        faskesLabel,
        isPuskesmas: /^pkm|puskesmas/i.test(faskesLabel),
        ids: [],
        matchedCount: 0,
        alreadyInput: 0,
      };
      if (skipAlreadyInput && c.ebsStatus === 'sudah_diinput') {
        existing.alreadyInput += 1;
        map.set(key, existing);
        continue;
      }
      existing.ids.push(c.id);
      if (c.matchedErm) existing.matchedCount += 1;
      map.set(key, existing);
    }
    return Array.from(map.values())
      .filter((g) => g.ids.length > 0)
      .sort(
        (a, b) =>
          dmySortKey(b.tglPeriksa) - dmySortKey(a.tglPeriksa) ||
          a.faskesLabel.localeCompare(b.faskesLabel) ||
          b.ids.length - a.ids.length,
      )
      .slice(0, 16);
  }, [cases, defaultFaskes, skipAlreadyInput]);

  function applySmartSelection(
    nextDate: string,
    nextDisease: string,
    nextSkip = skipAlreadyInput,
    nextFaskes = smartFaskes,
  ) {
    setSmartDate(nextDate);
    setSmartDisease(nextDisease);
    setSmartFaskes(nextFaskes);
    setSkipAlreadyInput(nextSkip);

    if (!nextDate && !nextDisease && !nextFaskes) {
      setSelectedIds(new Set());
      return;
    }

    const matched = cases.filter((c) => {
      if (nextDate && c.tglPeriksa !== nextDate) return false;
      if (nextDisease && c.kasus !== nextDisease) return false;
      if (nextFaskes) {
        const label = (c.namaFaskes || '').trim() || defaultFaskes || 'Belum tercatat';
        const fKey = normalizeFaskesKey(label) || '__blank__';
        if (fKey !== nextFaskes) return false;
      }
      if (nextSkip && c.ebsStatus === 'sudah_diinput') return false;
      return true;
    });
    setSelectedIds(new Set(matched.map((c) => c.id)));
    // Sync table range/filter so officer sees the exact selected rows right below
    const iso = nextDate ? dmyToIsoDate(nextDate) : '';
    setSavedStartDate(iso);
    setSavedEndDate(iso);
    setFilterDisease(nextDisease || 'semua');
    setFilterFaskes(nextFaskes || 'semua');
    setFilterWeek('semua');
  }

  function toggleSelect(id: string) {
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedIds(next);
  }

  const allFilteredSelected =
    filteredCases.length > 0 && filteredCases.every((c) => selectedIds.has(c.id));

  function toggleSelectAllFiltered() {
    if (allFilteredSelected) {
      const next = new Set(selectedIds);
      for (const c of filteredCases) next.delete(c.id);
      setSelectedIds(next);
    } else {
      const next = new Set(selectedIds);
      for (const c of filteredCases) next.add(c.id);
      setSelectedIds(next);
    }
  }

  const selectedCases = useMemo(
    () => cases.filter((c) => selectedIds.has(c.id)),
    [cases, selectedIds],
  );

  const selectedBnba = useMemo(
    () => buildBnbaSnapshot(selectedCases),
    [selectedCases],
  );

  const selectedBnbaTsv = useMemo(
    () => (selectedBnba.length > 0 ? formatBnbaAsTsv(selectedBnba) : ''),
    [selectedBnba],
  );

  function handleDownloadSelectedBnba() {
    if (selectedBnba.length === 0) return;
    const csv = formatBnbaAsCsv(selectedBnba);
    const labelDate = smartDate || selectedBnba[0]?.tglPeriksa || 'gabungan';
    const labelDisease = (smartDisease || selectedBnba[0]?.kasus || 'kasus')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_');
    downloadCsvFile(`BNBA_${labelDisease}_${labelDate}.csv`, csv);
  }

  function handleBulkCreateEbs() {
    if (selectedCases.length === 0) return;
    onCreateEbsFromCases(selectedCases);
  }

  return (
    <div className="space-y-6">
      {/* Upload Per Jenis */}
      <section className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="mb-4">
          <h2 className="text-base font-semibold text-slate-900">
            Unggah File per Jenis Data
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Nama file bebas — sistem mengenali otomatis kolom dari file CSV atau Excel (.xlsx/.xls).
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Dropzone 1: SKDR */}
          <div
            onClick={() => skdrInputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') skdrInputRef.current?.click();
            }}
            className={`border border-dashed rounded-lg p-5 cursor-pointer transition-colors ${
              skdrBuffer.length > 0
                ? 'border-[#15803d] bg-[#f0fdf4]'
                : 'border-slate-300 hover:border-[#0f4c5c] hover:bg-slate-50'
            }`}
          >
            <input
              ref={skdrInputRef}
              type="file"
              accept=".csv,.xlsx,.xls"
              className="hidden"
              onChange={(e) => {
                handleSkdrUpload(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            <div className="flex items-start gap-3">
              <Upload className="w-5 h-5 text-[#0f4c5c] shrink-0 mt-0.5" />
              <div className="min-w-0">
                <div className="text-sm font-semibold text-slate-900">
                  1. Data SKDR (Form Individu / Agregat)
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  Contoh: laporan-form-individu-agregat-*.csv atau ekspor Excel SKDR.
                </p>
                {skdrBuffer.length > 0 && (
                  <div className="mt-2 text-xs font-medium text-[#15803d] flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">
                      {skdrFileName} · {skdrBuffer.length} kasus terbaca
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Dropzone 2: eRM */}
          <div
            onClick={() => ermInputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') ermInputRef.current?.click();
            }}
            className={`border border-dashed rounded-lg p-5 cursor-pointer transition-colors ${
              ermBuffer.length > 0
                ? 'border-[#15803d] bg-[#f0fdf4]'
                : 'border-slate-300 hover:border-[#0f4c5c] hover:bg-slate-50'
            }`}
          >
            <input
              ref={ermInputRef}
              type="file"
              accept=".csv,.xlsx,.xls"
              className="hidden"
              onChange={(e) => {
                handleErmUpload(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            <div className="flex items-start gap-3">
              <Upload className="w-5 h-5 text-[#0f4c5c] shrink-0 mt-0.5" />
              <div className="min-w-0">
                <div className="text-sm font-semibold text-slate-900">
                  2. Laporan Harian ePuskesmas / eKlinik (eRM)
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  Mendukung ePuskesmas &amp; eKlinik (mis. Klinik Assyifa) — otomatis menghitung total kunjungan (X) per tanggal &amp; per minggu untuk Laporan W2, plus melengkapi alamat, JK, umur, poli, dan diagnosa.
                </p>
                {ermBuffer.length > 0 && (
                  <div className="mt-2 text-xs font-medium text-[#15803d] flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">
                      {ermFileName} · {ermBuffer.length} kunjungan{ermFaskes ? ` (${ermFaskes})` : ''}
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Date-Range Selector for Form Individu/Agregat before saving */}
        {skdrBuffer.length > 0 && (
          <div className="mt-4 pt-4 border-t border-slate-200 space-y-3">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="flex flex-wrap items-end gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Dari Tanggal (SKDR)
                  </label>
                  <input
                    type="date"
                    value={uploadStartDate}
                    min={skdrDateBounds.min || undefined}
                    max={uploadEndDate || skdrDateBounds.max || undefined}
                    onChange={(e) => setUploadStartDate(e.target.value)}
                    className="px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Sampai Tanggal (SKDR)
                  </label>
                  <input
                    type="date"
                    value={uploadEndDate}
                    min={uploadStartDate || skdrDateBounds.min || undefined}
                    max={skdrDateBounds.max || undefined}
                    onChange={(e) => setUploadEndDate(e.target.value)}
                    className="px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setUploadStartDate(skdrDateBounds.min);
                      setUploadEndDate(skdrDateBounds.max);
                    }}
                    className="px-2.5 py-1.5 text-xs text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap"
                  >
                    Semua Tanggal
                  </button>
                  {skdrDateBounds.max && (
                    <button
                      type="button"
                      onClick={() => {
                        setUploadStartDate(skdrDateBounds.max);
                        setUploadEndDate(skdrDateBounds.max);
                      }}
                      className="px-2.5 py-1.5 text-xs text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap"
                    >
                      1 Hari Terbaru
                    </button>
                  )}
                  {ermDateBounds.min && ermDateBounds.max && (
                    <button
                      type="button"
                      onClick={() => {
                        const overlapCount = skdrBuffer.filter((r) =>
                          isDmyInRange(r.tglPeriksa, ermDateBounds.min, ermDateBounds.max),
                        ).length;
                        if (overlapCount === 0) {
                          setInfoNotice(
                            `Tidak ada kasus SKDR pada rentang tanggal eRM (${isoDateToDmy(ermDateBounds.min)} s.d. ${isoDateToDmy(ermDateBounds.max)}). Tanggal SKDR di file ini: ${isoDateToDmy(skdrDateBounds.min)} s.d. ${isoDateToDmy(skdrDateBounds.max)}.`,
                          );
                          return;
                        }
                        setUploadStartDate(ermDateBounds.min);
                        setUploadEndDate(ermDateBounds.max);
                      }}
                      className="px-2.5 py-1.5 text-xs text-[#0f4c5c] bg-[#eef5f7] border border-[#0f4c5c]/20 rounded-md hover:bg-[#e1eff3] whitespace-nowrap"
                    >
                      Cocokkan Tgl eRM
                    </button>
                  )}
                </div>
              </div>

              {discardedUploadCount > 0 && (
                <button
                  type="button"
                  onClick={handlePruneUploadBuffer}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#b91c1c] bg-[#fef2f2] border border-[#fecaca] rounded-md hover:bg-[#fee2e2] transition-colors whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Buang {discardedUploadCount} Baris di Luar Rentang</span>
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-slate-100">
              <div className="text-sm text-slate-700 tabular-nums space-y-0.5">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span>
                    Dipakai: <strong>{previewMerged.length}</strong> kasus (
                    <strong className="text-[#0f4c5c]">{previewNewCount} baru</strong>
                    {previewExistingCount > 0 ? (
                      <>
                        , <strong className="text-slate-600">{previewExistingCount} sudah ada — tanpa duplikat</strong>
                      </>
                    ) : null}
                    ) · <strong className="text-[#15803d]">{previewMatchedCount}</strong> cocok eRM
                    {previewMatchedCount > 0 && ermFaskes ? (
                      <span
                        className={`font-medium ${
                          /^pkm|puskesmas/i.test(ermFaskes) ? 'text-[#0f4c5c]' : 'text-[#b45309]'
                        }`}
                      >
                        {' '}
                        ({ermFaskes})
                      </span>
                    ) : null}
                    {discardedUploadCount > 0 ? (
                      <>
                        {' '}
                        · <span className="text-[#b91c1c] font-medium">{discardedUploadCount} di luar rentang dibuang</span>
                      </>
                    ) : null}
                  </span>
                  {previewMerged.length === 0 && skdrBuffer.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setUploadStartDate(skdrDateBounds.min);
                        setUploadEndDate(skdrDateBounds.max);
                        setInfoNotice(
                          `Rentang dikembalikan ke seluruh tanggal SKDR (${skdrBuffer.length} kasus siap disimpan).`,
                        );
                      }}
                      className="px-2 py-0.5 text-xs font-medium text-[#0f4c5c] bg-[#eef5f7] border border-[#0f4c5c]/30 rounded hover:bg-[#e1eff3] whitespace-nowrap"
                    >
                      Tampilkan Semua ({skdrBuffer.length} kasus)
                    </button>
                  )}
                </div>
                <div className="text-xs text-slate-500">
                  Upload ulang tidak menggandakan kasus dan tidak mengubah status EBS / Verifikasi Alert yang sudah berjalan.
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    clearUploadBuffers();
                    setInfoNotice('');
                  }}
                  className="px-3 py-2 text-xs font-medium text-slate-600 border border-slate-300 rounded-md hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={saving || previewMerged.length === 0}
                  onClick={handleCommitPreview}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0f4c5c] rounded-md hover:bg-[#0a3642] transition-colors disabled:opacity-50"
                >
                  <Database className="w-3.5 h-3.5" />
                  <span>
                    {saving
                      ? 'Menyimpan...'
                      : `Simpan ${previewMerged.length} Kasus Terpilih`}
                  </span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* eRM Total Kunjungan (X) -> Laporan W2 summary & eRM-only sync */}
        {ermWeekSummaries.length > 0 && (
          <div className="mt-4 p-3.5 bg-[#f8fafc] border border-slate-200 rounded-md space-y-2.5">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-slate-800">
                  Total Kunjungan ePuskesmas / eKlinik (X) per Tanggal &amp; Minggu
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  {ermWeekSummaries.length} minggu terdeteksi · Total keseluruhan{' '}
                  <strong className="text-slate-900">X = {ermUniqueTotal}</strong> kunjungan unik
                </div>
              </div>
              <div className="flex flex-wrap items-end gap-3">
                <div className="min-w-[210px]">
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Simpan X ke Faskes
                  </label>
                  <SearchSelect
                    value={ermFaskes || defaultFaskes}
                    onValueChange={(val) => setErmFaskes(val)}
                    options={ermFaskesOptions}
                    allowCustom
                    placeholder="Pilih faskes tujuan..."
                    searchPlaceholder="Cari atau ketik nama faskes..."
                    className="w-full px-2.5 py-1.5 text-xs bg-white text-slate-800 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                  />
                </div>
                {skdrBuffer.length > 0 && (
                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer select-none pb-1.5">
                    <input
                      type="checkbox"
                      checked={syncErmToW2}
                      onChange={(e) => setSyncErmToW2(e.target.checked)}
                      className="rounded border-slate-300 text-[#0f4c5c] focus:ring-[#0f4c5c]"
                    />
                    <span>Otomatis isi X di Laporan W2</span>
                  </label>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs tabular-nums">
              {ermWeekSummaries.map((g) => (
                <div
                  key={g.week.key}
                  className="p-2.5 bg-white border border-slate-200 rounded-md text-slate-700 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div>
                      <span className="font-semibold text-[#0f4c5c]">
                        Mgg {g.week.minggu}/{g.week.tahun}
                      </span>{' '}
                      <span className="text-slate-500">
                        ({g.week.startDmy} s.d. {g.week.endDmy})
                      </span>
                    </div>
                    <strong className="text-slate-900">X = {g.totalKunjungan}</strong>
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {g.namaFaskes}
                    {g.duplicateDropped > 0 && (
                      <span className="text-[#b45309]">
                        {' '}
                        · dari {g.rawRows} baris ({g.duplicateDropped} duplikat file diabaikan)
                      </span>
                    )}
                  </div>
                  {g.dailyCounts.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-1 border-t border-slate-100">
                      {g.dailyCounts.map((d) => (
                        <span
                          key={d.dateDmy}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] font-mono bg-slate-50 border border-slate-200 rounded text-slate-700"
                        >
                          <span className="text-slate-500">{d.dateDmy.slice(0, 5)}:</span>
                          <strong className="text-slate-900">{d.count}</strong>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>

            {ermSkippedNoDate > 0 && (
              <div className="text-xs font-medium text-[#b91c1c]">
                Perhatian: {ermSkippedNoDate} baris eRM tidak memiliki tanggal valid sehingga belum ikut terhitung di X.
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <p className="text-xs text-slate-500">
                {skdrBuffer.length > 0
                  ? `${discardedNonSkdrErmCount} kunjungan di luar Data SKDR tidak disimpan ke daftar kasus; hanya total seluruhnya (X = ${ermUniqueTotal}) yang dipakai untuk Laporan W2.`
                  : `Upload ulang file eRM saja tidak menambah kasus duplikat dan tidak mengubah status EBS, Verifikasi Alert, maupun status input W2.`}{' '}
                Catatan: angka X menggantikan total pada minggu tersebut sesuai isi file eRM yang diunggah (untuk 1 minggu penuh, unggah file eRM rentang Minggu–Sabtu sekaligus).
              </p>

              {skdrBuffer.length === 0 && (
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      clearUploadBuffers();
                      setInfoNotice('');
                    }}
                    className="px-3 py-1.5 text-xs font-medium text-slate-600 border border-slate-300 rounded-md hover:bg-slate-50"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleCommitErmVisitsOnly}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-[#0f4c5c] rounded-md hover:bg-[#0a3642] transition-colors disabled:opacity-50"
                  >
                    <Database className="w-3.5 h-3.5" />
                    <span>
                      {saving
                        ? 'Menyimpan...'
                        : `Simpan Total Kunjungan (X = ${ermUniqueTotal}) ke W2`}
                    </span>
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {parseError && (
          <div className="mt-4 px-3.5 py-2.5 text-sm text-[#b91c1c] bg-[#fef2f2] border border-[#fecaca] rounded-md">
            {parseError}
          </div>
        )}
        {infoNotice && !parseError && (
          <div className="mt-4 px-3.5 py-2.5 text-sm text-[#0f4c5c] bg-[#eef5f7] border border-[#cbdce1] rounded-md">
            {infoNotice}
          </div>
        )}
        {ebsAttentionList.length > 0 && (
          <div className="mt-4 p-3.5 bg-[#fffbeb] border border-[#fde68a] rounded-md space-y-2">
            <div className="flex items-start gap-2 text-xs text-[#92400e]">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#b45309]" />
              <div>
                <div className="font-semibold">
                  {ebsAttentionList.length} Formulir EBS perlu dicek / diperbarui di
                  skdr.kemenkes.go.id
                </div>
                <p className="mt-0.5 text-[#92400e]/90">
                  Ditemukan kasus susulan pada tanggal yang sama dengan laporan EBS tersimpan, atau
                  ada EBS yang menunggu penyesuaian ulang di web SKDR.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 pl-6">
              {ebsAttentionList.map((item) => (
                <button
                  key={item.report.id}
                  type="button"
                  onClick={() => onGoToEbsReport(item.report)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-[#92400e] bg-white border border-[#f59e0b]/70 rounded hover:bg-[#fef3c7] transition-colors"
                >
                  <span>
                    {item.report.penyakitRumor} ({item.report.tanggalLaporan})
                    {item.faskesLabel ? ` · ${item.faskesLabel}` : ''}
                    {item.report.nomorEbsResmi ? ` · ${item.report.nomorEbsResmi}` : ''}
                    {item.unlinkedTotalCount > 0 ? ` · +${item.unlinkedTotalCount} baru` : ' · Perlu update'}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Saved Cases Table */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Daftar Kasus Tersimpan
            </h2>
            <p className="text-xs text-slate-500 tabular-nums">
              Menampilkan {filteredCases.length} dari {cases.length} kasus · Pilih satu atau
              beberapa kasus untuk membuat Formulir EBS otomatis.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {savedOutsideRangeIds.length > 0 && !confirmPruneSaved && (
              <button
                type="button"
                onClick={() => setConfirmPruneSaved(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#b91c1c] bg-[#fef2f2] border border-[#fecaca] rounded-md hover:bg-[#fee2e2] transition-colors whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Buang {savedOutsideRangeIds.length} di Luar Rentang</span>
              </button>
            )}
            {confirmPruneSaved && (
              <div className="inline-flex items-center gap-2 text-xs">
                <span className="text-[#b91c1c] font-medium">
                  Hapus permanen {savedOutsideRangeIds.length} kasus?
                </span>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleConfirmPruneSaved}
                  className="px-2.5 py-1 text-xs font-medium text-white bg-[#b91c1c] rounded hover:bg-[#991b1b] disabled:opacity-60 whitespace-nowrap"
                >
                  Ya, Buang
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmPruneSaved(false)}
                  className="px-2.5 py-1 text-xs text-slate-600 border border-slate-300 rounded hover:bg-slate-50 whitespace-nowrap"
                >
                  Batal
                </button>
              </div>
            )}
            {selectedIds.size > 0 && (
              <>
                <CopyButton
                  compact
                  label={`Salin BNBA (${selectedIds.size})`}
                  text={selectedBnbaTsv}
                />
                <button
                  type="button"
                  onClick={handleDownloadSelectedBnba}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Unduh BNBA</span>
                </button>
                <button
                  type="button"
                  onClick={handleBulkCreateEbs}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#0f4c5c] rounded-md hover:bg-[#0a3642] transition-colors whitespace-nowrap"
                >
                  <FilePlus2 className="w-3.5 h-3.5" />
                  <span>
                    Buat EBS ({selectedIds.size})
                  </span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Pilih Cepat EBS Gabungan (otomatis centang berdasarkan tanggal & penyakit) */}
        {cases.length > 0 && (
          <div className="px-4 py-3.5 bg-[#eef5f7]/70 border-b border-slate-200 space-y-2.5">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="flex flex-wrap items-end gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Pilih Cepat Tanggal (EBS per Faskes)
                  </label>
                  <SearchSelect
                    value={smartDate}
                    onChange={(e) => {
                      const d = e.target.value;
                      const stillExists =
                        !smartDisease ||
                        cases.some(
                          (c) =>
                            (!d || c.tglPeriksa === d) &&
                            c.kasus === smartDisease &&
                            (!skipAlreadyInput || c.ebsStatus !== 'sudah_diinput'),
                        );
                      applySmartSelection(d, stillExists ? smartDisease : '', skipAlreadyInput, smartFaskes);
                    }}
                    className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c] min-w-[165px]"
                  >
                    <option value="">-- Pilih tanggal --</option>
                    {availableDates.map((d) => (
                      <option key={d.date} value={d.date}>
                        {d.date} ({d.count} kasus)
                      </option>
                    ))}
                  </SearchSelect>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Faskes
                  </label>
                  <SearchSelect
                    value={smartFaskes}
                    onChange={(e) => applySmartSelection(smartDate, smartDisease, skipAlreadyInput, e.target.value)}
                    className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c] min-w-[160px]"
                  >
                    <option value="">Semua faskes</option>
                    {availableFaskes.map((f) => (
                      <option key={f.key} value={f.key}>
                        {f.label} ({f.count})
                      </option>
                    ))}
                  </SearchSelect>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Penyakit (otomatis menandai)
                  </label>
                  <SearchSelect
                    value={smartDisease}
                    onChange={(e) => applySmartSelection(smartDate, e.target.value, skipAlreadyInput, smartFaskes)}
                    className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c] min-w-[200px]"
                  >
                    <option value="">Semua penyakit pada tanggal ini</option>
                    {diseasesForSmartDate.map((item) => (
                      <option key={item.disease} value={item.disease}>
                        {item.disease} ({item.count} kasus)
                      </option>
                    ))}
                  </SearchSelect>
                </div>
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 pb-1.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={skipAlreadyInput}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setSkipAlreadyInput(checked);
                      if (smartDate || smartDisease || smartFaskes) {
                        applySmartSelection(smartDate, smartDisease, checked, smartFaskes);
                      }
                    }}
                    className="rounded border-slate-300 text-[#0f4c5c] focus:ring-[#0f4c5c]"
                  />
                  <span>Lewati yg sudah diinput EBS</span>
                </label>
              </div>
              {(smartDate || smartDisease || smartFaskes || selectedIds.size > 0) && (
                <button
                  type="button"
                  onClick={() => {
                    setSmartDate('');
                    setSmartDisease('');
                    setSmartFaskes('');
                    setSelectedIds(new Set());
                    setSavedStartDate('');
                    setSavedEndDate('');
                    setFilterDisease('semua');
                    setFilterFaskes('semua');
                  }}
                  className="text-xs text-slate-600 hover:text-slate-900 hover:underline whitespace-nowrap pb-1.5"
                >
                  Bersihkan pilihan
                </button>
              )}
            </div>

            {quickGroups.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="text-xs text-slate-500 mr-1">Klik cepat per faskes:</span>
                {quickGroups.map((g) => {
                  const isActive =
                    smartDate === g.tglPeriksa &&
                    smartDisease === g.kasus &&
                    smartFaskes === g.faskesKey;
                  return (
                    <button
                      key={`${g.tglPeriksa}|${g.kasus}|${g.faskesKey}`}
                      type="button"
                      onClick={() =>
                        applySmartSelection(g.tglPeriksa, g.kasus, skipAlreadyInput, g.faskesKey)
                      }
                      className={`px-2.5 py-1 text-xs rounded-md border transition-colors whitespace-nowrap tabular-nums ${
                        isActive
                          ? 'bg-[#0f4c5c] text-white border-[#0f4c5c]'
                          : g.isPuskesmas
                            ? 'bg-white text-slate-700 border-slate-300 hover:border-[#0f4c5c] hover:text-[#0f4c5c]'
                            : 'bg-[#fffbeb] text-[#92400e] border-[#fde68a] hover:border-[#b45309]'
                      }`}
                    >
                      {g.tglPeriksa} · {g.kasus} · {g.faskesLabel} ({g.ids.length})
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Filter Bar */}
        <div className="p-4 bg-slate-50 border-b border-slate-200 space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari nama, penyakit, faskes, desa..."
                className="w-full pl-9 pr-3 py-1.5 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
              />
            </div>
            <SearchSelect
              value={filterWeek}
              onChange={(e) => setFilterWeek(e.target.value)}
              className="px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-md min-w-[155px]"
            >
              <option value="semua">Semua Minggu</option>
              {weeks.map((w) => (
                <option key={w} value={w}>
                  {w.replace('-W', ' · Minggu ')}
                </option>
              ))}
            </SearchSelect>
            <SearchSelect
              value={filterDisease}
              onChange={(e) => setFilterDisease(e.target.value)}
              className="px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-md min-w-[165px]"
            >
              <option value="semua">Semua Penyakit</option>
              {diseases.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </SearchSelect>
            <SearchSelect
              value={filterFaskes}
              onChange={(e) => setFilterFaskes(e.target.value)}
              className="px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-md min-w-[160px]"
            >
              <option value="semua">Semua Faskes</option>
              {availableFaskes.map((f) => (
                <option key={f.key} value={f.key}>
                  {f.label} ({f.count})
                </option>
              ))}
            </SearchSelect>
            <SearchSelect
              value={filterMatch}
              onChange={(e) => setFilterMatch(e.target.value as 'semua' | 'cocok' | 'belum')}
              className="px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-md min-w-[190px]"
            >
              <option value="semua">Semua Data (eRM &amp; SKDR)</option>
              <option value="cocok">Sudah Lengkap (Cocok eRM)</option>
              <option value="belum">Belum Cocok eRM</option>
            </SearchSelect>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
            <span className="font-medium">Rentang tanggal tersimpan:</span>
            <input
              type="date"
              value={savedStartDate}
              max={savedEndDate || undefined}
              onChange={(e) => {
                setSavedStartDate(e.target.value);
                setConfirmPruneSaved(false);
              }}
              aria-label="Dari tanggal tersimpan"
              className="px-2.5 py-1 text-xs font-mono bg-white border border-slate-300 rounded-md"
            />
            <span>s.d.</span>
            <input
              type="date"
              value={savedEndDate}
              min={savedStartDate || undefined}
              onChange={(e) => {
                setSavedEndDate(e.target.value);
                setConfirmPruneSaved(false);
              }}
              aria-label="Sampai tanggal tersimpan"
              className="px-2.5 py-1 text-xs font-mono bg-white border border-slate-300 rounded-md"
            />
            {savedRangeActive && (
              <button
                type="button"
                onClick={() => {
                  setSavedStartDate('');
                  setSavedEndDate('');
                  setConfirmPruneSaved(false);
                }}
                className="text-xs text-[#0f4c5c] hover:underline whitespace-nowrap"
              >
                Reset rentang
              </button>
            )}
          </div>
        </div>

        {filteredCases.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            Belum ada kasus pada rentang atau filter ini. Unggah file SKDR dan Laporan Harian eRM
            di atas atau sesuaikan rentang tanggal.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-white text-xs text-slate-500">
                  <th className="py-2.5 px-3 w-9">
                    <input
                      type="checkbox"
                      checked={allFilteredSelected}
                      onChange={toggleSelectAllFiltered}
                      aria-label="Pilih semua kasus yang tampil"
                      className="rounded border-slate-300 text-[#0f4c5c] focus:ring-[#0f4c5c]"
                    />
                  </th>
                  <th className="py-2.5 px-3 font-medium">Tgl / Mgg</th>
                  <th className="py-2.5 px-3 font-medium">Pasien</th>
                  <th className="py-2.5 px-3 font-medium">Penyakit / ICD-X</th>
                  <th className="py-2.5 px-3 font-medium">Alamat &amp; Kelengkapan</th>
                  <th className="py-2.5 px-3 font-medium">Status EBS</th>
                  <th className="py-2.5 px-3 font-medium text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredCases.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50 transition-colors">
                    <td className="py-2.5 px-3 align-top">
                      <input
                        type="checkbox"
                        checked={selectedIds.has(c.id)}
                        onChange={() => toggleSelect(c.id)}
                        aria-label={`Pilih ${c.namaPasien}`}
                        className="mt-1 rounded border-slate-300 text-[#0f4c5c] focus:ring-[#0f4c5c]"
                      />
                    </td>
                    <td className="py-2.5 px-3 align-top whitespace-nowrap text-xs tabular-nums text-slate-700">
                      <div className="font-mono">{c.tglPeriksa}</div>
                      <div className="font-mono text-slate-400">W{c.minggu} · {c.tahun}</div>
                      {c.namaFaskes && (
                        <div
                          className={`mt-0.5 text-[11px] font-medium whitespace-normal max-w-[140px] leading-tight ${
                            /^pkm|puskesmas/i.test(c.namaFaskes)
                              ? 'text-[#0f4c5c]'
                              : 'text-[#b45309]'
                          }`}
                        >
                          {c.namaFaskes}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 align-top">
                      <div className="font-medium text-slate-900">{c.namaPasien}</div>
                      <div className="text-xs text-slate-500 tabular-nums">
                        {formatAgeLabel(c)} · {c.jenisKelamin || 'JK ?'}
                        {c.poli ? ` · ${c.poli}` : ''}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 align-top">
                      <div className="font-medium text-slate-900">{c.kasus}</div>
                      <div className="text-xs text-slate-500 font-mono">{c.icdX || '-'}</div>
                    </td>
                    <td className="py-2.5 px-3 align-top max-w-[260px]">
                      <div className="text-xs text-slate-700 truncate">
                        {c.matchedErm ? formatReadableAddress(c) : 'Belum ada di file eRM'}
                      </div>
                      <div
                        className={`text-xs mt-0.5 ${
                          c.matchedErm ? 'text-[#15803d]' : 'text-slate-400'
                        }`}
                      >
                        {c.matchedErm
                          ? `eRM cocok${c.suhu ? ` · ${c.suhu}` : ''}`
                          : 'Data SKDR saja'}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 align-top whitespace-nowrap text-xs">
                      <span
                        className={
                          c.ebsStatus === 'sudah_diinput'
                            ? 'text-[#15803d] font-medium'
                            : c.ebsStatus === 'dibuat'
                              ? 'text-[#0f4c5c] font-medium'
                              : 'text-slate-500'
                        }
                      >
                        {c.ebsStatus === 'sudah_diinput'
                          ? 'Sudah diinput'
                          : c.ebsStatus === 'dibuat'
                            ? 'Draft EBS ada'
                            : 'Belum'}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 align-top text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onCreateEbsFromCases([c])}
                          className="px-2.5 py-1 text-xs font-medium text-[#0f4c5c] border border-[#0f4c5c]/30 rounded hover:bg-[#eef5f7] transition-colors whitespace-nowrap"
                        >
                          Buat EBS
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteCase(c.id)}
                          title="Hapus kasus"
                          className="p-1 text-slate-400 hover:text-[#b91c1c] transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
