import {
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileSpreadsheet,
  List,
  Search,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type { SkdrCaseRecord, W2ReportDoc } from '../types';
import { dmyToIsoDate, pad2, parseDateToDmy } from '../utils/fileParser';
import {
  getEpiWeekFromDmy,
  getEpiWeekSunSat,
  getWeeksInEpiYear,
  type EpiWeekInfo,
} from '../utils/w2Report';
import type { DetectedAlertItem } from './AlertVerificationView';

interface EpiCalendarViewProps {
  cases: SkdrCaseRecord[];
  w2Reports: W2ReportDoc[];
  detectedAlerts: DetectedAlertItem[];
  onGoToW2: () => void;
  onGoToDataExport: () => void;
}

const BULAN_PENUH = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const BULAN_SINGKAT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

const HARI_PENUH = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const HARI_SINGKAT = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

function toIsoLocal(dt: Date): string {
  return `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}`;
}

function formatIndoDate(dt: Date): string {
  return `${HARI_PENUH[dt.getDay()]}, ${dt.getDate()} ${BULAN_PENUH[dt.getMonth()]} ${dt.getFullYear()}`;
}

function formatShortRange(week: EpiWeekInfo): string {
  const [sd, sm, sy] = week.startDmy.split('-').map(Number);
  const [ed, em, ey] = week.endDmy.split('-').map(Number);
  if (sy === ey && sm === em) {
    return `${sd}–${ed} ${BULAN_SINGKAT[sm - 1]} ${sy}`;
  }
  if (sy === ey) {
    return `${sd} ${BULAN_SINGKAT[sm - 1]} – ${ed} ${BULAN_SINGKAT[em - 1]} ${sy}`;
  }
  return `${sd} ${BULAN_SINGKAT[sm - 1]} ${sy} – ${ed} ${BULAN_SINGKAT[em - 1]} ${ey}`;
}

function getMainMonthLabel(week: EpiWeekInfo): string {
  const [sd, sm, sy] = week.startDmy.split('-').map(Number);
  // Hari Rabu adalah hari ke-3 dari Minggu dan menjadi patokan bulan utama minggu epi
  const mid = new Date(sy, sm - 1, sd + 3);
  return BULAN_PENUH[mid.getMonth()];
}

function buildMonthGridWeeks(year: number, monthIdx: number): Array<{
  epi: EpiWeekInfo;
  days: Array<{ date: Date; iso: string; inMonth: boolean; isToday: boolean }>;
}> {
  const todayIso = toIsoLocal(new Date());
  const firstDay = new Date(year, monthIdx, 1);
  const lastDay = new Date(year, monthIdx + 1, 0);

  const gridStart = new Date(firstDay);
  gridStart.setDate(firstDay.getDate() - firstDay.getDay());

  const gridEnd = new Date(lastDay);
  gridEnd.setDate(lastDay.getDate() + (6 - lastDay.getDay()));

  const rows: Array<{
    epi: EpiWeekInfo;
    days: Array<{ date: Date; iso: string; inMonth: boolean; isToday: boolean }>;
  }> = [];

  const cursor = new Date(gridStart);
  while (cursor <= gridEnd) {
    const epi = getEpiWeekSunSat(cursor);
    const days: Array<{ date: Date; iso: string; inMonth: boolean; isToday: boolean }> = [];
    for (let i = 0; i < 7; i += 1) {
      const d = new Date(cursor);
      const iso = toIsoLocal(d);
      days.push({
        date: d,
        iso,
        inMonth: d.getMonth() === monthIdx,
        isToday: iso === todayIso,
      });
      cursor.setDate(cursor.getDate() + 1);
    }
    rows.push({ epi, days });
  }
  return rows;
}

export function EpiCalendarView({
  cases,
  w2Reports,
  detectedAlerts,
  onGoToW2,
  onGoToDataExport,
}: EpiCalendarViewProps) {
  const today = useMemo(() => new Date(), []);
  const todayIso = useMemo(() => toIsoLocal(today), [today]);
  const activeWeek = useMemo(() => getEpiWeekSunSat(today), [today]);

  const [viewMode, setViewMode] = useState<'monthly' | 'yearly'>('monthly');
  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth());
  const [selectedWeekKey, setSelectedWeekKey] = useState(activeWeek.key);
  const [yearlyFilter, setYearlyFilter] = useState<'all' | 'has_cases'>('all');
  const [lookupDateIso, setLookupDateIso] = useState(todayIso);

  const dayOfWeekNum = today.getDay() + 1; // 1 = Minggu .. 7 = Sabtu
  const daysLeftToSaturday = 6 - today.getDay();

  // Agregat kasus per tanggal & per minggu epidemiologi
  const { weekCaseMap, dayCaseMap, w2StatusMap, alertWeekSet } = useMemo(() => {
    const wMap = new Map<
      string,
      { total: number; diseases: Map<string, number>; days: Map<string, number> }
    >();
    const dMap = new Map<string, number>();

    for (const c of cases) {
      const dmy = parseDateToDmy(c.tglPeriksa) || c.tglPeriksa;
      const iso = dmyToIsoDate(dmy);
      const epi = getEpiWeekFromDmy(dmy);
      const wkKey = epi ? epi.key : `${c.tahun}-W${pad2(c.minggu)}`;

      if (iso) {
        dMap.set(iso, (dMap.get(iso) || 0) + 1);
      }

      const bucket = wMap.get(wkKey) || {
        total: 0,
        diseases: new Map<string, number>(),
        days: new Map<string, number>(),
      };
      bucket.total += 1;
      const disease = (c.kasus || 'Lainnya').trim();
      bucket.diseases.set(disease, (bucket.diseases.get(disease) || 0) + 1);
      if (iso) {
        bucket.days.set(iso, (bucket.days.get(iso) || 0) + 1);
      }
      wMap.set(wkKey, bucket);
    }

    const rMap = new Map<string, 'sudah_diinput' | 'draft'>();
    for (const r of w2Reports) {
      const key = `${r.tahun}-W${pad2(r.minggu)}`;
      if (r.skdrStatus === 'sudah_diinput' || r.skdrStatus === 'sudah_diverifikasi') {
        rMap.set(key, 'sudah_diinput');
      } else if (!rMap.has(key)) {
        rMap.set(key, 'draft');
      }
    }

    const aSet = new Set<string>();
    for (const a of detectedAlerts) {
      aSet.add(`${a.tahun}-W${pad2(a.minggu)}`);
    }

    return { weekCaseMap: wMap, dayCaseMap: dMap, w2StatusMap: rMap, alertWeekSet: aSet };
  }, [cases, w2Reports, detectedAlerts]);

  const monthRows = useMemo(
    () => buildMonthGridWeeks(viewYear, viewMonth),
    [viewYear, viewMonth],
  );

  const yearWeeks = useMemo(() => getWeeksInEpiYear(viewYear), [viewYear]);

  const filteredYearWeeks = useMemo(() => {
    if (yearlyFilter === 'has_cases') {
      return yearWeeks.filter((w) => (weekCaseMap.get(w.key)?.total || 0) > 0 || w.key === activeWeek.key);
    }
    return yearWeeks;
  }, [yearWeeks, yearlyFilter, weekCaseMap, activeWeek.key]);

  const selectedWeekInfo = useMemo<EpiWeekInfo>(() => {
    const match = selectedWeekKey.match(/^(\d{4})-W(\d{2})$/);
    if (match) {
      const y = Number(match[1]);
      const m = Number(match[2]);
      const found = getWeeksInEpiYear(y).find((w) => w.minggu === m);
      if (found) return found;
    }
    return activeWeek;
  }, [selectedWeekKey, activeWeek]);

  const selectedWeekStats = useMemo(() => {
    const bucket = weekCaseMap.get(selectedWeekInfo.key);
    const total = bucket?.total || 0;
    const topDiseases = bucket
      ? Array.from(bucket.diseases.entries())
          .sort((a, b) => b[1] - a[1])
          .slice(0, 6)
      : [];
    const w2Status = w2StatusMap.get(selectedWeekInfo.key) || null;
    const hasAlert = alertWeekSet.has(selectedWeekInfo.key);

    const [sd, sm, sy] = selectedWeekInfo.startDmy.split('-').map(Number);
    const dayBreakdown = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(sy, sm - 1, sd + i);
      const iso = toIsoLocal(d);
      return {
        label: HARI_SINGKAT[i],
        dayNum: d.getDate(),
        monthShort: BULAN_SINGKAT[d.getMonth()],
        iso,
        isToday: iso === todayIso,
        count: dayCaseMap.get(iso) || 0,
      };
    });

    return { total, topDiseases, w2Status, hasAlert, dayBreakdown };
  }, [selectedWeekInfo, weekCaseMap, w2StatusMap, alertWeekSet, dayCaseMap, todayIso]);

  const lookupWeek = useMemo(() => {
    if (!lookupDateIso) return null;
    const [y, m, d] = lookupDateIso.split('-').map(Number);
    if (!y || !m || !d) return null;
    return getEpiWeekSunSat(new Date(y, m - 1, d));
  }, [lookupDateIso]);

  function handleJumpToday() {
    setViewYear(today.getFullYear());
    setViewMonth(today.getMonth());
    setSelectedWeekKey(activeWeek.key);
  }

  function handlePrevMonth() {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  }

  function handleNextMonth() {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  }

  function handleApplyLookup() {
    if (!lookupWeek || !lookupDateIso) return;
    const [y, m] = lookupDateIso.split('-').map(Number);
    if (y && m) {
      setViewYear(viewMode === 'yearly' ? lookupWeek.tahun : y);
      setViewMonth(m - 1);
    }
    setSelectedWeekKey(lookupWeek.key);
  }

  const activeWeekCases = weekCaseMap.get(activeWeek.key)?.total || 0;
  const activeWeekW2 = w2StatusMap.get(activeWeek.key);

  return (
    <div className="space-y-5">
      {/* Banner Penanda Minggu Epidemiologi Aktif (Saat Ini) */}
      <section className="bg-[#0f4c5c] text-white rounded-xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#cde4ea]">
            <span className="inline-flex items-center gap-1.5 font-semibold tracking-wide uppercase text-white">
              <span className="w-2 h-2 rounded-full bg-[#34d399]" />
              Minggu Epidemiologi Aktif Saat Ini
            </span>
            <span>·</span>
            <span>{formatIndoDate(today)}</span>
          </div>
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h2 className="text-2xl sm:text-3xl font-bold font-mono tracking-tight">
              W{pad2(activeWeek.minggu)} · {activeWeek.tahun}
            </h2>
            <span className="text-sm text-[#e1f0f4]">
              Minggu ke-{activeWeek.minggu} ({formatShortRange(activeWeek)})
            </span>
          </div>
          <p className="text-xs text-[#cde4ea]">
            Hari ke-<strong className="text-white">{dayOfWeekNum}</strong> dari 7 hari (Minggu–Sabtu) ·{' '}
            {daysLeftToSaturday === 0 ? (
              <strong className="text-[#fde68a]">Hari terakhir minggu ini (Sabtu)</strong>
            ) : (
              <>
                Sisa <strong className="text-white">{daysLeftToSaturday} hari</strong> menuju penutupan
                Sabtu ({activeWeek.endDmy})
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <div className="bg-white/10 border border-white/15 rounded-lg px-3.5 py-2 text-center min-w-[96px]">
            <div className="text-[11px] text-[#cde4ea]">Kasus W{pad2(activeWeek.minggu)}</div>
            <div className="text-xl font-bold font-mono tabular-nums">{activeWeekCases}</div>
          </div>
          <div className="bg-white/10 border border-white/15 rounded-lg px-3.5 py-2 text-center min-w-[116px]">
            <div className="text-[11px] text-[#cde4ea]">Status W2</div>
            <div className="text-xs font-semibold mt-1">
              {activeWeekW2 === 'sudah_diinput'
                ? 'Sudah Diinput'
                : activeWeekW2 === 'draft'
                  ? 'Draft Tersimpan'
                  : 'Belum Dibuat'}
            </div>
          </div>
          <button
            type="button"
            onClick={handleJumpToday}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold bg-white text-[#0f4c5c] rounded-md hover:bg-[#eef5f7] transition-colors"
          >
            <CalendarDays className="w-3.5 h-3.5" />
            <span>Ke Minggu Ini</span>
          </button>
        </div>
      </section>

      {/* Toolbar: Ganti Tampilan + Cek Tanggal Cepat */}
      <section className="bg-white border border-slate-200 rounded-lg p-3.5 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex bg-slate-100 p-1 rounded-md">
            <button
              type="button"
              onClick={() => setViewMode('monthly')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded transition-colors ${
                viewMode === 'monthly'
                  ? 'bg-white text-[#0f4c5c] shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <CalendarDays className="w-3.5 h-3.5" />
              <span>Kalender Bulanan</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('yearly')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded transition-colors ${
                viewMode === 'yearly'
                  ? 'bg-white text-[#0f4c5c] shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              <span>Daftar {yearWeeks.length} Minggu ({viewYear})</span>
            </button>
          </div>
          <span className="text-[11px] text-slate-500">
            Standar SKDR Kemenkes: <strong>Minggu s.d. Sabtu</strong>
          </span>
        </div>

        {/* Cek Cepat: Tanggal → Minggu Epidemiologi */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1 text-slate-600 font-medium">
            <Search className="w-3.5 h-3.5 text-[#0f4c5c]" />
            Cek tanggal:
          </span>
          <input
            type="date"
            value={lookupDateIso}
            onChange={(e) => setLookupDateIso(e.target.value)}
            className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
          />
          {lookupWeek && (
            <button
              type="button"
              onClick={handleApplyLookup}
              className="px-2.5 py-1.5 text-xs font-semibold bg-[#eef5f7] text-[#0f4c5c] border border-[#cbdce1] rounded-md hover:bg-[#dcecef] tabular-nums"
            >
              W{pad2(lookupWeek.minggu)} ({lookupWeek.tahun}) →
            </button>
          )}
        </div>
      </section>

      {/* Grid Utama: Kalender + Detail Minggu Terpilih */}
      <section className="grid grid-cols-1 xl:grid-cols-3 gap-5 items-start">
        <div className="xl:col-span-2 bg-white border border-slate-200 rounded-lg overflow-hidden">
          {viewMode === 'monthly' ? (
            <>
              <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-label="Bulan sebelumnya"
                    onClick={handlePrevMonth}
                    className="p-1.5 rounded-md border border-slate-200 text-slate-700 hover:bg-slate-50"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="Bulan berikutnya"
                    onClick={handleNextMonth}
                    className="p-1.5 rounded-md border border-slate-200 text-slate-700 hover:bg-slate-50"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                  <h3 className="ml-1 text-base font-bold text-slate-900">
                    {BULAN_PENUH[viewMonth]} {viewYear}
                  </h3>
                </div>
                <div className="flex items-center gap-3 text-[11px] text-slate-500">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#0f4c5c]" />
                    Hari ini
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-2.5 rounded-xs bg-[#eef5f7] border border-[#0f4c5c]/40" />
                    Minggu aktif
                  </span>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full border-collapse min-w-[540px]">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                      <th className="py-2.5 px-2 text-center w-20 border-r border-slate-200 text-[#0f4c5c]">
                        Mgg Epi
                      </th>
                      {HARI_SINGKAT.map((h, i) => (
                        <th
                          key={h}
                          className={`py-2.5 px-2 text-center ${
                            i === 0 ? 'text-[#b91c1c]' : i === 6 ? 'text-[#0f4c5c]' : ''
                          }`}
                        >
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {monthRows.map((row) => {
                      const isActive = row.epi.key === activeWeek.key;
                      const isSelected = row.epi.key === selectedWeekInfo.key;
                      const wkTotal = weekCaseMap.get(row.epi.key)?.total || 0;
                      const hasAlert = alertWeekSet.has(row.epi.key);

                      return (
                        <tr
                          key={row.epi.key}
                          onClick={() => setSelectedWeekKey(row.epi.key)}
                          className={`cursor-pointer transition-colors ${
                            isActive
                              ? 'bg-[#eef5f7]'
                              : isSelected
                                ? 'bg-slate-50'
                                : 'hover:bg-slate-50/70'
                          }`}
                        >
                          <td
                            className={`py-2 px-2 text-center border-r border-slate-200 align-middle ${
                              isActive ? 'border-l-4 border-l-[#0f4c5c]' : ''
                            }`}
                          >
                            <div
                              className={`text-xs font-mono font-bold ${
                                isActive ? 'text-[#0f4c5c]' : 'text-slate-800'
                              }`}
                            >
                              W{pad2(row.epi.minggu)}
                            </div>
                            {isActive ? (
                              <div className="text-[9px] font-bold uppercase tracking-wider text-[#047857]">
                                AKTIF
                              </div>
                            ) : wkTotal > 0 ? (
                              <div className="text-[10px] text-slate-500 tabular-nums">
                                {wkTotal} kasus
                              </div>
                            ) : (
                              <div className="text-[10px] text-slate-300">-</div>
                            )}
                            {hasAlert && (
                              <div className="text-[9px] font-semibold text-[#b91c1c]">Alert</div>
                            )}
                          </td>

                          {row.days.map((d) => {
                            const count = dayCaseMap.get(d.iso) || 0;
                            return (
                              <td
                                key={d.iso}
                                className={`p-2 h-16 align-top text-center border-r last:border-r-0 border-slate-100 ${
                                  !d.inMonth ? 'text-slate-300' : 'text-slate-800'
                                }`}
                              >
                                <div className="flex flex-col items-center justify-between h-full">
                                  <span
                                    className={`inline-flex items-center justify-center w-7 h-7 rounded-full text-xs font-semibold tabular-nums ${
                                      d.isToday
                                        ? 'bg-[#0f4c5c] text-white shadow-xs'
                                        : isActive && d.inMonth
                                          ? 'text-[#0f4c5c]'
                                          : ''
                                    }`}
                                  >
                                    {d.date.getDate()}
                                  </span>
                                  {d.isToday ? (
                                    <span className="text-[9px] font-bold text-[#0f4c5c] leading-none">
                                      Hari ini
                                    </span>
                                  ) : count > 0 ? (
                                    <span className="text-[10px] font-mono font-medium text-[#047857] leading-none tabular-nums">
                                      {count} ks
                                    </span>
                                  ) : (
                                    <span className="h-2.5" />
                                  )}
                                </div>
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <>
              <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-label="Tahun sebelumnya"
                    onClick={() => setViewYear((y) => y - 1)}
                    className="p-1.5 rounded-md border border-slate-200 text-slate-700 hover:bg-slate-50"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <span className="text-base font-bold font-mono text-slate-900 px-1">
                    {viewYear}
                  </span>
                  <button
                    type="button"
                    aria-label="Tahun berikutnya"
                    onClick={() => setViewYear((y) => y + 1)}
                    className="p-1.5 rounded-md border border-slate-200 text-slate-700 hover:bg-slate-50"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                  <span className="text-xs text-slate-500 ml-1">
                    ({yearWeeks.length} minggu epidemiologi)
                  </span>
                </div>

                <div className="inline-flex bg-slate-100 p-0.5 rounded-md text-xs">
                  <button
                    type="button"
                    onClick={() => setYearlyFilter('all')}
                    className={`px-2.5 py-1 rounded font-medium ${
                      yearlyFilter === 'all'
                        ? 'bg-white text-[#0f4c5c] shadow-2xs'
                        : 'text-slate-600'
                    }`}
                  >
                    Semua ({yearWeeks.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setYearlyFilter('has_cases')}
                    className={`px-2.5 py-1 rounded font-medium ${
                      yearlyFilter === 'has_cases'
                        ? 'bg-white text-[#0f4c5c] shadow-2xs'
                        : 'text-slate-600'
                    }`}
                  >
                    Ada Kasus
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto max-h-[560px] overflow-y-auto">
                <table className="w-full text-xs border-collapse min-w-[560px]">
                  <thead className="sticky top-0 bg-slate-50 text-slate-600 border-b border-slate-200 z-10">
                    <tr>
                      <th className="py-2.5 px-3 text-left">Minggu</th>
                      <th className="py-2.5 px-3 text-left">Bulan</th>
                      <th className="py-2.5 px-3 text-left">Rentang (Minggu – Sabtu)</th>
                      <th className="py-2.5 px-3 text-center">Kasus</th>
                      <th className="py-2.5 px-3 text-center">Status W2</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredYearWeeks.map((wk) => {
                      const isActive = wk.key === activeWeek.key;
                      const isSelected = wk.key === selectedWeekInfo.key;
                      const total = weekCaseMap.get(wk.key)?.total || 0;
                      const w2 = w2StatusMap.get(wk.key);
                      const hasAlert = alertWeekSet.has(wk.key);
                      return (
                        <tr
                          key={wk.key}
                          onClick={() => setSelectedWeekKey(wk.key)}
                          className={`cursor-pointer transition-colors ${
                            isActive
                              ? 'bg-[#eef5f7]'
                              : isSelected
                                ? 'bg-slate-100/70'
                                : 'hover:bg-slate-50'
                          }`}
                        >
                          <td
                            className={`py-2 px-3 whitespace-nowrap font-mono font-bold ${
                              isActive ? 'border-l-4 border-l-[#0f4c5c] text-[#0f4c5c]' : 'text-slate-900'
                            }`}
                          >
                            W{pad2(wk.minggu)}
                            {isActive && (
                              <span className="ml-2 font-sans text-[10px] font-bold uppercase text-[#047857]">
                                Minggu Ini
                              </span>
                            )}
                          </td>
                          <td className="py-2 px-3 text-slate-600">{getMainMonthLabel(wk)}</td>
                          <td className="py-2 px-3 text-slate-700 tabular-nums whitespace-nowrap">
                            {formatShortRange(wk)}
                          </td>
                          <td className="py-2 px-3 text-center font-mono tabular-nums">
                            {total > 0 ? (
                              <span className={hasAlert ? 'font-bold text-[#b91c1c]' : 'font-semibold text-slate-900'}>
                                {total}
                              </span>
                            ) : (
                              <span className="text-slate-300">0</span>
                            )}
                          </td>
                          <td className="py-2 px-3 text-center whitespace-nowrap">
                            {w2 === 'sudah_diinput' ? (
                              <span className="text-[#047857] font-medium">Sudah Diinput</span>
                            ) : w2 === 'draft' ? (
                              <span className="text-[#b45309] font-medium">Draft</span>
                            ) : (
                              <span className="text-slate-400">-</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>

        {/* Panel Detail Minggu Epidemiologi Terpilih */}
        <aside className="bg-white border border-slate-200 rounded-lg p-4 space-y-4">
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Detail Minggu Terpilih
              </span>
              {selectedWeekInfo.key === activeWeek.key && (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#047857]">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#10b981]" />
                  Sedang Berjalan
                </span>
              )}
            </div>
            <h3 className="text-xl font-bold font-mono text-[#0f4c5c]">
              W{pad2(selectedWeekInfo.minggu)} · {selectedWeekInfo.tahun}
            </h3>
            <p className="text-xs text-slate-600">{selectedWeekInfo.hariTanggalLabel}</p>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="bg-slate-50 border border-slate-200 rounded-md p-3">
              <div className="text-[11px] text-slate-500">Total Kasus</div>
              <div className="text-xl font-bold font-mono text-slate-900 tabular-nums">
                {selectedWeekStats.total}
              </div>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-md p-3">
              <div className="text-[11px] text-slate-500">Laporan W2</div>
              <div className="mt-1 flex items-center gap-1 text-xs font-semibold">
                {selectedWeekStats.w2Status === 'sudah_diinput' ? (
                  <span className="text-[#047857] inline-flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Diinput SKDR
                  </span>
                ) : selectedWeekStats.w2Status === 'draft' ? (
                  <span className="text-[#b45309] inline-flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5" />
                    Draft
                  </span>
                ) : (
                  <span className="text-slate-500">Belum ada</span>
                )}
              </div>
            </div>
          </div>

          {selectedWeekStats.hasAlert && (
            <div className="bg-[#fef2f2] border border-[#fecaca] rounded-md px-3 py-2 flex items-center gap-2 text-xs text-[#b91c1c]">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>Terdapat peringatan dini (alert) pada minggu ini.</span>
            </div>
          )}

          {/* Rincian Harian Minggu–Sabtu */}
          <div>
            <div className="text-xs font-semibold text-slate-800 mb-2">
              Rincian Harian (Min–Sab)
            </div>
            <ul className="divide-y divide-slate-100 border border-slate-200 rounded-md overflow-hidden text-xs">
              {selectedWeekStats.dayBreakdown.map((d) => (
                <li
                  key={d.iso}
                  className={`px-3 py-1.5 flex items-center justify-between gap-2 ${
                    d.isToday ? 'bg-[#eef5f7] font-semibold text-[#0f4c5c]' : 'text-slate-700'
                  }`}
                >
                  <span className="tabular-nums">
                    {d.label}, {d.dayNum} {d.monthShort}
                    {d.isToday && (
                      <span className="ml-1.5 text-[10px] font-bold uppercase text-[#047857]">
                        (Hari ini)
                      </span>
                    )}
                  </span>
                  <span
                    className={`font-mono tabular-nums ${
                      d.count > 0 ? 'font-bold text-slate-900' : 'text-slate-300'
                    }`}
                  >
                    {d.count} kasus
                  </span>
                </li>
              ))}
            </ul>
          </div>

          {/* Penyakit Terbanyak Minggu Ini */}
          <div>
            <div className="text-xs font-semibold text-slate-800 mb-1.5">Penyakit Terbanyak</div>
            {selectedWeekStats.topDiseases.length === 0 ? (
              <p className="text-xs text-slate-400">Belum ada kasus tercatat pada minggu ini.</p>
            ) : (
              <ul className="divide-y divide-slate-100 text-xs">
                {selectedWeekStats.topDiseases.map(([name, cnt]) => (
                  <li key={name} className="py-1.5 flex items-center justify-between gap-2">
                    <span className="text-slate-700 truncate">{name}</span>
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">
                      {cnt}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Pintasan */}
          <div className="pt-2 border-t border-slate-100 space-y-2">
            <button
              type="button"
              onClick={onGoToW2}
              className="w-full inline-flex items-center justify-between px-3 py-2 text-xs font-semibold text-white bg-[#0f4c5c] rounded-md hover:bg-[#0a3642] transition-colors"
            >
              <span>Buka Laporan W2</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onGoToDataExport}
              className="w-full inline-flex items-center justify-between px-3 py-2 text-xs font-semibold text-[#0f4c5c] bg-[#eef5f7] border border-[#cbdce1] rounded-md hover:bg-[#dcecef] transition-colors"
            >
              <span className="inline-flex items-center gap-1.5">
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Alamat &amp; Download Excel</span>
              </span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </aside>
      </section>
    </div>
  );
}
