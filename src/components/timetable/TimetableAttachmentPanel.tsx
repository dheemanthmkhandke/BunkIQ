import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Cloud,
  Download,
  FileText,
  Image as ImageIcon,
  Loader2,
  Lock,
  RefreshCw,
  RotateCcw,
  Trash2,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { TimetableAttachmentMeta } from '../../types';
import type { AttachmentUploadState } from '../../hooks/useFileStorage';
import { formatBytes } from '../../services/fileValidation';

interface TimetableAttachmentPanelProps {
  previewUrl: string | null;
  previewType: string;
  meta: TimetableAttachmentMeta | null;
  source: 'none' | 'local' | 'cloud';
  isCloudMode: boolean;
  isOnline: boolean;
  uploadState: AttachmentUploadState;
  uploadProgress: number;
  error: string | null;
  warning: string | null;
  isRefreshingUrl: boolean;
  onSelectFile: (file: File) => void;
  onRemove: () => void;
  onDownload: () => void;
  onRetry: () => void;
  onRefreshUrl: () => void;
  onPreviewError: () => void;
  onClose: () => void;
}

export const TimetableAttachmentPanel: React.FC<TimetableAttachmentPanelProps> = ({
  previewUrl,
  previewType,
  meta,
  source,
  isCloudMode,
  isOnline,
  uploadState,
  uploadProgress,
  error,
  warning,
  isRefreshingUrl,
  onSelectFile,
  onRemove,
  onDownload,
  onRetry,
  onRefreshUrl,
  onPreviewError,
  onClose,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [zoom, setZoom] = useState(1);
  const [dragActive, setDragActive] = useState(false);

  const isPdf = previewType === 'application/pdf' || meta?.type === 'application/pdf';
  const isImage = previewType.startsWith('image/') || Boolean(meta?.type?.startsWith('image/'));

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) onSelectFile(file);
  };

  const renderStatusBadge = () => {
    if (!isCloudMode) {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-100 dark:bg-white/[0.08] text-slate-600 dark:text-slate-300 text-[11px] font-bold">
          <Lock className="w-3 h-3" /> Local Only
        </span>
      );
    }
    if (uploadState === 'uploading') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-teal-500/15 text-teal-700 dark:text-teal-300 text-[11px] font-bold">
          <Loader2 className="w-3 h-3 animate-spin" /> Uploading {uploadProgress}%
        </span>
      );
    }
    if (uploadState === 'pending') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[11px] font-bold">
          <Clock className="w-3 h-3" /> Pending Upload {!isOnline ? '(Offline)' : ''}
        </span>
      );
    }
    if (uploadState === 'failed') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-500/15 text-rose-700 dark:text-rose-300 text-[11px] font-bold">
          <AlertTriangle className="w-3 h-3" /> Upload Failed
        </span>
      );
    }
    if (uploadState === 'uploaded') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold">
          <CheckCircle2 className="w-3 h-3" /> Synced to Cloud
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-sky-500/12 text-sky-700 dark:text-sky-300 text-[11px] font-bold">
        <Cloud className="w-3 h-3" /> Private Bucket
      </span>
    );
  };

  return (
    <div
      className="surface-card p-5 sm:p-6 space-y-4 animate-fade-up"
      onDragOver={(e) => {
        e.preventDefault();
        setDragActive(true);
      }}
      onDragLeave={() => setDragActive(false)}
      onDrop={handleDrop}
    >
      <input
        ref={inputRef}
        type="file"
        accept=".pdf,.png,.jpg,.jpeg,.webp,.gif,image/jpeg,image/png,image/webp,image/gif,application/pdf"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onSelectFile(file);
          e.target.value = '';
        }}
        className="hidden"
      />

      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Timetable Reference
            </h3>
            {renderStatusBadge()}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
            {meta ? (
              <>
                <span className="font-semibold text-slate-700 dark:text-slate-200">{meta.name}</span>
                {' · '}
                {formatBytes(meta.size)}
                {' · '}
                {isPdf ? 'PDF' : isImage ? 'Image' : meta.type || 'File'}
                {source === 'cloud' ? ' · Signed Private URL' : source === 'local' ? ' · Offline Cache' : ''}
              </>
            ) : (
              'Private upload (PDF, PNG, JPG, WEBP, GIF · max 10 MB)'
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {previewUrl && isImage && (
            <>
              <button
                type="button"
                aria-label="Zoom out"
                onClick={() => setZoom((z) => Math.max(0.75, z - 0.25))}
                className="p-2 rounded-full bg-slate-100 dark:bg-white/[0.06] cursor-pointer"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="Zoom in"
                onClick={() => setZoom((z) => Math.min(2.5, z + 0.25))}
                className="p-2 rounded-full bg-slate-100 dark:bg-white/[0.06] cursor-pointer"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
            </>
          )}

          {isCloudMode && source === 'cloud' && (
            <button
              type="button"
              onClick={onRefreshUrl}
              disabled={isRefreshingUrl || !isOnline}
              title="Refresh signed URL"
              className="p-2 rounded-full bg-slate-100 dark:bg-white/[0.06] disabled:opacity-45 cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${isRefreshingUrl ? 'animate-spin' : ''}`} />
            </button>
          )}

          {previewUrl && (
            <button
              type="button"
              onClick={onDownload}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-white/[0.08] dark:hover:bg-white/[0.14] text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Download</span>
            </button>
          )}

          {(uploadState === 'failed' || (uploadState === 'pending' && isOnline)) && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Retry
            </button>
          )}

          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={uploadState === 'uploading'}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-slate-900 dark:bg-teal-600 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            {previewUrl ? 'Replace' : 'Upload'}
          </button>

          {previewUrl && (
            <button
              type="button"
              aria-label="Delete attachment"
              onClick={onRemove}
              disabled={uploadState === 'uploading'}
              className="p-2 rounded-full text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/15 disabled:opacity-45 cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}

          <button
            type="button"
            aria-label="Close reference panel"
            onClick={onClose}
            className="p-2 rounded-full hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
          >
            <X className="w-4 h-4 text-slate-400" />
          </button>
        </div>
      </div>

      {/* Upload Progress Bar */}
      {uploadState === 'uploading' && (
        <div className="space-y-1.5">
          <div className="h-2 rounded-full bg-slate-200 dark:bg-white/[0.08] overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-teal-500 to-emerald-500 transition-all duration-300"
              style={{ width: `${Math.max(8, uploadProgress)}%` }}
            />
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Encrypting &amp; uploading to private Supabase Storage bucket <code>timetables</code>...
          </p>
        </div>
      )}

      {/* Error / Warning Banners */}
      {error && (
        <div
          role="alert"
          className="rounded-2xl p-3 bg-rose-500/10 border border-rose-500/25 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {warning && (
        <div className="rounded-2xl p-3 bg-amber-500/10 border border-amber-500/25 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{warning}</span>
        </div>
      )}

      {/* Preview or Dropzone */}
      {previewUrl ? (
        isPdf ? (
          <div className="space-y-2">
            <iframe
              src={previewUrl}
              title="Timetable PDF Reference"
              onError={onPreviewError}
              className="w-full h-96 rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white"
            />
            <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 px-1">
              <span className="inline-flex items-center gap-1">
                <FileText className="w-3.5 h-3.5" />
                PDF preview (auto-refreshes signed URL on expiry)
              </span>
              <a
                href={previewUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="font-bold text-teal-600 dark:text-teal-400 hover:underline"
              >
                Open in new tab
              </a>
            </div>
          </div>
        ) : (
          <div className="overflow-auto max-h-96 rounded-2xl bg-slate-100 dark:bg-black/30 p-2">
            <img
              src={previewUrl}
              alt="Timetable reference"
              onError={onPreviewError}
              style={{ width: `${zoom * 100}%`, maxWidth: 'none' }}
              className="rounded-xl"
            />
          </div>
        )
      ) : (
        <div
          onClick={() => inputRef.current?.click()}
          className={`border-2 border-dashed rounded-2xl p-8 sm:p-10 text-center cursor-pointer transition-colors ${
            dragActive
              ? 'border-teal-500 bg-teal-500/8'
              : 'border-slate-200 dark:border-white/[0.12] hover:border-teal-500'
          }`}
        >
          <div className="w-12 h-12 rounded-2xl bg-amber-500/12 border border-amber-500/25 flex items-center justify-center mx-auto mb-3">
            <ImageIcon className="w-6 h-6 text-amber-500" />
          </div>
          <div className="text-sm font-bold text-slate-800 dark:text-white">
            Drag &amp; drop your timetable PDF or image here
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            or click to browse · PDF, PNG, JPG, WEBP, GIF · max 10 MB · stored privately per account
          </div>
        </div>
      )}
    </div>
  );
};
