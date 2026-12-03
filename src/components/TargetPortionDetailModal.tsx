import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { MenuOrder } from '../types/warehouse';
import {
  DailyPortionBreakdown,
  PortionBreakdownItem,
  SKIP_REASON_LABEL,
  getAvailablePortionDates,
  getDailyPortionBreakdown,
} from '../utils/beneficiaryRecap';
import { localDateIso } from '../utils/localDate';
import { DateStepper } from './common/DateStepper';
import { BTN_GHOST, BTN_PRIMARY, BTN_SECONDARY, DialogShell, FOCUS_RING } from './common/FormDialog';

interface TargetPortionDetailModalProps {
  isOpen: boolean;
  initialDate: string;
  menuOrders: MenuOrder[];
  recapVersion: number;
  onClose: () => void;
  onOpenPortionsPage?: () => void;
}

const formatFullDate = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

const formatShortDate = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString('id-ID', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

const SOURCE_LABEL: Record<DailyPortionBreakdown['source'], string | null> = {
  RECAP: 'Rekap harian',
  ORDER: 'Alokasi menu',
  MENU_ONLY: 'Target menu',
  EMPTY: null,
};

const renderItemRows = (items: PortionBreakdownItem[], showCategory: boolean, emptyLabel: string) => {
  if (items.length === 0) {
    return (
      <tr>
        <td className="py-3 px-3 text-slate-600">{emptyLabel}</td>
        <td className="hidden sm:table-cell" />
        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-500">0</td>
      </tr>
    );
  }

  return items.map(item => {
    const isZero = item.count <= 0;
    const statusText = item.skipReason
      ? SKIP_REASON_LABEL[item.skipReason]
      : isZero
      ? 'Tidak dikirim'
      : null;

    return (
      <tr key={item.id} className={isZero ? 'text-slate-500' : 'text-slate-900'}>
        <td className="py-2 px-3">
          <div className="font-medium leading-snug">
            {item.name}
            {statusText && (
              <span className={`ml-1.5 text-[11px] font-normal ${item.skipReason ? 'text-amber-800' : 'text-slate-500'}`}>
                ({statusText})
              </span>
            )}
          </div>
          {showCategory && item.category && (
            <div className="text-[11px] text-slate-500 sm:hidden">{item.category}</div>
          )}
        </td>
        <td className="py-2 px-3 text-slate-600 hidden sm:table-cell whitespace-nowrap">
          {showCategory ? item.category || '-' : '3B'}
        </td>
        <td className="py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap">
          <span className={isZero ? 'text-slate-500 font-normal' : 'text-slate-900 font-semibold'}>
            {item.count.toLocaleString('id-ID')}
          </span>
        </td>
      </tr>
    );
  });
};

export const TargetPortionDetailModal: React.FC<TargetPortionDetailModalProps> = ({
  isOpen,
  initialDate,
  menuOrders,
  recapVersion,
  onClose,
  onOpenPortionsPage,
}) => {
  const today = localDateIso();
  const [selectedDate, setSelectedDate] = useState(initialDate || today);

  useEffect(() => {
    if (isOpen) {
      setSelectedDate(initialDate || today);
    }
  }, [isOpen, initialDate, today]);

  const breakdown = useMemo(
    () => getDailyPortionBreakdown(selectedDate, menuOrders),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selectedDate, menuOrders, recapVersion],
  );

  const availableDates = useMemo(
    () => getAvailablePortionDates(menuOrders),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [menuOrders, recapVersion],
  );

  const prevAvailableDate = useMemo(() => {
    for (let i = availableDates.length - 1; i >= 0; i -= 1) {
      if (availableDates[i] < selectedDate) return availableDates[i];
    }
    return undefined;
  }, [availableDates, selectedDate]);

  const nextAvailableDate = useMemo(() => {
    for (let i = 0; i < availableDates.length; i += 1) {
      if (availableDates[i] > selectedDate) return availableDates[i];
    }
    return undefined;
  }, [availableDates, selectedDate]);

  if (!isOpen) return null;

  const hasGroupedDetail = breakdown.source === 'RECAP' || breakdown.source === 'ORDER';
  const sourceLabel = SOURCE_LABEL[breakdown.source];
  const isToday = selectedDate === today;

  return (
    <DialogShell
      title="Target Porsi Harian"
      description={
        breakdown.menuTitle
          ? `${formatFullDate(selectedDate)} · ${breakdown.menuTitle}`
          : formatFullDate(selectedDate)
      }
      badges={
        sourceLabel ? (
          <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[11px] font-medium">
            {sourceLabel}
          </span>
        ) : undefined
      }
      onClose={onClose}
      size="lg"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className={onOpenPortionsPage ? `${BTN_SECONDARY} ${BTN_GHOST}` : BTN_SECONDARY}
          >
            Tutup
          </button>
          {onOpenPortionsPage && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenPortionsPage();
              }}
              className={BTN_PRIMARY}
            >
              Ubah porsi harian
            </button>
          )}
        </>
      }
    >
      {/* Kontrol geser tanggal per hari */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
        <div className="flex flex-wrap items-center gap-2">
          <DateStepper
            value={selectedDate}
            onChange={setSelectedDate}
            ariaLabel="Pilih tanggal target porsi"
          />
          {!isToday && (
            <button
              type="button"
              onClick={() => setSelectedDate(today)}
              className={BTN_SECONDARY}
            >
              Hari ini
            </button>
          )}
        </div>
        {isToday && <span className="text-[11px] font-medium text-slate-600">Menampilkan hari ini</span>}
      </div>

      {hasGroupedDetail ? (
        <>
          {/* Ringkasan satu baris: 3B + Peserta Didik = Total */}
          <dl className="grid grid-cols-3 divide-x divide-slate-200 rounded-lg border border-slate-200 bg-slate-50/70">
            <div className="p-2.5 sm:px-3.5 sm:py-3 min-w-0">
              <dt className="text-[11px] text-slate-600 truncate">Kelompok 3B</dt>
              <dd className="mt-0.5 font-mono tabular-nums text-base sm:text-lg font-bold text-slate-900">
                {breakdown.group3B.total.toLocaleString('id-ID')}
              </dd>
              <dd className="text-[11px] text-slate-500 mt-0.5 truncate">
                {breakdown.group3B.activeCount} penerima
              </dd>
            </div>

            <div className="p-2.5 sm:px-3.5 sm:py-3 min-w-0">
              <dt className="text-[11px] text-slate-600 truncate">Peserta Didik</dt>
              <dd className="mt-0.5 font-mono tabular-nums text-base sm:text-lg font-bold text-slate-900">
                {breakdown.groupPesertaDidik.total.toLocaleString('id-ID')}
              </dd>
              <dd className="text-[11px] text-slate-500 mt-0.5 truncate">
                {breakdown.groupPesertaDidik.activeCount}/{breakdown.groupPesertaDidik.items.length} sekolah
              </dd>
            </div>

            <div className="p-2.5 sm:px-3.5 sm:py-3 min-w-0 bg-white">
              <dt className="text-[11px] font-medium text-emerald-800 truncate">Total Porsi</dt>
              <dd className="mt-0.5 font-mono tabular-nums text-base sm:text-lg font-bold text-emerald-800">
                {breakdown.totalPortions.toLocaleString('id-ID')}
              </dd>
              <dd className="text-[11px] text-slate-500 mt-0.5 truncate">3B + Peserta didik</dd>
            </div>
          </dl>

          {breakdown.reportedTotal !== undefined && breakdown.reportedTotal !== breakdown.totalPortions && (
            <p className="px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-950">
              Total tertulis pada laporan asli{' '}
              <strong className="font-mono tabular-nums">{breakdown.reportedTotal.toLocaleString('id-ID')}</strong> porsi,
              sedangkan jumlah rincian{' '}
              <strong className="font-mono tabular-nums">{breakdown.totalPortions.toLocaleString('id-ID')}</strong> porsi.
            </p>
          )}

          {/* Satu tabel rekap dengan dua kelompok dan subtotal masing-masing */}
          <div className="rounded-lg border border-slate-200 overflow-hidden bg-white">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                <tr>
                  <th className="py-2 px-3">Penerima</th>
                  <th className="py-2 px-3 hidden sm:table-cell w-36">Jenjang</th>
                  <th className="py-2 px-3 text-right w-24 sm:w-28">Porsi</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100">
                <tr className="bg-slate-50/80">
                  <th scope="colgroup" className="py-2 px-3 text-left text-xs font-semibold text-slate-800">
                    Kelompok 3B <span className="font-normal text-slate-600">(Busui, Ibu Hamil, Balita)</span>
                  </th>
                  <td className="hidden sm:table-cell" />
                  <td className="py-2 px-3 text-right text-[11px] text-slate-600 whitespace-nowrap">
                    {breakdown.group3B.activeCount} penerima
                  </td>
                </tr>
                {renderItemRows(breakdown.group3B.items, false, 'Tidak ada data penerima 3B.')}
                <tr className="bg-slate-50/50 border-t border-slate-200">
                  <td className="py-2 px-3 font-semibold text-slate-800">Subtotal 3B</td>
                  <td className="hidden sm:table-cell" />
                  <td className="py-2 px-3 text-right font-mono tabular-nums font-bold text-slate-900 whitespace-nowrap">
                    {breakdown.group3B.total.toLocaleString('id-ID')}
                  </td>
                </tr>

                <tr className="bg-slate-50/80 border-t border-slate-200">
                  <th scope="colgroup" className="py-2 px-3 text-left text-xs font-semibold text-slate-800">
                    Peserta Didik <span className="font-normal text-slate-600">(Sekolah di luar 3B)</span>
                  </th>
                  <td className="hidden sm:table-cell" />
                  <td className="py-2 px-3 text-right text-[11px] text-slate-600 whitespace-nowrap">
                    {breakdown.groupPesertaDidik.activeCount}/{breakdown.groupPesertaDidik.items.length} sekolah
                  </td>
                </tr>
                {renderItemRows(breakdown.groupPesertaDidik.items, true, 'Tidak ada data sekolah peserta didik.')}
                <tr className="bg-slate-50/50 border-t border-slate-200">
                  <td className="py-2 px-3 font-semibold text-slate-800">Subtotal Peserta Didik</td>
                  <td className="hidden sm:table-cell" />
                  <td className="py-2 px-3 text-right font-mono tabular-nums font-bold text-slate-900 whitespace-nowrap">
                    {breakdown.groupPesertaDidik.total.toLocaleString('id-ID')}
                  </td>
                </tr>
              </tbody>

              <tfoot className="bg-slate-100/80 border-t-2 border-slate-300">
                <tr>
                  <td className="py-2.5 px-3 font-bold text-slate-900">
                    Total Keseluruhan
                    <span className="block sm:inline sm:ml-1.5 font-normal text-[11px] text-slate-600 font-mono tabular-nums">
                      ({breakdown.group3B.total.toLocaleString('id-ID')} + {breakdown.groupPesertaDidik.total.toLocaleString('id-ID')})
                    </span>
                  </td>
                  <td className="hidden sm:table-cell" />
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-sm font-bold text-slate-950 whitespace-nowrap">
                    {breakdown.totalPortions.toLocaleString('id-ID')} porsi
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          {breakdown.updatedAt && (
            <p className="text-[11px] text-slate-500">
              Diperbarui{' '}
              {new Date(breakdown.updatedAt).toLocaleString('id-ID', {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              })}
              {breakdown.updatedBy ? ` oleh ${breakdown.updatedBy}` : ''}.
            </p>
          )}
        </>
      ) : (
        <div className="py-8 px-4 text-center space-y-3">
          {breakdown.source === 'MENU_ONLY' ? (
            <>
              <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
                {breakdown.totalPortions.toLocaleString('id-ID')}{' '}
                <span className="text-xs font-sans font-normal text-slate-600">porsi</span>
              </div>
              <p className="text-xs text-slate-700 max-w-sm mx-auto">
                Rincian 3B dan Peserta Didik belum dicatat untuk tanggal ini. Angka di atas diambil dari target menu.
              </p>
            </>
          ) : (
            <p className="text-xs text-slate-700">
              Belum ada data target porsi untuk {formatFullDate(selectedDate)}.
            </p>
          )}

          {(prevAvailableDate || nextAvailableDate) && (
            <div className="pt-1 flex flex-wrap items-center justify-center gap-2">
              {prevAvailableDate && (
                <button
                  type="button"
                  onClick={() => setSelectedDate(prevAvailableDate)}
                  className={`inline-flex items-center gap-1 px-3 min-h-[44px] sm:min-h-[34px] rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-800 cursor-pointer ${FOCUS_RING}`}
                >
                  <ChevronLeft className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                  {formatShortDate(prevAvailableDate)}
                </button>
              )}
              {nextAvailableDate && (
                <button
                  type="button"
                  onClick={() => setSelectedDate(nextAvailableDate)}
                  className={`inline-flex items-center gap-1 px-3 min-h-[44px] sm:min-h-[34px] rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-800 cursor-pointer ${FOCUS_RING}`}
                >
                  {formatShortDate(nextAvailableDate)}
                  <ChevronRight className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </DialogShell>
  );
};
