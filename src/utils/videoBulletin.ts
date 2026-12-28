import type { SkdrCaseRecord, UnitProfile, W2ReportDoc } from '../types';
import {
  EMPTY_REGION_OVERRIDES,
  OFFICIAL_VILLAGES,
  classifyCasesRegions,
  summarizeRegionCounts,
  type RegionOverridesState,
} from './regionClassifier';
import { getEpiWeekFromDmy, getEpiWeekFromYearWeek, sumDailyVisits } from './w2Report';

export type VideoAspectRatio = '9:16' | '16:9';
export type NarrationTone = 'edukatif' | 'resmi' | 'ringkas';

export interface LinkedTrendHighlight {
  judul: string;
  ringkasanEksekutif: string;
  poinTemuan: string[];
  sinyalKewaspadaan: string;
  sudutCeritaVideo: string;
}

export interface SafeBulletinOptions {
  targetWeekKey: string; // 'ALL' or 'YYYY-WNN'
  includeDesaAggregate: boolean; // default false; even when true, hides cells < 3 in public mode
  includeW2Visits: boolean;
  tone: NarrationTone;
  aspectRatio: VideoAspectRatio;
  fps: 30 | 60;
  regionOverrides?: RegionOverridesState;
}

export interface SafeDiseaseRow {
  penyakit: string;
  jumlah: number;
  persen: number;
}

export interface SafeWeeklyPoint {
  weekKey: string;
  label: string; // "W50"
  rentang: string; // "13-12 s.d. 19-12-2026"
  totalKasus: number;
  totalKunjunganX: number | null;
}

export interface SafeDesaRow {
  wilayah: string;
  jumlah: number;
}

/**
 * Struktur data AGREGAT AMAN PUBLIK.
 * Secara desain tidak memiliki kolom nama pasien, NIK, No. eRM, alamat rumah, RT/RW,
 * nomor HP, ataupun tanggal periksa individu.
 */
export interface SafeBulletinDataset {
  unitNama: string;
  kecamatan: string;
  kabKota: string;
  provinsi: string;
  periodeLabel: string;
  periodeSingkat: string;
  mingguFokus: string;
  isAllWeeks: boolean;
  totalKasusSkdr: number;
  totalKunjunganW2X: number | null;
  proporsiKasusPersen: number | null;
  perubahanVsMingguLalu: {
    sebelumnyaLabel: string;
    sebelumnyaKasus: number;
    selisih: number;
    persen: number | null;
    arah: 'naik' | 'turun' | 'tetap';
  } | null;
  distribusiPenyakit: SafeDiseaseRow[];
  trenMingguan: SafeWeeklyPoint[];
  sebaranWilayah: SafeDesaRow[]; // agregat aman publik (>= 3 kasus per wilayah)
  sebaran5DesaLengkap: SafeDesaRow[]; // rincian 5 desa resmi (untuk mode internal PDF)
  kasusLuarWilayah: number;
  kasusAlamatBelumLengkap: number;
  catatanKlarifikasiWilayah: string;
  jumlahWilayahDisamarkan: number;
  pesanPencegahan: string[];
  pernyataanPrivasi: string;
}

const MIN_PUBLIC_CELL_SIZE = 3;

const DISEASE_PREVENTION_TIPS: Array<{ match: RegExp; tip: string }> = [
  {
    match: /diare|disentri|kolera|tifoid|typhoid/i,
    tip: 'Biasakan cuci tangan pakai sabun dengan air mengalir, konsumsi air minum matang, serta jaga kebersihan makanan dan jamban.',
  },
  {
    match: /ispa|ili|influenza|pnemonia|pneumonia|covid|batuk/i,
    tip: 'Gunakan masker bila sedang batuk atau pilek, terapkan etika batuk, perbanyak istirahat, dan pastikan ventilasi rumah tetap baik.',
  },
  {
    match: /dengue|dbd|dhf|chikungunya|malaria/i,
    tip: 'Lakukan pemberantasan sarang nyamuk tiga M plus secara rutin setiap minggu agar tidak ada genangan air di sekitar rumah.',
  },
  {
    match: /campak|hfmd|tangan kaki mulut|difteri|pertusis/i,
    tip: 'Lengkapi imunisasi rutin sesuai jadwal di posyandu atau puskesmas dan hindari kontak erat bila anak mengalami demam disertai ruam.',
  },
  {
    match: /rabies|ghpr|gigitan hewan/i,
    tip: 'Jika digigit hewan penular rabies, segera cuci luka dengan sabun dan air mengalir selama lima belas menit lalu periksa ke fasilitas kesehatan.',
  },
  {
    match: /leptospirosis|jaundice|ikter/i,
    tip: 'Gunakan alas kaki saat beraktivitas di lingkungan lembap atau banjir dan jaga kebersihan lingkungan agar bebas dari tikus.',
  },
];

function getWeekSortValue(key: string): number {
  const m = key.match(/^(\d{4})-W(\d{1,2})$/);
  if (!m) return 0;
  return Number(m[1]) * 100 + Number(m[2]);
}

function formatReadableUnitName(raw: string): string {
  const cleaned = (raw || 'Puskesmas').trim();
  return cleaned
    .replace(/^PKM\.?\s*/i, 'Puskesmas ')
    .replace(/\b([A-Z]{2,})\b/g, (word) => {
      if (['UPTD', 'SKDR', 'EBS', 'KLB', 'DBD', 'ISPA', 'ILI', 'W2'].includes(word)) return word;
      return word.charAt(0) + word.slice(1).toLowerCase();
    });
}

function normalizeLocationLabel(raw: string): string {
  const cleaned = (raw || '').trim();
  if (!cleaned) return '';
  return cleaned
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function getPreventionTips(topDiseases: SafeDiseaseRow[]): string[] {
  const tips: string[] = [];
  for (const d of topDiseases.slice(0, 3)) {
    const found = DISEASE_PREVENTION_TIPS.find((t) => t.match.test(d.penyakit));
    if (found && !tips.includes(found.tip)) {
      tips.push(found.tip);
    }
  }
  if (tips.length === 0) {
    tips.push(
      'Terapkan perilaku hidup bersih dan sehat setiap hari, makan makanan bergizi, istirahat cukup, dan segera periksakan diri ke puskesmas bila mengalami keluhan.',
    );
  }
  if (tips.length < 2) {
    tips.push(
      'Bila muncul demam, lemas, atau gejala yang memberat, segera berkunjung ke puskesmas atau fasilitas kesehatan terdekat agar ditangani lebih cepat.',
    );
  }
  return tips;
}

export function buildSafeBulletinDataset(
  cases: SkdrCaseRecord[],
  w2Reports: W2ReportDoc[],
  profile: UnitProfile,
  options: SafeBulletinOptions,
): SafeBulletinDataset {
  const unitNama = formatReadableUnitName(profile.unitPelapor || 'UPTD Puskesmas');
  const kecamatan = normalizeLocationLabel(profile.kecamatan || '');
  const kabKota = normalizeLocationLabel(profile.kabKota || '');
  const provinsi = normalizeLocationLabel(profile.provinsi || '');

  // Group all cases by epi-week (Minggu-Sabtu)
  const casesByWeek = new Map<string, SkdrCaseRecord[]>();
  for (const c of cases) {
    const wk = getEpiWeekFromDmy(c.tglPeriksa) || getEpiWeekFromYearWeek(c.tahun, c.minggu);
    const list = casesByWeek.get(wk.key) || [];
    list.push(c);
    casesByWeek.set(wk.key, list);
  }

  // Group W2 total visits (X) by epi-week (ignoring combined duplicates if specific faskes exists)
  const visitsByWeek = new Map<string, number>();
  for (const r of w2Reports) {
    const key = `${r.tahun}-W${String(r.minggu).padStart(2, '0')}`;
    const dv = r.dailyVisits && Object.keys(r.dailyVisits).length > 0 ? sumDailyVisits(r.dailyVisits) : r.totalKunjungan;
    const isCombined = r.namaFaskes.trim().toLowerCase() === 'seluruh faskes (gabungan)';
    if (isCombined && visitsByWeek.has(key)) continue;
    visitsByWeek.set(key, (visitsByWeek.get(key) || 0) + Math.max(0, Number(dv) || 0));
  }

  const allWeekKeys = Array.from(
    new Set([...casesByWeek.keys(), ...visitsByWeek.keys()]),
  ).sort((a, b) => getWeekSortValue(a) - getWeekSortValue(b));

  const isAllWeeks = options.targetWeekKey === 'ALL' || !allWeekKeys.includes(options.targetWeekKey);
  const selectedWeekKeys = isAllWeeks ? allWeekKeys : [options.targetWeekKey];
  const selectedCases = selectedWeekKeys.flatMap((k) => casesByWeek.get(k) || []);

  // Aggregate disease counts
  const diseaseMap = new Map<string, number>();
  for (const c of selectedCases) {
    const name = (c.kasus || 'Lainnya').trim();
    diseaseMap.set(name, (diseaseMap.get(name) || 0) + 1);
  }
  const totalKasusSkdr = selectedCases.length;
  const distribusiPenyakit: SafeDiseaseRow[] = Array.from(diseaseMap.entries())
    .map(([penyakit, jumlah]) => ({
      penyakit,
      jumlah,
      persen: totalKasusSkdr > 0 ? Math.round((jumlah / totalKasusSkdr) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.jumlah - a.jumlah || a.penyakit.localeCompare(b.penyakit));

  // Total kunjungan (X) from W2
  let totalKunjunganW2X: number | null = null;
  if (options.includeW2Visits) {
    let sumX = 0;
    let hasAny = false;
    for (const k of selectedWeekKeys) {
      const v = visitsByWeek.get(k);
      if (typeof v === 'number' && v > 0) {
        sumX += v;
        hasAny = true;
      }
    }
    totalKunjunganW2X = hasAny ? sumX : null;
  }

  const proporsiKasusPersen =
    totalKunjunganW2X && totalKunjunganW2X > 0
      ? Math.round((totalKasusSkdr / totalKunjunganW2X) * 1000) / 10
      : null;

  // Weekly trend points (up to last 8 weeks)
  const trenMingguan: SafeWeeklyPoint[] = allWeekKeys.slice(-8).map((key) => {
    const [yr, wkStr] = key.split('-W');
    const info = getEpiWeekFromYearWeek(Number(yr), Number(wkStr));
    const total = (casesByWeek.get(key) || []).length;
    const vx = options.includeW2Visits ? visitsByWeek.get(key) ?? null : null;
    return {
      weekKey: key,
      label: `M${info.minggu}`,
      rentang: `${info.startDmy.slice(0, 5)}–${info.endDmy}`,
      totalKasus: total,
      totalKunjunganX: vx && vx > 0 ? vx : null,
    };
  });

  // Week-over-week comparison when focusing a single week
  let perubahanVsMingguLalu: SafeBulletinDataset['perubahanVsMingguLalu'] = null;
  if (!isAllWeeks) {
    const idx = allWeekKeys.indexOf(options.targetWeekKey);
    if (idx > 0) {
      const prevKey = allWeekKeys[idx - 1];
      const [pyr, pwk] = prevKey.split('-W');
      const prevInfo = getEpiWeekFromYearWeek(Number(pyr), Number(pwk));
      const prevTotal = (casesByWeek.get(prevKey) || []).length;
      const diff = totalKasusSkdr - prevTotal;
      perubahanVsMingguLalu = {
        sebelumnyaLabel: `Minggu ke-${prevInfo.minggu}`,
        sebelumnyaKasus: prevTotal,
        selisih: diff,
        persen: prevTotal > 0 ? Math.round((diff / prevTotal) * 100) : null,
        arah: diff > 0 ? 'naik' : diff < 0 ? 'turun' : 'tetap',
      };
    }
  }

  // Klasifikasi wilayah kerja resmi (5 desa + luar wilayah + alamat belum lengkap)
  const overrides = options.regionOverrides || EMPTY_REGION_OVERRIDES;
  const classified = classifyCasesRegions(selectedCases, overrides);
  const regionSummary = summarizeRegionCounts(classified);
  const sebaran5DesaLengkap: SafeDesaRow[] = [
    ...OFFICIAL_VILLAGES.map((v) => ({ wilayah: v, jumlah: regionSummary.counts[v] || 0 })),
  ];
  const catatanKlarifikasiWilayah = (overrides.clarificationNote || '').trim();

  // Sebaran publik dengan penyamaran sel kecil (< 3 digabung ke Wilayah lainnya)
  const sebaranWilayah: SafeDesaRow[] = [];
  let jumlahWilayahDisamarkan = 0;
  if (options.includeDesaAggregate && selectedCases.length > 0) {
    let otherTotal = 0;
    for (const v of OFFICIAL_VILLAGES) {
      const cnt = regionSummary.counts[v] || 0;
      if (cnt >= MIN_PUBLIC_CELL_SIZE) {
        sebaranWilayah.push({ wilayah: v, jumlah: cnt });
      } else if (cnt > 0) {
        otherTotal += cnt;
        jumlahWilayahDisamarkan += 1;
      }
    }
    sebaranWilayah.sort((a, b) => b.jumlah - a.jumlah || a.wilayah.localeCompare(b.wilayah));
    if (otherTotal > 0) {
      sebaranWilayah.push({ wilayah: 'Wilayah lainnya (digabung)', jumlah: otherTotal });
    }
    if (regionSummary.totalOutside >= MIN_PUBLIC_CELL_SIZE) {
      sebaranWilayah.push({
        wilayah: 'Luar Wilayah Kerja',
        jumlah: regionSummary.totalOutside,
      });
    } else if (regionSummary.totalOutside > 0) {
      jumlahWilayahDisamarkan += 1;
    }
  }

  // Period labels
  let periodeLabel = 'Seluruh Periode Tersimpan';
  let periodeSingkat = 'Rekap Tersimpan';
  let mingguFokus = 'Semua Minggu';
  if (!isAllWeeks) {
    const [yr, wkStr] = options.targetWeekKey.split('-W');
    const info = getEpiWeekFromYearWeek(Number(yr), Number(wkStr));
    periodeLabel = info.periodeLabel;
    periodeSingkat = `Minggu ke-${info.minggu}/${info.tahun} (${info.startDmy} s.d. ${info.endDmy})`;
    mingguFokus = `Minggu ke-${info.minggu} Tahun ${info.tahun}`;
  } else if (allWeekKeys.length > 0) {
    const [y1, w1] = allWeekKeys[0].split('-W');
    const [y2, w2] = allWeekKeys[allWeekKeys.length - 1].split('-W');
    const first = getEpiWeekFromYearWeek(Number(y1), Number(w1));
    const last = getEpiWeekFromYearWeek(Number(y2), Number(w2));
    periodeLabel =
      first.key === last.key
        ? first.periodeLabel
        : `Minggu ke-${first.minggu} s.d. Minggu ke-${last.minggu} Tahun ${last.tahun} (${first.startDmy} s.d. ${last.endDmy})`;
    periodeSingkat =
      first.key === last.key
        ? `Minggu ke-${first.minggu}/${first.tahun}`
        : `M${first.minggu}–M${last.minggu}/${last.tahun}`;
    mingguFokus = `${allWeekKeys.length} Minggu Surveilans`;
  }

  return {
    unitNama,
    kecamatan,
    kabKota,
    provinsi,
    periodeLabel,
    periodeSingkat,
    mingguFokus,
    isAllWeeks,
    totalKasusSkdr,
    totalKunjunganW2X,
    proporsiKasusPersen,
    perubahanVsMingguLalu,
    distribusiPenyakit,
    trenMingguan,
    sebaranWilayah,
    sebaran5DesaLengkap,
    kasusLuarWilayah: regionSummary.totalOutside,
    kasusAlamatBelumLengkap: regionSummary.totalUnknown,
    catatanKlarifikasiWilayah,
    jumlahWilayahDisamarkan,
    pesanPencegahan: getPreventionTips(distribusiPenyakit),
    pernyataanPrivasi:
      'Data agregat surveilans untuk informasi dan edukasi masyarakat. Tidak memuat nama, alamat, atau identitas pasien.',
  };
}

/**
 * Menghasilkan naskah narasi bahasa Indonesia yang natural dan nyaman dibacakan TTS
 * (tanpa emoji, simbol markdown, atau singkatan kaku yang sulit dieja mesin suara).
 */
export function generateTtsNarration(
  data: SafeBulletinDataset,
  tone: NarrationTone,
): string {
  const lokasi = [data.unitNama, data.kabKota].filter(Boolean).join(', ');
  const top3 = data.distribusiPenyakit.slice(0, 3);
  const topText =
    top3.length === 0
      ? 'tidak tercatat adanya kasus penyakit potensial wabah yang dipantau.'
      : top3
          .map((d, i) => {
            const label = d.penyakit
              .replace(/\bISPA\b/gi, 'I-S-P-A')
              .replace(/\bILI\b/gi, 'I-L-I')
              .replace(/\bAFP\b/gi, 'A-F-P')
              .replace(/\bHFMD\b/gi, 'H-F-M-D');
            if (top3.length === 1) return `${label} sebanyak ${d.jumlah} kasus`;
            if (i === top3.length - 1) return `serta ${label} sebanyak ${d.jumlah} kasus`;
            return `${label} sebanyak ${d.jumlah} kasus`;
          })
          .join(', ') + '.';

  const kunjunganLine =
    data.totalKunjunganW2X !== null
      ? `Dari total ${data.totalKunjunganW2X} kunjungan pasien yang tercatat pada laporan mingguan, terdapat ${data.totalKasusSkdr} kasus yang masuk dalam pemantauan kewaspadaan dini${data.proporsiKasusPersen !== null ? `, atau sekitar ${String(data.proporsiKasusPersen).replace('.', ' koma ')} persen` : ''}.`
      : `Pada periode ini, tercatat sebanyak ${data.totalKasusSkdr} kasus yang masuk dalam pemantauan kewaspadaan dini.`;

  const trenLine = data.perubahanVsMingguLalu
    ? data.perubahanVsMingguLalu.arah === 'naik'
      ? `Angka ini meningkat ${data.perubahanVsMingguLalu.selisih} kasus dibandingkan ${data.perubahanVsMingguLalu.sebelumnyaLabel}, sehingga kita perlu meningkatkan langkah pencegahan bersama.`
      : data.perubahanVsMingguLalu.arah === 'turun'
        ? `Kabar baiknya, angka ini turun ${Math.abs(data.perubahanVsMingguLalu.selisih)} kasus dibandingkan ${data.perubahanVsMingguLalu.sebelumnyaLabel}, namun kewaspadaan tetap penting kita jaga.`
        : `Angka ini stabil dibandingkan ${data.perubahanVsMingguLalu.sebelumnyaLabel}.`
    : '';

  const desaLine =
    data.sebaranWilayah.length > 0
      ? `Secara agregat wilayah, laporan terbanyak berasal dari ${data.sebaranWilayah
          .filter((w) => !w.wilayah.includes('lainnya') && w.wilayah !== 'Luar Wilayah Kerja')
          .slice(0, 2)
          .map((w) => `${w.wilayah} sebanyak ${w.jumlah} kasus`)
          .join(' dan ')}.`
      : '';

  const klarifikasiLine = data.catatanKlarifikasiWilayah
    ? `Perlu kami jelaskan agar tidak terjadi salah paham, ${data.catatanKlarifikasiWilayah}`
    : data.kasusLuarWilayah > 0
      ? `Sebagai catatan kehati-hatian, terdapat ${data.kasusLuarWilayah} laporan dari warga luar wilayah kerja yang datang berobat ke puskesmas.`
      : '';

  const tipsLine = data.pesanPencegahan.join(' ');

  if (tone === 'ringkas') {
    return [
      `Halo warga! Ini ringkasan kesehatan masyarakat dari ${lokasi} untuk ${data.mingguFokus}.`,
      kunjunganLine,
      top3.length > 0 ? `Keluhan yang paling banyak dipantau adalah ${topText}` : topText,
      trenLine,
      klarifikasiLine,
      `Yuk jaga kesehatan bersama. ${data.pesanPencegahan[0]}`,
      `Ingat, informasi ini adalah data ringkasan umum tanpa identitas pasien untuk edukasi bersama. Salam sehat!`,
    ]
      .filter(Boolean)
      .join('\n\n');
  }

  if (tone === 'resmi') {
    return [
      `Assalamualaikum warahmatullahi wabarakatuh. Berikut kami sampaikan buletin ringkasan surveilans mingguan ${lokasi}, periode ${data.periodeLabel}.`,
      kunjunganLine,
      `Berdasarkan pengelompokan penyakit yang dipantau, rincian terbanyak meliputi ${topText}`,
      trenLine,
      desaLine,
      klarifikasiLine,
      `Sebagai upaya pencegahan di masyarakat, kami mengimbau seluruh warga untuk menerapkan langkah berikut. ${tipsLine}`,
      `Seluruh angka yang disampaikan merupakan data agregat untuk kepentingan informasi publik dan tidak memuat identitas pribadi pasien. Terima kasih, salam sehat untuk kita semua.`,
    ]
      .filter(Boolean)
      .join('\n\n');
  }

  // default: 'edukatif'
  return [
    `Halo, salam sehat warga! Tahukah Anda, setiap minggu tim surveilans ${lokasi} memantau kondisi penyakit menular agar kesehatan masyarakat tetap terlindungi.`,
    `Untuk ${data.periodeLabel}, ini rangkuman data terbaru untuk Anda. ${kunjunganLine}`,
    top3.length > 0
      ? `Adapun penyakit atau gejala yang paling banyak tercatat meliputi ${topText}`
      : `Pada periode ini, ${topText}`,
    trenLine,
    desaLine,
    klarifikasiLine,
    `Tidak perlu panik, karena pemantauan ini justru membantu pencegahan lebih dini. ${tipsLine}`,
    `Mari saling menjaga kesehatan keluarga dan lingkungan sekitar. Informasi ini adalah data ringkasan umum tanpa identitas pasien. Jangan lupa bagikan pesan sehat ini kepada orang terdekat!`,
  ]
    .filter(Boolean)
    .join('\n\n');
}

export function estimateTtsDurationSeconds(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  // Kecepatan baca TTS bahasa Indonesia yang nyaman ~135 kata/menit
  return Math.max(0, Math.round((words / 135) * 60));
}

export function formatDurationMmSs(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export interface PiiWarning {
  kind: string;
  sample: string;
}

export function scanTextForPotentialPii(text: string): PiiWarning[] {
  const warnings: PiiWarning[] = [];
  const nikMatch = text.match(/\b\d{16}\b/);
  if (nikMatch) {
    warnings.push({ kind: 'Terdeteksi deret 16 digit (kemungkinan NIK)', sample: nikMatch[0] });
  }
  const phoneMatch = text.match(/(?:\+62|0)8\d{7,11}\b/);
  if (phoneMatch) {
    warnings.push({ kind: 'Terdeteksi nomor telepon seluler', sample: phoneMatch[0] });
  }
  const emailMatch = text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  if (emailMatch) {
    warnings.push({ kind: 'Terdeteksi alamat email', sample: emailMatch[0] });
  }
  return warnings;
}

/**
 * Menghasilkan perintah (prompt) lengkap siap tempel ke claude.ai bersama skill.md dan file .srt.
 */
export function generateClaudeVideoPrompt(
  data: SafeBulletinDataset,
  narrationText: string,
  options: SafeBulletinOptions,
  linkedAnalysis?: LinkedTrendHighlight | null,
): string {
  const resolution = options.aspectRatio === '9:16' ? '1080x1920 (portrait 9:16 untuk Reels/TikTok/Shorts)' : '1920x1080 (landscape 16:9 untuk YouTube/TV ruang tunggu Puskesmas)';
  const estDuration = formatDurationMmSs(estimateTtsDurationSeconds(narrationText));
  const payloadJson = JSON.stringify(
    {
      unit: data.unitNama,
      lokasi: [data.kecamatan, data.kabKota, data.provinsi].filter(Boolean).join(', '),
      periode: data.periodeSingkat,
      total_kasus_dipantau: data.totalKasusSkdr,
      total_kunjungan_w2_x: data.totalKunjunganW2X,
      proporsi_persen: data.proporsiKasusPersen,
      perbandingan_minggu_lalu: data.perubahanVsMingguLalu,
      distribusi_penyakit: data.distribusiPenyakit,
      tren_mingguan: data.trenMingguan,
      ...(data.sebaranWilayah.length > 0 ? { sebaran_wilayah_agregat: data.sebaranWilayah } : {}),
      ...(data.kasusLuarWilayah > 0 ? { kasus_luar_wilayah: data.kasusLuarWilayah } : {}),
      ...(data.catatanKlarifikasiWilayah
        ? { catatan_klarifikasi_wilayah: data.catatanKlarifikasiWilayah }
        : {}),
      pesan_pencegahan: data.pesanPencegahan,
      catatan_privasi: data.pernyataanPrivasi,
    },
    null,
    2,
  );

  return [
    'Buat video motion graphics edukasi kesehatan masyarakat menggunakan skill.md yang terlampir dan sinkronkan seluruh pergantian adegan, animasi grafik, serta subtitle secara presisi dengan file .srt yang saya lampirkan.',
    '',
    '## Spesifikasi Teknis & Visual',
    `- Resolusi & Rasio: ${resolution}`,
    `- Frame Rate: ${options.fps} fps`,
    `- Estimasi Durasi: ~${estDuration} (ikuti durasi akhir timestamp file .srt secara tepat)`,
    '- Gaya Visual: modern, bersih, editorial kesehatan masyarakat — tidak ramai, kontras tinggi, nyaman dibaca di layar HP.',
    '- Palet Warna: latar terang lembut #F8FAFC, warna utama teal medis #0F4C5C, aksen pendukung hijau tenang #15803D, kuning hangat #B45309, serta merah kalem #B91C1C hanya untuk indikator kenaikan kasus.',
    '- Tipografi: sans-serif bersih modern (Plus Jakarta Sans / Inter) dengan angka tabular-nums agar animasi counter tidak goyang.',
    '- Karakter Gerak (Motion): lembut, halus, elegan (kurva easing cubic-bezier(0.22, 1, 0.36, 1) / spring damping tinggi tanpa memantul berlebihan), transisi fade + subtle slide 16–24px, stagger antar batang grafik 80–120ms, angka counter bergerak naik halus.',
    '',
    '## Struktur Adegan (Sesuaikan Timing ke File .srt)',
    '1. Intro Pembuka: Judul buletin singkat, nama unit kesehatan, dan periode minggu surveilans dengan animasi reveal halus.',
    '2. Ringkasan Angka Utama: Kinetic counter besar untuk jumlah kasus yang dipantau' +
      (data.totalKunjunganW2X !== null ? ' dan Total Kunjungan (X) beserta persentasenya.' : '.'),
    '3. Grafik Distribusi Penyakit (Interaktif/Animasi): Horizontal animated bar chart yang tumbuh halus dari kiri ke kanan menampilkan rincian penyakit terbanyak beserta angka & persentase.',
    ...(data.trenMingguan.length >= 2
      ? ['4. Grafik Tren Mingguan: Animated line/area chart halus dari minggu ke minggu agar masyarakat langsung melihat arah tren naik/turun secara tenang.']
      : []),
    ...(data.sebaranWilayah.length > 0
      ? ['5. Sebaran Wilayah Agregat: Kartu/bar ringkas wilayah (kelompok kecil sudah digabung ke "Wilayah lainnya").']
      : []),
    `${data.trenMingguan.length >= 2 ? (data.sebaranWilayah.length > 0 ? '6' : '5') : '4'}. Pesan Pencegahan Praktis: Ikon minimalis bersih + poin edukasi PHBS yang mudah diingat.`,
    'Penutup: Ajakan menjaga kesehatan bersama dan tampilkan teks kecil footer privasi di bagian bawah.',
    '',
    ...(linkedAnalysis
      ? [
          '## Sorotan Analisis Tren Minggu Ini (Jadikan Fokus Visual Utama)',
          `- Judul Fokus: ${linkedAnalysis.judul}`,
          `- Sudut Cerita / Hook: ${linkedAnalysis.sudutCeritaVideo}`,
          `- Ringkasan: ${linkedAnalysis.ringkasanEksekutif}`,
          ...linkedAnalysis.poinTemuan.slice(0, 3).map((p) => `- Temuan: ${p}`),
          `- Catatan Kewaspadaan: ${linkedAnalysis.sinyalKewaspadaan}`,
          '',
        ]
      : []),
    ...(data.catatanKlarifikasiWilayah
      ? [
          '## Klarifikasi Wilayah Wajib (Tampilkan dengan Jelas Agar Tidak Salah Paham)',
          `- ${data.catatanKlarifikasiWilayah}`,
          '',
        ]
      : []),
    '## Aturan Wajib (Kepatuhan & Akurasi)',
    '- Gunakan HANYA angka dari data JSON di bawah ini. Dilarang mengarang, membulatkan sembarangan, atau menambah angka kasus baru.',
    '- Jangan menimbulkan kepanikan; gunakan nada tenang, edukatif, dan solutif (hindari kata sensasional seperti "darurat mencekam" atau "wabah mengerikan").',
    '- Jika ada kasus luar wilayah kerja, jelaskan dengan jujur dan hati-hati agar tidak menimbulkan stigma atau kesalahpahaman sebaran lokal.',
    '- Pastikan subtitle mengikuti timestamp file .srt dengan area aman (safe margin) agar tidak terpotong antarmuka Reels/TikTok/YouTube.',
    `- Wajib cantumkan teks kecil di bagian penutup: "${data.pernyataanPrivasi}"`,
    '- Dilarang menampilkan nama pasien, inisial, NIK, alamat rumah, atau data individu dalam bentuk apa pun.',
    '',
    '## Data Agregat Resmi (Aman Publik — Tanpa Identitas Pasien)',
    '```json',
    payloadJson,
    '```',
    '',
    '## Naskah Referensi Narasi TTS (Selaras dengan File .srt)',
    narrationText,
  ].join('\n');
}

export function downloadTextFile(filename: string, content: string, mimeType = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
