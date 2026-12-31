import type { EbsFormPayload, EbsReportDoc, SbmReportDoc, UnitProfile } from '../types';
import { emptyAgeBuckets } from './surveillanceCopy';

export const SBM_SOURCE_LABEL = 'Surveilans Berbasis Masyarakat (SBM)';

export function isSbmEbsReport(report: Pick<EbsReportDoc, 'payload'>): boolean {
  return (report.payload?.sumberInformasi || '').trim() === SBM_SOURCE_LABEL;
}

export function formatSbmLocation(
  sbm: Pick<SbmReportDoc, 'desa' | 'dusun' | 'rw' | 'rt' | 'patokanLokasi'>,
): string {
  const parts: string[] = [];
  if (sbm.desa) {
    parts.push(/^luar wilayah|^tidak yakin/i.test(sbm.desa) ? sbm.desa : `Desa ${sbm.desa}`);
  }
  if (sbm.dusun && !/^tidak tahu/i.test(sbm.dusun)) {
    parts.push(`Dusun ${sbm.dusun}`);
  }
  if (sbm.rw && !/^tidak tahu/i.test(sbm.rw)) {
    parts.push(sbm.rw);
  }
  if (sbm.rt && !/^tidak tahu/i.test(sbm.rt)) {
    parts.push(sbm.rt);
  }
  const base = parts.join(', ') || 'Lokasi belum dipastikan';
  if (sbm.patokanLokasi?.trim()) {
    return `${base} (patokan: ${sbm.patokanLokasi.trim()})`;
  }
  return base;
}

function certaintyText(c: SbmReportDoc['tingkatKepastian']): string {
  if (c === 'yakin') return 'dialami sendiri / keluarga pelapor';
  if (c === 'melihat') return 'dilihat langsung oleh pelapor di lingkungan sekitar';
  return 'kabar / informasi sepintas dari warga sekitar (perlu verifikasi lapangan)';
}

/**
 * Mengubah 1 laporan masyarakat (SBM) menjadi payload Formulir EBS SKDR lengkap
 * dengan Bagian 12. Sumber Informasi otomatis = "Surveilans Berbasis Masyarakat (SBM)".
 */
export function generateEbsPayloadFromSbm(
  sbm: SbmReportDoc,
  profile: UnitProfile,
): EbsFormPayload {
  const lokasi = formatSbmLocation(sbm);
  const unitDisplay = (profile.unitPelapor || 'PKM. CIMARAGAS').replace(
    /^PKM\.?\s*/i,
    'UPTD Puskesmas ',
  );
  const jumlah = Math.max(1, sbm.estimasiJumlah || 1);
  const jumlahText =
    sbm.estimasiLabel && sbm.estimasiLabel !== 'Tidak tahu'
      ? `perkiraan ${sbm.estimasiLabel} kasus/ekor`
      : 'jumlah belum dipastikan (perlu verifikasi lapangan)';
  const kematianText = sbm.adaKematian
    ? `Dilaporkan ada kematian (${sbm.kematianJumlah || 1}).`
    : 'Tidak ada laporan kematian (atau belum diketahui).';
  const berobatText = sbm.sudahBerobat
    ? `Status berobat ke faskes: ${sbm.sudahBerobat}.`
    : '';
  const catatanExtra = sbm.catatan?.trim() ? ` Keterangan pelapor: ${sbm.catatan.trim()}` : '';
  const rtRwMissing =
    (!sbm.rt || /^tidak tahu/i.test(sbm.rt)) || (!sbm.rw || /^tidak tahu/i.test(sbm.rw));
  const tindakText = rtRwMissing
    ? 'Lokasi RT/RW belum lengkap; petugas surveilans akan koordinasi dengan bidan desa/kader setempat untuk memastikan titik kasus.'
    : 'Petugas surveilans akan melakukan verifikasi lapangan <24 jam bersama kader/bidan desa.';

  const informasiKronologi = [
    `Pada ${sbm.tanggalLapor} ${unitDisplay} menerima laporan Surveilans Berbasis Masyarakat (SBM) tiket ${sbm.tiketKode} dari ${sbm.peranPelapor || 'Warga'} mengenai "${sbm.sinyalLabel}" (${certaintyText(sbm.tingkatKepastian)}).`,
    `Lokasi: ${lokasi}.`,
    `Perkiraan kejadian: ${jumlahText}, mulai ${sbm.mulaiKejadian || 'belum diketahui'}.`,
    kematianText,
    berobatText,
    tindakText,
    catatanExtra,
  ]
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();

  const namaPelaporDefault = profile.namaPelapor
    ? `${profile.namaPelapor} - ${profile.unitPelapor.replace(/^PKM\.?\s*/i, 'PKM ')}`
    : '';

  return {
    tanggalLaporan: sbm.tanggalLapor,
    jenisUnitPelapor: profile.jenisUnitPelapor || 'Puskesmas',
    provinsi: profile.provinsi || 'JAWA BARAT',
    kabKota: profile.kabKota || 'KAB. CIAMIS',
    kecamatan: profile.kecamatan || 'CIMARAGAS',
    unitPelapor: profile.unitPelapor || 'PKM. CIMARAGAS',
    namaInstitusiPelapor: namaPelaporDefault,
    noHpPelapor: profile.noHpPelapor || '',
    statusKejadian: 'Dalam investigasi',
    tanggalRumorDiketahui: sbm.tanggalLapor,
    sumberInformasi: SBM_SOURCE_LABEL,
    sumberVerifikasi: 'Petugas Puskesmas',
    provinsiDomisili:
      sbm.desa && !/luar wilayah|tidak yakin|belum tahu/i.test(sbm.desa)
        ? profile.provinsi || 'JAWA BARAT'
        : '',
    kabKotaDomisili:
      sbm.desa && !/luar wilayah|tidak yakin|belum tahu/i.test(sbm.desa)
        ? profile.kabKota || 'KAB. CIAMIS'
        : '',
    kecamatanDomisili:
      sbm.desa && !/luar wilayah|tidak yakin|belum tahu/i.test(sbm.desa)
        ? profile.kecamatan || 'CIMARAGAS'
        : '',
    alamatDomisiliKasus: [
      sbm.dusun ? `Dsn. ${sbm.dusun}` : '',
      sbm.rt || sbm.rw ? `RT ${sbm.rt || '-'}/RW ${sbm.rw || '-'}` : '',
      sbm.desa ? `Ds. ${sbm.desa}` : '',
      sbm.patokanLokasi ? `(${sbm.patokanLokasi})` : '',
    ]
      .filter(Boolean)
      .join(', '),

    penyakitRumor: sbm.penyakitEbs || 'Kluster penyakit yang tidak lazim',
    penyakitTerverifikasi: sbm.penyakitEbs || 'Kluster penyakit yang tidak lazim',
    jumlahKasus: jumlah,
    jumlahKematian: sbm.adaKematian ? Math.max(1, sbm.kematianJumlah || 1) : 0,
    pria: emptyAgeBuckets(),
    wanita: emptyAgeBuckets(),
    gejala: `${sbm.sinyalLabel}. (Rincian klinis menunggu hasil verifikasi lapangan petugas Puskesmas.)`,
    tanggalMulaiBergejala: sbm.tanggalLapor,
    tanggalMeninggal: '',
    tanggalDatangFaskes: '',
    informasiKronologi,
    dataPendukung: `Laporan Masyarakat (SBM) — Tiket ${sbm.tiketKode} (${sbm.tanggalLapor}, pelapor: ${sbm.peranPelapor || 'Warga'})`,

    pengambilanSpesimen: 'Tidak',
    jumlahOrangDiperiksa: '',
    tanggalPengambilanSpesimen: '',
    tanggalPengirimanSpesimen: '',
    tanggalHasilLab: '',
    hasilLaboratorium: '- Pilih -',
    jumlahPositifLab: '',

    dilakukanTatalaksana: sbm.sudahBerobat === 'Sudah' ? 'Ya' : 'Tidak',
    tanggalTatalaksana: sbm.sudahBerobat === 'Sudah' ? sbm.tanggalLapor : '',
    jenisTatalaksana: sbm.sudahBerobat === 'Sudah' ? 'Pengobatan' : '',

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

    pengendalianFaktorRisiko: 'Tidak',
    tanggalPengendalianRisiko: '',
    uraianPengendalianRisiko:
      'Rencana tindak lanjut: koordinasi bidan desa/kader setempat, verifikasi lapangan, dan edukasi PHBS sesuai temuan.',
    komunikasiRisiko: 'Ya',
    tanggalPenyuluhan: sbm.tanggalLapor,
    koordinasiLintasSektor: '',
    tanggalKoordinasiLpLs: '',

    bnbaSnapshot: [],
  };
}
