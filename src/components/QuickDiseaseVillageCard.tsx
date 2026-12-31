import { ArrowRight, MapPin } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { SkdrCaseRecord } from '../types';
import {
  classifyWilayah,
  formatTitleCaseDesa,
  OFFICIAL_DESA_NAMES,
  suggestCanonicalDesa,
} from '../utils/addressNormalizer';
import { dmyToIsoDate, parseDateToDmy } from '../utils/fileParser';
import { getEpiWeekFromDmy, getEpiWeekFromYearWeek, getEpiWeekSunSat } from '../utils/w2Report';
import { CopyButton } from './CopyButton';
import { SearchSelect } from './SearchSelect';

interface QuickDiseaseVillageCardProps {
  cases: SkdrCaseRecord[];
  onGoToDataExport?: () => void;
}

type PeriodFilter = 'all' | 'week' | 'month' | 'year';

const PERIOD_LABELS: Record<PeriodFilter, string> = {
  all: 'Semua Data Tersimpan',
  week: 'Minggu Epi Aktif',
  month: 'Bulan Ini',
  year: 'Tahun Ini',
};

export function QuickDiseaseVillageCard({
  cases,
  onGoToDataExport,
}: QuickDiseaseVillageCardProps) {
  const [selectedDisease, setSelectedDisease] = useState('__all__');
  const [period, setPeriod] = useState<PeriodFilter>('all');

  const now = useMemo(() => new Date(), []);
  const activeWeek = useMemo(() => getEpiWeekSunSat(now), [now]);
  const currentMonthPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const currentYear = now.getFullYear();

  const periodCases = useMemo(() => {
    return cases.filter((c) => {
      if (period === 'all') return true;
      if (period === 'week') {
        const wk = getEpiWeekFromDmy(c.tglPeriksa) || getEpiWeekFromYearWeek(c.tahun, c.minggu);
        return wk.key === activeWeek.key;
      }
      if (period === 'month') {
        const iso = dmyToIsoDate(parseDateToDmy(c.tglPeriksa) || c.tglPeriksa);
        return Boolean(iso && iso.startsWith(currentMonthPrefix));
      }
      return c.tahun === currentYear;
    });
  }, [cases, period, activeWeek.key, currentMonthPrefix, currentYear]);

  const diseaseOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of periodCases) {
      const k = (c.kasus || 'Lainnya').trim();
      counts.set(k, (counts.get(k) || 0) + 1);
    }
    const sorted = Array.from(counts.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    return [
      { value: '__all__', label: `Semua Penyakit (${periodCases.length})` },
      ...sorted.map(([name, cnt]) => ({ value: name, label: `${name} (${cnt})` })),
    ];
  }, [periodCases]);

  const effectiveDisease = useMemo(() => {
    if (selectedDisease === '__all__') return '__all__';
    return diseaseOptions.some((o) => o.value === selectedDisease) ? selectedDisease : '__all__';
  }, [selectedDisease, diseaseOptions]);

  const breakdown = useMemo(() => {
    const matching =
      effectiveDisease === '__all__'
        ? periodCases
        : periodCases.filter((c) => (c.kasus || 'Lainnya').trim() === effectiveDisease);

    const officialMap = new Map<string, number>(OFFICIAL_DESA_NAMES.map((d) => [d, 0]));
    const outsideMap = new Map<string, number>();
    let unknownCount = 0;

    for (const c of matching) {
      const raw = (c.kelurahan || '').trim();
      const canonical = raw ? suggestCanonicalDesa(raw) : null;
      if (canonical && officialMap.has(canonical)) {
        officialMap.set(canonical, (officialMap.get(canonical) || 0) + 1);
      } else if (classifyWilayah(raw) === 'Luar Wilayah') {
        const pretty = formatTitleCaseDesa(raw);
        outsideMap.set(pretty, (outsideMap.get(pretty) || 0) + 1);
      } else {
        unknownCount += 1;
      }
    }

    const officialRows = OFFICIAL_DESA_NAMES.map((desa) => ({
      desa,
      count: officialMap.get(desa) || 0,
    }));
    const insideTotal = officialRows.reduce((s, r) => s + r.count, 0);
    const outsideRows = Array.from(outsideMap.entries())
      .map(([desa, count]) => ({ desa, count }))
      .sort((a, b) => b.count - a.count || a.desa.localeCompare(b.desa));
    const outsideTotal = outsideRows.reduce((s, r) => s + r.count, 0);
    const maxCount = Math.max(1, ...officialRows.map((r) => r.count), ...outsideRows.map((r) => r.count));

    return {
      total: matching.length,
      insideTotal,
      outsideTotal,
      unknownCount,
      officialRows,
      outsideRows,
      maxCount,
    };
  }, [periodCases, effectiveDisease]);

  const waSummaryText = useMemo(() => {
    const diseaseTitle = effectiveDisease === '__all__' ? 'Semua Penyakit SKDR' : effectiveDisease;
    const periodText =
      period === 'week'
        ? `Minggu ${activeWeek.minggu}/${activeWeek.tahun} (${activeWeek.startDmy} s.d. ${activeWeek.endDmy})`
        : PERIOD_LABELS[period];

    const lines = [
      `*Sebaran ${diseaseTitle} per Desa*`,
      `UPTD Puskesmas Cimaragas · ${periodText}`,
      '',
      '*Dalam Wilayah (5 Desa):*',
      ...breakdown.officialRows.map((r) => `• ${r.desa}: ${r.count} kasus`),
      `Subtotal Dalam Wilayah: ${breakdown.insideTotal} kasus`,
    ];
    if (breakdown.outsideRows.length > 0) {
      lines.push('', '*Luar Wilayah:*');
      for (const r of breakdown.outsideRows.slice(0, 10)) {
        lines.push(`• ${r.desa}: ${r.count} kasus`);
      }
      if (breakdown.outsideRows.length > 10) {
        lines.push(`• (+${breakdown.outsideRows.length - 10} desa luar wilayah lainnya)`);
      }
      lines.push(`Subtotal Luar Wilayah: ${breakdown.outsideTotal} kasus`);
    }
    if (breakdown.unknownCount > 0) {
      lines.push(`• Desa belum diisi: ${breakdown.unknownCount} kasus`);
    }
    lines.push('', `*Total Keseluruhan: ${breakdown.total} kasus*`);
    return lines.join('\n');
  }, [effectiveDisease, period, activeWeek, breakdown]);

  return (
    <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <MapPin className="w-4 h-4 text-[#0f4c5c]" />
            <span>Cek Cepat Sebaran Penyakit per Desa</span>
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Pilih penyakit (mis. DBD, Diare, ISPA) untuk langsung menjawab permintaan data per desa via WA/rapat.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex bg-slate-100 p-0.5 rounded-md text-[11px]">
            {(
              [
                ['all', 'Semua'],
                ['week', `W${String(activeWeek.minggu).padStart(2, '0')}`],
                ['month', 'Bulan Ini'],
                ['year', `${currentYear}`],
              ] as Array<[PeriodFilter, string]>
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setPeriod(val)}
                className={`px-2.5 py-1 rounded font-semibold transition-colors ${
                  period === val
                    ? 'bg-white text-[#0f4c5c] shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="w-56">
            <SearchSelect
              value={effectiveDisease}
              onValueChange={setSelectedDisease}
              searchPlaceholder="Ketik penyakit (mis. Dengue)..."
              options={diseaseOptions}
              className="w-full px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
            />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* 5 Desa Resmi Cimaragas */}
        <div className="lg:col-span-7 border border-slate-200 rounded-lg p-3.5 space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-800">Dalam Wilayah (5 Desa Resmi)</span>
            <span className="font-mono font-bold text-[#0f4c5c] tabular-nums">
              {breakdown.insideTotal} kasus
            </span>
          </div>
          <div className="space-y-2">
            {breakdown.officialRows.map((row) => {
              const pct = Math.round((row.count / breakdown.maxCount) * 100);
              return (
                <div key={row.desa} className="grid grid-cols-12 items-center gap-2 text-xs">
                  <span className="col-span-4 sm:col-span-3 font-medium text-slate-700 truncate">
                    {row.desa}
                  </span>
                  <div className="col-span-6 sm:col-span-7 h-2.5 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#0f4c5c] rounded-full transition-all"
                      style={{ width: `${row.count > 0 ? Math.max(4, pct) : 0}%` }}
                    />
                  </div>
                  <span
                    className={`col-span-2 text-right font-mono tabular-nums ${
                      row.count > 0 ? 'font-bold text-slate-900' : 'text-slate-400'
                    }`}
                  >
                    {row.count}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Luar Wilayah + Total + Tombol WA */}
        <div className="lg:col-span-5 border border-slate-200 rounded-lg p-3.5 flex flex-col justify-between gap-3 bg-slate-50/60">
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-800">Luar Wilayah</span>
              <span className="font-mono font-bold text-slate-700 tabular-nums">
                {breakdown.outsideTotal} kasus
              </span>
            </div>
            {breakdown.outsideRows.length === 0 ? (
              <p className="text-[11px] text-slate-400">Tidak ada kasus luar wilayah pada pilihan ini.</p>
            ) : (
              <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                {breakdown.outsideRows.map((row) => (
                  <span
                    key={row.desa}
                    className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] bg-white border border-slate-200 rounded text-slate-700"
                  >
                    <span>{row.desa}</span>
                    <strong className="font-mono text-[#0f4c5c]">{row.count}</strong>
                  </span>
                ))}
              </div>
            )}
            {breakdown.unknownCount > 0 && (
              <div className="text-[11px] text-[#b45309]">
                Desa belum diisi: <strong className="font-mono">{breakdown.unknownCount}</strong> kasus
              </div>
            )}
          </div>

          <div className="pt-2.5 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-[10px] uppercase tracking-wide text-slate-500">Total Kasus</div>
              <div className="text-lg font-bold font-mono text-slate-900 leading-tight tabular-nums">
                {breakdown.total}
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <CopyButton text={waSummaryText} label="Salin untuk WA" />
              {onGoToDataExport && (
                <button
                  type="button"
                  onClick={onGoToDataExport}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#0f4c5c] bg-white border border-[#cbdce1] rounded-md hover:bg-[#eef5f7]"
                >
                  <span>Excel</span>
                  <ArrowRight className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
