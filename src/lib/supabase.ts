import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { GUEST_READ_ONLY_MESSAGE, isGuestReadOnly, notifyGuestBlocked } from '../utils/guestMode';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || '';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || '';

/**
 * Checks if live Supabase credentials are configured in .env
 */
export const isSupabaseConfigured = (): boolean => {
  return Boolean(
    supabaseUrl &&
    supabaseAnonKey &&
    supabaseUrl !== 'https://your-project.supabase.co' &&
    supabaseAnonKey !== 'your-anon-key'
  );
};

// Pembangun kueri tiruan untuk memblokir insert/update/upsert/delete pada Mode Tamu
// sambil tetap mendukung rantai .eq()/.select()/.single() tanpa error tak tertangani.
function createBlockedQueryResult() {
  const payload = {
    data: null,
    error: {
      message: GUEST_READ_ONLY_MESSAGE,
      code: 'GUEST_READ_ONLY',
      details: '',
      hint: '',
    },
    count: null,
    status: 403,
    statusText: 'Forbidden',
  };

  const chain: Record<string | symbol, unknown> = {
    then: (
      onFulfilled?: (value: typeof payload) => unknown,
      onRejected?: (reason: unknown) => unknown,
    ) => Promise.resolve(payload).then(onFulfilled, onRejected),
    catch: (onRejected?: (reason: unknown) => unknown) => Promise.resolve(payload).catch(onRejected),
    finally: (onFinally?: () => void) => Promise.resolve(payload).finally(onFinally),
  };

  return new Proxy(chain, {
    get(target, prop) {
      if (prop in target) return target[prop];
      // Semua metode rantai PostgREST (.eq, .in, .select, .single, .order, dll.) mengembalikan chain yang sama
      return () => createBlockedQueryResult();
    },
  });
}

const WRITE_TABLE_METHODS = new Set(['insert', 'update', 'upsert', 'delete']);
const WRITE_STORAGE_METHODS = new Set(['upload', 'uploadToSignedUrl', 'update', 'remove', 'move', 'copy']);

function wrapWithGuestReadOnlyGuard(client: SupabaseClient): SupabaseClient {
  return new Proxy(client, {
    get(target, prop, receiver) {
      if (prop === 'from') {
        return (relation: string) => {
          const builder = target.from(relation);
          return new Proxy(builder, {
            get(bTarget, bProp, bReceiver) {
              if (typeof bProp === 'string' && WRITE_TABLE_METHODS.has(bProp) && isGuestReadOnly()) {
                return () => {
                  notifyGuestBlocked();
                  return createBlockedQueryResult();
                };
              }
              const val = Reflect.get(bTarget, bProp, bReceiver);
              return typeof val === 'function' ? val.bind(bTarget) : val;
            },
          });
        };
      }

      if (prop === 'storage') {
        const storage = target.storage;
        return new Proxy(storage, {
          get(sTarget, sProp, sReceiver) {
            if (sProp === 'from') {
              return (bucketId: string) => {
                const bucket = sTarget.from(bucketId);
                return new Proxy(bucket, {
                  get(bkTarget, bkProp, bkReceiver) {
                    if (typeof bkProp === 'string' && WRITE_STORAGE_METHODS.has(bkProp) && isGuestReadOnly()) {
                      return () => {
                        notifyGuestBlocked();
                        return Promise.resolve({
                          data: null,
                          error: { message: GUEST_READ_ONLY_MESSAGE },
                        });
                      };
                    }
                    const val = Reflect.get(bkTarget, bkProp, bkReceiver);
                    return typeof val === 'function' ? val.bind(bkTarget) : val;
                  },
                });
              };
            }
            const val = Reflect.get(sTarget, sProp, sReceiver);
            return typeof val === 'function' ? val.bind(sTarget) : val;
          },
        });
      }

      const val = Reflect.get(target, prop, receiver);
      return typeof val === 'function' ? val.bind(target) : val;
    },
  });
}

/**
 * Safe Supabase client instance.
 * If credentials are missing, creates a dummy/mock client so app bootstrap never crashes.
 */
const rawSupabase: SupabaseClient = isSupabaseConfigured()
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
    })
  : createClient('https://placeholder.supabase.co', 'placeholder-key', {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });

export const supabase: SupabaseClient = wrapWithGuestReadOnlyGuard(rawSupabase);

export default supabase;
