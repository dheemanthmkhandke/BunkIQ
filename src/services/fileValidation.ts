/**
 * Pure validation, sanitization, and ownership helpers for BunkIQ cloud attachments.
 * Matches the live Supabase private bucket `timetables` configuration:
 *   - public: false
 *   - file_size_limit: 10485760 (10 MB)
 *   - allowed_mime_types: ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf']
 */

export const TIMETABLES_BUCKET = 'timetables';
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024; // 10 MB

export const ALLOWED_ATTACHMENT_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'application/pdf',
] as const;

export type AllowedAttachmentMime = (typeof ALLOWED_ATTACHMENT_MIME_TYPES)[number];

export const ALLOWED_MIME_EXTENSIONS: Record<AllowedAttachmentMime, string[]> = {
  'image/jpeg': ['jpg', 'jpeg'],
  'image/png': ['png'],
  'image/webp': ['webp'],
  'image/gif': ['gif'],
  'application/pdf': ['pdf'],
};

export interface FileValidationInput {
  name: string;
  size: number;
  type: string;
}

export type FileValidationResult =
  | { ok: true; mimeType: AllowedAttachmentMime; extension: string; sanitizedName: string }
  | { ok: false; error: string };

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function getFileExtension(name: string): string {
  const base = name.split(/[\\/]/).pop() || '';
  const dot = base.lastIndexOf('.');
  if (dot <= 0 || dot === base.length - 1) return '';
  return base.slice(dot + 1).toLowerCase();
}

export function sanitizeAttachmentFilename(name: string): string {
  const rawBase = name.split(/[\\/]/).pop() || 'timetable';
  const ext = getFileExtension(rawBase);
  const stem = ext ? rawBase.slice(0, rawBase.length - ext.length - 1) : rawBase;
  const cleanedStem = stem
    .replace(/\.\.+/g, '_')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
  const safeStem = cleanedStem || 'timetable';
  return ext ? `${safeStem}.${ext}` : safeStem;
}

export function validateAttachmentFile(file: FileValidationInput): FileValidationResult {
  if (!file || typeof file.name !== 'string') {
    return { ok: false, error: 'Invalid file selected.' };
  }
  if (file.size <= 0) {
    return { ok: false, error: 'The selected file is empty.' };
  }
  if (file.size > MAX_ATTACHMENT_BYTES) {
    return {
      ok: false,
      error: `File is too large (${formatBytes(file.size)}). Maximum allowed size is 10 MB.`,
    };
  }

  const mime = (file.type || '').trim().toLowerCase() as AllowedAttachmentMime;
  if (!ALLOWED_ATTACHMENT_MIME_TYPES.includes(mime)) {
    return {
      ok: false,
      error: `Unsupported file type (${file.type || 'unknown'}). Allowed: PDF, PNG, JPG, JPEG, WEBP, GIF.`,
    };
  }

  const ext = getFileExtension(file.name);
  const allowedExts = ALLOWED_MIME_EXTENSIONS[mime];
  if (!ext || !allowedExts.includes(ext)) {
    return {
      ok: false,
      error: `File extension ".${ext || 'none'}" does not match type ${mime}. Allowed: ${allowedExts
        .map((e) => `.${e}`)
        .join(', ')}.`,
    };
  }

  return {
    ok: true,
    mimeType: mime,
    extension: ext,
    sanitizedName: sanitizeAttachmentFilename(file.name),
  };
}

/**
 * Generates an immutable, user-scoped storage path: `{userId}/{uniquePrefix}_{sanitizedName}`.
 * Never trusts client-supplied folder prefixes or traversal segments.
 */
export function buildStorageObjectPath(
  userId: string,
  originalFilename: string,
  uniqueToken?: string
): string {
  const safeUser = userId.trim();
  if (!safeUser || safeUser.includes('/') || safeUser.includes('\\') || safeUser.includes('..')) {
    throw new Error('Invalid authenticated user identifier for storage path.');
  }
  const safeFile = sanitizeAttachmentFilename(originalFilename);
  const token =
    uniqueToken ||
    `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  const path = `${safeUser}/${token}_${safeFile}`;
  if (!isPathOwnedByUser(path, safeUser)) {
    throw new Error('Constructed storage path failed ownership safety check.');
  }
  return path;
}

/**
 * Strict ownership & path-traversal check matching Supabase Storage RLS policy:
 * `(storage.foldername(name))[1] = auth.uid()::text`
 */
export function isPathOwnedByUser(storagePath: string | null | undefined, userId: string): boolean {
  if (!storagePath || !userId) return false;
  if (storagePath.includes('\\') || storagePath.includes('\0') || storagePath.includes('..')) {
    return false;
  }
  if (storagePath.startsWith('/')) return false;
  const parts = storagePath.split('/');
  if (parts.length !== 2) return false;
  return parts[0] === userId && parts[1].trim().length > 0;
}

export function computeFileSignature(name: string, size: number, type: string): string {
  return `${name.trim().toLowerCase()}|${size}|${type.trim().toLowerCase()}`;
}

export function isSignedUrlExpiring(expiresAtMs: number | null, bufferMs = 60_000): boolean {
  if (!expiresAtMs) return true;
  return Date.now() + bufferMs >= expiresAtMs;
}
