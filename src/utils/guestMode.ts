import { User } from '../types/warehouse';

export const GUEST_USER_ID = 'USR-GUEST';

/** Kunci app_settings untuk menampilkan/menyembunyikan CTA "Masuk sebagai Tamu" di halaman login. */
export const GUEST_LOGIN_SETTING_KEY = 'guest_login_enabled';

/** Kunci sessionStorage pesan singkat di halaman login bila sesi tamu dihentikan oleh Superadmin. */
export const GUEST_REVOKED_NOTICE_KEY = 'sppg_guest_revoked_notice';

export const GUEST_USER: User = {
  id: GUEST_USER_ID,
  name: 'Tamu (Demo)',
  email: 'demo@sppg.id',
  role: 'GUEST',
};

export const GUEST_READ_ONLY_MESSAGE =
  'Mode tamu (hanya baca): perubahan data tidak diperbolehkan.';

export const GUEST_BLOCKED_EVENT = 'sppg_guest_write_blocked';

export class GuestReadOnlyError extends Error {
  public readonly isGuestReadOnly = true;
  constructor(message: string = GUEST_READ_ONLY_MESSAGE) {
    super(message);
    this.name = 'GuestReadOnlyError';
  }
}

export function isGuestReadOnlyError(err: unknown): boolean {
  if (!err) return false;
  if (err instanceof GuestReadOnlyError) return true;
  if (typeof err === 'object' && 'isGuestReadOnly' in err && (err as { isGuestReadOnly?: unknown }).isGuestReadOnly === true) {
    return true;
  }
  if (err instanceof Error && err.message === GUEST_READ_ONLY_MESSAGE) return true;
  return false;
}

function readInitialGuestFlag(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const authed = localStorage.getItem('sppg_is_authenticated') === 'true';
    if (!authed) return false;
    const role = localStorage.getItem('sppg_active_user_role');
    const id = localStorage.getItem('sppg_active_user_id');
    return role === 'GUEST' || id === GUEST_USER_ID;
  } catch {
    return false;
  }
}

let guestReadOnlyActive = readInitialGuestFlag();
let lastBlockedNoticeAt = 0;

export function isGuestReadOnly(): boolean {
  return guestReadOnlyActive;
}

export function setGuestReadOnly(active: boolean): void {
  guestReadOnlyActive = active;
}

/** Kirim notifikasi ramah ke UI saat tamu mencoba aksi simpan/ubah/hapus (dibatasi agar tidak spam). */
export function notifyGuestBlocked(message: string = GUEST_READ_ONLY_MESSAGE): void {
  if (typeof window === 'undefined') return;
  const now = Date.now();
  if (now - lastBlockedNoticeAt < 1200) return;
  lastBlockedNoticeAt = now;
  window.dispatchEvent(new CustomEvent<string>(GUEST_BLOCKED_EVENT, { detail: message }));
}

export function assertWritable(): void {
  if (!guestReadOnlyActive) return;
  notifyGuestBlocked();
  throw new GuestReadOnlyError();
}
