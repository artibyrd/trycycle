import * as d3 from 'd3';
import {
  blockToContinuousArc,
  minuteToRadians,
  pointToMinute,
  type ColorSwatch,
  type ContinuousArcGeometry,
  type ThemeSurface,
} from '@trycycle/shared';
import { formatClockMinute } from '@/utils/timeFormat';

export { formatClockMinute };

/**
 * Rotates the 24-hour solar watch face by 180° (π rad) so high noon (12:00 / 12p) sits at top,
 * sunset (18:00 / 6p) on the right, midnight (00:00 / 12a) at bottom, and sunrise (06:00 / 6a) on the left.
 */
export const SOLAR_CLOCK_OFFSET_RAD = Math.PI;

export function solarMinuteToRadians(minute: number): number {
  return (minuteToRadians(minute) + SOLAR_CLOCK_OFFSET_RAD) % (Math.PI * 2);
}

export function solarBlockArc(startMinute: number, endMinute: number): ContinuousArcGeometry {
  const base = blockToContinuousArc(startMinute, endMinute);
  return {
    ...base,
    startAngle: base.startAngle + SOLAR_CLOCK_OFFSET_RAD,
    endAngle: base.endAngle + SOLAR_CLOCK_OFFSET_RAD,
    midAngle: base.midAngle + SOLAR_CLOCK_OFFSET_RAD,
  };
}

export function solarPointToMinute(x: number, y: number, step = 15): number {
  return pointToMinute(-x, -y, step);
}

export type SvgGroupSelection = d3.Selection<SVGGElement, unknown, null, undefined>;
type SvgElementSelection = d3.Selection<SVGElement, unknown, null, undefined>;

export interface ClockDefsOptions {
  idPrefix: string;
  blockedSwatch: ColorSwatch;
  theme?: ThemeSurface;
}

export interface ClockFaceOptions {
  idPrefix: string;
  radius: number;
  sunriseHour: number;
  sunsetHour: number;
  use24HourClock: boolean;
  theme?: ThemeSurface;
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
 * Renders the D1-A Machined Titanium Rim recessed track well:
 * opaque sunken cavity, directional top-left inner shading, outer specular rim catch-light,
 * and chamfered inner lip so open gaps sit recessed while scheduled blocks rise crisply.
 */
export function drawRecessedTrackWell(
  group: SvgGroupSelection,
  innerR: number,
  outerR: number,
  idPrefix: string,
  theme: ThemeSurface = 'dark',
): void {
  const isLight = theme === 'light';
  const midR = (innerR + outerR) / 2;
  const trackW = Math.max(1, outerR - innerR);
  const wellGroup = applySvgAttrs(group.append('g'), {
    class: 'clock-recessed-well',
    'data-testid': 'clock-recessed-well',
    'pointer-events': 'none',
  });

  // Outer machined rim halo
  applySvgAttrs(wellGroup.append('circle'), {
    r: outerR + 1.8,
    fill: 'none',
    stroke: isLight ? 'rgba(255, 255, 255, 0.6)' : 'rgba(203, 213, 225, 0.24)',
    'stroke-width': 1.4,
  });

  // Opaque sunken track floor
  applySvgAttrs(wellGroup.append('circle'), {
    r: midR,
    fill: 'none',
    stroke: isLight ? '#E3DCD4' : '#080A10',
    'stroke-width': trackW,
  });

  // Directional top-left -> bottom-right cavity shading
  applySvgAttrs(wellGroup.append('circle'), {
    r: midR,
    fill: 'none',
    stroke: `url(#${idPrefix}-well-shade)`,
    'stroke-width': trackW,
  });

  // Subtle recessed inner-wall cast shadow along outer perimeter
  applySvgAttrs(wellGroup.append('circle'), {
    r: Math.max(1, outerR - 3),
    fill: 'none',
    stroke: isLight ? 'rgba(35, 24, 18, 0.08)' : 'rgba(0, 0, 0, 0.72)',
    'stroke-width': 6,
  });

  // Outer & inner machined bevel catch-lights
  applySvgAttrs(wellGroup.append('circle'), {
    r: Math.max(1, outerR - 0.6),
    fill: 'none',
    stroke: `url(#${idPrefix}-outer-lip)`,
    'stroke-width': 2.1,
  });
  applySvgAttrs(wellGroup.append('circle'), {
    r: innerR + 0.6,
    fill: 'none',
    stroke: `url(#${idPrefix}-inner-lip)`,
    'stroke-width': 1.8,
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
 * Computes concentric ring radii filling the available SVG radius proportionally
 * for 0..3 outer comparison rings without artificial pixel ceilings.
 */
export function computeRingLayout(size: number, outerRingCount: number): RingLayout {
  // Reserve 44px perimeter headroom so outer bezel + 06:00/18:00 cardinal labels never clip inside viewBox
  const maxRadius = Math.max(84, size / 2 - 44);
  const clampedOuter = Math.min(3, Math.max(0, outerRingCount));
  const clockRatios = [0.57, 0.48, 0.42, 0.37] as const;
  const clockRadius = Math.max(54, maxRadius * (clockRatios[clampedOuter] ?? 0.57));
  const clockGap = Math.max(8, Math.round(maxRadius * 0.04));
  const ringGap = Math.max(5, Math.round(maxRadius * 0.024));
  const available = Math.max(44, maxRadius - clockRadius - clockGap);

  let innerRingWidth: number;
  let outerRingWidth: number;
  if (clampedOuter === 0) {
    innerRingWidth = available;
    outerRingWidth = 0;
  } else {
    const unit = (available - clampedOuter * ringGap) / (1.45 + clampedOuter * 0.85);
    innerRingWidth = Math.max(24, unit * 1.45);
    outerRingWidth = Math.max(14, unit * 0.85);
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

function formatHourFaceLabel(hour: number, use24Hour: boolean): string {
  if (use24Hour) return String(hour);
  const h12 = hour === 0 ? 12 : hour > 12 ? hour - 12 : hour;
  return `${h12}${hour >= 12 ? 'p' : 'a'}`;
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
  const { idPrefix, blockedSwatch, theme = 'dark' } = options;
  const isLight = theme === 'light';
  const defs = svg.append('defs');

  // Night sky gradient (bottom half: twilight horizon at top -> deep carbon night at bottom)
  const nightGrad = applySvgAttrs(defs.append('linearGradient'), {
    id: `${idPrefix}-night-sky`,
    x1: '0%',
    y1: '0%',
    x2: '0%',
    y2: '100%',
  });
  appendGradientStops(
    nightGrad as unknown as SvgElementSelection,
    isLight
      ? [
          ['0%', '#293245'],
          ['55%', '#1B2230'],
          ['100%', '#111621'],
        ]
      : [
          ['0%', '#171C29'],
          ['55%', '#0F131C'],
          ['100%', '#090B11'],
        ],
  );

  // Day sky gradient (top half: zenith cerulean -> warm solar amber horizon)
  const dayGrad = applySvgAttrs(defs.append('linearGradient'), {
    id: `${idPrefix}-day-sky`,
    x1: '0%',
    y1: '0%',
    x2: '0%',
    y2: '100%',
  });
  appendGradientStops(
    dayGrad as unknown as SvgElementSelection,
    isLight
      ? [
          ['0%', '#2468A0'],
          ['55%', '#4993C4'],
          ['86%', '#D99E57'],
          ['100%', '#DE8E45'],
        ]
      : [
          ['0%', '#1C4D7A'],
          ['55%', '#2B6E9E'],
          ['86%', '#A8743F'],
          ['100%', '#C97B36'],
        ],
  );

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
    'fill-opacity': 1,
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

  // D1-A Machined Titanium Rim sunken depth gradients & soft raised-block drop shadow
  const wellShade = applySvgAttrs(defs.append('linearGradient'), {
    id: `${idPrefix}-well-shade`,
    x1: '15%',
    y1: '10%',
    x2: '85%',
    y2: '90%',
  });
  appendGradientStops(wellShade as unknown as SvgElementSelection, [
    ['0%', isLight ? 'rgba(35, 24, 18, 0.12)' : 'rgba(0, 0, 0, 0.62)'],
    ['50%', 'rgba(0, 0, 0, 0)'],
    ['100%', isLight ? 'rgba(255, 255, 255, 0.28)' : 'rgba(180, 196, 230, 0.07)'],
  ]);

  const outerLip = applySvgAttrs(defs.append('linearGradient'), {
    id: `${idPrefix}-outer-lip`,
    x1: '15%',
    y1: '10%',
    x2: '85%',
    y2: '90%',
  });
  appendGradientStops(outerLip as unknown as SvgElementSelection, [
    ['0%', isLight ? 'rgba(38, 28, 22, 0.28)' : 'rgba(0, 0, 0, 0.92)'],
    ['52%', isLight ? 'rgba(38, 28, 22, 0.08)' : 'rgba(0, 0, 0, 0.3)'],
    ['100%', isLight ? 'rgba(255, 255, 255, 0.78)' : 'rgba(226, 232, 240, 0.42)'],
  ]);

  const innerLip = applySvgAttrs(defs.append('linearGradient'), {
    id: `${idPrefix}-inner-lip`,
    x1: '15%',
    y1: '10%',
    x2: '85%',
    y2: '90%',
  });
  appendGradientStops(innerLip as unknown as SvgElementSelection, [
    ['0%', isLight ? 'rgba(255, 255, 255, 0.72)' : 'rgba(226, 232, 240, 0.36)'],
    ['50%', 'rgba(255, 255, 255, 0.04)'],
    ['100%', isLight ? 'rgba(38, 28, 22, 0.22)' : 'rgba(0, 0, 0, 0.85)'],
  ]);

  const dialChamfer = applySvgAttrs(defs.append('linearGradient'), {
    id: `${idPrefix}-dial-chamfer`,
    x1: '15%',
    y1: '10%',
    x2: '85%',
    y2: '90%',
  });
  appendGradientStops(dialChamfer as unknown as SvgElementSelection, [
    ['0%', isLight ? 'rgba(35, 25, 20, 0.24)' : 'rgba(0, 0, 0, 0.88)'],
    ['100%', isLight ? 'rgba(255, 255, 255, 0.8)' : 'rgba(226, 232, 240, 0.28)'],
  ]);

  const dialRecess = applySvgAttrs(defs.append('radialGradient'), {
    id: `${idPrefix}-dial-recess`,
    cx: '50%',
    cy: '50%',
    r: '50%',
  });
  appendGradientStops(dialRecess as unknown as SvgElementSelection, [
    ['66%', 'rgba(0, 0, 0, 0)'],
    ['90%', 'rgba(6, 8, 14, 0.28)'],
    ['100%', 'rgba(4, 6, 12, 0.56)'],
  ]);

  const blockShadow = applySvgAttrs(defs.append('filter'), {
    id: `${idPrefix}-block-soft`,
    x: '-18%',
    y: '-18%',
    width: '136%',
    height: '136%',
  });
  applySvgAttrs(blockShadow.append('feDropShadow'), {
    dx: 0,
    dy: 2,
    stdDeviation: 2.4,
    'flood-color': '#000000',
    'flood-opacity': isLight ? 0.18 : 0.65,
  });
}

/**
 * Renders the central 24-hour solar watch-style SunCalc day/night sky face:
 * high noon (12:00 / 12p) at top, sunset (18:00 / 6p) on right,
 * midnight (00:00 / 12a) at bottom, and sunrise (06:00 / 6a) on left.
 */
export function drawClockFace(g: SvgGroupSelection, options: ClockFaceOptions): void {
  const { idPrefix, radius, use24HourClock } = options;
  const sunriseAngle = solarMinuteToRadians(normalizeHour(options.sunriseHour) * 60);
  const sunsetAngle = solarMinuteToRadians(normalizeHour(options.sunsetHour) * 60);
  const dayEndAngle = sunsetAngle >= sunriseAngle ? sunsetAngle : sunsetAngle + Math.PI * 2;
  const nightEndAngle = sunriseAngle >= sunsetAngle ? sunriseAngle : sunriseAngle + Math.PI * 2;

  const isLight = (options.theme ?? 'dark') === 'light';

  const faceGroup = applySvgAttrs(g.append('g'), {
    class: 'clock-face',
    'data-testid': 'clock-face',
  });

  // Recessed chamfer lip housing around the central solar watch face
  applySvgAttrs(faceGroup.append('circle'), {
    r: radius + 5,
    fill: isLight ? '#DDD5CC' : '#1A202D',
    stroke: `url(#${idPrefix}-dial-chamfer)`,
    'stroke-width': 1.8,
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

  // Depth overlay, recessed inner vignette, perimeter rim, and even-hour labels
  applySvgAttrs(faceGroup.append('circle'), {
    r: radius,
    fill: `url(#${idPrefix}-center-depth)`,
    'pointer-events': 'none',
  });
  applySvgAttrs(faceGroup.append('circle'), {
    r: radius,
    fill: `url(#${idPrefix}-dial-recess)`,
    'pointer-events': 'none',
  });
  applySvgAttrs(faceGroup.append('circle'), {
    r: radius,
    fill: 'none',
    stroke: isLight ? 'rgba(15, 17, 21, 0.22)' : 'rgba(255, 255, 255, 0.24)',
    'stroke-width': 1.5,
  });

  const labelRadius = radius - Math.max(14, Math.round(radius * 0.115));
  const cardinalFont = `${Math.max(10, Math.min(13, Math.round(radius * 0.088)))}px`;
  const regularFont = `${Math.max(9, Math.min(11, Math.round(radius * 0.072)))}px`;
  const cardinalHours = new Set([0, 6, 12, 18]);
  faceGroup
    .selectAll('.clock-hour-label')
    .data(Array.from({ length: 12 }, (_, idx) => idx * 2))
    .join('text')
    .attr('class', 'clock-hour-label')
    .attr('x', (h) => clockAngleToCartesian(solarMinuteToRadians(h * 60), labelRadius).x)
    .attr('y', (h) => clockAngleToCartesian(solarMinuteToRadians(h * 60), labelRadius).y)
    .attr('text-anchor', 'middle')
    .attr('dominant-baseline', 'central')
    .attr('font-family', 'var(--font-mono)')
    .attr('fill', (h) =>
      cardinalHours.has(h) ? 'rgba(255, 255, 255, 0.96)' : 'rgba(255, 255, 255, 0.68)',
    )
    .attr('font-size', (h) => (cardinalHours.has(h) ? cardinalFont : regularFont))
    .attr('font-weight', (h) => (cardinalHours.has(h) ? '700' : '500'))
    .attr('pointer-events', 'none')
    .text((h) => formatHourFaceLabel(h, use24HourClock));
}

/**
 * Renders the Velodrome Carbon precision outer telemetry bezel and 4 cardinal callouts
 * (12P · NOON / 6P / 12A / 6A or 24h equivalents) outside the outermost ring.
 */
export function drawOuterTelemetryBezel(
  g: SvgGroupSelection,
  outerExtent: number,
  use24HourClock: boolean,
  theme: ThemeSurface = 'dark',
): void {
  const isLight = theme === 'light';
  const accent = isLight ? '#E0440F' : '#FF551A';
  const mutedInk = isLight ? '#525967' : '#98A1B3';

  const bezelGroup = applySvgAttrs(g.append('g'), {
    class: 'clock-telemetry-bezel',
    'data-testid': 'clock-telemetry-bezel',
    'pointer-events': 'none',
  });

  applySvgAttrs(bezelGroup.append('circle'), {
    r: outerExtent + 8,
    fill: 'none',
    stroke: accent,
    'stroke-opacity': isLight ? 0.3 : 0.28,
    'stroke-width': 1.15,
  });

  const callouts: ReadonlyArray<{
    hour: number;
    label: string;
    radiusOffset: number;
    anchor: 'middle' | 'start' | 'end';
  }> = use24HourClock
    ? [
        { hour: 12, label: '12:00 · NOON', radiusOffset: 18, anchor: 'middle' },
        { hour: 18, label: '18:00', radiusOffset: 12, anchor: 'start' },
        { hour: 0, label: '00:00', radiusOffset: 18, anchor: 'middle' },
        { hour: 6, label: '06:00', radiusOffset: 12, anchor: 'end' },
      ]
    : [
        { hour: 12, label: '12P · NOON', radiusOffset: 18, anchor: 'middle' },
        { hour: 18, label: '6P', radiusOffset: 12, anchor: 'start' },
        { hour: 0, label: '12A', radiusOffset: 18, anchor: 'middle' },
        { hour: 6, label: '6A', radiusOffset: 12, anchor: 'end' },
      ];

  for (const { hour, label, radiusOffset, anchor } of callouts) {
    const pos = clockAngleToCartesian(solarMinuteToRadians(hour * 60), outerExtent + radiusOffset);
    applySvgAttrs(bezelGroup.append('text'), {
      x: pos.x,
      y: pos.y,
      'text-anchor': anchor,
      'dominant-baseline': 'central',
      'font-family': 'var(--font-mono)',
      'font-size': '9.5px',
      'font-weight': '700',
      'letter-spacing': '0.05em',
      fill: hour === 12 ? accent : mutedInk,
    }).text(label);
  }
}

/**
 * Renders 24 perimeter hour ticks around the central clock face with Race Orange cardinals.
 */
export function drawHourTicks(
  g: SvgGroupSelection,
  radius: number,
  use24HourClock: boolean,
  theme: ThemeSurface = 'dark',
): void {
  const isLight = theme === 'light';
  const accent = isLight ? '#E0440F' : '#FF551A';
  const minorStroke = isLight ? 'rgba(15, 17, 21, 0.34)' : 'rgba(255, 255, 255, 0.26)';
  const cardinalHours = new Set([0, 6, 12, 18]);
  const ticksGroup = g.append('g').attr('class', 'clock-hour-ticks');

  for (let h = 0; h < 24; h++) {
    const angle = solarMinuteToRadians(h * 60);
    const isCardinal = cardinalHours.has(h);
    const start = clockAngleToCartesian(angle, radius + 1.5);
    const end = clockAngleToCartesian(angle, radius + (isCardinal ? 7.5 : 4.5));
    const tickGroup = ticksGroup.append('g').attr('class', 'clock-tick-group');
    applySvgAttrs(tickGroup.append('line'), {
      x1: start.x,
      y1: start.y,
      x2: end.x,
      y2: end.y,
      stroke: isCardinal ? accent : minorStroke,
      'stroke-width': isCardinal ? 2 : 1.1,
      'stroke-linecap': 'round',
    });
    tickGroup.append('title').text(formatClockMinute(h * 60, use24HourClock));
  }
}

function formatRemainingDay(remainingMinutes: number): string {
  const safe = Math.max(0, Math.round(remainingMinutes));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  if (h === 0) return `${m}m left`;
  if (m === 0) return `${h}h left`;
  return `${h}h ${m}m left`;
}

/**
 * Renders the Velodrome Carbon Race Orange current-time indicator hand and center telemetry pill.
 */
export function drawCurrentTimeHand(
  g: SvgGroupSelection,
  outerExtent: number,
  currentTime: Date,
  use24HourClock: boolean,
  theme: ThemeSurface = 'dark',
): void {
  const isLight = theme === 'light';
  const accent = isLight ? '#E0440F' : '#FF551A';
  const pillFill = isLight ? '#FFFFFF' : '#0B0C0F';
  const pillInk = isLight ? '#0F1115' : '#FFFFFF';
  const ringStroke = isLight ? '#F3F4F6' : '#0B0C0F';

  const minutes = currentTime.getHours() * 60 + currentTime.getMinutes();
  const formattedNow = formatClockMinute(minutes, use24HourClock);
  const remainingText = formatRemainingDay(1440 - minutes);
  const angle = solarMinuteToRadians(minutes);
  const tip = clockAngleToCartesian(angle, outerExtent);

  const handGroup = applySvgAttrs(g.append('g'), {
    class: 'clock-time-hand',
    'data-testid': 'clock-time-hand',
    'pointer-events': 'none',
    'aria-label': `Current time: ${formattedNow}`,
  });

  applySvgAttrs(handGroup.append('line'), {
    x1: 0,
    y1: 0,
    x2: tip.x,
    y2: tip.y,
    stroke: accent,
    'stroke-width': 2.2,
    'stroke-linecap': 'round',
  });
  applySvgAttrs(handGroup.append('circle'), {
    cx: tip.x,
    cy: tip.y,
    r: 4,
    fill: accent,
    stroke: ringStroke,
    'stroke-width': 1.4,
  });

  // Velodrome Carbon center telemetry hub pill
  const hubGroup = applySvgAttrs(handGroup.append('g'), {
    class: 'clock-telemetry-hub',
    'data-testid': 'clock-telemetry-hub',
  });
  applySvgAttrs(hubGroup.append('rect'), {
    x: -38,
    y: -19,
    width: 76,
    height: 38,
    rx: 9,
    fill: pillFill,
    stroke: accent,
    'stroke-width': 1.5,
  });
  applySvgAttrs(hubGroup.append('text'), {
    y: -4,
    'text-anchor': 'middle',
    'dominant-baseline': 'central',
    'font-family': 'var(--font-mono)',
    'font-size': '12px',
    'font-weight': '700',
    fill: pillInk,
  }).text(formattedNow);
  applySvgAttrs(hubGroup.append('text'), {
    y: 10,
    'text-anchor': 'middle',
    'dominant-baseline': 'central',
    'font-family': 'var(--font-mono)',
    'font-size': '8.5px',
    'font-weight': '600',
    fill: accent,
  }).text(remainingText);
}
