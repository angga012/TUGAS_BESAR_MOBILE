import { getSupabase } from './supabase';

export const PROFILE_PHOTOS_BUCKET = 'profile-photos';
const MAX_PROFILE_PHOTO_SIZE = 5 * 1024 * 1024;
const ALLOWED_PROFILE_PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];

export type ProfilePhotoAsset = {
  uri: string;
  mimeType?: string | null;
};

export function profilePhotoErrorMessage(error: unknown): string {
  const message = error instanceof Error
    ? error.message
    : typeof error === 'object' && error !== null && 'message' in error && typeof error.message === 'string'
      ? error.message
      : '';
  if (/profile-photos|bucket not found/i.test(message)) {
    return 'Penyimpanan foto profil belum aktif. Jalankan supabase/migrations/20261211_profile_photos.sql di Supabase.';
  }
  return message || 'Foto profil gagal diperbarui. Silakan coba lagi.';
}

export async function uploadProfilePhoto(userId: string, photo: ProfilePhotoAsset): Promise<string> {
  const response = await fetch(photo.uri);
  if (!response.ok) throw new Error('Foto profil tidak dapat dibaca dari perangkat.');

  const file = await response.blob();
  if (file.size > MAX_PROFILE_PHOTO_SIZE) {
    throw new Error('Ukuran foto profil maksimal 5 MB.');
  }

  const contentType = photo.mimeType ?? file.type ?? 'image/jpeg';
  if (!ALLOWED_PROFILE_PHOTO_TYPES.includes(contentType.toLowerCase())) {
    throw new Error('Format foto harus JPEG, PNG, WebP, atau HEIC.');
  }

  const path = `${userId}/profile-photo`;
  const { error } = await getSupabase().storage
    .from(PROFILE_PHOTOS_BUCKET)
    .upload(path, file, { contentType, upsert: true, cacheControl: '3600' });
  if (error) throw error;

  return path;
}

export async function createProfilePhotoSignedUrl(path: string | null): Promise<string | null> {
  if (!path) return null;

  const { data, error } = await getSupabase().storage
    .from(PROFILE_PHOTOS_BUCKET)
    .createSignedUrl(path, 60 * 60);
  if (error) throw error;

  return data.signedUrl;
}
