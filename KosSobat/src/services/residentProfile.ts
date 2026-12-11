import { getSupabase } from './supabase';
import { createProfilePhotoSignedUrl } from './profilePhoto';

export type ResidentProfile = {
  id: string;
  name: string;
  phone: string | null;
  role: string;
  room: string | null;
  floor: string | null;
  boarding_house_name: string | null;
  originAddress: string | null;
  created_at: string;
  email: string;
  activityStatus: string | null;
  institution: string | null;
  avatarPath: string | null;
  avatarUrl: string | null;
};

export async function loadCurrentResidentProfile(): Promise<{
  profile: ResidentProfile;
  warning: string | null;
}> {
  const supabase = getSupabase();
  const { data: authResult, error: authError } = await supabase.auth.getUser();
  if (authError) throw authError;
  const user = authResult.user;
  if (!user) throw new Error('Sesi akun tidak ditemukan. Silakan masuk kembali.');

  const { data, error } = await supabase
    .from('profiles')
    .select('id, name, phone, role, room, floor, boarding_house_name, created_at')
    .eq('id', user.id)
    .maybeSingle();

  const avatarPath = typeof user.user_metadata?.avatar_path === 'string'
    ? user.user_metadata.avatar_path
    : null;
  let avatarUrl: string | null = null;
  const warnings: string[] = [];

  if (error) {
    warnings.push('Data kamar belum dapat dimuat. Data diri akun ditampilkan dari pendaftaran.');
  }
  if (avatarPath) {
    try {
      avatarUrl = await createProfilePhotoSignedUrl(avatarPath);
    } catch (photoError) {
      warnings.push(photoError instanceof Error ? `Foto profil gagal dimuat: ${photoError.message}` : 'Foto profil gagal dimuat.');
    }
  }

  return {
    profile: {
      id: data?.id ?? user.id,
      name: data?.name ?? user.user_metadata?.name ?? user.email?.split('@')[0] ?? 'Nama belum tersedia',
      phone: data?.phone ?? user.user_metadata?.phone ?? null,
      role: data?.role ?? user.user_metadata?.role ?? 'penghuni',
      room: data?.room ?? user.user_metadata?.room ?? null,
      floor: data?.floor ?? user.user_metadata?.floor ?? null,
      boarding_house_name: user.user_metadata?.boarding_house_name ?? data?.boarding_house_name ?? null,
      originAddress: user.user_metadata?.origin_address ?? null,
      created_at: data?.created_at ?? user.created_at,
      email: user.email ?? '',
      activityStatus: user.user_metadata?.activity_status ?? null,
      institution: user.user_metadata?.institution ?? null,
      avatarPath,
      avatarUrl,
    },
    warning: warnings.length ? warnings.join(' ') : null,
  };
}
