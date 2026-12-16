import React, { createContext, useContext, useState, useEffect } from 'react';
import { User, UserRole } from '../types/warehouse';
import { APP_SETTINGS_CHANGED_EVENT, INITIAL_USERS, warehouseDb } from '../db/storage';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import {
  GUEST_LOGIN_SETTING_KEY,
  GUEST_READ_ONLY_MESSAGE,
  GUEST_REVOKED_NOTICE_KEY,
  GUEST_USER,
  GUEST_USER_ID,
  setGuestReadOnly,
} from '../utils/guestMode';

interface AuthContextType {
  currentUser: User;
  isAuthenticated: boolean;
  isGuest: boolean;
  availableUsers: User[];
  login: (email: string, password?: string) => Promise<{ success: boolean; error?: string }>;
  loginAsGuest: () => void;
  loginAsUser: (userId: string) => void;
  logout: () => void;
  switchUser: (userId: string) => void;
  updateProfile: (updatedData: { name?: string; currentPassword?: string; password?: string }) => Promise<{ success: boolean; error?: string }>;
  registerUser: (userData: {
    name: string;
    email: string;
    role: UserRole;
    password: string;
    phone?: string;
    nip?: string;
  }) => Promise<{ success: boolean; user?: User; error?: string }>;
  can: (action: PermissionAction) => boolean;
}

export type PermissionAction =
  | 'RECEIVE_GOODS'
  | 'APPROVE_OPNAME'
  | 'CREATE_OPNAME'
  | 'MANAGE_ITEMS'
  | 'MANAGE_SUPPLIERS'
  | 'MANAGE_EQUIPMENT'
  | 'RECORD_CONSUMPTION'
  | 'VIEW_AUDIT'
  | 'MANAGE_USERS';

const ROLE_PERMISSIONS: Record<UserRole, PermissionAction[]> = {
  SUPERADMIN: [
    'RECEIVE_GOODS',
    'APPROVE_OPNAME',
    'CREATE_OPNAME',
    'MANAGE_ITEMS',
    'MANAGE_SUPPLIERS',
    'MANAGE_EQUIPMENT',
    'RECORD_CONSUMPTION',
    'VIEW_AUDIT',
    'MANAGE_USERS',
  ],
  KA_SPPG: [
    'RECEIVE_GOODS',
    'APPROVE_OPNAME',
    'CREATE_OPNAME',
    'MANAGE_ITEMS',
    'MANAGE_SUPPLIERS',
    'MANAGE_EQUIPMENT',
    'RECORD_CONSUMPTION',
    'VIEW_AUDIT',
    'MANAGE_USERS',
  ],
  ADMIN: [
    'RECEIVE_GOODS',
    'CREATE_OPNAME',
    'MANAGE_ITEMS',
    'MANAGE_SUPPLIERS',
    'MANAGE_EQUIPMENT',
    'RECORD_CONSUMPTION',
    'VIEW_AUDIT',
  ],
  ASLAP: [
    'RECEIVE_GOODS',
    'CREATE_OPNAME',
    'MANAGE_EQUIPMENT',
    'RECORD_CONSUMPTION',
  ],
  AKUNTAN: [
    'RECEIVE_GOODS',
    'APPROVE_OPNAME',
    'MANAGE_SUPPLIERS',
    'VIEW_AUDIT',
  ],
  // Tamu (Demo): dapat melihat semua halaman termasuk Riwayat Aktivitas, tanpa izin ubah apa pun.
  GUEST: ['VIEW_AUDIT'],
};

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [availableUsers, setAvailableUsers] = useState<User[]>(() => warehouseDb.getUsers());

  const [currentUser, setCurrentUser] = useState<User>(() => {
    const allUsers = warehouseDb.getUsers();
    const saved = localStorage.getItem('sppg_active_user_id');
    const savedRole = localStorage.getItem('sppg_active_user_role') as UserRole | null;

    if (saved === GUEST_USER_ID || savedRole === 'GUEST') {
      return {
        ...GUEST_USER,
        id: saved || GUEST_USER_ID,
        name: localStorage.getItem('sppg_active_user_name') || GUEST_USER.name,
      };
    }

    // Akun lokal: nama dan peran selalu dari data akun. Peran di localStorage tidak dipercaya,
    // karena bisa diubah siapa pun lewat DevTools browser.
    const found = saved ? allUsers.find(u => u.id === saved) : undefined;
    if (found) return found;

    // Sesi Supabase Auth (ID bukan USR-xxx): profil belum dimuat ulang di sini, jadi pakai data sesi terakhir.
    if (saved && !saved.startsWith('USR-')) {
      return {
        id: saved,
        email: '',
        name: localStorage.getItem('sppg_active_user_name') || 'Petugas',
        role: savedRole || 'ASLAP',
      };
    }

    return allUsers.find(u => u.role === 'SUPERADMIN') || allUsers[0] || INITIAL_USERS[0];
  });

  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => {
    return localStorage.getItem('sppg_is_authenticated') === 'true';
  });

  const isGuest = isAuthenticated && currentUser.role === 'GUEST';

  useEffect(() => {
    setGuestReadOnly(isGuest);
  }, [isGuest]);

  // Bila Superadmin menonaktifkan mode tamu, sesi tamu yang sedang aktif otomatis logout
  // baik secara realtime (Supabase/tab lain), saat kembali ke tab, maupun saat halaman di-refresh.
  useEffect(() => {
    if (!isGuest) return;
    let cancelled = false;

    const revokeGuestSession = () => {
      if (cancelled) return;
      try {
        sessionStorage.setItem(
          GUEST_REVOKED_NOTICE_KEY,
          'Akses mode tamu dinonaktifkan oleh Superadmin. Silakan masuk dengan akun petugas.'
        );
      } catch {
        // abaikan bila sessionStorage tidak tersedia
      }
      setGuestReadOnly(false);
      setIsAuthenticated(false);
      localStorage.removeItem('sppg_is_authenticated');
      localStorage.removeItem('sppg_active_user_role');
      localStorage.removeItem('sppg_active_user_id');
      localStorage.removeItem('sppg_active_user_name');
      if (isSupabaseConfigured()) {
        void supabase.auth.signOut().catch(() => {});
      }
    };

    const checkLocalSetting = () => {
      const val = warehouseDb.getAppSetting<boolean | null>(GUEST_LOGIN_SETTING_KEY, null);
      if (val === false) revokeGuestSession();
    };

    const checkCloudSetting = () => {
      if (!isSupabaseConfigured()) return;
      supabase
        .from('app_settings')
        .select('value')
        .eq('key', GUEST_LOGIN_SETTING_KEY)
        .maybeSingle()
        .then(({ data, error }) => {
          if (!cancelled && !error && data && data.value === false) {
            revokeGuestSession();
          }
        });
    };

    const handleStorage = (e: StorageEvent) => {
      if (e.key !== 'sppg_app_settings_v1' || !e.newValue) return;
      try {
        const parsed = JSON.parse(e.newValue) as Record<string, unknown>;
        if (parsed[GUEST_LOGIN_SETTING_KEY] === false) revokeGuestSession();
      } catch {
        // abaikan
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        checkLocalSetting();
        checkCloudSetting();
      }
    };

    checkLocalSetting();
    checkCloudSetting();
    window.addEventListener(APP_SETTINGS_CHANGED_EVENT, checkLocalSetting);
    window.addEventListener('storage', handleStorage);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      cancelled = true;
      window.removeEventListener(APP_SETTINGS_CHANGED_EVENT, checkLocalSetting);
      window.removeEventListener('storage', handleStorage);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [isGuest]);

  const login = async (email: string, password?: string): Promise<{ success: boolean; error?: string }> => {
    const cleanEmail = email.trim().toLowerCase();

    // 1. Try Supabase Auth if configured
    if (isSupabaseConfigured() && password) {
      try {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password: password,
        });

        if (data?.user && !error) {
          // Attempt reading profile from supabase profiles table
          const { data: profile } = await supabase
            .from('profiles')
            .select('*')
            .eq('id', data.user.id)
            .single();

          // Akun petugas yang sudah ada (USR-xxx) dipakai sebagai identitas, supaya riwayat,
          // tautan karyawan, dan pemulihan sesi tetap cocok. Peran mengikuti profil di Supabase.
          const localUser = warehouseDb.getUsers().find(u => u.email.toLowerCase() === cleanEmail);
          const metaRole = data.user.user_metadata?.role as UserRole | undefined;
          const role = (profile?.role || metaRole || localUser?.role || 'ASLAP') as UserRole;
          const authenticatedUser: User =
            role === 'GUEST'
              ? {
                  id: data.user.id,
                  email: data.user.email || cleanEmail,
                  name: profile?.name || data.user.user_metadata?.name || GUEST_USER.name,
                  role: 'GUEST',
                  avatarUrl: profile?.avatar_url,
                }
              : localUser
              ? { ...localUser, role, avatarUrl: profile?.avatar_url || localUser.avatarUrl }
              : {
                  id: data.user.id,
                  email: data.user.email || cleanEmail,
                  name: profile?.name || data.user.user_metadata?.name || cleanEmail.split('@')[0],
                  role,
                  avatarUrl: profile?.avatar_url,
                };

          setGuestReadOnly(authenticatedUser.role === 'GUEST');
          setCurrentUser(authenticatedUser);
          setIsAuthenticated(true);
          localStorage.setItem('sppg_active_user_id', authenticatedUser.id);
          localStorage.setItem('sppg_active_user_name', authenticatedUser.name);
          localStorage.setItem('sppg_active_user_role', authenticatedUser.role);
          localStorage.setItem('sppg_is_authenticated', 'true');
          return { success: true };
        }
      } catch (err) {
        // Fallback to demo users below if supabase auth user does not exist yet
      }
    }

    // 2. Stored / local users validation
    const verification = warehouseDb.verifyUserCredentials(cleanEmail, password || '');
    if (verification.valid && verification.user) {
      setGuestReadOnly(verification.user.role === 'GUEST');
      setCurrentUser(verification.user);
      setIsAuthenticated(true);
      localStorage.setItem('sppg_active_user_id', verification.user.id);
      localStorage.setItem('sppg_active_user_name', verification.user.name);
      localStorage.setItem('sppg_active_user_role', verification.user.role);
      localStorage.setItem('sppg_is_authenticated', 'true');
      return { success: true };
    }

    if (verification.error) {
      return {
        success: false,
        error: verification.error,
      };
    }

    return {
      success: false,
      error: 'Email atau nama pengguna tidak terdaftar dalam database petugas.',
    };
  };

  const loginAsGuest = () => {
    const enabled = warehouseDb.getAppSetting<boolean>(GUEST_LOGIN_SETTING_KEY, true);
    if (!enabled) return;
    try {
      sessionStorage.removeItem(GUEST_REVOKED_NOTICE_KEY);
    } catch {
      // abaikan
    }
    setGuestReadOnly(true);
    setCurrentUser(GUEST_USER);
    setIsAuthenticated(true);
    localStorage.setItem('sppg_active_user_id', GUEST_USER.id);
    localStorage.setItem('sppg_active_user_name', GUEST_USER.name);
    localStorage.setItem('sppg_active_user_role', 'GUEST');
    localStorage.setItem('sppg_is_authenticated', 'true');
  };

  const loginAsUser = (userId: string) => {
    const user = availableUsers.find(u => u.id === userId);
    if (user) {
      setGuestReadOnly(user.role === 'GUEST');
      setCurrentUser(user);
      setIsAuthenticated(true);
      localStorage.setItem('sppg_active_user_id', user.id);
      localStorage.setItem('sppg_active_user_role', user.role);
      localStorage.setItem('sppg_is_authenticated', 'true');
    }
  };

  const registerUser = async (userData: {
    name: string;
    email: string;
    role: UserRole;
    password: string;
    phone?: string;
    nip?: string;
  }): Promise<{ success: boolean; user?: User; error?: string }> => {
    try {
      const cleanEmail = userData.email.trim().toLowerCase();
      const currentList = warehouseDb.getUsers();

      if (currentList.some(u => u.email.toLowerCase() === cleanEmail)) {
        return { success: false, error: 'Alamat email tersebut sudah terdaftar dalam sistem.' };
      }

      // Supabase signup if connected
      if (isSupabaseConfigured()) {
        try {
          await supabase.auth.signUp({
            email: cleanEmail,
            password: userData.password,
            options: {
              data: {
                name: userData.name.trim(),
                role: userData.role,
                phone: userData.phone,
                nip: userData.nip,
              },
            },
          });
        } catch (e) {
          // ignore offline
        }
      }

      const newUser = warehouseDb.registerUser({
        name: userData.name,
        email: cleanEmail,
        role: userData.role,
        password: userData.password,
        phone: userData.phone,
        nip: userData.nip,
      });

      const updatedUsers = warehouseDb.getUsers();
      setAvailableUsers(updatedUsers);

      // Auto login the new user
      setCurrentUser(newUser);
      setIsAuthenticated(true);
      localStorage.setItem('sppg_active_user_id', newUser.id);
      localStorage.setItem('sppg_active_user_name', newUser.name);
      localStorage.setItem('sppg_active_user_role', newUser.role);
      localStorage.setItem('sppg_is_authenticated', 'true');

      return { success: true, user: newUser };
    } catch (err: any) {
      return { success: false, error: err.message || 'Gagal membuat user baru.' };
    }
  };

  const logout = async () => {
    if (isSupabaseConfigured()) {
      try {
        await supabase.auth.signOut();
      } catch (err) {
        // ignore
      }
    }
    setGuestReadOnly(false);
    setIsAuthenticated(false);
    localStorage.removeItem('sppg_is_authenticated');
    if (localStorage.getItem('sppg_active_user_role') === 'GUEST') {
      localStorage.removeItem('sppg_active_user_role');
      localStorage.removeItem('sppg_active_user_id');
      localStorage.removeItem('sppg_active_user_name');
    }
  };

  const switchUser = (roleOrUserId: string) => {
    if (roleOrUserId === 'GUEST' || roleOrUserId === GUEST_USER_ID) {
      loginAsGuest();
      return;
    }
    const user = availableUsers.find(u => u.id === roleOrUserId || u.role === roleOrUserId);
    if (user) {
      setGuestReadOnly(user.role === 'GUEST');
      setCurrentUser(user);
      setIsAuthenticated(true);
      localStorage.setItem('sppg_active_user_id', user.id);
      localStorage.setItem('sppg_active_user_name', user.name);
      localStorage.setItem('sppg_active_user_role', user.role);
      localStorage.setItem('sppg_is_authenticated', 'true');
    }
  };

  // Peran tidak bisa diubah dari profil sendiri; hanya lewat Kelola Akun (MANAGE_USERS).
  const updateProfile = async (updatedData: {
    name?: string;
    currentPassword?: string;
    password?: string;
  }): Promise<{ success: boolean; error?: string }> => {
    if (currentUser.role === 'GUEST') {
      return { success: false, error: GUEST_READ_ONLY_MESSAGE };
    }
    try {
      const newName = updatedData.name !== undefined ? updatedData.name.trim() : currentUser.name;
      if (!newName) {
        return { success: false, error: 'Nama pengguna tidak boleh kosong.' };
      }

      // Akun lokal ber-ID USR-xxx ada di daftar pengguna aplikasi; selainnya akun Supabase Auth.
      const isLocalAccount = warehouseDb.getUsers().some(u => u.id === currentUser.id);

      if (updatedData.password) {
        if (!updatedData.currentPassword) {
          return { success: false, error: 'Masukkan kata sandi saat ini untuk mengganti kata sandi.' };
        }
        if (isLocalAccount) {
          const check = warehouseDb.verifyUserCredentials(currentUser.email, updatedData.currentPassword);
          if (!check.valid) return { success: false, error: 'Kata sandi saat ini salah.' };
        } else {
          const { error: verifyErr } = await supabase.auth.signInWithPassword({
            email: currentUser.email,
            password: updatedData.currentPassword,
          });
          if (verifyErr) return { success: false, error: 'Kata sandi saat ini salah.' };
          const { error: pwdErr } = await supabase.auth.updateUser({ password: updatedData.password });
          if (pwdErr) return { success: false, error: `Kata sandi gagal diganti: ${pwdErr.message}` };
        }
      }

      if (isLocalAccount) {
        warehouseDb.updateUser(currentUser.id, { name: newName, password: updatedData.password || undefined });
      } else if (isSupabaseConfigured()) {
        const { error: profileErr } = await supabase.from('profiles').update({ name: newName }).eq('id', currentUser.id);
        if (profileErr) return { success: false, error: `Nama gagal disimpan: ${profileErr.message}` };
      }

      const updatedUser: User = { ...currentUser, name: newName };
      setCurrentUser(updatedUser);
      localStorage.setItem('sppg_active_user_name', newName);
      localStorage.setItem('sppg_active_user_id', currentUser.id);
      setAvailableUsers(warehouseDb.getUsers());

      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message || 'Gagal memperbarui profil.' };
    }
  };

  const can = (action: PermissionAction): boolean => {
    if (!isAuthenticated) return false;
    const permissions = ROLE_PERMISSIONS[currentUser.role] || [];
    return permissions.includes(action);
  };

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        isAuthenticated,
        isGuest,
        availableUsers,
        login,
        loginAsGuest,
        loginAsUser,
        logout,
        switchUser,
        updateProfile,
        registerUser,
        can,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
