// Perhitungan periode 2 mingguan otomatis untuk cetak lembar absensi manual relawan SPPG.
// Terjangkar pada periode acuan 07 Desember s.d. 18 Desember 2026 (Senin M1 s.d. Jumat M2),
// dengan 14 kolom hari penuh per lembar: Minggu (M) s.d. Sabtu/Libur (S/L) selama 2 minggu.

export const MANUAL_ATT_ANCHOR_WORK_START = '2026-12-07';

const MONTHS_FULL_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const MONTHS_SHORT_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

const DAY_COLUMN_LABELS = ['M', 'S', 'S', 'R', 'K', 'J', 'S/L'] as const;

export interface ManualAttendanceDay {
  iso: string;
  dayNum: number;
  shortLabel: (typeof DAY_COLUMN_LABELS)[number];
  weekIndex: 0 | 1;
  isSaturdayHoliday: boolean;
  isWeekBoundary: boolean;
}

export interface ManualAttendancePeriod {
  /** Pergeseran siklus 14 hari dari periode jangkar 07-18 Desember 2026 (0 = jangkar, +1 = periode berikutnya). */
  offset: number;
  /** Senin minggu ke-1 (awal periode kerja, mis. 2026-12-07). */
  workStartIso: string;
  /** Jumat minggu ke-2 (akhir periode kerja, mis. 2026-12-18). */
  workEndIso: string;
  /** Minggu sebelum Senin M1 (kolom M pertama, mis. 2026-12-06). */
  gridStartIso: string;
  /** Sabtu setelah Jumat M2 (kolom S/L terakhir, mis. 2026-12-19). */
  gridEndIso: string;
  /** 14 kolom hari (M, S, S, R, K, J, S/L x 2 minggu). */
  days: ManualAttendanceDay[];
  /** Label untuk subjudul dokumen, mis. "07 Desember s.d. 18 Desember 2026". */
  titlePeriodLabel: string;
  /** Label untuk header kolom tanggal, mis. "07 Desember - 18 Desember 2026". */
  headerRangeLabel: string;
  /** Label ringkas untuk dropdown pemilih periode, mis. "07 - 18 Des 2026". */
  shortLabel: string;
}

const pad2 = (n: number) => String(n).padStart(2, '0');

const parseIsoUtc = (iso: string): Date => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1));
};

const toIsoUtc = (dt: Date): string =>
  `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;

const addDaysIso = (iso: string, deltaDays: number): string => {
  const dt = parseIsoUtc(iso);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return toIsoUtc(dt);
};

const formatRange = (startIso: string, endIso: string, separator: string, shortMonth: boolean): string => {
  const s = parseIsoUtc(startIso);
  const e = parseIsoUtc(endIso);
  const months = shortMonth ? MONTHS_SHORT_ID : MONTHS_FULL_ID;
  const sd = pad2(s.getUTCDate());
  const ed = pad2(e.getUTCDate());
  const sm = months[s.getUTCMonth()];
  const em = months[e.getUTCMonth()];
  const sy = s.getUTCFullYear();
  const ey = e.getUTCFullYear();

  if (sy === ey && s.getUTCMonth() === e.getUTCMonth()) {
    return shortMonth ? `${sd} ${separator} ${ed} ${em} ${ey}` : `${sd} ${sm} ${separator} ${ed} ${em} ${ey}`;
  }
  if (sy === ey) {
    return `${sd} ${sm} ${separator} ${ed} ${em} ${ey}`;
  }
  return `${sd} ${sm} ${sy} ${separator} ${ed} ${em} ${ey}`;
};

export function getManualAttendancePeriod(offsetFromAnchor: number): ManualAttendancePeriod {
  const workStartIso = addDaysIso(MANUAL_ATT_ANCHOR_WORK_START, offsetFromAnchor * 14);
  const workEndIso = addDaysIso(workStartIso, 11); // Senin M1 + 11 hari = Jumat M2
  const gridStartIso = addDaysIso(workStartIso, -1); // Minggu sebelum Senin M1
  const gridEndIso = addDaysIso(workStartIso, 12); // Sabtu setelah Jumat M2

  const days: ManualAttendanceDay[] = Array.from({ length: 14 }, (_, idx) => {
    const iso = addDaysIso(gridStartIso, idx);
    const dt = parseIsoUtc(iso);
    const colInWeek = idx % 7;
    return {
      iso,
      dayNum: dt.getUTCDate(),
      shortLabel: DAY_COLUMN_LABELS[colInWeek],
      weekIndex: idx < 7 ? 0 : 1,
      isSaturdayHoliday: colInWeek === 6,
      isWeekBoundary: idx === 7,
    };
  });

  return {
    offset: offsetFromAnchor,
    workStartIso,
    workEndIso,
    gridStartIso,
    gridEndIso,
    days,
    titlePeriodLabel: formatRange(workStartIso, workEndIso, 's.d.', false),
    headerRangeLabel: formatRange(workStartIso, workEndIso, '-', false),
    shortLabel: formatRange(workStartIso, workEndIso, '-', true),
  };
}

/**
 * Mencari offset periode 14 hari yang memuat tanggal `dateIso` (berdasarkan rentang Minggu..Sabtu).
 */
export function findManualPeriodOffsetForDate(dateIso: string): number {
  const anchorGridStart = parseIsoUtc(addDaysIso(MANUAL_ATT_ANCHOR_WORK_START, -1));
  const target = parseIsoUtc(dateIso);
  const diffDays = Math.floor((target.getTime() - anchorGridStart.getTime()) / 86_400_000);
  return Math.floor(diffDays / 14);
}

export function listManualAttendancePeriods(
  centerOffset: number,
  pastCount = 3,
  futureCount = 6
): ManualAttendancePeriod[] {
  const items: ManualAttendancePeriod[] = [];
  for (let o = centerOffset - pastCount; o <= centerOffset + futureCount; o += 1) {
    items.push(getManualAttendancePeriod(o));
  }
  return items;
}
