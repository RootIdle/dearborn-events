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

export type PickedPhoto = { uri: string; width: number; height: number };
/** The square the person framed in the circle, in the photo's own pixels. */
export type Crop = { x: number; y: number; size: number };

/** Lets the person pick a photo; they frame it next (components/photo-cropper.tsx). Null when they cancel. */
export async function pickPhoto(): Promise<PickedPhoto | null> {
  const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: false, quality: 1 });
  if (picked.canceled || !picked.assets[0]) return null;
  const { uri, width, height } = picked.assets[0];
  return { uri, width, height };
}

/**
 * Cuts out exactly the square they framed in the circle, shrinks it, uploads it and makes it their profile photo.
 * Their previous upload is deleted.
 */
export async function uploadProfilePhoto(userId: string, photo: PickedPhoto, crop: Crop): Promise<void> {
  const size = Math.max(1, Math.min(Math.round(crop.size), photo.width, photo.height));
  const x = Math.min(Math.max(0, Math.round(crop.x)), photo.width - size);
  const y = Math.min(Math.max(0, Math.round(crop.y)), photo.height - size);
  const ctx = ImageManipulator.manipulate(photo.uri);
  ctx.crop({ originX: x, originY: y, width: size, height: size });
  ctx.resize({ width: SIZE, height: SIZE });
  const image = await ctx.renderAsync();
  const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.85, base64: true });
  if (!saved.base64) throw new Error('Could not read the photo');

  const path = `${userId}/${fileId()}.jpg`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, bytes(saved.base64), { contentType: 'image/jpeg' });
  if (error) throw error;
  const url = supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
  const { error: setError } = await supabase.rpc('set_my_avatar', { p_url: url });
  if (setError) throw setError;
  await clearUploads(userId, path).catch(() => {});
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
