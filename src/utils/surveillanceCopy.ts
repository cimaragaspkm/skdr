import { AGE_BUCKET_KEYS, mapSkdrDiseaseToEbsOption } from '../data/skdrCatalog';
import type {
  AgeSexBuckets,
  AlertVerificationPayload,
  BnbaCaseItem,
  EbsFormPayload,
  SkdrCaseRecord,
  UnitProfile,
} from '../types';
import {
  cleanNumberFromText,
  dmySortKey,
  formatAgeLabel,
  formatReadableAddress,
  parseResepSummary,
  subtractDaysDmy,
  titleCasePlace,
} from './fileParser';
import {
  classifyWilayah,
  formatTitleCaseDesa,
  inferDesaFromAlamat,
} from './addressNormalizer';

/**
 * Menghitung field Domisili Kasus (Provinsi, Kab/Kota, Kecamatan, & 17. Alamat Domisili Kasus)
 * secara otomatis dari kumpulan kasus BNBA:
 * - Jika SEMUA kasus berada dalam wilayah kerja Puskesmas (5 desa resmi), semua field terisi sampai Kecamatan.
 * - Jika campuran atau luar wilayah, Provinsi/Kab/Kota/Kecamatan dikosongkan dan cukup Alamat Domisili Kasus (no. 17) yang diisi.
 */
export function computeDomisiliFromCases(
  cases: SkdrCaseRecord[],
  profile: UnitProfile,
): {
  provinsiDomisili: string;
  kabKotaDomisili: string;
  kecamatanDomisili: string;
  alamatDomisiliKasus: string;
  allInsideWilayah: boolean;
} {
  if (cases.length === 0) {
    return {
      provinsiDomisili: '',
      kabKotaDomisili: '',
      kecamatanDomisili: '',
      alamatDomisiliKasus: '',
      allInsideWilayah: false,
    };
  }

  let hasOutsideOrUnknown = false;
  const addressParts: string[] = [];
  const seenParts = new Set<string>();

  for (const c of cases) {
    const rawKel = (c.kelurahan || '').trim();
    const status = classifyWilayah(rawKel);
    let resolvedDesa = '';

    if (status === 'Dalam Wilayah') {
      resolvedDesa = formatTitleCaseDesa(rawKel);
    } else if (status === 'Luar Wilayah') {
      hasOutsideOrUnknown = true;
      resolvedDesa = formatTitleCaseDesa(rawKel);
    } else {
      const guessed = inferDesaFromAlamat(c.alamat);
      if (guessed) {
        resolvedDesa = guessed;
      } else {
        hasOutsideOrUnknown = true;
      }
    }

    const baseAddr = (c.alamat || '').replace(/\s+/g, ' ').trim();
    const rtRw =
      c.rt || c.rw ? `RT ${c.rt || '-'}/RW ${c.rw || '-'}` : '';
    const desaLabel = resolvedDesa
      ? resolvedDesa.toLowerCase() === 'luar wilayah'
        ? 'Luar Wilayah'
        : `Ds. ${resolvedDesa}`
      : '';

    const piece = [baseAddr, rtRw, desaLabel].filter(Boolean).join(', ');
    if (piece) {
      const key = piece.toLowerCase();
      if (!seenParts.has(key)) {
        seenParts.add(key);
        addressParts.push(piece);
      }
    }
  }

  let alamatDomisiliKasus = '';
  if (addressParts.length <= 6) {
    alamatDomisiliKasus = addressParts.join('; ');
  } else {
    // Jika banyak kasus berbeda, tampilkan ringkasan 5 alamat + jumlah sisanya agar tetap rapi di SKDR
    alamatDomisiliKasus = `${addressParts.slice(0, 5).join('; ')}; dan ${addressParts.length - 5} alamat lain (lihat lampiran BNBA)`;
  }

  const allInsideWilayah = !hasOutsideOrUnknown;

  return {
    provinsiDomisili: allInsideWilayah ? profile.provinsi || 'JAWA BARAT' : '',
    kabKotaDomisili: allInsideWilayah ? profile.kabKota || 'KAB. CIAMIS' : '',
    kecamatanDomisili: allInsideWilayah ? profile.kecamatan || 'CIMARAGAS' : '',
    alamatDomisiliKasus,
    allInsideWilayah,
  };
}

export function emptyAgeBuckets(): AgeSexBuckets {
  return {
    '0-7 hr': 0,
    '8-28 hr': 0,
    '< 1 th': 0,
    '1-4 th': 0,
    '5-9 th': 0,
    '10-14 th': 0,
    '15-19 th': 0,
    '20-44 th': 0,
    '45-54 th': 0,
    '55-69 th': 0,
    '> 70 th': 0,
  };
}

export function sumBuckets(b: AgeSexBuckets): number {
  return AGE_BUCKET_KEYS.reduce((acc, k) => acc + (Number(b[k]) || 0), 0);
}

export function bucketForCase(c: Pick<SkdrCaseRecord, 'umurTahun' | 'umurBulan' | 'umurHari'>): keyof AgeSexBuckets {
  const th = Number(c.umurTahun) || 0;
  const bln = Number(c.umurBulan) || 0;
  const hr = Number(c.umurHari) || 0;

  if (th === 0 && bln === 0) {
    if (hr <= 7) return '0-7 hr';
    if (hr <= 28) return '8-28 hr';
    return '< 1 th';
  }
  if (th < 1) return '< 1 th';
  if (th <= 4) return '1-4 th';
  if (th <= 9) return '5-9 th';
  if (th <= 14) return '10-14 th';
  if (th <= 19) return '15-19 th';
  if (th <= 44) return '20-44 th';
  if (th <= 54) return '45-54 th';
  if (th <= 69) return '55-69 th';
  return '> 70 th';
}

function cleanVitalsLine(c: SkdrCaseRecord): string {
  const parts: string[] = [];
  if (c.suhu) {
    const val = c.suhu.replace('.', ',').replace(/\s*c\s*$/i, '').trim();
    if (val) parts.push(`suhu ${val} C`);
  }
  if (c.nafas) {
    const val = c.nafas.replace(/\s*\/?\s*menit/i, '').trim();
    if (val) parts.push(`napas ${val} x/menit`);
  }
  if (c.nadi) {
    const val = c.nadi.replace(/\s*\/?\s*menit/i, '').trim();
    if (val) parts.push(`nadi ${val} x/menit`);
  }
  if (c.tekananDarah) {
    parts.push(`TD ${c.tekananDarah}`);
  }
  return parts.join(', ');
}

function extractDrugList(c: SkdrCaseRecord): string {
  const fromResep = parseResepSummary(c.resep)
    .map((m) => m.replace(/\s+(rama|samco|brn|mersi|reco|berno)$/i, '').trim().toLowerCase());
  if (fromResep.length > 0) {
    if (fromResep.length === 1) return fromResep[0];
    if (fromResep.length === 2) return `${fromResep[0]} dan ${fromResep[1]}`;
    return `${fromResep.slice(0, -1).join(', ')} serta ${fromResep[fromResep.length - 1]}`;
  }
  if (c.terapi && c.terapi.trim() !== '-' && c.terapi.trim() !== '.') {
    return c.terapi.replace(/\s+/g, ' ').trim();
  }
  return '';
}

function buildPhbsText(penyakit: string): string {
  const p = penyakit.toLowerCase();
  if (p.includes('diare') || p.includes('kolera') || p.includes('tifoid') || p.includes('keracunan')) {
    return 'Edukasi PHBS kepada pasien/keluarga: cuci tangan pakai sabun, air minum matang, makanan bersih dan tertutup, serta pemberian oralit/cairan cukup dan zink sesuai anjuran. Dilakukan penelusuran awal sumber air minum, makanan, dan kontak serumah.';
  }
  if (p.includes('ispa') || p.includes('ili') || p.includes('pnemonia') || p.includes('pneumonia')) {
    return 'Edukasi etika batuk, pemakaian masker saat sakit, cuci tangan pakai sabun, sirkulasi udara rumah cukup, istirahat dan pemenuhan cairan, serta segera kembali bila muncul sesak atau demam berlanjut.';
  }
  if (p.includes('dengue') || p.includes('dbd') || p.includes('chikungunya')) {
    return 'Edukasi PSN 3M Plus di rumah dan lingkungan sekitar (menguras, menutup, memanfaatkan kembali/menyingkirkan barang penampung air), pantau tanda bahaya demam, serta anjuran periksa ulang bila demam menetap.';
  }
  if (p.includes('campak') || p.includes('rubella') || p.includes('varicella') || p.includes('hfmd')) {
    return 'Edukasi isolasi sementara di rumah agar tidak menular ke anak/teman sebaya, istirahat cukup, asupan cairan dan gizi, serta pemantauan kontak erat serumah dan lingkungan sekolah/posyandu.';
  }
  if (p.includes('meningitis')) {
    return 'Koordinasi pemantauan gejala neurologis dan tanda bahaya dengan dokter pemeriksa, edukasi keluarga untuk segera kontrol atau ke IGD bila keluhan memberat, serta penelusuran riwayat kontak erat.';
  }
  return 'Edukasi PHBS kepada pasien/keluarga, kepatuhan minum obat sesuai resep, menjaga kebersihan diri dan lingkungan rumah, serta segera melapor ke Puskesmas bila ada keluhan serupa di keluarga atau tetangga.';
}

function buildClinicalSymptoms(c: SkdrCaseRecord): string {
  const rawMain = (c.keluhanUtama || '').trim();
  const rawExtra = (c.keluhanTambahan || '').trim();
  const p = c.kasus.toLowerCase();
  const parts: string[] = [];

  if (rawMain) {
    let text = rawMain.replace(/\.+$/, '');
    if (p.includes('diare akut') && /mencret/i.test(text) && !/bab cair/i.test(text)) {
      text = text.replace(/bab\s*mencret/i, 'BAB cair (mencret)');
    }
    const lama = cleanNumberFromText(c.lamaSakit);
    if (lama > 0 && !/sejak|hari|minggu/i.test(text)) {
      parts.push(`${text} sejak ${lama} hari`);
    } else {
      parts.push(text);
    }
  } else if (rawExtra) {
    parts.push(rawExtra.replace(/\.+$/, ''));
  } else {
    parts.push(`Keluhan sesuai pencatatan klinis ${c.kasus} (${c.diagnosa || c.icdX || '-'})`);
  }

  const vitals = cleanVitalsLine(c);
  if (vitals) {
    const cap = vitals.charAt(0).toUpperCase() + vitals.slice(1);
    parts.push(`${cap}.`);
  }

  if (p.includes('diare akut') && !/darah/i.test(rawMain + rawExtra)) {
    parts.push('Tidak ada darah dalam tinja yang tercatat.');
  }

  return parts.join('. ').replace(/\.\./g, '.').trim();
}

export function formatFaskesBreakdown(
  items: Array<{ namaFaskes?: string }>,
): string {
  const counts = new Map<string, number>();
  for (const item of items) {
    const label = (item.namaFaskes || '').trim();
    if (!label) continue;
    counts.set(label, (counts.get(label) || 0) + 1);
  }
  const entries = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  if (entries.length === 0) return '';
  const parts = entries.map(([name, n]) => `${name} (${n} kasus)`);
  if (parts.length === 1) return parts[0];
  if (parts.length === 2) return `${parts[0]} dan ${parts[1]}`;
  return `${parts.slice(0, -1).join(', ')}, dan ${parts[parts.length - 1]}`;
}

export function generateEbsPayloadFromCases(
  cases: SkdrCaseRecord[],
  profile: UnitProfile,
  allLoadedCases?: SkdrCaseRecord[],
): EbsFormPayload {
  const sorted = [...cases].sort((a, b) => dmySortKey(b.tglPeriksa) - dmySortKey(a.tglPeriksa));
  const latest = sorted[0];
  const primaryDiseaseRaw = latest?.kasus || 'Diare Akut';
  const mappedDisease = mapSkdrDiseaseToEbsOption(primaryDiseaseRaw);

  const pria = emptyAgeBuckets();
  const wanita = emptyAgeBuckets();

  for (const c of sorted) {
    const key = bucketForCase(c);
    if (c.jenisKelamin === 'L') {
      pria[key] += 1;
    } else {
      // If sex still blank, place in wanita bucket only if explicit P; otherwise keep user alerted to verify
      wanita[key] += 1;
    }
  }

  const tanggalLaporan = latest?.tglPeriksa || '15-12-2026';
  const onsetDates = sorted.map((c) => subtractDaysDmy(c.tglPeriksa, cleanNumberFromText(c.lamaSakit)));
  onsetDates.sort((a, b) => dmySortKey(a) - dmySortKey(b));
  const tanggalMulaiBergejala = onsetDates[0] || tanggalLaporan;

  const sameDaySameDiseaseCount = (allLoadedCases || []).filter(
    (c) =>
      c.tglPeriksa === tanggalLaporan &&
      c.kasus.toLowerCase() === primaryDiseaseRaw.toLowerCase(),
  ).length;

  let gejala = '';
  let informasiKronologi = '';
  let jenisTatalaksana: '' | 'Isolasi' | 'Karantina' | 'Pengobatan' | 'Rujukan' = 'Pengobatan';

  if (sorted.length === 1 && latest) {
    const c = latest;
    const sexWord =
      c.jenisKelamin === 'L' ? 'laki-laki' : c.jenisKelamin === 'P' ? 'perempuan' : 'pasien';
    const umurText =
      c.umurTahun >= 1 ? `${c.umurTahun} tahun` : `${c.umurBulan || 0} bulan`;
    const alamatLengkap = formatReadableAddress(c);
    const keluhan = (c.keluhanUtama || c.keluhanTambahan || 'keluhan klinis sesuai diagnosa').trim();
    const lama = cleanNumberFromText(c.lamaSakit);
    const lamaSuffix = lama > 0 ? ` sejak ${lama} hari` : '';
    const obat = extractDrugList(c);
    const isRawatInap = /rawat inap/i.test(c.poli);
    const layanan = isRawatInap
      ? 'Pasien dirawat di ruang Rawat Inap'
      : c.poli
        ? `Pasien berobat jalan di poli ${c.poli}`
        : 'Pasien berobat jalan';
    const triageNote = c.triage ? `, triage ${c.triage.toLowerCase()}` : '';
    const icdNote = c.icdX ? ` (ICD-X ${c.icdX})` : '';

    gejala = buildClinicalSymptoms(c);

    const sameEnvNote =
      sameDaySameDiseaseCount > 1
        ? `Pada tanggal yang sama tercatat total ${sameDaySameDiseaseCount} kunjungan ${primaryDiseaseRaw.toLowerCase()} dalam laporan harian.`
        : `Tidak tercatat kasus ${primaryDiseaseRaw.toLowerCase()} lain pada lingkungan yang sama dalam laporan harian tanggal tersebut; belum memenuhi kriteria KLB.`;

    const faskesName = (c.namaFaskes || '').trim();
    const faskesPhrase = faskesName ? ` (faskes: ${faskesName})` : '';

    informasiKronologi = [
      `Pada ${tanggalLaporan} ${profile.unitPelapor.replace(/^PKM\.?\s*/i, 'UPTD Puskesmas ')} menemukan 1 kasus baru ${primaryDiseaseRaw.toLowerCase()}${icdNote}${faskesPhrase} pada ${sexWord} ${umurText}, ${alamatLengkap}.`,
      `Keluhan ${keluhan.replace(/\.+$/, '')}${lamaSuffix}${triageNote}.`,
      `Tidak ada pengambilan spesimen.`,
      obat ? `${layanan} dan diberi ${obat}.` : `${layanan}.`,
      `Tidak ada kematian. ${sameEnvNote}`,
    ]
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
  } else {
    const lakiCount = sorted.filter((c) => c.jenisKelamin === 'L').length;
    const prCount = sorted.filter((c) => c.jenisKelamin === 'P').length;
    const desaSet = Array.from(
      new Set(sorted.map((c) => titleCasePlace(c.kelurahan)).filter(Boolean)),
    );
    const gejalaList = Array.from(
      new Set(
        sorted
          .map((c) => (c.keluhanUtama || '').trim())
          .filter(Boolean)
          .slice(0, 5),
      ),
    );
    const onsetMin = onsetDates[0] || tanggalLaporan;
    const onsetMax = onsetDates[onsetDates.length - 1] || tanggalLaporan;
    const rawatInapCount = sorted.filter((c) => /rawat inap/i.test(c.poli)).length;

    gejala =
      gejalaList.length > 0
        ? `${gejalaList.join('; ')}.`
        : `Keluhan klinis utama sesuai kasus ${primaryDiseaseRaw}.`;

    const faskesSummary = formatFaskesBreakdown(sorted);
    const faskesPhrase = faskesSummary ? ` dari ${faskesSummary}` : '';
    const desaPhrase =
      desaSet.length > 0 ? ` yang tersebar di Desa ${desaSet.join(', ')}` : '';
    const riPhrase =
      rawatInapCount > 0 ? ` ${rawatInapCount} kasus menjalani rawat inap.` : '';

    const shortList = sorted
      .slice(0, 15)
      .map((c, idx) => {
        const jk = c.jenisKelamin || '-';
        const desa = c.kelurahan ? `, Desa ${titleCasePlace(c.kelurahan)}` : '';
        const faskes = c.namaFaskes?.trim() ? ` [${c.namaFaskes.trim()}]` : '';
        return `${idx + 1}. ${c.inisial}, ${formatAgeLabel(c)}, ${jk}${desa} (${c.tglPeriksa})${faskes}`;
      })
      .join('\n');

    informasiKronologi = [
      `Pada ${tanggalLaporan} ${profile.unitPelapor.replace(/^PKM\.?\s*/i, 'UPTD Puskesmas ')} merekap ${sorted.length} kasus ${primaryDiseaseRaw.toLowerCase()} (laki-laki ${lakiCount}, perempuan ${prCount})${faskesPhrase}${desaPhrase}. Tanggal mulai bergejala antara ${onsetMin} s.d. ${onsetMax}.${riPhrase} Tidak ada kematian dan belum ada pengambilan spesimen. Belum dinyatakan KLB; pemantauan harian tetap berjalan.`,
      sorted.length > 1 ? `Daftar ringkas kasus:\n${shortList}` : '',
    ]
      .filter(Boolean)
      .join('\n\n');
  }

  const namaPelaporDefault = profile.namaPelapor
    ? `${profile.namaPelapor} - ${profile.unitPelapor.replace(/^PKM\.?\s*/i, 'PKM ')}`
    : '';

  const domisili = computeDomisiliFromCases(sorted, profile);

  return {
    tanggalLaporan,
    jenisUnitPelapor: profile.jenisUnitPelapor || 'Puskesmas',
    provinsi: profile.provinsi || 'JAWA BARAT',
    kabKota: profile.kabKota || 'KAB. CIAMIS',
    kecamatan: profile.kecamatan || 'CIMARAGAS',
    unitPelapor: profile.unitPelapor || 'PKM. CIMARAGAS',
    namaInstitusiPelapor: namaPelaporDefault,
    noHpPelapor: profile.noHpPelapor || '',
    statusKejadian: 'Terverifikasi',
    tanggalRumorDiketahui: tanggalLaporan,
    sumberInformasi: 'Petugas Puskesmas',
    sumberVerifikasi: 'Petugas Puskesmas',
    provinsiDomisili: domisili.provinsiDomisili,
    kabKotaDomisili: domisili.kabKotaDomisili,
    kecamatanDomisili: domisili.kecamatanDomisili,
    alamatDomisiliKasus: domisili.alamatDomisiliKasus,

    penyakitRumor: mappedDisease,
    penyakitTerverifikasi: mappedDisease,
    jumlahKasus: sorted.length,
    jumlahKematian: 0,
    pria,
    wanita,
    gejala,
    tanggalMulaiBergejala,
    tanggalMeninggal: '',
    tanggalDatangFaskes: sorted[sorted.length - 1]?.tglPeriksa || tanggalLaporan,
    informasiKronologi,
    dataPendukung: `Laporan Harian eRM/Klinik (${Array.from(new Set(sorted.map((c) => (c.namaFaskes || '').trim()).filter(Boolean))).join(', ') || profile.unitPelapor.replace(/^PKM\.?\s*/i, 'UPTD Puskesmas ')}) tanggal ${tanggalLaporan} & rekapan SKDR`,

    pengambilanSpesimen: 'Tidak',
    jumlahOrangDiperiksa: '',
    tanggalPengambilanSpesimen: '',
    tanggalPengirimanSpesimen: '',
    tanggalHasilLab: '',
    hasilLaboratorium: '- Pilih -',
    jumlahPositifLab: '',

    dilakukanTatalaksana: 'Ya',
    tanggalTatalaksana: tanggalLaporan,
    jenisTatalaksana,

    memenuhiKriteriaKlb: 'Tidak',
    formulirW1: '',
    sumberW1: '',
    tanggalFormulirW1: '',
    skKlb: '',
    tanggalKlbDimulai: '',
    tanggalPe: '',
    mobilisasiTgc: '',
    tanggalMobilisasiTgc: '',
    statusKlbSaatIni: '',
    tanggalKlbBerakhir: '',
    noIdKlb: '',

    pengendalianFaktorRisiko: 'Ya',
    tanggalPengendalianRisiko: tanggalLaporan,
    uraianPengendalianRisiko: buildPhbsText(primaryDiseaseRaw),
    komunikasiRisiko: 'Ya',
    tanggalPenyuluhan: tanggalLaporan,
    koordinasiLintasSektor: '',
    tanggalKoordinasiLpLs: '',

    bnbaSnapshot: buildBnbaSnapshot(sorted),
  };
}

export function buildBnbaSnapshot(cases: SkdrCaseRecord[]): BnbaCaseItem[] {
  const sorted = [...cases]
    .sort(
      (a, b) =>
        dmySortKey(a.tglPeriksa) - dmySortKey(b.tglPeriksa) ||
        a.namaPasien.localeCompare(b.namaPasien),
    )
    .slice(0, 150);

  return sorted.map((c, idx) => {
    const obat = extractDrugList(c);
    const vitals = cleanVitalsLine(c);
    const alamatLengkap = c.matchedErm
      ? formatReadableAddress(c)
      : 'Belum terdata di eRM';

    return {
      no: idx + 1,
      idSkdr: c.idSkdr || '',
      noErm: c.noErm || '',
      nikMasked: c.nikMasked || '',
      namaPasien: c.namaPasien || '',
      inisial: c.inisial || '',
      jenisKelamin: c.jenisKelamin || '',
      umur: formatAgeLabel(c),
      tglPeriksa: c.tglPeriksa || '',
      minggu: c.minggu || 0,
      tahun: c.tahun || 0,
      kasus: c.kasus || '',
      icdX: c.icdX || '',
      alamatLengkap,
      kelurahan: c.kelurahan ? titleCasePlace(c.kelurahan) : '',
      noTelp: c.noTelp && c.noTelp !== '000000' && c.noTelp !== '000000000' ? c.noTelp : '',
      keluhanUtama: (c.keluhanUtama || c.keluhanTambahan || '').trim(),
      lamaSakit: c.lamaSakit || '',
      tandaVital: vitals,
      poli: c.poli || '',
      triage: c.triage || '',
      terapi: obat || (c.terapi && c.terapi !== '-' ? c.terapi.trim() : ''),
      matchedErm: Boolean(c.matchedErm),
      namaFaskes: (c.namaFaskes || '').trim(),
    };
  });
}

const BNBA_HEADERS = [
  'No',
  'ID SKDR',
  'No. eRM',
  'NIK (Masked)',
  'Nama Lengkap',
  'Inisial',
  'L/P',
  'Umur',
  'Tgl Periksa',
  'Minggu',
  'Tahun',
  'Faskes',
  'Penyakit',
  'ICD-X',
  'Alamat Lengkap',
  'Desa/Kelurahan',
  'No. Telp',
  'Keluhan Utama',
  'Lama Sakit',
  'Tanda Vital',
  'Poli',
  'Triage',
  'Terapi/Obat',
];

function bnbaRowValues(item: BnbaCaseItem): string[] {
  return [
    String(item.no),
    item.idSkdr,
    item.noErm,
    item.nikMasked,
    item.namaPasien,
    item.inisial,
    item.jenisKelamin || '-',
    item.umur,
    item.tglPeriksa,
    `W${item.minggu}`,
    String(item.tahun),
    item.namaFaskes || '',
    item.kasus,
    item.icdX,
    item.alamatLengkap,
    item.kelurahan,
    item.noTelp,
    item.keluhanUtama,
    item.lamaSakit,
    item.tandaVital,
    item.poli,
    item.triage,
    item.terapi,
  ];
}

export function formatBnbaAsTsv(items: BnbaCaseItem[]): string {
  const clean = (v: string) => v.replace(/[\t\r\n]+/g, ' ').trim();
  const lines = [
    BNBA_HEADERS.join('\t'),
    ...items.map((item) => bnbaRowValues(item).map(clean).join('\t')),
  ];
  return lines.join('\n');
}

export function formatBnbaAsCsv(items: BnbaCaseItem[]): string {
  const escapeCsv = (v: string) => {
    const s = v.replace(/\r?\n/g, ' ').trim();
    if (/[",;]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };
  const lines = [
    BNBA_HEADERS.map(escapeCsv).join(','),
    ...items.map((item) => bnbaRowValues(item).map(escapeCsv).join(',')),
  ];
  return `\uFEFF${lines.join('\r\n')}`;
}

export function downloadCsvFile(filename: string, csvContent: string): void {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function generateAlertVerificationPayload(
  cases: SkdrCaseRecord[],
  profile: UnitProfile,
  tahun: number,
  minggu: number,
  penyakit: string,
): AlertVerificationPayload {
  const sorted = [...cases].sort((a, b) => dmySortKey(a.tglPeriksa) - dmySortKey(b.tglPeriksa));
  const laki = sorted.filter((c) => c.jenisKelamin === 'L').length;
  const perempuan = sorted.filter((c) => c.jenisKelamin === 'P').length;
  const tidakTercatat = sorted.length - laki - perempuan;

  const listLines = sorted.map((c, idx) => {
    const jk = c.jenisKelamin || '?';
    const addr = c.matchedErm ? formatReadableAddress(c) : 'alamat belum lengkap di eRM';
    return `${idx + 1}. ${c.inisial}, ${formatAgeLabel(c)}, ${jk}, ${addr}`;
  });

  const summaryJk =
    tidakTercatat > 0
      ? `laki-laki ${laki}, perempuan ${perempuan}, belum terdata ${tidakTercatat}`
      : `laki-laki ${laki}, perempuan ${perempuan}`;

  const deskripsiKejadian = [
    `Total ${sorted.length} kasus (${summaryJk}), tanpa kematian. Daftar kasus:`,
    ...listLines,
  ].join('\n');

  const tanggalAwal = sorted[0]?.tglPeriksa || '-';
  const tanggalAkhir = sorted[sorted.length - 1]?.tglPeriksa || '-';

  const gejalaList = Array.from(
    new Set(
      sorted
        .map((c) => (c.keluhanUtama || '').trim())
        .filter(Boolean)
        .slice(0, 6),
    ),
  );
  const defaultGejala =
    penyakit.toLowerCase().includes('diare')
      ? 'BAB cair lebih dari 3 kali sehari, mules, mual, kadang muntah dan lemas.'
      : gejalaList.length > 0
        ? `${gejalaList.join(', ')}.`
        : `Keluhan klinis sesuai diagnosa ${penyakit}.`;

  const gejalaKlinis = `${defaultGejala}\nTanggal mulai sakit mengikuti tanggal berobat, yaitu ${tanggalAwal} s.d. ${tanggalAkhir} (rincian tiap kasus ada di line list).`;

  // Detect dusun clustering
  const dusunCount = new Map<string, number>();
  for (const c of sorted) {
    const key = c.alamat ? `${titleCasePlace(c.alamat.split(',')[0])} RW ${c.rw || '-'}` : '';
    if (key) dusunCount.set(key, (dusunCount.get(key) || 0) + 1);
  }
  const clusters = Array.from(dusunCount.entries()).filter(([, count]) => count >= 2);
  const clusterNote =
    clusters.length > 0
      ? ` Ditemukan lebih dari 1 kasus di dusun/RW yang sama (${clusters.map(([k, n]) => `${k}: ${n} kasus`).join(', ')}), perlu pemantauan keterkaitan kontak dan faktor risiko.`
      : ' Belum ditemukan pengelompokan kasus pada satu dusun/acara yang sama.';

  const kronologiKasus = penyakit.toLowerCase().includes('diare')
    ? `Riwayat 2 minggu sebelum sakit ditanyakan ke kasus atau keluarga: makanan dan minuman, sumber air, jamban dan kebiasaan cuci tangan. Tidak ada kasus yang dilaporkan berasal dari acara atau makanan yang sama.${clusterNote}`
    : `Penelusuran riwayat 2 minggu sebelum sakit dilakukan kepada kasus atau keluarga terkait paparan, kontak erat di rumah/sekolah/tempat kerja, serta riwayat perjalanan.${clusterNote}`;

  const desaUnik = Array.from(new Set(sorted.map((c) => titleCasePlace(c.kelurahan)).filter(Boolean)));
  const peDate = tanggalAkhir !== '-' ? tanggalAkhir : '15-12-2026';

  const tindakanSudah = [
    `Cek dan cocokkan data kasus di register Puskesmas dan data eRM.`,
    `Penyelidikan epidemiologi tanggal ${peDate}: wawancara kasus atau keluarga serta pengecekan faktor risiko di lapangan.`,
    penyakit.toLowerCase().includes('diare')
      ? `Kasus diberi pengobatan (oralit dan zink sesuai indikasi) dan penyuluhan cuci tangan pakai sabun serta air minum aman.`
      : `Kasus sudah mendapat tata laksana sesuai klinis dan penyuluhan PHBS/pencegahan penularan.`,
    `Hasil verifikasi disiapkan untuk diinput ke SKDR.`,
  ].join('\n');

  const nextWeek = minggu >= 52 ? 1 : minggu + 1;
  const rencanaTindakLanjut = [
    `Pantau kasus ${penyakit.toLowerCase()} baru setiap hari lewat register dan W2 minggu ke-${nextWeek}.`,
    desaUnik.length > 0
      ? `Kunjungan ulang dan pemantauan di Desa ${desaUnik.slice(0, 3).join(', ')}.`
      : `Lanjutkan pemantauan kasus di wilayah kerja Puskesmas.`,
    `Lanjutkan penyuluhan PHBS di desa dan posyandu.`,
    `Bila kasus bertambah atau mengelompok, segera lapor ke Dinkes ${titleCasePlace(profile.kabKota)} dan ambil sampel bila diperlukan.`,
  ].join('\n');

  const now = new Date();
  const jam = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

  return {
    jenisUnitPelapor: profile.jenisUnitPelapor || 'Puskesmas',
    kelompok: 'Pemerintah',
    tahun,
    mingguLabel: `Minggu ke-${minggu} s/d Minggu ke-${minggu}`,
    provinsi: profile.provinsi || 'JAWA BARAT',
    kabKota: profile.kabKota || 'KAB. CIAMIS',
    kecamatan: profile.kecamatan || 'CIMARAGAS',
    namaUnitPelapor: profile.unitPelapor || 'PKM. CIMARAGAS',
    penyakitAlert: penyakit,
    tanggalAlert: tanggalAkhir !== '-' ? tanggalAkhir : '15-12-2026',
    jamAlert: jam,
    jumlahKasus: sorted.length,
    jumlahKematian: 0,
    deskripsiKejadian,
    gejalaKlinis,
    kronologiKasus,
    tindakanSudah,
    rencanaTindakLanjut,
    diperiksaLab: 'Tidak',
    spesimenHasilLab: 'Tidak ada spesimen yang diambil.',
    jenisVerifikasi: 'Alert Benar, hasil verifikasi ditemukan kasus',
    verifikasi: 'Ya',
    respon24Jam: 'Ya',
    statusKlb: 'Tidak',
    kondisiAkhirKasus: 'Sehat',
    filePendukung: 'Ada (Terlampir)',
    namaPetugasVerifikator: profile.namaPelapor || '',
  };
}

export function formatEbsFullCopyText(p: EbsFormPayload, nomorEbsResmi?: string): string {
  const totalPria = sumBuckets(p.pria);
  const totalWanita = sumBuckets(p.wanita);
  return [
    `FORMULIR SURVEILANS BERBASIS KEJADIAN (EBS) — SKDR`,
    `Nomor EBS: ${nomorEbsResmi || '[Otomatis sistem SKDR]'}`,
    `Tanggal Laporan: ${p.tanggalLaporan}`,
    `Unit Pelapor: ${p.jenisUnitPelapor} / ${p.unitPelapor} (${p.kecamatan}, ${p.kabKota}, ${p.provinsi})`,
    `Pelapor: ${p.namaInstitusiPelapor || '-'} | No HP: ${p.noHpPelapor || '-'}`,
    `Status Kejadian: ${p.statusKejadian}`,
    `Tanggal Rumor Diketahui: ${p.tanggalRumorDiketahui}`,
    `Sumber Informasi / Verifikasi: ${p.sumberInformasi} / ${p.sumberVerifikasi}`,
    `Domisili Kasus: ${[p.kecamatanDomisili, p.kabKotaDomisili, p.provinsiDomisili].filter(Boolean).join(', ') || '(Campuran / luar wilayah)'}`,
    `17. Alamat Domisili Kasus: ${p.alamatDomisiliKasus || '-'}`,
    ``,
    `Penyakit Rumor: ${p.penyakitRumor}`,
    `Penyakit Terverifikasi: ${p.penyakitTerverifikasi}`,
    `Jumlah Kasus: ${p.jumlahKasus} (Pria: ${totalPria}, Wanita: ${totalWanita}) | Kematian: ${p.jumlahKematian}`,
    `Tanggal Mulai Bergejala: ${p.tanggalMulaiBergejala} | Datang ke Faskes: ${p.tanggalDatangFaskes}`,
    ``,
    `GEJALA:`,
    p.gejala,
    ``,
    `INFORMASI DAN KRONOLOGI KEJADIAN:`,
    p.informasiKronologi,
    ``,
    `DATA PENDUKUNG:`,
    p.dataPendukung,
    ``,
    `Pengambilan Spesimen: ${p.pengambilanSpesimen || '-'}`,
    `Tata Laksana Kasus: ${p.dilakukanTatalaksana || '-'} (${p.jenisTatalaksana || '-'}, ${p.tanggalTatalaksana || '-'})`,
    `Memenuhi Kriteria KLB: ${p.memenuhiKriteriaKlb || '-'}`,
    `Pengendalian Faktor Risiko (${p.tanggalPengendalianRisiko || '-'}):`,
    p.uraianPengendalianRisiko || '-',
    `Komunikasi Risiko / Penyuluhan: ${p.komunikasiRisiko || '-'} (${p.tanggalPenyuluhan || '-'})`,
  ].join('\n');
}

export function formatAlertFullCopyText(p: AlertVerificationPayload): string {
  return [
    `FORMULIR VERIFIKASI ALERT (PERINGATAN DINI) — SKDR`,
    `Unit Pelapor: ${p.namaUnitPelapor} (${p.kecamatan}, ${p.kabKota}, ${p.provinsi})`,
    `Tahun / Minggu: ${p.tahun} / ${p.mingguLabel}`,
    `Penyakit (Alert): ${p.penyakitAlert}`,
    `Tanggal & Jam Alert: ${p.tanggalAlert} pukul ${p.jamAlert}`,
    `Jumlah Kasus: ${p.jumlahKasus} | Kematian: ${p.jumlahKematian}`,
    ``,
    `DESKRIPSI KEJADIAN:`,
    p.deskripsiKejadian,
    ``,
    `GEJALA KLINIS & TGL MULAI SAKIT:`,
    p.gejalaKlinis,
    ``,
    `KRONOLOGI KASUS (2 MINGGU SEBELUM SAKIT):`,
    p.kronologiKasus,
    ``,
    `TINDAKAN YANG SUDAH DILAKUKAN:`,
    p.tindakanSudah,
    ``,
    `RENCANA TINDAK LANJUT:`,
    p.rencanaTindakLanjut,
    ``,
    `Diperiksa Lab: ${p.diperiksaLab} (${p.spesimenHasilLab})`,
    `Jenis Verifikasi: ${p.jenisVerifikasi}`,
    `Verifikasi: ${p.verifikasi} | Respon < 24 Jam: ${p.respon24Jam} | Status KLB: ${p.statusKlb} | Kondisi Akhir: ${p.kondisiAkhirKasus}`,
    `File Pendukung: ${p.filePendukung}`,
    `Petugas Verifikator: ${p.namaPetugasVerifikator || '-'}`,
  ].join('\n');
}
