import { AlertTriangle, CheckCircle2, Clock } from 'lucide-react';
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
  SkdrCaseRecord,
  UnitProfile,
  W2ReportDoc,
} from '../types';
import { titleCasePlace } from '../utils/fileParser';
import { buildSafeBulletinDataset } from '../utils/videoBulletin';
import { getEpiWeekFromDmy, getEpiWeekFromYearWeek } from '../utils/w2Report';
import type { DetectedAlertItem } from './AlertVerificationView';
import { WeeklyAiAnalysisCard } from './WeeklyAiAnalysisCard';

interface DashboardViewProps {
  cases: SkdrCaseRecord[];
  w2Reports: W2ReportDoc[];
  profile: UnitProfile;
  ebsReports: EbsReportDoc[];
  alertVerifications: AlertVerificationDoc[];
  detectedAlerts: DetectedAlertItem[];
  onGoToUpload: () => void;
  onGoToEbs: (report?: EbsReportDoc) => void;
  onGoToAlert: (item?: DetectedAlertItem) => void;
  onNotify?: (text: string, kind?: 'ok' | 'err' | 'info') => void;
}

export function DashboardView({
  cases,
  w2Reports,
  profile,
  ebsReports,
  alertVerifications,
  detectedAlerts,
  onGoToUpload,
  onGoToEbs,
  onGoToAlert,
  onNotify,
}: DashboardViewProps) {
  const ebsBelum = ebsReports.filter((r) => r.skdrStatus === 'belum_diinput');
  const alertBelum = alertVerifications.filter((v) => v.skdrStatus === 'belum_diinput');
  const matchedErmCount = cases.filter((c) => c.matchedErm).length;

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
