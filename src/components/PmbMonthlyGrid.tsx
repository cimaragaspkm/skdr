import {
  BookOpen,
  Calendar,
  Check,
  Copy,
  HardDrive,
  MapPin,
  Plus,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { PMB_QUICK_DISEASE_NAMES } from '../data/pmbCatalog';
import { CIMARAGAS_VILLAGE_DIRECTORY } from '../data/sbmCatalog';
import type { PmbFacilityDoc, W2ReportDoc } from '../types';
import {
  normalizeVillageKey,
  resolveDesaFromDusunOrAlias,
  type CustomDusunMapping,
} from '../utils/addressNormalizer';
import { isoDateToDmy } from '../utils/fileParser';
import {
  buildMonthlyIsoDate,
  expandClinicalShorthand,
  getDaysInMonth,
  groupMonthDaysByEpiWeek,
  isKnownNonSkdrShorthand,
  makeEmptyBatchRow,
  MONTH_NAMES_ID,
  parseSmartAgeInput,
  type BatchEntryRow,
} from '../utils/pmbHelpers';
import { getEpiWeekFromDmy } from '../utils/w2Report';
import { SearchSelect, type SearchSelectOption } from './SearchSelect';

interface PmbMonthlyGridProps {
  namaFaskes: string;
  onSelectFaskes: (name: string) => void;
  allFaskesSuggestions: string[];
  matchedFacility: PmbFacilityDoc | null;
  desaOptions: string[];
  w2Reports: W2ReportDoc[];
  saving: boolean;
  rows: BatchEntryRow[];
  onChangeRows: (next: BatchEntryRow[]) => void;
  selectedMonth: number; // 0..11
  selectedYear: number;
  onChangeMonth: (monthIndex0: number) => void;
  onChangeYear: (year: number) => void;
  defaultPenyakit: string;
  onChangeDefaultPenyakit: (val: string) => void;
  dailyVisitsInput: Record<string, string>;
  savedMonthDailyMap: Record<string, number>;
  onChangeDailyVisitsInput: (next: Record<string, string>) => void;
  onSaveMonthlyTotalOnly: () => Promise<void>;
  onSaveAll: () => Promise<void>;
  customDusunMap: CustomDusunMapping[];
  onUpsertDusun: (dusun: string, desa: string) => void;
  onRemoveDusun: (dusun: string) => void;
  onNotify: (text: string, kind?: 'ok' | 'err' | 'info') => void;
}

const YEAR_OPTIONS = ['2024', '2025', '2026', '2027', '2028'];

const DISEASE_SHORTHAND_KEYWORDS: Record<string, string> = {
  ISPA: 'cc common cold bp b/p batuk pilek uri ira',
  'Diare Akut': 'gea ge diare mencret muntaber bab cair',
  'Diare Berdarah': 'disentri bab darah',
  Pnemonia: 'pneumonia pneumoni sesak napas',
  'Suspek Demam Tifoid': 'tipes tifoid typhoid thypoid',
  'Suspek DBD': 'dbd dhf df dengue bintik merah',
  'Suspek Campak': 'campak morbili ruam',
  ILI: 'flu berat influenza',
  'Suspek HFMD': 'hfmd flu singapura',
  GHPR: 'ghpr rabies gigitan anjing kucing',
};

const DISEASE_SELECT_OPTIONS: SearchSelectOption[] = PMB_QUICK_DISEASE_NAMES.map((name) => ({
  value: name,
  label: name,
  keywords: DISEASE_SHORTHAND_KEYWORDS[name],
}));

function extractDayFromIso(iso: string): string {
  const m = String(iso || '').match(/^\d{4}-\d{2}-(\d{2})$/);
  if (!m) return '1';
  return String(Number(m[1]) || 1);
}

function formatAgeRawFromRow(r: BatchEntryRow): string {
  const th = Number(r.umurTahun) || 0;
  const bln = Number(r.umurBulan) || 0;
  if (th > 0 && bln > 0) return `${th} th ${bln} bln`;
  if (th > 0) return String(th);
  if (bln > 0) return `${bln} bln`;
  return '';
}

function formatParsedAgeHint(r: BatchEntryRow): string {
  const th = Number(r.umurTahun) || 0;
  const bln = Number(r.umurBulan) || 0;
  if (th === 0 && bln === 0) return '';
  if (th > 0 && bln > 0) return `${th}th ${bln}bln`;
  if (th > 0) return `${th} th`;
  return `${bln} bln`;
}

export function PmbMonthlyGrid({
  namaFaskes,
  onSelectFaskes,
  allFaskesSuggestions,
  matchedFacility,
  desaOptions,
  w2Reports,
  saving,
  rows,
  onChangeRows,
  selectedMonth,
  selectedYear,
  onChangeMonth,
  onChangeYear,
  defaultPenyakit,
  onChangeDefaultPenyakit,
  dailyVisitsInput,
  savedMonthDailyMap,
  onChangeDailyVisitsInput,
  onSaveMonthlyTotalOnly,
  onSaveAll,
  customDusunMap,
  onUpsertDusun,
  onRemoveDusun,
  onNotify,
}: PmbMonthlyGridProps) {
  const [ageDrafts, setAgeDrafts] = useState<Record<string, string>>({});
  const [dayDrafts, setDayDrafts] = useState<Record<string, string>>({});
  const [showDusunManager, setShowDusunManager] = useState(false);
  const [newDusunName, setNewDusunName] = useState('');
  const [newDusunDesa, setNewDusunDesa] = useState('');
  const [focusRowId, setFocusRowId] = useState<string | null>(null);

  const monthLabel = MONTH_NAMES_ID[selectedMonth] || 'Januari';
  const monthPrefix = `${selectedYear}-${String(selectedMonth + 1).padStart(2, '0')}-`;
  const maxDayInMonth = useMemo(
    () => getDaysInMonth(selectedYear, selectedMonth),
    [selectedYear, selectedMonth],
  );

  // Fokus otomatis ke baris baru yang ditambahkan
  useEffect(() => {
    if (!focusRowId) return;
    const id = focusRowId;
    setFocusRowId(null);
    window.setTimeout(() => {
      const candidates = document.querySelectorAll<HTMLInputElement>(
        `[data-grid-day="${id}"]`,
      );
      const visible = Array.from(candidates).find((el) => el.offsetParent !== null);
      if (visible) {
        visible.focus();
        visible.select();
      }
    }, 30);
  }, [focusRowId, rows.length]);

  const weekGroups = useMemo(
    () => groupMonthDaysByEpiWeek(selectedYear, selectedMonth),
    [selectedYear, selectedMonth],
  );

  // Hitung Total Kunjungan tersimpan di W2 & live draft per minggu
  const savedMonthlyTotalW2 = useMemo(
    () =>
      Object.entries(savedMonthDailyMap)
        .filter(([iso]) => iso.startsWith(monthPrefix))
        .reduce((acc, [, v]) => acc + Math.max(0, Number(v) || 0), 0),
    [savedMonthDailyMap, monthPrefix],
  );

  const dailyTotalsByWeek = useMemo(() => {
    let grandTotal = 0;
    let filledDays = 0;
    let hasChanges = false;
    const perWeek: Array<{ weekKey: string; minggu: number; subtotal: number; savedSubtotal: number }> = [];
    for (const g of weekGroups) {
      let subtotal = 0;
      let savedSubtotal = 0;
      for (const d of g.days) {
        const raw = dailyVisitsInput[d.iso];
        const num = raw !== undefined && raw !== '' ? Math.max(0, Math.round(Number(raw) || 0)) : 0;
        const savedNum = Math.max(0, Math.round(Number(savedMonthDailyMap[d.iso]) || 0));
        if (num > 0) filledDays += 1;
        if (num !== savedNum) hasChanges = true;
        subtotal += num;
        savedSubtotal += savedNum;
      }
      grandTotal += subtotal;
      perWeek.push({ weekKey: g.weekKey, minggu: g.minggu, subtotal, savedSubtotal });
    }
    return { grandTotal, filledDays, hasChanges, perWeek };
  }, [weekGroups, dailyVisitsInput, savedMonthDailyMap]);

  function handleDailyCountChange(iso: string, raw: string) {
    const clean = raw.replace(/\D/g, '').slice(0, 4);
    onChangeDailyVisitsInput({ ...dailyVisitsInput, [iso]: clean });
  }

  function handleClearMonthVisits() {
    const cleared: Record<string, string> = {};
    for (const g of weekGroups) {
      for (const d of g.days) {
        cleared[d.iso] = '';
      }
    }
    onChangeDailyVisitsInput(cleared);
  }

  // Ringkasan sebaran minggu epi pada baris yang siap disimpan
  const readySummary = useMemo(() => {
    const weekMap = new Map<string, number>();
    let readyCount = 0;
    for (const r of rows) {
      if (!r.includeSkdr || !r.nama.trim() || !r.penyakit.trim()) continue;
      readyCount += 1;
      const dmy = isoDateToDmy(r.tglPeriksa);
      const epi = getEpiWeekFromDmy(dmy);
      if (epi) {
        const key = `W${epi.minggu}`;
        weekMap.set(key, (weekMap.get(key) || 0) + 1);
      }
    }
    const weekEntries = Array.from(weekMap.entries()).sort((a, b) => {
      const na = Number(a[0].replace('W', '')) || 0;
      const nb = Number(b[0].replace('W', '')) || 0;
      return na - nb;
    });
    return { readyCount, weekEntries };
  }, [rows]);

  const builtInDusunList = useMemo(
    () =>
      CIMARAGAS_VILLAGE_DIRECTORY.flatMap((v) =>
        v.dusuns.map((d) => ({ dusun: d, desa: v.desa })),
      ),
    [],
  );

  // Semua daftar dusun (resmi + tambahan Kamus Dusun) untuk dropdown Alamat / Dusun
  const allDusunEntries = useMemo(() => {
    const seen = new Set<string>();
    const list: Array<{ dusun: string; desa: string; isCustom: boolean }> = [];
    for (const item of builtInDusunList) {
      const k = normalizeVillageKey(item.dusun);
      if (k && !seen.has(k)) {
        seen.add(k);
        list.push({ dusun: item.dusun, desa: item.desa, isCustom: false });
      }
    }
    for (const item of customDusunMap) {
      const k = normalizeVillageKey(item.dusun);
      if (k && !seen.has(k)) {
        seen.add(k);
        list.push({ dusun: item.dusun, desa: item.desa, isCustom: true });
      }
    }
    return list;
  }, [builtInDusunList, customDusunMap]);

  function getDusunDropdownOptions(desaValue: string): SearchSelectOption[] {
    const cleanDesa = desaValue.trim().toLowerCase();
    const matching: SearchSelectOption[] = [];
    const others: SearchSelectOption[] = [];
    for (const item of allDusunEntries) {
      const isMatch = Boolean(cleanDesa) && item.desa.trim().toLowerCase() === cleanDesa;
      const opt: SearchSelectOption = {
        value: item.dusun,
        label: isMatch ? item.dusun : `${item.dusun} (${item.desa})`,
        keywords: `${item.dusun} ${item.desa}`,
      };
      if (isMatch) matching.push(opt);
      else others.push(opt);
    }
    return [...matching, ...others];
  }

  function updateRow(rowId: string, patch: Partial<BatchEntryRow>) {
    onChangeRows(rows.map((r) => (r.rowId === rowId ? { ...r, ...patch } : r)));
  }

  function handleDayChange(row: BatchEntryRow, raw: string) {
    const clean = raw.replace(/\D/g, '').slice(0, 2);
    setDayDrafts((prev) => ({ ...prev, [row.rowId]: clean }));
    if (!clean) return;
    const iso = buildMonthlyIsoDate(selectedYear, selectedMonth, clean);
    updateRow(row.rowId, { tglPeriksa: iso });
  }

  function handleDayBlur(row: BatchEntryRow) {
    const raw = dayDrafts[row.rowId];
    if (raw === undefined) return;
    const clamped = Math.max(1, Math.min(maxDayInMonth, Math.round(Number(raw) || 1)));
    const iso = buildMonthlyIsoDate(selectedYear, selectedMonth, clamped);
    updateRow(row.rowId, { tglPeriksa: iso });
    setDayDrafts((prev) => {
      const next = { ...prev };
      delete next[row.rowId];
      return next;
    });
  }

  function handleAgeChange(row: BatchEntryRow, raw: string) {
    setAgeDrafts((prev) => ({ ...prev, [row.rowId]: raw }));
    const parsed = parseSmartAgeInput(raw);
    updateRow(row.rowId, { umurTahun: parsed.tahun, umurBulan: parsed.bulan });
  }

  function handleSelectDusun(row: BatchEntryRow, raw: string) {
    const clean = raw.trim();
    if (!clean) {
      updateRow(row.rowId, { dusun: '' });
      return;
    }
    const matchedDesa = resolveDesaFromDusunOrAlias(clean, customDusunMap);
    if (matchedDesa) {
      updateRow(row.rowId, { dusun: clean, desa: matchedDesa });
    } else {
      updateRow(row.rowId, { dusun: clean });
    }
  }

  function handleDiseaseChange(row: BatchEntryRow, raw: string) {
    if (isKnownNonSkdrShorthand(raw)) {
      updateRow(row.rowId, { penyakit: raw, includeSkdr: false });
      onNotify(
        `"${raw}" termasuk non-SKDR. Cukup dihitung di Total Kunjungan (X) bulan ini.`,
        'info',
      );
      return;
    }
    const expanded = expandClinicalShorthand(raw);
    updateRow(row.rowId, {
      penyakit: expanded,
      includeSkdr: Boolean(expanded.trim()),
    });
  }

  function handleAddRow(copyFrom?: BatchEntryRow) {
    const ref = copyFrom || rows[rows.length - 1];
    const refDay = ref ? extractDayFromIso(ref.tglPeriksa) : '1';
    const nextIso = buildMonthlyIsoDate(selectedYear, selectedMonth, refDay);
    const next = makeEmptyBatchRow(
      nextIso,
      ref?.desa || matchedFacility?.desa || '',
      ref?.penyakit || defaultPenyakit || 'ISPA',
    );
    if (ref?.dusun) next.dusun = ref.dusun;
    onChangeRows([...rows, next]);
    setFocusRowId(next.rowId);
  }

  function handleCopyFromAbove(rowIdx: number) {
    if (rowIdx <= 0) return;
    const above = rows[rowIdx - 1];
    const current = rows[rowIdx];
    updateRow(current.rowId, {
      tglPeriksa: above.tglPeriksa,
      dusun: above.dusun,
      desa: above.desa,
      penyakit: above.penyakit,
      includeSkdr: above.includeSkdr,
    });
  }

  function handleRemoveRow(rowId: string) {
    if (rows.length <= 1) {
      onChangeRows([
        makeEmptyBatchRow(
          buildMonthlyIsoDate(selectedYear, selectedMonth, 1),
          matchedFacility?.desa || '',
          defaultPenyakit || 'ISPA',
        ),
      ]);
      return;
    }
    onChangeRows(rows.filter((r) => r.rowId !== rowId));
  }

  function handleSaveNewDusun() {
    const d = newDusunName.trim();
    const ds = newDusunDesa.trim();
    if (!d || !ds) {
      onNotify('Isi nama dusun/singkatan dan pilih desa resminya.', 'err');
      return;
    }
    onUpsertDusun(d, ds);
    // Terapkan langsung ke baris tabel yang dusunnya cocok tapi desanya masih kosong
    const key = normalizeVillageKey(d);
    const updated = rows.map((r) =>
      normalizeVillageKey(r.dusun) === key && !r.desa ? { ...r, desa: ds } : r,
    );
    onChangeRows(updated);
    setNewDusunName('');
    setNewDusunDesa('');
    onNotify(`Kamus tersimpan: "${d}" otomatis mengarah ke Desa ${ds}.`, 'ok');
  }

  function handleQuickLearnDusun(dusun: string, desa: string) {
    onUpsertDusun(dusun, desa);
    const key = normalizeVillageKey(dusun);
    onChangeRows(
      rows.map((r) =>
        normalizeVillageKey(r.dusun) === key && !r.desa ? { ...r, desa } : r,
      ),
    );
    onNotify(`Disimpan ke Kamus Dusun: "${dusun}" → Desa ${desa}.`, 'ok');
  }

  function canOfferQuickSaveDusun(row: BatchEntryRow): boolean {
    const d = row.dusun.trim();
    const ds = row.desa.trim();
    if (!d || !ds) return false;
    const known = resolveDesaFromDusunOrAlias(d, customDusunMap);
    return known !== ds;
  }

  return (
    <div className="space-y-4">
      {/* 1. Pilih PMB, Bulan, Tahun & Penyakit Utama */}
      <section className="bg-white border border-slate-200 rounded-lg p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <Calendar className="w-4 h-4 text-[#0f4c5c]" />
              <span>1. Pilih PMB &amp; Bulan Buku Kunjungan</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
              Pilih PMB dan bulan sekali saja. Setiap baris di bawah bebas memakai{' '}
              <strong>tanggal (Tgl 1–{maxDayInMonth}) berbeda</strong> dan otomatis masuk ke minggu
              epidemiologi (W1–W53) yang tepat.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowDusunManager((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md border transition-colors shrink-0 ${
              showDusunManager
                ? 'bg-[#0f4c5c] text-white border-[#0f4c5c]'
                : 'bg-[#eef5f7] text-[#0f4c5c] border-[#cbdce1] hover:bg-[#dcecef]'
            }`}
          >
            <MapPin className="w-3.5 h-3.5" />
            <span>Kamus Dusun &amp; Alamat</span>
            {customDusunMap.length > 0 && (
              <span className="px-1.5 py-0.5 text-[10px] font-mono rounded bg-white/20">
                {customDusunMap.length}
              </span>
            )}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
          <div className="lg:col-span-4">
            <label
              htmlFor="monthly-faskes"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Nama Faskes / PMB <span className="text-[#b91c1c]">*</span>
            </label>
            <SearchSelect
              id="monthly-faskes"
              value={namaFaskes}
              allowCustom
              placeholder="-- Pilih / ketik PMB --"
              searchPlaceholder="Cari nama PMB..."
              onValueChange={onSelectFaskes}
              options={allFaskesSuggestions}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
            />
            {matchedFacility?.driveFolderId && (
              <p className="mt-1 text-[11px] text-[#047857] flex items-center gap-1">
                <HardDrive className="w-3 h-3 shrink-0" />
                <span>Folder Google Drive terhubung</span>
              </p>
            )}
          </div>

          <div className="lg:col-span-3">
            <label
              htmlFor="monthly-bulan"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Bulan Laporan <span className="text-[#b91c1c]">*</span>
            </label>
            <SearchSelect
              id="monthly-bulan"
              value={monthLabel}
              placeholder="Pilih bulan..."
              searchPlaceholder="Cari bulan..."
              onValueChange={(val) => {
                const idx = MONTH_NAMES_ID.indexOf(val);
                if (idx >= 0) onChangeMonth(idx);
              }}
              options={MONTH_NAMES_ID}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
            />
          </div>

          <div className="lg:col-span-2">
            <label
              htmlFor="monthly-tahun"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Tahun
            </label>
            <SearchSelect
              id="monthly-tahun"
              value={String(selectedYear)}
              placeholder="Tahun"
              onValueChange={(val) => {
                const num = Number(val);
                if (Number.isFinite(num) && num >= 2000) onChangeYear(num);
              }}
              options={YEAR_OPTIONS}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
            />
          </div>

          <div className="lg:col-span-3">
            <label
              htmlFor="monthly-penyakit"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Penyakit Default Baris Baru
            </label>
            <SearchSelect
              id="monthly-penyakit"
              value={defaultPenyakit}
              allowCustom
              placeholder="ISPA"
              searchPlaceholder="Ketik cc / ISPA / Diare..."
              onValueChange={(val) => onChangeDefaultPenyakit(expandClinicalShorthand(val))}
              options={DISEASE_SELECT_OPTIONS}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
            />
          </div>
        </div>

        {/* Total Kunjungan Per Tanggal (Otomatis Dikelompokkan & Dijumlah per Minggu W1–W53) */}
        <div className="rounded-lg bg-[#eef5f7]/70 border border-[#b7d3da] p-3.5 sm:p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
            <div className="space-y-0.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold text-[#0f4c5c]">
                  Total Kunjungan per Tanggal — {monthLabel} {selectedYear}
                  {namaFaskes ? ` · ${namaFaskes}` : ''}
                </span>
                {savedMonthlyTotalW2 > 0 && (
                  <span className="px-2 py-0.5 text-[11px] font-mono font-semibold rounded bg-[#ecfdf5] text-[#047857] border border-[#a7f3d0]">
                    Tersimpan di W2: {savedMonthlyTotalW2}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-600 leading-relaxed">
                Isi jumlah kunjungan hanya di tanggal yang ada pasien (mis. Tgl 1 diisi{' '}
                <strong>10</strong>); tanggal kosong dianggap <strong>0</strong>. Sistem otomatis
                menjumlahkan dan memasukkannya ke minggu epidemiologi (<strong>W1–W53</strong>)
                masing-masing.
              </p>
            </div>
            <div className="inline-flex items-center gap-2 shrink-0">
              <div className="px-3 py-1.5 rounded-md bg-white border border-[#b7d3da] text-right">
                <div className="text-[10px] font-medium text-slate-500 uppercase tracking-wide">
                  Total Bulan
                </div>
                <div className="text-base font-mono font-bold text-[#0f4c5c] leading-tight">
                  {dailyTotalsByWeek.grandTotal}
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-2">
            {weekGroups.map((g, gIdx) => {
              const wkStat = dailyTotalsByWeek.perWeek[gIdx];
              const wkSum = wkStat?.subtotal || 0;
              return (
                <div
                  key={g.weekKey}
                  className="bg-white border border-slate-200 rounded-md p-2 flex flex-col lg:flex-row lg:items-center gap-2"
                >
                  <div className="lg:w-32 shrink-0 flex lg:flex-col items-center lg:items-start justify-between gap-1">
                    <span className="inline-flex items-center gap-1.5 text-xs font-mono font-bold text-[#0f4c5c]">
                      <span>W{g.minggu}</span>
                      <span className="text-[10px] font-sans font-normal text-slate-500">
                        ({g.rangeLabel})
                      </span>
                    </span>
                    <span
                      className={`px-2 py-0.5 text-[11px] font-mono font-semibold rounded border ${
                        wkSum > 0
                          ? 'bg-[#eef5f7] text-[#0f4c5c] border-[#b7d3da]'
                          : 'bg-slate-50 text-slate-400 border-slate-200'
                      }`}
                    >
                      Total: {wkSum}
                    </span>
                  </div>

                  <div className="flex-1 grid grid-cols-4 sm:grid-cols-7 gap-1.5">
                    {g.days.map((d) => {
                      const val = dailyVisitsInput[d.iso] ?? '';
                      const hasVal = val !== '' && Number(val) > 0;
                      const savedVal = savedMonthDailyMap[d.iso] || 0;
                      const isModified =
                        (val === '' ? 0 : Math.round(Number(val) || 0)) !== savedVal;

                      return (
                        <label
                          key={d.iso}
                          className={`flex flex-col rounded border px-1.5 py-1 transition-colors cursor-text ${
                            isModified
                              ? 'bg-[#fffbeb] border-[#f59e0b]/70'
                              : hasVal
                                ? 'bg-[#f0fdfa] border-[#0f4c5c]/50'
                                : 'bg-slate-50/70 border-slate-200 hover:border-slate-300'
                          }`}
                        >
                          <div className="flex items-center justify-between text-[10px] leading-none mb-1">
                            <span
                              className={
                                d.isSunday ? 'font-semibold text-[#b91c1c]' : 'text-slate-500'
                              }
                            >
                              {d.dayShort}
                            </span>
                            <span className="font-mono font-bold text-slate-800">{d.day}</span>
                          </div>
                          <input
                            type="text"
                            inputMode="numeric"
                            data-visit-day={d.day}
                            value={val}
                            onChange={(e) => handleDailyCountChange(d.iso, e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                const nextEl = document.querySelector<HTMLInputElement>(
                                  `[data-visit-day="${d.day + 1}"]`,
                                );
                                if (nextEl) {
                                  nextEl.focus();
                                  nextEl.select();
                                }
                              }
                            }}
                            placeholder="0"
                            aria-label={`Kunjungan tanggal ${d.day} ${monthLabel} ${selectedYear}`}
                            className="w-full px-1 py-1 text-xs font-mono font-bold text-center bg-white border border-slate-200 rounded focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                          />
                        </label>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pt-1">
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600">
              <span>{dailyTotalsByWeek.filledDays} tanggal terisi:</span>
              {dailyTotalsByWeek.perWeek.map((w) => (
                <span
                  key={w.weekKey}
                  className={`px-1.5 py-0.5 font-mono rounded border ${
                    w.subtotal > 0
                      ? 'bg-white border-[#b7d3da] text-[#0f4c5c] font-semibold'
                      : 'bg-white/60 border-slate-200 text-slate-400'
                  }`}
                >
                  W{w.minggu}: {w.subtotal}
                </span>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleClearMonthVisits}
                disabled={saving || (dailyTotalsByWeek.grandTotal === 0 && !dailyTotalsByWeek.hasChanges)}
                className="px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-40"
              >
                Kosongkan
              </button>
              <button
                type="button"
                disabled={
                  saving ||
                  !namaFaskes.trim() ||
                  (dailyTotalsByWeek.grandTotal === 0 && !dailyTotalsByWeek.hasChanges)
                }
                onClick={() => void onSaveMonthlyTotalOnly()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#0f4c5c] rounded-md hover:bg-[#0a3642] disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>
                  {dailyTotalsByWeek.hasChanges
                    ? 'Simpan Total Kunjungan ke W2'
                    : 'Simpan Ulang ke W2'}
                </span>
              </button>
            </div>
          </div>
        </div>

        {/* Panel Kamus Dusun & Singkatan Alamat */}
        {showDusunManager && (
          <div className="rounded-lg bg-slate-50 border border-slate-200 p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                  <BookOpen className="w-3.5 h-3.5 text-[#0f4c5c]" />
                  <span>Kamus Dusun / Singkatan Alamat → Desa Resmi</span>
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">
                  Tambahkan dusun atau singkatan dari buku PMB (contoh: <strong>Nagrak</strong>{' '}
                  → pilih desanya). Tersimpan permanen di akun database Anda — otomatis muncul di
                  dropdown <strong>Alamat / Dusun</strong> di semua perangkat.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowDusunManager(false)}
                aria-label="Tutup kamus dusun"
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
              <div className="sm:col-span-5">
                <label className="block text-[11px] font-medium text-slate-700 mb-1">
                  Nama Dusun / Singkatan di Buku
                </label>
                <input
                  type="text"
                  value={newDusunName}
                  onChange={(e) => setNewDusunName(e.target.value)}
                  placeholder="Contoh: Nagrak"
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                />
              </div>
              <div className="sm:col-span-5">
                <label className="block text-[11px] font-medium text-slate-700 mb-1">
                  Masuk ke Desa Resmi
                </label>
                <SearchSelect
                  value={newDusunDesa}
                  allowCustom
                  placeholder="Pilih desa..."
                  searchPlaceholder="Cari desa..."
                  onValueChange={setNewDusunDesa}
                  options={desaOptions}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                />
              </div>
              <div className="sm:col-span-2">
                <button
                  type="button"
                  onClick={handleSaveNewDusun}
                  className="w-full inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-semibold text-white bg-[#0f4c5c] rounded-md hover:bg-[#0a3642]"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Simpan</span>
                </button>
              </div>
            </div>

            {customDusunMap.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-slate-600">
                  Dusun Tambahan Anda ({customDusunMap.length}):
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {customDusunMap.map((m) => (
                    <span
                      key={m.dusun}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] bg-white border border-[#b7d3da] text-[#0f4c5c] rounded-md"
                    >
                      <strong>{m.dusun}</strong>
                      <span className="text-slate-400">→</span>
                      <span>{m.desa}</span>
                      <button
                        type="button"
                        onClick={() => onRemoveDusun(m.dusun)}
                        aria-label={`Hapus dusun ${m.dusun}`}
                        className="text-slate-400 hover:text-[#b91c1c]"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="pt-2 border-t border-slate-200 space-y-1">
              <div className="text-[11px] font-semibold text-slate-500">
                Sudah otomatis dikenali sistem (termasuk singkatan B. Malang / Bj Malang →
                Bojongmalang):
              </div>
              <div className="flex flex-wrap gap-1.5 text-[11px] text-slate-600">
                {builtInDusunList.map((item) => (
                  <span
                    key={`${item.desa}-${item.dusun}`}
                    className="px-2 py-0.5 bg-white border border-slate-200 rounded"
                  >
                    {item.dusun} → {item.desa}
                  </span>
                ))}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* 2. Tabel Cepat Multi-Tanggal (Mirip Buku Kunjungan PMB) */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-3.5 sm:px-5 py-3 border-b border-slate-200 flex items-start justify-between gap-2.5">
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-slate-900">
              2. Tabel Cepat Kasus SKDR ({monthLabel} {selectedYear})
            </h2>
            <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5 leading-snug">
              Singkatan: <strong>cc/bp</strong> → ISPA · <strong>gea</strong> → Diare Akut ·{' '}
              <strong>tipes</strong> → Tifoid · <strong>dbd</strong> → DBD. Klik{' '}
              <strong>&ldquo;</strong> salin baris atas.
            </p>
          </div>
          <button
            type="button"
            onClick={() => handleAddRow()}
            className="inline-flex items-center gap-1 px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-white bg-[#0f4c5c] rounded-md hover:bg-[#0a3642] whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Tambah Baris</span>
          </button>
        </div>

        {/* Tampilan Ringkas 2 Baris untuk Split-Screen Laptop / Tablet / HP (tanpa scroll samping) */}
        <div className="xl:hidden divide-y divide-slate-200">
          {rows.map((r, idx) => {
            const displayDay =
              dayDrafts[r.rowId] !== undefined
                ? dayDrafts[r.rowId]
                : extractDayFromIso(r.tglPeriksa);
            const syncedIso = buildMonthlyIsoDate(
              selectedYear,
              selectedMonth,
              displayDay || 1,
            );
            const epi = getEpiWeekFromDmy(isoDateToDmy(syncedIso));
            const ageVal =
              ageDrafts[r.rowId] !== undefined ? ageDrafts[r.rowId] : formatAgeRawFromRow(r);
            const ageHint = formatParsedAgeHint(r);
            const offerLearn = canOfferQuickSaveDusun(r);
            const dusunOptions = getDusunDropdownOptions(r.desa);

            return (
              <div
                key={r.rowId}
                className={`px-3 py-2.5 space-y-2 transition-colors ${
                  r.includeSkdr ? 'bg-white' : 'bg-slate-50/90 opacity-70'
                }`}
              >
                {/* Baris 1: urutan sama persis dengan buku kunjungan (No, Tgl, Nama, L/P, Umur, Aksi) */}
                <div className="flex flex-wrap min-[480px]:flex-nowrap items-start gap-1.5">
                  <div className="flex flex-col items-center justify-center w-6 shrink-0 pt-0.5">
                    <span className="text-[10px] font-mono font-semibold text-slate-500 leading-none mb-1">
                      {idx + 1}
                    </span>
                    <input
                      type="checkbox"
                      checked={r.includeSkdr}
                      onChange={(e) => updateRow(r.rowId, { includeSkdr: e.target.checked })}
                      title="Masukkan baris ini ke kasus SKDR"
                      className="w-3.5 h-3.5 accent-[#0f4c5c]"
                    />
                  </div>

                  <div className="w-11 shrink-0">
                    <input
                      type="text"
                      inputMode="numeric"
                      data-grid-day={r.rowId}
                      value={displayDay}
                      onChange={(e) => handleDayChange(r, e.target.value)}
                      onBlur={() => handleDayBlur(r)}
                      placeholder="Tgl"
                      aria-label={`Tanggal baris ${idx + 1}`}
                      className="w-full px-1 py-1.5 text-xs font-mono font-bold text-center border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                    />
                    {epi && (
                      <div className="text-[10px] font-mono font-semibold text-center text-[#0f4c5c] leading-tight mt-0.5">
                        W{epi.minggu}
                      </div>
                    )}
                  </div>

                  <div className="flex-1 min-w-[115px]">
                    <input
                      type="text"
                      data-patient-name={r.rowId}
                      value={r.nama}
                      onChange={(e) => updateRow(r.rowId, { nama: e.target.value })}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && idx === rows.length - 1) {
                          e.preventDefault();
                          handleAddRow(r);
                        }
                      }}
                      placeholder="Nama pasien..."
                      aria-label={`Nama pasien baris ${idx + 1}`}
                      className="w-full px-2.5 py-1.5 text-xs font-medium border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                    />
                  </div>

                  <div className="w-[62px] shrink-0 grid grid-cols-2 gap-0.5">
                    {(['L', 'P'] as const).map((jkVal) => {
                      const active = r.jk === jkVal;
                      return (
                        <button
                          key={jkVal}
                          type="button"
                          onClick={() => updateRow(r.rowId, { jk: active ? '' : jkVal })}
                          className={`py-1.5 text-[11px] font-bold rounded border transition-colors ${
                            active
                              ? 'bg-[#0f4c5c] text-white border-[#0f4c5c]'
                              : 'bg-white text-slate-600 border-slate-300 hover:border-[#0f4c5c]'
                          }`}
                        >
                          {jkVal}
                        </button>
                      );
                    })}
                  </div>

                  <div className="w-[74px] shrink-0">
                    <input
                      type="text"
                      value={ageVal}
                      onChange={(e) => handleAgeChange(r, e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && idx === rows.length - 1) {
                          e.preventDefault();
                          handleAddRow(r);
                        }
                      }}
                      placeholder="34 / 6b"
                      aria-label={`Umur baris ${idx + 1}`}
                      className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                    />
                    {ageHint && (
                      <div className="text-[10px] font-mono text-slate-500 leading-tight mt-0.5 truncate">
                        {ageHint}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-0.5 shrink-0 pt-0.5">
                    {idx > 0 && (
                      <button
                        type="button"
                        onClick={() => handleCopyFromAbove(idx)}
                        title='Salin Tgl, Alamat, Desa & Penyakit dari baris atas (")'
                        className="px-2 py-1 text-xs font-bold text-[#0f4c5c] bg-[#eef5f7] border border-[#cbdce1] rounded hover:bg-[#dcecef]"
                      >
                        &ldquo;
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleAddRow(r)}
                      title="Tambah baris baru di bawah dengan data sama"
                      className="p-1.5 text-slate-500 hover:text-[#0f4c5c] rounded hover:bg-[#eef5f7]"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveRow(r.rowId)}
                      aria-label={`Hapus baris ${idx + 1}`}
                      className="p-1.5 text-slate-400 hover:text-[#b91c1c] rounded hover:bg-[#fef2f2]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Baris 2: Dusun, Desa, Diagnosa berdampingan rapi */}
                <div className="grid grid-cols-1 min-[500px]:grid-cols-3 gap-1.5 pl-0 min-[480px]:pl-[30px]">
                  <div className="min-w-0">
                    <label className="block text-[10px] font-semibold text-slate-500 uppercase tracking-wide mb-0.5">
                      Alamat / Dusun
                    </label>
                    <SearchSelect
                      value={r.dusun}
                      allowCustom
                      placeholder="Pilih dusun..."
                      searchPlaceholder="Cari dusun atau ketik baru..."
                      onValueChange={(val) => handleSelectDusun(r, val)}
                      options={dusunOptions}
                      className="w-full px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                    />
                    {offerLearn && (
                      <button
                        type="button"
                        onClick={() => handleQuickLearnDusun(r.dusun, r.desa)}
                        className="mt-1 inline-flex items-center gap-1 text-[10px] font-medium text-[#0f4c5c] hover:underline"
                      >
                        <Check className="w-3 h-3 shrink-0" />
                        <span className="truncate">
                          Ingat &ldquo;{r.dusun}&rdquo; → {r.desa}
                        </span>
                      </button>
                    )}
                  </div>

                  <div className="min-w-0">
                    <label className="block text-[10px] font-semibold text-slate-500 uppercase tracking-wide mb-0.5">
                      Desa
                    </label>
                    <SearchSelect
                      value={r.desa}
                      allowCustom
                      placeholder="Pilih desa..."
                      searchPlaceholder="Ketik desa..."
                      onValueChange={(val) => updateRow(r.rowId, { desa: val })}
                      options={desaOptions}
                      className="w-full px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                    />
                  </div>

                  <div className="min-w-0">
                    <label className="block text-[10px] font-semibold text-slate-500 uppercase tracking-wide mb-0.5">
                      Diagnosa / Penyakit
                    </label>
                    <SearchSelect
                      value={r.penyakit}
                      allowCustom
                      placeholder="cc / ISPA / Diare..."
                      searchPlaceholder="Ketik cc, bp, gea, ISPA..."
                      onValueChange={(val) => handleDiseaseChange(r, val)}
                      options={DISEASE_SELECT_OPTIONS}
                      className="w-full px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                    />
                    {r.keluhan && (
                      <div
                        className="mt-0.5 text-[10px] text-slate-500 truncate"
                        title={r.keluhan}
                      >
                        {r.keluhan}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Tampilan Tabel Penuh untuk Layar Lebar (Desktop >= 1280px) */}
        <div className="hidden xl:block overflow-x-auto">
          <table className="w-full min-w-[940px] border-collapse text-left">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600 uppercase tracking-wide">
                <th className="py-2.5 px-2.5 w-10 text-center">#</th>
                <th className="py-2.5 px-2 w-20">Tgl ({monthLabel.slice(0, 3)})</th>
                <th className="py-2.5 px-2 min-w-[170px]">Nama Pasien</th>
                <th className="py-2.5 px-2 w-24 min-w-[84px] text-center">L / P</th>
                <th className="py-2.5 px-2 w-28">Umur</th>
                <th className="py-2.5 px-2 min-w-[140px]">Alamat / Dusun</th>
                <th className="py-2.5 px-2 min-w-[160px]">Desa</th>
                <th className="py-2.5 px-2 min-w-[170px]">Diagnosa / Penyakit</th>
                <th className="py-2.5 px-2.5 w-20 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r, idx) => {
                const displayDay =
                  dayDrafts[r.rowId] !== undefined
                    ? dayDrafts[r.rowId]
                    : extractDayFromIso(r.tglPeriksa);
                const syncedIso = buildMonthlyIsoDate(
                  selectedYear,
                  selectedMonth,
                  displayDay || 1,
                );
                const epi = getEpiWeekFromDmy(isoDateToDmy(syncedIso));
                const ageVal =
                  ageDrafts[r.rowId] !== undefined ? ageDrafts[r.rowId] : formatAgeRawFromRow(r);
                const ageHint = formatParsedAgeHint(r);
                const offerLearn = canOfferQuickSaveDusun(r);
                const dusunOptions = getDusunDropdownOptions(r.desa);

                return (
                  <tr
                    key={r.rowId}
                    className={`align-top transition-colors ${
                      r.includeSkdr ? 'bg-white hover:bg-slate-50/70' : 'bg-slate-50/80 opacity-65'
                    }`}
                  >
                    <td className="py-2 px-2.5 text-center">
                      <div className="text-xs font-mono text-slate-500 pt-1.5">{idx + 1}</div>
                      <input
                        type="checkbox"
                        checked={r.includeSkdr}
                        onChange={(e) => updateRow(r.rowId, { includeSkdr: e.target.checked })}
                        title="Masukkan baris ini ke kasus SKDR"
                        className="mt-1 w-3.5 h-3.5 accent-[#0f4c5c]"
                      />
                    </td>

                    <td className="py-2 px-2">
                      <input
                        type="text"
                        inputMode="numeric"
                        data-grid-day={r.rowId}
                        value={displayDay}
                        onChange={(e) => handleDayChange(r, e.target.value)}
                        onBlur={() => handleDayBlur(r)}
                        placeholder={`1–${maxDayInMonth}`}
                        className="w-full px-2 py-1.5 text-xs font-mono font-semibold text-center border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                      />
                      {epi && (
                        <div className="mt-0.5 text-[10px] font-mono text-center text-[#0f4c5c]">
                          W{epi.minggu}
                        </div>
                      )}
                    </td>

                    <td className="py-2 px-2">
                      <input
                        type="text"
                        data-patient-name={r.rowId}
                        value={r.nama}
                        onChange={(e) => updateRow(r.rowId, { nama: e.target.value })}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && idx === rows.length - 1) {
                            e.preventDefault();
                            handleAddRow(r);
                          }
                        }}
                        placeholder="Mis: M Iqbal"
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                      />
                    </td>

                    <td className="py-2 px-2">
                      <div className="grid grid-cols-2 gap-1">
                        {(['L', 'P'] as const).map((jkVal) => {
                          const active = r.jk === jkVal;
                          return (
                            <button
                              key={jkVal}
                              type="button"
                              onClick={() =>
                                updateRow(r.rowId, { jk: active ? '' : jkVal })
                              }
                              className={`py-1.5 text-[11px] font-bold rounded border transition-colors ${
                                active
                                  ? 'bg-[#0f4c5c] text-white border-[#0f4c5c]'
                                  : 'bg-white text-slate-600 border-slate-300 hover:border-[#0f4c5c]'
                              }`}
                            >
                              {jkVal}
                            </button>
                          );
                        })}
                      </div>
                    </td>

                    <td className="py-2 px-2">
                      <input
                        type="text"
                        value={ageVal}
                        onChange={(e) => handleAgeChange(r, e.target.value)}
                        placeholder="34 / 6 bln / 2.5 th"
                        className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                      />
                      {ageHint && (
                        <div className="mt-0.5 text-[10px] font-mono text-slate-500">
                          {ageHint}
                        </div>
                      )}
                    </td>

                    <td className="py-2 px-2">
                      <SearchSelect
                        value={r.dusun}
                        allowCustom
                        placeholder="Pilih / ketik dusun..."
                        searchPlaceholder="Cari dusun atau ketik baru..."
                        onValueChange={(val) => handleSelectDusun(r, val)}
                        options={dusunOptions}
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                      />
                      {offerLearn && (
                        <button
                          type="button"
                          onClick={() => handleQuickLearnDusun(r.dusun, r.desa)}
                          className="mt-1 inline-flex items-center gap-1 text-[10px] font-medium text-[#0f4c5c] hover:underline"
                        >
                          <Check className="w-3 h-3" />
                          <span>Ingat &ldquo;{r.dusun}&rdquo; → {r.desa}</span>
                        </button>
                      )}
                    </td>

                    <td className="py-2 px-2">
                      <SearchSelect
                        value={r.desa}
                        allowCustom
                        placeholder="Pilih desa..."
                        searchPlaceholder="Ketik desa..."
                        onValueChange={(val) => updateRow(r.rowId, { desa: val })}
                        options={desaOptions}
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                      />
                    </td>

                    <td className="py-2 px-2">
                      <SearchSelect
                        value={r.penyakit}
                        allowCustom
                        placeholder="cc / ISPA / Diare..."
                        searchPlaceholder="Ketik cc, bp, gea, ISPA..."
                        onValueChange={(val) => handleDiseaseChange(r, val)}
                        options={DISEASE_SELECT_OPTIONS}
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                      />
                      {r.keluhan && (
                        <div
                          className="mt-0.5 text-[10px] text-slate-500 truncate max-w-[165px]"
                          title={r.keluhan}
                        >
                          {r.keluhan}
                        </div>
                      )}
                    </td>

                    <td className="py-2 px-2.5">
                      <div className="flex items-center justify-center gap-1 pt-0.5">
                        {idx > 0 && (
                          <button
                            type="button"
                            onClick={() => handleCopyFromAbove(idx)}
                            title='Salin Tgl, Alamat, Desa & Penyakit dari baris atas (")'
                            className="px-2 py-1 text-xs font-bold text-[#0f4c5c] bg-[#eef5f7] border border-[#cbdce1] rounded hover:bg-[#dcecef]"
                          >
                            &ldquo;
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleAddRow(r)}
                          title="Tambah baris baru di bawah dengan data sama"
                          className="p-1 text-slate-500 hover:text-[#0f4c5c] rounded hover:bg-[#eef5f7]"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveRow(r.rowId)}
                          aria-label={`Hapus baris ${idx + 1}`}
                          className="p-1 text-slate-400 hover:text-[#b91c1c] rounded hover:bg-[#fef2f2]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Footer tambah baris & simpan */}
        <div className="px-3.5 sm:px-5 py-3 bg-slate-50 border-t border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5">
          <div className="space-y-1">
            <div className="text-xs text-slate-700">
              Siap simpan:{' '}
              <strong className="font-mono text-slate-900">{readySummary.readyCount}</strong> kasus
              SKDR
              {dailyTotalsByWeek.grandTotal > 0 && (
                <span>
                  {' '}
                  · Total Kunjungan (X):{' '}
                  <strong className="font-mono text-[#0f4c5c]">
                    {dailyTotalsByWeek.grandTotal}
                  </strong>
                </span>
              )}
            </div>
            {readySummary.weekEntries.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600">
                <span>Otomatis masuk minggu:</span>
                {readySummary.weekEntries.map(([wk, cnt]) => (
                  <span
                    key={wk}
                    className="px-1.5 py-0.5 font-mono font-semibold bg-white border border-slate-200 rounded text-[#0f4c5c]"
                  >
                    {wk}: {cnt}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => handleAddRow()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0f4c5c] bg-white border border-[#0f4c5c]/40 rounded-md hover:bg-[#eef5f7]"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Tambah Baris (&ldquo; Sama)</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setAgeDrafts({});
                setDayDrafts({});
                onChangeRows([
                  makeEmptyBatchRow(
                    buildMonthlyIsoDate(selectedYear, selectedMonth, 1),
                    matchedFacility?.desa || '',
                    defaultPenyakit || 'ISPA',
                  ),
                ]);
              }}
              className="px-3 py-2 text-xs font-medium text-slate-600 bg-white border border-slate-300 rounded-md hover:bg-slate-100"
            >
              Kosongkan
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void onSaveAll()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0f4c5c] rounded-md hover:bg-[#0a3642] disabled:opacity-60"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Menyimpan...' : 'Simpan Semua ke SKDR & W2'}</span>
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
