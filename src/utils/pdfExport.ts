import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { AGE_BUCKET_KEYS, STATUS_KEJADIAN_OPTIONS } from '../data/skdrCatalog';
import type {
  AlertVerificationPayload,
  EbsFormPayload,
  UnitProfile,
  W2Counts,
} from '../types';
import { titleCasePlace } from './fileParser';
import {
  loadImageForPdf,
  type LoadedPdfImage,
  resolvePrintAssets,
} from './printAssets';
import { sumBuckets } from './surveillanceCopy';
import { W2_DISEASES, W2_TOTAL_ROW } from './w2Report';

interface ResolvedPdfImages {
  logo: LoadedPdfImage | null;
  ttdKepala: LoadedPdfImage | null;
  ttdPelapor: LoadedPdfImage | null;
  stempel: LoadedPdfImage | null;
}

async function preparePdfAssets(profile: UnitProfile) {
  const { logoUrl, ttdKepalaUrl, ttdPelaporUrl, stempelUrl, config } = resolvePrintAssets(profile);
  const [logo, ttdKepala, ttdPelapor, stempel] = await Promise.all([
    config.showLogo ? loadImageForPdf(logoUrl, { grayscale: config.logoGrayscale }) : null,
    config.showTtdKepala ? loadImageForPdf(ttdKepalaUrl, { grayscale: config.ttdGrayscale }) : null,
    config.showTtdPelapor
      ? loadImageForPdf(ttdPelaporUrl, { grayscale: config.ttdGrayscale })
      : null,
    config.showStempel
      ? loadImageForPdf(stempelUrl, {
          grayscale: config.ttdGrayscale,
          opacity: config.stempelOpacity,
        })
      : null,
  ]);
  return {
    config,
    images: { logo, ttdKepala, ttdPelapor, stempel } satisfies ResolvedPdfImages,
  };
}

type JsPdfWithTable = jsPDF & {
  lastAutoTable?: { finalY: number };
};

function sanitizePdfText(raw: unknown): string {
  return String(raw ?? '')
    .replace(/\u00a0/g, ' ')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[—–]/g, '-')
    .replace(/·/g, ' | ')
    .replace(/☑/g, '[X]')
    .replace(/☐/g, '[ ]')
    .replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF]/g, '');
}

function box(checked: boolean): string {
  return checked ? '[X]' : '[ ]';
}

function safeFileSlug(text: string): string {
  return (text || 'dokumen')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
}

function getHeaderLabels(profile: UnitProfile) {
  const kabHeader = (profile.kabKota || 'KAB. CIAMIS')
    .replace(/^KAB\.?\s*/i, 'KABUPATEN ')
    .toUpperCase();
  const unitHeader = (profile.unitPelapor || 'PKM. CIMARAGAS')
    .replace(/^PKM\.?\s*/i, 'UPTD PUSKESMAS ')
    .toUpperCase();
  const kecTitle = titleCasePlace(profile.kecamatan || 'Cimaragas');
  const kabTitle = titleCasePlace(
    (profile.kabKota || 'Kab. Ciamis').replace(/^KAB\.?\s*/i, 'Kab. '),
  );
  const alamat =
    profile.alamatUnit ||
    `Kecamatan ${kecTitle}, ${kabTitle}, ${titleCasePlace(profile.provinsi || 'Jawa Barat')}`;
  return { kabHeader, unitHeader, kecTitle, alamat };
}

function drawKopSurat(
  doc: jsPDF,
  profile: UnitProfile,
  marginX: number,
  logoImg: LoadedPdfImage | null,
  config: ReturnType<typeof resolvePrintAssets>['config'],
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const centerX = pageWidth / 2;
  const { kabHeader, unitHeader, alamat } = getHeaderLabels(profile);

  const topY = 12;
  let y = topY + 3.5;
  doc.setTextColor(0, 0, 0);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text(sanitizePdfText(`PEMERINTAH ${kabHeader}`), centerX, y, { align: 'center' });

  y += 4.8;
  doc.setFontSize(11);
  doc.text('DINAS KESEHATAN', centerX, y, { align: 'center' });

  y += 5.5;
  doc.setFontSize(13);
  doc.text(sanitizePdfText(unitHeader), centerX, y, { align: 'center' });

  y += 4.4;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.1);
  const contact = profile.noHpPelapor ? `${alamat} | Telp/WA: ${profile.noHpPelapor}` : alamat;
  const contactLines = doc.splitTextToSize(
    sanitizePdfText(contact),
    pageWidth - marginX * 2 - 40,
  ) as string[];
  doc.text(contactLines, centerX, y, { align: 'center' });
  const textBottomY = y + Math.max(0, contactLines.length - 1) * 3.6 + 2.6;

  // Ensure enough height for logo on left
  let logoH = 0;
  let logoW = config.logoWidthMm;
  if (logoImg) {
    const ratio = logoImg.height / Math.max(1, logoImg.width);
    logoH = logoW * ratio;
  }
  const ruleY = Math.max(textBottomY, topY + logoH * 0.92 + 2.2, topY + 21);

  if (logoImg) {
    const centerBlockY = topY + (ruleY - topY) / 2 - 0.8;
    const lx = marginX + 2 + config.logoOffsetXMm;
    const ly = centerBlockY - logoH / 2 + config.logoOffsetYMm;
    doc.addImage(logoImg.dataUrl, 'PNG', lx, ly, logoW, logoH);
  }

  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.7);
  doc.line(marginX, ruleY, pageWidth - marginX, ruleY);
  doc.setLineWidth(0.25);
  doc.line(marginX, ruleY + 0.9, pageWidth - marginX, ruleY + 0.9);

  return ruleY + 5.5;
}

function drawSectionHeader(
  doc: JsPdfWithTable,
  title: string,
  y: number,
  marginX: number,
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const width = pageWidth - marginX * 2;
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.25);
  doc.rect(marginX, y, width, 6.2);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(0, 0, 0);
  doc.text(sanitizePdfText(title), marginX + 2.2, y + 4.3);
  return y + 6.2;
}

function drawImageBottomCentered(
  doc: jsPDF,
  img: LoadedPdfImage | null,
  centerX: number,
  baselineY: number,
  widthMm: number,
  offsetXMm: number,
  offsetYMm: number,
) {
  if (!img) return;
  const ratio = img.height / Math.max(1, img.width);
  const heightMm = widthMm * ratio;
  const x = centerX - widthMm / 2 + offsetXMm;
  const y = baselineY - heightMm + offsetYMm;
  doc.addImage(img.dataUrl, 'PNG', x, y, widthMm, heightMm);
}

function drawTwoSignatures(
  doc: JsPdfWithTable,
  y: number,
  profile: UnitProfile,
  dateLabel: string,
  rightRole: string,
  rightName: string,
  marginX: number,
  images: ResolvedPdfImages,
  config: ReturnType<typeof resolvePrintAssets>['config'],
) {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const { unitHeader, kecTitle } = getHeaderLabels(profile);

  if (y + 38 > pageHeight - 12) {
    doc.addPage();
    y = 18;
  }

  const leftCenter = marginX + (pageWidth - marginX * 2) * 0.25;
  const rightCenter = marginX + (pageWidth - marginX * 2) * 0.75;

  doc.setTextColor(0, 0, 0);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);

  doc.text('Mengetahui,', leftCenter, y, { align: 'center' });
  doc.text(sanitizePdfText(`Kepala ${unitHeader}`), leftCenter, y + 4.3, { align: 'center' });

  doc.text(
    sanitizePdfText(`${kecTitle}, ${dateLabel || '....................'}`),
    rightCenter,
    y,
    { align: 'center' },
  );
  doc.text(sanitizePdfText(rightRole), rightCenter, y + 4.3, { align: 'center' });

  const nameY = y + 25.5;
  const signBaselineY = nameY - 2;

  // Draw stamp underneath signatures so TTD stays crisp on top
  if (images.stempel) {
    const targetX = config.stempelTarget === 'pelapor' ? rightCenter : leftCenter;
    drawImageBottomCentered(
      doc,
      images.stempel,
      targetX,
      signBaselineY + 3,
      config.stempelSizeMm,
      config.stempelOffsetXMm,
      config.stempelOffsetYMm,
    );
  }
  drawImageBottomCentered(
    doc,
    images.ttdKepala,
    leftCenter,
    signBaselineY,
    config.ttdKepalaWidthMm,
    config.ttdKepalaOffsetXMm,
    config.ttdKepalaOffsetYMm,
  );
  drawImageBottomCentered(
    doc,
    images.ttdPelapor,
    rightCenter,
    signBaselineY,
    config.ttdPelaporWidthMm,
    config.ttdPelaporOffsetXMm,
    config.ttdPelaporOffsetYMm,
  );

  doc.setFont('helvetica', 'bold');
  const kepala = sanitizePdfText(profile.namaKepala || '........................................');
  const petugas = sanitizePdfText(rightName || '........................................');
  doc.text(kepala, leftCenter, nameY, { align: 'center' });
  doc.text(petugas, rightCenter, nameY, { align: 'center' });

  // Underline names
  doc.setLineWidth(0.25);
  const kW = doc.getTextWidth(kepala);
  const pW = doc.getTextWidth(petugas);
  doc.line(leftCenter - kW / 2, nameY + 0.8, leftCenter + kW / 2, nameY + 0.8);
  doc.line(rightCenter - pW / 2, nameY + 0.8, rightCenter + pW / 2, nameY + 0.8);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.4);
  doc.text(
    sanitizePdfText(`NIP. ${profile.nipKepala || '................................'}`),
    leftCenter,
    nameY + 4.5,
    { align: 'center' },
  );
  doc.text(
    sanitizePdfText(`NIP. ${profile.nipPelapor || '................................'}`),
    rightCenter,
    nameY + 4.5,
    { align: 'center' },
  );
}

const MONO_TABLE_BASE = {
  theme: 'grid' as const,
  styles: {
    font: 'helvetica',
    fontSize: 8.2,
    textColor: [0, 0, 0] as [number, number, number],
    fillColor: [255, 255, 255] as [number, number, number],
    lineColor: [0, 0, 0] as [number, number, number],
    lineWidth: 0.22,
    cellPadding: 1.8,
    overflow: 'linebreak' as const,
    valign: 'top' as const,
  },
  headStyles: {
    font: 'helvetica',
    fontStyle: 'bold' as const,
    textColor: [0, 0, 0] as [number, number, number],
    fillColor: [255, 255, 255] as [number, number, number],
    lineColor: [0, 0, 0] as [number, number, number],
    lineWidth: 0.25,
  },
};

export async function downloadEbsPdf(
  payload: EbsFormPayload,
  profile: UnitProfile,
  nomorEbsResmi?: string,
  includeBnba = true,
): Promise<string> {
  const { config, images } = await preparePdfAssets(profile);
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  }) as JsPdfWithTable;
  const marginX = 14;
  const pageWidth = doc.internal.pageSize.getWidth();
  const centerX = pageWidth / 2;

  let y = drawKopSurat(doc, profile, marginX, images.logo, config);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('SISTEM KEWASPADAAN DINI DAN RESPON (SKDR) - KEMENTERIAN KESEHATAN RI', centerX, y, {
    align: 'center',
  });
  y += 5;
  doc.setFontSize(11);
  const titleText = 'FORMULIR SURVEILANS BERBASIS KEJADIAN (EBS)';
  doc.text(titleText, centerX, y, { align: 'center' });
  const titleW = doc.getTextWidth(titleText);
  doc.setLineWidth(0.3);
  doc.line(centerX - titleW / 2, y + 0.9, centerX + titleW / 2, y + 0.9);
  y += 5;

  // BAGIAN I
  y = drawSectionHeader(doc, 'BAGIAN I : INFORMASI DASAR', y, marginX);
  const statusLine = STATUS_KEJADIAN_OPTIONS.map(
    (opt) => `${box(payload.statusKejadian === opt)} ${opt}`,
  ).join('   ');

  autoTable(doc, {
    ...MONO_TABLE_BASE,
    startY: y,
    margin: { left: marginX, right: marginX },
    head: [['No', 'Elemen Data / Pertanyaan', 'Isian / Pilihan']],
    body: [
      ['1', 'Nomor EBS', sanitizePdfText(nomorEbsResmi || '[Otomatis oleh sistem SKDR saat disimpan]')],
      ['2', 'Tanggal Laporan', sanitizePdfText(payload.tanggalLaporan || '-')],
      ['3', 'Jenis Unit Pelapor *', sanitizePdfText(payload.jenisUnitPelapor || '-')],
      ['4', 'Provinsi *', sanitizePdfText(payload.provinsi || '-')],
      ['5', 'Kab/Kota *', sanitizePdfText(payload.kabKota || '-')],
      ['6', 'Kecamatan *', sanitizePdfText(payload.kecamatan || '-')],
      ['7', 'Unit Pelapor *', sanitizePdfText(payload.unitPelapor || '-')],
      ['8', 'Nama dan Institusi Pelapor *', sanitizePdfText(payload.namaInstitusiPelapor || '-')],
      ['9', 'No. Handphone Pelapor', sanitizePdfText(payload.noHpPelapor || '-')],
      ['10', 'Status Kejadian', sanitizePdfText(`Pilihan: ${payload.statusKejadian || '-'}\n${statusLine}`)],
      ['11', 'Tanggal Rumor Diketahui *', sanitizePdfText(payload.tanggalRumorDiketahui || '-')],
      ['12', 'Sumber Informasi', sanitizePdfText(payload.sumberInformasi || '-')],
      ['13', 'Sumber Verifikasi', sanitizePdfText(payload.sumberVerifikasi || '-')],
      ['14', 'Provinsi Domisili Kasus', sanitizePdfText(payload.provinsiDomisili || '-')],
      ['15', 'Kab/Kota Domisili Kasus', sanitizePdfText(payload.kabKotaDomisili || '-')],
      ['16', 'Kecamatan Domisili Kasus', sanitizePdfText(payload.kecamatanDomisili || '-')],
      ['17', 'Alamat Domisili Kasus', sanitizePdfText(payload.alamatDomisiliKasus || '-')],
    ],
    columnStyles: {
      0: { cellWidth: 10, halign: 'center' },
      1: { cellWidth: 66 },
      2: { cellWidth: 'auto' },
    },
  });

  // BAGIAN II on Page 2
  doc.addPage();
  y = 14;
  y = drawSectionHeader(
    doc,
    'BAGIAN II : INFORMASI PENYAKIT, LABORATORIUM, TATA LAKSANA & STATUS KLB',
    y,
    marginX,
  );

  autoTable(doc, {
    ...MONO_TABLE_BASE,
    startY: y,
    margin: { left: marginX, right: marginX },
    head: [['No', 'Elemen Data / Pertanyaan', 'Isian / Pilihan']],
    body: [
      ['1', 'Penyakit Rumor *', sanitizePdfText(payload.penyakitRumor || '-')],
      ['2', 'Penyakit Terverifikasi', sanitizePdfText(payload.penyakitTerverifikasi || '-')],
      ['3', 'Jumlah Kasus *', String(payload.jumlahKasus ?? 0)],
      ['4', 'Jumlah Kematian', String(payload.jumlahKematian ?? 0)],
    ],
    columnStyles: {
      0: { cellWidth: 10, halign: 'center' },
      1: { cellWidth: 64 },
      2: { cellWidth: 'auto' },
    },
  });

  y = (doc.lastAutoTable?.finalY ?? y) + 3.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text(
    '5. Data Berdasarkan Usia dan Jenis Kelamin (Total Pria + Wanita harus sama dengan No. 3 Jumlah Kasus)',
    marginX,
    y + 2.5,
  );
  y += 4;

  const totalPria = sumBuckets(payload.pria);
  const totalWanita = sumBuckets(payload.wanita);
  const totalSemua = totalPria + totalWanita;

  autoTable(doc, {
    ...MONO_TABLE_BASE,
    startY: y,
    margin: { left: marginX, right: marginX },
    styles: {
      ...MONO_TABLE_BASE.styles,
      fontSize: 7.2,
      cellPadding: 1.4,
      halign: 'center',
    },
    headStyles: {
      ...MONO_TABLE_BASE.headStyles,
      fontSize: 7,
      halign: 'center',
      cellPadding: 1.4,
    },
    head: [['Kelompok', ...AGE_BUCKET_KEYS, 'Total']],
    body: [
      ['PRIA', ...AGE_BUCKET_KEYS.map((k) => String(payload.pria[k] || 0)), String(totalPria)],
      ['WANITA', ...AGE_BUCKET_KEYS.map((k) => String(payload.wanita[k] || 0)), String(totalWanita)],
      [
        {
          content: 'TOTAL KASUS (PRIA + WANITA) :',
          colSpan: 12,
          styles: { halign: 'right', fontStyle: 'bold' },
        },
        { content: String(totalSemua), styles: { fontStyle: 'bold' } },
      ],
    ],
    columnStyles: {
      0: { halign: 'left', fontStyle: 'bold', cellWidth: 16 },
    },
  });

  y = (doc.lastAutoTable?.finalY ?? y) + 3;
  autoTable(doc, {
    ...MONO_TABLE_BASE,
    startY: y,
    margin: { left: marginX, right: marginX },
    body: [
      ['6', 'Gejala', sanitizePdfText(payload.gejala || '-')],
      ['7', 'Tanggal Mulai Bergejala', sanitizePdfText(payload.tanggalMulaiBergejala || '-')],
      ['8', 'Tanggal Meninggal', sanitizePdfText(payload.tanggalMeninggal || '-')],
      ['9', 'Tanggal Datang ke Faskes', sanitizePdfText(payload.tanggalDatangFaskes || '-')],
      ['10', 'Informasi dan Kronologi Kejadian', sanitizePdfText(payload.informasiKronologi || '-')],
      ['11', 'Data Pendukung', sanitizePdfText(payload.dataPendukung || '-')],
    ],
    columnStyles: {
      0: { cellWidth: 10, halign: 'center' },
      1: { cellWidth: 64 },
      2: { cellWidth: 'auto' },
    },
  });

  y = (doc.lastAutoTable?.finalY ?? y) + 3;
  y = drawSectionHeader(doc, 'A. DUKUNGAN LABORATORIUM', y, marginX);
  autoTable(doc, {
    ...MONO_TABLE_BASE,
    startY: y,
    margin: { left: marginX, right: marginX },
    body: [
      [
        '12',
        'Pengambilan Spesimen',
        `${box(payload.pengambilanSpesimen === 'Tidak')} Tidak   ${box(payload.pengambilanSpesimen === 'Ya')} Ya`,
      ],
      ['13', 'Jumlah Orang Diperiksa', sanitizePdfText(payload.jumlahOrangDiperiksa || '-')],
      ['14', 'Tanggal Pengambilan Spesimen', sanitizePdfText(payload.tanggalPengambilanSpesimen || '-')],
      ['15', 'Tanggal Pengiriman Spesimen', sanitizePdfText(payload.tanggalPengirimanSpesimen || '-')],
      ['16', 'Tanggal Hasil Lab', sanitizePdfText(payload.tanggalHasilLab || '-')],
      ['17', 'Hasil Laboratorium', sanitizePdfText(payload.hasilLaboratorium || '- Pilih -')],
      ['18', 'Jumlah Orang Hasil Lab Positif', sanitizePdfText(payload.jumlahPositifLab || '-')],
    ],
    columnStyles: {
      0: { cellWidth: 10, halign: 'center' },
      1: { cellWidth: 64 },
      2: { cellWidth: 'auto' },
    },
  });

  y = (doc.lastAutoTable?.finalY ?? y) + 3;
  y = drawSectionHeader(doc, 'B. TATA LAKSANA KASUS', y, marginX);
  const tatalaksanaLine = (['Isolasi', 'Karantina', 'Pengobatan', 'Rujukan'] as const)
    .map((opt) => `${box(payload.jenisTatalaksana === opt)} ${opt}`)
    .join('   ');
  autoTable(doc, {
    ...MONO_TABLE_BASE,
    startY: y,
    margin: { left: marginX, right: marginX },
    body: [
      [
        '19',
        'Dilakukan tata laksana kasus?',
        `${box(payload.dilakukanTatalaksana === 'Tidak')} Tidak   ${box(payload.dilakukanTatalaksana === 'Ya')} Ya`,
      ],
      ['20', 'Tanggal Tatalaksana Kasus', sanitizePdfText(payload.tanggalTatalaksana || '-')],
      ['21', 'Jenis Tata Laksana Kasus', tatalaksanaLine],
    ],
    columnStyles: {
      0: { cellWidth: 10, halign: 'center' },
      1: { cellWidth: 64 },
      2: { cellWidth: 'auto' },
    },
  });

  y = (doc.lastAutoTable?.finalY ?? y) + 3;
  y = drawSectionHeader(doc, 'C. STATUS KLB & D. TINDAKAN YANG SUDAH DILAKUKAN', y, marginX);
  autoTable(doc, {
    ...MONO_TABLE_BASE,
    startY: y,
    margin: { left: marginX, right: marginX },
    body: [
      [
        '22',
        'Memenuhi kriteria KLB?',
        `${box(payload.memenuhiKriteriaKlb === 'Tidak')} Tidak   ${box(payload.memenuhiKriteriaKlb === 'Ya')} Ya`,
      ],
      [
        '23',
        'Formulir W1 (<24 jam)',
        sanitizePdfText(
          `${box(payload.formulirW1 === 'Tidak')} Tidak   ${box(payload.formulirW1 === 'Ya')} Ya${payload.sumberW1 ? ` | Sumber: ${payload.sumberW1}` : ''}${payload.tanggalFormulirW1 ? ` | Tgl: ${payload.tanggalFormulirW1}` : ''}`,
        ),
      ],
      [
        '24',
        'SK KLB & Tgl Dimulai',
        sanitizePdfText(
          `${box(payload.skKlb === 'Tidak')} Tidak   ${box(payload.skKlb === 'Ya')} Ya${payload.tanggalKlbDimulai ? ` | Tgl: ${payload.tanggalKlbDimulai}` : ''}`,
        ),
      ],
      ['25', 'Tanggal Penyelidikan Epidemiologi (PE)', sanitizePdfText(payload.tanggalPe || '-')],
      [
        '26',
        'Mobilisasi TGC',
        sanitizePdfText(
          `${box(payload.mobilisasiTgc === 'Tidak')} Tidak   ${box(payload.mobilisasiTgc === 'Ya')} Ya${payload.tanggalMobilisasiTgc ? ` | Tgl: ${payload.tanggalMobilisasiTgc}` : ''}`,
        ),
      ],
      [
        '27',
        'Status KLB / Tgl Berakhir / No. ID KLB',
        sanitizePdfText(
          `${payload.statusKlbSaatIni || '-'}${payload.tanggalKlbBerakhir ? ` | Berakhir: ${payload.tanggalKlbBerakhir}` : ''}${payload.noIdKlb ? ` | ID: ${payload.noIdKlb}` : ''}`,
        ),
      ],
      [
        '28',
        'Pengendalian Faktor Risiko',
        sanitizePdfText(
          `${box(payload.pengendalianFaktorRisiko === 'Tidak')} Tidak   ${box(payload.pengendalianFaktorRisiko === 'Ya')} Ya${payload.tanggalPengendalianRisiko ? ` | Tgl: ${payload.tanggalPengendalianRisiko}` : ''}`,
        ),
      ],
      ['29', 'Uraian Pengendalian Faktor Risiko', sanitizePdfText(payload.uraianPengendalianRisiko || '-')],
      [
        '30',
        'Komunikasi Risiko / Penyuluhan',
        sanitizePdfText(
          `${box(payload.komunikasiRisiko === 'Tidak')} Tidak   ${box(payload.komunikasiRisiko === 'Ya')} Ya${payload.tanggalPenyuluhan ? ` | Tgl: ${payload.tanggalPenyuluhan}` : ''}`,
        ),
      ],
      [
        '31',
        'Koordinasi Lintas Sektor / LP',
        sanitizePdfText(
          `${box(payload.koordinasiLintasSektor === 'Tidak')} Tidak   ${box(payload.koordinasiLintasSektor === 'Ya')} Ya${payload.tanggalKoordinasiLpLs ? ` | Tgl: ${payload.tanggalKoordinasiLpLs}` : ''}`,
        ),
      ],
    ],
    columnStyles: {
      0: { cellWidth: 10, halign: 'center' },
      1: { cellWidth: 64 },
      2: { cellWidth: 'auto' },
    },
  });

  y = (doc.lastAutoTable?.finalY ?? y) + 10;
  drawTwoSignatures(
    doc,
    y,
    profile,
    payload.tanggalLaporan || '',
    'Petugas Surveilans,',
    profile.namaPelapor || payload.namaInstitusiPelapor || '',
    marginX,
    images,
    config,
  );

  // Optional BNBA attachment page
  if (includeBnba && payload.bnbaSnapshot && payload.bnbaSnapshot.length > 0) {
    doc.addPage();
    const { unitHeader, kecTitle } = getHeaderLabels(profile);
    const list = payload.bnbaSnapshot;
    const countL = list.filter((b) => b.jenisKelamin === 'L').length;
    const countP = list.filter((b) => b.jenisKelamin === 'P').length;

    let by = 14;
    doc.setTextColor(0, 0, 0);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text('LAMPIRAN : DAFTAR KASUS BY NAME BY ADDRESS (BNBA)', marginX, by);
    by += 4.5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.text(
      sanitizePdfText(
        `${unitHeader} | Penyakit: ${payload.penyakitRumor} | Tanggal: ${payload.tanggalLaporan || '-'} | Total: ${list.length} kasus (L: ${countL}, P: ${countP})${nomorEbsResmi ? ` | No. EBS: ${nomorEbsResmi}` : ''}`,
      ),
      marginX,
      by,
    );
    by += 2;
    doc.setLineWidth(0.45);
    doc.line(marginX, by, pageWidth - marginX, by);
    by += 3;

    autoTable(doc, {
      ...MONO_TABLE_BASE,
      startY: by,
      margin: { left: marginX, right: marginX },
      styles: {
        ...MONO_TABLE_BASE.styles,
        fontSize: 6.9,
        cellPadding: 1.4,
      },
      headStyles: {
        ...MONO_TABLE_BASE.headStyles,
        fontSize: 6.9,
        cellPadding: 1.5,
      },
      head: [['No', 'Tgl / Mgg / Faskes', 'Nama Lengkap / eRM', 'L/P', 'Umur', 'Alamat / Telp', 'Penyakit / ICD', 'Keluhan / Vital / Terapi']],
      body: list.map((b) => [
        String(b.no),
        sanitizePdfText(
          [b.tglPeriksa, `W${b.minggu}/${b.tahun}`, b.namaFaskes || ''].filter(Boolean).join('\n'),
        ),
        sanitizePdfText(
          [b.namaPasien, b.noErm ? `eRM: ${b.noErm}` : '', b.nikMasked ? `NIK: ${b.nikMasked}` : '']
            .filter(Boolean)
            .join('\n'),
        ),
        b.jenisKelamin || '-',
        sanitizePdfText(b.umur),
        sanitizePdfText(
          [b.alamatLengkap, b.noTelp ? `Telp: ${b.noTelp}` : ''].filter(Boolean).join('\n'),
        ),
        sanitizePdfText([b.kasus, b.icdX ? `ICD: ${b.icdX}` : ''].filter(Boolean).join('\n')),
        sanitizePdfText(
          [b.keluhanUtama, b.tandaVital, b.terapi ? `Tx: ${b.terapi}` : '']
            .filter(Boolean)
            .join('\n'),
        ),
      ]),
      columnStyles: {
        0: { cellWidth: 7, halign: 'center' },
        1: { cellWidth: 22 },
        2: { cellWidth: 26 },
        3: { cellWidth: 8, halign: 'center' },
        4: { cellWidth: 11, halign: 'center' },
        5: { cellWidth: 36 },
        6: { cellWidth: 23 },
        7: { cellWidth: 'auto' },
      },
    });

    const endY = (doc.lastAutoTable?.finalY ?? by) + 4;
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.2);
    doc.text(
      'Catatan: Arsip data BNBA ini bersifat rahasia kedinasan untuk keperluan penyelidikan epidemiologi dan verifikasi SKDR.',
      marginX,
      endY,
    );

    const sigY = endY + 8;
    const pageHeight = doc.internal.pageSize.getHeight();
    const drawY = sigY + 34 > pageHeight - 10 ? (doc.addPage(), 18) : sigY;
    const rightCenter = marginX + (pageWidth - marginX * 2) * 0.75;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text(
      sanitizePdfText(`${kecTitle}, ${payload.tanggalLaporan || '....................'}`),
      rightCenter,
      drawY,
      { align: 'center' },
    );
    doc.text('Petugas Surveilans,', rightCenter, drawY + 4.2, { align: 'center' });
    const bnbaNameY = drawY + 24;
    if (images.stempel && config.stempelTarget === 'pelapor') {
      drawImageBottomCentered(
        doc,
        images.stempel,
        rightCenter,
        bnbaNameY + 1,
        config.stempelSizeMm,
        config.stempelOffsetXMm,
        config.stempelOffsetYMm,
      );
    }
    drawImageBottomCentered(
      doc,
      images.ttdPelapor,
      rightCenter,
      bnbaNameY - 2,
      config.ttdPelaporWidthMm,
      config.ttdPelaporOffsetXMm,
      config.ttdPelaporOffsetYMm,
    );
    doc.setFont('helvetica', 'bold');
    const pName = sanitizePdfText(
      profile.namaPelapor || payload.namaInstitusiPelapor || '........................................',
    );
    doc.text(pName, rightCenter, bnbaNameY, { align: 'center' });
    const pw = doc.getTextWidth(pName);
    doc.line(rightCenter - pw / 2, bnbaNameY + 0.8, rightCenter + pw / 2, bnbaNameY + 0.8);
    doc.setFont('helvetica', 'normal');
    doc.text(
      sanitizePdfText(`NIP. ${profile.nipPelapor || '................................'}`),
      rightCenter,
      bnbaNameY + 4.4,
      { align: 'center' },
    );
  }

  const filename = `Formulir_EBS_${safeFileSlug(payload.penyakitRumor)}_${safeFileSlug(payload.tanggalLaporan || 'arsip')}.pdf`;
  doc.save(filename);
  return filename;
}

export async function downloadAlertPdf(
  payload: AlertVerificationPayload,
  profile: UnitProfile,
  noReferensiSkdr?: string,
): Promise<string> {
  const { config, images } = await preparePdfAssets(profile);
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  }) as JsPdfWithTable;
  const marginX = 14;
  const pageWidth = doc.internal.pageSize.getWidth();
  const centerX = pageWidth / 2;

  let y = drawKopSurat(doc, profile, marginX, images.logo, config);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  const titleText = 'FORMULIR VERIFIKASI ALERT (PERINGATAN DINI)';
  doc.text(titleText, centerX, y, { align: 'center' });
  const titleW = doc.getTextWidth(titleText);
  doc.setLineWidth(0.3);
  doc.line(centerX - titleW / 2, y + 0.9, centerX + titleW / 2, y + 0.9);
  y += 4.6;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.text(
    'Sistem Kewaspadaan Dini dan Respon (SKDR) - Penyakit Potensial KLB/Wabah',
    centerX,
    y,
    { align: 'center' },
  );
  if (noReferensiSkdr) {
    y += 4;
    doc.setFontSize(8);
    doc.text(sanitizePdfText(`No. Referensi SKDR: ${noReferensiSkdr}`), centerX, y, {
      align: 'center',
    });
  }
  y += 5;

  y = drawSectionHeader(
    doc,
    'I. IDENTITAS & PARAMETER DATA ALERT (PERINGATAN DINI)',
    y,
    marginX,
  );
  autoTable(doc, {
    ...MONO_TABLE_BASE,
    startY: y,
    margin: { left: marginX, right: marginX },
    body: [
      ['Jenis Unit Pelapor', sanitizePdfText(payload.jenisUnitPelapor), 'Kelompok', sanitizePdfText(payload.kelompok)],
      ['Tahun', String(payload.tahun), 'Minggu Pelaporan', sanitizePdfText(payload.mingguLabel)],
      ['Provinsi', sanitizePdfText(payload.provinsi), 'Kab/Kota', sanitizePdfText(payload.kabKota)],
      ['Kecamatan', sanitizePdfText(payload.kecamatan), 'Nama Unit Pelapor', sanitizePdfText(payload.namaUnitPelapor)],
      [
        'Penyakit (Alert)',
        sanitizePdfText(payload.penyakitAlert),
        'Tanggal & Jam Alert',
        sanitizePdfText(`${payload.tanggalAlert} pukul ${payload.jamAlert}`),
      ],
      ['Jumlah Kasus', String(payload.jumlahKasus), 'Jumlah Kematian', String(payload.jumlahKematian)],
    ],
    columnStyles: {
      0: { cellWidth: 38, fontStyle: 'bold' },
      1: { cellWidth: 53 },
      2: { cellWidth: 38, fontStyle: 'bold' },
      3: { cellWidth: 'auto' },
    },
  });

  y = (doc.lastAutoTable?.finalY ?? y) + 4;
  y = drawSectionHeader(
    doc,
    'II. HASIL PENYELIDIKAN & VERIFIKASI ALERT',
    y,
    marginX,
  );
  autoTable(doc, {
    ...MONO_TABLE_BASE,
    startY: y,
    margin: { left: marginX, right: marginX },
    body: [
      [
        { content: 'Deskripsi Kejadian (Inisial, Umur, JK, Alamat)', styles: { fontStyle: 'bold' } },
        { content: sanitizePdfText(payload.deskripsiKejadian || '-'), colSpan: 3 },
      ],
      [
        { content: 'Gejala Klinis & Tgl Mulai Sakit', styles: { fontStyle: 'bold' } },
        { content: sanitizePdfText(payload.gejalaKlinis || '-'), colSpan: 3 },
      ],
      [
        { content: 'Kronologi Kasus (Riwayat 2 Mgg Sebelum Sakit)', styles: { fontStyle: 'bold' } },
        { content: sanitizePdfText(payload.kronologiKasus || '-'), colSpan: 3 },
      ],
      [
        { content: 'Tindakan yang Sudah Dilakukan', styles: { fontStyle: 'bold' } },
        { content: sanitizePdfText(payload.tindakanSudah || '-'), colSpan: 3 },
      ],
      [
        { content: 'Rencana Tindak Lanjut', styles: { fontStyle: 'bold' } },
        { content: sanitizePdfText(payload.rencanaTindakLanjut || '-'), colSpan: 3 },
      ],
      [
        { content: 'Diperiksa Laboratorium', styles: { fontStyle: 'bold' } },
        sanitizePdfText(payload.diperiksaLab),
        { content: 'Spesimen & Hasil Lab', styles: { fontStyle: 'bold' } },
        sanitizePdfText(payload.spesimenHasilLab || '-'),
      ],
      [
        { content: 'Jenis Verifikasi', styles: { fontStyle: 'bold' } },
        { content: sanitizePdfText(payload.jenisVerifikasi), colSpan: 3 },
      ],
      [
        { content: 'Verifikasi', styles: { fontStyle: 'bold' } },
        sanitizePdfText(payload.verifikasi),
        { content: 'Status KLB', styles: { fontStyle: 'bold' } },
        sanitizePdfText(payload.statusKlb),
      ],
      [
        { content: 'Respon < 24 Jam', styles: { fontStyle: 'bold' } },
        sanitizePdfText(payload.respon24Jam),
        { content: 'Kondisi Akhir Kasus', styles: { fontStyle: 'bold' } },
        sanitizePdfText(payload.kondisiAkhirKasus),
      ],
      [
        { content: 'File Pendukung (Form W1 / Line List)', styles: { fontStyle: 'bold' } },
        sanitizePdfText(payload.filePendukung),
        { content: 'Nama Petugas Verifikator', styles: { fontStyle: 'bold' } },
        sanitizePdfText(payload.namaPetugasVerifikator || '-'),
      ],
    ],
    columnStyles: {
      0: { cellWidth: 46 },
      1: { cellWidth: 45 },
      2: { cellWidth: 40 },
      3: { cellWidth: 'auto' },
    },
  });

  y = (doc.lastAutoTable?.finalY ?? y) + 10;
  drawTwoSignatures(
    doc,
    y,
    profile,
    payload.tanggalAlert || '',
    'Petugas Verifikator,',
    payload.namaPetugasVerifikator || profile.namaPelapor || '',
    marginX,
    images,
    config,
  );

  const filename = `Formulir_Verifikasi_Alert_${safeFileSlug(payload.penyakitAlert)}_${safeFileSlug(payload.mingguLabel)}.pdf`;
  doc.save(filename);
  return filename;
}

export async function downloadW2Pdf(
  params: {
    namaFaskes: string;
    hariTanggalKunjungan: string;
    periodePengambilanData: string;
    tanggalTtd: string;
    counts: W2Counts;
    totalKunjungan: number;
  },
  profile: UnitProfile,
): Promise<string> {
  const { config, images } = await preparePdfAssets(profile);
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  }) as JsPdfWithTable;
  const marginX = 16;
  const pageWidth = doc.internal.pageSize.getWidth();
  const centerX = pageWidth / 2;

  let y = drawKopSurat(doc, profile, marginX, images.logo, config);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  const titleText = 'FORMAT LAPORAN MINGGUAN (W2)';
  doc.text(titleText, centerX, y, { align: 'center' });
  const titleW = doc.getTextWidth(titleText);
  doc.setLineWidth(0.3);
  doc.line(centerX - titleW / 2, y + 0.9, centerX + titleW / 2, y + 0.9);
  y += 4.6;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.4);
  doc.text(
    'Sistem Kewaspadaan Dini dan Respon (SKDR) - Minggu Surveilans (Minggu s.d. Sabtu)',
    centerX,
    y,
    { align: 'center' },
  );
  y += 6.5;

  // Identitas metadata
  doc.setFontSize(9);
  const labelX = marginX;
  const colonX = marginX + 46;
  const valX = marginX + 49;
  const metaRows: Array<[string, string, boolean]> = [
    ['Nama Faskes', params.namaFaskes || '-', true],
    ['Hari/Tanggal Kunjungan', params.hariTanggalKunjungan || '-', false],
    ['Periode Pengambilan Data', params.periodePengambilanData || '-', false],
  ];
  for (const [label, value, boldVal] of metaRows) {
    doc.setFont('helvetica', 'bold');
    doc.text(label, labelX, y);
    doc.text(':', colonX, y);
    doc.setFont('helvetica', boldVal ? 'bold' : 'normal');
    const wrapped = doc.splitTextToSize(sanitizePdfText(value), pageWidth - valX - marginX) as string[];
    doc.text(wrapped, valX, y);
    y += Math.max(1, wrapped.length) * 4.8;
  }
  y += 2.2;

  const body: Array<
    Array<{
      content: string;
      styles: { halign: 'left' | 'center' | 'right'; fontStyle: 'normal' | 'bold' };
    }>
  > = W2_DISEASES.map((d) => [
    { content: d.kode, styles: { halign: 'center', fontStyle: 'bold' } },
    { content: sanitizePdfText(d.nama), styles: { halign: 'left', fontStyle: 'normal' } },
    { content: String(params.counts[d.kode] ?? 0), styles: { halign: 'center', fontStyle: 'normal' } },
  ]);
  body.push([
    { content: W2_TOTAL_ROW.kode, styles: { halign: 'center', fontStyle: 'bold' } },
    { content: W2_TOTAL_ROW.nama, styles: { halign: 'left', fontStyle: 'bold' } },
    { content: String(params.totalKunjungan ?? 0), styles: { halign: 'center', fontStyle: 'bold' } },
  ]);

  autoTable(doc, {
    ...MONO_TABLE_BASE,
    startY: y,
    margin: { left: marginX, right: marginX },
    styles: {
      ...MONO_TABLE_BASE.styles,
      fontSize: 8.5,
      cellPadding: 1.75,
    },
    headStyles: {
      ...MONO_TABLE_BASE.headStyles,
      fontSize: 8.8,
      cellPadding: 2,
      halign: 'center',
    },
    head: [['Kode Epid', 'Nama Penyakit', 'Kasus']],
    body,
    columnStyles: {
      0: { cellWidth: 28, halign: 'center' },
      1: { cellWidth: 'auto', halign: 'left' },
      2: { cellWidth: 36, halign: 'center' },
    },
  });

  y = (doc.lastAutoTable?.finalY ?? y) + 10;
  drawTwoSignatures(
    doc,
    y,
    profile,
    params.tanggalTtd || '',
    'Petugas Surveilans,',
    profile.namaPelapor || '',
    marginX,
    images,
    config,
  );

  const filename = `Laporan_W2_${safeFileSlug(params.namaFaskes)}_${safeFileSlug(params.periodePengambilanData.slice(0, 20))}.pdf`;
  doc.save(filename);
  return filename;
}
