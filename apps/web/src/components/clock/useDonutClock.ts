import { onMounted, onUnmounted, ref, watch, type Ref } from 'vue';
import * as d3 from 'd3';
import {
  computeClampedMove,
  computeClampedResize,
  durationMinutes,
  findOpenGaps,
  resolveBlockVisualStyle,
  type DonutLens,
  type MuscleGroup,
  type MusclePalette,
  type ResolvedComparisonRing,
  type ThemeSurface,
  type TimeBlock,
  type TimeInterval,
} from '@trycycle/shared';
import {
  appendClockDefs,
  applySvgAttrs,
  clockAngleToCartesian,
  computeRingLayout,
  drawClockFace,
  drawCurrentTimeHand,
  drawHourTicks,
  drawOuterTelemetryBezel,
  drawRingTrack,
  formatClockMinute,
  makeArcGen,
  solarBlockArc,
  solarPointToMinute,
  type RingLayout,
  type SvgGroupSelection,
} from './clockFace';

export type ClockHoverInfo =
  | { kind: 'block'; block: TimeBlock; ringLabel: string; isComparison: boolean }
  | { kind: 'gap'; gap: TimeInterval };

export interface ClockDragPreview {
  blockId: string;
  label: string;
  mode: 'move' | 'resize-start' | 'resize-end';
  startMinute: number;
  endMinute: number;
  clamped: boolean;
}

export interface UseDonutClockOptions {
  containerRef: Ref<HTMLElement | null>;
  blocks: Ref<readonly TimeBlock[]>;
  comparisonRings: Ref<readonly ResolvedComparisonRing[]>;
  palette: Ref<MusclePalette>;
  theme?: Ref<ThemeSurface>;
  lens: Ref<DonutLens>;
  use24HourClock: Ref<boolean>;
  sunriseHour: Ref<number>;
  sunsetHour: Ref<number>;
  showTimeIndicator: Ref<boolean>;
  selectedBlockId: Ref<string | null>;
  highlightedMuscle?: Ref<MuscleGroup | null>;
  ringLabel?: Ref<string>;
  gapActionHint?: string;
  includeStatusInAria?: boolean;
  clockAriaLabel?: string;
  onSelectBlock: (block: TimeBlock) => void;
  onSelectGap: (gap: TimeInterval) => void;
  onCommitMoveOrResize: (blockId: string, startMinute: number, endMinute: number) => void;
}

interface ActivePointerDrag {
  block: TimeBlock;
  mode: 'move' | 'resize-start' | 'resize-end';
  pointerId: number;
  captureTarget: Element | null;
  startX: number;
  startY: number;
  initialMinute: number;
  activated: boolean;
  preview: ClockDragPreview;
}

type HandleTarget = { block: TimeBlock; startAngle: number; endAngle: number; stroke: string };

const DRAG_THRESHOLD_PX = 5;
const OUTER_RING_OPACITIES = [0.62, 0.46, 0.34] as const;
let clockInstanceSeq = 0;

function tryPointerCapture(el: Element | null, pointerId: number, acquire: boolean): void {
  const fn = acquire ? el?.setPointerCapture : el?.releasePointerCapture;
  if (!el || typeof fn !== 'function') return;
  try {
    fn.call(el, pointerId);
  } catch {
    // Ignore when environment lacks pointer capture
  }
}

const onActivateKey = (action: () => void) => (event: KeyboardEvent) => {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    action();
  }
};

export function useDonutClock(options: UseDonutClockOptions) {
  const idPrefix = `trycycle-clock-${++clockInstanceSeq}`;
  const hoveredItem = ref<ClockHoverInfo | null>(null);
  const dragPreview = ref<ClockDragPreview | null>(null);
  const currentTime = ref<Date>(new Date());

  let resizeObserver: ResizeObserver | null = null;
  let timeTimer: number | null = null;
  let currentSvgElement: SVGSVGElement | null = null;
  let currentViewSize = 480;
  let activeDrag: ActivePointerDrag | null = null;
  let suppressNextClick = false;
  let hoveredBlockId: string | null = null;

  const setBlockHover = (block: TimeBlock, ringLabel: string, isComparison: boolean) =>
    (hoveredItem.value = { kind: 'block', block, ringLabel, isComparison });

  function clientToSvgCenter(clientX: number, clientY: number): { x: number; y: number } | null {
    const rect = currentSvgElement?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return null;
    const half = currentViewSize / 2;
    return {
      x: (clientX - rect.left) * (currentViewSize / rect.width) - half,
      y: (clientY - rect.top) * (currentViewSize / rect.height) - half,
    };
  }

  function toggleWindowPointerListeners(attach: boolean): void {
    const fn = attach ? window.addEventListener : window.removeEventListener;
    fn('pointermove', handleWindowPointerMove);
    fn('pointerup', handleWindowPointerEnd);
    fn('pointercancel', handleWindowPointerEnd);
  }

  function releaseActiveDrag(commit: boolean): void {
    const drag = activeDrag;
    if (!drag) return;
    activeDrag = null;
    toggleWindowPointerListeners(false);
    tryPointerCapture(drag.captureTarget, drag.pointerId, false);

    const { activated, preview, block } = drag;
    dragPreview.value = null;
    if (!activated) return;

    suppressNextClick = true;
    window.setTimeout(() => (suppressNextClick = false), 0);
    if (
      commit &&
      (preview.startMinute !== block.startMinute || preview.endMinute !== block.endMinute)
    ) {
      options.onCommitMoveOrResize(block.id, preview.startMinute, preview.endMinute);
    }
    render();
  }

  function handleWindowPointerMove(event: PointerEvent): void {
    const drag = activeDrag;
    if (!drag || event.pointerId !== drag.pointerId) return;
    if (!drag.activated) {
      if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) <= DRAG_THRESHOLD_PX)
        return;
      drag.activated = true;
    }

    const pt = clientToSvgCenter(event.clientX, event.clientY);
    if (!pt) return;

    const res =
      drag.mode === 'move'
        ? computeClampedMove(
            drag.block,
            drag.block.startMinute + (solarPointToMinute(pt.x, pt.y, 1) - drag.initialMinute),
            options.blocks.value,
            15,
          )
        : computeClampedResize(
            drag.block,
            drag.mode === 'resize-start' ? 'start' : 'end',
            solarPointToMinute(pt.x, pt.y, 15),
            options.blocks.value,
            15,
            15,
          );

    const prev = drag.preview;
    const changed =
      res.startMinute !== prev.startMinute ||
      res.endMinute !== prev.endMinute ||
      res.clamped !== prev.clamped;

    drag.preview = {
      ...prev,
      startMinute: res.startMinute,
      endMinute: res.endMinute,
      clamped: res.clamped,
    };
    dragPreview.value = drag.preview;
    if (changed) render();
  }

  function handleWindowPointerEnd(event: PointerEvent): void {
    if (activeDrag?.pointerId === event.pointerId) releaseActiveDrag(event.type === 'pointerup');
  }

  function beginPointerDrag(
    event: PointerEvent,
    block: TimeBlock,
    mode: 'move' | 'resize-start' | 'resize-end',
  ): void {
    if (event.button !== 0) return;
    const pt = clientToSvgCenter(event.clientX, event.clientY);
    const captureTarget = event.currentTarget instanceof Element ? event.currentTarget : null;
    tryPointerCapture(captureTarget, event.pointerId, true);

    activeDrag = {
      block,
      mode,
      pointerId: event.pointerId,
      captureTarget,
      startX: event.clientX,
      startY: event.clientY,
      initialMinute: pt ? solarPointToMinute(pt.x, pt.y, 1) : block.startMinute,
      activated: false,
      preview: {
        blockId: block.id,
        label: block.label,
        mode,
        startMinute: block.startMinute,
        endMinute: block.endMinute,
        clamped: false,
      },
    };
    toggleWindowPointerListeners(true);
  }

  function drawComparisonRings(g: SvgGroupSelection, layout: RingLayout): number {
    let outermostRadius = layout.innerRingEnd;

    options.comparisonRings.value.slice(0, 3).forEach((ring, idx) => {
      const innerR =
        layout.innerRingEnd + layout.ringGap + idx * (layout.outerRingWidth + layout.ringGap);
      const outerR = innerR + layout.outerRingWidth;
      outermostRadius = outerR;
      const ringOpacity = OUTER_RING_OPACITIES[idx] ?? 0.34;

      const ringGroup = applySvgAttrs(g.append('g'), {
        class: `comparison-ring comparison-ring-${ring.preset}`,
        'data-testid': `comparison-ring-${ring.preset}`,
        'data-ring-preset': ring.preset,
        'aria-label': `Comparison ring: ${ring.label} (${ring.subtitle})`,
      });
      const isLight = (options.theme?.value ?? 'dark') === 'light';
      drawRingTrack(
        ringGroup,
        (innerR + outerR) / 2,
        layout.outerRingWidth,
        isLight ? 'rgba(15, 17, 21, 0.06)' : 'rgba(255, 255, 255, 0.055)',
      );

      const arcGen = makeArcGen(innerR, outerR, 0.008, 2.5);
      for (const block of ring.blocks) {
        const geom = solarBlockArc(block.startMinute, block.endMinute);
        if (geom.durationMinutes <= 0) continue;
        const style = resolveBlockVisualStyle(block, options.palette.value, options.lens.value);

        applySvgAttrs(ringGroup.append('path'), {
          d: arcGen(geom) ?? '',
          fill: style.hatched ? `url(#${idPrefix}-blocked-hatch)` : style.fill,
          'fill-opacity': Math.min(style.opacity, ringOpacity),
          stroke: style.stroke,
          'stroke-opacity': ringOpacity,
          'stroke-width': 1,
          'stroke-dasharray': style.dashed ? '3,2' : null,
          class: 'comparison-ring-arc',
        })
          .on('mouseenter', () => setBlockHover(block, `${ring.label} · ${ring.subtitle}`, true))
          .on('mouseleave', () => (hoveredItem.value = null));
      }
    });

    return outermostRadius;
  }

  function renderHandlesOverlay(g: SvgGroupSelection, midR: number, target: HandleTarget): void {
    g.selectAll('.resize-handles-layer').remove();
    const layer = g.append('g').attr('class', 'resize-handles-layer');
    for (const [mode, angle, name] of [
      ['resize-start', target.startAngle, 'start'],
      ['resize-end', target.endAngle, 'end'],
    ] as const) {
      const pos = clockAngleToCartesian(angle, midR);
      const isLight = (options.theme?.value ?? 'dark') === 'light';
      applySvgAttrs(layer.append('circle'), {
        cx: pos.x,
        cy: pos.y,
        r: 7,
        fill: isLight ? '#FFFFFF' : '#0B0C0F',
        stroke: target.stroke,
        'stroke-width': 2,
        class: `resize-handle resize-handle-${name}`,
        'data-testid': `resize-handle-${name}-${target.block.id}`,
        'aria-label': `Resize ${name} of ${target.block.label}`,
      })
        .style('cursor', 'ew-resize')
        .on('pointerdown', (event: PointerEvent) => {
          event.stopPropagation();
          beginPointerDrag(event, target.block, mode);
        });
    }
  }

  function drawInnerInteractiveRing(g: SvgGroupSelection, layout: RingLayout): void {
    const { innerRingStart: innerR, innerRingEnd: outerR } = layout;
    const midR = (innerR + outerR) / 2;
    const use24h = options.use24HourClock.value;

    const ringGroup = applySvgAttrs(g.append('g'), {
      class: 'interactive-ring',
      'data-testid': 'donut-interactive-ring',
    });
    const isLight = (options.theme?.value ?? 'dark') === 'light';
    const gapIdleFill = isLight ? 'rgba(15, 17, 21, 0.03)' : 'rgba(255, 255, 255, 0.035)';
    const gapHoverFill = isLight ? 'rgba(224, 68, 15, 0.12)' : 'rgba(255, 85, 26, 0.16)';
    const gapStroke = isLight ? 'rgba(15, 17, 21, 0.24)' : 'rgba(148, 163, 184, 0.28)';

    drawRingTrack(
      ringGroup,
      midR,
      layout.innerRingWidth,
      isLight ? 'rgba(15, 17, 21, 0.065)' : 'rgba(255, 255, 255, 0.06)',
    );

    const gapArcGen = makeArcGen(innerR + 2, outerR - 2, 0.01, 3);
    const gapHint = options.gapActionHint ?? 'Activate to view task suggestions.';
    for (const gap of findOpenGaps(options.blocks.value, 15)) {
      const geom = solarBlockArc(gap.startMinute, gap.endMinute);
      if (geom.durationMinutes <= 0) continue;
      const dur = durationMinutes(gap.startMinute, gap.endMinute);

      applySvgAttrs(ringGroup.append('path'), {
        d: gapArcGen(geom) ?? '',
        fill: gapIdleFill,
        stroke: gapStroke,
        'stroke-width': 1,
        'stroke-dasharray': '3,4',
        class: 'donut-gap-wedge',
        'data-testid': `donut-gap-${gap.startMinute}-${gap.endMinute}`,
        'data-gap-start': gap.startMinute,
        'data-gap-end': gap.endMinute,
        tabindex: 0,
        role: 'button',
        'aria-label': `Open window ${formatClockMinute(gap.startMinute, use24h)} to ${formatClockMinute(gap.endMinute, use24h)}, ${dur} minutes. ${gapHint}`,
      })
        .style('cursor', 'pointer')
        .on('mouseenter focus', function () {
          d3.select(this).attr('fill', gapHoverFill);
          hoveredItem.value = { kind: 'gap', gap };
        })
        .on('mouseleave blur', function () {
          d3.select(this).attr('fill', gapIdleFill);
          hoveredItem.value = null;
        })
        .on('click', () => options.onSelectGap(gap))
        .on(
          'keydown',
          onActivateKey(() => options.onSelectGap(gap)),
        );
    }

    const blockArcGen = makeArcGen(innerR, outerR, 0.01, 4);
    let handleTarget: HandleTarget | null = null;

    for (const block of options.blocks.value) {
      const isDragging = dragPreview.value?.blockId === block.id;
      const effStart = isDragging ? dragPreview.value!.startMinute : block.startMinute;
      const effEnd = isDragging ? dragPreview.value!.endMinute : block.endMinute;
      const geom = solarBlockArc(effStart, effEnd);
      if (geom.durationMinutes <= 0) continue;

      const style = resolveBlockVisualStyle(block, options.palette.value, options.lens.value);
      const target: HandleTarget = {
        block,
        startAngle: geom.startAngle,
        endAngle: geom.endAngle,
        stroke: style.stroke,
      };
      const isActive =
        isDragging || options.selectedBlockId.value === block.id || hoveredBlockId === block.id;
      if (isActive) handleTarget = target;

      const muscleFilter = options.highlightedMuscle?.value ?? null;
      const isDimmed = muscleFilter !== null && block.statProfile[muscleFilter] === 0 && !isActive;
      const baseFillOpacity = isActive ? Math.min(1, style.opacity + 0.1) : style.opacity;

      const includeStatus = options.includeStatusInAria ?? true;
      const ariaParts = [
        block.label,
        `${formatClockMinute(effStart, use24h)} to ${formatClockMinute(effEnd, use24h)}`,
        style.roleLabel,
        block.strictness,
      ];
      if (includeStatus) {
        ariaParts.push(block.status);
      }

      applySvgAttrs(ringGroup.append('path'), {
        d: blockArcGen(geom) ?? '',
        fill: style.hatched ? `url(#${idPrefix}-blocked-hatch)` : style.fill,
        'fill-opacity': isDimmed ? 0.18 : baseFillOpacity,
        stroke: style.stroke,
        'stroke-opacity': isDimmed ? 0.25 : 1,
        'stroke-width': isActive ? 2.2 : 1.3,
        'stroke-dasharray': style.dashed ? '5,3' : null,
        class: 'donut-block-arc',
        'data-testid': `donut-arc-${block.id}`,
        'data-block-id': block.id,
        'data-lens': options.lens.value,
        'data-hatched': String(style.hatched),
        'data-dashed': String(style.dashed),
        'data-crosses-midnight': String(geom.crossesMidnight),
        'data-muscle-dimmed': String(isDimmed),
        tabindex: 0,
        role: 'button',
        'aria-label': ariaParts.join(', '),
      })
        .style('cursor', isDragging ? 'grabbing' : 'grab')
        .on('mouseenter focus', () => {
          hoveredBlockId = block.id;
          setBlockHover(block, options.ringLabel?.value ?? 'Selected Day', false);
          if (!activeDrag) renderHandlesOverlay(ringGroup, midR, target);
        })
        .on('mouseleave blur', () => {
          if (hoveredBlockId === block.id) hoveredBlockId = null;
          if (!activeDrag) hoveredItem.value = null;
        })
        .on('pointerdown', (event: PointerEvent) => beginPointerDrag(event, block, 'move'))
        .on('click', () => !suppressNextClick && options.onSelectBlock(block))
        .on(
          'keydown',
          onActivateKey(() => options.onSelectBlock(block)),
        );
    }

    if (handleTarget) renderHandlesOverlay(ringGroup, midR, handleTarget);
  }

  function render(): void {
    const container = options.containerRef.value;
    if (!container) return;

    const activeEl = document.activeElement;
    const focusedId =
      activeEl instanceof Element && container.contains(activeEl)
        ? activeEl.getAttribute('data-testid')
        : null;

    const rect = container.getBoundingClientRect();
    const minDim = Math.min(rect.width, rect.height);
    const size = (currentViewSize = minDim >= 180 ? Math.round(minDim) : 560);

    const root = d3.select(container);
    root.selectAll('svg').remove();
    const svg = applySvgAttrs(root.append('svg'), {
      viewBox: `0 0 ${size} ${size}`,
      width: '100%',
      height: '100%',
      role: 'group',
      'aria-label': options.clockAriaLabel ?? 'Interactive 24-hour concentric donut clock',
      'data-testid': 'donut-clock-svg',
    });
    currentSvgElement = svg.node();

    const activeTheme = options.theme?.value ?? 'dark';
    appendClockDefs(svg, {
      idPrefix,
      blockedSwatch: options.palette.value.blocked,
      theme: activeTheme,
    });
    const g = svg.append('g').attr('transform', `translate(${size / 2}, ${size / 2})`);
    const layout = computeRingLayout(size, options.comparisonRings.value.length);
    const outermostRadius = drawComparisonRings(g, layout);

    drawOuterTelemetryBezel(g, outermostRadius, options.use24HourClock.value, activeTheme);
    drawInnerInteractiveRing(g, layout);
    drawClockFace(g, {
      idPrefix,
      radius: layout.clockRadius,
      sunriseHour: options.sunriseHour.value,
      sunsetHour: options.sunsetHour.value,
      use24HourClock: options.use24HourClock.value,
      theme: activeTheme,
    });
    drawHourTicks(g, layout.clockRadius, options.use24HourClock.value, activeTheme);
    if (options.showTimeIndicator.value) {
      drawCurrentTimeHand(
        g,
        outermostRadius + 5,
        currentTime.value,
        options.use24HourClock.value,
        activeTheme,
      );
    }
    if (focusedId) {
      const escaped = focusedId.replace(/"/g, '\\"');
      container
        .querySelector<SVGElement>(`[data-testid="${escaped}"]`)
        ?.focus({ preventScroll: true });
    }
  }

  onMounted(() => {
    render();
    if (options.containerRef.value && typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => !activeDrag && render());
      resizeObserver.observe(options.containerRef.value);
    }
    timeTimer = window.setInterval(() => (currentTime.value = new Date()), 60_000);
  });

  onUnmounted(() => {
    toggleWindowPointerListeners(false);
    activeDrag = null;
    resizeObserver?.disconnect();
    if (timeTimer !== null) window.clearInterval(timeTimer);
    resizeObserver = timeTimer = currentSvgElement = null;
  });

  watch(
    [
      options.blocks,
      options.comparisonRings,
      options.palette,
      () => options.theme?.value ?? 'dark',
      options.lens,
      options.use24HourClock,
      options.sunriseHour,
      options.sunsetHour,
      options.showTimeIndicator,
      options.selectedBlockId,
      () => options.highlightedMuscle?.value ?? null,
      currentTime,
    ],
    render,
    { deep: true },
  );

  return { hoveredItem, dragPreview, redraw: render };
}
