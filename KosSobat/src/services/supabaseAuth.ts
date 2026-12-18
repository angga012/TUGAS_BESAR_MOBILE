import { getSupabase } from './supabase';

export function getConfiguredOwnerEmail(): string | null {
  const configured = process.env.EXPO_PUBLIC_OWNER_EMAIL?.trim().toLowerCase();
  return configured || null;
}

export function isAllowedOwnerEmail(email?: string | null): boolean {
  const configured = getConfiguredOwnerEmail();
  if (!configured) return true;
  return email?.trim().toLowerCase() === configured;
}

export interface AddressPartsPayload {
  street: string;
  rt: string;
  rw: string;
  village: string;
  district: string;
  city: string;
  province: string;
  postalCode?: string;
}

export const SIGNUP_DATABASE_ERROR_MESSAGE =
  'Pendaftaran ditolak oleh database Supabase. Pastikan nomor kamar dan lantai masih kosong dan sesuai kapasitas properti, lalu coba lagi. Detail teknis tersedia di Supabase Dashboard → Logs.';

export function explainSignupError(message?: string | null): string {
  if (!message) return SIGNUP_DATABASE_ERROR_MESSAGE;
  if (message.toLowerCase().includes('database error saving new user')) {
    return SIGNUP_DATABASE_ERROR_MESSAGE;
  }
  return message;
}

export const RESIDENT_PENDING_VERIFICATION_MESSAGE =
  'Akun Anda sedang menunggu verifikasi dari pemilik kos. Hubungi pemilik agar akun disetujui sebelum masuk.';
export const RESIDENT_REJECTED_VERIFICATION_MESSAGE =
  'Pendaftaran akun Anda ditolak oleh pemilik kos.';

export function isMissingVerificationColumnError(
  error: { message?: string | null; code?: string | null } | null | undefined,
): boolean {
  const message = error?.message?.toLowerCase() ?? '';
  return (
    message.includes('verification_status') &&
    (message.includes('does not exist') ||
      message.includes('column') ||
      error?.code === '42703' ||
      error?.code === 'PGRST204')
  );
}

export function getVerificationBlockMessage(status?: string | null): string | null {
  if (status === 'pending') return RESIDENT_PENDING_VERIFICATION_MESSAGE;
  if (status === 'rejected') return RESIDENT_REJECTED_VERIFICATION_MESSAGE;
  return null;
}

function normalizeRoomField(value?: string | null): string | null {
  const trimmed = value?.trim();
  if (!trimmed) return null;
  if (/^[0-9]+$/.test(trimmed)) {
    const parsed = Number(trimmed);
    return Number.isSafeInteger(parsed) ? String(parsed) : trimmed;
  }
  const parsed = Number(trimmed);
  if (Number.isFinite(parsed) && Number.isInteger(parsed) && parsed >= 0) {
    return String(parsed);
  }
  return trimmed;
}

export async function registerApi(payload: {
  email: string;
  password: string;
  phone: string;
  name: string;
  originAddress?: string;
  kosAddress?: AddressPartsPayload;
  role: 'penghuni' | 'pemilik';
  activityStatus?: string;
  institution?: string;
  room?: string;
  floor?: string;
  boardingHouseName?: string;
  propertyAddress?: string;
  propertyType?: 'putra' | 'putri' | 'campur';
  roomCount?: number;
  floorCount?: number;
  rooms?: { number: string; floor: string }[];
}) {
  if (payload.role === 'pemilik') {
    throw new Error('Pendaftaran pemilik dinonaktifkan. Aplikasi hanya menggunakan 1 akun pemilik yang sudah ditentukan.');
  }

  const normalizedOriginAddress = payload.originAddress?.trim() || null;
  const normalizedPropertyAddress = payload.propertyAddress?.trim() || null;
  const normalizedRoom = normalizeRoomField(payload.room);
  const normalizedFloor = normalizeRoomField(payload.floor);
  const supabase = getSupabase();

  if (typeof supabase.rpc === 'function' && normalizedRoom && normalizedFloor) {
    let availability: { available?: boolean; message?: string | null } | null = null;
    try {
      const { data, error } = await supabase.rpc('check_resident_room_availability', {
        p_boarding_house_name: payload.boardingHouseName?.trim() || null,
        p_room: normalizedRoom,
        p_floor: normalizedFloor,
      });
      if (!error && data) {
        const row = Array.isArray(data) ? data[0] : data;
        availability = row as { available?: boolean; message?: string | null };
      }
    } catch {
      // RPC preflight opsional: bila migration belum dijalankan atau offline, biarkan signUp menangani.
      availability = null;
    }
    if (availability?.available === false) {
      throw new Error(availability.message || SIGNUP_DATABASE_ERROR_MESSAGE);
    }
  }

  const { data, error } = await supabase.auth.signUp({
    email: payload.email.trim().toLowerCase(),
    password: payload.password,
    options: {
      data: {
        name: payload.name.trim(),
        phone: payload.phone.trim(),
        role: 'penghuni',
        origin_address: normalizedOriginAddress,
        kos_address: payload.kosAddress
          ? {
              street: payload.kosAddress.street.trim(),
              rt: payload.kosAddress.rt.trim(),
              rw: payload.kosAddress.rw.trim(),
              village: payload.kosAddress.village.trim(),
              district: payload.kosAddress.district.trim(),
              city: payload.kosAddress.city.trim(),
              province: payload.kosAddress.province.trim(),
              postal_code: payload.kosAddress.postalCode?.trim() || null,
            }
          : null,
        activity_status: payload.activityStatus?.trim() || null,
        institution: payload.institution?.trim() || null,
        room: normalizedRoom,
        floor: normalizedFloor,
        boarding_house_name: payload.boardingHouseName?.trim() || null,
        property_address: normalizedPropertyAddress,
        property_type: payload.propertyType || null,
        room_count: payload.roomCount ?? null,
        floor_count: payload.floorCount ?? null,
        rooms: payload.rooms || [],
      },
    },
  });

  if (error) throw new Error(explainSignupError(error.message));
  if (!data.user) throw new Error('Supabase tidak mengembalikan data akun.');
  // Penghuni baru wajib menunggu verifikasi pemilik sebelum bisa masuk ke aplikasi.
  if (data.session && typeof supabase.auth?.signOut === 'function') {
    await supabase.auth.signOut();
  }
  return { user: data.user, hasSession: false, requiresOwnerVerification: true };
}

export async function resendSignupConfirmation(email: string) {
  const { error } = await getSupabase().auth.resend({
    type: 'signup',
    email: email.trim().toLowerCase(),
  });
  if (error) throw error;
}

export async function loginApi(payload: {
  identifier: string;
  password: string;
  role: 'penghuni' | 'pemilik';
}) {
  const identifier = payload.identifier.trim();
  const credentials = identifier.includes('@')
    ? { email: identifier, password: payload.password }
    : { phone: identifier.replace(/[\s()-]/g, ''), password: payload.password };

  const supabase = getSupabase();
  const { data, error } = await supabase.auth.signInWithPassword(credentials);
  if (error) throw error;
  if (!data.user) throw new Error('Supabase tidak mengembalikan data pengguna.');

  let { data: profile, error: profileError } = await supabase
    .from('users')
    .select('role, verification_status')
    .eq('id', data.user.id)
    .single();

  if (profileError && isMissingVerificationColumnError(profileError)) {
    const fallback = await supabase
      .from('users')
      .select('role')
      .eq('id', data.user.id)
      .single();
    profile = fallback.data as typeof profile;
    profileError = fallback.error;
  }

  if (profileError || !profile || profile.role !== payload.role) {
    await supabase.auth.signOut();
    if (profileError) throw profileError;
    throw new Error('Akun ini tidak memiliki akses untuk peran yang dipilih.');
  }

  if (payload.role === 'penghuni') {
    const blockMessage = getVerificationBlockMessage(
      (profile as { verification_status?: string | null }).verification_status,
    );
    if (blockMessage) {
      await supabase.auth.signOut();
      throw new Error(blockMessage);
    }
  }

  if (payload.role === 'pemilik' && !isAllowedOwnerEmail(data.user.email)) {
    await supabase.auth.signOut();
    throw new Error('Hanya 1 akun pemilik yang telah ditentukan yang diizinkan masuk.');
  }

  return data.session;
}

export async function verifySingleOwnerSession() {
  const supabase = getSupabase();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError) throw authError;
  if (!auth.user) throw new Error('Sesi pemilik tidak ditemukan. Silakan masuk kembali.');

  if (!isAllowedOwnerEmail(auth.user.email)) {
    await supabase.auth.signOut();
    throw new Error('Akses ditolak. Hanya 1 akun pemilik yang diizinkan.');
  }

  const [{ data: userRow, error: userError }, { data: profileRow, error: profileError }] = await Promise.all([
    supabase.from('users').select('id, full_name, role, property_id').eq('id', auth.user.id).maybeSingle(),
    supabase.from('profiles').select('name, phone, role').eq('id', auth.user.id).maybeSingle(),
  ]);
  if (userError) throw userError;
  if (profileError) throw profileError;

  const accountRole = userRow?.role ?? profileRow?.role ?? auth.user.user_metadata?.role;
  if (accountRole !== 'pemilik') {
    await supabase.auth.signOut();
    throw new Error('Akun ini tidak memiliki akses sebagai pemilik kos.');
  }

  return {
    supabase,
    user: auth.user,
    ownerName:
      profileRow?.name
      ?? userRow?.full_name
      ?? auth.user.user_metadata?.name
      ?? auth.user.email?.split('@')[0]
      ?? 'Pemilik',
    ownerPhone: profileRow?.phone ?? auth.user.user_metadata?.phone ?? '',
    propertyId: userRow?.property_id ?? null,
  };
}

export async function approveResidentRegistration(
  residentId: string,
  options?: { room?: string | null; floor?: string | null },
) {
  const { supabase } = await verifySingleOwnerSession();
  const { data, error } = await supabase.rpc('approve_resident_registration', {
    p_resident_id: residentId,
    p_room: options?.room ?? null,
    p_floor: options?.floor ?? null,
  });
  if (error) throw error;
  return data;
}

export async function vacateResidentRoom(residentId: string) {
  const { supabase } = await verifySingleOwnerSession();
  const { data, error } = await supabase.rpc('vacate_resident_room', {
    p_resident_id: residentId,
  });
  if (error) throw error;
  return data;
}

export async function deleteResidentAccount(residentId: string) {
  const { supabase } = await verifySingleOwnerSession();
  const { data, error } = await supabase.rpc('delete_resident_account', {
    p_resident_id: residentId,
  });
  if (error) throw error;
  return data;
}
