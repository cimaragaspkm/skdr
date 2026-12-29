import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Minus,
  Plus,
  Send,
  Stethoscope,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { PMB_DISEASE_OPTIONS, PMB_QUICK_DISEASE_NAMES } from '../data/pmbCatalog';
import { CIMARAGAS_VILLAGE_DIRECTORY, SBM_EXTRA_DESA_OPTIONS } from '../data/sbmCatalog';
import { submitPublicPmbReport } from '../services/pmbService';
import { isoDateToDmy } from '../utils/fileParser';
import { SearchableSelect } from './SearchableSelect';
import { SearchSelect } from './SearchSelect';

const PMB_PROFILE_KEY = 'pmb_last_profile_v1';
const LAST_SUBMIT_KEY = 'pmb_last_submit_ms';
const COOLDOWN_MS = 4000;

interface DraftPatient {
  id: string;
  nama: string;
  jk: 'L' | 'P' | '';
  umurTahun: string;
  umurBulan: string;
  penyakit: string;
  desa: string;
  keluhan: string;
}

export function PublicPmbPage() {
  const [namaPmb, setNamaPmb] = useState('');
  const [desa, setDesa] = useState('');
  const [namaBidan, setNamaBidan] = useState('');
  const [kontakBidan, setKontakBidan] = useState('');
  const [tanggalIso, setTanggalIso] = useState(() => new Date().toISOString().slice(0, 10));

  const [mode, setMode] = useState<'ringkas' | 'pasien'>('ringkas');
  const [totalKunjungan, setTotalKunjungan] = useState(0);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [patients, setPatients] = useState<DraftPatient[]>([]);
  const [catatan, setCatatan] = useState('');
  const [websiteHp, setWebsiteHp] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [submitted, setSubmitted] = useState<{
    tiketKode: string;
    tanggalLaporan: string;
    totalKunjungan: number;
    totalKasus: number;
  } | null>(null);
  const [copiedTicket, setCopiedTicket] = useState(false);

  const desaOptions = useMemo(
    () => [
      ...CIMARAGAS_VILLAGE_DIRECTORY.map((v) => v.desa),
      ...SBM_EXTRA_DESA_OPTIONS.slice(0, 1),
    ],
    [],
  );

  // Ingat identitas PMB terakhir di HP bidan agar kunjungan berikutnya tinggal tap-tap saja
  useEffect(() => {
    try {
      const saved = localStorage.getItem(PMB_PROFILE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as {
          namaPmb?: string;
          desa?: string;
          namaBidan?: string;
          kontakBidan?: string;
        };
        if (parsed.namaPmb) setNamaPmb(parsed.namaPmb);
        if (parsed.desa) setDesa(parsed.desa);
        if (parsed.namaBidan) setNamaBidan(parsed.namaBidan);
        if (parsed.kontakBidan) setKontakBidan(parsed.kontakBidan);
      }
    } catch {
      // abaikan
    }
  }, []);

  const totalDiseaseTaps = useMemo(
    () => Object.values(counts).reduce((sum, n) => sum + (n || 0), 0),
    [counts],
  );

  function bumpDisease(skdrName: string, delta: number) {
    setCounts((prev) => {
      const next = Math.max(0, Math.min(200, (prev[skdrName] || 0) + delta));
      const copy = { ...prev };
      if (next === 0) delete copy[skdrName];
      else copy[skdrName] = next;
      return copy;
    });
    if (delta > 0 && totalKunjungan < totalDiseaseTaps + 1) {
      setTotalKunjungan(totalDiseaseTaps + 1);
    }
  }

  function addPatientRow(presetDisease = 'ISPA') {
    setPatients((prev) => [
      ...prev,
      {
        id: `p_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        nama: '',
        jk: '',
        umurTahun: '',
        umurBulan: '',
        penyakit: presetDisease,
        desa,
        keluhan: '',
      },
    ]);
  }

  function updatePatient(id: string, patch: Partial<DraftPatient>) {
    setPatients((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  }

  function removePatient(id: string) {
    setPatients((prev) => prev.filter((p) => p.id !== id));
  }

  function resetCounters() {
    setTotalKunjungan(0);
    setCounts({});
    setPatients([]);
    setCatatan('');
    setSubmitted(null);
    setErrorMsg('');
    setCopiedTicket(false);
    setTanggalIso(new Date().toISOString().slice(0, 10));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function handleCopyTicket() {
    if (!submitted) return;
    try {
      await navigator.clipboard.writeText(submitted.tiketKode);
      setCopiedTicket(true);
      window.setTimeout(() => setCopiedTicket(false), 2000);
    } catch {
      // abaikan
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');

    if (websiteHp.trim()) {
      setSubmitted({
        tiketKode: 'PMB-TERKIRIM',
        tanggalLaporan: isoDateToDmy(tanggalIso),
        totalKunjungan,
        totalKasus: totalDiseaseTaps,
      });
      return;
    }

    if (!namaPmb.trim()) {
      setErrorMsg('Isi nama PMB / Bidan Praktik terlebih dahulu.');
      return;
    }
    if (!desa.trim()) {
      setErrorMsg('Pilih desa lokasi PMB terlebih dahulu.');
      return;
    }

    try {
      const lastMs = Number(localStorage.getItem(LAST_SUBMIT_KEY) || '0');
      if (lastMs && Date.now() - lastMs < COOLDOWN_MS) {
        setErrorMsg('Tunggu beberapa detik sebelum mengirim laporan berikutnya.');
        return;
      }
    } catch {
      // abaikan
    }

    const cleanPatients = patients
      .filter((p) => p.nama.trim() || p.penyakit.trim())
      .map((p) => ({
        nama: p.nama.trim(),
        jk: p.jk,
        umurTahun: Math.max(0, Math.min(150, Math.round(Number(p.umurTahun) || 0))),
        umurBulan: Math.max(0, Math.min(11, Math.round(Number(p.umurBulan) || 0))),
        penyakit: p.penyakit.trim() || 'ISPA',
        desa: p.desa.trim() || desa,
        keluhan: p.keluhan.trim(),
      }));

    // Gabungkan hitungan tap-tap dengan daftar pasien (bila ada penyakit dari pasien yg belum diketuk)
    const mergedCounts: Record<string, number> = { ...counts };
    const patientDiseaseCount = new Map<string, number>();
    for (const p of cleanPatients) {
      patientDiseaseCount.set(p.penyakit, (patientDiseaseCount.get(p.penyakit) || 0) + 1);
    }
    for (const [penyakit, cnt] of patientDiseaseCount.entries()) {
      if ((mergedCounts[penyakit] || 0) < cnt) {
        mergedCounts[penyakit] = cnt;
      }
    }

    const effectiveTotal = Math.max(
      totalKunjungan,
      Object.values(mergedCounts).reduce((a, b) => a + b, 0),
      cleanPatients.length,
    );

    if (effectiveTotal === 0 && cleanPatients.length === 0 && !catatan.trim()) {
      setErrorMsg('Isi minimal Total Kunjungan hari ini (atau tekan + pada penyakit / tambah pasien).');
      return;
    }

    setSubmitting(true);
    try {
      const tanggalLaporan = isoDateToDmy(tanggalIso);
      const res = await submitPublicPmbReport({
        tanggalLaporan,
        namaPmb: namaPmb.trim(),
        desa: desa.trim(),
        totalKunjungan: effectiveTotal,
        counts: mergedCounts,
        patients: cleanPatients,
        catatan,
        namaBidan,
        kontakBidan,
      });

      try {
        localStorage.setItem(
          PMB_PROFILE_KEY,
          JSON.stringify({
            namaPmb: namaPmb.trim(),
            desa: desa.trim(),
            namaBidan: namaBidan.trim(),
            kontakBidan: kontakBidan.trim(),
          }),
        );
        localStorage.setItem(LAST_SUBMIT_KEY, String(Date.now()));
      } catch {
        // abaikan
      }

      setSubmitted({
        tiketKode: res.tiketKode,
        tanggalLaporan: res.tanggalLaporan,
        totalKunjungan: effectiveTotal,
        totalKasus: Object.values(mergedCounts).reduce((a, b) => a + b, 0),
      });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      setErrorMsg(
        msg.includes('permission') || msg.includes('PERMISSION_DENIED')
          ? 'Laporan belum bisa disimpan. Periksa kelengkapan isian lalu coba lagi.'
          : msg || 'Gagal mengirim laporan. Periksa koneksi internet Anda lalu coba kembali.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#f8fafc] text-slate-900">
      <header className="bg-[#0f4c5c] text-white">
        <div className="max-w-2xl mx-auto px-4 py-5 flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-full bg-white text-[#0f4c5c] flex items-center justify-center shrink-0">
            <Stethoscope className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <div className="text-xs text-[#cde3e8] font-medium tracking-wide">
              UPTD Puskesmas Cimaragas · Jejaring PMB / Bidan Desa
            </div>
            <h1 className="text-lg sm:text-xl font-bold leading-snug">
              Lapor Cepat Tap-Tap PMB
            </h1>
            <p className="text-xs text-[#d9ebf0] mt-0.5">
              Cukup tekan + / − kurang dari 1 menit · Nama PMB tersimpan otomatis di HP
            </p>
          </div>
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-4 py-5 pb-14">
        {submitted ? (
          <section className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 text-center shadow-xs">
            <div className="w-14 h-14 mx-auto rounded-full bg-[#ecfdf5] text-[#15803d] flex items-center justify-center">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <h2 className="mt-4 text-xl font-bold text-slate-900">
              Laporan PMB terkirim, terima kasih Ibu!
            </h2>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed max-w-md mx-auto">
              Total kunjungan <strong>{submitted.totalKunjungan}</strong> ({submitted.totalKasus}{' '}
              kasus SKDR) tanggal <strong>{submitted.tanggalLaporan}</strong> sudah masuk ke kotak
              masuk petugas surveilans.
            </p>

            <div className="mt-5 p-4 rounded-lg bg-[#eef5f7] border border-[#cbdce1] inline-block w-full max-w-xs">
              <div className="text-xs text-[#0f4c5c] font-medium">Nomor Tiket</div>
              <div className="mt-1 text-lg font-mono font-bold text-slate-900">
                {submitted.tiketKode}
              </div>
              <button
                type="button"
                onClick={handleCopyTicket}
                className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0f4c5c] bg-white border border-[#cbdce1] rounded-md hover:bg-slate-50"
              >
                {copiedTicket ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Disalin</span>
                  </>
                ) : (
                  <>
                    <ClipboardCopy className="w-3.5 h-3.5" />
                    <span>Salin Nomor Tiket</span>
                  </>
                )}
              </button>
            </div>

            <div className="mt-6">
              <button
                type="button"
                onClick={resetCounters}
                className="px-5 py-2.5 text-sm font-semibold text-white bg-[#0f4c5c] rounded-lg hover:bg-[#0a3642]"
              >
                Isi Laporan Hari / Tanggal Lain
              </button>
            </div>
          </section>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Identitas PMB */}
            <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-3.5">
              <div className="text-sm font-bold text-slate-900">1. Identitas PMB / Bidan Desa</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="pmb-nama" className="block text-xs font-medium text-slate-700 mb-1">
                    Nama PMB / Bidan Praktik <span className="text-[#b91c1c]">*</span>
                  </label>
                  <input
                    id="pmb-nama"
                    type="text"
                    maxLength={100}
                    value={namaPmb}
                    onChange={(e) => setNamaPmb(e.target.value)}
                    placeholder="Contoh: PMB Bd. Siti Aminah"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                    required
                  />
                </div>
                <SearchableSelect
                  label="Desa"
                  required
                  value={desa}
                  options={desaOptions}
                  placeholder="Pilih desa..."
                  searchPlaceholder="Cari desa..."
                  onChange={setDesa}
                />
                <div>
                  <label htmlFor="pmb-tgl" className="block text-xs font-medium text-slate-700 mb-1">
                    Tanggal Laporan
                  </label>
                  <input
                    id="pmb-tgl"
                    type="date"
                    value={tanggalIso}
                    onChange={(e) => setTanggalIso(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                  />
                </div>
                <div>
                  <label htmlFor="pmb-hp" className="block text-xs font-medium text-slate-700 mb-1">
                    No. WA Bidan (opsional)
                  </label>
                  <input
                    id="pmb-hp"
                    type="tel"
                    inputMode="tel"
                    maxLength={30}
                    value={kontakBidan}
                    onChange={(e) => setKontakBidan(e.target.value)}
                    placeholder="08..."
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                  />
                </div>
              </div>
              <p className="text-[11px] text-slate-500">
                Nama PMB &amp; desa akan tersimpan otomatis di HP ini agar lain kali tinggal tap saja.
              </p>
            </section>

            {/* Mode Switch */}
            <div className="flex gap-1.5 bg-slate-200/70 p-1 rounded-xl">
              <button
                type="button"
                onClick={() => setMode('ringkas')}
                className={`flex-1 py-2.5 text-xs sm:text-sm font-semibold rounded-lg transition-colors ${
                  mode === 'ringkas'
                    ? 'bg-white text-[#0f4c5c] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Tap-Tap Jumlah (Tercepat)
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('pasien');
                  if (patients.length === 0) addPatientRow('ISPA');
                }}
                className={`flex-1 py-2.5 text-xs sm:text-sm font-semibold rounded-lg transition-colors ${
                  mode === 'pasien'
                    ? 'bg-white text-[#0f4c5c] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                + Nama Pasien ({patients.length})
              </button>
            </div>

            {/* Total Kunjungan Card */}
            <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <div className="text-sm font-bold text-slate-900">
                    Total Semua Kunjungan Hari Ini
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Termasuk KB, ANC, imunisasi, dan berobat umum (untuk kode X Laporan W2).
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    aria-label="Kurangi total kunjungan"
                    onClick={() => setTotalKunjungan((v) => Math.max(0, v - 1))}
                    className="w-11 h-11 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 flex items-center justify-center active:scale-95"
                  >
                    <Minus className="w-5 h-5" />
                  </button>
                  <input
                    type="number"
                    min={0}
                    max={500}
                    aria-label="Total kunjungan"
                    value={totalKunjungan}
                    onChange={(e) =>
                      setTotalKunjungan(Math.max(0, Math.min(500, Math.round(Number(e.target.value) || 0))))
                    }
                    className="w-20 h-11 text-center text-xl font-mono font-bold border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                  />
                  <button
                    type="button"
                    aria-label="Tambah total kunjungan"
                    onClick={() => setTotalKunjungan((v) => Math.min(500, v + 1))}
                    className="w-11 h-11 rounded-lg bg-[#0f4c5c] hover:bg-[#0a3642] text-white flex items-center justify-center active:scale-95"
                  >
                    <Plus className="w-5 h-5" />
                  </button>
                </div>
              </div>
            </section>

            {mode === 'ringkas' ? (
              <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div>
                    <div className="text-sm font-bold text-slate-900">
                      2. Tap Penyakit yang Ditemukan
                    </div>
                    <p className="text-xs text-slate-500">
                      Biarkan 0 jika tidak ada kasus. Total kasus terketuk:{' '}
                      <strong className="text-[#0f4c5c] font-mono">{totalDiseaseTaps}</strong>
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {PMB_DISEASE_OPTIONS.map((d) => {
                    const val = counts[d.skdrName] || 0;
                    const active = val > 0;
                    return (
                      <div
                        key={d.kodeW2}
                        className={`rounded-xl border p-2.5 transition-all flex flex-col justify-between gap-2 ${
                          active
                            ? d.urgent
                              ? 'bg-[#fef2f2] border-[#b91c1c]'
                              : 'bg-[#eef5f7] border-[#0f4c5c]'
                            : 'bg-white border-slate-200'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-[10px] font-mono text-slate-400">
                              {d.kodeW2}
                            </span>
                            {d.urgent && (
                              <span
                                className="w-2 h-2 rounded-full bg-[#b91c1c]"
                                title="Perlu perhatian cepat"
                              />
                            )}
                          </div>
                          <div className="text-xs sm:text-sm font-semibold text-slate-900 leading-tight mt-0.5">
                            {d.shortLabel}
                          </div>
                        </div>
                        <div className="flex items-center justify-between gap-1">
                          <button
                            type="button"
                            onClick={() => bumpDisease(d.skdrName, -1)}
                            disabled={val === 0}
                            aria-label={`Kurangi ${d.shortLabel}`}
                            className="w-8 h-8 rounded-md bg-white border border-slate-200 flex items-center justify-center text-slate-700 disabled:opacity-35 active:scale-95"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span
                            className={`text-lg font-mono font-bold tabular-nums ${
                              active ? (d.urgent ? 'text-[#b91c1c]' : 'text-[#0f4c5c]') : 'text-slate-400'
                            }`}
                          >
                            {val}
                          </span>
                          <button
                            type="button"
                            onClick={() => bumpDisease(d.skdrName, 1)}
                            aria-label={`Tambah ${d.shortLabel}`}
                            className={`w-8 h-8 rounded-md flex items-center justify-center text-white active:scale-95 ${
                              d.urgent && active ? 'bg-[#b91c1c]' : 'bg-[#0f4c5c]'
                            }`}
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            ) : (
              <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold text-slate-900">
                      Daftar Pasien Singkat (Opsional)
                    </div>
                    <p className="text-xs text-slate-500">
                      Boleh pakai inisial saja (mis: <strong>An. R</strong>). Jangan tulis NIK.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => addPatientRow('ISPA')}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-[#0f4c5c] bg-[#eef5f7] border border-[#cbdce1] rounded-lg"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>Tambah</span>
                  </button>
                </div>

                {patients.map((p, idx) => (
                  <div
                    key={p.id}
                    className="p-3 rounded-lg border border-slate-200 bg-slate-50/70 space-y-2.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-600">Pasien #{idx + 1}</span>
                      <button
                        type="button"
                        onClick={() => removePatient(p.id)}
                        className="text-slate-400 hover:text-[#b91c1c] p-1"
                        aria-label="Hapus baris pasien"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input
                        type="text"
                        maxLength={80}
                        value={p.nama}
                        onChange={(e) => updatePatient(p.id, { nama: e.target.value })}
                        placeholder="Nama / inisial pasien"
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
                      />
                      <div className="flex gap-1.5">
                        {(['L', 'P'] as const).map((g) => (
                          <button
                            key={g}
                            type="button"
                            onClick={() => updatePatient(p.id, { jk: g })}
                            className={`flex-1 py-2 text-xs font-bold rounded-md border ${
                              p.jk === g
                                ? 'bg-[#0f4c5c] text-white border-[#0f4c5c]'
                                : 'bg-white text-slate-700 border-slate-300'
                            }`}
                          >
                            {g === 'L' ? 'Laki-laki' : 'Perempuan'}
                          </button>
                        ))}
                      </div>
                      <div className="flex gap-2">
                        <input
                          type="number"
                          min={0}
                          max={150}
                          value={p.umurTahun}
                          onChange={(e) => updatePatient(p.id, { umurTahun: e.target.value })}
                          placeholder="Thn"
                          className="w-1/2 px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
                        />
                        <input
                          type="number"
                          min={0}
                          max={11}
                          value={p.umurBulan}
                          onChange={(e) => updatePatient(p.id, { umurBulan: e.target.value })}
                          placeholder="Bln"
                          className="w-1/2 px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
                        />
                      </div>
                      <SearchSelect
                        value={p.penyakit}
                        onChange={(e) => updatePatient(p.id, { penyakit: e.target.value })}
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
                      >
                        {PMB_QUICK_DISEASE_NAMES.map((name) => (
                          <option key={name} value={name}>
                            {name}
                          </option>
                        ))}
                      </SearchSelect>
                    </div>
                  </div>
                ))}
              </section>
            )}

            {/* Catatan opsional */}
            <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
              <label htmlFor="pmb-catatan" className="block text-sm font-bold text-slate-900 mb-1">
                Catatan singkat <span className="text-slate-400 font-normal text-xs">(opsional)</span>
              </label>
              <textarea
                id="pmb-catatan"
                rows={2}
                maxLength={500}
                value={catatan}
                onChange={(e) => setCatatan(e.target.value)}
                placeholder="Mis: ada 2 anak demam beruntun di Dusun Sirnarasa, atau kirim foto buku lewat WA..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
              />
              <p className="mt-1.5 text-[11px] text-slate-500">
                Lebih nyaman kirim foto buku kunjungan lewat WA? Tetap boleh Bu — petugas akan
                membacanya otomatis menjadi tabel di sistem.
              </p>
            </section>

            {/* Hidden honeypot */}
            <div aria-hidden="true" className="hidden">
              <label htmlFor="pmb-website-hp">Website</label>
              <input
                id="pmb-website-hp"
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
              <span>{submitting ? 'Mengirim laporan...' : 'Kirim Laporan PMB'}</span>
            </button>
          </form>
        )}

        <footer className="mt-8 pt-4 border-t border-slate-200 flex items-center justify-between gap-2 text-xs text-slate-500">
          <span>UPTD Puskesmas Cimaragas · Jejaring PMB</span>
          <a href="/" className="inline-flex items-center gap-1 text-[#0f4c5c] hover:underline font-medium">
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Halaman Petugas</span>
          </a>
        </footer>
      </main>
    </div>
  );
}
