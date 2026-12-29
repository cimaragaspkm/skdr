import {
  AlertTriangle,
  Check,
  ClipboardCopy,
  Clock,
  ExternalLink,
  FilePlus2,
  MapPin,
  MessageSquareShare,
  Phone,
  Search,
  Trash2,
  User,
  XCircle,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  makeSbmBroadcastText,
  SBM_CERTAINTY_OPTIONS,
  SBM_SIGNAL_MAP,
  SBM_STATUS_LABELS,
  type SbmSignalCode,
} from '../data/sbmCatalog';
import type { SbmReportDoc, SbmStatus } from '../types';
import { formatSbmLocation } from '../utils/sbmToEbs';

interface SbmInboxViewProps {
  reports: SbmReportDoc[];
  saving: boolean;
  onCreateEbsFromSbm: (report: SbmReportDoc) => Promise<void>;
  onOpenLinkedEbs: (ebsId: string) => void;
  onUpdateStatus: (
    id: string,
    updates: { status: SbmStatus; catatanPetugas?: string },
  ) => Promise<void>;
  onDeleteReport: (id: string) => Promise<void>;
  onNotify: (text: string, kind?: 'ok' | 'err' | 'info') => void;
}

function certaintyLabel(val: SbmReportDoc['tingkatKepastian']): string {
  return SBM_CERTAINTY_OPTIONS.find((o) => o.value === val)?.shortLabel || val;
}

export function SbmInboxView({
  reports,
  saving,
  onCreateEbsFromSbm,
  onOpenLinkedEbs,
  onUpdateStatus,
  onDeleteReport,
  onNotify,
}: SbmInboxViewProps) {
  const [filterStatus, setFilterStatus] = useState<'semua' | SbmStatus>('semua');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedWa, setCopiedWa] = useState(false);
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const sbmUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/sbm` : 'https://skdr-pkmcimaragas.pages.dev/sbm';

  const counts = useMemo(() => {
    const c = { baru: 0, dalam_verifikasi: 0, masuk_ebs: 0, discarded: 0 };
    for (const r of reports) {
      c[r.status] = (c[r.status] || 0) + 1;
    }
    return c;
  }, [reports]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return reports.filter((r) => {
      if (filterStatus !== 'semua' && r.status !== filterStatus) return false;
      if (!q) return true;
      const hay = [
        r.tiketKode,
        r.sinyalLabel,
        r.penyakitEbs,
        r.desa,
        r.dusun,
        r.rw,
        r.rt,
        r.patokanLokasi,
        r.peranPelapor,
        r.namaPelapor,
        r.catatan,
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [reports, filterStatus, searchQuery]);

  async function copyText(text: string, type: 'link' | 'wa') {
    try {
      await navigator.clipboard.writeText(text);
      if (type === 'link') {
        setCopiedLink(true);
        window.setTimeout(() => setCopiedLink(false), 2000);
        onNotify('Tautan publik /sbm berhasil disalin.');
      } else {
        setCopiedWa(true);
        window.setTimeout(() => setCopiedWa(false), 2000);
        onNotify('Pesan broadcast WhatsApp siap ditempel ke grup warga/kader.');
      }
    } catch {
      onNotify('Browser membatasi salin otomatis. Silakan salin tautan secara manual.', 'err');
    }
  }

  return (
    <div className="space-y-5">
      {/* Share Public Link Panel */}
      <section className="bg-white border border-slate-200 rounded-lg p-4 sm:p-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-slate-900">
              Tautan Publik Laporan Masyarakat (SBM)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
              Bagikan ke grup WhatsApp warga, kader kesehatan, dan perangkat desa. Tanpa login,
              dan saat diterima otomatis masuk ke Formulir EBS dengan Bagian 12 terisi{' '}
              <strong>Surveilans Berbasis Masyarakat (SBM)</strong>.
            </p>
            <div className="mt-2 inline-flex items-center gap-2 px-3 py-1.5 rounded-md bg-[#eef5f7] border border-[#cbdce1] text-xs font-mono text-[#0f4c5c] max-w-full overflow-x-auto">
              <span className="truncate">{sbmUrl}</span>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 shrink-0">
            <button
              type="button"
              onClick={() => copyText(sbmUrl, 'link')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#0f4c5c] bg-white border border-[#0f4c5c]/40 rounded-md hover:bg-[#eef5f7] transition-colors"
            >
              {copiedLink ? <Check className="w-3.5 h-3.5" /> : <ClipboardCopy className="w-3.5 h-3.5" />}
              <span>{copiedLink ? 'Tersalin' : 'Salin Link'}</span>
            </button>
            <button
              type="button"
              onClick={() => copyText(makeSbmBroadcastText(sbmUrl), 'wa')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-[#0f4c5c] rounded-md hover:bg-[#0a3642] transition-colors"
            >
              {copiedWa ? (
                <Check className="w-3.5 h-3.5" />
              ) : (
                <MessageSquareShare className="w-3.5 h-3.5" />
              )}
              <span>{copiedWa ? 'Pesan WA Disalin' : 'Salin Pesan WA'}</span>
            </button>
            <a
              href="/sbm"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Buka Form /sbm</span>
            </a>
          </div>
        </div>
      </section>

      {/* KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="text-xs text-slate-500">Baru (&lt;24 jam)</div>
          <div
            className={`mt-1 text-2xl font-semibold font-mono tabular-nums ${
              counts.baru > 0 ? 'text-[#b45309]' : 'text-slate-900'
            }`}
          >
            {counts.baru}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="text-xs text-slate-500">Sedang Dicek</div>
          <div className="mt-1 text-2xl font-semibold font-mono tabular-nums text-[#0f4c5c]">
            {counts.dalam_verifikasi}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="text-xs text-slate-500">Sudah Masuk EBS</div>
          <div className="mt-1 text-2xl font-semibold font-mono tabular-nums text-[#15803d]">
            {counts.masuk_ebs}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="text-xs text-slate-500">Total Laporan SBM</div>
          <div className="mt-1 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {reports.length}
          </div>
        </div>
      </section>

      {/* Filters */}
      <section className="bg-white border border-slate-200 rounded-lg p-3.5 flex flex-col md:flex-row gap-3 md:items-center md:justify-between">
        <div className="flex flex-wrap gap-1 bg-slate-100 p-1 rounded-md">
          {(
            [
              ['semua', `Semua (${reports.length})`],
              ['baru', `Baru (${counts.baru})`],
              ['dalam_verifikasi', `Dicek (${counts.dalam_verifikasi})`],
              ['masuk_ebs', `Masuk EBS (${counts.masuk_ebs})`],
              ['discarded', `Tidak Terbukti (${counts.discarded})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilterStatus(key)}
              className={`px-2.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                filterStatus === key
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari tiket, desa, kejadian..."
            className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
          />
        </div>
      </section>

      {/* Report List */}
      {filtered.length === 0 ? (
        <section className="bg-white border border-slate-200 rounded-lg p-10 text-center">
          <p className="text-sm font-medium text-slate-700">
            {reports.length === 0
              ? 'Belum ada laporan masuk dari masyarakat.'
              : 'Tidak ada laporan SBM yang cocok dengan filter.'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {reports.length === 0
              ? 'Salin tautan /sbm atau pesan WhatsApp di atas untuk mulai menyebarkan ke kader & warga.'
              : 'Ubah kata kunci pencarian atau pilih tab "Semua".'}
          </p>
        </section>
      ) : (
        <div className="space-y-3.5">
          {filtered.map((r) => {
            const sigDef = SBM_SIGNAL_MAP[r.sinyalKode as SbmSignalCode];
            const isRumor = r.tingkatKepastian === 'dengar_sepintas';
            const noteVal = noteDrafts[r.id] ?? r.catatanPetugas ?? '';
            const statusColor =
              r.status === 'masuk_ebs'
                ? 'bg-[#ecfdf5] text-[#047857] border-[#a7f3d0]'
                : r.status === 'dalam_verifikasi'
                  ? 'bg-[#eef5f7] text-[#0f4c5c] border-[#cbdce1]'
                  : r.status === 'discarded'
                    ? 'bg-slate-100 text-slate-600 border-slate-200'
                    : 'bg-[#fffbeb] text-[#b45309] border-[#fde68a]';

            return (
              <article
                key={r.id}
                className="bg-white border border-slate-200 rounded-lg p-4 sm:p-5 space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-mono font-semibold text-slate-500">
                        {r.tiketKode}
                      </span>
                      <span className="text-xs text-slate-400">·</span>
                      <span className="text-xs text-slate-500 tabular-nums">{r.tanggalLapor}</span>
                      <span className={`px-2 py-0.5 text-[11px] font-medium rounded border ${statusColor}`}>
                        {SBM_STATUS_LABELS[r.status]}
                      </span>
                      {sigDef?.urgent && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded bg-[#fef2f2] text-[#b91c1c] border border-[#fecaca]">
                          <AlertTriangle className="w-3 h-3" />
                          <span>Prioritas</span>
                        </span>
                      )}
                      <span
                        className={`px-2 py-0.5 text-[11px] font-medium rounded border ${
                          isRumor
                            ? 'bg-[#fffbeb] text-[#92400e] border-[#fde68a]'
                            : 'bg-slate-50 text-slate-700 border-slate-200'
                        }`}
                      >
                        {certaintyLabel(r.tingkatKepastian)}
                      </span>
                    </div>

                    <h3 className="mt-1.5 text-base font-bold text-slate-900 leading-snug">
                      {r.sinyalLabel}
                    </h3>
                    <div className="text-xs text-slate-500 mt-0.5">
                      Pemetaan penyakit EBS: <strong className="text-slate-700">{r.penyakitEbs}</strong>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs text-slate-700 bg-slate-50 rounded-md p-3 border border-slate-100">
                  <div className="flex items-start gap-2">
                    <MapPin className="w-3.5 h-3.5 text-[#0f4c5c] shrink-0 mt-0.5" />
                    <span>{formatSbmLocation(r)}</span>
                  </div>
                  <div className="flex items-start gap-2">
                    <Clock className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5" />
                    <span>
                      Jumlah: <strong>{r.estimasiLabel || 'Tidak tahu'}</strong> · Mulai:{' '}
                      <strong>{r.mulaiKejadian || 'Tidak tahu'}</strong> · Berobat:{' '}
                      <strong>{r.sudahBerobat || 'Tidak tahu'}</strong>
                      {r.adaKematian && (
                        <span className="ml-1.5 font-semibold text-[#b91c1c]">
                          · Ada kematian ({r.kematianJumlah || 1})
                        </span>
                      )}
                    </span>
                  </div>
                  <div className="flex items-start gap-2 md:col-span-2">
                    <User className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5" />
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span>
                        Pelapor: <strong>{r.peranPelapor || 'Warga'}</strong>
                        {r.namaPelapor ? ` — ${r.namaPelapor}` : ' (anonim)'}
                      </span>
                      {r.kontakPelapor && (
                        <span className="inline-flex items-center gap-1 font-mono text-[#0f4c5c]">
                          <Phone className="w-3 h-3" />
                          {r.kontakPelapor}
                        </span>
                      )}
                    </span>
                  </div>
                </div>

                {r.catatan && (
                  <p className="text-xs text-slate-700 leading-relaxed bg-white border border-slate-200 rounded-md px-3 py-2">
                    <strong className="text-slate-800">Keterangan pelapor:</strong> {r.catatan}
                  </p>
                )}

                {/* Officer Note */}
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    maxLength={500}
                    value={noteVal}
                    onChange={(e) =>
                      setNoteDrafts((prev) => ({ ...prev, [r.id]: e.target.value }))
                    }
                    placeholder="Catatan tindak lanjut petugas (mis: sudah hubungi bidan desa...)"
                    className="flex-1 px-3 py-1.5 text-xs border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                  />
                  {noteVal !== (r.catatanPetugas || '') && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() =>
                        onUpdateStatus(r.id, { status: r.status, catatanPetugas: noteVal })
                      }
                      className="px-3 py-1.5 text-xs font-medium text-[#0f4c5c] bg-[#eef5f7] border border-[#cbdce1] rounded-md hover:bg-[#dcecef] shrink-0"
                    >
                      Simpan Catatan
                    </button>
                  )}
                </div>

                {/* Actions */}
                <div className="pt-1 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100">
                  <div className="flex flex-wrap gap-2">
                    {r.status === 'masuk_ebs' && r.linkedEbsId ? (
                      <button
                        type="button"
                        onClick={() => onOpenLinkedEbs(r.linkedEbsId)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#15803d] rounded-md hover:bg-[#166534] transition-colors"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Buka Formulir EBS</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => onCreateEbsFromSbm(r)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0f4c5c] rounded-md hover:bg-[#0a3642] transition-colors disabled:opacity-60"
                      >
                        <FilePlus2 className="w-3.5 h-3.5" />
                        <span>Terima &amp; Buat EBS (SBM)</span>
                      </button>
                    )}

                    {r.status !== 'dalam_verifikasi' && r.status !== 'masuk_ebs' && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() =>
                          onUpdateStatus(r.id, {
                            status: 'dalam_verifikasi',
                            catatanPetugas: noteVal,
                          })
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0f4c5c] bg-white border border-slate-300 rounded-md hover:bg-[#eef5f7]"
                      >
                        <Clock className="w-3.5 h-3.5" />
                        <span>Tandai Sedang Dicek</span>
                      </button>
                    )}

                    {r.status !== 'discarded' && r.status !== 'masuk_ebs' && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() =>
                          onUpdateStatus(r.id, {
                            status: 'discarded',
                            catatanPetugas: noteVal,
                          })
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Tidak Terbukti</span>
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
                          await onDeleteReport(r.id);
                          setConfirmDeleteId(null);
                        }}
                        className="px-2.5 py-1 text-xs font-semibold text-white bg-[#b91c1c] rounded hover:bg-[#991b1b]"
                      >
                        Ya
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-2.5 py-1 text-xs font-medium text-slate-600 bg-slate-100 rounded hover:bg-slate-200"
                      >
                        Batal
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(r.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-slate-500 hover:text-[#b91c1c] rounded-md hover:bg-[#fef2f2] transition-colors"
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
  );
}
