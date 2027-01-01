import type { TimetableAttachmentMeta } from '../types';
import { requireSupabase } from '../lib/supabase';
import {
  type CloudResult,
  getAuthenticatedUserId,
  mapCloudError,
} from './cloudDataService';
import {
  TIMETABLES_BUCKET,
  buildStorageObjectPath,
  isPathOwnedByUser,
  validateAttachmentFile,
} from './fileValidation';

export const SIGNED_URL_TTL_SECONDS = 3600; // 1 hour

export interface CloudAttachmentRecord {
  path: string | null;
  meta: TimetableAttachmentMeta | null;
}

export interface SignedUrlResult {
  url: string;
  expiresAtMs: number;
}

export interface UploadResult {
  path: string;
  meta: TimetableAttachmentMeta;
  warning?: string;
}

/**
 * Fetches the authenticated user's current timetable attachment pointer from `public.profiles`.
 */
export async function getCloudAttachmentRecord(): Promise<CloudResult<CloudAttachmentRecord>> {
  try {
    const userId = await getAuthenticatedUserId();
    const client = requireSupabase();

    const { data, error } = await client
      .from('profiles')
      .select('attachment_path, attachment_meta')
      .eq('id', userId)
      .maybeSingle();

    if (error) {
      const m = mapCloudError(error);
      return { error: m.message, isAuthError: m.isAuthError, isNetworkError: m.isNetworkError };
    }

    const row = data as {
      attachment_path: string | null;
      attachment_meta: TimetableAttachmentMeta | null;
    } | null;

    const path = row?.attachment_path ?? null;
    if (path && !isPathOwnedByUser(path, userId)) {
      return {
        data: { path: null, meta: null },
        error: 'Stored attachment reference failed ownership validation.',
      };
    }

    return {
      data: {
        path,
        meta: row?.attachment_meta ?? null,
      },
      error: null,
    };
  } catch (err) {
    const m = mapCloudError(err);
    return { error: m.message, isAuthError: m.isAuthError, isNetworkError: m.isNetworkError };
  }
}

/**
 * Uploads a validated timetable attachment to the private `timetables` bucket
 * under `{authenticated_user_id}/{unique_filename}` and updates `profiles`.
 * Cleans up the uploaded object if saving the database reference fails.
 */
export async function uploadTimetableFile(
  file: File,
  onProgress?: (pct: number) => void
): Promise<CloudResult<UploadResult>> {
  const validation = validateAttachmentFile(file);
  if (!validation.ok) {
    return { error: validation.error };
  }

  try {
    onProgress?.(10);
    const userId = await getAuthenticatedUserId();
    const client = requireSupabase();
    const storagePath = buildStorageObjectPath(userId, validation.sanitizedName);

    onProgress?.(30);
    const { error: uploadError } = await client.storage
      .from(TIMETABLES_BUCKET)
      .upload(storagePath, file, {
        contentType: validation.mimeType,
        upsert: false,
        cacheControl: '3600',
      });

    if (uploadError) {
      const m = mapCloudError(uploadError);
      return { error: m.message, isAuthError: m.isAuthError, isNetworkError: m.isNetworkError };
    }

    onProgress?.(75);
    const meta: TimetableAttachmentMeta = {
      name: validation.sanitizedName,
      type: validation.mimeType,
      size: file.size,
      uploadedAt: new Date().toISOString(),
    };

    const { error: dbError } = await client
      .from('profiles')
      .upsert(
        {
          id: userId,
          attachment_path: storagePath,
          attachment_meta: meta,
        },
        { onConflict: 'id' }
      );

    if (dbError) {
      // Avoid leaving an orphaned object behind when DB reference fails.
      await client.storage.from(TIMETABLES_BUCKET).remove([storagePath]);
      const m = mapCloudError(dbError);
      return { error: m.message, isAuthError: m.isAuthError, isNetworkError: m.isNetworkError };
    }

    onProgress?.(100);
    return {
      data: { path: storagePath, meta },
      error: null,
    };
  } catch (err) {
    const m = mapCloudError(err);
    return { error: m.message, isAuthError: m.isAuthError, isNetworkError: m.isNetworkError };
  }
}

/**
 * Safe 5-step replacement flow (never deletes the only valid copy early):
 *   1. Validate & upload new file to a brand-new unique path.
 *   2. Confirm upload succeeded.
 *   3. Update `profiles.{attachment_path, attachment_meta}` to point to the new file.
 *   4. Re-read & verify `profiles.attachment_path === newPath` (roll back new upload on failure).
 *   5. Delete `oldPath` ONLY after the new DB reference is verified.
 */
export async function replaceTimetableFile(
  file: File,
  oldPath: string | null,
  onProgress?: (pct: number) => void
): Promise<CloudResult<UploadResult>> {
  const validation = validateAttachmentFile(file);
  if (!validation.ok) {
    return { error: validation.error };
  }

  try {
    onProgress?.(10);
    const userId = await getAuthenticatedUserId();
    const client = requireSupabase();
    const newPath = buildStorageObjectPath(userId, validation.sanitizedName);

    onProgress?.(30);
    const { error: uploadError } = await client.storage
      .from(TIMETABLES_BUCKET)
      .upload(newPath, file, {
        contentType: validation.mimeType,
        upsert: false,
        cacheControl: '3600',
      });

    if (uploadError) {
      const m = mapCloudError(uploadError);
      return { error: m.message, isAuthError: m.isAuthError, isNetworkError: m.isNetworkError };
    }

    onProgress?.(65);
    const meta: TimetableAttachmentMeta = {
      name: validation.sanitizedName,
      type: validation.mimeType,
      size: file.size,
      uploadedAt: new Date().toISOString(),
    };

    const { error: dbError } = await client
      .from('profiles')
      .upsert(
        {
          id: userId,
          attachment_path: newPath,
          attachment_meta: meta,
        },
        { onConflict: 'id' }
      );

    if (dbError) {
      await client.storage.from(TIMETABLES_BUCKET).remove([newPath]);
      const m = mapCloudError(dbError);
      return { error: m.message, isAuthError: m.isAuthError, isNetworkError: m.isNetworkError };
    }

    // Step 4: Verify persisted DB reference before deleting the old cloud file.
    onProgress?.(82);
    const { data: verifyRow, error: verifyError } = await client
      .from('profiles')
      .select('attachment_path')
      .eq('id', userId)
      .maybeSingle();

    if (verifyError || (verifyRow as { attachment_path?: string } | null)?.attachment_path !== newPath) {
      await client.storage.from(TIMETABLES_BUCKET).remove([newPath]);
      return {
        error: 'Could not verify the new cloud attachment reference. Your previous file was kept safe.',
      };
    }

    // Step 5: Delete old cloud copy now that the new reference is safely verified.
    let warning: string | undefined;
    if (oldPath && oldPath !== newPath && isPathOwnedByUser(oldPath, userId)) {
      const { error: removeErr } = await client.storage.from(TIMETABLES_BUCKET).remove([oldPath]);
      if (removeErr) {
        warning =
          'New file uploaded safely, but removing the previous cloud copy failed. It can be cleaned up later.';
      }
    }

    onProgress?.(100);
    return {
      data: { path: newPath, meta, warning },
      error: null,
    };
  } catch (err) {
    const m = mapCloudError(err);
    return { error: m.message, isAuthError: m.isAuthError, isNetworkError: m.isNetworkError };
  }
}

/**
 * Generates a short-lived signed URL for an authorized file inside the private `timetables` bucket.
 */
export async function createSignedAttachmentUrl(
  storagePath: string,
  expiresInSeconds = SIGNED_URL_TTL_SECONDS
): Promise<CloudResult<SignedUrlResult>> {
  try {
    const userId = await getAuthenticatedUserId();
    if (!isPathOwnedByUser(storagePath, userId)) {
      return { error: 'Access denied: file does not belong to the active account.' };
    }

    const client = requireSupabase();
    const { data, error } = await client.storage
      .from(TIMETABLES_BUCKET)
      .createSignedUrl(storagePath, expiresInSeconds);

    if (error || !data?.signedUrl) {
      const m = mapCloudError(error ?? new Error('Could not generate signed URL.'));
      return { error: m.message, isAuthError: m.isAuthError, isNetworkError: m.isNetworkError };
    }

    return {
      data: {
        url: data.signedUrl,
        expiresAtMs: Date.now() + expiresInSeconds * 1000,
      },
      error: null,
    };
  } catch (err) {
    const m = mapCloudError(err);
    return { error: m.message, isAuthError: m.isAuthError, isNetworkError: m.isNetworkError };
  }
}

/**
 * Downloads the private file bytes as a Blob via the authenticated Supabase client.
 */
export async function downloadCloudAttachment(storagePath: string): Promise<CloudResult<Blob>> {
  try {
    const userId = await getAuthenticatedUserId();
    if (!isPathOwnedByUser(storagePath, userId)) {
      return { error: 'Access denied: file does not belong to the active account.' };
    }

    const client = requireSupabase();
    const { data, error } = await client.storage.from(TIMETABLES_BUCKET).download(storagePath);

    if (error || !data) {
      const m = mapCloudError(error ?? new Error('Failed to download file.'));
      return { error: m.message, isAuthError: m.isAuthError, isNetworkError: m.isNetworkError };
    }

    return { data, error: null };
  } catch (err) {
    const m = mapCloudError(err);
    return { error: m.message, isAuthError: m.isAuthError, isNetworkError: m.isNetworkError };
  }
}

/**
 * Safe deletion flow:
 *   1. Verify ownership.
 *   2. Clear database reference FIRST (so no dangling broken pointer remains).
 *   3. Delete object from Supabase Storage.
 * Returns a non-fatal warning if DB cleared cleanly but storage cleanup hit an error.
 */
export async function deleteTimetableFile(
  storagePath: string | null
): Promise<CloudResult<{ warning?: string }>> {
  try {
    const userId = await getAuthenticatedUserId();
    if (storagePath && !isPathOwnedByUser(storagePath, userId)) {
      return { error: 'Access denied: file does not belong to the active account.' };
    }

    const client = requireSupabase();
    const { error: dbError } = await client
      .from('profiles')
      .upsert(
        {
          id: userId,
          attachment_path: null,
          attachment_meta: null,
        },
        { onConflict: 'id' }
      );

    if (dbError) {
      const m = mapCloudError(dbError);
      return { error: m.message, isAuthError: m.isAuthError, isNetworkError: m.isNetworkError };
    }

    let warning: string | undefined;
    if (storagePath) {
      const { error: removeError } = await client.storage
        .from(TIMETABLES_BUCKET)
        .remove([storagePath]);
      if (removeError) {
        warning =
          'Attachment removed from your profile, but cloud storage cleanup failed. It can be cleared later.';
      }
    }

    return { data: { warning }, error: null };
  } catch (err) {
    const m = mapCloudError(err);
    return { error: m.message, isAuthError: m.isAuthError, isNetworkError: m.isNetworkError };
  }
}
