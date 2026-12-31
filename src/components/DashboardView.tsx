import { AlertTriangle, ArrowRight, Building2, CalendarDays, CheckCircle2, Clock, Megaphone } from 'lucide-react';
import { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  AlertVerificationDoc,
  EbsReportDoc,
  SbmReportDoc,
  SkdrCaseRecord,
  UnitProfile,
  W2ReportDoc,
} from '../types';
import { titleCasePlace } from '../utils/fileParser';
import { isSbmEbsReport } from '../utils/sbmToEbs';
import { buildSafeBulletinDataset } from '../utils/videoBulletin';
import { getEpiWeekFromDmy, getEpiWeekFromYearWeek, getEpiWeekSunSat } from '../utils/w2Report';
import type { DetectedAlertItem } from './AlertVerificationView';
import { QuickDiseaseVillageCard } from './QuickDiseaseVillageCard';
import { WeeklyAiAnalysisCard } from './WeeklyAiAnalysisCard';

interface DashboardViewProps {
  cases: SkdrCaseRecord[];
  w2Reports: W2ReportDoc[];
  profile: UnitProfile;
  ebsReports: EbsReportDoc[];
  sbmReports?: SbmReportDoc[];
  alertVerifications: AlertVerificationDoc[];
  detectedAlerts: DetectedAlertItem[];
  onGoToUpload: () => void;
  onGoToSbm?: () => void;
  onGoToEbs: (report?: EbsReportDoc) => void;
  onGoToAlert: (item?: DetectedAlertItem) => void;
  onGoToCalendar?: () => void;
  onGoToDataExport?: () => void;
  onNotify?: (text: string, kind?: 'ok' | 'err' | 'info') => void;
}

export function DashboardView({
  cases,
  w2Reports,
  profile,
  ebsReports,
  sbmReports = [],
  alertVerifications,
  detectedAlerts,
  onGoToUpload,
  onGoToSbm,
  onGoToEbs,
  onGoToAlert,
  onGoToCalendar,
  onGoToDataExport,
  onNotify,
}: DashboardViewProps) {
  const ebsBelum = ebsReports.filter((r) => r.skdrStatus === 'belum_diinput');
  const alertBelum = alertVerifications.filter((v) => v.skdrStatus === 'belum_diinput');
  const matchedErmCount = cases.filter((c) => c.matchedErm).length;
  const sbmEbsCount = ebsReports.filter(isSbmEbsReport).length;
  const faskesEbsCount = Math.max(0, ebsReports.length - sbmEbsCount);
  const sbmBaruCount = sbmReports.filter((r) => r.status === 'baru').length;
  const sbmDicekCount = sbmReports.filter((r) => r.status === 'dalam_verifikasi').length;

  const activeEpi = useMemo(() => {
    const now = new Date();
    const wk = getEpiWeekSunSat(now);
    const daysLeft = 6 - now.getDay();
    const todayLabel = now.toLocaleDateString('id-ID', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
    const wkCases = cases.filter((c) => {
      const cw = getEpiWeekFromDmy(c.tglPeriksa) || getEpiWeekFromYearWeek(c.tahun, c.minggu);
      return cw.key === wk.key;
    }).length;
    return { wk, daysLeft, todayLabel, wkCases };
  }, [cases]);

  const weeklyData = useMemo(() => {
    const map = new Map<string, { label: string; total: number; diare: number; ispa: number }>();
    for (const c of cases) {
      const key = `${c.tahun}-W${String(c.minggu).padStart(2, '0')}`;
      const existing = map.get(key) || {
        label: `Mgg ${c.minggu}`,
        total: 0,
        diare: 0,
        ispa: 0,
      };
      existing.total += 1;
      if (c.kasus.toLowerCase().includes('diare')) existing.diare += 1;
      if (c.kasus.toLowerCase() === 'ispa') existing.ispa += 1;
      map.set(key, existing);
    }
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([, v]) => v);
  }, [cases]);

  const diseaseData = useMemo(() => {
    const alertNames = new Set(detectedAlerts.map((a) => a.penyakit.toLowerCase()));
    const map = new Map<string, number>();
    for (const c of cases) {
      map.set(c.kasus, (map.get(c.kasus) || 0) + 1);
    }
    return Array.from(map.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([name, jumlah]) => ({
        name,
        jumlah,
        isAlert: alertNames.has(name.toLowerCase()),
      }));
  }, [cases, detectedAlerts]);

  const desaData = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of cases) {
      if (!c.kelurahan) continue;
      const d = titleCasePlace(c.kelurahan);
      map.set(d, (map.get(d) || 0) + 1);
    }
    return Array.from(map.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 7)
      .map(([desa, jumlah]) => ({ desa, jumlah }));
  }, [cases]);

  const latestSafeDataset = useMemo(() => {
    let latestKey = 'ALL';
    let latestStart = '';
    for (const c of cases) {
      const wk = getEpiWeekFromDmy(c.tglPeriksa) || getEpiWeekFromYearWeek(c.tahun, c.minggu);
      if (wk.startIso > latestStart) {
        latestStart = wk.startIso;
        latestKey = wk.key;
      }
    }
    for (const r of w2Reports) {
      const wk = getEpiWeekFromYearWeek(r.tahun, r.minggu);
      if (wk.startIso > latestStart) {
        latestStart = wk.startIso;
        latestKey = wk.key;
      }
    }
    return buildSafeBulletinDataset(cases, w2Reports, profile, {
      targetWeekKey: latestKey,
      includeDesaAggregate: false,
      includeW2Visits: true,
      tone: 'resmi',
      aspectRatio: '9:16',
      fps: 30,
    });
  }, [cases, w2Reports, profile]);

  return (
    <div className="space-y-6">
      {/* Penanda Minggu Epidemiologi Aktif */}
      <section className="bg-[#eef5f7] border border-[#cbdce1] rounded-lg px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <span className="w-9 h-9 rounded-lg bg-[#0f4c5c] text-white flex items-center justify-center shrink-0">
            <CalendarDays className="w-4.5 h-4.5" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-[#047857]">
                <span className="w-2 h-2 rounded-full bg-[#10b981]" />
                Minggu Aktif
              </span>
              <span className="text-sm font-bold font-mono text-[#0f4c5c]">
                W{String(activeEpi.wk.minggu).padStart(2, '0')} · {activeEpi.wk.tahun}
              </span>
              <span className="text-xs text-slate-600 tabular-nums">
                ({activeEpi.wk.startDmy} s.d. {activeEpi.wk.endDmy})
              </span>
            </div>
            <div className="text-xs text-slate-600 mt-0.5 tabular-nums">
              Hari ini: <strong>{activeEpi.todayLabel}</strong> ·{' '}
              <strong>{activeEpi.wkCases} kasus</strong> minggu ini ·{' '}
              {activeEpi.daysLeft === 0
                ? 'Hari terakhir (Sabtu)'
                : `${activeEpi.daysLeft} hari menuju penutupan Sabtu`}
            </div>
          </div>
        </div>
        {onGoToCalendar && (
          <button
            type="button"
            onClick={onGoToCalendar}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0f4c5c] rounded-md hover:bg-[#0a3642] transition-colors shrink-0 whitespace-nowrap"
          >
            <span>Lihat Kalender Epi</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        )}
      </section>

      {/* KPI Row */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Total Kasus Tersimpan</div>
          <div className="mt-1 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {cases.length}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {matchedErmCount} lengkap data eRM
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Alert Aktif</div>
          <div
            className={`mt-1 text-2xl font-semibold font-mono tabular-nums ${
              detectedAlerts.length > 0 ? 'text-[#b91c1c]' : 'text-slate-900'
            }`}
          >
            {detectedAlerts.length}
          </div>
          <div className="mt-1 text-xs text-slate-500">Sesuai aturan pilihan Anda</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">EBS Belum Diinput ke SKDR</div>
          <div
            className={`mt-1 text-2xl font-semibold font-mono tabular-nums ${
              ebsBelum.length > 0 ? 'text-[#b45309]' : 'text-[#15803d]'
            }`}
          >
            {ebsBelum.length}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            Dari {ebsReports.length} formulir EBS
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Verifikasi Alert Belum Diinput</div>
          <div
            className={`mt-1 text-2xl font-semibold font-mono tabular-nums ${
              alertBelum.length > 0 ? 'text-[#b45309]' : 'text-[#15803d]'
            }`}
          >
            {alertBelum.length}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            Dari {alertVerifications.length} arsip alert
          </div>
        </div>
      </section>

      {/* SBM vs Faskes Source Breakdown */}
      <section className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 flex-1">
          <div className="flex items-center gap-3">
            <span className="w-9 h-9 rounded-lg bg-[#eef5f7] text-[#0f4c5c] flex items-center justify-center shrink-0">
              <Building2 className="w-4.5 h-4.5" />
            </span>
            <div className="min-w-0">
              <div className="text-xs text-slate-500">EBS dari Faskes</div>
              <div className="text-lg font-semibold font-mono text-slate-900 tabular-nums leading-tight">
                {faskesEbsCount}{' '}
                <span className="text-xs font-sans font-normal text-slate-500">formulir</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className="w-9 h-9 rounded-lg bg-[#ecfdf5] text-[#047857] flex items-center justify-center shrink-0">
              <Megaphone className="w-4.5 h-4.5" />
            </span>
            <div className="min-w-0">
              <div className="text-xs text-slate-500">EBS dari SBM (Masyarakat)</div>
              <div className="text-lg font-semibold font-mono text-[#047857] tabular-nums leading-tight">
                {sbmEbsCount}{' '}
                <span className="text-xs font-sans font-normal text-slate-500">formulir</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span
              className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                sbmBaruCount > 0
                  ? 'bg-[#fffbeb] text-[#b45309]'
                  : 'bg-slate-100 text-slate-600'
              }`}
            >
              <Clock className="w-4.5 h-4.5" />
            </span>
            <div className="min-w-0">
              <div className="text-xs text-slate-500">Laporan SBM Masuk</div>
              <div className="text-sm font-semibold text-slate-900 leading-tight tabular-nums">
                <span className="text-lg font-mono">{sbmReports.length}</span>{' '}
                {sbmBaruCount > 0 ? (
                  <span className="text-xs font-medium text-[#b45309]">
                    · {sbmBaruCount} baru (&lt;24 jam)
                  </span>
                ) : sbmDicekCount > 0 ? (
                  <span className="text-xs font-medium text-[#0f4c5c]">
                    · {sbmDicekCount} sedang dicek
                  </span>
                ) : (
                  <span className="text-xs font-normal text-slate-500">· tidak ada antrean</span>
                )}
              </div>
            </div>
          </div>
        </div>

        {onGoToSbm && (
          <button
            type="button"
            onClick={onGoToSbm}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0f4c5c] bg-[#eef5f7] border border-[#cbdce1] rounded-md hover:bg-[#dcecef] transition-colors shrink-0 whitespace-nowrap"
          >
            <span>Buka Laporan SBM</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        )}
      </section>

      {cases.length === 0 ? (
        <section className="bg-white border border-slate-200 rounded-lg p-10 text-center">
          <h2 className="text-base font-semibold text-slate-900">
            Mulai dengan Mengunggah Data SKDR &amp; eRM
          </h2>
          <p className="mt-1.5 text-sm text-slate-500 max-w-lg mx-auto">
            Unggah file rekapan SKDR individu/agregat bersama Laporan Harian Pelayanan Pasien eRM
            untuk menampilkan grafik, alert, dan rekapitulasi W2 secara otomatis.
          </p>
          <button
            type="button"
            onClick={onGoToUpload}
            className="mt-5 px-4 py-2 text-sm font-medium text-white bg-[#0f4c5c] rounded-md hover:bg-[#0a3642] transition-colors"
          >
            Buka Upload &amp; Kasus
          </button>
        </section>
      ) : (
        <>
          <QuickDiseaseVillageCard
            cases={cases}
            onGoToDataExport={onGoToDataExport}
          />

          <WeeklyAiAnalysisCard
            dataset={latestSafeDataset}
            onNotify={onNotify}
            title="Ringkasan Analisis Tren Minggu Terbaru (AI)"
            compact
          />

          {/* Charts Grid */}
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-lg p-5">
              <div className="mb-4">
                <h3 className="text-sm font-semibold text-slate-900">
                  Tren Kasus per Minggu Epidemiologi
                </h3>
                <p className="text-xs text-slate-500">
                  Perbandingan total kunjungan potensial KLB dan kasus Diare Akut.
                </p>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={weeklyData} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#475569' }} />
                    <YAxis tick={{ fontSize: 12, fill: '#475569' }} allowDecimals={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#fff',
                        border: '1px solid #e2e8f0',
                        borderRadius: '6px',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="total" name="Total Kasus" fill="#0f4c5c" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="diare" name="Diare" fill="#b91c1c" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-5">
              <div className="mb-4">
                <h3 className="text-sm font-semibold text-slate-900">
                  Sebaran Penyakit Terbanyak
                </h3>
                <p className="text-xs text-slate-500">
                  Batang merah menandakan penyakit sedang berstatus alert aktif.
                </p>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={diseaseData}
                    layout="vertical"
                    margin={{ top: 4, right: 16, left: 20, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                    <XAxis type="number" tick={{ fontSize: 12, fill: '#475569' }} allowDecimals={false} />
                    <YAxis
                      dataKey="name"
                      type="category"
                      width={120}
                      tick={{ fontSize: 11, fill: '#334155' }}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#fff',
                        border: '1px solid #e2e8f0',
                        borderRadius: '6px',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="jumlah" name="Jumlah Kasus" radius={[0, 3, 3, 0]}>
                      {diseaseData.map((entry) => (
                        <Cell
                          key={entry.name}
                          fill={entry.isAlert ? '#b91c1c' : '#334155'}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </section>

          {/* Bottom Split: Antrean Belum Diinput + Desa Distribution */}
          <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="p-4 border-b border-slate-200">
                <h3 className="text-sm font-semibold text-slate-900">
                  Antrean Input ke Web SKDR Resmi
                </h3>
                <p className="text-xs text-slate-500">
                  Daftar laporan EBS &amp; verifikasi alert yang masih berstatus belum diinput.
                </p>
              </div>
              {ebsBelum.length === 0 && alertBelum.length === 0 && detectedAlerts.length === 0 ? (
                <div className="p-6 text-sm text-[#15803d] flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>Semua formulir EBS dan alert yang dibuat sudah ditandai diinput ke SKDR.</span>
                </div>
              ) : (
                <ul className="divide-y divide-slate-100 text-sm">
                  {detectedAlerts.slice(0, 4).map((a) => {
                    const hasDoc = alertVerifications.find(
                      (v) =>
                        v.tahun === a.tahun &&
                        v.minggu === a.minggu &&
                        v.penyakit.toLowerCase() === a.penyakit.toLowerCase(),
                    );
                    if (hasDoc && hasDoc.skdrStatus !== 'belum_diinput') return null;
                    return (
                      <li key={a.key} className="px-4 py-3 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 font-medium text-slate-900">
                            <AlertTriangle className="w-3.5 h-3.5 text-[#b91c1c] shrink-0" />
                            <span className="truncate">Alert {a.penyakit}</span>
                          </div>
                          <div className="text-xs text-slate-500 tabular-nums ml-5">
                            {a.tahun} Minggu {a.minggu} · {a.jumlahKasus} kasus
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onGoToAlert(a)}
                          className="text-xs font-medium text-[#0f4c5c] hover:underline whitespace-nowrap shrink-0"
                        >
                          {hasDoc ? 'Tandai di SKDR' : 'Buat Verifikasi'}
                        </button>
                      </li>
                    );
                  })}
                  {ebsBelum.map((r) => (
                    <li key={r.id} className="px-4 py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 font-medium text-slate-900">
                          <Clock className="w-3.5 h-3.5 text-[#b45309] shrink-0" />
                          <span className="truncate">EBS {r.penyakitRumor}</span>
                        </div>
                        <div className="text-xs text-slate-500 tabular-nums ml-5">
                          {r.tanggalLaporan} · {r.jumlahKasus} kasus
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onGoToEbs(r)}
                        className="text-xs font-medium text-[#0f4c5c] hover:underline whitespace-nowrap shrink-0"
                      >
                        Buka EBS
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-5">
              <h3 className="text-sm font-semibold text-slate-900">Kasus per Desa (data eRM)</h3>
              <p className="text-xs text-slate-500 mb-3">
                Terisi dari kasus yang berhasil dicocokkan dengan eRM.
              </p>
              {desaData.length === 0 ? (
                <p className="text-xs text-slate-400">Belum ada data desa dari pencocokan eRM.</p>
              ) : (
                <ul className="divide-y divide-slate-100 text-sm">
                  {desaData.map((d) => (
                    <li key={d.desa} className="py-2 flex items-center justify-between gap-2">
                      <span className="text-slate-700 truncate">{d.desa}</span>
                      <span className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
                        {d.jumlah}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
