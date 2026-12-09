import React, { useMemo } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, Printer } from 'lucide-react';
import { Employee, EmployeeDepartment } from '../../types/warehouse';
import { DialogShell, BTN_PRIMARY, BTN_SECONDARY, BTN_GHOST } from '../common/FormDialog';
import { Select } from '../common/Select';
import { DocSignatureToggle, OfficerSignatureImg } from '../common/OfficerSignatureImg';
import { KopText } from '../common/KopText';
import { SppgLogo } from '../SppgLogo';
import {
  ManualAttendancePeriod,
  getManualAttendancePeriod,
  listManualAttendancePeriods,
} from '../../utils/manualAttendancePeriod';
import { signerName } from '../../db/storage';

/**
 * Sel header tabel dengan isi warna solid berbasis <svg> foreground agar warna biru muda
 * tetap tercetak rapi di PDF maupun kertas meski opsi "Background graphics" browser mati.
 */
const ColorFillTh: React.FC<
  React.ThHTMLAttributes<HTMLTableCellElement> & { fillHex?: string }
> = ({ fillHex = '#dbeafe', className = '', children, ...rest }) => (
  <th {...rest} className={`relative overflow-hidden text-slate-900 font-semibold ${className}`}>
    <svg
      aria-hidden="true"
      width="100%"
      height="100%"
      className="block absolute inset-0 w-full h-full pointer-events-none select-none"
      style={{ zIndex: 0 }}
    >
      <rect width="100%" height="100%" fill={fillHex} />
    </svg>
    <span className="relative z-10">{children}</span>
  </th>
);

export type ManualSplitMode = 'COMBINED' | 'PER_DIVISION';

export interface ManualAttendanceSheetGroup {
  key: string;
  divisionLabel?: string;
  employees: Employee[];
}

export interface ManualAttendancePrintConfig {
  periodOffset: number;
  selectedDept: string; // 'ALL' atau nama departemen
  splitMode: ManualSplitMode;
  showSubstituteBlock: boolean;
  substituteRows: number;
  showDateNumbers: boolean;
  showSignatures: boolean;
}

const LEADER_PATTERN = /\b(kepala|koordinator|asisten|admin|superadmin|pic)\b/i;

/** Pejabat inti SPPG (Kepala SPPG, Akuntan, Ahli Gizi) tidak masuk lembar absensi manual relawan. */
const EXCLUDED_OFFICER_PATTERN = /\b(kepala\s*sppg|ka\.?\s*sppg|akuntan|ahli\s*gizi)\b/i;

export const isEligibleForManualAttendance = (emp: Employee): boolean =>
  emp.status === 'AKTIF' && !EXCLUDED_OFFICER_PATTERN.test(emp.position || '');

const sortWithinDivision = (list: Employee[]): Employee[] =>
  [...list].sort((a, b) => {
    const aLead = LEADER_PATTERN.test(a.position || '') ? 0 : 1;
    const bLead = LEADER_PATTERN.test(b.position || '') ? 0 : 1;
    if (aLead !== bLead) return aLead - bLead;
    return (a.nip || a.name).localeCompare(b.nip || b.name, 'id-ID');
  });

export function buildManualAttendanceGroups(
  employees: Employee[],
  departmentOptions: EmployeeDepartment[],
  selectedDept: string,
  splitMode: ManualSplitMode
): ManualAttendanceSheetGroup[] {
  const active = employees.filter(isEligibleForManualAttendance);

  if (selectedDept !== 'ALL') {
    const deptEmps = sortWithinDivision(active.filter(e => e.department === selectedDept));
    return [
      {
        key: selectedDept,
        divisionLabel: selectedDept,
        employees: deptEmps,
      },
    ];
  }

  const orderedDepts = departmentOptions.filter(d => active.some(e => e.department === d));

  if (splitMode === 'PER_DIVISION') {
    return orderedDepts.map(dept => ({
      key: dept,
      divisionLabel: dept,
      employees: sortWithinDivision(active.filter(e => e.department === dept)),
    }));
  }

  const combined = orderedDepts.flatMap(dept =>
    sortWithinDivision(active.filter(e => e.department === dept))
  );
  return [
    {
      key: 'ALL',
      employees: combined,
    },
  ];
}

interface SingleManualSheetProps {
  group: ManualAttendanceSheetGroup;
  period: ManualAttendancePeriod;
  substituteRows: number;
  showDateNumbers: boolean;
  showSignatures: boolean;
}

const SingleManualAttendanceTable: React.FC<SingleManualSheetProps> = ({
  group,
  period,
  substituteRows,
  showDateNumbers,
  showSignatures,
}) => {
  const subRows = Array.from({ length: substituteRows }, (_, i) => i + 1);

  return (
    <div className="bg-white font-sans text-slate-900 w-full text-[10.5px] leading-tight">
      {/* Kop Surat Resmi Badan Gizi Nasional / SPPG */}
      <div className="border-b-2 border-slate-900 pb-2.5 mb-3 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <SppgLogo size="md" variant="color" showText={false} />
          <KopText />
        </div>
        <div className="text-right text-[10px] text-slate-600 shrink-0 space-y-0.5">
          <div className="font-semibold text-slate-900">
            {group.divisionLabel ? `Divisi: ${group.divisionLabel}` : 'Semua Divisi'}
          </div>
          <div className="font-mono tabular-nums">{group.employees.length} relawan aktif</div>
        </div>
      </div>

      {/* Judul dokumen */}
      <div className="text-center mb-2.5">
        <h2 className="text-[13px] font-bold text-slate-900">
          Rekapan Daftar Hadir Relawan{group.divisionLabel ? ` - ${group.divisionLabel}` : ''}
        </h2>
        <p className="text-[11px] font-semibold text-slate-700 mt-0.5">
          Periode {period.titlePeriodLabel}
        </p>
      </div>

      {group.employees.length === 0 && substituteRows === 0 ? (
        <p className="py-8 text-center text-xs text-slate-600 border border-slate-300">
          Tidak ada karyawan aktif pada divisi ini.
        </p>
      ) : (
        <table className="w-full border-collapse border border-slate-900 text-[10px]">
          <thead className="table-header-group">
            <tr>
              <ColorFillTh
                rowSpan={2}
                className="border border-slate-900 py-1 px-1.5 text-center w-8"
              >
                No
              </ColorFillTh>
              <ColorFillTh
                rowSpan={2}
                className="border border-slate-900 py-1 px-2 text-left min-w-[185px]"
              >
                Nama
              </ColorFillTh>
              <ColorFillTh
                rowSpan={2}
                className="border border-slate-900 py-1 px-2 text-center min-w-[140px]"
              >
                Bagian
              </ColorFillTh>
              <ColorFillTh
                colSpan={14}
                className="border border-slate-900 py-1 px-2 text-center"
              >
                {period.headerRangeLabel}
              </ColorFillTh>
            </tr>
            <tr>
              {period.days.map(day => (
                <ColorFillTh
                  key={day.iso}
                  fillHex={day.isSaturdayHoliday ? '#fef3c7' : '#dbeafe'}
                  className={`border border-slate-900 py-1 px-0.5 text-center w-[26px] ${
                    day.isWeekBoundary ? 'border-l-2 border-l-slate-900' : ''
                  }`}
                >
                  <div className="font-bold leading-none">{day.shortLabel}</div>
                  {showDateNumbers && (
                    <div className="text-[8.5px] font-mono tabular-nums text-slate-700 mt-0.5 leading-none">
                      {day.dayNum}
                    </div>
                  )}
                </ColorFillTh>
              ))}
            </tr>
          </thead>

          <tbody>
            {group.employees.map((emp, idx) => (
              <tr key={emp.id} className="break-inside-avoid">
                <td className="border border-slate-900 py-[3.5px] px-1 text-center font-mono tabular-nums text-slate-800">
                  {idx + 1}
                </td>
                <td className="border border-slate-900 py-[3.5px] px-2 font-medium text-slate-900 whitespace-nowrap">
                  {emp.name}
                </td>
                <td className="border border-slate-900 py-[3.5px] px-2 text-center text-slate-800 whitespace-nowrap">
                  {emp.position || emp.department}
                </td>
                {period.days.map(day => (
                  <td
                    key={day.iso}
                    className={`border border-slate-900 py-[3.5px] px-0.5 h-[21px] ${
                      day.isSaturdayHoliday ? 'bg-amber-50/60' : ''
                    } ${day.isWeekBoundary ? 'border-l-2 border-l-slate-900' : ''}`}
                  />
                ))}
              </tr>
            ))}

            {subRows.length > 0 && (
              <>
                <tr className="break-after-avoid">
                  <ColorFillTh
                    fillHex="#eff6ff"
                    className="border border-slate-900 border-t-2 py-1 px-1 text-center text-[9.5px]"
                  >
                    No
                  </ColorFillTh>
                  <ColorFillTh
                    fillHex="#eff6ff"
                    className="border border-slate-900 border-t-2 py-1 px-2 text-left text-[9.5px]"
                  >
                    Relawan Pengganti
                  </ColorFillTh>
                  <ColorFillTh
                    fillHex="#eff6ff"
                    className="border border-slate-900 border-t-2 py-1 px-2 text-center text-[9.5px]"
                  >
                    Menggantikan / Bagian
                  </ColorFillTh>
                  {period.days.map(day => (
                    <ColorFillTh
                      key={`sub-h-${day.iso}`}
                      fillHex={day.isSaturdayHoliday ? '#fef3c7' : '#eff6ff'}
                      className={`border border-slate-900 border-t-2 py-1 px-0.5 text-center text-[9px] ${
                        day.isWeekBoundary ? 'border-l-2 border-l-slate-900' : ''
                      }`}
                    >
                      {day.shortLabel}
                    </ColorFillTh>
                  ))}
                </tr>
                {subRows.map(rowNo => (
                  <tr key={`sub-${rowNo}`} className="break-inside-avoid">
                    <td className="border border-slate-900 py-[3.5px] px-1 text-center font-mono tabular-nums text-slate-700">
                      {rowNo}
                    </td>
                    <td className="border border-slate-900 py-[3.5px] px-2 h-[22px]" />
                    <td className="border border-slate-900 py-[3.5px] px-2 h-[22px]" />
                    {period.days.map(day => (
                      <td
                        key={`sub-c-${rowNo}-${day.iso}`}
                        className={`border border-slate-900 py-[3.5px] px-0.5 h-[22px] ${
                          day.isSaturdayHoliday ? 'bg-amber-50/60' : ''
                        } ${day.isWeekBoundary ? 'border-l-2 border-l-slate-900' : ''}`}
                      />
                    ))}
                  </tr>
                ))}
              </>
            )}
          </tbody>
        </table>
      )}

      {/* Keterangan kode isi & hari */}
      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-0.5 text-[9.5px] text-slate-700">
        <span>
          <span className="font-semibold text-slate-900">Kode isi:</span> ✓ Hadir · I Izin · S Sakit · A Alpa · G Digantikan
        </span>
        <span className="text-slate-600">
          Hari: M Minggu · S Senin/Selasa · R Rabu · K Kamis · J Jumat · S/L Sabtu/Libur
        </span>
      </div>

      {showSignatures && (
        <div className="mt-5 flex justify-end break-inside-avoid">
          <div className="w-60 text-center text-[10.5px] flex flex-col">
            <div className="text-slate-600">Mengetahui,</div>
            <div className="font-semibold text-slate-900">Kepala SPPG Malang Tumpang Jeru</div>
            <div className="h-16 flex items-center justify-center">
              <OfficerSignatureImg doc="absensi" officer="KEPALA_SPPG" className="h-14" />
            </div>
            <div className="font-bold underline underline-offset-2 text-slate-900">
              {signerName('KEPALA_SPPG')}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

interface ManualAttendancePrintTargetProps {
  employees: Employee[];
  departmentOptions: EmployeeDepartment[];
  config: ManualAttendancePrintConfig;
}

/** Target cetak tersembunyi (hanya dirender di container `hidden print:block`). */
export const ManualAttendancePrintTarget: React.FC<ManualAttendancePrintTargetProps> = ({
  employees,
  departmentOptions,
  config,
}) => {
  const period = useMemo(() => getManualAttendancePeriod(config.periodOffset), [config.periodOffset]);
  const groups = useMemo(
    () => buildManualAttendanceGroups(employees, departmentOptions, config.selectedDept, config.splitMode),
    [employees, departmentOptions, config.selectedDept, config.splitMode]
  );

  return (
    <div id="print-manual-attendance-sheet" className="bg-white w-full">
      {groups.map((group, idx) => (
        <div
          key={group.key}
          className={idx < groups.length - 1 ? 'break-after-page' : ''}
        >
          <table className="w-full border-collapse">
            <thead className="table-header-group">
              <tr>
                <td className="h-[8mm] p-0 border-0" />
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="px-[10mm] py-0 border-0">
                  <SingleManualAttendanceTable
                    group={group}
                    period={period}
                    substituteRows={config.showSubstituteBlock ? config.substituteRows : 0}
                    showDateNumbers={config.showDateNumbers}
                    showSignatures={config.showSignatures}
                  />
                </td>
              </tr>
            </tbody>
            <tfoot className="table-footer-group">
              <tr>
                <td className="h-[8mm] p-0 border-0" />
              </tr>
            </tfoot>
          </table>
        </div>
      ))}
    </div>
  );
};

interface ManualAttendancePrintModalProps {
  employees: Employee[];
  departmentOptions: EmployeeDepartment[];
  currentPeriodOffset: number;
  config: ManualAttendancePrintConfig;
  onChangeConfig: (next: ManualAttendancePrintConfig) => void;
  onClose: () => void;
  onPrint: () => void;
}

export const ManualAttendancePrintModal: React.FC<ManualAttendancePrintModalProps> = ({
  employees,
  departmentOptions,
  currentPeriodOffset,
  config,
  onChangeConfig,
  onClose,
  onPrint,
}) => {
  const period = useMemo(() => getManualAttendancePeriod(config.periodOffset), [config.periodOffset]);
  const periodOptions = useMemo(
    () => listManualAttendancePeriods(currentPeriodOffset, 3, 8),
    [currentPeriodOffset]
  );
  const groups = useMemo(
    () => buildManualAttendanceGroups(employees, departmentOptions, config.selectedDept, config.splitMode),
    [employees, departmentOptions, config.selectedDept, config.splitMode]
  );

  const eligibleEmployees = useMemo(
    () => employees.filter(isEligibleForManualAttendance),
    [employees]
  );
  const availableDepts = useMemo(
    () =>
      departmentOptions.filter(
        d => eligibleEmployees.some(e => e.department === d) || d === config.selectedDept
      ),
    [departmentOptions, eligibleEmployees, config.selectedDept]
  );
  const totalSelectedStaff = useMemo(
    () => groups.reduce((acc, g) => acc + g.employees.length, 0),
    [groups]
  );

  const setPatch = (patch: Partial<ManualAttendancePrintConfig>) =>
    onChangeConfig({ ...config, ...patch });

  return (
    <div className="no-print">
      <DialogShell
        size="2xl"
        title="Cetak Lembar Absensi Manual"
        description={`A4 mendatar · ${totalSelectedStaff} karyawan aktif${groups.length > 1 ? ` · ${groups.length} lembar (pisah per divisi)` : ''} · Periode ${period.shortLabel}`}
        onClose={onClose}
        footer={
          <>
            <button type="button" onClick={onClose} className={`${BTN_SECONDARY} ${BTN_GHOST}`}>
              Tutup
            </button>
            <button type="button" onClick={onPrint} className={BTN_PRIMARY}>
              <Printer className="w-4 h-4" />
              Cetak / PDF
            </button>
          </>
        }
      >
        {/* Bilah pengaturan cetak: tersusun rata kiri dengan pemisah tipis */}
        <div className="space-y-3 pb-3 border-b border-slate-200 text-xs">
          {/* Baris 1: Periode & Divisi */}
          <div className="flex flex-wrap items-center gap-3">
            {/* Stepper periode 2 mingguan terpadu (satu bingkai menyatu) */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-stretch rounded-lg border border-slate-300 bg-white divide-x divide-slate-200 overflow-hidden focus-within:ring-2 focus-within:ring-emerald-600 focus-within:border-emerald-600">
                <button
                  type="button"
                  onClick={() => setPatch({ periodOffset: config.periodOffset - 1 })}
                  aria-label="Periode sebelumnya"
                  title="Periode 2 minggu sebelumnya"
                  className="inline-flex items-center justify-center w-10 sm:w-8 min-h-[44px] sm:min-h-[30px] text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition-colors cursor-pointer focus-visible:outline-none focus-visible:bg-slate-100"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>

                <div className="relative flex items-center">
                  <select
                    aria-label="Pilih periode 2 mingguan"
                    value={String(config.periodOffset)}
                    onChange={e => setPatch({ periodOffset: Number(e.target.value) })}
                    className="appearance-none bg-transparent pl-3 pr-7 min-h-[44px] sm:min-h-[30px] text-xs font-medium text-slate-900 tabular-nums cursor-pointer focus:outline-none"
                  >
                    {!periodOptions.some(p => p.offset === config.periodOffset) && (
                      <option value={String(config.periodOffset)}>{period.shortLabel}</option>
                    )}
                    {periodOptions.map(p => (
                      <option key={p.offset} value={String(p.offset)}>
                        {p.shortLabel}
                        {p.offset === currentPeriodOffset ? ' (berjalan)' : ''}
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    aria-hidden="true"
                    className="w-3.5 h-3.5 text-slate-500 absolute right-2 pointer-events-none"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => setPatch({ periodOffset: config.periodOffset + 1 })}
                  aria-label="Periode berikutnya"
                  title="Periode 2 minggu berikutnya"
                  className="inline-flex items-center justify-center w-10 sm:w-8 min-h-[44px] sm:min-h-[30px] text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition-colors cursor-pointer focus-visible:outline-none focus-visible:bg-slate-100"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {config.periodOffset !== currentPeriodOffset && (
                <button
                  type="button"
                  onClick={() => setPatch({ periodOffset: currentPeriodOffset })}
                  className="px-2 min-h-[44px] sm:min-h-[30px] text-xs font-medium text-emerald-700 hover:text-emerald-800 underline underline-offset-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 rounded"
                >
                  Periode berjalan
                </button>
              )}
            </div>

            <div className="hidden sm:block h-5 w-px bg-slate-200" aria-hidden="true" />

            {/* Divisi & mode lembar */}
            <div className="flex flex-wrap items-center gap-2">
              <Select
                size="sm"
                aria-label="Pilih divisi"
                value={config.selectedDept}
                onChange={e => setPatch({ selectedDept: e.target.value })}
              >
                <option value="ALL">Semua divisi ({eligibleEmployees.length})</option>
                {availableDepts.map(d => {
                  const cnt = eligibleEmployees.filter(e => e.department === d).length;
                  return (
                    <option key={d} value={d}>
                      {d} ({cnt})
                    </option>
                  );
                })}
              </Select>

              {config.selectedDept === 'ALL' && (
                <div
                  role="tablist"
                  aria-label="Tata letak divisi"
                  className="inline-flex gap-0.5 p-0.5 bg-slate-100 rounded-lg border border-slate-200"
                >
                  {([
                    ['COMBINED', 'Gabung'],
                    ['PER_DIVISION', 'Pisah per divisi'],
                  ] as const).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      role="tab"
                      aria-selected={config.splitMode === mode}
                      onClick={() => setPatch({ splitMode: mode })}
                      className={`px-2.5 min-h-[40px] sm:min-h-[26px] rounded-md text-xs cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 ${
                        config.splitMode === mode
                          ? 'bg-white text-slate-900 font-semibold shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900 font-medium'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Baris 2: Opsi tampilan lembar (checkbox rapi, rata kiri) */}
          <div className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center gap-x-5 gap-y-2">
            <div className="inline-flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-2 min-h-[44px] sm:min-h-[28px] text-slate-800 font-medium cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={config.showSubstituteBlock}
                  onChange={e => setPatch({ showSubstituteBlock: e.target.checked })}
                  className="w-3.5 h-3.5 rounded border-slate-300 accent-emerald-700 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-1"
                />
                <span>Blok relawan pengganti</span>
              </label>

              {config.showSubstituteBlock && (
                <div
                  role="group"
                  aria-label="Jumlah baris relawan pengganti"
                  className="inline-flex gap-0.5 p-0.5 bg-slate-100 rounded-md border border-slate-200"
                >
                  {[3, 5].map(count => (
                    <button
                      key={count}
                      type="button"
                      aria-pressed={config.substituteRows === count}
                      onClick={() => setPatch({ substituteRows: count })}
                      className={`px-2 min-h-[36px] sm:min-h-[22px] rounded text-[11px] tabular-nums cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 ${
                        config.substituteRows === count
                          ? 'bg-white text-slate-900 font-semibold shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {count} baris
                    </button>
                  ))}
                </div>
              )}
            </div>

            <label className="inline-flex items-center gap-2 min-h-[44px] sm:min-h-[28px] text-slate-800 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={config.showDateNumbers}
                onChange={e => setPatch({ showDateNumbers: e.target.checked })}
                className="w-3.5 h-3.5 rounded border-slate-300 accent-emerald-700 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-1"
              />
              <span>Tanggal di kolom hari</span>
            </label>

            <div className="inline-flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 min-h-[44px] sm:min-h-[28px] text-slate-800 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={config.showSignatures}
                  onChange={e => setPatch({ showSignatures: e.target.checked })}
                  className="w-3.5 h-3.5 rounded border-slate-300 accent-emerald-700 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-1"
                />
                <span>Blok tanda tangan</span>
              </label>

              {config.showSignatures && (
                <>
                  <div className="hidden sm:block h-4 w-px bg-slate-200" aria-hidden="true" />
                  <DocSignatureToggle doc="absensi" />
                </>
              )}
            </div>
          </div>
        </div>

        {/* Pratinjau kertas A4 mendatar */}
        <div className="rounded-lg bg-slate-100 p-3 sm:p-5 overflow-x-auto space-y-5">
          {groups.map((group, idx) => (
            <div key={group.key} className="max-w-[1040px] mx-auto">
              {groups.length > 1 && (
                <div className="mb-1.5 text-[11px] font-medium text-slate-600 flex items-center justify-between px-1">
                  <span>
                    Lembar {idx + 1} dari {groups.length} · Divisi {group.divisionLabel}
                  </span>
                  <span className="tabular-nums">{group.employees.length} orang</span>
                </div>
              )}
              <div className="bg-white border border-slate-300 shadow-xs p-5 sm:p-7 min-w-[820px]">
                <SingleManualAttendanceTable
                  group={group}
                  period={period}
                  substituteRows={config.showSubstituteBlock ? config.substituteRows : 0}
                  showDateNumbers={config.showDateNumbers}
                  showSignatures={config.showSignatures}
                />
              </div>
            </div>
          ))}
        </div>
      </DialogShell>
    </div>
  );
};
