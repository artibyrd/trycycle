import * as d3 from 'd3';
import { MINUTES_PER_DAY, minuteToRadians, type ColorSwatch } from '@trycycle/shared';

export type SvgGroupSelection = d3.Selection<SVGGElement, unknown, null, undefined>;
type SvgElementSelection = d3.Selection<SVGElement, unknown, null, undefined>;

export interface ClockDefsOptions {
  idPrefix: string;
  blockedSwatch: ColorSwatch;
}

export interface ClockFaceOptions {
  idPrefix: string;
  radius: number;
  sunriseHour: number;
  sunsetHour: number;
  use24HourClock: boolean;
}

export interface RingLayout {
  clockRadius: number;
  ringGap: number;
  innerRingStart: number;
  innerRingEnd: number;
  innerRingWidth: number;
  outerRingWidth: number;
  clampedOuter: number;
}

/**
 * Applies a dictionary of SVG attributes onto a D3 selection via pure `.attr()` calls.
 */
export function applySvgAttrs<T extends SVGElement>(
  selection: d3.Selection<T, unknown, null, undefined>,
  attrs: Record<string, string | number | null>,
): d3.Selection<T, unknown, null, undefined> {
  for (const [key, value] of Object.entries(attrs)) {
    selection.attr(key, value);
  }
  return selection;
}

export function makeArcGen(innerR: number, outerR: number, padAngle: number, cornerRadius: number) {
  return d3
    .arc<{ startAngle: number; endAngle: number }>()
    .innerRadius(innerR)
    .outerRadius(outerR)
    .padAngle(padAngle)
    .cornerRadius(cornerRadius);
}

export function drawRingTrack(
  group: SvgGroupSelection,
  midR: number,
  strokeWidth: number,
  stroke = 'rgba(148, 163, 184, 0.1)',
): void {
  applySvgAttrs(group.append('circle'), {
    r: midR,
    fill: 'none',
    stroke,
    'stroke-width': strokeWidth,
  });
}

/**
 * Converts a clockwise-from-12-o'clock radian angle into SVG (x, y) coordinates.
 * 0 rad = 00:00 (top), PI/2 = 06:00 (right), PI = 12:00 (bottom), 3*PI/2 = 18:00 (left).
 */
export function clockAngleToCartesian(angleRad: number, radius: number): { x: number; y: number } {
  return { x: Math.sin(angleRad) * radius, y: -Math.cos(angleRad) * radius };
}

/**
 * Computes concentric ring radii with dynamic thickness scaling for 0..3 outer comparison rings.
 */
export function computeRingLayout(size: number, outerRingCount: number): RingLayout {
  const maxRadius = size / 2 - 12;
  const clockRadius = Math.max(52, Math.min(76, maxRadius * 0.31));
  const clockGap = 10;
  const ringGap = 5;
  const available = Math.max(40, maxRadius - clockRadius - clockGap);
  const clampedOuter = Math.min(3, Math.max(0, outerRingCount));

  let innerRingWidth: number;
  let outerRingWidth: number;
  if (clampedOuter === 0) {
    innerRingWidth = Math.max(30, Math.min(54, available * 0.48));
    outerRingWidth = 0;
  } else {
    const unit = (available - clampedOuter * ringGap) / (1.45 + clampedOuter * 0.82);
    innerRingWidth = Math.max(24, Math.min(48, unit * 1.45));
    outerRingWidth = Math.max(14, Math.min(28, unit * 0.82));
  }

  const innerRingStart = clockRadius + clockGap;
  return {
    clockRadius,
    ringGap,
    innerRingStart,
    innerRingEnd: innerRingStart + innerRingWidth,
    innerRingWidth,
    outerRingWidth,
    clampedOuter,
  };
}

/**
 * Formats a minute of day [0..1440] in either 24-hour (HH:MM) or 12-hour (h:mm AM/PM) form.
 */
export function formatClockMinute(minute: number, use24Hour: boolean): string {
  const clamped = Math.max(0, Math.min(MINUTES_PER_DAY, Math.round(minute)));
  if (use24Hour) {
    if (clamped === MINUTES_PER_DAY) return '24:00';
    return `${String(Math.floor(clamped / 60)).padStart(2, '0')}:${String(clamped % 60).padStart(2, '0')}`;
  }
  const normalized = clamped % MINUTES_PER_DAY;
  const h = Math.floor(normalized / 60);
  const m = normalized % 60;
  const h12 = h === 0 ? 12 : h > 12 ? h - 12 : h;
  return `${h12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
}

function formatHourFaceLabel(hour: number, use24Hour: boolean): string {
  if (use24Hour) return String(hour);
  if (hour === 0) return '12a';
  if (hour === 6) return '6a';
  if (hour === 12) return '12p';
  if (hour === 18) return '6p';
  return String(hour > 12 ? hour - 12 : hour);
}

function normalizeHour(hour: number): number {
  return Number.isFinite(hour) ? ((hour % 24) + 24) % 24 : 0;
}

function appendGradientStops(
  grad: SvgElementSelection,
  stops: ReadonlyArray<readonly [string, string]>,
): void {
  for (const [offset, color] of stops) {
    grad.append('stop').attr('offset', offset).attr('stop-color', color);
  }
}

/**
 * Appends sky gradients, radial depth overlay, and diagonal hatch pattern into SVG `<defs>`.
 */
export function appendClockDefs(
  svg: d3.Selection<SVGSVGElement, unknown, null, undefined>,
  options: ClockDefsOptions,
): void {
  const { idPrefix, blockedSwatch } = options;
  const defs = svg.append('defs');

  const nightGrad = applySvgAttrs(defs.append('linearGradient'), {
    id: `${idPrefix}-night-sky`,
    x1: '0%',
    y1: '0%',
    x2: '0%',
    y2: '100%',
  });
  appendGradientStops(nightGrad as unknown as SvgElementSelection, [
    ['0%', 'hsl(230, 55%, 7%)'],
    ['45%', 'hsl(228, 50%, 11%)'],
    ['80%', 'hsl(224, 44%, 15%)'],
    ['100%', 'hsl(215, 38%, 22%)'],
  ]);

  const dayGrad = applySvgAttrs(defs.append('linearGradient'), {
    id: `${idPrefix}-day-sky`,
    x1: '0%',
    y1: '0%',
    x2: '0%',
    y2: '100%',
  });
  appendGradientStops(dayGrad as unknown as SvgElementSelection, [
    ['0%', 'hsl(35, 76%, 56%)'],
    ['18%', 'hsl(44, 62%, 64%)'],
    ['40%', 'hsl(202, 66%, 54%)'],
    ['75%', 'hsl(212, 68%, 48%)'],
    ['100%', 'hsl(218, 64%, 40%)'],
  ]);

  const depthGrad = applySvgAttrs(defs.append('radialGradient'), {
    id: `${idPrefix}-center-depth`,
    cx: '50%',
    cy: '50%',
    r: '50%',
  });
  appendGradientStops(depthGrad as unknown as SvgElementSelection, [
    ['0%', 'hsla(222, 30%, 6%, 0.45)'],
    ['55%', 'hsla(222, 30%, 6%, 0.12)'],
    ['100%', 'hsla(222, 30%, 6%, 0)'],
  ]);

  const hatch = applySvgAttrs(defs.append('pattern'), {
    id: `${idPrefix}-blocked-hatch`,
    width: 8,
    height: 8,
    patternUnits: 'userSpaceOnUse',
    patternTransform: 'rotate(45)',
  });
  applySvgAttrs(hatch.append('rect'), {
    width: 8,
    height: 8,
    fill: blockedSwatch.fill,
    'fill-opacity': 0.82,
  });
  applySvgAttrs(hatch.append('line'), {
    x1: 0,
    y1: 0,
    x2: 0,
    y2: 8,
    stroke: blockedSwatch.stroke,
    'stroke-width': 2,
    'stroke-opacity': 0.45,
  });
}

/**
 * Renders the central 24-hour watch-style SunCalc day/night sky face:
 * midnight (00:00) at top, noon (12:00) at bottom, with sunrise/sunset rotating the horizon.
 */
export function drawClockFace(g: SvgGroupSelection, options: ClockFaceOptions): void {
  const { idPrefix, radius, use24HourClock } = options;
  const sunriseAngle = minuteToRadians(normalizeHour(options.sunriseHour) * 60);
  const sunsetAngle = minuteToRadians(normalizeHour(options.sunsetHour) * 60);
  const dayEndAngle = sunsetAngle >= sunriseAngle ? sunsetAngle : sunsetAngle + Math.PI * 2;
  const nightEndAngle = sunriseAngle >= sunsetAngle ? sunriseAngle : sunriseAngle + Math.PI * 2;

  const faceGroup = applySvgAttrs(g.append('g'), {
    class: 'clock-face',
    'data-testid': 'clock-face',
  });

  const makeWedge = (start: number, end: number) =>
    d3.arc<null>().innerRadius(0).outerRadius(radius).startAngle(start).endAngle(end)(null) ?? '';

  applySvgAttrs(faceGroup.append('path'), {
    d: makeWedge(sunsetAngle, nightEndAngle),
    fill: `url(#${idPrefix}-night-sky)`,
    class: 'sky-night',
  });
  applySvgAttrs(faceGroup.append('path'), {
    d: makeWedge(sunriseAngle, dayEndAngle),
    fill: `url(#${idPrefix}-day-sky)`,
    class: 'sky-day',
  });

  // Night crescent moon + stars
  const nightSpan = nightEndAngle - sunsetAngle;
  const nightMidAngle = sunsetAngle + nightSpan / 2;
  const moonPos = clockAngleToCartesian(nightMidAngle, radius * 0.48);
  const moonR = radius * 0.088;

  applySvgAttrs(faceGroup.append('circle'), {
    cx: moonPos.x,
    cy: moonPos.y,
    r: moonR,
    fill: 'hsl(50, 75%, 88%)',
    class: 'moon',
  });
  applySvgAttrs(faceGroup.append('circle'), {
    cx: moonPos.x + moonR * 0.52,
    cy: moonPos.y - moonR * 0.28,
    r: moonR * 0.84,
    fill: 'hsl(228, 50%, 11%)',
    class: 'moon-shadow',
  });

  const maxNightOffset = Math.max(0.2, nightSpan / 2 - 0.16);
  const starSeeds = [
    [-0.68, 0.46, 1.4],
    [0.42, 0.5, 1.3],
    [-0.35, 0.34, 1.1],
    [0.72, 0.38, 1.0],
    [-0.18, 0.54, 0.9],
    [0.24, 0.36, 0.85],
    [-0.82, 0.4, 0.8],
    [0.58, 0.52, 0.75],
    [-0.52, 0.56, 0.7],
    [0.12, 0.48, 0.65],
  ] as const;

  starSeeds.forEach(([frac, dist, r], idx) => {
    const pos = clockAngleToCartesian(nightMidAngle + frac * maxNightOffset, dist * radius);
    const fill =
      idx < 3
        ? 'hsla(50, 85%, 92%, 0.78)'
        : idx < 6
          ? 'hsla(45, 75%, 88%, 0.52)'
          : 'hsla(40, 65%, 82%, 0.34)';
    applySvgAttrs(faceGroup.append('circle'), { cx: pos.x, cy: pos.y, r, fill, class: 'sky-star' });
  });

  // Day sun + corona rays + clouds
  const daySpan = dayEndAngle - sunriseAngle;
  const dayMidAngle = sunriseAngle + daySpan / 2;
  const sunPos = clockAngleToCartesian(dayMidAngle, radius * 0.48);
  const sunR = radius * 0.065;

  applySvgAttrs(faceGroup.append('circle'), {
    cx: sunPos.x,
    cy: sunPos.y,
    r: sunR * 2.8,
    fill: 'hsla(45, 92%, 65%, 0.12)',
    class: 'sun-outer-glow',
  });
  applySvgAttrs(faceGroup.append('circle'), {
    cx: sunPos.x,
    cy: sunPos.y,
    r: sunR * 1.75,
    fill: 'hsla(45, 92%, 62%, 0.24)',
    class: 'sun-glow',
  });
  applySvgAttrs(faceGroup.append('circle'), {
    cx: sunPos.x,
    cy: sunPos.y,
    r: sunR,
    fill: 'hsl(48, 95%, 72%)',
    stroke: 'hsla(45, 90%, 84%, 0.6)',
    'stroke-width': 0.6,
    class: 'sun-disc',
  });

  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    applySvgAttrs(faceGroup.append('line'), {
      x1: sunPos.x + Math.cos(a) * sunR * 1.45,
      y1: sunPos.y + Math.sin(a) * sunR * 1.45,
      x2: sunPos.x + Math.cos(a) * sunR * 2.65,
      y2: sunPos.y + Math.sin(a) * sunR * 2.65,
      stroke: 'hsla(48, 92%, 78%, 0.55)',
      'stroke-width': 0.7,
      'stroke-linecap': 'round',
      class: 'sun-ray',
    });
  }

  const maxDayOffset = Math.max(0.2, daySpan / 2 - 0.18);
  const cloudGroup = applySvgAttrs(faceGroup.append('g'), { class: 'sky-clouds', opacity: 0.2 });
  for (const [frac, dist, rx, ry] of [
    [-0.45, 0.36, 0.11, 0.028],
    [0.48, 0.52, 0.095, 0.024],
    [-0.18, 0.5, 0.085, 0.022],
    [0.25, 0.38, 0.08, 0.022],
  ] as const) {
    const pos = clockAngleToCartesian(dayMidAngle + frac * maxDayOffset, dist * radius);
    applySvgAttrs(cloudGroup.append('ellipse'), {
      cx: pos.x,
      cy: pos.y,
      rx: rx * radius,
      ry: ry * radius,
      fill: '#FFFFFF',
    });
  }

  // Sunrise & sunset horizon markers
  for (const [angle, color, cls] of [
    [sunriseAngle, 'rgba(251, 191, 36, 0.7)', 'horizon-sunrise'],
    [sunsetAngle, 'rgba(129, 140, 248, 0.7)', 'horizon-sunset'],
  ] as const) {
    const inner = clockAngleToCartesian(angle, radius * 0.76);
    const outer = clockAngleToCartesian(angle, radius);
    applySvgAttrs(faceGroup.append('line'), {
      x1: inner.x,
      y1: inner.y,
      x2: outer.x,
      y2: outer.y,
      stroke: color,
      'stroke-width': 1.4,
      'stroke-linecap': 'round',
      class: `horizon-marker ${cls}`,
    });
  }

  // Depth overlay, perimeter rim, and even-hour labels
  applySvgAttrs(faceGroup.append('circle'), {
    r: radius,
    fill: `url(#${idPrefix}-center-depth)`,
    'pointer-events': 'none',
  });
  applySvgAttrs(faceGroup.append('circle'), {
    r: radius,
    fill: 'none',
    stroke: 'rgba(255, 255, 255, 0.18)',
    'stroke-width': 1.5,
  });

  const labelRadius = radius - 13;
  const cardinalHours = new Set([0, 6, 12, 18]);
  faceGroup
    .selectAll('.clock-hour-label')
    .data(Array.from({ length: 12 }, (_, idx) => idx * 2))
    .join('text')
    .attr('class', 'clock-hour-label')
    .attr('x', (h) => clockAngleToCartesian(minuteToRadians(h * 60), labelRadius).x)
    .attr('y', (h) => clockAngleToCartesian(minuteToRadians(h * 60), labelRadius).y)
    .attr('text-anchor', 'middle')
    .attr('dominant-baseline', 'central')
    .attr('fill', (h) =>
      cardinalHours.has(h) ? 'rgba(255, 255, 255, 0.94)' : 'rgba(255, 255, 255, 0.68)',
    )
    .attr('font-size', (h) => (cardinalHours.has(h) ? '9.5px' : '8.5px'))
    .attr('font-weight', (h) => (cardinalHours.has(h) ? '700' : '500'))
    .attr('pointer-events', 'none')
    .text((h) => formatHourFaceLabel(h, use24HourClock));
}

/**
 * Renders 24 perimeter hour ticks around the central clock face.
 */
export function drawHourTicks(g: SvgGroupSelection, radius: number, use24HourClock: boolean): void {
  const cardinalHours = new Set([0, 6, 12, 18]);
  const ticksGroup = g.append('g').attr('class', 'clock-hour-ticks');

  for (let h = 0; h < 24; h++) {
    const angle = minuteToRadians(h * 60);
    const isCardinal = cardinalHours.has(h);
    const start = clockAngleToCartesian(angle, radius + 1.5);
    const end = clockAngleToCartesian(angle, radius + (isCardinal ? 7.5 : 4.5));
    const tickGroup = ticksGroup.append('g').attr('class', 'clock-tick-group');
    applySvgAttrs(tickGroup.append('line'), {
      x1: start.x,
      y1: start.y,
      x2: end.x,
      y2: end.y,
      stroke: isCardinal ? 'rgba(255, 255, 255, 0.42)' : 'rgba(255, 255, 255, 0.16)',
      'stroke-width': isCardinal ? 1.8 : 1,
      'stroke-linecap': 'round',
    });
    tickGroup.append('title').text(formatClockMinute(h * 60, use24HourClock));
  }
}

/**
 * Renders the live current-time indicator hand extending past the outermost ring.
 */
export function drawCurrentTimeHand(
  g: SvgGroupSelection,
  outerExtent: number,
  currentTime: Date,
  use24HourClock: boolean,
): void {
  const minutes = currentTime.getHours() * 60 + currentTime.getMinutes();
  const tip = clockAngleToCartesian(minuteToRadians(minutes), outerExtent);
  const handGroup = applySvgAttrs(g.append('g'), {
    class: 'clock-time-hand',
    'data-testid': 'clock-time-hand',
    'pointer-events': 'none',
    'aria-label': `Current time: ${formatClockMinute(minutes, use24HourClock)}`,
  });

  applySvgAttrs(handGroup.append('line'), {
    x1: 0,
    y1: 0,
    x2: tip.x,
    y2: tip.y,
    stroke: 'rgba(248, 113, 113, 0.9)',
    'stroke-width': 2,
    'stroke-linecap': 'round',
  });
  applySvgAttrs(handGroup.append('circle'), { cx: tip.x, cy: tip.y, r: 3.5, fill: '#F87171' });
  applySvgAttrs(handGroup.append('circle'), {
    r: 4,
    fill: '#F87171',
    stroke: '#0F172A',
    'stroke-width': 1.2,
  });
}
