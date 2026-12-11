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

  const { data, error } = await getSupabase().auth.signUp({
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
        room: payload.room?.trim() || null,
        floor: payload.floor || null,
        boarding_house_name: payload.boardingHouseName?.trim() || null,
        property_address: normalizedPropertyAddress,
        property_type: payload.propertyType || null,
        room_count: payload.roomCount ?? null,
        floor_count: payload.floorCount ?? null,
        rooms: payload.rooms || [],
      },
    },
  });

  if (error) throw error;
  if (!data.user) throw new Error('Supabase tidak mengembalikan data akun.');
  return { user: data.user, hasSession: Boolean(data.session) };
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

  const { data: profile, error: profileError } = await supabase
    .from('users')
    .select('role')
    .eq('id', data.user.id)
    .single();

  if (profileError || profile.role !== payload.role) {
    await supabase.auth.signOut();
    if (profileError) throw profileError;
    throw new Error('Akun ini tidak memiliki akses untuk peran yang dipilih.');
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
