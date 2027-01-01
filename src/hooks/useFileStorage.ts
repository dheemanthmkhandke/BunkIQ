import { useCallback, useEffect, useRef, useState } from 'react';
import type { TimetableAttachmentMeta } from '../types';
import {
  deleteTimetableAttachment,
  loadTimetableAttachment,
  saveTimetableAttachment,
} from '../utils/storage';
import {
  createSignedAttachmentUrl,
  deleteTimetableFile,
  downloadCloudAttachment,
  getCloudAttachmentRecord,
  replaceTimetableFile,
  uploadTimetableFile,
} from '../services/fileService';
import {
  computeFileSignature,
  isSignedUrlExpiring,
  validateAttachmentFile,
} from '../services/fileValidation';

export type AttachmentUploadState = 'idle' | 'pending' | 'uploading' | 'uploaded' | 'failed';

export interface PendingAttachmentJob {
  userId: string;
  op: 'upload' | 'delete';
  fileName: string;
  fileType: string;
  fileSize: number;
  signature: string;
  oldCloudPath: string | null;
  status: 'pending' | 'uploading' | 'failed';
  attempts: number;
  lastError: string | null;
  queuedAt: string;
}

const PENDING_KEY_PREFIX = 'bunkiq_pending_attachment_v1__';
const IDB_NAME = 'bunkiq_attachments_db';
const IDB_STORE = 'files';
const TIMETABLE_KEY = 'timetable_reference';

function pendingKey(userId: string): string {
  return `${PENDING_KEY_PREFIX}${userId}`;
}

function readPendingJob(userId: string): PendingAttachmentJob | null {
  try {
    const raw = localStorage.getItem(pendingKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PendingAttachmentJob;
    return parsed && parsed.userId === userId ? parsed : null;
  } catch {
    return null;
  }
}

function writePendingJob(job: PendingAttachmentJob): void {
  try {
    localStorage.setItem(pendingKey(job.userId), JSON.stringify(job));
  } catch {
    // ignore quota issues
  }
}

function clearPendingJob(userId: string): void {
  try {
    localStorage.removeItem(pendingKey(userId));
  } catch {
    // ignore
  }
}

/**
 * Reads the preserved IndexedDB attachment record `{ buffer, type, name, size }`
 * as a `File` object so offline-queued uploads can flush automatically once online.
 */
async function readLocalAttachmentAsFile(): Promise<File | null> {
  if (typeof indexedDB === 'undefined') return null;
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onsuccess = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.close();
          resolve(null);
          return;
        }
        try {
          const tx = db.transaction(IDB_STORE, 'readonly');
          const getReq = tx.objectStore(IDB_STORE).get(TIMETABLE_KEY);
          getReq.onsuccess = () => {
            const val = getReq.result as
              | { buffer?: ArrayBuffer; type?: string; name?: string; size?: number }
              | undefined;
            db.close();
            if (!val?.buffer || !val.name || !val.type) return resolve(null);
            resolve(new File([val.buffer], val.name, { type: val.type }));
          };
          getReq.onerror = () => {
            db.close();
            resolve(null);
          };
        } catch {
          db.close();
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export interface UseFileStorageOptions {
  userId: string | null;
  isCloudMode: boolean;
  initialMeta: TimetableAttachmentMeta | null;
  onMetaChange: (meta: TimetableAttachmentMeta | null) => void;
}

export function useFileStorage({
  userId,
  isCloudMode,
  initialMeta,
  onMetaChange,
}: UseFileStorageOptions) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewType, setPreviewType] = useState<string>(initialMeta?.type || '');
  const [meta, setMeta] = useState<TimetableAttachmentMeta | null>(initialMeta);
  const [cloudPath, setCloudPath] = useState<string | null>(null);
  const [signedUrlExpiresAt, setSignedUrlExpiresAt] = useState<number | null>(null);
  const [source, setSource] = useState<'none' | 'local' | 'cloud'>('none');

  const [uploadState, setUploadState] = useState<AttachmentUploadState>('idle');
  const [uploadProgress, setUploadProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [isRefreshingUrl, setIsRefreshingUrl] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' && navigator.onLine === false ? false : true
  );

  const objectUrlRef = useRef<string | null>(null);
  const flushingRef = useRef(false);
  const lastUploadedSigRef = useRef<string | null>(null);
  const retriedPreviewUrlRef = useRef<string | null>(null);
  const onMetaChangeRef = useRef(onMetaChange);
  onMetaChangeRef.current = onMetaChange;

  const setBlobPreviewUrl = useCallback((url: string | null) => {
    if (objectUrlRef.current && objectUrlRef.current.startsWith('blob:')) {
      URL.revokeObjectURL(objectUrlRef.current);
    }
    objectUrlRef.current = url;
    setPreviewUrl(url);
  }, []);

  useEffect(() => {
    return () => {
      if (objectUrlRef.current && objectUrlRef.current.startsWith('blob:')) {
        URL.revokeObjectURL(objectUrlRef.current);
      }
    };
  }, []);

  const refreshSignedUrl = useCallback(
    async (explicitPath?: string | null) => {
      const targetPath = explicitPath ?? cloudPath;
      if (!isCloudMode || !userId || !targetPath) return null;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;

      setIsRefreshingUrl(true);
      const res = await createSignedAttachmentUrl(targetPath);
      setIsRefreshingUrl(false);

      if (res.error || !res.data) {
        setError(res.error ?? 'Could not refresh secure download URL.');
        return null;
      }

      if (objectUrlRef.current && objectUrlRef.current.startsWith('blob:')) {
        URL.revokeObjectURL(objectUrlRef.current);
      }
      objectUrlRef.current = null;
      setPreviewUrl(res.data.url);
      setSignedUrlExpiresAt(res.data.expiresAtMs);
      setSource('cloud');
      setError(null);
      return res.data.url;
    },
    [isCloudMode, userId, cloudPath]
  );

  const flushPendingJob = useCallback(async () => {
    if (!isCloudMode || !userId || flushingRef.current) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setIsOnline(false);
      return;
    }

    const job = readPendingJob(userId);
    if (!job) return;

    flushingRef.current = true;
    try {
      if (job.op === 'delete') {
        setUploadState('uploading');
        const delRes = await deleteTimetableFile(job.oldCloudPath);
        if (delRes.error) {
          writePendingJob({
            ...job,
            status: 'failed',
            attempts: job.attempts + 1,
            lastError: delRes.error,
          });
          setUploadState('failed');
          setError(delRes.error);
          return;
        }
        clearPendingJob(userId);
        lastUploadedSigRef.current = null;
        setCloudPath(null);
        setSignedUrlExpiresAt(null);
        setMeta(null);
        setBlobPreviewUrl(null);
        setSource('none');
        setUploadState('idle');
        setWarning(delRes.data?.warning ?? null);
        onMetaChangeRef.current(null);
        return;
      }

      // Duplicate prevention: skip re-uploading identical file signature already synced to cloud.
      if (lastUploadedSigRef.current === job.signature && cloudPath) {
        clearPendingJob(userId);
        setUploadState('uploaded');
        setUploadProgress(100);
        return;
      }

      const file = await readLocalAttachmentAsFile();
      if (!file) {
        clearPendingJob(userId);
        setUploadState('failed');
        setError('Pending local file could not be read from IndexedDB. Please re-upload it.');
        return;
      }

      setUploadState('uploading');
      setUploadProgress(5);
      setError(null);
      writePendingJob({ ...job, status: 'uploading' });

      const res = job.oldCloudPath
        ? await replaceTimetableFile(file, job.oldCloudPath, setUploadProgress)
        : await uploadTimetableFile(file, setUploadProgress);

      if (res.error || !res.data) {
        writePendingJob({
          ...job,
          status: 'failed',
          attempts: job.attempts + 1,
          lastError: res.error ?? 'Upload failed.',
        });
        setUploadState('failed');
        setError(res.error ?? 'Upload failed.');
        return;
      }

      clearPendingJob(userId);
      lastUploadedSigRef.current = job.signature;
      setCloudPath(res.data.path);
      setMeta(res.data.meta);
      setPreviewType(res.data.meta.type);
      setUploadState('uploaded');
      setUploadProgress(100);
      setWarning(res.data.warning ?? null);
      onMetaChangeRef.current(res.data.meta);
      await refreshSignedUrl(res.data.path);
    } finally {
      flushingRef.current = false;
    }
  }, [isCloudMode, userId, cloudPath, refreshSignedUrl, setBlobPreviewUrl]);

  // Initial load: reset cloud state cleanly on account switch, hydrate local IndexedDB immediately
  // (offline-first), then sync cloud metadata/signed URL.
  useEffect(() => {
    let cancelled = false;
    setCloudPath(null);
    setSignedUrlExpiresAt(null);
    setError(null);
    setWarning(null);
    lastUploadedSigRef.current = null;
    retriedPreviewUrlRef.current = null;

    const hydrate = async () => {
      const localAtt = await loadTimetableAttachment();
      if (!cancelled && localAtt) {
        setBlobPreviewUrl(localAtt.url);
        setPreviewType(localAtt.type);
        setSource('local');
        setMeta((prev) =>
          prev ?? {
            name: localAtt.name,
            type: localAtt.type,
            size: localAtt.size,
            uploadedAt: new Date().toISOString(),
          }
        );
      }

      if (!isCloudMode || !userId) {
        if (!cancelled) setUploadState('idle');
        return;
      }

      const pending = readPendingJob(userId);
      if (pending && !cancelled) {
        setUploadState(pending.status === 'failed' ? 'failed' : 'pending');
        if (pending.lastError) setError(pending.lastError);
      }

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        if (!cancelled) setIsOnline(false);
        return;
      }

      const cloudRec = await getCloudAttachmentRecord();
      if (cancelled) return;

      if (cloudRec.error) {
        setError(cloudRec.error);
        return;
      }

      const remotePath = cloudRec.data?.path ?? null;
      const remoteMeta = cloudRec.data?.meta ?? null;

      if (remotePath && remoteMeta) {
        setCloudPath(remotePath);
        setMeta(remoteMeta);
        setPreviewType(remoteMeta.type);
        lastUploadedSigRef.current = computeFileSignature(
          remoteMeta.name,
          remoteMeta.size,
          remoteMeta.type
        );
        onMetaChangeRef.current(remoteMeta);
        if (!pending) {
          setUploadState('uploaded');
          setUploadProgress(100);
          await refreshSignedUrl(remotePath);
        }
      }

      if (pending) {
        await flushPendingJob();
      }
    };

    void hydrate();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isCloudMode, userId]);

  // Network listeners: flush pending offline upload automatically when connectivity returns
  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      if (isCloudMode && userId) {
        void flushPendingJob();
      }
    };
    const onOffline = () => {
      setIsOnline(false);
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [isCloudMode, userId, flushPendingJob]);

  const uploadOrReplaceFile = useCallback(
    async (file: File) => {
      setError(null);
      setWarning(null);

      const validation = validateAttachmentFile(file);
      if (!validation.ok) {
        setError(validation.error);
        setUploadState('failed');
        return { ok: false, error: validation.error };
      }

      // Always save to local IndexedDB FIRST so the file is immediately previewable offline
      // and preserves existing `bunkiq_attachments_db` behavior.
      try {
        await saveTimetableAttachment(file);
      } catch {
        const msg = 'Could not save reference file locally.';
        setError(msg);
        setUploadState('failed');
        return { ok: false, error: msg };
      }

      const localMeta: TimetableAttachmentMeta = {
        name: validation.sanitizedName,
        type: validation.mimeType,
        size: file.size,
        uploadedAt: new Date().toISOString(),
      };
      const localUrl = URL.createObjectURL(file);
      setBlobPreviewUrl(localUrl);
      setPreviewType(validation.mimeType);
      setMeta(localMeta);
      setSource('local');
      onMetaChangeRef.current(localMeta);

      if (!isCloudMode || !userId) {
        setUploadState('idle');
        return { ok: true, error: null };
      }

      const signature = computeFileSignature(validation.sanitizedName, file.size, validation.mimeType);

      // Duplicate prevention when exact same file is already synced to cloud
      if (lastUploadedSigRef.current === signature && cloudPath) {
        setUploadState('uploaded');
        setUploadProgress(100);
        return { ok: true, error: null };
      }

      // Offline: persist pending upload metadata tied to this authenticated user
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setIsOnline(false);
        writePendingJob({
          userId,
          op: 'upload',
          fileName: validation.sanitizedName,
          fileType: validation.mimeType,
          fileSize: file.size,
          signature,
          oldCloudPath: cloudPath,
          status: 'pending',
          attempts: 0,
          lastError: null,
          queuedAt: new Date().toISOString(),
        });
        setUploadState('pending');
        setUploadProgress(0);
        return { ok: true, error: null };
      }

      setUploadState('uploading');
      setUploadProgress(5);
      const res = cloudPath
        ? await replaceTimetableFile(file, cloudPath, setUploadProgress)
        : await uploadTimetableFile(file, setUploadProgress);

      if (res.error || !res.data) {
        writePendingJob({
          userId,
          op: 'upload',
          fileName: validation.sanitizedName,
          fileType: validation.mimeType,
          fileSize: file.size,
          signature,
          oldCloudPath: cloudPath,
          status: 'failed',
          attempts: 1,
          lastError: res.error ?? 'Cloud upload failed.',
          queuedAt: new Date().toISOString(),
        });
        setUploadState('failed');
        setError(res.error ?? 'Cloud upload failed.');
        return { ok: false, error: res.error ?? 'Cloud upload failed.' };
      }

      clearPendingJob(userId);
      lastUploadedSigRef.current = signature;
      setCloudPath(res.data.path);
      setMeta(res.data.meta);
      setUploadState('uploaded');
      setUploadProgress(100);
      setWarning(res.data.warning ?? null);
      onMetaChangeRef.current(res.data.meta);
      await refreshSignedUrl(res.data.path);
      return { ok: true, error: null };
    },
    [isCloudMode, userId, cloudPath, refreshSignedUrl, setBlobPreviewUrl]
  );

  const removeFile = useCallback(async () => {
    setError(null);
    setWarning(null);
    await deleteTimetableAttachment();
    setBlobPreviewUrl(null);
    setPreviewType('');
    setMeta(null);
    setSource('none');
    onMetaChangeRef.current(null);

    if (!isCloudMode || !userId) {
      setUploadState('idle');
      return { ok: true, error: null };
    }

    if (!cloudPath) {
      clearPendingJob(userId);
      lastUploadedSigRef.current = null;
      setUploadState('idle');
      return { ok: true, error: null };
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setIsOnline(false);
      writePendingJob({
        userId,
        op: 'delete',
        fileName: meta?.name || 'timetable_reference',
        fileType: meta?.type || '',
        fileSize: meta?.size || 0,
        signature: 'delete',
        oldCloudPath: cloudPath,
        status: 'pending',
        attempts: 0,
        lastError: null,
        queuedAt: new Date().toISOString(),
      });
      setUploadState('pending');
      return { ok: true, error: null };
    }

    const res = await deleteTimetableFile(cloudPath);
    if (res.error) {
      writePendingJob({
        userId,
        op: 'delete',
        fileName: meta?.name || 'timetable_reference',
        fileType: meta?.type || '',
        fileSize: meta?.size || 0,
        signature: 'delete',
        oldCloudPath: cloudPath,
        status: 'failed',
        attempts: 1,
        lastError: res.error,
        queuedAt: new Date().toISOString(),
      });
      setUploadState('failed');
      setError(res.error);
      return { ok: false, error: res.error };
    }

    clearPendingJob(userId);
    lastUploadedSigRef.current = null;
    setCloudPath(null);
    setSignedUrlExpiresAt(null);
    setUploadState('idle');
    setUploadProgress(0);
    setWarning(res.data?.warning ?? null);
    return { ok: true, error: null };
  }, [isCloudMode, userId, cloudPath, meta, setBlobPreviewUrl]);

  const downloadFile = useCallback(async () => {
    const filename = meta?.name || 'timetable_reference';

    if (isCloudMode && cloudPath && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
      const res = await downloadCloudAttachment(cloudPath);
      if (!res.error && res.data) {
        const blobUrl = URL.createObjectURL(res.data);
        const a = document.createElement('a');
        a.href = blobUrl;
        a.download = filename;
        a.click();
        setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
        return { ok: true, error: null };
      }
    }

    if (previewUrl) {
      const a = document.createElement('a');
      a.href = previewUrl;
      a.download = filename;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.click();
      return { ok: true, error: null };
    }

    return { ok: false, error: 'No attachment available to download.' };
  }, [isCloudMode, cloudPath, meta, previewUrl]);

  const retryUpload = useCallback(async () => {
    await flushPendingJob();
  }, [flushPendingJob]);

  const handlePreviewLoadError = useCallback(async () => {
    if (source === 'cloud' && cloudPath && previewUrl && retriedPreviewUrlRef.current !== previewUrl) {
      retriedPreviewUrlRef.current = previewUrl;
      await refreshSignedUrl(cloudPath);
    } else if (source === 'cloud' && cloudPath && isSignedUrlExpiring(signedUrlExpiresAt, 120_000)) {
      await refreshSignedUrl(cloudPath);
    }
  }, [source, cloudPath, previewUrl, signedUrlExpiresAt, refreshSignedUrl]);

  return {
    previewUrl,
    previewType,
    meta,
    cloudPath,
    signedUrlExpiresAt,
    source,
    uploadState,
    uploadProgress,
    error,
    warning,
    isOnline,
    isRefreshingUrl,
    uploadOrReplaceFile,
    removeFile,
    downloadFile,
    retryUpload,
    refreshSignedUrl,
    handlePreviewLoadError,
  };
}
