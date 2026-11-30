import { getSupabase } from './supabase';

export async function registerApi(payload: {
  email: string;
  password: string;
  phone: string;
  name: string;
  originAddress?: string;
  role: 'penghuni' | 'pemilik';
  activityStatus?: 'mahasiswa' | 'karyawan';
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
  const { data, error } = await getSupabase().auth.signUp({
    email: payload.email.trim().toLowerCase(),
    password: payload.password,
    options: {
      data: {
        name: payload.name.trim(),
        phone: payload.phone.trim(),
        role: payload.role,
        origin_address: payload.originAddress?.trim() || null,
        activity_status: payload.activityStatus || null,
        institution: payload.institution?.trim() || null,
        room: payload.room?.trim() || null,
        floor: payload.floor || null,
        boarding_house_name: payload.boardingHouseName?.trim() || null,
        property_address: payload.propertyAddress?.trim() || null,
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

  return data.session;
}
