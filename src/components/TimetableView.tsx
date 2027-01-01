import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ClipboardPaste,
  Copy,
  Download,
  Edit3,
  FileSpreadsheet,
  Image as ImageIcon,
  Plus,
  Trash2,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  AppData,
  ClassType,
  Subject,
  TimetableAttachmentMeta,
  TimetableSlot,
} from '../types';
import {
  DAY_NAMES,
  DAY_SHORT,
  SUBJECT_COLORS,
  WEEK_ORDER,
  formatDuration,
  formatTime12,
  genId,
  minutesBetween,
  timeToMinutes,
} from '../utils/attendance';
import {
  ParsedImportResult,
  downloadTimetableTemplateCSV,
  parsePastedText,
  parseTimetableFile,
} from '../utils/timetableImport';
import {
  deleteTimetableAttachment,
  loadTimetableAttachment,
  saveTimetableAttachment,
} from '../utils/storage';

interface TimetableViewProps {
  data: AppData;
  onAddSubject: (subject: Subject) => void;
  onAddSlots: (slots: TimetableSlot[]) => void;
  onUpdateSlot: (slot: TimetableSlot) => void;
  onDeleteSlot: (slotId: string) => void;
  onImportTimetable: (subjects: Subject[], slots: TimetableSlot[], mode: 'merge' | 'replace') => void;
  onSetAttachmentMeta: (meta: TimetableAttachmentMeta | null) => void;
}

export const TimetableView: React.FC<TimetableViewProps> = ({
  data,
  onAddSubject,
  onAddSlots,
  onUpdateSlot,
  onDeleteSlot,
  onImportTimetable,
  onSetAttachmentMeta,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);

  const [activeDayFilter, setActiveDayFilter] = useState<number | 'all'>('all');
  const [importMenuOpen, setImportMenuOpen] = useState(false);
  const [importPanel, setImportPanel] = useState<'none' | 'file' | 'paste' | 'photo'>('none');
  const [pasteText, setPasteText] = useState('');
  const [importPreview, setImportPreview] = useState<ParsedImportResult | null>(null);
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const [importError, setImportError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [attachmentUrl, setAttachmentUrl] = useState<string | null>(null);
  const [attachmentType, setAttachmentType] = useState<string>('');
  const [attachmentZoom, setAttachmentZoom] = useState(1);

  const [showSlotModal, setShowSlotModal] = useState(false);
  const [editingSlotId, setEditingSlotId] = useState<string | null>(null);
  const [createInlineSubject, setCreateInlineSubject] = useState(false);
  const [slotForm, setSlotForm] = useState({
    subjectId: '',
    newSubjectName: '',
    newSubjectCode: '',
    newSubjectColor: SUBJECT_COLORS[0],
    days: [1] as number[],
    startTime: '09:00',
    endTime: '10:00',
    room: '',
    faculty: '',
    type: 'lecture' as ClassType,
  });

  useEffect(() => {
    let activeUrl: string | null = null;
    loadTimetableAttachment().then((att) => {
      if (att) {
        activeUrl = att.url;
        setAttachmentUrl(att.url);
        setAttachmentType(att.type);
      }
    });
    return () => {
      if (activeUrl) URL.revokeObjectURL(activeUrl);
    };
  }, []);

  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2800);
  };

  const subjectMap = useMemo(
    () => new Map(data.subjects.map((s) => [s.id, s])),
    [data.subjects]
  );

  const totalWeeklyHours = useMemo(() => {
    const mins = data.timetable.reduce((acc, s) => acc + minutesBetween(s.startTime, s.endTime), 0);
    return formatDuration(mins);
  }, [data.timetable]);

  const handleFileUpload = async (file: File) => {
    setImportError(null);
    setImportPreview(null);
    try {
      const result = await parseTimetableFile(file, data.subjects);
      if (result.slots.length === 0) {
        setImportError(result.warnings[0] || 'No valid timetable rows detected.');
        return;
      }
      setImportPreview(result);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Failed to read file.');
    }
  };

  const handlePasteParse = () => {
    setImportError(null);
    const result = parsePastedText(pasteText, data.subjects);
    if (result.slots.length === 0) {
      setImportError(result.warnings[0] || 'Format: Day, Subject, Start, End');
      return;
    }
    setImportPreview(result);
  };

  const confirmImport = () => {
    if (!importPreview) return;
    onImportTimetable(importPreview.subjects, importPreview.slots, importMode);
    flash(`Imported ${importPreview.slots.length} classes`);
    setImportPreview(null);
    setPasteText('');
    setImportPanel('none');
  };

  const handleReferenceUpload = async (file: File) => {
    try {
      await saveTimetableAttachment(file);
      if (attachmentUrl) URL.revokeObjectURL(attachmentUrl);
      const url = URL.createObjectURL(file);
      setAttachmentUrl(url);
      setAttachmentType(file.type);
      setAttachmentZoom(1);
      onSetAttachmentMeta({
        name: file.name,
        type: file.type,
        size: file.size,
        uploadedAt: new Date().toISOString(),
      });
      setImportPanel('photo');
      flash('Reference saved offline');
    } catch {
      setImportError('Could not save reference file.');
    }
  };

  const handleRemoveReference = async () => {
    await deleteTimetableAttachment();
    if (attachmentUrl) URL.revokeObjectURL(attachmentUrl);
    setAttachmentUrl(null);
    setAttachmentType('');
    onSetAttachmentMeta(null);
    flash('Reference removed');
  };

  const openAddModal = (defaultDay?: number) => {
    setEditingSlotId(null);
    setCreateInlineSubject(data.subjects.length === 0);
    setSlotForm({
      subjectId: data.subjects[0]?.id || '',
      newSubjectName: '',
      newSubjectCode: '',
      newSubjectColor: SUBJECT_COLORS[data.subjects.length % SUBJECT_COLORS.length],
      days: [defaultDay !== undefined ? defaultDay : new Date().getDay() || 1],
      startTime: '09:00',
      endTime: '10:00',
      room: '',
      faculty: '',
      type: 'lecture',
    });
    setShowSlotModal(true);
  };

  const openEditModal = (slot: TimetableSlot) => {
    setEditingSlotId(slot.id);
    setCreateInlineSubject(false);
    setSlotForm({
      subjectId: slot.subjectId,
      newSubjectName: '',
      newSubjectCode: '',
      newSubjectColor: subjectMap.get(slot.subjectId)?.color || SUBJECT_COLORS[0],
      days: [slot.dayOfWeek],
      startTime: slot.startTime,
      endTime: slot.endTime,
      room: slot.room || '',
      faculty: slot.faculty || '',
      type: slot.type,
    });
    setShowSlotModal(true);
  };

  const toggleDaySelection = (d: number) => {
    setSlotForm((prev) => {
      if (editingSlotId) return { ...prev, days: [d] };
      const exists = prev.days.includes(d);
      if (exists && prev.days.length === 1) return prev;
      return {
        ...prev,
        days: exists ? prev.days.filter((x) => x !== d) : [...prev.days, d],
      };
    });
  };

  const handleSlotSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!slotForm.startTime || !slotForm.endTime || slotForm.startTime >= slotForm.endTime) {
      flash('End time must be after start time.');
      return;
    }

    let finalSubjectId = slotForm.subjectId;
    if (createInlineSubject || !finalSubjectId) {
      if (!slotForm.newSubjectName.trim()) return;
      const newSub: Subject = {
        id: genId('sub'),
        name: slotForm.newSubjectName.trim(),
        code: slotForm.newSubjectCode.trim().toUpperCase(),
        color: slotForm.newSubjectColor,
        room: slotForm.room.trim() || undefined,
        faculty: slotForm.faculty.trim() || undefined,
      };
      onAddSubject(newSub);
      finalSubjectId = newSub.id;
    }

    if (editingSlotId) {
      onUpdateSlot({
        id: editingSlotId,
        subjectId: finalSubjectId,
        dayOfWeek: slotForm.days[0],
        startTime: slotForm.startTime,
        endTime: slotForm.endTime,
        room: slotForm.room.trim() || undefined,
        faculty: slotForm.faculty.trim() || undefined,
        type: slotForm.type,
      });
      flash('Class updated');
    } else {
      const newSlots: TimetableSlot[] = slotForm.days.map((d) => ({
        id: genId('slot'),
        subjectId: finalSubjectId,
        dayOfWeek: d,
        startTime: slotForm.startTime,
        endTime: slotForm.endTime,
        room: slotForm.room.trim() || undefined,
        faculty: slotForm.faculty.trim() || undefined,
        type: slotForm.type,
      }));
      onAddSlots(newSlots);
      flash(`Added to ${newSlots.length} ${newSlots.length === 1 ? 'day' : 'days'}`);
    }
    setShowSlotModal(false);
  };

  const duplicateToNextDay = (slot: TimetableSlot) => {
    const nextDay = (slot.dayOfWeek + 1) % 7;
    onAddSlots([{ ...slot, id: genId('slot'), dayOfWeek: nextDay }]);
    flash(`Copied to ${DAY_SHORT[nextDay]}`);
  };

  const visibleDays = activeDayFilter === 'all' ? WEEK_ORDER : [activeDayFilter];

  return (
    <div className="space-y-6 animate-fade-up">
      {toast && (
        <div className="fixed bottom-24 md:bottom-6 right-4 md:right-6 z-50 flex items-center gap-2 px-4 py-2.5 rounded-full bg-slate-900 dark:bg-teal-600 text-white text-xs font-bold shadow-lg animate-fade-up">
          <CheckCircle2 className="w-4 h-4 text-teal-300 dark:text-white" />
          {toast}
        </div>
      )}

      {/* Clean Header + Compact Action Buttons (Type Scale + 8pt) */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div className="space-y-1">
          <p className="type-overline text-teal-600 dark:text-teal-400">
            Weekly Plan
          </p>
          <h1 className="type-h1 text-slate-900 dark:text-white">
            Timetable
          </h1>
          <p className="type-body text-slate-500 dark:text-slate-400 tabular-nums">
            {data.timetable.length} classes · {totalWeeklyHours} per week
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          {/* Compact Import Dropdown */}
          <div className="relative">
            <button
              onClick={() => setImportMenuOpen((v) => !v)}
              className="inline-flex items-center gap-2 h-10 px-4 rounded-full glass-well text-slate-700 dark:text-slate-200 hover:border-teal-400 type-label cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              Import
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
            </button>

            {importMenuOpen && (
              <>
                <div className="fixed inset-0 z-10" onClick={() => setImportMenuOpen(false)} />
                <div className="absolute right-0 mt-2 w-60 z-20 rounded-2xl glass-modal p-2 type-label animate-fade-up">
                  <button
                    onClick={() => {
                      setImportPanel('file');
                      setImportMenuOpen(false);
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl hover:bg-slate-100 dark:hover:bg-white/[0.06] text-left cursor-pointer"
                  >
                    <FileSpreadsheet className="w-4 h-4 text-teal-600" />
                    <div>
                      <div className="font-bold text-slate-900 dark:text-white">Excel / CSV / JSON</div>
                      <div className="text-[11px] text-slate-400 font-normal">Auto-import schedule</div>
                    </div>
                  </button>
                  <button
                    onClick={() => {
                      setImportPanel('paste');
                      setImportMenuOpen(false);
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl hover:bg-slate-100 dark:hover:bg-white/[0.06] text-left cursor-pointer"
                  >
                    <ClipboardPaste className="w-4 h-4 text-indigo-500" />
                    <div>
                      <div className="font-bold text-slate-900 dark:text-white">Paste Text</div>
                      <div className="text-[11px] text-slate-400 font-normal">From Sheets or Excel</div>
                    </div>
                  </button>
                  <button
                    onClick={() => {
                      setImportPanel('photo');
                      setImportMenuOpen(false);
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl hover:bg-slate-100 dark:hover:bg-white/[0.06] text-left cursor-pointer"
                  >
                    <ImageIcon className="w-4 h-4 text-amber-500" />
                    <div>
                      <div className="font-bold text-slate-900 dark:text-white">
                        {attachmentUrl ? 'View Photo / PDF' : 'Pin Photo / PDF'}
                      </div>
                      <div className="text-[11px] text-slate-400 font-normal">Keep reference handy</div>
                    </div>
                  </button>
                </div>
              </>
            )}
          </div>

          <button
            onClick={() => openAddModal()}
            className="inline-flex items-center gap-2 h-10 px-5 rounded-full bg-slate-900 dark:bg-teal-600 hover:opacity-90 text-white type-label font-bold shadow-[0_8px_20px_-8px_rgba(15,23,42,0.45)] transition-opacity cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add Class
          </button>
        </div>
      </div>

      {/* Expandable Import Panels */}
      {importPanel === 'file' && (
        <div className="surface-card p-6 space-y-4 animate-fade-up">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Upload Timetable File
              </h3>
              <p className="text-xs text-slate-500">Excel (.xlsx), CSV, TSV, or JSON</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={downloadTimetableTemplateCSV}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-slate-100 dark:bg-white/[0.06] text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> Template
              </button>
              <button
                onClick={() => setImportPanel('none')}
                className="p-1.5 rounded-full hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
              >
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv,.tsv,.json"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleFileUpload(file);
              e.target.value = '';
            }}
            className="hidden"
          />

          <div
            onClick={() => fileInputRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const file = e.dataTransfer.files?.[0];
              if (file) handleFileUpload(file);
            }}
            className="border-2 border-dashed border-slate-200 dark:border-white/[0.12] hover:border-teal-500 rounded-2xl p-9 text-center cursor-pointer transition-colors"
          >
            <Upload className="w-7 h-7 text-teal-600 mx-auto mb-2" />
            <div className="text-sm font-bold text-slate-800 dark:text-white">
              Drop file here or click to browse
            </div>
            <div className="text-xs text-slate-400 mt-1">
              Day, Subject, Start Time, End Time, Room, Type
            </div>
          </div>

          {importError && (
            <div className="flex items-center gap-2 text-xs text-rose-600 dark:text-rose-400 font-medium">
              <AlertCircle className="w-4 h-4 shrink-0" /> {importError}
            </div>
          )}
        </div>
      )}

      {importPanel === 'paste' && (
        <div className="surface-card p-6 space-y-3 animate-fade-up">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Paste Timetable Rows
              </h3>
              <p className="text-xs text-slate-500">
                Example: <code>Monday, Physics, 09:00 AM, 10:00 AM, A-101</code>
              </p>
            </div>
            <button
              onClick={() => setImportPanel('none')}
              className="p-1.5 rounded-full hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
            >
              <X className="w-4 h-4 text-slate-400" />
            </button>
          </div>
          <textarea
            rows={5}
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            placeholder={`Monday, Data Structures, 09:00, 10:00, A-204, Lecture\nTuesday, DBMS Lab, 14:00, 16:00, Lab 2, Lab`}
            className="w-full p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-white/[0.08] font-mono text-xs focus:outline-none focus:ring-2 focus:ring-teal-500/30"
          />
          {importError && <p className="text-xs text-rose-600 font-medium">{importError}</p>}
          <div className="flex justify-end">
            <button
              onClick={handlePasteParse}
              disabled={!pasteText.trim()}
              className="px-5 py-2 rounded-full bg-slate-900 dark:bg-teal-600 disabled:opacity-40 text-white text-xs font-bold cursor-pointer"
            >
              Preview
            </button>
          </div>
        </div>
      )}

      {importPanel === 'photo' && (
        <div className="surface-card p-6 space-y-4 animate-fade-up">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Timetable Reference
              </h3>
              <p className="text-xs text-slate-500">
                {data.attachmentMeta?.name || 'Upload a photo or PDF to keep handy while editing'}
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <input
                ref={photoInputRef}
                type="file"
                accept="image/*,application/pdf"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleReferenceUpload(file);
                  e.target.value = '';
                }}
                className="hidden"
              />
              {attachmentUrl && attachmentType.startsWith('image/') && (
                <>
                  <button
                    onClick={() => setAttachmentZoom((z) => Math.max(0.75, z - 0.25))}
                    className="p-2 rounded-full bg-slate-100 dark:bg-white/[0.06] cursor-pointer"
                  >
                    <ZoomOut className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => setAttachmentZoom((z) => Math.min(2.5, z + 0.25))}
                    className="p-2 rounded-full bg-slate-100 dark:bg-white/[0.06] cursor-pointer"
                  >
                    <ZoomIn className="w-4 h-4" />
                  </button>
                </>
              )}
              <button
                onClick={() => photoInputRef.current?.click()}
                className="px-3.5 py-1.5 rounded-full bg-slate-900 dark:bg-teal-600 text-white text-xs font-bold cursor-pointer"
              >
                {attachmentUrl ? 'Replace' : 'Upload'}
              </button>
              {attachmentUrl && (
                <button
                  onClick={handleRemoveReference}
                  className="p-2 rounded-full text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/15 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
              <button
                onClick={() => setImportPanel('none')}
                className="p-2 rounded-full hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
              >
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>
          </div>

          {attachmentUrl ? (
            attachmentType === 'application/pdf' ? (
              <iframe
                src={attachmentUrl}
                title="Timetable PDF Reference"
                className="w-full h-96 rounded-2xl border border-slate-200 dark:border-white/[0.08]"
              />
            ) : (
              <div className="overflow-auto max-h-96 rounded-2xl bg-slate-100 dark:bg-black/30 p-2">
                <img
                  src={attachmentUrl}
                  alt="Timetable reference"
                  style={{ width: `${attachmentZoom * 100}%`, maxWidth: 'none' }}
                  className="rounded-xl"
                />
              </div>
            )
          ) : (
            <div
              onClick={() => photoInputRef.current?.click()}
              className="border-2 border-dashed border-slate-200 dark:border-white/[0.12] hover:border-amber-500 rounded-2xl p-9 text-center cursor-pointer transition-colors"
            >
              <ImageIcon className="w-7 h-7 text-amber-500 mx-auto mb-2" />
              <div className="text-sm font-bold text-slate-800 dark:text-white">
                Click to pin your timetable screenshot or PDF
              </div>
            </div>
          )}
        </div>
      )}

      {/* Import Preview */}
      {importPreview && (
        <div className="surface-card p-6 border-2 border-emerald-400/70 space-y-4 animate-fade-up">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                Found {importPreview.slots.length} classes ({importPreview.subjects.length} new subjects)
              </h3>
              <p className="text-xs text-slate-500">Review before adding to your schedule</p>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={importMode}
                onChange={(e) => setImportMode(e.target.value as 'merge' | 'replace')}
                className="px-3 py-1.5 rounded-full bg-slate-100 dark:bg-white/[0.06] text-xs font-bold"
              >
                <option value="merge">Merge</option>
                <option value="replace">Replace all</option>
              </select>
              <button
                onClick={confirmImport}
                className="px-4 py-1.5 rounded-full bg-emerald-600 text-white text-xs font-bold cursor-pointer"
              >
                Import
              </button>
              <button
                onClick={() => setImportPreview(null)}
                className="px-3 py-1.5 rounded-full text-slate-500 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
          <div className="max-h-56 overflow-auto rounded-2xl border border-slate-100 dark:border-white/[0.06]">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-white/[0.04] text-slate-500 sticky top-0">
                <tr>
                  <th className="text-left p-3 font-semibold">Day</th>
                  <th className="text-left p-3 font-semibold">Subject</th>
                  <th className="text-left p-3 font-semibold">Time</th>
                  <th className="text-left p-3 font-semibold">Duration</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/[0.04]">
                {importPreview.slots.map((s) => {
                  const sub =
                    importPreview.subjects.find((x) => x.id === s.subjectId) ||
                    subjectMap.get(s.subjectId);
                  return (
                    <tr key={s.id}>
                      <td className="p-3 font-semibold">{DAY_SHORT[s.dayOfWeek]}</td>
                      <td className="p-3">{sub?.name}</td>
                      <td className="p-3 font-mono tabular-nums">
                        {formatTime12(s.startTime)} – {formatTime12(s.endTime)}
                      </td>
                      <td className="p-3 tabular-nums text-slate-500">
                        {formatDuration(minutesBetween(s.startTime, s.endTime))}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Clean Empty State when no classes yet */}
      {data.timetable.length === 0 && importPanel === 'none' && !importPreview && (
        <div className="surface-card p-10 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-teal-50 dark:bg-teal-500/15 text-teal-600 mx-auto flex items-center justify-center">
            <Upload className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-lg font-extrabold text-slate-900 dark:text-white">
              Your timetable is empty
            </h3>
            <p className="text-sm text-slate-500 mt-1 max-w-sm mx-auto">
              Upload an Excel/CSV file, paste your schedule, or add your first class manually.
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-2 pt-1">
            <button
              onClick={() => setImportPanel('file')}
              className="px-4 py-2.5 rounded-full bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold cursor-pointer"
            >
              Upload Excel / CSV
            </button>
            <button
              onClick={() => openAddModal()}
              className="px-4 py-2.5 rounded-full bg-slate-100 dark:bg-white/[0.06] text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer"
            >
              Add Manually
            </button>
          </div>
        </div>
      )}

      {/* Day Pills + Clean Schedule */}
      {data.timetable.length > 0 && (
        <>
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            <button
              onClick={() => setActiveDayFilter('all')}
              className={`h-8 px-4 rounded-full type-label whitespace-nowrap transition-all cursor-pointer ${
                activeDayFilter === 'all'
                  ? 'bg-slate-900 text-white dark:bg-teal-600 shadow-sm'
                  : 'glass-well text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              All
            </button>
            {WEEK_ORDER.map((d) => {
              const count = data.timetable.filter((s) => s.dayOfWeek === d).length;
              return (
                <button
                  key={d}
                  onClick={() => setActiveDayFilter(d)}
                  className={`h-8 px-4 rounded-full type-label whitespace-nowrap transition-all cursor-pointer ${
                    activeDayFilter === d
                      ? 'bg-slate-900 text-white dark:bg-teal-600 shadow-sm'
                      : 'glass-well text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {DAY_SHORT[d]}
                  {count > 0 && <span className="ml-1 opacity-60">{count}</span>}
                </button>
              );
            })}
          </div>

          <div className="space-y-4">
            {visibleDays.map((day) => {
              const daySlots = data.timetable
                .filter((s) => s.dayOfWeek === day)
                .sort((a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime));

              if (activeDayFilter === 'all' && daySlots.length === 0 && (day === 0 || day === 6)) {
                return null;
              }

              return (
                <div key={day} className="surface-card overflow-hidden">
                  <div className="px-5 py-3.5 flex items-center justify-between border-b border-slate-100 dark:border-white/[0.05]">
                    <div className="flex items-center gap-2.5">
                      <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                        {DAY_NAMES[day]}
                      </h3>
                      {daySlots.length > 0 && (
                        <span className="text-xs text-slate-400 tabular-nums">
                          {daySlots.length} {daySlots.length === 1 ? 'class' : 'classes'}
                        </span>
                      )}
                    </div>
                    <button
                      onClick={() => openAddModal(day)}
                      className="text-xs font-bold text-teal-600 dark:text-teal-400 hover:underline cursor-pointer"
                    >
                      + Add
                    </button>
                  </div>

                  {daySlots.length === 0 ? (
                    <div className="px-5 py-7 text-center text-xs text-slate-400">
                      No classes scheduled
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-white/[0.05]">
                      {daySlots.map((slot) => {
                        const subj = subjectMap.get(slot.subjectId);
                        return (
                          <div
                            key={slot.id}
                            className="group flex items-center gap-4 px-5 py-3.5 hover:bg-slate-50/70 dark:hover:bg-white/[0.02] transition-colors"
                          >
                            <div className="w-20 shrink-0">
                              <div className="font-mono text-xs font-bold text-slate-900 dark:text-white tabular-nums">
                                {formatTime12(slot.startTime)}
                              </div>
                              <div className="font-mono text-[11px] text-slate-400 tabular-nums">
                                {formatTime12(slot.endTime)}
                              </div>
                            </div>

                            <div
                              className="w-1 h-9 rounded-full shrink-0"
                              style={{ backgroundColor: subj?.color || '#0D9488' }}
                            />

                            <div className="min-w-0 flex-1">
                              <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                                {subj?.name || 'Subject'}
                              </div>
                              <div className="text-xs text-slate-400 truncate mt-0.5 tabular-nums">
                                {[
                                  formatDuration(minutesBetween(slot.startTime, slot.endTime)),
                                  slot.type.charAt(0).toUpperCase() + slot.type.slice(1),
                                  slot.room,
                                ]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </div>
                            </div>

                            <div className="flex items-center gap-0.5 sm:opacity-40 sm:group-hover:opacity-100 transition-opacity">
                              <button
                                onClick={() => openEditModal(slot)}
                                title="Edit"
                                className="p-2 rounded-full text-slate-500 hover:text-teal-600 hover:bg-teal-50 dark:hover:bg-teal-500/15 cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => duplicateToNextDay(slot)}
                                title="Copy to next day"
                                className="p-2 rounded-full text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-500/15 cursor-pointer"
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => {
                                  onDeleteSlot(slot.id);
                                  flash('Removed');
                                }}
                                title="Delete"
                                className="p-2 rounded-full text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/15 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Clean Add / Edit Modal (Elevated Glass) */}
      {showSlotModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-md p-4 overflow-y-auto">
          <form
            onSubmit={handleSlotSubmit}
            className="w-full max-w-md rounded-3xl glass-modal p-6 space-y-4 animate-fade-up my-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-extrabold text-slate-900 dark:text-white">
                {editingSlotId ? 'Edit Class' : 'Add Class'}
              </h3>
              <button
                type="button"
                onClick={() => setShowSlotModal(false)}
                className="p-1.5 rounded-full hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
              >
                <X className="w-4 h-4 text-slate-500" />
              </button>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-500">Subject</label>
                {data.subjects.length > 0 && !editingSlotId && (
                  <button
                    type="button"
                    onClick={() => setCreateInlineSubject((v) => !v)}
                    className="text-xs font-bold text-teal-600 cursor-pointer"
                  >
                    {createInlineSubject ? 'Choose existing' : '+ New subject'}
                  </button>
                )}
              </div>

              {createInlineSubject || data.subjects.length === 0 ? (
                <div className="space-y-2.5 p-3 rounded-2xl bg-slate-50 dark:bg-[#0B0F17]">
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      type="text"
                      required
                      value={slotForm.newSubjectName}
                      onChange={(e) => setSlotForm({ ...slotForm, newSubjectName: e.target.value })}
                      placeholder="Subject name"
                      className="col-span-2 px-3 py-2 rounded-xl bg-white dark:bg-[#111722] border border-slate-200 dark:border-white/[0.08] text-sm"
                    />
                    <input
                      type="text"
                      value={slotForm.newSubjectCode}
                      onChange={(e) => setSlotForm({ ...slotForm, newSubjectCode: e.target.value })}
                      placeholder="Code"
                      className="px-3 py-2 rounded-xl bg-white dark:bg-[#111722] border border-slate-200 dark:border-white/[0.08] text-sm font-mono uppercase"
                    />
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {SUBJECT_COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setSlotForm({ ...slotForm, newSubjectColor: c })}
                        className={`w-6 h-6 rounded-full cursor-pointer transition-transform ${
                          slotForm.newSubjectColor === c ? 'scale-110 ring-2 ring-offset-2 ring-slate-400' : ''
                        }`}
                        style={{ backgroundColor: c }}
                      />
                    ))}
                  </div>
                </div>
              ) : (
                <select
                  value={slotForm.subjectId}
                  onChange={(e) => setSlotForm({ ...slotForm, subjectId: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-white/[0.08] text-sm font-semibold"
                >
                  {data.subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-500">
                {editingSlotId ? 'Day' : 'Days'}
              </label>
              <div className="grid grid-cols-7 gap-1">
                {WEEK_ORDER.map((d) => {
                  const selected = slotForm.days.includes(d);
                  return (
                    <button
                      key={d}
                      type="button"
                      onClick={() => toggleDaySelection(d)}
                      className={`py-2 rounded-xl text-[11px] font-bold transition-all cursor-pointer ${
                        selected
                          ? 'bg-slate-900 text-white dark:bg-teal-600'
                          : 'bg-slate-100 dark:bg-white/[0.06] text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {DAY_SHORT[d]}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold text-slate-500 mb-1 block">Start</label>
                <input
                  type="time"
                  required
                  value={slotForm.startTime}
                  onChange={(e) => setSlotForm({ ...slotForm, startTime: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-white/[0.08] text-sm font-mono"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-500 mb-1 block">End</label>
                <input
                  type="time"
                  required
                  value={slotForm.endTime}
                  onChange={(e) => setSlotForm({ ...slotForm, endTime: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-white/[0.08] text-sm font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <select
                value={slotForm.type}
                onChange={(e) => setSlotForm({ ...slotForm, type: e.target.value as ClassType })}
                className="w-full px-3 py-2.5 rounded-2xl bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-white/[0.08] text-xs font-semibold"
              >
                <option value="lecture">Lecture</option>
                <option value="lab">Lab</option>
                <option value="tutorial">Tutorial</option>
                <option value="seminar">Seminar</option>
                <option value="other">Other</option>
              </select>
              <input
                type="text"
                value={slotForm.room}
                onChange={(e) => setSlotForm({ ...slotForm, room: e.target.value })}
                placeholder="Room (optional)"
                className="w-full px-3 py-2.5 rounded-2xl bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-white/[0.08] text-xs"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowSlotModal(false)}
                className="px-4 py-2 rounded-full text-sm font-semibold text-slate-500 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-full bg-slate-900 dark:bg-teal-600 text-white text-sm font-bold cursor-pointer"
              >
                {editingSlotId ? 'Save' : 'Add'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
