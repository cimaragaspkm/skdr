import type { UnitProfile } from '../types';
import { titleCasePlace } from '../utils/fileParser';
import { resolvePrintAssets } from '../utils/printAssets';

interface OfficialKopSuratProps {
  profile: UnitProfile;
}

export function getKopHeaderLabels(profile: UnitProfile) {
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
  const alamatText =
    profile.alamatUnit ||
    `Kecamatan ${kecTitle}, ${kabTitle}, ${titleCasePlace(profile.provinsi || 'Jawa Barat')}`;
  return { kabHeader, unitHeader, kecTitle, kabTitle, alamatText };
}

export function OfficialKopSurat({ profile }: OfficialKopSuratProps) {
  const { kabHeader, unitHeader, alamatText } = getKopHeaderLabels(profile);
  const { logoUrl, config } = resolvePrintAssets(profile);

  return (
    <div className="mb-3">
      <div className="relative pb-2 mb-[2pt] border-b-[2pt] border-black min-h-[21mm] flex items-center justify-center">
        {config.showLogo && logoUrl && (
          <img
            src={logoUrl}
            alt="Logo Kabupaten"
            className="print-overlay-layer absolute left-[2mm] top-1/2 pointer-events-none select-none object-contain"
            style={{
              width: `${config.logoWidthMm}mm`,
              height: 'auto',
              transform: `translate(${config.logoOffsetXMm}mm, calc(-50% + ${config.logoOffsetYMm}mm))`,
              filter: config.logoGrayscale ? 'grayscale(100%) contrast(1.15)' : undefined,
            }}
          />
        )}
        <div className="text-center px-[20mm] leading-tight">
          <div className="text-[10.5pt] font-bold tracking-wide uppercase">
            PEMERINTAH {kabHeader}
          </div>
          <div className="text-[11pt] font-bold tracking-wide uppercase">
            DINAS KESEHATAN
          </div>
          <div className="text-[13pt] font-bold tracking-wide uppercase">
            {unitHeader}
          </div>
          <div className="text-[8.2pt] mt-0.5 leading-snug">
            {alamatText}
            {profile.noHpPelapor ? ` · Telp/WA: ${profile.noHpPelapor}` : ''}
          </div>
        </div>
      </div>
      <div className="border-b-[0.75pt] border-black" />
    </div>
  );
}

interface OfficialSignatureBlockProps {
  profile: UnitProfile;
  dateLabel: string;
  rightRole: string;
  rightName: string;
  singleRightOnly?: boolean;
}

export function OfficialSignatureBlock({
  profile,
  dateLabel,
  rightRole,
  rightName,
  singleRightOnly = false,
}: OfficialSignatureBlockProps) {
  const { unitHeader, kecTitle } = getKopHeaderLabels(profile);
  const { ttdKepalaUrl, ttdPelaporUrl, stempelUrl, config } = resolvePrintAssets(profile);
  const ttdFilter = config.ttdGrayscale ? 'grayscale(100%) contrast(1.25)' : undefined;

  const renderStempel = (target: 'kepala' | 'pelapor') => {
    if (!config.showStempel || !stempelUrl || config.stempelTarget !== target) return null;
    return (
      <img
        src={stempelUrl}
        alt="Stempel Puskesmas"
        className="print-overlay-layer absolute left-1/2 bottom-[-4mm] pointer-events-none select-none z-10 object-contain"
        style={{
          width: `${config.stempelSizeMm}mm`,
          height: 'auto',
          opacity: config.stempelOpacity,
          transform: `translate(calc(-50% + ${config.stempelOffsetXMm}mm), ${config.stempelOffsetYMm}mm)`,
          filter: ttdFilter,
        }}
      />
    );
  };

  return (
    <div className="print-avoid-break grid grid-cols-2 gap-8 mt-6 text-[9pt]">
      {singleRightOnly ? (
        <div />
      ) : (
        <div className="text-center">
          <div>Mengetahui,</div>
          <div>Kepala {unitHeader}</div>
          <div className="print-overlay-layer relative h-[20mm] overflow-visible">
            {renderStempel('kepala')}
            {config.showTtdKepala && ttdKepalaUrl && (
              <img
                src={ttdKepalaUrl}
                alt="Tanda Tangan Kepala Puskesmas"
                className="print-overlay-layer absolute left-1/2 bottom-[-1mm] pointer-events-none select-none z-20 object-contain"
                style={{
                  width: `${config.ttdKepalaWidthMm}mm`,
                  height: 'auto',
                  transform: `translate(calc(-50% + ${config.ttdKepalaOffsetXMm}mm), ${config.ttdKepalaOffsetYMm}mm)`,
                  filter: ttdFilter,
                }}
              />
            )}
          </div>
          <div className="relative z-30 font-bold underline">
            {profile.namaKepala || '........................................'}
          </div>
          <div className="relative z-30">
            NIP. {profile.nipKepala || '................................'}
          </div>
        </div>
      )}

      <div className="text-center">
        <div>
          {kecTitle}, {dateLabel || '....................'}
        </div>
        <div>{rightRole}</div>
        <div className="print-overlay-layer relative h-[20mm] overflow-visible">
          {renderStempel('pelapor')}
          {config.showTtdPelapor && ttdPelaporUrl && (
            <img
              src={ttdPelaporUrl}
              alt="Tanda Tangan Petugas Surveilans"
              className="print-overlay-layer absolute left-1/2 bottom-[-1mm] pointer-events-none select-none z-20 object-contain"
              style={{
                width: `${config.ttdPelaporWidthMm}mm`,
                height: 'auto',
                transform: `translate(calc(-50% + ${config.ttdPelaporOffsetXMm}mm), ${config.ttdPelaporOffsetYMm}mm)`,
                filter: ttdFilter,
              }}
            />
          )}
        </div>
        <div className="relative z-30 font-bold underline">
          {rightName || '........................................'}
        </div>
        <div className="relative z-30">
          NIP. {profile.nipPelapor || '................................'}
        </div>
      </div>
    </div>
  );
}
