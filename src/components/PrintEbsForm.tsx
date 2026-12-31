import { AGE_BUCKET_KEYS, STATUS_KEJADIAN_OPTIONS } from '../data/skdrCatalog';
import type { EbsFormPayload, UnitProfile } from '../types';
import { sumBuckets } from '../utils/surveillanceCopy';
import {
  getKopHeaderLabels,
  OfficialKopSurat,
  OfficialSignatureBlock,
} from './OfficialPrintParts';

interface PrintEbsFormProps {
  payload: EbsFormPayload;
  profile: UnitProfile;
  nomorEbsResmi?: string;
  includeBnba?: boolean;
}

function checkMark(active: boolean): string {
  return active ? '☑' : '☐';
}

export function PrintEbsForm({
  payload,
  profile,
  nomorEbsResmi,
  includeBnba = true,
}: PrintEbsFormProps) {
  const totalPria = sumBuckets(payload.pria);
  const totalWanita = sumBuckets(payload.wanita);
  const totalSemua = totalPria + totalWanita;

  const { unitHeader } = getKopHeaderLabels(profile);

  return (
    <div className="print-sheet text-black bg-white">
      {/* KOP SURAT KEDINASAN DENGAN LOGO */}
      <OfficialKopSurat profile={profile} />

      {/* JUDUL FORMULIR */}
      <div className="text-center mb-3">
        <div className="text-[10pt] font-bold uppercase tracking-wide">
          SISTEM KEWASPADAAN DINI DAN RESPON (SKDR) — KEMENTERIAN KESEHATAN RI
        </div>
        <div className="text-[12pt] font-bold uppercase underline mt-0.5">
          FORMULIR SURVEILANS BERBASIS KEJADIAN (EBS)
        </div>
      </div>

      {/* BAGIAN I */}
      <div className="font-bold text-[9.5pt] uppercase border border-black px-2 py-1 mb-0">
        BAGIAN I : INFORMASI DASAR
      </div>
      <table className="w-full border-collapse text-[8.8pt] mb-3">
        <thead>
          <tr>
            <th className="w-[6%] text-center font-bold">No</th>
            <th className="w-[38%] text-left font-bold">Elemen Data / Pertanyaan</th>
            <th className="w-[56%] text-left font-bold">Isian / Pilihan</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td className="text-center">1</td>
            <td>Nomor EBS</td>
            <td>{nomorEbsResmi || '[Otomatis oleh sistem SKDR saat disimpan]'}</td>
          </tr>
          <tr>
            <td className="text-center">2</td>
            <td>Tanggal Laporan</td>
            <td>{payload.tanggalLaporan || '-'}</td>
          </tr>
          <tr>
            <td className="text-center">3</td>
            <td>Jenis Unit Pelapor *</td>
            <td className="font-bold">{payload.jenisUnitPelapor || '-'}</td>
          </tr>
          <tr>
            <td className="text-center">4</td>
            <td>Provinsi *</td>
            <td>{payload.provinsi || '-'}</td>
          </tr>
          <tr>
            <td className="text-center">5</td>
            <td>Kab/Kota *</td>
            <td>{payload.kabKota || '-'}</td>
          </tr>
          <tr>
            <td className="text-center">6</td>
            <td>Kecamatan *</td>
            <td>{payload.kecamatan || '-'}</td>
          </tr>
          <tr>
            <td className="text-center">7</td>
            <td>Unit Pelapor *</td>
            <td className="font-bold">{payload.unitPelapor || '-'}</td>
          </tr>
          <tr>
            <td className="text-center">8</td>
            <td>Nama dan Institusi Pelapor *</td>
            <td>{payload.namaInstitusiPelapor || '-'}</td>
          </tr>
          <tr>
            <td className="text-center">9</td>
            <td>No. Handphone Pelapor</td>
            <td>{payload.noHpPelapor || '-'}</td>
          </tr>
          <tr>
            <td className="text-center">10</td>
            <td>Status Kejadian</td>
            <td>
              <div className="mb-1">Pilihan: <strong>{payload.statusKejadian || '-'}</strong></div>
              <div className="text-[8.2pt] leading-snug">
                {STATUS_KEJADIAN_OPTIONS.map((opt) => (
                  <span key={opt} className="inline-block mr-3">
                    {checkMark(payload.statusKejadian === opt)} {opt}
                  </span>
                ))}
              </div>
            </td>
          </tr>
          <tr>
            <td className="text-center">11</td>
            <td>Tanggal Rumor Diketahui *</td>
            <td>{payload.tanggalRumorDiketahui || '-'}</td>
          </tr>
          <tr>
            <td className="text-center">12</td>
            <td>Sumber Informasi</td>
            <td>{payload.sumberInformasi || '-'}</td>
          </tr>
          <tr>
            <td className="text-center">13</td>
            <td>Sumber Verifikasi</td>
            <td>{payload.sumberVerifikasi || '-'}</td>
          </tr>
          <tr>
            <td className="text-center">14</td>
            <td>Provinsi Domisili Kasus</td>
            <td>{payload.provinsiDomisili || '-'}</td>
          </tr>
          <tr>
            <td className="text-center">15</td>
            <td>Kab/Kota Domisili Kasus</td>
            <td>{payload.kabKotaDomisili || '-'}</td>
          </tr>
          <tr>
            <td className="text-center">16</td>
            <td>Kecamatan Domisili Kasus</td>
            <td>{payload.kecamatanDomisili || '-'}</td>
          </tr>
          <tr>
            <td className="text-center">17</td>
            <td>Alamat Domisili Kasus</td>
            <td>{payload.alamatDomisiliKasus || '-'}</td>
          </tr>
        </tbody>
      </table>

      {/* BAGIAN II */}
      <div className="print-page-break" />
      <div className="font-bold text-[9.5pt] uppercase border border-black px-2 py-1 mb-0">
        BAGIAN II : INFORMASI PENYAKIT, LABORATORIUM, TATA LAKSANA &amp; STATUS KLB
      </div>
      <table className="w-full border-collapse text-[8.8pt] mb-2">
        <thead>
          <tr>
            <th className="w-[6%] text-center font-bold">No</th>
            <th className="w-[36%] text-left font-bold">Elemen Data / Pertanyaan</th>
            <th className="w-[58%] text-left font-bold">Isian / Pilihan</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td className="text-center">1</td>
            <td>Penyakit Rumor *</td>
            <td className="font-bold">{payload.penyakitRumor || '-'}</td>
          </tr>
          <tr>
            <td className="text-center">2</td>
            <td>Penyakit Terverifikasi</td>
            <td className="font-bold">{payload.penyakitTerverifikasi || '-'}</td>
          </tr>
          <tr>
            <td className="text-center">3</td>
            <td>Jumlah Kasus *</td>
            <td className="font-bold">{payload.jumlahKasus}</td>
          </tr>
          <tr>
            <td className="text-center">4</td>
            <td>Jumlah Kematian</td>
            <td>{payload.jumlahKematian}</td>
          </tr>
        </tbody>
      </table>

      <div className="text-[8.6pt] font-bold mb-1">
        5. Data Berdasarkan Usia dan Jenis Kelamin (Total Pria + Wanita harus sama dengan No. 3 Jumlah Kasus)
      </div>
      <table className="w-full border-collapse text-[8pt] text-center mb-2">
        <thead>
          <tr>
            <th className="text-left font-bold">Kelompok</th>
            {AGE_BUCKET_KEYS.map((k) => (
              <th key={k} className="font-bold">{k}</th>
            ))}
            <th className="font-bold">Total</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td className="text-left font-bold">PRIA</td>
            {AGE_BUCKET_KEYS.map((k) => (
              <td key={k}>{payload.pria[k] || 0}</td>
            ))}
            <td className="font-bold">{totalPria}</td>
          </tr>
          <tr>
            <td className="text-left font-bold">WANITA</td>
            {AGE_BUCKET_KEYS.map((k) => (
              <td key={k}>{payload.wanita[k] || 0}</td>
            ))}
            <td className="font-bold">{totalWanita}</td>
          </tr>
          <tr>
            <td colSpan={12} className="text-right font-bold">
              TOTAL KASUS (PRIA + WANITA) :
            </td>
            <td className="font-bold">{totalSemua}</td>
          </tr>
        </tbody>
      </table>

      <table className="w-full border-collapse text-[8.6pt] mb-2">
        <tbody>
          <tr>
            <td className="w-[6%] text-center">6</td>
            <td className="w-[36%]">Gejala</td>
            <td className="w-[58%] whitespace-pre-line">{payload.gejala || '-'}</td>
          </tr>
          <tr>
            <td className="text-center">7</td>
            <td>Tanggal Mulai Bergejala</td>
            <td>{payload.tanggalMulaiBergejala || '-'}</td>
          </tr>
          <tr>
            <td className="text-center">8</td>
            <td>Tanggal Meninggal</td>
            <td>{payload.tanggalMeninggal || '-'}</td>
          </tr>
          <tr>
            <td className="text-center">9</td>
            <td>Tanggal Datang ke Faskes</td>
            <td>{payload.tanggalDatangFaskes || '-'}</td>
          </tr>
          <tr>
            <td className="text-center">10</td>
            <td>Informasi dan Kronologi Kejadian</td>
            <td className="whitespace-pre-line">{payload.informasiKronologi || '-'}</td>
          </tr>
          <tr>
            <td className="text-center">11</td>
            <td>Data Pendukung</td>
            <td className="whitespace-pre-line">{payload.dataPendukung || '-'}</td>
          </tr>
        </tbody>
      </table>

      <div className="font-bold text-[8.6pt] uppercase border border-black px-2 py-0.5 mt-2">
        A. Dukungan Laboratorium
      </div>
      <table className="w-full border-collapse text-[8.4pt] mb-2">
        <tbody>
          <tr>
            <td className="w-[6%] text-center">12</td>
            <td className="w-[36%]">Pengambilan Spesimen</td>
            <td className="w-[58%]">
              {checkMark(payload.pengambilanSpesimen === 'Tidak')} Tidak{' '}
              &nbsp;&nbsp;{checkMark(payload.pengambilanSpesimen === 'Ya')} Ya
            </td>
          </tr>
          <tr>
            <td className="text-center">13</td>
            <td>Jumlah Orang Diperiksa</td>
            <td>{payload.jumlahOrangDiperiksa || '-'}</td>
          </tr>
          <tr>
            <td className="text-center">14</td>
            <td>Tanggal Pengambilan Spesimen</td>
            <td>{payload.tanggalPengambilanSpesimen || '-'}</td>
          </tr>
          <tr>
            <td className="text-center">15</td>
            <td>Tanggal Pengiriman Spesimen</td>
            <td>{payload.tanggalPengirimanSpesimen || '-'}</td>
          </tr>
          <tr>
            <td className="text-center">16</td>
            <td>Tanggal Hasil Lab</td>
            <td>{payload.tanggalHasilLab || '-'}</td>
          </tr>
          <tr>
            <td className="text-center">17</td>
            <td>Hasil Laboratorium</td>
            <td>{payload.hasilLaboratorium || '- Pilih -'}</td>
          </tr>
          <tr>
            <td className="text-center">18</td>
            <td>Jumlah Orang Hasil Lab Positif</td>
            <td>{payload.jumlahPositifLab || '-'}</td>
          </tr>
        </tbody>
      </table>

      <div className="font-bold text-[8.6pt] uppercase border border-black px-2 py-0.5">
        B. Tata Laksana Kasus
      </div>
      <table className="w-full border-collapse text-[8.4pt] mb-2">
        <tbody>
          <tr>
            <td className="w-[6%] text-center">19</td>
            <td className="w-[36%]">Dilakukan tata laksana kasus?</td>
            <td className="w-[58%]">
              {checkMark(payload.dilakukanTatalaksana === 'Tidak')} Tidak{' '}
              &nbsp;&nbsp;{checkMark(payload.dilakukanTatalaksana === 'Ya')} Ya
            </td>
          </tr>
          <tr>
            <td className="text-center">20</td>
            <td>Tanggal Tatalaksana Kasus</td>
            <td>{payload.tanggalTatalaksana || '-'}</td>
          </tr>
          <tr>
            <td className="text-center">21</td>
            <td>Jenis Tata Laksana Kasus</td>
            <td>
              {(['Isolasi', 'Karantina', 'Pengobatan', 'Rujukan'] as const).map((opt) => (
                <span key={opt} className="inline-block mr-3">
                  {checkMark(payload.jenisTatalaksana === opt)} {opt}
                </span>
              ))}
            </td>
          </tr>
        </tbody>
      </table>

      <div className="font-bold text-[8.6pt] uppercase border border-black px-2 py-0.5">
        C. Status KLB
      </div>
      <table className="w-full border-collapse text-[8.4pt] mb-2">
        <tbody>
          <tr>
            <td className="w-[6%] text-center">22</td>
            <td className="w-[36%]">Memenuhi kriteria KLB?</td>
            <td className="w-[58%]">
              {checkMark(payload.memenuhiKriteriaKlb === 'Tidak')} Tidak{' '}
              &nbsp;&nbsp;{checkMark(payload.memenuhiKriteriaKlb === 'Ya')} Ya
            </td>
          </tr>
          <tr>
            <td className="text-center">23</td>
            <td>Formulir W1 (&lt;24 jam)</td>
            <td>
              {checkMark(payload.formulirW1 === 'Tidak')} Tidak{' '}
              &nbsp;&nbsp;{checkMark(payload.formulirW1 === 'Ya')} Ya
              {payload.sumberW1 ? ` · Sumber: ${payload.sumberW1}` : ''}
              {payload.tanggalFormulirW1 ? ` · Tgl: ${payload.tanggalFormulirW1}` : ''}
            </td>
          </tr>
          <tr>
            <td className="text-center">24</td>
            <td>SK KLB &amp; Tgl Dimulai</td>
            <td>
              {checkMark(payload.skKlb === 'Tidak')} Tidak{' '}
              &nbsp;&nbsp;{checkMark(payload.skKlb === 'Ya')} Ya
              {payload.tanggalKlbDimulai ? ` · Tgl: ${payload.tanggalKlbDimulai}` : ''}
            </td>
          </tr>
          <tr>
            <td className="text-center">25</td>
            <td>Tanggal Penyelidikan Epidemiologi (PE)</td>
            <td>{payload.tanggalPe || '-'}</td>
          </tr>
          <tr>
            <td className="text-center">26</td>
            <td>Mobilisasi TGC</td>
            <td>
              {checkMark(payload.mobilisasiTgc === 'Tidak')} Tidak{' '}
              &nbsp;&nbsp;{checkMark(payload.mobilisasiTgc === 'Ya')} Ya
              {payload.tanggalMobilisasiTgc ? ` · Tgl: ${payload.tanggalMobilisasiTgc}` : ''}
            </td>
          </tr>
          <tr>
            <td className="text-center">27</td>
            <td>Status KLB / Tgl Berakhir / No. ID KLB</td>
            <td>
              {payload.statusKlbSaatIni || '-'}
              {payload.tanggalKlbBerakhir ? ` · Berakhir: ${payload.tanggalKlbBerakhir}` : ''}
              {payload.noIdKlb ? ` · ID: ${payload.noIdKlb}` : ''}
            </td>
          </tr>
        </tbody>
      </table>

      <div className="font-bold text-[8.6pt] uppercase border border-black px-2 py-0.5">
        D. Tindakan yang Sudah Dilakukan
      </div>
      <table className="w-full border-collapse text-[8.4pt] mb-4">
        <tbody>
          <tr>
            <td className="w-[6%] text-center">28</td>
            <td className="w-[36%]">Pengendalian Faktor Risiko</td>
            <td className="w-[58%]">
              {checkMark(payload.pengendalianFaktorRisiko === 'Tidak')} Tidak{' '}
              &nbsp;&nbsp;{checkMark(payload.pengendalianFaktorRisiko === 'Ya')} Ya
              {payload.tanggalPengendalianRisiko ? ` · Tgl: ${payload.tanggalPengendalianRisiko}` : ''}
            </td>
          </tr>
          <tr>
            <td className="text-center">29</td>
            <td>Uraian Pengendalian Faktor Risiko</td>
            <td className="whitespace-pre-line">{payload.uraianPengendalianRisiko || '-'}</td>
          </tr>
          <tr>
            <td className="text-center">30</td>
            <td>Komunikasi Risiko / Penyuluhan</td>
            <td>
              {checkMark(payload.komunikasiRisiko === 'Tidak')} Tidak{' '}
              &nbsp;&nbsp;{checkMark(payload.komunikasiRisiko === 'Ya')} Ya
              {payload.tanggalPenyuluhan ? ` · Tgl: ${payload.tanggalPenyuluhan}` : ''}
            </td>
          </tr>
          <tr>
            <td className="text-center">31</td>
            <td>Koordinasi Lintas Sektor / LP</td>
            <td>
              {checkMark(payload.koordinasiLintasSektor === 'Tidak')} Tidak{' '}
              &nbsp;&nbsp;{checkMark(payload.koordinasiLintasSektor === 'Ya')} Ya
              {payload.tanggalKoordinasiLpLs ? ` · Tgl: ${payload.tanggalKoordinasiLpLs}` : ''}
            </td>
          </tr>
        </tbody>
      </table>

      {/* BLOK TANDA TANGAN & STEMPEL KEDINASAN */}
      <OfficialSignatureBlock
        profile={profile}
        dateLabel={payload.tanggalLaporan || ''}
        rightRole="Petugas Surveilans,"
        rightName={profile.namaPelapor || payload.namaInstitusiPelapor || ''}
      />

      {/* LAMPIRAN BNBA (By Name By Address) HITAM-PUTIH */}
      {includeBnba && payload.bnbaSnapshot && payload.bnbaSnapshot.length > 0 && (
        <>
          <div className="print-page-break" />
          <div className="border-b-[1.5pt] border-black pb-1.5 mb-2">
            <div className="text-[10.5pt] font-bold uppercase tracking-wide">
              LAMPIRAN : DAFTAR KASUS BY NAME BY ADDRESS (BNBA)
            </div>
            <div className="text-[8.4pt] mt-0.5">
              {unitHeader} · Penyakit: <strong>{payload.penyakitRumor}</strong> · Tanggal Laporan: {payload.tanggalLaporan || '-'} · Total: <strong>{payload.bnbaSnapshot.length} kasus</strong> (L: {payload.bnbaSnapshot.filter((b) => b.jenisKelamin === 'L').length}, P: {payload.bnbaSnapshot.filter((b) => b.jenisKelamin === 'P').length})
              {nomorEbsResmi ? ` · No. EBS: ${nomorEbsResmi}` : ''}
            </div>
          </div>

          <table className="w-full border-collapse text-[7.4pt] mb-3">
            <thead>
              <tr>
                <th className="text-center font-bold w-[4%]">No</th>
                <th className="text-left font-bold w-[12%]">Tgl / Mgg / Faskes</th>
                <th className="text-left font-bold w-[15%]">Nama Lengkap / eRM</th>
                <th className="text-center font-bold w-[4%]">L/P</th>
                <th className="text-center font-bold w-[7%]">Umur</th>
                <th className="text-left font-bold w-[21%]">Alamat Lengkap / Telp</th>
                <th className="text-left font-bold w-[13%]">Penyakit / ICD-X</th>
                <th className="text-left font-bold w-[24%]">Keluhan / Vital / Terapi</th>
              </tr>
            </thead>
            <tbody>
              {payload.bnbaSnapshot.map((b) => (
                <tr key={`${b.idSkdr}-${b.no}`}>
                  <td className="text-center align-top">{b.no}</td>
                  <td className="align-top">
                    <div className="whitespace-nowrap">{b.tglPeriksa}</div>
                    <div className="whitespace-nowrap">W{b.minggu}/{b.tahun}</div>
                    {b.namaFaskes && <div className="font-bold mt-0.5 leading-tight">{b.namaFaskes}</div>}
                  </td>
                  <td className="align-top">
                    <div className="font-bold">{b.namaPasien}</div>
                    {b.noErm && <div>eRM: {b.noErm}</div>}
                    {b.nikMasked && <div>NIK: {b.nikMasked}</div>}
                  </td>
                  <td className="text-center align-top">{b.jenisKelamin || '-'}</td>
                  <td className="text-center align-top whitespace-nowrap">{b.umur}</td>
                  <td className="align-top">
                    <div>{b.alamatLengkap}</div>
                    {b.noTelp && <div>Telp: {b.noTelp}</div>}
                  </td>
                  <td className="align-top">
                    <div>{b.kasus}</div>
                    {b.icdX && <div>ICD-X: {b.icdX}</div>}
                  </td>
                  <td className="align-top">
                    {b.keluhanUtama && <div>{b.keluhanUtama}</div>}
                    {b.tandaVital && <div>{b.tandaVital}</div>}
                    {b.terapi && <div>Tx: {b.terapi}</div>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="text-[7.5pt] italic mb-4">
            Catatan: Arsip data BNBA ini bersifat rahasia kedinasan untuk keperluan penyelidikan epidemiologi dan verifikasi SKDR. Tidak untuk disebarluaskan kepada pihak yang tidak berwenang.
          </div>

          <OfficialSignatureBlock
            profile={profile}
            dateLabel={payload.tanggalLaporan || ''}
            rightRole="Petugas Surveilans,"
            rightName={profile.namaPelapor || payload.namaInstitusiPelapor || ''}
            singleRightOnly
          />
        </>
      )}
    </div>
  );
}
