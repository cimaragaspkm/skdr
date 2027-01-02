import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  FileSpreadsheet,
  Loader2,
  MapPin,
  Sparkles,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type { CaseAddressPatch } from '../services/firestoreService';
import type { SkdrCaseRecord } from '../types';
import {
  buildAddressAuditGroups,
  classifyWilayah,
  downloadSkdrExcel,
  formatTitleCaseDesa,
  getResolvedDesaForExport,
  inferDesaFromAlamat,
  OFFICIAL_DESA_NAMES,
  type VillageAuditGroup,
} from '../utils/addressNormalizer';
import { dmyToIsoDate, parseDateToDmy } from '../utils/fileParser';
import { MONTH_NAMES_ID } from '../utils/pmbHelpers';
import {
  downloadSkdrTemplateExcel,
  filterCasesForSkdrTemplate,
  getCaseIsoDate,
  inferDefaultIcdX,
  isPmbCaseRecord,
} from '../utils/skdrTemplateExport';
import { SearchSelect } from './SearchSelect';

interface DataAddressExportViewProps {
  cases: SkdrCaseRecord[];
  unitPelapor?: string;
  pmbFacilityNames?: string[];
  pmbPicByName?: Record<string, string>;
  saving: boolean;
  onUpdateAddresses: (updates: CaseAddressPatch[], message: string) => Promise<void>;
  onNotify: (text: string, kind?: 'ok' | 'err' | 'info') => void;
}

export function DataAddressExportView({
  cases,
  unitPelapor,
  pmbFacilityNames = [],
  pmbPicByName,
  saving,
  onUpdateAddresses,
  onNotify,
}: DataAddressExportViewProps) {
  const registeredPmbSet = useMemo(
    () => new Set(pmbFacilityNames.map((n) => n.trim().toLowerCase()).filter(Boolean)),
    [pmbFacilityNames],
  );

  // Tentukan default bulan & tahun terbaru yang memiliki data PMB (atau bulan ini)
  const defaultTemplatePeriod = useMemo(() => {
    const pmbDates = cases
      .filter((c) => isPmbCaseRecord(c, registeredPmbSet))
      .map((c) => getCaseIsoDate(c))
      .filter((iso) => /^\d{4}-\d{2}-\d{2}$/.test(iso))
      .sort((a, b) => b.localeCompare(a));
    if (pmbDates.length > 0) {
      return {
        year: String(Number(pmbDates[0].slice(0, 4))),
        month: String(Number(pmbDates[0].slice(5, 7)) - 1),
      };
    }
    const now = new Date();
    return {
      year: String(now.getFullYear()),
      month: String(now.getMonth()),
    };
  }, [cases, registeredPmbSet]);

  // Filter khusus Export Template Upload SKDR Kemenkes (PMB)
  const [tplYear, setTplYear] = useState<string>(() => defaultTemplatePeriod.year);
  const [tplMonth, setTplMonth] = useState<string>(() => defaultTemplatePeriod.month);
  const [tplOnlyPmb, setTplOnlyPmb] = useState(true);
  const [tplFaskes, setTplFaskes] = useState('__all__');
  const [tplAutoCleanDesa, setTplAutoCleanDesa] = useState(true);

  // Filter untuk Export Excel BNBA
  const [selectedDisease, setSelectedDisease] = useState('__all__');
  const [selectedYear, setSelectedYear] = useState('__all__');
  const [selectedWeek, setSelectedWeek] = useState('__all__');
  const [selectedFaskes, setSelectedFaskes] = useState('__all__');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [autoCleanExport, setAutoCleanExport] = useState(true);

  // State untuk Rapikan Alamat
  const [auditFilter, setAuditFilter] = useState<'attention' | 'outside' | 'all'>('attention');
  const [groupTargets, setGroupTargets] = useState<Record<string, string>>({});
  const [expandedGroupKey, setExpandedGroupKey] = useState<string | null>(null);
  const [rowDrafts, setRowDrafts] = useState<
    Record<string, { kelurahan: string; rt: string; rw: string; alamat: string }>
  >({});

  // Hanya 5 desa resmi sebagai pilihan standar untuk kelompok yang sudah bernama
  const desaOptions = useMemo(() => [...OFFICIAL_DESA_NAMES], []);

  // Daftar desa luar wilayah yang sudah pernah tercatat (untuk dipilih ulang dengan 1 klik)
  const knownOutsideDesaNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of cases) {
      const raw = (c.kelurahan || '').trim();
      if (!raw || raw.toLowerCase() === 'luar wilayah') continue;
      if (classifyWilayah(raw) === 'Luar Wilayah') {
        const pretty = formatTitleCaseDesa(raw);
        const key = pretty.toLowerCase();
        if (!map.has(key)) map.set(key, pretty);
      }
    }
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
  }, [cases]);

  // Khusus untuk (Desa Belum Diisi): tambahkan daftar desa luar wilayah + opsi "Luar Wilayah"
  const blankDesaOptions = useMemo(
    () => [
      ...OFFICIAL_DESA_NAMES.map((name) => ({ value: name, label: name })),
      ...knownOutsideDesaNames.map((name) => ({
        value: name,
        label: `${name} (Luar Wilayah)`,
      })),
      { value: 'Luar Wilayah', label: 'Luar Wilayah (Desa tidak diketahui)' },
    ],
    [knownOutsideDesaNames],
  );

  const diseaseCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of cases) {
      const name = (c.kasus || 'Lainnya').trim();
      map.set(name, (map.get(name) || 0) + 1);
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [cases]);

  const yearOptions = useMemo(() => {
    const set = new Set<number>();
    for (const c of cases) if (c.tahun) set.add(c.tahun);
    return Array.from(set).sort((a, b) => b - a);
  }, [cases]);

  const weekOptions = useMemo(() => {
    const set = new Set<number>();
    for (const c of cases) {
      if (selectedYear !== '__all__' && String(c.tahun) !== selectedYear) continue;
      if (c.minggu) set.add(c.minggu);
    }
    return Array.from(set).sort((a, b) => b - a);
  }, [cases, selectedYear]);

  const faskesOptions = useMemo(() => {
    const set = new Set<string>();
    for (const c of cases) {
      const f = (c.namaFaskes || '').trim();
      if (f) set.add(f);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [cases]);

  const filteredExportCases = useMemo(() => {
    return cases
      .filter((c) => {
        if (selectedDisease !== '__all__' && (c.kasus || 'Lainnya').trim() !== selectedDisease) {
          return false;
        }
        if (selectedYear !== '__all__' && String(c.tahun) !== selectedYear) return false;
        if (selectedWeek !== '__all__' && String(c.minggu) !== selectedWeek) return false;
        if (selectedFaskes !== '__all__' && (c.namaFaskes || '').trim() !== selectedFaskes) {
          return false;
        }
        if (dateFrom || dateTo) {
          const iso = dmyToIsoDate(parseDateToDmy(c.tglPeriksa) || c.tglPeriksa);
          if (!iso) return false;
          if (dateFrom && iso < dateFrom) return false;
          if (dateTo && iso > dateTo) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const isoA = dmyToIsoDate(parseDateToDmy(a.tglPeriksa) || a.tglPeriksa) || '';
        const isoB = dmyToIsoDate(parseDateToDmy(b.tglPeriksa) || b.tglPeriksa) || '';
        return isoB.localeCompare(isoA) || (a.kasus || '').localeCompare(b.kasus || '');
      });
  }, [cases, selectedDisease, selectedYear, selectedWeek, selectedFaskes, dateFrom, dateTo]);

  const exportDesaCount = useMemo(() => {
    const set = new Set<string>();
    for (const c of filteredExportCases) {
      set.add(getResolvedDesaForExport(c, autoCleanExport));
    }
    return set.size;
  }, [filteredExportCases, autoCleanExport]);

  const audit = useMemo(() => buildAddressAuditGroups(cases), [cases]);

  const visibleGroups = useMemo(() => {
    if (auditFilter === 'all') return audit.groups;
    if (auditFilter === 'outside') return audit.groups.filter((g) => g.isOutsideArea);
    return audit.groups.filter((g) => g.needsAttention);
  }, [audit.groups, auditFilter]);

  const tplYearOptions = useMemo(() => {
    const nowY = new Date().getFullYear();
    const set = new Set<number>([nowY, nowY - 1]);
    for (const c of cases) {
      const iso = getCaseIsoDate(c);
      if (iso && /^\d{4}/.test(iso)) set.add(Number(iso.slice(0, 4)));
      else if (c.tahun) set.add(c.tahun);
    }
    return Array.from(set).sort((a, b) => b - a);
  }, [cases]);

  const tplFaskesOptions = useMemo(() => {
    const set = new Set<string>();
    for (const c of cases) {
      if (tplOnlyPmb && !isPmbCaseRecord(c, registeredPmbSet)) continue;
      const f = (c.namaFaskes || '').trim();
      if (f) set.add(f);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [cases, tplOnlyPmb, registeredPmbSet]);

  const filteredTemplateCases = useMemo(
    () =>
      filterCasesForSkdrTemplate({
        cases,
        year: tplYear === '__all__' ? 'all' : Number(tplYear),
        monthIndex0: tplMonth === '__all__' ? 'all' : Number(tplMonth),
        onlyPmb: tplOnlyPmb,
        faskesFilter: tplFaskes,
        registeredPmbNames: registeredPmbSet,
      }),
    [cases, tplYear, tplMonth, tplOnlyPmb, tplFaskes, registeredPmbSet],
  );

  const tplStats = useMemo(() => {
    let missingIcd = 0;
    let missingDesa = 0;
    const faskesSet = new Set<string>();
    for (const c of filteredTemplateCases) {
      const icd = (c.icdX || '').trim() || inferDefaultIcdX(c.kasus, c.diagnosa);
      if (!icd) missingIcd += 1;
      const desa = getResolvedDesaForExport(c, tplAutoCleanDesa);
      if (!desa || desa === 'Belum Diisi' || desa === 'Tidak Diketahui') missingDesa += 1;
      if ((c.namaFaskes || '').trim()) faskesSet.add((c.namaFaskes || '').trim());
    }
    return { missingIcd, missingDesa, faskesCount: faskesSet.size };
  }, [filteredTemplateCases, tplAutoCleanDesa]);

  function handleDownloadSkdrTemplate() {
    if (filteredTemplateCases.length === 0) {
      onNotify(
        `Tidak ada data ${tplOnlyPmb ? 'PMB ' : ''}pada periode yang dipilih untuk diunduh.`,
        'info',
      );
      return;
    }
    const res = downloadSkdrTemplateExcel({
      cases: filteredTemplateCases,
      year: tplYear === '__all__' ? 'all' : Number(tplYear),
      monthIndex0: tplMonth === '__all__' ? 'all' : Number(tplMonth),
      unitPelapor,
      onlyPmb: tplOnlyPmb,
      faskesLabel: tplFaskes,
      useAutoCleanDesa: tplAutoCleanDesa,
      pmbPicByName,
    });
    const extraWarn =
      res.missingIcdCount > 0
        ? ` Perhatian: ${res.missingIcdCount} baris belum punya kode ICD-X otomatis.`
        : '';
    onNotify(
      `File "${res.fileName}" berhasil diunduh (${res.rowCount} pasien, siap di-upload ke SKDR Kemenkes).${extraWarn}`,
      res.missingIcdCount > 0 ? 'info' : 'ok',
    );
  }

  function handleDownloadExcel() {
    if (filteredExportCases.length === 0) {
      onNotify('Tidak ada data yang cocok dengan filter untuk diunduh.', 'info');
      return;
    }
    const label = selectedDisease === '__all__' ? 'Semua_Penyakit' : selectedDisease;
    const fileName = downloadSkdrExcel({
      cases: filteredExportCases,
      selectedDiseaseLabel: label,
      useAutoCleanDesa: autoCleanExport,
      unitPelapor,
    });
    onNotify(
      `File Excel "${fileName}" berhasil diunduh (${filteredExportCases.length} kasus, 2 sheet: Data BNBA & Rekap per Desa).`,
      'ok',
    );
  }

  async function handleAutoFixAllVariants() {
    const patches: CaseAddressPatch[] = [];
    for (const g of audit.groups) {
      if (!g.isEmpty && !g.isOfficialExact && g.suggestedDesa) {
        for (const id of g.caseIds) {
          patches.push({ id, kelurahan: g.suggestedDesa });
        }
      }
    }
    if (patches.length === 0) {
      onNotify('Tidak ada ejaan desa yang bisa dirapikan otomatis.', 'info');
      return;
    }
    await onUpdateAddresses(
      patches,
      `${patches.length} data kasus berhasil diseragamkan ke nama Desa resmi.`,
    );
  }

  async function handleApplyGroupRename(group: VillageAuditGroup) {
    const target = (groupTargets[group.rawValue] ?? group.suggestedDesa ?? '').trim();
    if (!target) {
      onNotify('Pilih atau ketik nama Desa tujuan terlebih dahulu.', 'err');
      return;
    }
    const patches: CaseAddressPatch[] = group.caseIds.map((id) => ({
      id,
      kelurahan: target,
    }));
    const sourceLabel = group.isEmpty ? 'Desa kosong' : `"${group.rawValue}"`;
    await onUpdateAddresses(
      patches,
      `${patches.length} kasus dari ${sourceLabel} diperbarui menjadi "${target}".`,
    );
    setGroupTargets((prev) => {
      const next = { ...prev };
      delete next[group.rawValue];
      return next;
    });
  }

  function toggleExpandGroup(group: VillageAuditGroup) {
    const key = group.rawValue || '__empty__';
    if (expandedGroupKey === key) {
      setExpandedGroupKey(null);
      return;
    }
    setExpandedGroupKey(key);
    setRowDrafts((prev) => {
      const next = { ...prev };
      for (const c of group.cases) {
        if (!next[c.id]) {
          next[c.id] = {
            kelurahan: (c.kelurahan || '').trim() || inferDesaFromAlamat(c.alamat) || '',
            rt: c.rt || '',
            rw: c.rw || '',
            alamat: c.alamat || '',
          };
        }
      }
      return next;
    });
  }

  async function handleSaveSingleCase(c: SkdrCaseRecord) {
    const draft = rowDrafts[c.id];
    if (!draft) return;
    await onUpdateAddresses(
      [
        {
          id: c.id,
          kelurahan: draft.kelurahan,
          rt: draft.rt,
          rw: draft.rw,
          alamat: draft.alamat,
        },
      ],
      `Alamat pasien "${c.namaPasien || c.inisial}" diperbarui.`,
    );
  }

  async function handleSaveGroupInlineEdits(group: VillageAuditGroup) {
    const patches: CaseAddressPatch[] = [];
    for (const c of group.cases) {
      const draft = rowDrafts[c.id];
      if (!draft) continue;
      const changed =
        draft.kelurahan.trim() !== (c.kelurahan || '').trim() ||
        draft.rt.trim() !== (c.rt || '').trim() ||
        draft.rw.trim() !== (c.rw || '').trim() ||
        draft.alamat.trim() !== (c.alamat || '').trim();
      if (changed) {
        patches.push({
          id: c.id,
          kelurahan: draft.kelurahan,
          rt: draft.rt,
          rw: draft.rw,
          alamat: draft.alamat,
        });
      }
    }
    if (patches.length === 0) {
      onNotify('Belum ada perubahan alamat di daftar pasien ini.', 'info');
      return;
    }
    await onUpdateAddresses(
      patches,
      `${patches.length} data alamat pasien berhasil diperbarui.`,
    );
  }

  return (
    <div className="space-y-6">
      {/* KPI Ringkas Status Desa */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Total Kasus Tersimpan</div>
          <div className="mt-1 text-2xl font-bold font-mono text-slate-900">
            {audit.totalCases}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Dalam Wilayah (5 Desa)</div>
          <div className="mt-1 text-2xl font-bold font-mono text-[#047857]">
            {audit.standardCount}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Luar Wilayah (Nama Tetap)</div>
          <div className="mt-1 text-2xl font-bold font-mono text-[#0f4c5c]">
            {audit.outsideCount}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Perlu Dirapikan / Kosong</div>
          <div className="mt-1 text-2xl font-bold font-mono text-[#b45309]">
            {audit.variantCount + audit.emptyCount}
          </div>
        </div>
      </section>

      {/* BAGIAN 1: EXPORT TEMPLATE UPLOAD SKDR KEMENKES (KHUSUS PMB) */}
      <section className="bg-white border-2 border-[#0f4c5c]/25 rounded-lg p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-[#0f4c5c]" />
              <span>1. Export Excel Format Upload SKDR Kemenkes (Khusus PMB)</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
              Mengunduh file <strong>Template_SKDR_PMB</strong> persis format resmi Kemenkes
              (sheet <strong>Data Pasien</strong>, kolom <strong>A–BS</strong>, header baris 27,
              data mulai baris 29) lengkap dengan kode <strong>ICD-X 1</strong> otomatis agar siap
              di-upload lewat tombol <strong>Upload E-PUSK</strong> di web SKDR Kemenkes.
            </p>
          </div>
          <button
            type="button"
            onClick={handleDownloadSkdrTemplate}
            disabled={filteredTemplateCases.length === 0}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#0f4c5c] rounded-md hover:bg-[#0a3642] disabled:opacity-50 shrink-0"
          >
            <Download className="w-4 h-4" />
            <span>Download Template SKDR ({filteredTemplateCases.length})</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label
              htmlFor="tpl-month"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Bulan Kunjungan
            </label>
            <SearchSelect
              id="tpl-month"
              value={tplMonth}
              onValueChange={setTplMonth}
              options={[
                { value: '__all__', label: 'Semua Bulan' },
                ...MONTH_NAMES_ID.map((name, idx) => ({
                  value: String(idx),
                  label: name,
                })),
              ]}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
            />
          </div>

          <div>
            <label
              htmlFor="tpl-year"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Tahun
            </label>
            <SearchSelect
              id="tpl-year"
              value={tplYear}
              onValueChange={setTplYear}
              options={[
                { value: '__all__', label: 'Semua Tahun' },
                ...tplYearOptions.map((y) => ({ value: String(y), label: String(y) })),
              ]}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
            />
          </div>

          <div className="lg:col-span-2">
            <label
              htmlFor="tpl-faskes"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Pilih PMB / Faskes
            </label>
            <SearchSelect
              id="tpl-faskes"
              value={tplFaskes}
              onValueChange={setTplFaskes}
              searchPlaceholder="Cari nama PMB..."
              options={[
                {
                  value: '__all__',
                  label: tplOnlyPmb ? 'Semua PMB' : 'Semua Faskes & PMB',
                },
                ...tplFaskesOptions.map((f) => ({ value: f, label: f })),
              ]}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-700">
          <label className="inline-flex items-center gap-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={tplOnlyPmb}
              onChange={(e) => {
                setTplOnlyPmb(e.target.checked);
                setTplFaskes('__all__');
              }}
              className="w-4 h-4 accent-[#0f4c5c]"
            />
            <span>
              Hanya data <strong>PMB / Bidan Praktik Mandiri</strong>
            </span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={tplAutoCleanDesa}
              onChange={(e) => setTplAutoCleanDesa(e.target.checked)}
              className="w-4 h-4 accent-[#0f4c5c]"
            />
            <span>Rapikan ejaan kolom Desa otomatis</span>
          </label>
          <span className="text-slate-500">
            Terdeteksi: <strong>{filteredTemplateCases.length} pasien</strong> dari{' '}
            <strong>{tplStats.faskesCount} PMB/faskes</strong>
            {tplFaskes !== '__all__' && pmbPicByName?.[tplFaskes.trim().toLowerCase()] && (
              <>
                {' '}
                · PJ: <strong>{pmbPicByName[tplFaskes.trim().toLowerCase()]}</strong>
              </>
            )}
          </span>
        </div>

        {filteredTemplateCases.length === 0 ? (
          <div className="border border-slate-200 bg-slate-50 rounded-md px-4 py-3 text-xs text-slate-600">
            Belum ada data {tplOnlyPmb ? 'PMB ' : ''}pada{' '}
            <strong>
              {tplMonth === '__all__' ? 'Semua Bulan' : MONTH_NAMES_ID[Number(tplMonth)]}{' '}
              {tplYear === '__all__' ? '' : tplYear}
            </strong>
            . Coba pilih bulan atau tahun lain.
          </div>
        ) : (
          <div className="border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-3 py-2 bg-[#eef5f7] border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-[#0f4c5c]">
              <span>
                Pratinjau isi <strong>Data Pasien</strong> (mulai baris 29 ·{' '}
                {Math.min(8, filteredTemplateCases.length)} dari{' '}
                <strong>{filteredTemplateCases.length}</strong> baris)
              </span>
              {(tplStats.missingIcd > 0 || tplStats.missingDesa > 0) && (
                <span className="text-[#92400e] font-medium inline-flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  {tplStats.missingIcd > 0 && `${tplStats.missingIcd} tanpa ICD-X`}
                  {tplStats.missingIcd > 0 && tplStats.missingDesa > 0 && ' · '}
                  {tplStats.missingDesa > 0 && `${tplStats.missingDesa} tanpa Desa`}
                </span>
              )}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse min-w-[760px]">
                <thead className="bg-white text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-2 px-2.5 text-center w-10">No</th>
                    <th className="py-2 px-2.5 text-left">Tgl Kunjungan</th>
                    <th className="py-2 px-2.5 text-left">Nama Pasien</th>
                    <th className="py-2 px-2.5 text-center">JK · Th/Bl/Hr</th>
                    <th className="py-2 px-2.5 text-left">Kelurahan</th>
                    <th className="py-2 px-2.5 text-left">Poli / PMB</th>
                    <th className="py-2 px-2.5 text-center bg-[#eef5f7] text-[#0f4c5c]">
                      ICD-X 1
                    </th>
                    <th className="py-2 px-2.5 text-left bg-[#eef5f7]/60 text-[#0f4c5c]">
                      Diagnosa 1
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredTemplateCases.slice(0, 8).map((c, idx) => {
                    const icdResolved =
                      (c.icdX || '').trim() || inferDefaultIcdX(c.kasus, c.diagnosa);
                    const desaResolved = getResolvedDesaForExport(c, tplAutoCleanDesa);
                    return (
                      <tr key={c.id} className="hover:bg-slate-50">
                        <td className="py-1.5 px-2.5 text-center font-mono text-slate-500">
                          {idx + 1}
                        </td>
                        <td className="py-1.5 px-2.5 whitespace-nowrap font-mono text-slate-700">
                          {parseDateToDmy(c.tglPeriksa) || c.tglPeriksa}
                        </td>
                        <td className="py-1.5 px-2.5 font-medium text-slate-800">
                          {c.namaPasien || c.inisial}
                        </td>
                        <td className="py-1.5 px-2.5 text-center whitespace-nowrap font-mono text-slate-600">
                          {c.jenisKelamin || '-'} · {Number(c.umurTahun) || 0}/
                          {Number(c.umurBulan) || 0}/{Number(c.umurHari) || 0}
                        </td>
                        <td className="py-1.5 px-2.5 text-slate-700 whitespace-nowrap">
                          {desaResolved === 'Belum Diisi' || desaResolved === 'Tidak Diketahui' ? (
                            <span className="text-[#b45309]">(kosong)</span>
                          ) : (
                            desaResolved
                          )}
                        </td>
                        <td className="py-1.5 px-2.5 text-slate-600 whitespace-nowrap">
                          {c.namaFaskes || c.poli || 'PMB'}
                        </td>
                        <td className="py-1.5 px-2.5 text-center font-mono font-semibold bg-[#eef5f7]/50 text-[#0f4c5c]">
                          {icdResolved || <span className="text-[#b45309]">-</span>}
                        </td>
                        <td className="py-1.5 px-2.5 text-slate-800 bg-[#eef5f7]/30 whitespace-nowrap">
                          {c.diagnosa || c.kasus || '-'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="px-3 py-2 bg-slate-50 border-t border-slate-200 text-[11px] text-slate-500 leading-relaxed">
              <strong>Tips Upload:</strong> Di web SKDR Kemenkes buka{' '}
              <em>Form Individu Agregat → Upload E-PUSK</em>, pilih file ini, lalu jika ada
              tanggal lintas minggu di akhir/awal bulan jalankan tab{' '}
              <strong>Ganti Minggu</strong> di ekstensi Chrome.
            </div>
          </div>
        )}
      </section>

      {/* BAGIAN 2: DOWNLOAD EXCEL (.xlsx) LENGKAP BNBA */}
      <section className="bg-white border border-slate-200 rounded-lg p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-[#0f4c5c]" />
              <span>2. Download File Excel (.xlsx) Lengkap dengan BNBA</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
              Otomatis berisi 2 sheet: <strong>Data BNBA</strong> (dengan kolom{' '}
              <strong>Desa</strong> terpisah khusus untuk diolah di laporan lain) dan{' '}
              <strong>Rekap per Desa</strong>.
            </p>
          </div>
          <button
            type="button"
            onClick={handleDownloadExcel}
            disabled={filteredExportCases.length === 0}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#0f4c5c] rounded-md hover:bg-[#0a3642] disabled:opacity-50 shrink-0"
          >
            <Download className="w-4 h-4" />
            <span>Download Excel ({filteredExportCases.length})</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <div>
            <label
              htmlFor="exp-disease"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Pilih Penyakit
            </label>
            <SearchSelect
              id="exp-disease"
              value={selectedDisease}
              onValueChange={setSelectedDisease}
              searchPlaceholder="Ketik nama penyakit..."
              options={[
                { value: '__all__', label: `Semua Penyakit (${cases.length})` },
                ...diseaseCounts.map(([name, cnt]) => ({
                  value: name,
                  label: `${name} (${cnt})`,
                })),
              ]}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
            />
          </div>

          <div>
            <label
              htmlFor="exp-faskes"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Filter Faskes / PMB
            </label>
            <SearchSelect
              id="exp-faskes"
              value={selectedFaskes}
              onValueChange={setSelectedFaskes}
              searchPlaceholder="Cari faskes atau PMB..."
              options={[
                { value: '__all__', label: 'Semua Faskes & PMB' },
                ...faskesOptions.map((f) => ({ value: f, label: f })),
              ]}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label
                htmlFor="exp-year"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Tahun
              </label>
              <SearchSelect
                id="exp-year"
                value={selectedYear}
                onValueChange={(v) => {
                  setSelectedYear(v);
                  setSelectedWeek('__all__');
                }}
                options={[
                  { value: '__all__', label: 'Semua' },
                  ...yearOptions.map((y) => ({ value: String(y), label: String(y) })),
                ]}
                className="w-full px-2.5 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
              />
            </div>
            <div>
              <label
                htmlFor="exp-week"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Minggu Epi
              </label>
              <SearchSelect
                id="exp-week"
                value={selectedWeek}
                onValueChange={setSelectedWeek}
                options={[
                  { value: '__all__', label: 'Semua' },
                  ...weekOptions.map((w) => ({ value: String(w), label: `W${w}` })),
                ]}
                className="w-full px-2.5 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="exp-from"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Dari Tanggal (opsional)
            </label>
            <input
              id="exp-from"
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
            />
          </div>

          <div>
            <label
              htmlFor="exp-to"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Sampai Tanggal (opsional)
            </label>
            <input
              id="exp-to"
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
            />
          </div>

          <div className="flex items-end pb-1">
            <label className="inline-flex items-start gap-2 text-xs text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={autoCleanExport}
                onChange={(e) => setAutoCleanExport(e.target.checked)}
                className="w-4 h-4 mt-0.5 accent-[#0f4c5c] shrink-0"
              />
              <span>
                Otomatis rapikan ejaan kolom <strong>Desa</strong> saat unduh (mis.{' '}
                <em>Bojong Malang → Bojongmalang</em>)
              </span>
            </label>
          </div>
        </div>

        {/* Preview singkat 8 baris pertama */}
        {filteredExportCases.length > 0 && (
          <div className="border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
              <span>
                Pratinjau isi Excel ({Math.min(8, filteredExportCases.length)} dari{' '}
                <strong>{filteredExportCases.length}</strong> baris · <strong>{exportDesaCount}</strong>{' '}
                desa)
              </span>
              {(dateFrom || dateTo || selectedDisease !== '__all__' || selectedYear !== '__all__' || selectedWeek !== '__all__' || selectedFaskes !== '__all__') && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedDisease('__all__');
                    setSelectedYear('__all__');
                    setSelectedWeek('__all__');
                    setSelectedFaskes('__all__');
                    setDateFrom('');
                    setDateTo('');
                  }}
                  className="text-[#0f4c5c] font-medium hover:underline"
                >
                  Reset Filter
                </button>
              )}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse min-w-[760px]">
                <thead className="bg-white text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-2 px-2.5 text-left">Tgl</th>
                    <th className="py-2 px-2.5 text-left">Penyakit</th>
                    <th className="py-2 px-2.5 text-left">Nama Pasien</th>
                    <th className="py-2 px-2.5 text-center">JK / Usia</th>
                    <th className="py-2 px-2.5 text-left bg-[#eef5f7] text-[#0f4c5c]">
                      Desa (Kolom Khusus)
                    </th>
                    <th className="py-2 px-2.5 text-left bg-[#eef5f7]/60 text-[#0f4c5c]">
                      Wilayah
                    </th>
                    <th className="py-2 px-2.5 text-center">RT/RW</th>
                    <th className="py-2 px-2.5 text-left">Alamat Lengkap</th>
                    <th className="py-2 px-2.5 text-left">Faskes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredExportCases.slice(0, 8).map((c) => {
                    const resolvedDesa = getResolvedDesaForExport(c, autoCleanExport);
                    const wilayah = classifyWilayah(resolvedDesa);
                    const wasCleaned =
                      autoCleanExport &&
                      c.kelurahan.trim() !== '' &&
                      resolvedDesa !== c.kelurahan.trim();
                    return (
                      <tr key={c.id} className="hover:bg-slate-50">
                        <td className="py-1.5 px-2.5 whitespace-nowrap tabular-nums text-slate-600">
                          {c.tglPeriksa}
                        </td>
                        <td className="py-1.5 px-2.5 font-medium text-slate-800">{c.kasus}</td>
                        <td className="py-1.5 px-2.5 text-slate-800">
                          {c.namaPasien || c.inisial}
                        </td>
                        <td className="py-1.5 px-2.5 text-center whitespace-nowrap text-slate-600">
                          {c.jenisKelamin || '-'} · {c.umurTahun || 0}t
                        </td>
                        <td className="py-1.5 px-2.5 bg-[#eef5f7]/50 font-semibold text-[#0f4c5c] whitespace-nowrap">
                          {resolvedDesa}
                          {wasCleaned && (
                            <span className="ml-1 text-[10px] font-normal text-[#047857]">
                              (dirapikan)
                            </span>
                          )}
                        </td>
                        <td className="py-1.5 px-2.5 whitespace-nowrap">
                          <span
                            className={`px-1.5 py-0.5 text-[10px] font-medium rounded ${
                              wilayah === 'Dalam Wilayah'
                                ? 'bg-[#ecfdf5] text-[#047857]'
                                : wilayah === 'Luar Wilayah'
                                  ? 'bg-slate-100 text-slate-600'
                                  : 'bg-[#fef2f2] text-[#b91c1c]'
                            }`}
                          >
                            {wilayah}
                          </span>
                        </td>
                        <td className="py-1.5 px-2.5 text-center font-mono text-slate-600">
                          {c.rt || '-'}/{c.rw || '-'}
                        </td>
                        <td className="py-1.5 px-2.5 text-slate-600 max-w-[220px] truncate">
                          {c.alamat || '-'}
                        </td>
                        <td className="py-1.5 px-2.5 text-slate-500 whitespace-nowrap">
                          {c.namaFaskes || '-'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* BAGIAN 3: RAPIKAN & CROSCEK ALAMAT / DESA */}
      <section className="bg-white border border-slate-200 rounded-lg p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <MapPin className="w-4 h-4 text-[#0f4c5c]" />
              <span>3. Croscek &amp; Rapikan Nama Desa / Alamat</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
              Seragamkan penulisan berbeda dari ePus/SKDR (contoh:{' '}
              <strong>&ldquo;Bojong Malang&rdquo;</strong>,{' '}
              <strong>&ldquo;Ds. Bojongmalang&rdquo;</strong> →{' '}
              <strong>&ldquo;Bojongmalang&rdquo;</strong>) agar pengelompokan laporan selalu akurat.
            </p>
          </div>
          <div className="flex flex-wrap gap-1 bg-slate-100 p-1 rounded-md w-fit shrink-0">
            <button
              type="button"
              onClick={() => setAuditFilter('attention')}
              className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors ${
                auditFilter === 'attention'
                  ? 'bg-white text-[#0f4c5c] shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Perlu Dirapikan ({audit.groups.filter((g) => g.needsAttention).length})
            </button>
            <button
              type="button"
              onClick={() => setAuditFilter('outside')}
              className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors ${
                auditFilter === 'outside'
                  ? 'bg-white text-[#0f4c5c] shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Luar Wilayah ({audit.groups.filter((g) => g.isOutsideArea).length})
            </button>
            <button
              type="button"
              onClick={() => setAuditFilter('all')}
              className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors ${
                auditFilter === 'all'
                  ? 'bg-white text-[#0f4c5c] shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Semua ({audit.groups.length})
            </button>
          </div>
        </div>

        {/* Info singkat khusus tab Luar Wilayah */}
        {auditFilter === 'outside' && (
          <div className="bg-[#eef5f7] border border-[#cbdce1] rounded-lg px-4 py-3 text-xs text-[#0f4c5c] leading-relaxed">
            <strong>Nama desa luar wilayah tetap aman &amp; tidak perlu diubah:</strong> misalnya{' '}
            <strong>Cidolog</strong>, <strong>Situbatu</strong>, atau <strong>Banjar</strong> akan
            tetap tertulis sesuai nama aslinya di kolom <strong>Desa</strong>, dan di file Excel
            otomatis ditandai <strong>Wilayah = Luar Wilayah</strong>. Ubah hanya bila ada salah
            ketik atau ternyata pasiennya warga dalam wilayah Cimaragas.
          </div>
        )}

        {/* Tombol 1-klik Rapikan Semua Ejaan Otomatis */}
        {auditFilter !== 'outside' && audit.autoFixableCount > 0 && (
          <div className="bg-[#fffbeb] border border-[#fde68a] rounded-lg px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-start gap-2.5 text-xs text-[#92400e]">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Terdeteksi <strong>{audit.autoFixableCount} kasus</strong> dengan ejaan desa berbeda
                yang cocok otomatis dengan 5 desa resmi Cimaragas (mis. spasi / huruf besar /
                prefiks &ldquo;Ds.&rdquo;).
              </span>
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleAutoFixAllVariants()}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#b45309] rounded-md hover:bg-[#92400e] disabled:opacity-60 shrink-0"
            >
              {saving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>Rapikan Semua Otomatis ({audit.autoFixableCount})</span>
            </button>
          </div>
        )}

        {visibleGroups.length === 0 ? (
          <div className="border border-[#bbf7d0] bg-[#f0fdf4] rounded-lg p-6 text-center text-sm text-[#15803d] flex flex-col items-center gap-1.5">
            <Check className="w-5 h-5" />
            <span className="font-semibold">
              {auditFilter === 'outside'
                ? 'Belum ada data desa luar wilayah.'
                : 'Semua nama desa dalam wilayah sudah rapi & tidak ada yang kosong!'}
            </span>
            {auditFilter === 'attention' && audit.outsideCount > 0 && (
              <span className="text-xs text-[#166534]">
                Terdapat {audit.outsideCount} kasus luar wilayah di tab{' '}
                <strong>Luar Wilayah</strong> (nama desanya tetap dipertahankan apa adanya).
              </span>
            )}
          </div>
        ) : (
          <div className="space-y-2.5">
            {visibleGroups.map((group) => {
              const key = group.rawValue || '__empty__';
              const isExpanded = expandedGroupKey === key;
              const targetVal = groupTargets[group.rawValue] ?? group.suggestedDesa ?? '';
              const titleCased = group.isOutsideArea ? formatTitleCaseDesa(group.rawValue) : '';
              const canFormatCase =
                group.isOutsideArea && Boolean(titleCased) && titleCased !== group.rawValue;

              return (
                <div
                  key={key}
                  className={`border rounded-lg overflow-hidden ${
                    group.isOfficialExact
                      ? 'border-slate-200 bg-white'
                      : group.isOutsideArea
                        ? 'border-slate-200 bg-slate-50/50'
                        : group.isEmpty
                          ? 'border-[#fecaca] bg-[#fef2f2]/30'
                          : 'border-[#fde68a] bg-[#fffbeb]/40'
                  }`}
                >
                  <div className="p-3.5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`text-sm font-bold ${
                            group.isEmpty ? 'text-[#b91c1c]' : 'text-slate-900'
                          }`}
                        >
                          {group.isEmpty ? '(Desa Belum Diisi)' : group.rawValue}
                        </span>
                        <span className="px-2 py-0.5 text-[11px] font-mono font-semibold bg-white border border-slate-200 text-slate-700 rounded">
                          {group.count} kasus
                        </span>
                        {group.isOfficialExact ? (
                          <span className="px-2 py-0.5 text-[11px] font-medium bg-[#ecfdf5] text-[#047857] border border-[#a7f3d0] rounded">
                            Dalam Wilayah (Resmi)
                          </span>
                        ) : group.isOutsideArea ? (
                          <span className="px-2 py-0.5 text-[11px] font-medium bg-[#eef5f7] text-[#0f4c5c] border border-[#cbdce1] rounded">
                            Luar Wilayah · Nama Tetap
                          </span>
                        ) : group.suggestedDesa ? (
                          <span className="px-2 py-0.5 text-[11px] font-medium bg-[#fffbeb] text-[#92400e] border border-[#fde68a] rounded">
                            Saran: {group.suggestedDesa}
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 text-[11px] font-medium bg-white text-[#b91c1c] border border-[#fecaca] rounded">
                            Pilih desa
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {canFormatCase && (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() =>
                            void onUpdateAddresses(
                              group.caseIds.map((id) => ({ id, kelurahan: titleCased })),
                              `${group.count} kasus "${group.rawValue}" dirapikan hurufnya menjadi "${titleCased}".`,
                            )
                          }
                          className="px-2.5 py-1.5 text-xs font-medium text-[#0f4c5c] bg-white border border-[#cbdce1] rounded-md hover:bg-[#eef5f7] disabled:opacity-50"
                        >
                          Rapikan Huruf → {titleCased}
                        </button>
                      )}
                      {!group.isOfficialExact && (
                        <>
                          <div className="w-52">
                            <SearchSelect
                              value={targetVal}
                              allowCustom
                              placeholder={
                                group.isOutsideArea
                                  ? 'Koreksi jika salah ketik...'
                                  : group.isEmpty
                                    ? 'Pilih / ketik desa...'
                                    : 'Ubah ke Desa...'
                              }
                              searchPlaceholder={
                                group.isEmpty
                                  ? 'Pilih atau ketik desa (mis. Situbatu)...'
                                  : 'Pilih desa resmi / ketik lain...'
                              }
                              options={group.isEmpty ? blankDesaOptions : desaOptions}
                              onValueChange={(v) =>
                                setGroupTargets((prev) => ({ ...prev, [group.rawValue]: v }))
                              }
                              className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                            />
                          </div>
                          <button
                            type="button"
                            disabled={saving || !targetVal.trim()}
                            onClick={() => void handleApplyGroupRename(group)}
                            className="px-3 py-1.5 text-xs font-semibold text-white bg-[#0f4c5c] rounded-md hover:bg-[#0a3642] disabled:opacity-50"
                          >
                            Ubah Semua
                          </button>
                        </>
                      )}

                      <button
                        type="button"
                        onClick={() => toggleExpandGroup(group)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                      >
                        {isExpanded ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )}
                        <span>{isExpanded ? 'Tutup' : 'Lihat Pasien'}</span>
                      </button>
                    </div>
                  </div>

                  {/* Daftar pasien di dalam kelompok untuk koreksi satu per satu */}
                  {isExpanded && (
                    <div className="border-t border-slate-200 bg-white p-3 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs text-slate-600">
                          Koreksi per pasien (menampilkan maksimal 30 baris teratas):
                        </span>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void handleSaveGroupInlineEdits(group)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#0f4c5c] rounded-md hover:bg-[#0a3642] disabled:opacity-60"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Simpan Semua Perubahan Baris</span>
                        </button>
                      </div>

                      {group.isEmpty && (
                        <div className="bg-[#eef5f7] border border-[#cbdce1] rounded-md px-3 py-2 text-[11px] text-[#0f4c5c] leading-relaxed">
                          <strong>Jika pasien luar wilayah:</strong> pilih nama desa luar yang sudah
                          tercatat, <strong>ketik nama desanya sendiri</strong> di kotak pencarian
                          dropdown (mis. <em>Bojongmengger</em>, <em>Hegarmanah</em>,{' '}
                          <em>Situbatu</em>) lalu klik <strong>Gunakan “…”</strong>, atau pilih{' '}
                          <strong>Luar Wilayah (Desa tidak diketahui)</strong> bila tidak ada info
                          desa.
                        </div>
                      )}

                      <div className="overflow-x-auto border border-slate-200 rounded-md">
                        <table className="w-full text-xs border-collapse min-w-[780px]">
                          <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                            <tr>
                              <th className="py-2 px-2 text-left">Tgl / Penyakit</th>
                              <th className="py-2 px-2 text-left">Pasien / Faskes</th>
                              <th className="py-2 px-2 text-left w-44">Desa</th>
                              <th className="py-2 px-1 text-center w-14">RT</th>
                              <th className="py-2 px-1 text-center w-14">RW</th>
                              <th className="py-2 px-2 text-left min-w-[210px]">Alamat Lengkap</th>
                              <th className="py-2 px-2 text-center w-20">Aksi</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {group.cases.slice(0, 30).map((c) => {
                              const draft = rowDrafts[c.id] || {
                                kelurahan: c.kelurahan || '',
                                rt: c.rt || '',
                                rw: c.rw || '',
                                alamat: c.alamat || '',
                              };
                              return (
                                <tr key={c.id}>
                                  <td className="py-1.5 px-2 whitespace-nowrap">
                                    <div className="font-mono text-slate-500">{c.tglPeriksa}</div>
                                    <div className="font-medium text-slate-800">{c.kasus}</div>
                                  </td>
                                  <td className="py-1.5 px-2">
                                    <div className="font-medium text-slate-800">
                                      {c.namaPasien || c.inisial}
                                    </div>
                                    <div className="text-[11px] text-slate-500">
                                      {c.namaFaskes || '-'}
                                    </div>
                                  </td>
                                  <td className="py-1.5 px-2">
                                    <SearchSelect
                                      value={draft.kelurahan}
                                      allowCustom
                                      placeholder={
                                        group.isEmpty ? 'Pilih / ketik desa...' : 'Pilih desa...'
                                      }
                                      searchPlaceholder={
                                        group.isEmpty
                                          ? 'Pilih atau ketik desa luar wilayah...'
                                          : 'Pilih desa resmi / ketik lain...'
                                      }
                                      options={group.isEmpty ? blankDesaOptions : desaOptions}
                                      onValueChange={(v) =>
                                        setRowDrafts((prev) => ({
                                          ...prev,
                                          [c.id]: { ...draft, kelurahan: v },
                                        }))
                                      }
                                      className="w-full px-2 py-1 text-xs bg-white border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                                    />
                                  </td>
                                  <td className="py-1.5 px-1">
                                    <input
                                      type="text"
                                      value={draft.rt}
                                      onChange={(e) =>
                                        setRowDrafts((prev) => ({
                                          ...prev,
                                          [c.id]: { ...draft, rt: e.target.value },
                                        }))
                                      }
                                      className="w-full px-1.5 py-1 text-xs font-mono text-center border border-slate-300 rounded"
                                    />
                                  </td>
                                  <td className="py-1.5 px-1">
                                    <input
                                      type="text"
                                      value={draft.rw}
                                      onChange={(e) =>
                                        setRowDrafts((prev) => ({
                                          ...prev,
                                          [c.id]: { ...draft, rw: e.target.value },
                                        }))
                                      }
                                      className="w-full px-1.5 py-1 text-xs font-mono text-center border border-slate-300 rounded"
                                    />
                                  </td>
                                  <td className="py-1.5 px-2">
                                    <input
                                      type="text"
                                      value={draft.alamat}
                                      onChange={(e) =>
                                        setRowDrafts((prev) => ({
                                          ...prev,
                                          [c.id]: { ...draft, alamat: e.target.value },
                                        }))
                                      }
                                      className="w-full px-2 py-1 text-xs border border-slate-300 rounded"
                                    />
                                  </td>
                                  <td className="py-1.5 px-2 text-center">
                                    <button
                                      type="button"
                                      disabled={saving}
                                      onClick={() => void handleSaveSingleCase(c)}
                                      className="px-2.5 py-1 text-[11px] font-semibold text-[#0f4c5c] bg-[#eef5f7] border border-[#cbdce1] rounded hover:bg-[#dcecef] disabled:opacity-50"
                                    >
                                      Simpan
                                    </button>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                      {group.cases.length > 30 && (
                        <p className="text-[11px] text-slate-500">
                          Menampilkan 30 dari {group.cases.length} pasien. Gunakan tombol{' '}
                          <strong>Ubah Semua</strong> di atas untuk menyeragamkan seluruh kelompok
                          sekaligus.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
