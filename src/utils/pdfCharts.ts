import jsPDF from 'jspdf';

export type RGB = [number, number, number];

export const PALETTE = {
  obsidian: [11, 17, 32] as RGB,
  navy: [15, 23, 42] as RGB,
  slate900: [15, 23, 42] as RGB,
  slate800: [30, 41, 59] as RGB,
  slate700: [51, 65, 85] as RGB,
  slate600: [71, 85, 105] as RGB,
  slate500: [100, 116, 139] as RGB,
  slate400: [148, 163, 184] as RGB,
  slate300: [203, 213, 225] as RGB,
  slate200: [226, 232, 240] as RGB,
  slate100: [241, 245, 249] as RGB,
  mist: [248, 250, 252] as RGB,
  white: [255, 255, 255] as RGB,
  teal: [13, 148, 136] as RGB,
  tealDark: [15, 118, 110] as RGB,
  tealDeep: [17, 62, 63] as RGB,
  tealLight: [94, 234, 212] as RGB,
  tealSoft: [240, 253, 250] as RGB,
  emerald: [5, 150, 105] as RGB,
  emeraldSoft: [236, 253, 245] as RGB,
  amber: [217, 119, 6] as RGB,
  amberSoft: [255, 251, 235] as RGB,
  rose: [225, 29, 72] as RGB,
  roseDark: [159, 18, 57] as RGB,
  roseSoft: [255, 241, 242] as RGB,
  sky: [2, 132, 199] as RGB,
  skySoft: [240, 249, 255] as RGB,
  indigo: [79, 70, 229] as RGB,
};

export function hexToRgb(hex: string): RGB {
  const clean = (hex || '#0D9488').replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean.padEnd(6, '0');
  const n = parseInt(full, 16);
  if (Number.isNaN(n)) return PALETTE.teal;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function mixRgb(a: RGB, b: RGB, t: number): RGB {
  const k = Math.max(0, Math.min(1, t));
  return [
    Math.round(a[0] + (b[0] - a[0]) * k),
    Math.round(a[1] + (b[1] - a[1]) * k),
    Math.round(a[2] + (b[2] - a[2]) * k),
  ];
}

export function drawGradientRect(
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  h: number,
  start: RGB,
  end: RGB,
  direction: 'vertical' | 'horizontal' = 'horizontal',
  steps = 48
): void {
  for (let i = 0; i < steps; i++) {
    const t = i / (steps - 1);
    const c = mixRgb(start, end, t);
    doc.setFillColor(c[0], c[1], c[2]);
    if (direction === 'horizontal') {
      const sw = w / steps + 0.15;
      doc.rect(x + (w * i) / steps, y, sw, h, 'F');
    } else {
      const sh = h / steps + 0.15;
      doc.rect(x, y + (h * i) / steps, w, sh, 'F');
    }
  }
}

export function drawDotMatrix(
  doc: jsPDF,
  x: number,
  y: number,
  cols: number,
  rows: number,
  spacing: number,
  radius: number,
  color: RGB
): void {
  doc.setFillColor(color[0], color[1], color[2]);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      doc.circle(x + c * spacing, y + r * spacing, radius, 'F');
    }
  }
}

/**
 * Vector BunkIQ Logo Mark (ring + check)
 */
export function drawBunkIQLogo(doc: jsPDF, x: number, y: number, size: number, accentColor: RGB = PALETTE.tealLight): void {
  const r = size * 0.24;
  doc.setFillColor(PALETTE.teal[0], PALETTE.teal[1], PALETTE.teal[2]);
  doc.roundedRect(x, y, size, size, r, r, 'F');

  const cx = x + size / 2;
  const cy = y + size / 2;
  const ringR = size * 0.31;

  // Back subtle ring
  doc.setDrawColor(153, 246, 228);
  doc.setLineWidth(size * 0.07);
  doc.circle(cx, cy, ringR, 'S');

  // Crisp checkmark
  doc.setDrawColor(255, 255, 255);
  doc.setLineWidth(size * 0.075);
  doc.setLineCap('round');
  doc.setLineJoin('round');
  doc.line(cx - size * 0.16, cy + size * 0.01, cx - size * 0.04, cy + size * 0.13);
  doc.line(cx - size * 0.04, cy + size * 0.13, cx + size * 0.18, cy - size * 0.12);

  // Tiny corner specular highlight
  doc.setFillColor(accentColor[0], accentColor[1], accentColor[2]);
  doc.circle(x + size * 0.78, y + size * 0.22, size * 0.045, 'F');
}

/**
 * Draw crisp micro vector glyph inside a circular badge
 */
export function drawMicroIcon(
  doc: jsPDF,
  kind: 'check' | 'cross' | 'clock' | 'target' | 'chart' | 'shield' | 'doc',
  cx: number,
  cy: number,
  r: number,
  color: RGB,
  bgColor: RGB
): void {
  doc.setFillColor(bgColor[0], bgColor[1], bgColor[2]);
  doc.circle(cx, cy, r, 'F');

  doc.setDrawColor(color[0], color[1], color[2]);
  doc.setLineWidth(0.45);
  doc.setLineCap('round');
  doc.setLineJoin('round');
  const s = r * 0.48;

  if (kind === 'check') {
    doc.line(cx - s * 0.85, cy, cx - s * 0.15, cy + s * 0.7);
    doc.line(cx - s * 0.15, cy + s * 0.7, cx + s * 0.9, cy - s * 0.65);
  } else if (kind === 'cross') {
    doc.line(cx - s * 0.65, cy - s * 0.65, cx + s * 0.65, cy + s * 0.65);
    doc.line(cx + s * 0.65, cy - s * 0.65, cx - s * 0.65, cy + s * 0.65);
  } else if (kind === 'clock') {
    doc.circle(cx, cy, s * 0.9, 'S');
    doc.line(cx, cy, cx, cy - s * 0.55);
    doc.line(cx, cy, cx + s * 0.45, cy + s * 0.25);
  } else if (kind === 'target') {
    doc.circle(cx, cy, s * 0.9, 'S');
    doc.circle(cx, cy, s * 0.38, 'S');
  } else if (kind === 'chart') {
    doc.line(cx - s * 0.7, cy + s * 0.65, cx - s * 0.7, cy - s * 0.1);
    doc.line(cx, cy + s * 0.65, cx, cy - s * 0.65);
    doc.line(cx + s * 0.7, cy + s * 0.65, cx + s * 0.7, cy - s * 0.3);
  } else if (kind === 'shield') {
    doc.lines(
      [
        [s * 0.75, s * 0.25],
        [0, s * 0.75],
        [-s * 0.75, s * 0.65],
        [-s * 0.75, -s * 0.65],
        [0, -s * 0.75],
        [s * 0.75, -s * 0.25],
      ],
      cx,
      cy - s * 0.85,
      [1, 1],
      'S',
      true
    );
  } else {
    doc.rect(cx - s * 0.6, cy - s * 0.8, s * 1.2, s * 1.6, 'S');
    doc.line(cx - s * 0.35, cy - s * 0.25, cx + s * 0.35, cy - s * 0.25);
    doc.line(cx - s * 0.35, cy + s * 0.2, cx + s * 0.2, cy + s * 0.2);
  }
}

/**
 * Draw smooth vector donut slice (annular sector) using jsPDF polygon lines.
 */
export function drawDonutSlice(
  doc: jsPDF,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  startDeg: number,
  endDeg: number,
  color: RGB
): void {
  const sweep = endDeg - startDeg;
  if (sweep <= 0.1) return;
  const steps = Math.max(8, Math.ceil(Math.abs(sweep) / 4));

  const pts: Array<[number, number]> = [];
  for (let i = 0; i <= steps; i++) {
    const a = ((startDeg + (sweep * i) / steps) * Math.PI) / 180;
    pts.push([cx + Math.cos(a) * outerR, cy + Math.sin(a) * outerR]);
  }
  for (let i = steps; i >= 0; i--) {
    const a = ((startDeg + (sweep * i) / steps) * Math.PI) / 180;
    pts.push([cx + Math.cos(a) * innerR, cy + Math.sin(a) * innerR]);
  }

  const deltas: Array<[number, number]> = [];
  for (let i = 1; i < pts.length; i++) {
    deltas.push([pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]]);
  }

  doc.setFillColor(color[0], color[1], color[2]);
  doc.lines(deltas, pts[0][0], pts[0][1], [1, 1], 'F', true);
}

/**
 * Precision radial attendance gauge with target marker tick
 */
export function drawRadialGauge(
  doc: jsPDF,
  cx: number,
  cy: number,
  outerR: number,
  thickness: number,
  percentage: number,
  targetPercent: number,
  fillColor: RGB,
  trackColor: RGB,
  centerValue: string,
  centerSub: string,
  valueColor: RGB = PALETTE.slate900
): void {
  const innerR = outerR - thickness;
  const startDeg = -90;

  // Full background track
  drawDonutSlice(doc, cx, cy, outerR, innerR, 0, 360, trackColor);

  // Active sweep
  const clamped = Math.max(0, Math.min(100, percentage));
  if (clamped > 0.2) {
    drawDonutSlice(doc, cx, cy, outerR, innerR, startDeg, startDeg + (clamped / 100) * 360, fillColor);
  }

  // Target threshold radial tick
  const tDeg = startDeg + (Math.max(0, Math.min(100, targetPercent)) / 100) * 360;
  const tRad = (tDeg * Math.PI) / 180;
  doc.setDrawColor(PALETTE.slate900[0], PALETTE.slate900[1], PALETTE.slate900[2]);
  doc.setLineWidth(0.7);
  doc.line(
    cx + Math.cos(tRad) * (innerR - 1.2),
    cy + Math.sin(tRad) * (innerR - 1.2),
    cx + Math.cos(tRad) * (outerR + 1.4),
    cy + Math.sin(tRad) * (outerR + 1.4)
  );

  // Center text
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(outerR >= 16 ? 13 : 10.5);
  doc.setTextColor(valueColor[0], valueColor[1], valueColor[2]);
  doc.text(centerValue, cx, cy + 0.5, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.2);
  doc.setTextColor(PALETTE.slate500[0], PALETTE.slate500[1], PALETTE.slate500[2]);
  doc.text(centerSub, cx, cy + 4.8, { align: 'center' });
}

/**
 * Multi-slice Donut Composition Infographic with right-side legend
 */
export function drawCompositionDonut(
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  h: number,
  title: string,
  segments: Array<{ label: string; count: number; color: RGB }>
): void {
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(PALETTE.slate200[0], PALETTE.slate200[1], PALETTE.slate200[2]);
  doc.setLineWidth(0.25);
  doc.roundedRect(x, y, w, h, 3, 3, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(PALETTE.slate900[0], PALETTE.slate900[1], PALETTE.slate900[2]);
  doc.text(title, x + 4.5, y + 6.5);

  const total = segments.reduce((a, s) => a + s.count, 0);
  const cx = x + 22;
  const cy = y + h * 0.56;
  const outerR = Math.min(16, (h - 14) / 2);
  const innerR = outerR * 0.62;

  if (total === 0) {
    drawDonutSlice(doc, cx, cy, outerR, innerR, 0, 360, PALETTE.slate200);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(PALETTE.slate400[0], PALETTE.slate400[1], PALETTE.slate400[2]);
    doc.text('No data', cx, cy + 1, { align: 'center' });
  } else {
    let cursor = -90;
    segments.forEach((seg) => {
      if (seg.count <= 0) return;
      const sweep = (seg.count / total) * 360;
      drawDonutSlice(doc, cx, cy, outerR, innerR, cursor, cursor + sweep, seg.color);
      cursor += sweep;
    });
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(PALETTE.slate900[0], PALETTE.slate900[1], PALETTE.slate900[2]);
    doc.text(String(total), cx, cy + 0.5, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5.5);
    doc.setTextColor(PALETTE.slate500[0], PALETTE.slate500[1], PALETTE.slate500[2]);
    doc.text('TOTAL LOGS', cx, cy + 4, { align: 'center' });
  }

  // Right-side Legend
  const lx = x + 44;
  let ly = y + 14;
  const rowGap = Math.min(8.5, (h - 18) / Math.max(1, segments.length));
  segments.forEach((seg) => {
    const pct = total > 0 ? ((seg.count / total) * 100).toFixed(0) : '0';
    doc.setFillColor(seg.color[0], seg.color[1], seg.color[2]);
    doc.roundedRect(lx, ly - 2.3, 3, 3, 0.7, 0.7, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(PALETTE.slate800[0], PALETTE.slate800[1], PALETTE.slate800[2]);
    doc.text(seg.label, lx + 4.8, ly);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(PALETTE.slate500[0], PALETTE.slate500[1], PALETTE.slate500[2]);
    doc.text(`${seg.count}  (${pct}%)`, x + w - 4.5, ly, { align: 'right' });

    ly += rowGap;
  });
}

/**
 * Day-of-Week Attendance Performance Vertical Bar Chart
 */
export function drawWeekdayBarChart(
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  h: number,
  title: string,
  items: Array<{ day: string; pct: number | null; count: number }>,
  target: number,
  accent: RGB
): void {
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(PALETTE.slate200[0], PALETTE.slate200[1], PALETTE.slate200[2]);
  doc.setLineWidth(0.25);
  doc.roundedRect(x, y, w, h, 3, 3, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(PALETTE.slate900[0], PALETTE.slate900[1], PALETTE.slate900[2]);
  doc.text(title, x + 4.5, y + 6.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.2);
  doc.setTextColor(PALETTE.slate400[0], PALETTE.slate400[1], PALETTE.slate400[2]);
  doc.text(`Target ${target}%`, x + w - 4.5, y + 6.5, { align: 'right' });

  const padL = 9;
  const padR = 5;
  const topY = y + 12.5;
  const botY = y + h - 8.5;
  const plotW = w - padL - padR;
  const plotH = botY - topY;

  // Gridlines (0, 50, 100)
  doc.setDrawColor(PALETTE.slate100[0], PALETTE.slate100[1], PALETTE.slate100[2]);
  doc.setLineWidth(0.25);
  [0, 50, 100].forEach((val) => {
    const gy = botY - (val / 100) * plotH;
    doc.line(x + padL, gy, x + w - padR, gy);
    doc.setFontSize(5.4);
    doc.setTextColor(PALETTE.slate400[0], PALETTE.slate400[1], PALETTE.slate400[2]);
    doc.text(`${val}`, x + padL - 1.5, gy + 1.2, { align: 'right' });
  });

  // Dashed target line drawn BEHIND bar percentage labels
  const targetY = botY - (Math.min(100, target) / 100) * plotH;
  doc.setDrawColor(PALETTE.amber[0], PALETTE.amber[1], PALETTE.amber[2]);
  doc.setLineWidth(0.4);
  doc.setLineDashPattern([1.5, 1.2], 0);
  doc.line(x + padL, targetY, x + w - padR, targetY);
  doc.setLineDashPattern([], 0);

  // Bars + crisp percentage labels with white halo pill so dashed line never crosses text
  const slotW = plotW / Math.max(1, items.length);
  const barW = Math.min(8.5, slotW * 0.56);

  items.forEach((item, idx) => {
    const bx = x + padL + idx * slotW + (slotW - barW) / 2;
    const cx = bx + barW / 2;

    if (item.pct !== null && item.count > 0) {
      const bh = Math.max(1.5, (item.pct / 100) * plotH);
      const color = item.pct >= target ? accent : PALETTE.rose;
      doc.setFillColor(color[0], color[1], color[2]);
      doc.roundedRect(bx, botY - bh, barW, bh, 1.2, 1.2, 'F');

      const lbl = `${Math.round(item.pct)}%`;
      const ly = botY - bh - 1.6;
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(cx - 4, ly - 2.6, 8, 3.2, 0.8, 0.8, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(5.6);
      doc.setTextColor(PALETTE.slate700[0], PALETTE.slate700[1], PALETTE.slate700[2]);
      doc.text(lbl, cx, ly, { align: 'center' });
    } else {
      doc.setFillColor(PALETTE.slate100[0], PALETTE.slate100[1], PALETTE.slate100[2]);
      doc.roundedRect(bx, botY - 1.2, barW, 1.2, 0.5, 0.5, 'F');
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.2);
    doc.setTextColor(PALETTE.slate500[0], PALETTE.slate500[1], PALETTE.slate500[2]);
    doc.text(item.day, cx, botY + 4.2, { align: 'center' });
  });
}

/**
 * Cumulative Running Attendance Trend Area Chart
 */
export function drawTrendAreaChart(
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  h: number,
  title: string,
  subtitle: string,
  points: Array<{ label: string; pct: number }>,
  target: number,
  accent: RGB
): void {
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(PALETTE.slate200[0], PALETTE.slate200[1], PALETTE.slate200[2]);
  doc.setLineWidth(0.25);
  doc.roundedRect(x, y, w, h, 3, 3, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(PALETTE.slate900[0], PALETTE.slate900[1], PALETTE.slate900[2]);
  doc.text(title, x + 4.5, y + 6.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.3);
  doc.setTextColor(PALETTE.slate400[0], PALETTE.slate400[1], PALETTE.slate400[2]);
  doc.text(subtitle, x + w - 4.5, y + 6.5, { align: 'right' });

  const padL = 10;
  const padR = 6;
  const topY = y + 12.5;
  const botY = y + h - 8.5;
  const plotW = w - padL - padR;
  const plotH = botY - topY;

  // Gridlines
  doc.setDrawColor(PALETTE.slate100[0], PALETTE.slate100[1], PALETTE.slate100[2]);
  doc.setLineWidth(0.25);
  [0, 25, 50, 75, 100].forEach((val) => {
    const gy = botY - (val / 100) * plotH;
    doc.line(x + padL, gy, x + w - padR, gy);
    if (val === 0 || val === 50 || val === 100) {
      doc.setFontSize(5.5);
      doc.setTextColor(PALETTE.slate400[0], PALETTE.slate400[1], PALETTE.slate400[2]);
      doc.text(`${val}%`, x + padL - 1.5, gy + 1.2, { align: 'right' });
    }
  });

  if (points.length === 0) {
    doc.setFontSize(7.5);
    doc.setTextColor(PALETTE.slate400[0], PALETTE.slate400[1], PALETTE.slate400[2]);
    doc.text('Mark at least one class to visualize your attendance trend.', x + w / 2, topY + plotH / 2, {
      align: 'center',
    });
    return;
  }

  const coords = points.map((p, i) => {
    const px =
      points.length === 1 ? x + padL + plotW / 2 : x + padL + (plotW * i) / (points.length - 1);
    const py = botY - (Math.max(0, Math.min(100, p.pct)) / 100) * plotH;
    return { x: px, y: py, label: p.label, pct: p.pct };
  });

  // Soft shaded area under curve
  if (coords.length >= 2) {
    const softFill = mixRgb(accent, PALETTE.white, 0.84);
    const deltas: Array<[number, number]> = [];
    for (let i = 1; i < coords.length; i++) {
      deltas.push([coords[i].x - coords[i - 1].x, coords[i].y - coords[i - 1].y]);
    }
    deltas.push([0, botY - coords[coords.length - 1].y]);
    deltas.push([coords[0].x - coords[coords.length - 1].x, 0]);
    doc.setFillColor(softFill[0], softFill[1], softFill[2]);
    doc.lines(deltas, coords[0].x, coords[0].y, [1, 1], 'F', true);
  }

  // Target dashed threshold with crisp white halo pill on GOAL label
  const targetY = botY - (Math.min(100, target) / 100) * plotH;
  doc.setDrawColor(PALETTE.amber[0], PALETTE.amber[1], PALETTE.amber[2]);
  doc.setLineWidth(0.4);
  doc.setLineDashPattern([1.6, 1.3], 0);
  doc.line(x + padL, targetY, x + w - padR, targetY);
  doc.setLineDashPattern([], 0);
  const gText = `GOAL ${target}%`;
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(x + w - padR - 15.5, targetY - 2.1, 15.5, 3.8, 1, 1, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(5.2);
  doc.setTextColor(PALETTE.amber[0], PALETTE.amber[1], PALETTE.amber[2]);
  doc.text(gText, x + w - padR - 0.8, targetY + 0.6, { align: 'right' });

  // Crisp trend line
  if (coords.length >= 2) {
    doc.setDrawColor(accent[0], accent[1], accent[2]);
    doc.setLineWidth(0.85);
    doc.setLineCap('round');
    doc.setLineJoin('round');
    for (let i = 1; i < coords.length; i++) {
      doc.line(coords[i - 1].x, coords[i - 1].y, coords[i].x, coords[i].y);
    }
  }

  // Data node dots (subsampled if many)
  const dotStep = Math.max(1, Math.ceil(coords.length / 10));
  coords.forEach((pt, i) => {
    if (i === 0 || i === coords.length - 1 || i % dotStep === 0) {
      doc.setFillColor(PALETTE.white[0], PALETTE.white[1], PALETTE.white[2]);
      doc.setDrawColor(accent[0], accent[1], accent[2]);
      doc.setLineWidth(0.5);
      doc.circle(pt.x, pt.y, 1.0, 'FD');
    }
  });

  // First, middle, last x-axis labels
  const labelIndices =
    coords.length <= 4
      ? coords.map((_, i) => i)
      : [0, Math.floor((coords.length - 1) / 2), coords.length - 1];
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(5.8);
  doc.setTextColor(PALETTE.slate500[0], PALETTE.slate500[1], PALETTE.slate500[2]);
  labelIndices.forEach((idx, k) => {
    const pt = coords[idx];
    const align = k === 0 ? 'left' : k === labelIndices.length - 1 ? 'right' : 'center';
    doc.text(pt.label, pt.x, botY + 4.3, { align });
  });
}

/**
 * Ranked Absence Reasons Horizontal Infographic Bars
 */
export function drawReasonBreakdownCard(
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  h: number,
  title: string,
  reasons: Array<{ label: string; count: number }>
): void {
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(PALETTE.slate200[0], PALETTE.slate200[1], PALETTE.slate200[2]);
  doc.setLineWidth(0.25);
  doc.roundedRect(x, y, w, h, 3, 3, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(PALETTE.slate900[0], PALETTE.slate900[1], PALETTE.slate900[2]);
  doc.text(title, x + 4.5, y + 6.5);

  const totalAbs = reasons.reduce((a, r) => a + r.count, 0);
  if (reasons.length === 0 || totalAbs === 0) {
    drawMicroIcon(doc, 'check', x + w / 2, y + h / 2 - 2, 5.5, PALETTE.emerald, PALETTE.emeraldSoft);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(PALETTE.emerald[0], PALETTE.emerald[1], PALETTE.emerald[2]);
    doc.text('Zero Absences Recorded', x + w / 2, y + h / 2 + 8, { align: 'center' });
    return;
  }

  const topReasons = reasons.slice(0, 4);
  const maxCount = topReasons[0].count;
  const barX = x + 4.5;
  const barMaxW = w - 9;
  let cy = y + 12.5;
  const stepH = Math.min(9.5, (h - 15) / topReasons.length);

  topReasons.forEach((r, idx) => {
    const share = ((r.count / totalAbs) * 100).toFixed(0);
    const labelTrunc = r.label.length > 26 ? r.label.slice(0, 25) + '…' : r.label;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.6);
    doc.setTextColor(PALETTE.slate800[0], PALETTE.slate800[1], PALETTE.slate800[2]);
    doc.text(labelTrunc, barX, cy);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.4);
    doc.setTextColor(PALETTE.roseDark[0], PALETTE.roseDark[1], PALETTE.roseDark[2]);
    doc.text(`${r.count} (${share}%)`, x + w - 4.5, cy, { align: 'right' });

    doc.setFillColor(PALETTE.roseSoft[0], PALETTE.roseSoft[1], PALETTE.roseSoft[2]);
    doc.roundedRect(barX, cy + 1.5, barMaxW, 2.5, 1.2, 1.2, 'F');

    const fillW = Math.max(3, (r.count / maxCount) * barMaxW);
    const barColor = idx === 0 ? PALETTE.rose : mixRgb(PALETTE.rose, PALETTE.amber, idx * 0.25);
    doc.setFillColor(barColor[0], barColor[1], barColor[2]);
    doc.roundedRect(barX, cy + 1.5, fillW, 2.5, 1.2, 1.2, 'F');

    cy += stepH;
  });
}

/**
 * Horizontal Cross-Subject Comparison Bar Chart with Target Line
 */
export function drawSubjectComparisonChart(
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  h: number,
  items: Array<{ name: string; code: string; pct: number; target: number; color: RGB; held: number }>,
  defaultTarget: number
): void {
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(PALETTE.slate200[0], PALETTE.slate200[1], PALETTE.slate200[2]);
  doc.setLineWidth(0.25);
  doc.roundedRect(x, y, w, h, 3, 3, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(PALETTE.slate900[0], PALETTE.slate900[1], PALETTE.slate900[2]);
  doc.text('Subject Attendance Comparison', x + 5, y + 7);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(PALETTE.slate400[0], PALETTE.slate400[1], PALETTE.slate400[2]);
  doc.text(`Dashed line = ${defaultTarget}% target threshold`, x + w - 5, y + 7, { align: 'right' });

  const shown = items.slice(0, 8);
  const labelW = 46;
  const valW = 14;
  const barStartX = x + labelW + 4;
  const barMaxW = w - labelW - valW - 9;

  const topY = y + 13;
  const rowH = Math.min(8.2, (h - 19) / Math.max(1, shown.length));

  shown.forEach((item, i) => {
    const ry = topY + i * rowH;
    const display = item.name.length > 24 ? item.name.slice(0, 23) + '…' : item.name;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(PALETTE.slate800[0], PALETTE.slate800[1], PALETTE.slate800[2]);
    doc.text(display, x + 5, ry + 3.4);

    // Track
    doc.setFillColor(PALETTE.slate100[0], PALETTE.slate100[1], PALETTE.slate100[2]);
    doc.roundedRect(barStartX, ry + 0.8, barMaxW, 3.6, 1.5, 1.5, 'F');

    if (item.held > 0) {
      const fillColor = item.pct >= item.target ? item.color : PALETTE.rose;
      const bw = Math.max(2.5, (Math.min(100, item.pct) / 100) * barMaxW);
      doc.setFillColor(fillColor[0], fillColor[1], fillColor[2]);
      doc.roundedRect(barStartX, ry + 0.8, bw, 3.6, 1.5, 1.5, 'F');
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    const valColor = item.held === 0 ? PALETTE.slate400 : item.pct >= item.target ? PALETTE.emerald : PALETTE.rose;
    doc.setTextColor(valColor[0], valColor[1], valColor[2]);
    doc.text(item.held > 0 ? `${item.pct.toFixed(1)}%` : '—', x + w - 5, ry + 3.4, { align: 'right' });
  });

  // Target dashed vertical marker
  const tx = barStartX + (Math.min(100, defaultTarget) / 100) * barMaxW;
  doc.setDrawColor(PALETTE.amber[0], PALETTE.amber[1], PALETTE.amber[2]);
  doc.setLineWidth(0.45);
  doc.setLineDashPattern([1.4, 1.2], 0);
  doc.line(tx, topY - 1, tx, topY + shown.length * rowH - 1);
  doc.setLineDashPattern([], 0);
}

/**
 * Editorial 4-Step Workflow Architecture Diagram (Timetable -> Daily Log -> Analytics -> PDF)
 */
export function drawWorkflowDiagram(
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  h: number
): void {
  doc.setFillColor(PALETTE.mist[0], PALETTE.mist[1], PALETTE.mist[2]);
  doc.setDrawColor(PALETTE.slate200[0], PALETTE.slate200[1], PALETTE.slate200[2]);
  doc.setLineWidth(0.25);
  doc.roundedRect(x, y, w, h, 3, 3, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.setTextColor(PALETTE.slate700[0], PALETTE.slate700[1], PALETTE.slate700[2]);
  doc.text('HOW BUNK-IQ TRACKING & REPORTING WORKS', x + 5, y + 6.5);

  const steps: Array<{ num: string; title: string; desc: string; color: RGB; icon: 'clock' | 'check' | 'chart' | 'doc' }> = [
    { num: '01', title: 'Timetable Sync', desc: 'Start/end times & duration auto-map to each weekday.', color: PALETTE.teal, icon: 'clock' },
    { num: '02', title: 'Daily Logging', desc: 'Record Present, Absent (+ reason), OD/Med, or Cancel.', color: PALETTE.emerald, icon: 'check' },
    { num: '03', title: 'Live Analytics', desc: 'Calculates exact safe-skip & recovery thresholds.', color: PALETTE.sky, icon: 'chart' },
    { num: '04', title: 'Published PDF', desc: 'Vector charts, reasons & ledger exported instantly.', color: PALETTE.indigo, icon: 'doc' },
  ];

  const gap = 5;
  const pad = 5;
  const cardW = (w - pad * 2 - gap * 3) / 4;
  const cardH = h - 14.5;
  const cy = y + 10.5;

  steps.forEach((st, i) => {
    const cx = x + pad + i * (cardW + gap);
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(PALETTE.slate200[0], PALETTE.slate200[1], PALETTE.slate200[2]);
    doc.setLineWidth(0.25);
    doc.roundedRect(cx, cy, cardW, cardH, 2.5, 2.5, 'FD');

    // Top color accent
    doc.setFillColor(st.color[0], st.color[1], st.color[2]);
    doc.roundedRect(cx, cy, cardW, 1.4, 0.7, 0.7, 'F');

    drawMicroIcon(doc, st.icon, cx + 6, cy + 7.2, 3.6, st.color, mixRgb(st.color, PALETTE.white, 0.88));

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(PALETTE.slate400[0], PALETTE.slate400[1], PALETTE.slate400[2]);
    doc.text(st.num, cx + cardW - 3.5, cy + 8, { align: 'right' });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.4);
    doc.setTextColor(PALETTE.slate900[0], PALETTE.slate900[1], PALETTE.slate900[2]);
    doc.text(st.title, cx + 3.2, cy + 14.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6);
    doc.setTextColor(PALETTE.slate500[0], PALETTE.slate500[1], PALETTE.slate500[2]);
    const wrapped = doc.splitTextToSize(st.desc, cardW - 6.4);
    doc.text(wrapped, cx + 3.2, cy + 18.8);

    // Connecting arrow between cards
    if (i < steps.length - 1) {
      const ax1 = cx + cardW + 0.8;
      const ax2 = cx + cardW + gap - 0.8;
      const ay = cy + cardH / 2;
      doc.setDrawColor(PALETTE.slate300[0], PALETTE.slate300[1], PALETTE.slate300[2]);
      doc.setLineWidth(0.5);
      doc.line(ax1, ay, ax2, ay);
      doc.line(ax2 - 1.1, ay - 1, ax2, ay);
      doc.line(ax2 - 1.1, ay + 1, ax2, ay);
    }
  });
}
