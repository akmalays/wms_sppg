import React, { useEffect, useRef, useState } from 'react';
import { Camera, ImagePlus } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { useConfirm } from '../../context/ConfirmContext';
import { isSupabaseConfigured } from '../../lib/supabase';
import {
  compressImageToWebP,
  deleteDocumentationPhoto,
  formatPhotoTimestamp,
  uploadDocumentationPhoto,
} from '../../utils/imageCompressor';
import { BTN_SECONDARY } from './FormDialog';
import {
  CameraCaptureModal,
  extractTimestampFromPhotoUrl,
  hasLiveCameraSupport,
  isTouchPrimaryDevice,
} from './CameraCaptureModal';

export const MAX_RECEIVING_PHOTOS = 6;

interface ReceivingPhotoUploaderProps {
  photos: string[];
  onChange: (next: string[]) => void;
  canEdit: boolean;
  /** Konteks baris kedua watermark timestamp (mis. "SPPG MLG Tumpang Jeru · GR-001 · UMKM ..."). */
  stampContext: string;
  /** Judul jendela kamera saat mengambil foto di desktop. */
  cameraTitle: string;
  maxPhotos?: number;
  emptyText?: string;
  onBusyChange?: (busy: boolean) => void;
}

/**
 * Pengunggah dan pemotret foto nota / penerimaan barang dengan watermark timestamp otomatis.
 * Dipakai bersama oleh Modal Detail Penerimaan dan Modal Terima Bahan PO agar alur & tampilannya seragam.
 */
export const ReceivingPhotoUploader: React.FC<ReceivingPhotoUploaderProps> = ({
  photos,
  onChange,
  canEdit,
  stampContext,
  cameraTitle,
  maxPhotos = MAX_RECEIVING_PHOTOS,
  emptyText = 'Belum ada foto. Simpan foto nota supplier atau kondisi barang di sini sebagai bukti penerimaan.',
  onBusyChange,
}) => {
  const toast = useToast();
  const askConfirm = useConfirm();
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);

  const busy = progress !== '';

  useEffect(() => {
    onBusyChange?.(busy);
  }, [busy, onBusyChange]);

  const processBlobs = async (items: Array<{ blob: File | Blob; label: string; capturedAt: Date }>) => {
    if (items.length === 0) return;
    setError('');
    const picked = items.slice(0, maxPhotos - photos.length);
    const uploaded: string[] = [];
    let totalKb = 0;
    const failed: string[] = [];

    for (const [i, item] of picked.entries()) {
      setProgress(`Mengunggah foto ${i + 1} dari ${picked.length}...`);
      try {
        // 1600 px di sisi terpanjang masih cukup untuk membaca angka kecil di nota
        const compressed = await compressImageToWebP(item.blob, {
          maxDimension: 1600,
          quality: 0.72,
          timestampWatermark: {
            primary: formatPhotoTimestamp(item.capturedAt, true),
            secondary: stampContext,
          },
        });
        const res = await uploadDocumentationPhoto(compressed.blob, 'receiving');
        // Fallback base64 akan masuk ke baris database dan memakan kuota, jadi ditolak bila Supabase aktif
        if (res.isLocalFallback && isSupabaseConfigured()) {
          throw new Error(res.error || 'penyimpanan foto belum siap');
        }
        uploaded.push(res.url);
        totalKb += compressed.compressedSizeKb;
      } catch (err: any) {
        failed.push(`${item.label}: ${err?.message || 'gagal diproses'}`);
      }
    }

    setProgress('');
    if (cameraRef.current) cameraRef.current.value = '';
    if (galleryRef.current) galleryRef.current.value = '';

    if (uploaded.length > 0) {
      try {
        onChange([...photos, ...uploaded]);
        toast.success(
          `${uploaded.length} foto tersimpan dengan timestamp, total ${totalKb.toLocaleString('id-ID')} KB.`,
          'Foto nota'
        );
      } catch (err: any) {
        failed.push(err?.message || 'Gagal menyimpan foto ke dokumen.');
      }
    }
    if (failed.length > 0) setError(`Foto tidak tersimpan. ${failed.join('. ')}`);
  };

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const now = new Date();
    await processBlobs(
      Array.from(files).map(file => ({
        blob: file,
        label: file.name || 'Foto',
        capturedAt: now,
      }))
    );
  };

  const handleOpenCamera = () => {
    setError('');
    if (!isTouchPrimaryDevice() && hasLiveCameraSupport()) {
      setIsCameraOpen(true);
    } else {
      cameraRef.current?.click();
    }
  };

  const handleRemove = async (index: number) => {
    const ok = await askConfirm({
      title: `Hapus foto ${index + 1}?`,
      message: 'Foto dihapus dari dokumen dan dari penyimpanan, jadi tidak bisa dikembalikan.',
      confirmText: 'Hapus',
      variant: 'danger',
    });
    if (!ok) return;
    const url = photos[index];
    try {
      onChange(photos.filter((_, i) => i !== index));
      void deleteDocumentationPhoto(url);
    } catch (err: any) {
      setError(err?.message || 'Gagal menghapus foto.');
    }
  };

  if (!canEdit && photos.length === 0) return null;

  return (
    <section>
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-800">
            Foto nota dan penerimaan{' '}
            <span className="font-normal text-slate-600">
              ({photos.length}/{maxPhotos})
            </span>
          </h3>
          <p className="text-[11px] text-slate-600">
            Otomatis diberi timestamp saat diambil atau diunggah.
          </p>
        </div>
        {canEdit && photos.length < maxPhotos && (
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={handleOpenCamera} className={BTN_SECONDARY}>
              <Camera className="w-3.5 h-3.5" />
              Ambil foto
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => galleryRef.current?.click()}
              className={BTN_SECONDARY}
            >
              <ImagePlus className="w-3.5 h-3.5" />
              Pilih dari galeri
            </button>
            <input
              ref={cameraRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={e => handleFiles(e.target.files)}
            />
            <input
              ref={galleryRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={e => handleFiles(e.target.files)}
            />
          </div>
        )}
      </div>

      <p aria-live="polite" className={busy ? 'text-[11px] text-slate-700 mb-2' : 'sr-only'}>
        {progress}
      </p>
      {error && (
        <p role="alert" className="text-[11px] text-rose-700 bg-rose-50 rounded-lg px-3 py-2 mb-2">
          {error}
        </p>
      )}

      {photos.length > 0 ? (
        <ul className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {photos.map((url, i) => {
            const uploadedAt = extractTimestampFromPhotoUrl(url);
            return (
              <li key={url} className="rounded-lg border border-slate-200 overflow-hidden bg-white flex flex-col">
                <a
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`Buka foto ${i + 1} ukuran penuh`}
                  className="block bg-slate-100 aspect-4/3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-600"
                >
                  <img
                    src={url}
                    alt={`Foto penerimaan ${i + 1}`}
                    loading="lazy"
                    className="w-full h-full object-cover"
                  />
                </a>
                {uploadedAt && (
                  <div
                    className="px-2 py-1 border-t border-slate-100 bg-slate-50/70 font-mono text-[10px] text-slate-600 tabular-nums truncate"
                    title={formatPhotoTimestamp(uploadedAt, true)}
                  >
                    {formatPhotoTimestamp(uploadedAt, false)}
                  </div>
                )}
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => handleRemove(i)}
                    disabled={busy}
                    className="w-full min-h-[44px] sm:min-h-[30px] border-t border-slate-200 text-[11px] font-medium text-slate-700 hover:text-rose-700 hover:bg-rose-50 cursor-pointer disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-600"
                  >
                    Hapus foto {i + 1}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-[11px] text-slate-600">{emptyText}</p>
      )}

      {isCameraOpen && (
        <CameraCaptureModal
          title={cameraTitle}
          secondaryPreview={stampContext}
          onCapture={(blob, capturedAt) => {
            setIsCameraOpen(false);
            void processBlobs([{ blob, label: 'Foto kamera', capturedAt }]);
          }}
          onFallbackFile={() => galleryRef.current?.click()}
          onClose={() => setIsCameraOpen(false)}
        />
      )}
    </section>
  );
};
