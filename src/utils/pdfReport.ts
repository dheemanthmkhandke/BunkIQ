import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { AppData, AttendanceRecord, Subject } from '../types';
import {
  DAY_SHORT,
  computeOverallStats,
  computeSubjectStats,
  formatDuration,
  formatShortDate,
  formatTime12,
  getRecordsForSubject,
  minutesBetween,
  parseLocalISO,
  todayISO,
} from './attendance';
import {
  PALETTE,
  RGB,
  drawBunkIQLogo,
  drawCompositionDonut,
  drawDonutSlice,
  drawDotMatrix,
  drawGradientRect,
  drawMicroIcon,
  drawRadialGauge,
  drawReasonBreakdownCard,
  drawSubjectComparisonChart,
  drawTrendAreaChart,
  drawWeekdayBarChart,
  drawWorkflowDiagram,
  hexToRgb,
  mixRgb,
} from './pdfCharts';

export interface PDFReportOptions {
  fromDate?: string;
  toDate?: string;
  includeCancelled?: boolean;
  statusFilter?: 'all' | 'present' | 'absent' | 'excused';
}

const PAGE_W = 210;
const PAGE_H = 297;
const MARGIN = 14;
const CONTENT_W = PAGE_W - MARGIN * 2;

function getPeriodText(options: PDFReportOptions): string {
  if (!options.fromDate && !options.toDate) return 'All Recorded Dates';
  const f = options.fromDate ? formatShortDate(options.fromDate) : 'Start';
  const t = options.toDate ? formatShortDate(options.toDate) : 'Today';
  return `${f} – ${t}`;
}

function makeDocId(prefix: string): string {
  const stamp = todayISO().replace(/-/g, '');
  const clean = prefix.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 6) || 'ALL';
  return `BIQ-${stamp}-${clean}`;
}

function filterRecords(records: AttendanceRecord[], options: PDFReportOptions): AttendanceRecord[] {
  let out = records;
  if (options.includeCancelled === false) {
    out = out.filter((r) => r.status !== 'cancelled');
  }
  if (options.statusFilter && options.statusFilter !== 'all') {
    out = out.filter((r) => r.status === options.statusFilter);
  }
  return out;
}

function computeStatsFromRecords(records: AttendanceRecord[], excusedAsPresent: boolean) {
  const present = records.filter((r) => r.status === 'present').length;
  const absent = records.filter((r) => r.status === 'absent').length;
  const excused = records.filter((r) => r.status === 'excused').length;
  const cancelled = records.filter((r) => r.status === 'cancelled').length;
  const effPresent = present + (excusedAsPresent ? excused : 0);
  const totalHeld = present + absent + (excusedAsPresent ? excused : 0);
  const pct = totalHeld > 0 ? (effPresent / totalHeld) * 100 : 0;
  const minsPresent = records
    .filter((r) => r.status === 'present' || (excusedAsPresent && r.status === 'excused'))
    .reduce((sum, r) => sum + minutesBetween(r.startTime, r.endTime), 0);
  const minsHeld = records
    .filter((r) => r.status === 'present' || r.status === 'absent' || (excusedAsPresent && r.status === 'excused'))
    .reduce((sum, r) => sum + minutesBetween(r.startTime, r.endTime), 0);
  return { present, absent, excused, cancelled, effPresent, totalHeld, pct, minsPresent, minsHeld };
}

function aggregateReasons(records: AttendanceRecord[]): Array<{ label: string; count: number }> {
  const map = new Map<string, number>();
  for (const r of records) {
    if (r.status !== 'absent') continue;
    const key = r.reason?.trim() || 'No reason provided';
    map.set(key, (map.get(key) || 0) + 1);
  }
  return Array.from(map.entries())
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count);
}

function aggregateWeekdays(records: AttendanceRecord[], excusedAsPresent: boolean) {
  const order = [1, 2, 3, 4, 5, 6]; // Mon..Sat
  const labels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return order.map((dow, i) => {
    const dayRecs = records.filter((r) => parseLocalISO(r.date).getDay() === dow);
    const st = computeStatsFromRecords(dayRecs, excusedAsPresent);
    return {
      day: labels[i],
      pct: st.totalHeld > 0 ? st.pct : null,
      count: st.totalHeld,
    };
  });
}

function buildRunningTrend(records: AttendanceRecord[], excusedAsPresent: boolean) {
  let held = 0;
  let attended = 0;
  const points: Array<{ label: string; pct: number }> = [];
  for (const r of records) {
    if (r.status === 'present') {
      held++;
      attended++;
    } else if (r.status === 'absent') {
      held++;
    } else if (r.status === 'excused' && excusedAsPresent) {
      held++;
      attended++;
    } else {
      continue;
    }
    const d = parseLocalISO(r.date);
    points.push({
      label: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
      pct: (attended / held) * 100,
    });
  }
  return points;
}

/**
 * Draw editorial running header + footer across all content pages (skipping cover page 1)
 */
function applyRunningChrome(
  doc: jsPDF,
  reportTitle: string,
  pageLabels: Record<number, string>,
  accent: RGB
): void {
  const totalPages = doc.getNumberOfPages();
  const genStr = new Date().toLocaleDateString('en-US', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  for (let p = 2; p <= totalPages; p++) {
    doc.setPage(p);

    // Top thin brand rule
    doc.setFillColor(accent[0], accent[1], accent[2]);
    doc.rect(0, 0, PAGE_W, 1.8, 'F');

    // Running Header
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(PALETTE.slate400[0], PALETTE.slate400[1], PALETTE.slate400[2]);
    doc.text(reportTitle.toUpperCase(), MARGIN, 9.2);

    const rightLabel = pageLabels[p] || 'ATTENDANCE DOSSIER';
    doc.setTextColor(accent[0], accent[1], accent[2]);
    doc.text(rightLabel.toUpperCase(), PAGE_W - MARGIN, 9.2, { align: 'right' });

    doc.setDrawColor(PALETTE.slate200[0], PALETTE.slate200[1], PALETTE.slate200[2]);
    doc.setLineWidth(0.25);
    doc.line(MARGIN, 11.4, PAGE_W - MARGIN, 11.4);

    // Running Footer
    doc.setDrawColor(PALETTE.slate200[0], PALETTE.slate200[1], PALETTE.slate200[2]);
    doc.line(MARGIN, PAGE_H - 13, PAGE_W - MARGIN, PAGE_H - 13);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(PALETTE.slate700[0], PALETTE.slate700[1], PALETTE.slate700[2]);
    doc.text('BunkIQ', MARGIN, PAGE_H - 8.2);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(PALETTE.slate400[0], PALETTE.slate400[1], PALETTE.slate400[2]);
    doc.text(`  ·  Personal Attendance Record  ·  Published ${genStr}`, MARGIN + 9.2, PAGE_H - 8.2);

    // Pill page counter
    const pillW = 20;
    const pillX = PAGE_W - MARGIN - pillW;
    doc.setFillColor(PALETTE.slate100[0], PALETTE.slate100[1], PALETTE.slate100[2]);
    doc.roundedRect(pillX, PAGE_H - 11, pillW, 5.2, 2.2, 2.2, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.6);
    doc.setTextColor(PALETTE.slate700[0], PALETTE.slate700[1], PALETTE.slate700[2]);
    doc.text(`${String(p).padStart(2, '0')} / ${String(totalPages).padStart(2, '0')}`, pillX + pillW / 2, PAGE_H - 7.5, {
      align: 'center',
    });
  }
}

/**
 * Full-bleed Magazine Cover Page
 */
function renderCoverPage(
  doc: jsPDF,
  opts: {
    eyebrow: string;
    title: string;
    subtitle: string;
    accent: RGB;
    badgeText: string;
    statusBadge: { text: string; color: RGB };
    coverStats: Array<{ label: string; value: string }>;
    metaGrid: Array<{ label: string; value: string }>;
    docId: string;
    pctRingValue: number;
    pctRingTarget: number;
    hasData: boolean;
  }
): void {
  // Deep Obsidian -> Deep Teal gradient canvas
  const deepAccent = mixRgb(opts.accent, PALETTE.obsidian, 0.72);
  drawGradientRect(doc, 0, 0, PAGE_W, PAGE_H, PALETTE.obsidian, deepAccent, 'vertical', 64);

  // Subtle geometric editorial artwork on right side
  const artCx = PAGE_W + 14;
  const artCy = 104;
  drawDonutSlice(doc, artCx, artCy, 92, 68, 100, 270, mixRgb(opts.accent, PALETTE.obsidian, 0.62));
  drawDonutSlice(doc, artCx, artCy, 62, 48, 115, 255, mixRgb(opts.accent, PALETTE.obsidian, 0.48));
  drawDonutSlice(doc, artCx, artCy, 42, 34, 130, 240, mixRgb(PALETTE.tealLight, PALETTE.obsidian, 0.7));

  // Architectural dot matrix
  drawDotMatrix(doc, PAGE_W - 60, 26, 8, 6, 6.2, 0.45, mixRgb(PALETTE.tealLight, PALETTE.obsidian, 0.55));
  drawDotMatrix(doc, MARGIN + 2, 200, 6, 4, 6, 0.4, [45, 65, 85]);

  // Vertical left color spine
  doc.setFillColor(opts.accent[0], opts.accent[1], opts.accent[2]);
  doc.rect(0, 0, 5.5, PAGE_H, 'F');

  // Subtle registration corner ticks
  doc.setDrawColor(100, 116, 139);
  doc.setLineWidth(0.3);
  doc.line(MARGIN, 18, MARGIN + 8, 18);
  doc.line(MARGIN, 18, MARGIN, 26);

  // Top Brand Header
  drawBunkIQLogo(doc, MARGIN + 2, 30, 13, PALETTE.tealLight);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(255, 255, 255);
  doc.text('BunkIQ', MARGIN + 18.5, 36.8);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(PALETTE.tealLight[0], PALETTE.tealLight[1], PALETTE.tealLight[2]);
  doc.text('ACADEMIC ATTENDANCE ANALYTICS', MARGIN + 18.5, 41.2);

  // Top-right edition badge (reset line width from logo!)
  doc.setLineWidth(0.35);
  doc.setDrawColor(148, 163, 184);
  doc.roundedRect(PAGE_W - MARGIN - 40, 32, 40, 7.5, 3.5, 3.5, 'S');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(226, 232, 240);
  doc.text(opts.badgeText.toUpperCase(), PAGE_W - MARGIN - 20, 36.9, { align: 'center' });

  // Cover Eyebrow & Title Block
  const titleY = 92;
  doc.setFillColor(opts.accent[0], opts.accent[1], opts.accent[2]);
  doc.rect(MARGIN + 2, titleY - 12, 18, 1.8, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(PALETTE.tealLight[0], PALETTE.tealLight[1], PALETTE.tealLight[2]);
  doc.text(opts.eyebrow.toUpperCase(), MARGIN + 2, titleY - 5.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(30);
  doc.setTextColor(255, 255, 255);
  const titleLines = doc.splitTextToSize(opts.title, CONTENT_W - 22);
  doc.text(titleLines, MARGIN + 2, titleY + 6);

  const afterTitleY = titleY + 6 + titleLines.length * 11.5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(11);
  doc.setTextColor(PALETTE.slate300[0], PALETTE.slate300[1], PALETTE.slate300[2]);
  const subLines = doc.splitTextToSize(opts.subtitle, CONTENT_W - 26);
  doc.text(subLines, MARGIN + 2, afterTitleY + 2);

  // Status Pill
  const pillY = afterTitleY + 8 + subLines.length * 5.2;
  doc.setFillColor(opts.statusBadge.color[0], opts.statusBadge.color[1], opts.statusBadge.color[2]);
  const statusW = Math.max(34, opts.statusBadge.text.length * 2.1 + 10);
  doc.roundedRect(MARGIN + 2, pillY, statusW, 7.5, 3.6, 3.6, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(255, 255, 255);
  doc.text(opts.statusBadge.text.toUpperCase(), MARGIN + 2 + statusW / 2, pillY + 4.9, { align: 'center' });

  // Cover Highlight Card (Frosted Obsidian Strip + Radial Gauge)
  const cardY = 176;
  const cardH = 44;
  const panelColor = mixRgb(PALETTE.obsidian, PALETTE.white, 0.08);
  doc.setFillColor(panelColor[0], panelColor[1], panelColor[2]);
  doc.setDrawColor(71, 85, 105);
  doc.setLineWidth(0.35);
  doc.roundedRect(MARGIN + 2, cardY, CONTENT_W - 2, cardH, 4, 4, 'FD');

  // Accent top edge
  doc.setFillColor(opts.accent[0], opts.accent[1], opts.accent[2]);
  doc.roundedRect(MARGIN + 2, cardY, CONTENT_W - 2, 1.4, 0.7, 0.7, 'F');

  // Radial gauge on left inside cover card
  drawRadialGauge(
    doc,
    MARGIN + 27,
    cardY + cardH / 2 + 0.5,
    14.5,
    3.1,
    opts.pctRingValue,
    opts.pctRingTarget,
    opts.hasData ? (opts.pctRingValue >= opts.pctRingTarget ? PALETTE.tealLight : PALETTE.rose) : PALETTE.slate500,
    [34, 48, 66],
    opts.hasData ? `${Math.round(opts.pctRingValue)}%` : '—',
    `GOAL ${opts.pctRingTarget}%`,
    PALETTE.white
  );

  // Right stats grid (2x2)
  const sx = MARGIN + 52;
  const sw = (CONTENT_W - 56) / 2;
  opts.coverStats.slice(0, 4).forEach((st, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const px = sx + col * sw;
    const py = cardY + 13 + row * 18;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.2);
    doc.setTextColor(PALETTE.slate400[0], PALETTE.slate400[1], PALETTE.slate400[2]);
    doc.text(st.label.toUpperCase(), px, py);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(255, 255, 255);
    doc.text(st.value, px, py + 6.5);
  });

  // Bottom Metadata Grid Card (clean light-ink architectural footer)
  const metaY = 232;
  const metaH = 44;
  doc.setFillColor(10, 15, 26);
  doc.setDrawColor(51, 65, 85);
  doc.setLineWidth(0.3);
  doc.roundedRect(MARGIN + 2, metaY, CONTENT_W - 2, metaH, 3.5, 3.5, 'FD');

  const cols = 3;
  const cellW = (CONTENT_W - 14) / cols;
  opts.metaGrid.slice(0, 6).forEach((m, i) => {
    const c = i % cols;
    const r = Math.floor(i / cols);
    const mx = MARGIN + 8 + c * cellW;
    const my = metaY + 11 + r * 17;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.8);
    doc.setTextColor(PALETTE.tealLight[0], PALETTE.tealLight[1], PALETTE.tealLight[2]);
    doc.text(m.label.toUpperCase(), mx, my);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(241, 245, 249);
    const val = m.value.length > 26 ? m.value.slice(0, 25) + '…' : m.value;
    doc.text(val || '—', mx, my + 5.2);
  });

  // Document Footer Line on Cover
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(PALETTE.slate400[0], PALETTE.slate400[1], PALETTE.slate400[2]);
  doc.text(`Document ID: ${opts.docId}`, MARGIN + 2, PAGE_H - 11);
  doc.text(`Published ${formatShortDate(todayISO())}  ·  Generated offline with BunkIQ`, PAGE_W - MARGIN, PAGE_H - 11, {
    align: 'right',
  });
}

/**
 * Draw crisp section / chapter header banner
 */
function drawSectionOpener(
  doc: jsPDF,
  y: number,
  kicker: string,
  title: string,
  subtitle: string,
  accent: RGB,
  badge?: string
): number {
  const h = 21;
  doc.setFillColor(PALETTE.mist[0], PALETTE.mist[1], PALETTE.mist[2]);
  doc.setDrawColor(PALETTE.slate200[0], PALETTE.slate200[1], PALETTE.slate200[2]);
  doc.setLineWidth(0.25);
  doc.roundedRect(MARGIN, y, CONTENT_W, h, 3, 3, 'FD');

  // Left color bar
  doc.setFillColor(accent[0], accent[1], accent[2]);
  doc.roundedRect(MARGIN, y, 3, h, 1.5, 1.5, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(accent[0], accent[1], accent[2]);
  doc.text(kicker.toUpperCase(), MARGIN + 7, y + 6.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.setTextColor(PALETTE.slate900[0], PALETTE.slate900[1], PALETTE.slate900[2]);
  const titleTrunc = title.length > 48 ? title.slice(0, 47) + '…' : title;
  doc.text(titleTrunc, MARGIN + 7, y + 13.2);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(PALETTE.slate500[0], PALETTE.slate500[1], PALETTE.slate500[2]);
  doc.text(subtitle, MARGIN + 7, y + 17.8);

  if (badge) {
    const bw = Math.max(22, badge.length * 1.9 + 8);
    const bx = PAGE_W - MARGIN - bw - 4;
    doc.setFillColor(accent[0], accent[1], accent[2]);
    doc.roundedRect(bx, y + 6.8, bw, 7.2, 3.2, 3.2, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.6);
    doc.setTextColor(255, 255, 255);
    doc.text(badge, bx + bw / 2, y + 11.5, { align: 'center' });
  }

  return y + h + 5;
}

/**
 * Draw 4-card KPI strip with vector icon badges
 */
function drawKpiRow(
  doc: jsPDF,
  y: number,
  cards: Array<{
    label: string;
    value: string;
    sub: string;
    color: RGB;
    soft: RGB;
    icon: 'target' | 'clock' | 'check' | 'cross' | 'chart';
  }>
): number {
  const gap = 3.5;
  const h = 23;
  const w = (CONTENT_W - gap * (cards.length - 1)) / cards.length;

  cards.forEach((c, i) => {
    const x = MARGIN + i * (w + gap);
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(PALETTE.slate200[0], PALETTE.slate200[1], PALETTE.slate200[2]);
    doc.setLineWidth(0.25);
    doc.roundedRect(x, y, w, h, 3, 3, 'FD');

    // Top thin accent bar
    doc.setFillColor(c.color[0], c.color[1], c.color[2]);
    doc.roundedRect(x, y, w, 1.4, 0.7, 0.7, 'F');

    drawMicroIcon(doc, c.icon, x + w - 6.5, y + 7.2, 3.6, c.color, c.soft);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6);
    doc.setTextColor(PALETTE.slate500[0], PALETTE.slate500[1], PALETTE.slate500[2]);
    doc.text(c.label.toUpperCase(), x + 4, y + 7.4);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14.5);
    doc.setTextColor(c.color[0], c.color[1], c.color[2]);
    doc.text(c.value, x + 4, y + 15.2);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.2);
    doc.setTextColor(PALETTE.slate400[0], PALETTE.slate400[1], PALETTE.slate400[2]);
    doc.text(c.sub, x + 4, y + 20.1);
  });

  return y + h + 5;
}

/**
 * Draw BunkIQ Mathematical Formula & Action Callout Card
 */
function drawFormulaCallout(
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  h: number,
  present: number,
  total: number,
  target: number,
  canBunk: number,
  mustAttend: number
): void {
  const isSafe = total > 0 && (present / total) * 100 + 1e-9 >= target;
  const accent = total === 0 ? PALETTE.slate500 : isSafe ? PALETTE.emerald : PALETTE.rose;
  const soft = total === 0 ? PALETTE.mist : isSafe ? PALETTE.emeraldSoft : PALETTE.roseSoft;

  doc.setFillColor(soft[0], soft[1], soft[2]);
  doc.setDrawColor(mixRgb(accent, PALETTE.white, 0.55)[0], mixRgb(accent, PALETTE.white, 0.55)[1], mixRgb(accent, PALETTE.white, 0.55)[2]);
  doc.setLineWidth(0.3);
  doc.roundedRect(x, y, w, h, 3, 3, 'FD');

  doc.setFillColor(accent[0], accent[1], accent[2]);
  doc.roundedRect(x, y, 2.2, h, 1.1, 1.1, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.4);
  doc.setTextColor(accent[0], accent[1], accent[2]);
  doc.text('BUNK-IQ FORMULA & VERDICT', x + 5.5, y + 6.5);

  const T = (target / 100).toFixed(2);
  let headline = 'No Classes Recorded Yet';
  let formula = `Goal Threshold:  T = ${target}% (${T})`;
  let detail = 'Once classes are marked, your exact safe-skip or recovery count appears here.';

  if (total > 0 && isSafe) {
    headline = `Safe to Skip ${canBunk} Upcoming ${canBunk === 1 ? 'Class' : 'Classes'}`;
    formula = `k = floor(P / T - N) = floor(${present} / ${T} - ${total}) = ${canBunk}`;
    detail = `Skipping up to ${canBunk} class${canBunk === 1 ? '' : 'es'} keeps attendance at or above your ${target}% goal.`;
  } else if (total > 0) {
    const reqText = mustAttend === Infinity ? 'ALL' : String(mustAttend);
    headline = `Attend Next ${reqText} Consecutive ${mustAttend === 1 ? 'Class' : 'Classes'}`;
    formula = `k = ceil((T*N - P) / (1 - T)) = ceil((${T}*${total} - ${present}) / ${(1 - target / 100).toFixed(2)}) = ${reqText}`;
    detail = `You need ${reqText} straight Present marks to recover back to ${target}%.`;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(PALETTE.slate900[0], PALETTE.slate900[1], PALETTE.slate900[2]);
  doc.text(headline, x + 5.5, y + 14.5);

  // Formula monospace pill (auto-sized with generous padding)
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(x + 5.5, y + 18, w - 11, 7.5, 1.8, 1.8, 'F');
  doc.setFont('courier', 'bold');
  const fitSize = formula.length > 52 ? 5.3 : formula.length > 44 ? 5.9 : 6.4;
  doc.setFontSize(fitSize);
  doc.setTextColor(PALETTE.slate800[0], PALETTE.slate800[1], PALETTE.slate800[2]);
  doc.text(formula, x + 5.5 + (w - 11) / 2, y + 22.8, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.7);
  doc.setTextColor(PALETTE.slate600[0], PALETTE.slate600[1], PALETTE.slate600[2]);
  const lines = doc.splitTextToSize(detail, w - 10);
  doc.text(lines, x + 5.5, y + 30.8);
}

/**
 * Render complete Analytics Dashboard page + Chronological Ledger for one subject
 */
function renderSubjectDossier(
  doc: jsPDF,
  data: AppData,
  subject: Subject,
  options: PDFReportOptions,
  chapterLabel: string,
  pageLabels: Record<number, string>
): void {
  const accent = hexToRgb(subject.color || '#0D9488');
  const excusedAsPresent = data.profile.excusedCountsAsPresent;
  const rawRecords = getRecordsForSubject(data, subject.id, options.fromDate, options.toDate);
  const records = filterRecords(rawRecords, options);
  const st = computeStatsFromRecords(records, excusedAsPresent);
  const fullStats = computeSubjectStats(subject, data);
  const target = fullStats.target;

  // --- ANALYTICS SPREAD PAGE ---
  doc.addPage();
  const analyticsPage = doc.getNumberOfPages();
  pageLabels[analyticsPage] = `${chapterLabel} · Analytics`;

  let y = drawSectionOpener(
    doc,
    16,
    `${chapterLabel} · Executive Analytics`,
    subject.name,
    [
      subject.code ? `Code: ${subject.code}` : null,
      subject.faculty ? `Faculty: ${subject.faculty}` : null,
      subject.room ? `Room: ${subject.room}` : null,
      `Period: ${getPeriodText(options)}`,
    ]
      .filter(Boolean)
      .join('  •  '),
    accent,
    st.totalHeld > 0 ? `${st.pct.toFixed(1)}%` : 'NO DATA'
  );

  // KPI Cards
  const pctColor =
    st.totalHeld === 0
      ? PALETTE.slate500
      : st.pct >= target + 5
      ? PALETTE.emerald
      : st.pct >= target
      ? PALETTE.amber
      : PALETTE.rose;
  const pctSoft =
    st.totalHeld === 0
      ? PALETTE.mist
      : st.pct >= target + 5
      ? PALETTE.emeraldSoft
      : st.pct >= target
      ? PALETTE.amberSoft
      : PALETTE.roseSoft;

  y = drawKpiRow(doc, y, [
    {
      label: 'Attendance',
      value: st.totalHeld > 0 ? `${st.pct.toFixed(1)}%` : '—',
      sub: `Target Goal ${target}%`,
      color: pctColor,
      soft: pctSoft,
      icon: 'target',
    },
    {
      label: 'Classes Held',
      value: String(st.totalHeld),
      sub: `${formatDuration(st.minsPresent)} / ${formatDuration(st.minsHeld)}`,
      color: PALETTE.slate900,
      soft: PALETTE.slate100,
      icon: 'clock',
    },
    {
      label: 'Present / OD',
      value: `${st.present}${st.excused > 0 ? ` + ${st.excused}` : ''}`,
      sub: `${st.cancelled} cancelled excluded`,
      color: PALETTE.emerald,
      soft: PALETTE.emeraldSoft,
      icon: 'check',
    },
    {
      label: 'Absent',
      value: String(st.absent),
      sub: st.absent === 1 ? '1 missed session' : `${st.absent} missed sessions`,
      color: PALETTE.rose,
      soft: PALETTE.roseSoft,
      icon: 'cross',
    },
  ]);

  // Row 2: Composition Donut + Weekday Bar Chart
  const chartGap = 4;
  const halfW = (CONTENT_W - chartGap) / 2;
  const chartH = 50;

  drawCompositionDonut(doc, MARGIN, y, halfW, chartH, 'Session Composition', [
    { label: 'Present', count: st.present, color: PALETTE.emerald },
    { label: 'Absent', count: st.absent, color: PALETTE.rose },
    { label: 'Excused (OD)', count: st.excused, color: PALETTE.sky },
    { label: 'Cancelled', count: st.cancelled, color: PALETTE.slate400 },
  ]);

  drawWeekdayBarChart(
    doc,
    MARGIN + halfW + chartGap,
    y,
    halfW,
    chartH,
    'Attendance by Weekday',
    aggregateWeekdays(records, excusedAsPresent),
    target,
    accent
  );
  y += chartH + 5;

  // Row 3: Cumulative Running Trend Area Chart (full width)
  const trendH = 50;
  drawTrendAreaChart(
    doc,
    MARGIN,
    y,
    CONTENT_W,
    trendH,
    'Cumulative Attendance Trajectory',
    `Running percentage across ${st.totalHeld} held classes`,
    buildRunningTrend(records, excusedAsPresent),
    target,
    accent
  );
  y += trendH + 5;

  // Row 4: BunkIQ Formula Callout + Absence Reasons Infographic
  const row4H = 42;
  drawFormulaCallout(
    doc,
    MARGIN,
    y,
    halfW + 8,
    row4H,
    fullStats.present + (excusedAsPresent ? fullStats.excused : 0),
    fullStats.totalHeld,
    target,
    fullStats.canBunk,
    fullStats.mustAttend
  );

  drawReasonBreakdownCard(
    doc,
    MARGIN + halfW + 8 + chartGap,
    y,
    halfW - 8,
    row4H,
    'Top Absence Reasons',
    aggregateReasons(records)
  );
  y += row4H + 6;

  // Row 5: Editorial Takeaway Strip
  doc.setFillColor(PALETTE.obsidian[0], PALETTE.obsidian[1], PALETTE.obsidian[2]);
  doc.roundedRect(MARGIN, y, CONTENT_W, 20, 3, 3, 'F');
  doc.setFillColor(accent[0], accent[1], accent[2]);
  doc.roundedRect(MARGIN, y, 2.5, 20, 1.2, 1.2, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(PALETTE.tealLight[0], PALETTE.tealLight[1], PALETTE.tealLight[2]);
  doc.text('KEY TAKEAWAY & ARCHIVE SUMMARY', MARGIN + 6.5, y + 6.5);

  const summaryText =
    st.totalHeld === 0
      ? `No sessions logged yet for ${subject.name}. Mark daily attendance in BunkIQ to populate visual analytics and your ledger.`
      : `${subject.name} stands at ${st.pct.toFixed(1)}% (${st.effPresent} attended of ${st.totalHeld} held, totaling ${formatDuration(st.minsPresent)} in class). ${
          st.absent === 0
            ? 'Flawless attendance record for this period.'
            : `All ${st.absent} recorded absence${st.absent === 1 ? '' : 's'} and reason notes are itemized on the following ledger page.`
        }`;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  doc.setTextColor(226, 232, 240);
  doc.text(doc.splitTextToSize(summaryText, CONTENT_W - 12), MARGIN + 6.5, y + 11.8);

  // --- CHRONOLOGICAL ATTENDANCE LEDGER PAGE ---
  doc.addPage();
  const ledgerStartPage = doc.getNumberOfPages();
  pageLabels[ledgerStartPage] = `${chapterLabel} · Ledger`;

  const ledgerY = drawSectionOpener(
    doc,
    16,
    `${chapterLabel} · Complete Chronological Log`,
    `${subject.name} — Attendance Ledger`,
    `Showing ${records.length} recorded ${records.length === 1 ? 'session' : 'sessions'}  •  ${getPeriodText(options)}`,
    accent,
    `${records.length} ENTRIES`
  );

  if (records.length === 0) {
    doc.setFillColor(PALETTE.mist[0], PALETTE.mist[1], PALETTE.mist[2]);
    doc.setDrawColor(PALETTE.slate200[0], PALETTE.slate200[1], PALETTE.slate200[2]);
    doc.roundedRect(MARGIN, ledgerY + 4, CONTENT_W, 30, 3, 3, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(PALETTE.slate500[0], PALETTE.slate500[1], PALETTE.slate500[2]);
    doc.text('No attendance records match the selected filters.', PAGE_W / 2, ledgerY + 20, {
      align: 'center',
    });
    return;
  }

  const tableBody = records.map((r, idx) => {
    const dow = DAY_SHORT[parseLocalISO(r.date).getDay()];
    const dur = formatDuration(minutesBetween(r.startTime, r.endTime));
    const sched = `${formatTime12(r.startTime)} – ${formatTime12(r.endTime)}\n${dur}${r.room ? ` · ${r.room}` : ''}`;
    const typeText = r.type.charAt(0).toUpperCase() + r.type.slice(1) + (r.isExtra ? ' (Extra)' : '');
    const statusText =
      r.status === 'present'
        ? 'PRESENT'
        : r.status === 'absent'
        ? 'ABSENT'
        : r.status === 'excused'
        ? 'EXCUSED'
        : 'CANCELLED';
    const reasonText =
      r.status === 'absent'
        ? r.reason?.trim() || 'No reason provided'
        : r.reason?.trim() || r.note?.trim() || '—';
    return [String(idx + 1), formatShortDate(r.date), dow, sched, typeText, statusText, reasonText];
  });

  autoTable(doc, {
    startY: ledgerY,
    margin: { left: MARGIN, right: MARGIN, top: 18, bottom: 18 },
    showHead: 'everyPage',
    head: [['#', 'DATE', 'DAY', 'SCHEDULE & DURATION', 'TYPE', 'STATUS', 'REASON / NOTES']],
    body: tableBody,
    styles: {
      fontSize: 7.8,
      cellPadding: { top: 3.4, bottom: 3.4, left: 2.6, right: 2.6 },
      textColor: PALETTE.slate800,
      lineColor: PALETTE.slate200,
      lineWidth: 0.18,
      valign: 'middle',
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: PALETTE.slate900,
      textColor: PALETTE.white,
      fontStyle: 'bold',
      fontSize: 6.7,
      cellPadding: { top: 3.8, bottom: 3.8, left: 2.6, right: 2.6 },
    },
    alternateRowStyles: {
      fillColor: [250, 251, 253],
    },
    columnStyles: {
      0: { cellWidth: 8, halign: 'center', textColor: PALETTE.slate400 },
      1: { cellWidth: 23, fontStyle: 'bold' },
      2: { cellWidth: 11, textColor: PALETTE.slate500 },
      3: { cellWidth: 38 },
      4: { cellWidth: 20, textColor: PALETTE.slate600 },
      5: { cellWidth: 23, halign: 'center' },
      6: { cellWidth: 'auto' },
    },
    didParseCell(hook) {
      if (hook.section === 'body' && hook.column.index === 5) {
        // Blank out raw text so we can draw a crisp rounded status pill in didDrawCell
        hook.cell.text = [''];
      }
      if (hook.section === 'body' && hook.column.index === 6) {
        const rawRow = hook.row.raw as string[];
        if (rawRow && rawRow[5] === 'ABSENT') {
          hook.cell.styles.fillColor = PALETTE.roseSoft;
          hook.cell.styles.textColor = PALETTE.roseDark;
          hook.cell.styles.fontStyle = 'bold';
        }
      }
    },
    didDrawCell(hook) {
      const p = doc.getNumberOfPages();
      if (!pageLabels[p]) pageLabels[p] = `${chapterLabel} · Ledger`;

      if (hook.section === 'body' && hook.column.index === 5) {
        const rawRow = hook.row.raw as string[];
        const stVal = String(rawRow?.[5] || '');
        const bg: RGB =
          stVal === 'PRESENT'
            ? PALETTE.emeraldSoft
            : stVal === 'ABSENT'
            ? PALETTE.rose
            : stVal === 'EXCUSED'
            ? PALETTE.skySoft
            : PALETTE.slate100;
        const fg: RGB =
          stVal === 'PRESENT'
            ? PALETTE.emerald
            : stVal === 'ABSENT'
            ? PALETTE.white
            : stVal === 'EXCUSED'
            ? PALETTE.sky
            : PALETTE.slate500;

        const pw = 18.5;
        const ph = 4.6;
        const px = hook.cell.x + (hook.cell.width - pw) / 2;
        const py = hook.cell.y + (hook.cell.height - ph) / 2;
        doc.setFillColor(bg[0], bg[1], bg[2]);
        doc.roundedRect(px, py, pw, ph, 2.2, 2.2, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(5.5);
        doc.setTextColor(fg[0], fg[1], fg[2]);
        doc.text(stVal, px + pw / 2, py + 3.2, { align: 'center' });
      }
    },
  });

  // End-of-Ledger Summary Sign-Off Card (kept intact — never split!)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const finalY = ((doc as any).lastAutoTable?.finalY as number) || ledgerY + 30;
  let endY = finalY + 6;
  if (endY + 28 > PAGE_H - 18) {
    doc.addPage();
    pageLabels[doc.getNumberOfPages()] = `${chapterLabel} · Summary`;
    endY = 20;
  }

  doc.setFillColor(PALETTE.mist[0], PALETTE.mist[1], PALETTE.mist[2]);
  doc.setDrawColor(PALETTE.slate200[0], PALETTE.slate200[1], PALETTE.slate200[2]);
  doc.setLineWidth(0.25);
  doc.roundedRect(MARGIN, endY, CONTENT_W, 24, 3, 3, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(accent[0], accent[1], accent[2]);
  doc.text('LEDGER TOTALS & VERIFICATION', MARGIN + 5, endY + 6.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(PALETTE.slate900[0], PALETTE.slate900[1], PALETTE.slate900[2]);
  doc.text(
    `Held: ${st.totalHeld}   ·   Present: ${st.present}   ·   Absent: ${st.absent}   ·   OD/Med: ${st.excused}   ·   Cancelled: ${st.cancelled}   ·   Hours Attended: ${formatDuration(st.minsPresent)}`,
    MARGIN + 5,
    endY + 13
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(PALETTE.slate500[0], PALETTE.slate500[1], PALETTE.slate500[2]);
  doc.text('Student Signature: ________________________', MARGIN + 5, endY + 20);
  doc.text(`Date Verified: ${formatShortDate(todayISO())}`, PAGE_W - MARGIN - 5, endY + 20, { align: 'right' });
}

/**
 * PUBLIC: Generate Editorial Single-Subject PDF Report
 */
export function generateSubjectPDF(
  data: AppData,
  subject: Subject,
  options: PDFReportOptions = {}
): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const accent = hexToRgb(subject.color || '#0D9488');
  const rawRecords = getRecordsForSubject(data, subject.id, options.fromDate, options.toDate);
  const filtered = filterRecords(rawRecords, options);
  const st = computeStatsFromRecords(filtered, data.profile.excusedCountsAsPresent);
  const full = computeSubjectStats(subject, data);
  const docId = makeDocId(subject.code || subject.name);
  const pageLabels: Record<number, string> = {};

  const statusBadge =
    st.totalHeld === 0
      ? { text: 'No Records Yet', color: PALETTE.slate600 }
      : st.pct >= full.target + 5
      ? { text: 'On Track • Safe Zone', color: PALETTE.emerald }
      : st.pct >= full.target
      ? { text: 'Borderline • Monitor', color: PALETTE.amber }
      : { text: 'At Risk • Below Goal', color: PALETTE.rose };

  renderCoverPage(doc, {
    eyebrow: 'Subject Attendance Dossier',
    title: subject.name,
    subtitle: [
      subject.code ? `Course Code ${subject.code}` : null,
      data.profile.semester || null,
      data.profile.institution || 'Personal Academic Record',
    ]
      .filter(Boolean)
      .join('  ·  '),
    accent,
    badgeText: subject.code || 'SUBJECT REPORT',
    statusBadge,
    coverStats: [
      { label: 'Total Held', value: String(st.totalHeld) },
      { label: 'Present / OD', value: `${st.present}${st.excused ? ` + ${st.excused}` : ''}` },
      { label: 'Absent Sessions', value: String(st.absent) },
      { label: 'Hours Attended', value: formatDuration(st.minsPresent) },
    ],
    metaGrid: [
      { label: 'Student', value: data.profile.studentName || 'Personal' },
      { label: 'Roll / ID', value: data.profile.rollNumber || '—' },
      { label: 'Semester', value: data.profile.semester || '—' },
      { label: 'Faculty', value: subject.faculty || '—' },
      { label: 'Room', value: subject.room || '—' },
      { label: 'Reporting Period', value: getPeriodText(options) },
    ],
    docId,
    pctRingValue: st.pct,
    pctRingTarget: full.target,
    hasData: st.totalHeld > 0,
  });

  renderSubjectDossier(doc, data, subject, options, 'SECTION 01', pageLabels);
  applyRunningChrome(doc, `${subject.name} · Attendance Dossier`, pageLabels, accent);

  const safeName = subject.name.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '');
  doc.save(`BunkIQ_${safeName}_Report_${todayISO()}.pdf`);
}

/**
 * PUBLIC: Generate Full Published Multi-Subject PDF Report (Cover + TOC + Cross-Subject Analytics + Chapters)
 */
export function generateAllSubjectsPDF(
  data: AppData,
  options: PDFReportOptions = {}
): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const overall = computeOverallStats(data);
  const allRecords = filterRecords(
    Object.values(data.records)
      .filter((r) => {
        if (options.fromDate && r.date < options.fromDate) return false;
        if (options.toDate && r.date > options.toDate) return false;
        return true;
      })
      .sort((a, b) => a.date.localeCompare(b.date)),
    options
  );
  const overallFiltered = computeStatsFromRecords(allRecords, data.profile.excusedCountsAsPresent);
  const atRiskCount = data.subjects.filter((s) => {
    const st = computeSubjectStats(s, data);
    return st.totalHeld > 0 && st.percentage < st.target;
  }).length;

  const docId = makeDocId('ALL');
  const pageLabels: Record<number, string> = {};

  // Page 1: Executive Cover
  renderCoverPage(doc, {
    eyebrow: 'Consolidated Semester Dossier',
    title: 'Complete Attendance Report',
    subtitle: [
      data.profile.studentName || 'Personal Archive',
      data.profile.semester || null,
      data.profile.institution || null,
    ]
      .filter(Boolean)
      .join('  ·  '),
    accent: PALETTE.teal,
    badgeText: 'FULL EDITION',
    statusBadge:
      overallFiltered.totalHeld === 0
        ? { text: 'No Records Yet', color: PALETTE.slate600 }
        : atRiskCount === 0
        ? { text: 'All Subjects Healthy', color: PALETTE.emerald }
        : { text: `${atRiskCount} Subject${atRiskCount > 1 ? 's' : ''} At Risk`, color: PALETTE.rose },
    coverStats: [
      { label: 'Total Subjects', value: String(data.subjects.length) },
      { label: 'Classes Held', value: String(overallFiltered.totalHeld) },
      { label: 'Absences Logged', value: String(overallFiltered.absent) },
      { label: 'Hours Attended', value: formatDuration(overallFiltered.minsPresent) },
    ],
    metaGrid: [
      { label: 'Student', value: data.profile.studentName || 'Personal' },
      { label: 'Roll / ID', value: data.profile.rollNumber || '—' },
      { label: 'Institution', value: data.profile.institution || '—' },
      { label: 'Semester', value: data.profile.semester || '—' },
      { label: 'Default Target', value: `${overall.target}%` },
      { label: 'Reporting Period', value: getPeriodText(options) },
    ],
    docId,
    pctRingValue: overallFiltered.pct,
    pctRingTarget: overall.target,
    hasData: overallFiltered.totalHeld > 0,
  });

  // Page 2: Reserved Table of Contents & Methodology (page numbers patched dynamically below!)
  doc.addPage();
  const tocPageNum = doc.getNumberOfPages();
  pageLabels[tocPageNum] = 'Contents & Guide';

  // Page 3: Executive Cross-Subject Analytics Spread
  doc.addPage();
  const overviewPageNum = doc.getNumberOfPages();
  pageLabels[overviewPageNum] = 'Executive Overview';

  let oy = drawSectionOpener(
    doc,
    16,
    'Section 01 · Portfolio Overview',
    'Cross-Subject Attendance Analytics',
    `Aggregated across ${data.subjects.length} subjects  •  ${getPeriodText(options)}`,
    PALETTE.teal,
    overallFiltered.totalHeld > 0 ? `${overallFiltered.pct.toFixed(1)}%` : 'NO DATA'
  );

  oy = drawKpiRow(doc, oy, [
    {
      label: 'Overall Rate',
      value: overallFiltered.totalHeld > 0 ? `${overallFiltered.pct.toFixed(1)}%` : '—',
      sub: `Goal ${overall.target}%`,
      color: overallFiltered.pct >= overall.target ? PALETTE.emerald : PALETTE.rose,
      soft: overallFiltered.pct >= overall.target ? PALETTE.emeraldSoft : PALETTE.roseSoft,
      icon: 'target',
    },
    {
      label: 'Classes Held',
      value: String(overallFiltered.totalHeld),
      sub: `${formatDuration(overallFiltered.minsPresent)} attended`,
      color: PALETTE.slate900,
      soft: PALETTE.slate100,
      icon: 'clock',
    },
    {
      label: 'Present / OD',
      value: `${overallFiltered.present}${overallFiltered.excused ? ` + ${overallFiltered.excused}` : ''}`,
      sub: `${overallFiltered.cancelled} cancelled`,
      color: PALETTE.emerald,
      soft: PALETTE.emeraldSoft,
      icon: 'check',
    },
    {
      label: 'At-Risk Subjects',
      value: String(atRiskCount),
      sub: `${overallFiltered.absent} total absences`,
      color: atRiskCount > 0 ? PALETTE.rose : PALETTE.emerald,
      soft: atRiskCount > 0 ? PALETTE.roseSoft : PALETTE.emeraldSoft,
      icon: 'cross',
    },
  ]);

  // Horizontal Cross-Subject Comparison Chart (tight editorial rhythm so full table fits on Page 3!)
  const compItems = data.subjects.map((s) => {
    const recs = filterRecords(getRecordsForSubject(data, s.id, options.fromDate, options.toDate), options);
    const st = computeStatsFromRecords(recs, data.profile.excusedCountsAsPresent);
    return {
      name: s.name,
      code: s.code || '',
      pct: st.pct,
      target: s.targetPercent ?? overall.target,
      color: hexToRgb(s.color || '#0D9488'),
      held: st.totalHeld,
    };
  });
  const compH = Math.max(40, Math.min(60, 15 + compItems.slice(0, 8).length * 6.5));
  drawSubjectComparisonChart(doc, MARGIN, oy, CONTENT_W, compH, compItems, overall.target);
  oy += compH + 4;

  // Composition Donut + Global Top Reasons
  const gap = 4;
  const hw = (CONTENT_W - gap) / 2;
  drawCompositionDonut(doc, MARGIN, oy, hw, 42, 'Overall Composition', [
    { label: 'Present', count: overallFiltered.present, color: PALETTE.emerald },
    { label: 'Absent', count: overallFiltered.absent, color: PALETTE.rose },
    { label: 'Excused (OD)', count: overallFiltered.excused, color: PALETTE.sky },
    { label: 'Cancelled', count: overallFiltered.cancelled, color: PALETTE.slate400 },
  ]);
  drawReasonBreakdownCard(
    doc,
    MARGIN + hw + gap,
    oy,
    hw,
    42,
    'Top Absence Reasons (All)',
    aggregateReasons(allRecords)
  );
  oy += 46;

  // Global Running Trend
  drawTrendAreaChart(
    doc,
    MARGIN,
    oy,
    CONTENT_W,
    40,
    'Overall Semester Trajectory',
    'Cumulative running attendance across every subject',
    buildRunningTrend(allRecords, data.profile.excusedCountsAsPresent),
    overall.target,
    PALETTE.teal
  );
  oy += 44;

  // Master Comparison Summary Table
  const summaryBody = data.subjects.map((subj, idx) => {
    const st = computeSubjectStats(subj, data);
    const verdict =
      st.totalHeld === 0
        ? 'No data'
        : st.percentage >= st.target
        ? `Can skip ${st.canBunk}`
        : `Attend ${st.mustAttend === Infinity ? 'all' : st.mustAttend}`;
    return [
      String(idx + 1).padStart(2, '0'),
      subj.code || '—',
      subj.name,
      String(st.totalHeld),
      String(st.present),
      String(st.absent),
      st.totalHeld > 0 ? `${st.percentage.toFixed(1)}%` : '—',
      `${st.target}%`,
      verdict,
    ];
  });

  autoTable(doc, {
    startY: oy,
    margin: { left: MARGIN, right: MARGIN, top: 18, bottom: 18 },
    head: [['CH', 'CODE', 'SUBJECT', 'HELD', 'P', 'A', '%', 'GOAL', 'ADVICE']],
    body: summaryBody,
    styles: {
      fontSize: 7.5,
      cellPadding: 2.8,
      textColor: PALETTE.slate800,
      lineColor: PALETTE.slate200,
      lineWidth: 0.18,
    },
    headStyles: {
      fillColor: PALETTE.slate900,
      textColor: PALETTE.white,
      fontStyle: 'bold',
      fontSize: 6.5,
    },
    alternateRowStyles: { fillColor: [250, 251, 253] },
    columnStyles: {
      0: { cellWidth: 9, halign: 'center', fontStyle: 'bold', textColor: PALETTE.tealDark },
      1: { cellWidth: 18 },
      3: { cellWidth: 12, halign: 'center' },
      4: { cellWidth: 9, halign: 'center', textColor: PALETTE.emerald },
      5: { cellWidth: 9, halign: 'center', textColor: PALETTE.rose },
      6: { cellWidth: 16, halign: 'right', fontStyle: 'bold' },
      7: { cellWidth: 13, halign: 'center' },
      8: { cellWidth: 24, fontStyle: 'bold' },
    },
    didParseCell(hook) {
      if (hook.section === 'body' && hook.column.index === 6) {
        const subj = data.subjects[hook.row.index];
        const st = subj ? computeSubjectStats(subj, data) : null;
        if (st && st.totalHeld > 0) {
          hook.cell.styles.textColor = st.percentage >= st.target ? PALETTE.emerald : PALETTE.rose;
        }
      }
      if (hook.section === 'body' && hook.column.index === 8) {
        const text = String(hook.cell.raw || '');
        if (text.startsWith('Can skip')) hook.cell.styles.textColor = PALETTE.emerald;
        else if (text.startsWith('Attend')) hook.cell.styles.textColor = PALETTE.rose;
      }
    },
  });

  // Render Individual Subject Chapters and record EXACT start page numbers
  const chapterEntries: Array<{ num: string; title: string; code: string; color: RGB; page: number; pct: string }> = [];
  data.subjects.forEach((subj, i) => {
    const num = String(i + 1).padStart(2, '0');
    const nextStartPage = doc.getNumberOfPages() + 1;
    const st = computeSubjectStats(subj, data);
    chapterEntries.push({
      num,
      title: subj.name,
      code: subj.code || '',
      color: hexToRgb(subj.color || '#0D9488'),
      page: nextStartPage,
      pct: st.totalHeld > 0 ? `${st.percentage.toFixed(1)}%` : '—',
    });
    renderSubjectDossier(doc, data, subj, options, `CHAPTER ${num}`, pageLabels);
  });

  // Now render Page 2: Table of Contents & Visual Methodology Guide with 100% accurate page numbers!
  doc.setPage(tocPageNum);
  let ty = drawSectionOpener(
    doc,
    16,
    'Editorial Guide & Navigation',
    'Table of Contents',
    `Complete directory for ${data.subjects.length} subject chapters & executive analytics`,
    PALETTE.slate900
  );

  // Overview entry
  const drawTocRow = (labelNum: string, title: string, sub: string, pageNum: number, color: RGB) => {
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(PALETTE.slate100[0], PALETTE.slate100[1], PALETTE.slate100[2]);
    doc.roundedRect(MARGIN, ty, CONTENT_W, 11.5, 2.2, 2.2, 'FD');

    doc.setFillColor(color[0], color[1], color[2]);
    doc.roundedRect(MARGIN + 3, ty + 2.6, 8.5, 6.2, 1.5, 1.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.4);
    doc.setTextColor(255, 255, 255);
    doc.text(labelNum, MARGIN + 7.25, ty + 6.8, { align: 'center' });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(PALETTE.slate900[0], PALETTE.slate900[1], PALETTE.slate900[2]);
    doc.text(title.length > 52 ? title.slice(0, 51) + '…' : title, MARGIN + 15, ty + 6.9);

    if (sub) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.8);
      doc.setTextColor(PALETTE.slate400[0], PALETTE.slate400[1], PALETTE.slate400[2]);
      doc.text(sub, PAGE_W - MARGIN - 16, ty + 6.9, { align: 'right' });
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(PALETTE.tealDark[0], PALETTE.tealDark[1], PALETTE.tealDark[2]);
    doc.text(String(pageNum).padStart(2, '0'), PAGE_W - MARGIN - 4, ty + 6.9, { align: 'right' });

    ty += 13;
  };

  drawTocRow('00', 'Cross-Subject Executive Analytics', 'Portfolio Overview', overviewPageNum, PALETTE.teal);
  chapterEntries.slice(0, 9).forEach((ch) => {
    drawTocRow(ch.num, ch.title, `${ch.code ? ch.code + '  ·  ' : ''}${ch.pct}`, ch.page, ch.color);
  });

  // Visual Workflow Process Diagram
  ty = Math.max(ty + 4, 178);
  if (ty + 40 < PAGE_H - 22) {
    drawWorkflowDiagram(doc, MARGIN, ty, CONTENT_W, 38);
    ty += 43;
  }

  // Status Legend Callout Grid (4 clean color-coded pills)
  if (ty + 30 < PAGE_H - 18) {
    const legends: Array<{ tag: string; title: string; desc: string; color: RGB; soft: RGB }> = [
      { tag: 'PRESENT', title: 'Attended', desc: 'Counted in attended & total held classes.', color: PALETTE.emerald, soft: PALETTE.emeraldSoft },
      { tag: 'ABSENT', title: 'Missed', desc: 'Counted in total held; stores reason note.', color: PALETTE.rose, soft: PALETTE.roseSoft },
      { tag: 'EXCUSED', title: 'OD / Medical', desc: data.profile.excusedCountsAsPresent ? 'Currently counted as Present.' : 'Excluded from denominator.', color: PALETTE.sky, soft: PALETTE.skySoft },
      { tag: 'CANCELLED', title: 'No Class', desc: 'Excluded from attendance percentage.', color: PALETTE.slate500, soft: PALETTE.slate100 },
    ];
    const lgGap = 3;
    const lgW = (CONTENT_W - lgGap * 3) / 4;
    legends.forEach((lg, i) => {
      const lx = MARGIN + i * (lgW + lgGap);
      doc.setFillColor(lg.soft[0], lg.soft[1], lg.soft[2]);
      doc.roundedRect(lx, ty, lgW, 24, 2.5, 2.5, 'F');
      doc.setFillColor(lg.color[0], lg.color[1], lg.color[2]);
      doc.roundedRect(lx + 3, ty + 3.2, lgW - 6, 4.6, 2, 2, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(5.5);
      doc.setTextColor(255, 255, 255);
      doc.text(lg.tag, lx + lgW / 2, ty + 6.4, { align: 'center' });
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.2);
      doc.setTextColor(PALETTE.slate900[0], PALETTE.slate900[1], PALETTE.slate900[2]);
      doc.text(lg.title, lx + 3, ty + 12.6);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6);
      doc.setTextColor(PALETTE.slate600[0], PALETTE.slate600[1], PALETTE.slate600[2]);
      doc.text(doc.splitTextToSize(lg.desc, lgW - 6), lx + 3, ty + 16.5);
    });
  }

  applyRunningChrome(doc, 'Consolidated Attendance Report', pageLabels, PALETTE.teal);
  doc.save(`BunkIQ_Complete_Report_${todayISO()}.pdf`);
}

export function exportSubjectCSV(data: AppData, subject: Subject): void {
  const records = getRecordsForSubject(data, subject.id);
  const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
  const lines = [
    ['Date', 'Day', 'Start Time', 'End Time', 'Duration (min)', 'Type', 'Room', 'Status', 'Reason / Notes'].join(','),
    ...records.map((r) => {
      const dow = DAY_SHORT[parseLocalISO(r.date).getDay()];
      return [
        r.date,
        dow,
        r.startTime,
        r.endTime,
        String(minutesBetween(r.startTime, r.endTime)),
        r.type,
        esc(r.room || ''),
        r.status,
        esc(r.reason || r.note || ''),
      ].join(',');
    }),
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  const safeName = subject.name.replace(/[^a-zA-Z0-9]+/g, '_');
  a.download = `BunkIQ_${safeName}_${todayISO()}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
