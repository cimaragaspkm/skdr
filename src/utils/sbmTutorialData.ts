export type TutorialRatio = '9:16' | '16:9';

export type TutorialSceneId =
  | 'intro'
  | 'open_link'
  | 'pick_signal'
  | 'pick_certainty'
  | 'pick_location'
  | 'fill_estimate'
  | 'fill_reporter'
  | 'submit'
  | 'success'
  | 'outro';

export interface SrtCue {
  index: number;
  startSec: number;
  endSec: number;
  text: string;
}

export interface TimelineSegment {
  scene: TutorialSceneId;
  startSec: number;
  endSec: number;
  label: string;
  caption?: string;
}

export const SBM_LINK = 'https://skdr-pkmcimaragas.pages.dev/sbm';
export const SBM_DEMO_NAME = 'Rian Rimenda';
export const SBM_DEMO_PHONE = '08987585397';

/**
 * Naskah TTS 9:16 (Status WA / IG Reels / TikTok / YT Shorts)
 * Dirancang ~165 kata (± 76–84 detik dengan tempo bicara natural bahasa Indonesia, PASTI <= 90 detik).
 */
export const TTS_SCRIPT_9_16 = `Warga Kecamatan Cimaragas, lihat ada warga demam berdarah, diare mendadak, atau penyakit menular di lingkungan sekitar? Sekarang tidak perlu bingung melapor!

Anda bisa langsung melapor lewat sistem SBM — Surveilans Berbasis Masyarakat UPTD Puskesmas Cimaragas. Cukup buka tautan ini di HP Anda: skdr-pkmcimaragas.pages.dev garis miring sbm.

Caranya sangat mudah dan kurang dari satu menit!
Pertama, pilih gejala atau kejadian yang terlihat, misalnya demam disertai ruam atau diare berkelompok.
Kedua, pilih tingkat kepastian informasi, apakah Anda yakin, melihat langsung, atau baru mendengar kabar.
Ketiga, pilih desa domisili kejadian, contohnya Bojongmalang, lalu isi dusun, RT, dan RW agar tim kami mudah menemukan lokasi.
Keempat, isi perkiraan jumlah orang yang sakit.
Kelima, isi identitas pelapor, contohnya nama Rian Rimenda dan nomor HP 08987585397, agar petugas dapat mengonfirmasi bila diperlukan. Identitas Anda dijamin aman dan rahasia.

Terakhir, tekan Kirim Laporan. Nomor tiket laporan langsung muncul sebagai bukti terkirim.

Yuk, bantu jaga kesehatan bersama! Buka sekarang di skdr-pkmcimaragas.pages.dev garis miring sbm, atau simpan status ini ya!`;

/**
 * Naskah TTS 16:9 (TV Ruang Tunggu Puskesmas / YouTube Full)
 * Lebih informatif dan tenang (~265 kata, ± 120–135 detik).
 */
export const TTS_SCRIPT_16_9 = `Assalamualaikum warahmatullahi wabarakatuh. Salam sehat untuk seluruh warga Kecamatan Cimaragas, Kabupaten Ciamis.

Tahukah Anda? Semakin cepat sebuah kejadian penyakit menular diketahui, semakin cepat pula Puskesmas dapat melindungi keluarga dan tetangga kita.

Melalui layanan SBM — Surveilans Berbasis Masyarakat UPTD Puskesmas Cimaragas — masyarakat, kader, perangkat desa, maupun pihak sekolah kini dapat menyampaikan informasi awal penyakit menular secara cepat, langsung dari ponsel.

Untuk mulai melapor, silakan buka peramban di ponsel Anda dan ketik alamat: skdr-pkmcimaragas.pages.dev garis miring sbm. Anda tidak perlu memasang aplikasi tambahan maupun membuat akun.

Mari kita ikuti langkah pengisiannya bersama.
Langkah pertama, pilih sinyal atau gejala kejadian yang Anda temukan. Misalnya kluster demam, diare akut berkelompok, dugaan campak, atau kematian mendadak yang tidak biasa.
Langkah kedua, tentukan tingkat kepastian informasi: yakin, melihat langsung, atau mendengar kabar dari warga.
Langkah ketiga, pilih nama desa di wilayah kerja Puskesmas Cimaragas — seperti Beber, Bojongmalang, Cimaragas, Jayaraksa, atau Raksabaya. Lengkapi dusun, RT, RW, serta patokan lokasi agar petugas mudah melakukan penelusuran.
Langkah keempat, masukkan perkiraan jumlah warga yang mengalami gejala, dan beri tahu bila ada kasus kematian.
Langkah kelima, isi peran, nama pelapor, dan nomor WhatsApp aktif. Sebagai contoh: nama Rian Rimenda, nomor HP 08987585397. Data pribadi pelapor dijamin kerahasiaannya dan hanya digunakan petugas surveilans untuk tindak lanjut resmi.

Setelah semua data terisi, tekan tombol Kirim Laporan. Sistem akan menampilkan nomor tiket resmi sebagai bukti laporan Anda sudah diterima petugas Puskesmas Cimaragas.

Satu laporan Anda sangat berarti untuk mencegah wabah di lingkungan kita. Kunjungi skdr-pkmcimaragas.pages.dev garis miring sbm. Terima kasih, salam sehat UPTD Puskesmas Cimaragas.`;

export const SOCIAL_MEDIA_PACK = {
  whatsappStatus: `🚨 *Lihat penyakit menular di sekitar Cimaragas? Yuk lapor cepat lewat SBM!*

Kini warga, kader, RT/RW, & perangkat desa bisa melapor langsung dari HP tanpa instal aplikasi 👇
🔗 ${SBM_LINK}

⏱️ Cukup < 1 menit — identitas pelapor dijamin rahasia & aman!
Satu laporan cepat kita menyelamatkan banyak keluarga 💚

UPTD Puskesmas Cimaragas · Kab. Ciamis
#PuskesmasCimaragas #SBMCimaragas #SurveilansCiamis #CegahKLB`,

  instagram: `Lihat kejadian penyakit menular di sekitar lingkungan Cimaragas? Jangan tunggu lama — laporkan sekarang lewat SBM (Surveilans Berbasis Masyarakat) UPTD Puskesmas Cimaragas! 💚

Cukup buka di browser HP (tanpa instal aplikasi & tanpa daftar akun):
🔗 ${SBM_LINK}

Langkah mudah dalam < 1 menit:
1️⃣ Pilih gejala / kejadian yang terlihat
2️⃣ Pilih tingkat kepastian & lokasi desa (RT/RW)
3️⃣ Isi perkiraan jumlah kasus & kontak pelapor
4️⃣ Klik Kirim → Nomor tiket langsung muncul!

🔒 Identitas pelapor aman & hanya diakses petugas surveilans resmi.
Info lebih lanjut: Rian Rimenda (${SBM_DEMO_PHONE})

#PuskesmasCimaragas #Cimaragas #CiamisSehat #SBMCimaragas #SKDR #SurveilansKesehatan #EdukasiKesehatan #WargaCimaragas #DeteksiDini #CegahKLB`,

  facebook: `Warga Kecamatan Cimaragas, yuk ikut jadi bagian dari deteksi dini penyakit menular di desa kita! 💚

Jika melihat atau mendengar adanya warga yang mengalami gejala menular berkelompok (seperti demam berdarah/DBD, diare mendadak, campak, atau penyakit tidak biasa lainnya), Bapak/Ibu bisa langsung melaporkannya melalui layanan SBM (Surveilans Berbasis Masyarakat) UPTD Puskesmas Cimaragas.

✅ Tanpa instal aplikasi
✅ Tanpa buat akun
✅ Identitas pelapor dijaga kerahasiaannya
✅ Kurang dari 1 menit langsung dapat nomor tiket laporan

Buka tautan resmi di sini:
👉 ${SBM_LINK}

Mari saling menjaga kesehatan keluarga dan tetangga di 5 desa wilayah kerja: Beber, Bojongmalang, Cimaragas, Jayaraksa, dan Raksabaya.

UPTD Puskesmas Cimaragas — Kab. Ciamis
Narahubung Surveilans: Rian Rimenda (${SBM_DEMO_PHONE})

#PuskesmasCimaragas #KecamatanCimaragas #KabupatenCiamis #DinkesCiamis #SBMCimaragas #SurveilansBerbasisMasyarakat #CegahKLB #CiamisSehat`,

  tiktok: `Warga Cimaragas wajib tahu! Cara lapor cepat penyakit menular di sekitar rumah cuma 1 menit dari HP 📱💚

Buka link resmi: ${SBM_LINK}
Tanpa instal aplikasi · Identitas aman & rahasia · Langsung dapat nomor tiket!

#PuskesmasCimaragas #Cimaragas #Ciamis #EdukasiKesehatan #TipsKesehatan #SurveilansKesehatan #SBMCimaragas #FYPJawaBarat #CiamisSehat #DeteksiDini`,

  ytShortTitle: 'Cara Lapor Penyakit Menular di Cimaragas Cuma 1 Menit! | SBM Puskesmas Cimaragas',
  ytShortDescription: `Warga Kecamatan Cimaragas, kini lapor kejadian penyakit menular di lingkungan sekitar jadi lebih cepat lewat SBM (Surveilans Berbasis Masyarakat) UPTD Puskesmas Cimaragas!

🔗 Link Lapor SBM: ${SBM_LINK}

✅ Tanpa instal aplikasi & tanpa daftar akun
✅ Cukup isi gejala, lokasi desa, jumlah perkiraan, & kontak pelapor
✅ Identitas pelapor aman dan rahasia
✅ Langsung dapat nomor tiket resmi

UPTD Puskesmas Cimaragas · Kab. Ciamis, Jawa Barat
Narahubung Surveilans: Rian Rimenda (${SBM_DEMO_PHONE})

#Shorts #PuskesmasCimaragas #SBMCimaragas #CiamisSehat #SurveilansKesehatan #EdukasiKesehatan #CegahKLB`,
  ytShortTags:
    'Puskesmas Cimaragas, SBM Cimaragas, SKDR Ciamis, cara lapor penyakit menular, surveilans berbasis masyarakat, edukasi kesehatan ciamis, cegah KLB, lapor DBD cimaragas, lapor diare cimaragas, shorts kesehatan',

  ytFullTitle:
    'Tutorial Lengkap Lapor Cepat Penyakit Menular (SBM) — UPTD Puskesmas Cimaragas | SKDR Ciamis',
  ytFullDescription: `Video panduan resmi cara melaporkan kejadian penyakit menular melalui layanan SBM (Surveilans Berbasis Masyarakat) UPTD Puskesmas Cimaragas, Kabupaten Ciamis.

🔗 Tautan Resmi Lapor SBM:
${SBM_LINK}

📋 Isi Panduan Video:
00:00 Pembukaan & pentingnya deteksi dini bersama warga
00:22 Cara membuka tautan SBM di ponsel (tanpa aplikasi)
00:40 Langkah 1: Memilih sinyal / gejala kejadian
00:55 Langkah 2: Menentukan tingkat kepastian informasi
01:08 Langkah 3: Mengisi desa & lokasi lengkap (Beber, Bojongmalang, Cimaragas, Jayaraksa, Raksabaya)
01:25 Langkah 4: Mengisi perkiraan jumlah kasus
01:38 Langkah 5: Mengisi identitas pelapor (aman & rahasia)
01:55 Mengirim laporan & menerima nomor tiket resmi

🔒 Catatan Privasi:
Seluruh identitas pelapor dijamin kerahasiaannya dan hanya digunakan oleh petugas surveilans resmi UPTD Puskesmas Cimaragas untuk verifikasi lapangan.

Kontak Petugas Surveilans: Rian Rimenda — ${SBM_DEMO_PHONE}
UPTD Puskesmas Cimaragas · Kabupaten Ciamis, Jawa Barat

#PuskesmasCimaragas #SBMCimaragas #SKDR #SurveilansKesehatan #CiamisSehat #DinkesCiamis #EdukasiKesehatan #DeteksiDini #CegahKLB #RuangTungguPuskesmas`,
  ytFullTags:
    'UPTD Puskesmas Cimaragas, tutorial SBM Puskesmas, Surveilans Berbasis Masyarakat, SKDR Kemenkes, cara lapor penyakit menular Ciamis, deteksi dini KLB, edukasi ruang tunggu puskesmas, laporan warga DBD campak diare, Cimaragas Ciamis Jawa Barat, Rian Rimenda surveilans',
};

function parseSrtTimestamp(raw: string): number {
  const m = raw.trim().match(/(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})/);
  if (!m) return 0;
  const h = Number(m[1]) || 0;
  const min = Number(m[2]) || 0;
  const sec = Number(m[3]) || 0;
  const ms = Number(m[4].padEnd(3, '0')) || 0;
  return h * 3600 + min * 60 + sec + ms / 1000;
}

/**
 * Parsing file SRT (termasuk hasil ekspor TurboScribe / CapCut / Whisper).
 */
export function parseSrtText(srtRaw: string): SrtCue[] {
  const cleaned = String(srtRaw || '')
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .trim();
  if (!cleaned) return [];

  const blocks = cleaned.split(/\n{2,}/);
  const cues: SrtCue[] = [];

  for (const block of blocks) {
    const lines = block
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length < 2) continue;

    let timeLineIdx = lines.findIndex((l) => l.includes('-->'));
    if (timeLineIdx < 0) continue;

    const [startRaw, endRaw] = lines[timeLineIdx].split('-->');
    const startSec = parseSrtTimestamp(startRaw || '');
    const endSec = Math.max(startSec + 0.4, parseSrtTimestamp(endRaw || ''));
    const text = lines
      .slice(timeLineIdx + 1)
      .join(' ')
      .replace(/<[^>]+>/g, '')
      .replace(/\s+/g, ' ')
      .trim();

    if (!text) continue;
    cues.push({
      index: cues.length + 1,
      startSec,
      endSec,
      text,
    });
  }

  return cues.sort((a, b) => a.startSec - b.startSec);
}

/**
 * Menebak adegan tutorial yang paling cocok dari potongan teks narasi SRT.
 */
export function matchSceneFromCueText(text: string, fallback: TutorialSceneId): TutorialSceneId {
  const t = text.toLowerCase();
  if (/(nomor tiket|bukti terkirim|sudah diterima|berhasil dikirim|muncul sebagai bukti)/.test(t)) {
    return 'success';
  }
  if (/(tekan kirim|klik kirim|tombol kirim|kirim laporan)/.test(t)) {
    return 'submit';
  }
  if (/(rian|0898|rimenda|nomor hp|nomor whatsapp|identitas pelapor|nama pelapor|kontak)/.test(t)) {
    return 'fill_reporter';
  }
  if (/(perkiraan jumlah|jumlah orang|jumlah warga|jumlah kasus|kematian|kasus meninggal)/.test(t)) {
    return 'fill_estimate';
  }
  if (/(desa|bojongmalang|beber|raksabaya|jayaraksa|dusun|rt|rw|lokasi|patokan)/.test(t)) {
    return 'pick_location';
  }
  if (/(kepastian|yakin|melihat langsung|mendengar|kabar)/.test(t)) {
    return 'pick_certainty';
  }
  if (/(pertama|pilih sinyal|pilih gejala|gejala atau kejadian|demam disertai|diare akut|campak)/.test(t)) {
    return 'pick_signal';
  }
  if (/(tautan|buka link|alamat|pages\.dev|peramban|browser|tanpa aplikasi|garis miring)/.test(t)) {
    return 'open_link';
  }
  if (/(terima kasih|salam sehat|simpan status|kunjungi|bantu jaga|satu laporan)/.test(t)) {
    return 'outro';
  }
  if (/(assalam|halo|warga kecamatan|tahukah anda|sekarang tidak perlu|bingung melapor|sbm)/.test(t)) {
    return 'intro';
  }
  return fallback;
}

const SCENE_ORDER: TutorialSceneId[] = [
  'intro',
  'open_link',
  'pick_signal',
  'pick_certainty',
  'pick_location',
  'fill_estimate',
  'fill_reporter',
  'submit',
  'success',
  'outro',
];

const SCENE_LABELS: Record<TutorialSceneId, string> = {
  intro: 'Pembukaan',
  open_link: 'Buka Link /sbm',
  pick_signal: '1. Pilih Gejala / Sinyal',
  pick_certainty: '2. Tingkat Kepastian',
  pick_location: '3. Pilih Desa & RT/RW',
  fill_estimate: '4. Perkiraan Jumlah',
  fill_reporter: '5. Nama & No. HP',
  submit: '6. Kirim Laporan',
  success: 'Nomor Tiket Muncul',
  outro: 'Penutup & Link Resmi',
};

export function getSceneLabel(scene: TutorialSceneId): string {
  return SCENE_LABELS[scene];
}

/**
 * Membangun timeline default yang halus ketika SRT belum diunggah,
 * otomatis proporsional dengan durasi target (mis. 82 dtk untuk 9:16 atau 125 dtk untuk 16:9).
 */
export function buildDefaultTimeline(totalDurationSec: number): TimelineSegment[] {
  const weights: Array<{ scene: TutorialSceneId; w: number; caption: string }> = [
    { scene: 'intro', w: 10, caption: 'Lihat penyakit menular di sekitar Cimaragas? Yuk lapor lewat SBM!' },
    { scene: 'open_link', w: 11, caption: 'Buka di browser HP: skdr-pkmcimaragas.pages.dev/sbm' },
    { scene: 'pick_signal', w: 12, caption: '1. Pilih gejala atau kejadian yang terlihat' },
    { scene: 'pick_certainty', w: 9, caption: '2. Pilih tingkat kepastian informasi (Yakin / Melihat)' },
    { scene: 'pick_location', w: 13, caption: '3. Pilih Desa (mis. Bojongmalang), Dusun, RT & RW' },
    { scene: 'fill_estimate', w: 8, caption: '4. Isi perkiraan jumlah orang yang sakit' },
    { scene: 'fill_reporter', w: 14, caption: `5. Isi nama ${SBM_DEMO_NAME} & No. HP ${SBM_DEMO_PHONE}` },
    { scene: 'submit', w: 6, caption: '6. Tekan tombol Kirim Laporan' },
    { scene: 'success', w: 8, caption: 'Nomor tiket laporan langsung muncul sebagai bukti!' },
    { scene: 'outro', w: 9, caption: 'Kunjungi skdr-pkmcimaragas.pages.dev/sbm — Identitas aman!' },
  ];

  const sumW = weights.reduce((s, item) => s + item.w, 0);
  let cursor = 0;
  return weights.map((item, idx) => {
    const dur = (item.w / sumW) * totalDurationSec;
    const end = idx === weights.length - 1 ? totalDurationSec : cursor + dur;
    const seg: TimelineSegment = {
      scene: item.scene,
      startSec: cursor,
      endSec: end,
      label: SCENE_LABELS[item.scene],
      caption: item.caption,
    };
    cursor = end;
    return seg;
  });
}

/**
 * Membangun timeline yang selaras langsung dengan timestamp file SRT (dari TurboScribe).
 * Urutan adegan dijamin tidak melompat mundur sembarangan sehingga terasa sinematik & rapi.
 */
export function buildTimelineFromSrt(
  cues: SrtCue[],
  totalDurationSec: number,
): TimelineSegment[] {
  if (cues.length === 0) return buildDefaultTimeline(totalDurationSec);

  const segments: TimelineSegment[] = [];
  let maxRank = 0;

  for (let i = 0; i < cues.length; i += 1) {
    const cue = cues[i];
    const fallback = SCENE_ORDER[Math.min(SCENE_ORDER.length - 1, maxRank)];
    const guessed = matchSceneFromCueText(cue.text, fallback);
    const guessedRank = SCENE_ORDER.indexOf(guessed);

    // Biarkan adegan maju mulus; izinkan kembali ke 'outro' jika di bagian akhir
    let chosen: TutorialSceneId = fallback;
    if (guessedRank >= maxRank || (guessed === 'outro' && cue.startSec > totalDurationSec * 0.72)) {
      chosen = guessed;
      maxRank = Math.max(maxRank, guessedRank);
    }

    const segStart = i === 0 ? 0 : cue.startSec;
    const segEnd = i === cues.length - 1 ? Math.max(totalDurationSec, cue.endSec) : cues[i + 1].startSec;

    segments.push({
      scene: chosen,
      startSec: segStart,
      endSec: Math.max(segStart + 0.1, segEnd),
      label: SCENE_LABELS[chosen],
      caption: cue.text,
    });
  }

  return segments;
}

export function getActiveTimelineState(
  timeSec: number,
  segments: TimelineSegment[],
  cues: SrtCue[],
): {
  scene: TutorialSceneId;
  sceneProgress: number; // 0..1 within contiguous same-scene span
  activeCaption: string;
  activeLabel: string;
} {
  if (segments.length === 0) {
    return { scene: 'intro', sceneProgress: 0, activeCaption: '', activeLabel: SCENE_LABELS.intro };
  }

  let idx = segments.findIndex((s) => timeSec >= s.startSec && timeSec < s.endSec);
  if (idx < 0) idx = timeSec < segments[0].startSec ? 0 : segments.length - 1;
  const current = segments[idx];

  // Gabungkan durasi beberapa cue berurutan dengan scene yang sama agar zoom/animasi tidak reset mendadak
  let spanStart = current.startSec;
  let spanEnd = current.endSec;
  for (let i = idx - 1; i >= 0 && segments[i].scene === current.scene; i -= 1) {
    spanStart = segments[i].startSec;
  }
  for (let i = idx + 1; i < segments.length && segments[i].scene === current.scene; i += 1) {
    spanEnd = segments[i].endSec;
  }
  const spanDur = Math.max(0.1, spanEnd - spanStart);
  const sceneProgress = Math.max(0, Math.min(1, (timeSec - spanStart) / spanDur));

  let activeCaption = current.caption || '';
  if (cues.length > 0) {
    const activeCue = cues.find((c) => timeSec >= c.startSec && timeSec <= c.endSec);
    activeCaption = activeCue ? activeCue.text : '';
  }

  return {
    scene: current.scene,
    sceneProgress,
    activeCaption,
    activeLabel: current.label,
  };
}
