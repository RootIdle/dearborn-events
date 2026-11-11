import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

import { supabase } from '@/lib/supabase';

const BUCKET = 'avatars';
/** Square, this many pixels a side: sharp on the largest avatar we draw, small to download. */
const SIZE = 512;

/** A random v4-style id for the file name (the storage policy expects one). */
export function fileId(): string {
  const hex = Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16));
  hex[12] = '4';
  hex[16] = ((parseInt(hex[16], 16) & 3) | 8).toString(16);
  const s = hex.join('');
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`;
}

export function bytes(base64: string): Uint8Array {
  const bin = atob(base64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Deletes this account's uploaded photos, except `keep`. */
async function clearUploads(userId: string, keep?: string) {
  const { data } = await supabase.storage.from(BUCKET).list(userId);
  const old = (data ?? []).map((f) => `${userId}/${f.name}`).filter((p) => p !== keep);
  if (old.length) await supabase.storage.from(BUCKET).remove(old);
}

/**
 * Lets the person pick a photo, squares it keeping the top of the picture (where faces are: the system's crop
 * screen was cutting heads off), shrinks it, uploads it and makes it their profile photo.
 * Returns false when they cancel. Their previous upload is deleted.
 */
export async function pickProfilePhoto(userId: string): Promise<boolean> {
  const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: false, quality: 1 });
  if (picked.canceled || !picked.assets[0]) return false;

  const { uri, width, height } = picked.assets[0];
  const side = Math.min(width, height);
  const ctx = ImageManipulator.manipulate(uri);
  // Tall photos: a little off the top at most. Wide photos: the middle.
  ctx.crop({ originX: Math.round((width - side) / 2), originY: Math.round((height - side) * 0.15), width: side, height: side });
  ctx.resize({ width: SIZE, height: SIZE });
  const image = await ctx.renderAsync();
  const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.8, base64: true });
  if (!saved.base64) throw new Error('Could not read the photo');

  const path = `${userId}/${fileId()}.jpg`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, bytes(saved.base64), { contentType: 'image/jpeg' });
  if (error) throw error;
  const url = supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
  const { error: setError } = await supabase.rpc('set_my_avatar', { p_url: url });
  if (setError) throw setError;
  await clearUploads(userId, path).catch(() => {});
  return true;
}

/** Back to initials: clears the photo and deletes the upload. */
export async function removeProfilePhoto(userId: string) {
  const { error } = await supabase.rpc('set_my_avatar', { p_url: null });
  if (error) throw error;
  await clearUploads(userId).catch(() => {});
}

/** Before an account is deleted: its photos go too (the database can't delete storage files itself). */
export async function deleteAllProfilePhotos(userId: string) {
  await clearUploads(userId).catch(() => {});
}

/** A photo for a Moment: picked from the library or taken now, shrunk to 1440 px wide. Null when cancelled. */
export async function pickMomentPhoto(source: 'library' | 'camera'): Promise<string | null> {
  const picked =
    source === 'camera'
      ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 1 })
      : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
  if (picked.canceled || !picked.assets[0]) return null;
  const { uri, width } = picked.assets[0];
  const ctx = ImageManipulator.manipulate(uri);
  if (width > 1440) ctx.resize({ width: 1440 });
  const image = await ctx.renderAsync();
  const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.8, base64: true });
  return saved.base64 ?? null;
}
