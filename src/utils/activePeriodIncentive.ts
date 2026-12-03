import { MenuOrder, SchoolBeneficiaryAllocation, User } from '../types/warehouse';
import { warehouseDb } from '../db/storage';
import {
  DailyBeneficiaryRecap,
  SKIP_REASON_LABEL,
  SkipReason,
  getBeneficiaryRecapsInRange,
  is3BBeneficiary,
} from './beneficiaryRecap';

// Rekap hari aktif sekolah dan insentif PIC per periode 2 mingguan (Senin-Jumat, 5 hari aktif/minggu).
// Terjangkar pada periode yang berakhir Sabtu, 5 Desember 2026 (23 Nov - 5 Des 2026), sehingga
// setiap pergeseran +/- 14 hari selalu jatuh pada Senin (awal M1) sampai Sabtu (akhir M2).

export const GROUP_3B_ROW_ID = 'GROUP_3B';

/** Senin awal periode jangkar (periode 23 Nov - 5 Des 2026, berakhir tanggal 5). */
export const ANCHOR_PERIOD_START = '2026-11-23';

export const MAX_WEEK_ACTIVE_DAYS = 5;

export interface BiweeklyPeriod {
  /** Kunci unik periode (= startDate YYYY-MM-DD, selalu hari Senin). */
  key: string;
  /** Senin minggu ke-1. */
  startDate: string;
  /** Jumat minggu ke-1. */
  week1EndDate: string;
  /** Senin minggu ke-2. */
  week2StartDate: string;
  /** Jumat minggu ke-2. */
  week2EndDate: string;
  /** Sabtu akhir periode (hari ke-13 sejak Senin M1, mis. 5 Desember 2026). */
  endDate: string;
  /** 5 tanggal kerja minggu ke-1 (Senin-Jumat). */
  week1Dates: string[];
  /** 5 tanggal kerja minggu ke-2 (Senin-Jumat). */
  week2Dates: string[];
  /** Label rentang periode lengkap, mis. "23 November - 5 Desember 2026". */
  label: string;
  /** Label singkat, mis. "23 Nov - 5 Des 2026". */
  shortLabel: string;
  /** Label minggu 1, mis. "23-27 Nov". */
  week1Label: string;
  /** Label minggu 2, mis. "30 Nov-4 Des". */
  week2Label: string;
}

export interface SavedActivePeriodEntry {
  rowId: string;
  schoolName: string;
  pmCount: number;
  dailyRate: number;
  week1Days: number;
  week2Days: number;
  notes?: string;
}

export interface SavedActivePeriodData {
  periodStart: string;
  periodEnd: string;
  entries: SavedActivePeriodEntry[];
  updatedBy?: string;
  updatedAt: string;
}

export interface ActivePeriodRow {
  rowId: string;
  schoolName: string;
  subtitle?: string;
  category: string;
  is3B: boolean;
  picName: string;
  phone: string;
  pmCount: number;
  dailyRate: number;
  week1Days: number;
  week2Days: number;
  totalDays: number;
  totalNominal: number;
  /** Total porsi sepanjang periode (aktual dari rekap harian bila tersedia, atau PM x hari aktif). */
  totalPortionsPeriod: number;
  autoWeek1Days: number;
  autoWeek2Days: number;
  autoSkipSummary: string;
  notes: string;
}

export interface AutoPeriodSummary {
  recordedWeek1Days: number;
  recordedWeek2Days: number;
  recordedTotalDays: number;
  rows: ActivePeriodRow[];
}

const RATES_SETTING_KEY = 'school_pic_daily_rates';
const periodSettingKey = (periodStart: string) => `active_period_incentive_${periodStart}`;

const MONTHS_ID = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];
const MONTHS_SHORT_ID = [
  'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
  'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des',
];

function parseIso(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function toIso(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function addDaysIso(iso: string, days: number): string {
  const dt = parseIso(iso);
  dt.setDate(dt.getDate() + days);
  return toIso(dt);
}

function formatRange(startIso: string, endIso: string, short: boolean): string {
  const s = parseIso(startIso);
  const e = parseIso(endIso);
  const months = short ? MONTHS_SHORT_ID : MONTHS_ID;
  const sDay = s.getDate();
  const eDay = e.getDate();
  const sMonth = months[s.getMonth()];
  const eMonth = months[e.getMonth()];
  const sYear = s.getFullYear();
  const eYear = e.getFullYear();

  if (sYear === eYear && s.getMonth() === e.getMonth()) {
    return `${sDay}-${eDay} ${eMonth} ${eYear}`;
  }
  if (sYear === eYear) {
    return `${sDay} ${sMonth} - ${eDay} ${eMonth} ${eYear}`;
  }
  return `${sDay} ${sMonth} ${sYear} - ${eDay} ${eMonth} ${eYear}`;
}

function formatWeekSpan(startIso: string, endIso: string): string {
  const s = parseIso(startIso);
  const e = parseIso(endIso);
  if (s.getMonth() === e.getMonth()) {
    return `${s.getDate()}-${e.getDate()} ${MONTHS_SHORT_ID[e.getMonth()]}`;
  }
  return `${s.getDate()} ${MONTHS_SHORT_ID[s.getMonth()]}-${e.getDate()} ${MONTHS_SHORT_ID[e.getMonth()]}`;
}

export function buildBiweeklyPeriod(startMondayIso: string): BiweeklyPeriod {
  const week1Dates = [0, 1, 2, 3, 4].map(i => addDaysIso(startMondayIso, i));
  const week2Dates = [7, 8, 9, 10, 11].map(i => addDaysIso(startMondayIso, i));
  const week1EndDate = week1Dates[4];
  const week2StartDate = week2Dates[0];
  const week2EndDate = week2Dates[4];
  const endDate = addDaysIso(startMondayIso, 12); // Sabtu minggu ke-2

  return {
    key: startMondayIso,
    startDate: startMondayIso,
    week1EndDate,
    week2StartDate,
    week2EndDate,
    endDate,
    week1Dates,
    week2Dates,
    label: formatRange(startMondayIso, endDate, false),
    shortLabel: formatRange(startMondayIso, endDate, true),
    week1Label: formatWeekSpan(startMondayIso, week1EndDate),
    week2Label: formatWeekSpan(week2StartDate, week2EndDate),
  };
}

/** Menentukan periode 2 mingguan yang memuat tanggal isoDate, mengikuti siklus akhir tgl 5 Des 2026. */
export function getBiweeklyPeriodForDate(isoDate: string): BiweeklyPeriod {
  const anchorMs = parseIso(ANCHOR_PERIOD_START).getTime();
  const targetMs = parseIso(isoDate).getTime();
  const diffDays = Math.round((targetMs - anchorMs) / (1000 * 60 * 60 * 24));
  const periodOffset = Math.floor(diffDays / 14);
  return buildBiweeklyPeriod(addDaysIso(ANCHOR_PERIOD_START, periodOffset * 14));
}

export function shiftBiweeklyPeriod(periodStartIso: string, deltaPeriods: number): BiweeklyPeriod {
  return buildBiweeklyPeriod(addDaysIso(periodStartIso, deltaPeriods * 14));
}

export function listBiweeklyPeriodsAround(centerStartIso: string, before = 6, after = 4): BiweeklyPeriod[] {
  const list: BiweeklyPeriod[] = [];
  for (let i = -before; i <= after; i += 1) {
    list.push(shiftBiweeklyPeriod(centerStartIso, i));
  }
  return list;
}

/** Tarif harian bawaan (Rp/hari): PAUD/TK 20rb, reguler 30rb, sekolah besar >=500 PM 60rb, 3B 150rb. */
export function defaultDailyRateFor(category: string, pmCount: number, is3B: boolean): number {
  if (is3B) return 150000;
  if (/\b(paud|tk|kb|ra)\b/i.test(category || '')) return 20000;
  if (pmCount >= 500) return 60000;
  return 30000;
}

export function getSavedDailyRates(): Record<string, number> {
  return warehouseDb.getAppSetting<Record<string, number>>(RATES_SETTING_KEY, {});
}

export function saveDailyRates(rates: Record<string, number>, user?: User): void {
  warehouseDb.saveAppSetting(RATES_SETTING_KEY, rates, user);
}

export function getSavedActivePeriod(periodStart: string): SavedActivePeriodData | undefined {
  const data = warehouseDb.getAppSetting<SavedActivePeriodData | null>(periodSettingKey(periodStart), null);
  return data && Array.isArray(data.entries) ? data : undefined;
}

export function saveActivePeriod(
  period: BiweeklyPeriod,
  rows: ActivePeriodRow[],
  user?: User,
): SavedActivePeriodData {
  const payload: SavedActivePeriodData = {
    periodStart: period.startDate,
    periodEnd: period.endDate,
    entries: rows.map(r => ({
      rowId: r.rowId,
      schoolName: r.schoolName,
      pmCount: Math.max(0, Math.round(Number(r.pmCount) || 0)),
      dailyRate: Math.max(0, Math.round(Number(r.dailyRate) || 0)),
      week1Days: clampDays(r.week1Days),
      week2Days: clampDays(r.week2Days),
      notes: r.notes.trim() || undefined,
    })),
    updatedBy: user?.name,
    updatedAt: new Date().toISOString(),
  };
  warehouseDb.saveAppSetting(periodSettingKey(period.startDate), payload, user);

  // Simpan tarif harian tiap sekolah agar otomatis terbawa ke periode berikutnya
  const existingRates = getSavedDailyRates();
  const nextRates: Record<string, number> = { ...existingRates };
  payload.entries.forEach(e => {
    nextRates[e.rowId] = e.dailyRate;
  });
  saveDailyRates(nextRates, user);

  return payload;
}

export function deleteSavedActivePeriod(periodStart: string, user?: User): void {
  warehouseDb.saveAppSetting(periodSettingKey(periodStart), null, user);
}

export function clampDays(value: number): number {
  const n = Math.round(Number(value) || 0);
  return Math.max(0, Math.min(MAX_WEEK_ACTIVE_DAYS, n));
}

interface SchoolGroupUnit {
  rowId: string;
  schoolName: string;
  subtitle?: string;
  category: string;
  is3B: boolean;
  picName: string;
  phone: string;
  memberIds: string[];
  masterPm: number;
}

function buildSchoolUnits(masterSchools: SchoolBeneficiaryAllocation[]): SchoolGroupUnit[] {
  const studentUnits: SchoolGroupUnit[] = [];
  const threeBMembers: SchoolBeneficiaryAllocation[] = [];

  masterSchools.forEach(s => {
    if (is3BBeneficiary(s.category, s.schoolName)) {
      threeBMembers.push(s);
    } else {
      studentUnits.push({
        rowId: s.id,
        schoolName: s.schoolName,
        category: s.category,
        is3B: false,
        picName: s.contactPerson || '',
        phone: s.phone || '',
        memberIds: [s.id],
        masterPm: Number(s.portionCount) || 0,
      });
    }
  });

  if (threeBMembers.length > 0) {
    const picSource = threeBMembers.find(m => m.contactPerson || m.phone);
    studentUnits.push({
      rowId: GROUP_3B_ROW_ID,
      schoolName: '3B',
      subtitle: threeBMembers.map(m => m.schoolName).join(', '),
      category: 'Ibu Hamil & Balita (B3)',
      is3B: true,
      picName: picSource?.contactPerson || '',
      phone: picSource?.phone || '',
      memberIds: threeBMembers.map(m => m.id),
      masterPm: threeBMembers.reduce((sum, m) => sum + (Number(m.portionCount) || 0), 0),
    });
  }

  return studentUnits;
}

/**
 * Menghitung hari masuk Minggu 1 dan Minggu 2 (Senin-Jumat) secara otomatis dari
 * rekap harian (`beneficiaryRecap`) dan alokasi menu pada periode tersebut.
 */
export function computeAutoPeriodData(
  period: BiweeklyPeriod,
  masterSchools: SchoolBeneficiaryAllocation[],
  menuOrders: MenuOrder[],
): AutoPeriodSummary {
  const recaps = getBeneficiaryRecapsInRange(period.startDate, period.endDate);
  const recapByDate: Record<string, DailyBeneficiaryRecap> = {};
  recaps.forEach(r => {
    recapByDate[r.date] = r;
  });

  const orderByDate: Record<string, MenuOrder | undefined> = {};
  menuOrders.forEach(o => {
    if (o.status === 'CANCELLED') return;
    if (o.date < period.startDate || o.date > period.endDate) return;
    if (!orderByDate[o.date] || (o.beneficiaryAllocations && o.beneficiaryAllocations.length > 0)) {
      orderByDate[o.date] = o;
    }
  });

  const hasDataOnDate = (date: string) =>
    Boolean(recapByDate[date] || (orderByDate[date]?.beneficiaryAllocations?.length ?? 0) > 0);

  const recordedWeek1Days = period.week1Dates.filter(hasDataOnDate).length;
  const recordedWeek2Days = period.week2Dates.filter(hasDataOnDate).length;

  const savedRates = getSavedDailyRates();
  const units = buildSchoolUnits(masterSchools);

  const rows: ActivePeriodRow[] = units.map(unit => {
    let w1 = 0;
    let w2 = 0;
    let totalPortionsRecorded = 0;
    let activePortionDays = 0;
    const skipCounts: Partial<Record<SkipReason, number>> = {};

    const evaluateDate = (date: string, weekIndex: 1 | 2) => {
      const recap = recapByDate[date];
      if (recap) {
        let daySum = 0;
        const daySkips = new Set<SkipReason>();
        unit.memberIds.forEach(id => {
          const entry = recap.entries.find(e => e.schoolId === id);
          if (entry) {
            daySum += Number(entry.count) || 0;
            if (entry.skipReason) daySkips.add(entry.skipReason);
          }
        });
        if (daySum > 0) {
          if (weekIndex === 1) w1 += 1;
          else w2 += 1;
          totalPortionsRecorded += daySum;
          activePortionDays += 1;
        } else if (daySkips.size > 0) {
          const firstReason = Array.from(daySkips)[0];
          skipCounts[firstReason] = (skipCounts[firstReason] || 0) + 1;
        }
        return;
      }

      const order = orderByDate[date];
      if (order?.beneficiaryAllocations && order.beneficiaryAllocations.length > 0) {
        let daySum = 0;
        unit.memberIds.forEach(id => {
          const alloc = order.beneficiaryAllocations!.find(a => a.id === id);
          if (alloc) daySum += Number(alloc.portionCount) || 0;
        });
        if (daySum > 0) {
          if (weekIndex === 1) w1 += 1;
          else w2 += 1;
          totalPortionsRecorded += daySum;
          activePortionDays += 1;
        }
      }
    };

    period.week1Dates.forEach(d => evaluateDate(d, 1));
    period.week2Dates.forEach(d => evaluateDate(d, 2));

    const pmCount = activePortionDays > 0 ? Math.round(totalPortionsRecorded / activePortionDays) : unit.masterPm;
    const dailyRate = savedRates[unit.rowId] ?? defaultDailyRateFor(unit.category, pmCount, unit.is3B);
    const totalDays = w1 + w2;
    const skipParts = (Object.entries(skipCounts) as Array<[SkipReason, number]>).map(
      ([reason, count]) => `${count} hari ${SKIP_REASON_LABEL[reason].toLowerCase()}`,
    );

    return {
      rowId: unit.rowId,
      schoolName: unit.schoolName,
      subtitle: unit.subtitle,
      category: unit.category,
      is3B: unit.is3B,
      picName: unit.picName,
      phone: unit.phone,
      pmCount,
      dailyRate,
      week1Days: w1,
      week2Days: w2,
      totalDays,
      totalNominal: totalDays * dailyRate,
      totalPortionsPeriod: activePortionDays > 0 ? totalPortionsRecorded : pmCount * totalDays,
      autoWeek1Days: w1,
      autoWeek2Days: w2,
      autoSkipSummary: skipParts.join(', '),
      notes: skipParts.join(', '),
    };
  });

  return {
    recordedWeek1Days,
    recordedWeek2Days,
    recordedTotalDays: recordedWeek1Days + recordedWeek2Days,
    rows,
  };
}

/** Menggabungkan data tersimpan pada periode (bila ada) dengan perhitungan otomatis dari Porsi hari ini. */
export function resolveActivePeriodRows(
  period: BiweeklyPeriod,
  masterSchools: SchoolBeneficiaryAllocation[],
  menuOrders: MenuOrder[],
): {
  autoSummary: AutoPeriodSummary;
  saved: SavedActivePeriodData | undefined;
  rows: ActivePeriodRow[];
} {
  const autoSummary = computeAutoPeriodData(period, masterSchools, menuOrders);
  const saved = getSavedActivePeriod(period.startDate);
  if (!saved) {
    return { autoSummary, saved: undefined, rows: autoSummary.rows };
  }

  const savedById = new Map(saved.entries.map(e => [e.rowId, e]));
  const rows: ActivePeriodRow[] = autoSummary.rows.map(autoRow => {
    const match = savedById.get(autoRow.rowId);
    if (!match) return autoRow;
    const w1 = clampDays(match.week1Days);
    const w2 = clampDays(match.week2Days);
    const totalDays = w1 + w2;
    const dailyRate = Math.max(0, Math.round(Number(match.dailyRate) || 0));
    const pmCount = Math.max(0, Math.round(Number(match.pmCount) || 0));
    return {
      ...autoRow,
      pmCount,
      dailyRate,
      week1Days: w1,
      week2Days: w2,
      totalDays,
      totalNominal: totalDays * dailyRate,
      totalPortionsPeriod: pmCount * totalDays,
      notes: match.notes ?? '',
    };
  });

  return { autoSummary, saved, rows };
}
