import {
  AlertTriangle,
  ArrowLeft,
  Bone,
  Bug,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Droplets,
  HelpCircle,
  MapPin,
  PawPrint,
  Send,
  ShieldCheck,
  Thermometer,
  Utensils,
  Wind,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  CIMARAGAS_VILLAGE_DIRECTORY,
  SBM_CARE_STATUS_OPTIONS,
  SBM_CERTAINTY_OPTIONS,
  SBM_COUNT_PRESETS,
  SBM_EXTRA_DESA_OPTIONS,
  SBM_ONSET_OPTIONS,
  SBM_REPORTER_ROLE_OPTIONS,
  SBM_RT_OPTIONS,
  SBM_RW_OPTIONS,
  SBM_SIGNALS,
  type SbmSignalCode,
} from '../data/sbmCatalog';
import { submitPublicSbmReport } from '../services/sbmService';
import type { SbmCertainty } from '../types';
import { SearchableSelect } from './SearchableSelect';

const LAST_SUBMIT_KEY = 'sbm_last_submit_ms';
const COOLDOWN_MS = 5000;

function SignalIcon({ code, className }: { code: SbmSignalCode; className?: string }) {
  switch (code) {
    case 'demam_dbd':
      return <Bug className={className} />;
    case 'demam_ruam':
      return <Thermometer className={className} />;
    case 'diare_akut':
    case 'diare_berdarah':
      return <Droplets className={className} />;
    case 'lumpuh_layuh':
      return <Bone className={className} />;
    case 'keracunan_pangan':
      return <Utensils className={className} />;
    case 'gigitan_hewan':
    case 'unggas_mati':
    case 'ternak_mati':
      return <PawPrint className={className} />;
    case 'batuk_flu_berat':
      return <Wind className={className} />;
    case 'kuning_hepatitis':
      return <AlertTriangle className={className} />;
    default:
      return <HelpCircle className={className} />;
  }
}

export function PublicSbmPage() {
  const [sinyalKode, setSinyalKode] = useState<SbmSignalCode | ''>('');
  const [tingkatKepastian, setTingkatKepastian] = useState<SbmCertainty>('melihat');
  const [desa, setDesa] = useState('');
  const [dusun, setDusun] = useState('Tidak tahu');
  const [rw, setRw] = useState('Tidak tahu');
  const [rt, setRt] = useState('Tidak tahu');
  const [patokanLokasi, setPatokanLokasi] = useState('');

  const [estimasiIndex, setEstimasiIndex] = useState(0); // default '1'
  const [adaKematian, setAdaKematian] = useState(false);
  const [kematianJumlah, setKematianJumlah] = useState('1');
  const [mulaiKejadian, setMulaiKejadian] = useState<string>(SBM_ONSET_OPTIONS[0]);
  const [sudahBerobat, setSudahBerobat] = useState<string>(SBM_CARE_STATUS_OPTIONS[2]);

  const [peranPelapor, setPeranPelapor] = useState<string>(SBM_REPORTER_ROLE_OPTIONS[0]);
  const [namaPelapor, setNamaPelapor] = useState('');
  const [kontakPelapor, setKontakPelapor] = useState('');
  const [catatan, setCatatan] = useState('');

  // Honeypot field for simple spam deterrence
  const [websiteHp, setWebsiteHp] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [submitted, setSubmitted] = useState<{
    tiketKode: string;
    tanggalLapor: string;
    sinyalLabel: string;
  } | null>(null);
  const [copiedTicket, setCopiedTicket] = useState(false);

  const desaOptions = useMemo(
    () => [
      ...CIMARAGAS_VILLAGE_DIRECTORY.map((v) => v.desa),
      ...SBM_EXTRA_DESA_OPTIONS,
    ],
    [],
  );

  const dusunOptions = useMemo(() => {
    const matched = CIMARAGAS_VILLAGE_DIRECTORY.find((v) => v.desa === desa);
    if (!matched) return ['Tidak tahu'];
    return ['Tidak tahu', ...matched.dusuns];
  }, [desa]);

  const isSpecialDesa = (SBM_EXTRA_DESA_OPTIONS as ReadonlyArray<string>).includes(desa);

  function resetForm() {
    setSinyalKode('');
    setTingkatKepastian('melihat');
    setDesa('');
    setDusun('Tidak tahu');
    setRw('Tidak tahu');
    setRt('Tidak tahu');
    setPatokanLokasi('');
    setEstimasiIndex(0);
    setAdaKematian(false);
    setKematianJumlah('1');
    setMulaiKejadian(SBM_ONSET_OPTIONS[0]);
    setSudahBerobat(SBM_CARE_STATUS_OPTIONS[2]);
    setPeranPelapor(SBM_REPORTER_ROLE_OPTIONS[0]);
    setNamaPelapor('');
    setKontakPelapor('');
    setCatatan('');
    setWebsiteHp('');
    setErrorMsg('');
    setSubmitted(null);
    setCopiedTicket(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function handleCopyTicket() {
    if (!submitted) return;
    try {
      await navigator.clipboard.writeText(submitted.tiketKode);
      setCopiedTicket(true);
      window.setTimeout(() => setCopiedTicket(false), 2000);
    } catch {
      // Abaikan jika clipboard dibatasi browser
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');

    if (websiteHp.trim()) {
      // Honeypot terisi oleh bot — jangan kirim ke database
      setSubmitted({
        tiketKode: 'SBM-TERKIRIM',
        tanggalLapor: '',
        sinyalLabel: 'Laporan diterima',
      });
      return;
    }

    if (!sinyalKode) {
      setErrorMsg('Pilih dulu kejadian atau gejala yang dilihat/didengar pada bagian 1.');
      return;
    }
    if (!desa) {
      setErrorMsg('Pilih dulu nama Desa (atau pilih "Tidak yakin / belum tahu desa") pada bagian 3.');
      return;
    }

    try {
      const lastMs = Number(localStorage.getItem(LAST_SUBMIT_KEY) || '0');
      if (lastMs && Date.now() - lastMs < COOLDOWN_MS) {
        setErrorMsg('Tunggu beberapa detik sebelum mengirim laporan berikutnya.');
        return;
      }
    } catch {
      // localStorage tidak tersedia — lanjutkan normal
    }

    const preset = SBM_COUNT_PRESETS[estimasiIndex] || SBM_COUNT_PRESETS[0];
    const selectedSignal = SBM_SIGNALS.find((s) => s.code === sinyalKode);

    setSubmitting(true);
    try {
      const res = await submitPublicSbmReport({
        sinyalKode,
        tingkatKepastian,
        desa,
        dusun: isSpecialDesa ? 'Tidak tahu' : dusun || 'Tidak tahu',
        rw: isSpecialDesa ? 'Tidak tahu' : rw || 'Tidak tahu',
        rt: isSpecialDesa ? 'Tidak tahu' : rt || 'Tidak tahu',
        patokanLokasi,
        estimasiJumlah: preset.value,
        estimasiLabel: preset.label,
        adaKematian,
        kematianJumlah: adaKematian ? Math.max(1, Number(kematianJumlah) || 1) : 0,
        mulaiKejadian,
        sudahBerobat,
        peranPelapor,
        namaPelapor,
        kontakPelapor,
        catatan,
      });
      try {
        localStorage.setItem(LAST_SUBMIT_KEY, String(Date.now()));
      } catch {
        // abaikan
      }
      setSubmitted({
        tiketKode: res.tiketKode,
        tanggalLapor: res.tanggalLapor,
        sinyalLabel: selectedSignal?.label || '',
      });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('permission') || msg.includes('PERMISSION_DENIED')) {
        setErrorMsg(
          'Laporan belum bisa disimpan karena isian belum lengkap atau server menolak sementara. Mohon periksa isian Anda lalu coba lagi.',
        );
      } else {
        setErrorMsg(
          msg || 'Gagal mengirim laporan. Periksa koneksi internet Anda lalu coba kembali.',
        );
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#f8fafc] text-slate-900">
      {/* Header */}
      <header className="bg-[#0f4c5c] text-white">
        <div className="max-w-2xl mx-auto px-4 py-5 flex items-center gap-3.5">
          <img
            src="/assets/aistudio/images_50c233df.png"
            alt="Logo UPTD Puskesmas Cimaragas"
            className="w-12 h-12 rounded-full bg-white p-1 object-contain shrink-0"
          />
          <div className="min-w-0">
            <div className="text-xs text-[#cde3e8] font-medium tracking-wide">
              UPTD Puskesmas Cimaragas · Kab. Ciamis
            </div>
            <h1 className="text-lg sm:text-xl font-bold leading-snug">
              Lapor Cepat Kejadian / Penyakit (SBM)
            </h1>
            <p className="text-xs text-[#d9ebf0] mt-0.5">
              Surveilans Berbasis Masyarakat · Gratis &amp; tidak perlu login
            </p>
          </div>
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-4 py-6 pb-14">
        {submitted ? (
          <section className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 text-center shadow-xs">
            <div className="w-14 h-14 mx-auto rounded-full bg-[#ecfdf5] text-[#15803d] flex items-center justify-center">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <h2 className="mt-4 text-xl font-bold text-slate-900">
              Terima kasih, laporan sudah masuk!
            </h2>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed max-w-md mx-auto">
              Tim Surveilans UPTD Puskesmas Cimaragas akan memeriksa dan menindaklanjuti
              laporan Anda dalam waktu <strong>&lt;24 jam</strong>.
            </p>

            <div className="mt-5 p-4 rounded-lg bg-[#eef5f7] border border-[#cbdce1] inline-block w-full max-w-xs">
              <div className="text-xs text-[#0f4c5c] font-medium">Nomor Tiket Laporan</div>
              <div className="mt-1 text-lg font-mono font-bold tracking-wide text-slate-900">
                {submitted.tiketKode}
              </div>
              {submitted.tanggalLapor && (
                <div className="mt-0.5 text-xs text-slate-500">
                  Tanggal: {submitted.tanggalLapor}
                </div>
              )}
              <button
                type="button"
                onClick={handleCopyTicket}
                className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0f4c5c] bg-white border border-[#cbdce1] rounded-md hover:bg-slate-50"
              >
                {copiedTicket ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Nomor Tiket Disalin</span>
                  </>
                ) : (
                  <>
                    <ClipboardCopy className="w-3.5 h-3.5" />
                    <span>Salin Nomor Tiket</span>
                  </>
                )}
              </button>
            </div>

            {submitted.sinyalLabel && (
              <p className="mt-4 text-xs text-slate-500">
                Kejadian dilaporkan: <strong className="text-slate-700">{submitted.sinyalLabel}</strong>
              </p>
            )}

            <div className="mt-6 flex flex-col sm:flex-row gap-3 justify-center">
              <button
                type="button"
                onClick={resetForm}
                className="px-5 py-2.5 text-sm font-semibold text-white bg-[#0f4c5c] rounded-lg hover:bg-[#0a3642] transition-colors"
              >
                Kirim Laporan Lain
              </button>
            </div>
          </section>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-5">
            {/* Reassurance Banner */}
            <div className="bg-[#eef5f7] border border-[#cbdce1] rounded-xl px-4 py-3 text-xs sm:text-sm text-[#0f4c5c] leading-relaxed flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Cukup <strong>klik pilih saja</strong> (sekitar 1 menit). Baru dengar kabar
                sepintas atau belum tahu pasti RT/RW? <strong>Tetap boleh lapor</strong> agar
                petugas bisa mengecek lebih awal.
              </span>
            </div>

            {/* Section 1: Signal Selection */}
            <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
              <div className="flex items-start gap-2.5 mb-3.5">
                <span className="w-6 h-6 rounded-full bg-[#0f4c5c] text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                  1
                </span>
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Ada kejadian atau gejala apa? <span className="text-[#b91c1c]">*</span>
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Pilih satu yang paling mendekati kondisi di lapangan.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {SBM_SIGNALS.map((sig) => {
                  const selected = sinyalKode === sig.code;
                  return (
                    <button
                      key={sig.code}
                      type="button"
                      onClick={() => setSinyalKode(sig.code)}
                      className={`text-left p-3 rounded-lg border transition-all flex items-start gap-3 ${
                        selected
                          ? 'bg-[#eef5f7] border-[#0f4c5c] ring-2 ring-[#0f4c5c]/20'
                          : 'bg-white border-slate-200 hover:border-[#0f4c5c]/60 hover:bg-slate-50'
                      }`}
                    >
                      <span
                        className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                          selected
                            ? 'bg-[#0f4c5c] text-white'
                            : sig.urgent
                              ? 'bg-[#fef2f2] text-[#b91c1c]'
                              : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        <SignalIcon code={sig.code} className="w-4.5 h-4.5" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-start justify-between gap-1.5">
                          <span
                            className={`text-sm font-semibold leading-snug ${
                              selected ? 'text-[#0f4c5c]' : 'text-slate-900'
                            }`}
                          >
                            {sig.label}
                          </span>
                          {sig.urgent && !selected && (
                            <span className="w-2 h-2 rounded-full bg-[#b91c1c] shrink-0 mt-1.5" title="Prioritas cepat" />
                          )}
                        </span>
                        <span className="block text-xs text-slate-500 mt-0.5 leading-snug">
                          {sig.description}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Section 2: Certainty Level */}
            <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
              <div className="flex items-start gap-2.5 mb-3.5">
                <span className="w-6 h-6 rounded-full bg-[#0f4c5c] text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                  2
                </span>
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Dari mana Anda mengetahui kabar ini?
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Membantu petugas menentukan prioritas cek lapangan.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2.5">
                {SBM_CERTAINTY_OPTIONS.map((opt) => {
                  const selected = tingkatKepastian === opt.value;
                  const isRumor = opt.value === 'dengar_sepintas';
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setTingkatKepastian(opt.value)}
                      className={`w-full text-left px-3.5 py-3 rounded-lg border transition-all flex items-center justify-between gap-3 ${
                        selected
                          ? isRumor
                            ? 'bg-[#fffbeb] border-[#b45309] ring-2 ring-[#b45309]/20'
                            : 'bg-[#eef5f7] border-[#0f4c5c] ring-2 ring-[#0f4c5c]/20'
                          : 'bg-white border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div className="min-w-0">
                        <div
                          className={`text-sm font-semibold ${
                            selected
                              ? isRumor
                                ? 'text-[#92400e]'
                                : 'text-[#0f4c5c]'
                              : 'text-slate-900'
                          }`}
                        >
                          {opt.label}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">{opt.hint}</div>
                      </div>
                      <span
                        className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                          selected
                            ? isRumor
                              ? 'border-[#b45309] bg-[#b45309] text-white'
                              : 'border-[#0f4c5c] bg-[#0f4c5c] text-white'
                            : 'border-slate-300'
                        }`}
                      >
                        {selected && <Check className="w-3 h-3" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Section 3: Location (Searchable Cascading Dropdowns) */}
            <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
              <div className="flex items-start gap-2.5 mb-3.5">
                <span className="w-6 h-6 rounded-full bg-[#0f4c5c] text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                  3
                </span>
                <div>
                  <h2 className="text-base font-bold text-slate-900 flex items-center gap-1.5">
                    <MapPin className="w-4 h-4 text-[#0f4c5c]" />
                    <span>Di mana perkiraan lokasinya?</span>
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Ketik untuk mencari cepat. Jika belum yakin dusun/RW/RT, biarkan{' '}
                    <strong>“Tidak tahu”</strong>.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <SearchableSelect
                  label="Desa"
                  required
                  value={desa}
                  options={desaOptions}
                  placeholder="Pilih atau cari Desa..."
                  searchPlaceholder="Ketik nama desa..."
                  onChange={(val) => {
                    setDesa(val);
                    setDusun('Tidak tahu');
                    setRw('Tidak tahu');
                    setRt('Tidak tahu');
                  }}
                />

                <SearchableSelect
                  label="Dusun"
                  value={isSpecialDesa ? 'Tidak tahu' : dusun}
                  options={dusunOptions}
                  disabled={!desa || isSpecialDesa}
                  allowCustom={!isSpecialDesa}
                  customLabelPrefix="Gunakan dusun"
                  placeholder={desa ? 'Pilih atau ketik Dusun...' : 'Pilih Desa dulu'}
                  searchPlaceholder="Cari atau ketik nama dusun..."
                  onChange={setDusun}
                />

                <SearchableSelect
                  label="RW"
                  value={isSpecialDesa ? 'Tidak tahu' : rw}
                  options={SBM_RW_OPTIONS}
                  disabled={!desa || isSpecialDesa}
                  placeholder="Tidak tahu"
                  searchPlaceholder="Cari RW (mis: 03)..."
                  onChange={setRw}
                />

                <SearchableSelect
                  label="RT"
                  value={isSpecialDesa ? 'Tidak tahu' : rt}
                  options={SBM_RT_OPTIONS}
                  disabled={!desa || isSpecialDesa}
                  placeholder="Tidak tahu"
                  searchPlaceholder="Cari RT (mis: 05)..."
                  onChange={setRt}
                />
              </div>

              <div className="mt-3.5">
                <label
                  htmlFor="sbm-patokan"
                  className="block text-sm font-medium text-slate-800 mb-1.5"
                >
                  Patokan singkat lokasi <span className="text-slate-400 font-normal">(opsional)</span>
                </label>
                <input
                  id="sbm-patokan"
                  type="text"
                  maxLength={160}
                  value={patokanLokasi}
                  onChange={(e) => setPatokanLokasi(e.target.value)}
                  placeholder="Contoh: dekat masjid, sebelah SD, gang arah sawah..."
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                />
              </div>
            </section>

            {/* Section 4: Quick Details */}
            <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
              <div className="flex items-start gap-2.5">
                <span className="w-6 h-6 rounded-full bg-[#0f4c5c] text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                  4
                </span>
                <div>
                  <h2 className="text-base font-bold text-slate-900">Gambaran singkat</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Cukup pilih perkiraan yang Anda tahu.
                  </p>
                </div>
              </div>

              <div>
                <div className="text-sm font-medium text-slate-800 mb-2">
                  Perkiraan berapa orang / hewan yang terkena?
                </div>
                <div className="flex flex-wrap gap-2">
                  {SBM_COUNT_PRESETS.map((p, idx) => {
                    const active = estimasiIndex === idx;
                    return (
                      <button
                        key={p.label}
                        type="button"
                        onClick={() => setEstimasiIndex(idx)}
                        className={`px-4 py-2 text-sm font-medium rounded-lg border transition-colors ${
                          active
                            ? 'bg-[#0f4c5c] text-white border-[#0f4c5c]'
                            : 'bg-white text-slate-700 border-slate-300 hover:border-[#0f4c5c]'
                        }`}
                      >
                        {p.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="text-sm font-medium text-slate-800 mb-2">
                  Kapan mulai terjadi?
                </div>
                <div className="flex flex-wrap gap-2">
                  {SBM_ONSET_OPTIONS.map((opt) => {
                    const active = mulaiKejadian === opt;
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setMulaiKejadian(opt)}
                        className={`px-3.5 py-2 text-sm font-medium rounded-lg border transition-colors ${
                          active
                            ? 'bg-[#0f4c5c] text-white border-[#0f4c5c]'
                            : 'bg-white text-slate-700 border-slate-300 hover:border-[#0f4c5c]'
                        }`}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <div className="text-sm font-medium text-slate-800 mb-2">
                    Apakah ada yang meninggal?
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setAdaKematian(false)}
                      className={`flex-1 px-3 py-2 text-sm font-medium rounded-lg border transition-colors ${
                        !adaKematian
                          ? 'bg-[#0f4c5c] text-white border-[#0f4c5c]'
                          : 'bg-white text-slate-700 border-slate-300 hover:border-[#0f4c5c]'
                      }`}
                    >
                      Tidak / tidak tahu
                    </button>
                    <button
                      type="button"
                      onClick={() => setAdaKematian(true)}
                      className={`px-4 py-2 text-sm font-medium rounded-lg border transition-colors ${
                        adaKematian
                          ? 'bg-[#b91c1c] text-white border-[#b91c1c]'
                          : 'bg-white text-slate-700 border-slate-300 hover:border-[#b91c1c]'
                      }`}
                    >
                      Ya
                    </button>
                  </div>
                  {adaKematian && (
                    <div className="mt-2 flex items-center gap-2">
                      <label htmlFor="sbm-meninggal" className="text-xs text-slate-600">
                        Perkiraan jumlah:
                      </label>
                      <input
                        id="sbm-meninggal"
                        type="number"
                        min={1}
                        max={100}
                        value={kematianJumlah}
                        onChange={(e) => setKematianJumlah(e.target.value)}
                        className="w-20 px-2.5 py-1.5 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#b91c1c]"
                      />
                    </div>
                  )}
                </div>

                <div>
                  <div className="text-sm font-medium text-slate-800 mb-2">
                    Sudah berobat ke faskes?
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {SBM_CARE_STATUS_OPTIONS.map((opt) => {
                      const active = sudahBerobat === opt;
                      return (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => setSudahBerobat(opt)}
                          className={`flex-1 px-3 py-2 text-sm font-medium rounded-lg border transition-colors ${
                            active
                              ? 'bg-[#0f4c5c] text-white border-[#0f4c5c]'
                              : 'bg-white text-slate-700 border-slate-300 hover:border-[#0f4c5c]'
                          }`}
                        >
                          {opt}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </section>

            {/* Section 5: Optional Reporter Identity */}
            <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
              <div className="flex items-start gap-2.5">
                <span className="w-6 h-6 rounded-full bg-[#0f4c5c] text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                  5
                </span>
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Data pelapor <span className="text-slate-400 font-normal text-sm">(opsional)</span>
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Boleh dikosongkan. Jika diisi, hanya petugas Puskesmas yang bisa melihatnya.
                  </p>
                </div>
              </div>

              <div>
                <div className="text-sm font-medium text-slate-800 mb-2">Anda melapor sebagai</div>
                <div className="flex flex-wrap gap-2">
                  {SBM_REPORTER_ROLE_OPTIONS.map((role) => {
                    const active = peranPelapor === role;
                    return (
                      <button
                        key={role}
                        type="button"
                        onClick={() => setPeranPelapor(role)}
                        className={`px-3 py-1.5 text-xs sm:text-sm font-medium rounded-lg border transition-colors ${
                          active
                            ? 'bg-[#eef5f7] text-[#0f4c5c] border-[#0f4c5c]'
                            : 'bg-white text-slate-700 border-slate-300 hover:border-[#0f4c5c]'
                        }`}
                      >
                        {role}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label
                    htmlFor="sbm-nama"
                    className="block text-sm font-medium text-slate-800 mb-1.5"
                  >
                    Nama Anda (opsional)
                  </label>
                  <input
                    id="sbm-nama"
                    type="text"
                    maxLength={80}
                    value={namaPelapor}
                    onChange={(e) => setNamaPelapor(e.target.value)}
                    placeholder="Boleh nama panggilan / kosongkan"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="sbm-hp"
                    className="block text-sm font-medium text-slate-800 mb-1.5"
                  >
                    No. HP / WA (opsional)
                  </label>
                  <input
                    id="sbm-hp"
                    type="tel"
                    inputMode="tel"
                    maxLength={30}
                    value={kontakPelapor}
                    onChange={(e) => setKontakPelapor(e.target.value)}
                    placeholder="Agar mudah dikonfirmasi petugas"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="sbm-catatan"
                  className="block text-sm font-medium text-slate-800 mb-1.5"
                >
                  Catatan tambahan <span className="text-slate-400 font-normal">(opsional)</span>
                </label>
                <textarea
                  id="sbm-catatan"
                  rows={3}
                  maxLength={500}
                  value={catatan}
                  onChange={(e) => setCatatan(e.target.value)}
                  placeholder="Contoh: gejala yang terlihat, acara makan bersama kemarin, dll. (Jangan tulis NIK pasien)"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  Demi privasi bersama, jangan menuliskan NIK atau data sensitif pasien di sini.
                </p>
              </div>
            </section>

            {/* Hidden honeypot for spam bots */}
            <div aria-hidden="true" className="hidden">
              <label htmlFor="sbm-website-hp">Website</label>
              <input
                id="sbm-website-hp"
                type="text"
                tabIndex={-1}
                autoComplete="off"
                value={websiteHp}
                onChange={(e) => setWebsiteHp(e.target.value)}
              />
            </div>

            {errorMsg && (
              <div className="px-4 py-3 text-sm text-[#b91c1c] bg-[#fef2f2] border border-[#fecaca] rounded-lg flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3.5 px-5 text-base font-semibold text-white bg-[#0f4c5c] rounded-xl hover:bg-[#0a3642] transition-colors flex items-center justify-center gap-2 shadow-sm disabled:opacity-60"
            >
              <Send className="w-4.5 h-4.5" />
              <span>{submitting ? 'Mengirim laporan...' : 'Kirim Laporan Sekarang'}</span>
            </button>
          </form>
        )}

        <footer className="mt-8 pt-5 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <span>UPTD Puskesmas Cimaragas · Sistem Surveilans Berbasis Masyarakat (SBM)</span>
          <a
            href="/"
            className="inline-flex items-center gap-1 text-[#0f4c5c] hover:underline font-medium"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Halaman Petugas</span>
          </a>
        </footer>
      </main>
    </div>
  );
}
