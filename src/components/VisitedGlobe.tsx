import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { geoContains, geoGraticule10, geoOrthographic, geoPath } from 'd3-geo';
import type { Feature, FeatureCollection, Geometry } from 'geojson';
import { Compass, Pause, Play, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import { feature } from 'topojson-client';
import type { Topology } from 'topojson-specification';
import countriesAtlas from 'world-atlas/countries-110m.json';

type TravelerScope = 'all' | 'shared' | 'heather' | 'kevin';
type OwnerGroup = 'shared' | 'heather' | 'kevin';

interface CountryProperties {
  name?: string;
}

interface VisitedCountryMeta {
  owner: OwnerGroup;
  note: string;
}

interface RegionPreset {
  id: 'east-asia' | 'europe' | 'americas';
  label: string;
  rotation: [number, number, number];
  zoom: number;
}

const COLORS: Record<OwnerGroup, { fill: string; highlight: string; label: string }> = {
  shared: {
    fill: '#1E3A8A',
    highlight: '#172554',
    label: 'Shared (Heather & Kevin)',
  },
  heather: {
    fill: '#0F766E',
    highlight: '#115E59',
    label: 'Heather',
  },
  kevin: {
    fill: '#D97706',
    highlight: '#B45309',
    label: 'Kevin',
  },
};

// Country ISO 3166-1 numeric IDs matched to world-atlas/countries-110m.json
const VISITED_COUNTRIES: Record<string, VisitedCountryMeta> = {
  // Shared (Heather & Kevin)
  '392': {
    owner: 'shared',
    note: '150 combined vacation days across Japan · Next trip January 2027',
  },
  '156': {
    owner: 'shared',
    note: 'Shared & solo journeys across China',
  },
  '124': { owner: 'shared', note: 'Shared trips across Canadian cities & coastlines' },
  '840': { owner: 'shared', note: 'Shared US travels & city stays' },
  '484': { owner: 'shared', note: 'Shared trips across Mexico’s coastlines, cities & cuisine' },

  // Heather — Arctic & Europe
  '352': { owner: 'heather', note: 'Arctic waterfalls, geothermal valleys & ring-road landscapes' },
  '304': { owner: 'heather', note: 'Greenland fjords & Arctic expedition' },
  '826': { owner: 'heather', note: 'European travels across the United Kingdom' },
  '372': { owner: 'heather', note: 'European travels across Ireland' },
  '250': { owner: 'heather', note: 'European travels across France' },
  '724': { owner: 'heather', note: 'European travels across Spain' },
  '620': { owner: 'heather', note: 'European travels across Portugal' },
  '380': { owner: 'heather', note: 'European travels across Italy' },
  '276': { owner: 'heather', note: 'European travels across Germany' },
  '756': { owner: 'heather', note: 'Alpine & European travels across Switzerland' },
  '040': { owner: 'heather', note: 'European travels across Austria' },
  '528': { owner: 'heather', note: 'European travels across the Netherlands' },
  '056': { owner: 'heather', note: 'European travels across Belgium' },
  '442': { owner: 'heather', note: 'European travels across Luxembourg' },
  '208': { owner: 'heather', note: 'Scandinavian travels across Denmark' },
  '578': { owner: 'heather', note: 'Nordic travels across Norway' },
  '752': { owner: 'heather', note: 'Nordic travels across Sweden' },
  '246': { owner: 'heather', note: 'Nordic travels across Finland' },
  '616': { owner: 'heather', note: 'Central European travels across Poland' },
  '203': { owner: 'heather', note: 'Central European travels across Czechia' },
  '348': { owner: 'heather', note: 'Central European travels across Hungary' },
  '703': { owner: 'heather', note: 'Central European travels across Slovakia' },
  '705': { owner: 'heather', note: 'European travels across Slovenia' },
  '191': { owner: 'heather', note: 'Adriatic travels across Croatia' },
  '300': { owner: 'heather', note: 'Mediterranean travels across Greece' },
  '233': { owner: 'heather', note: 'Baltic travels across Estonia' },
  '428': { owner: 'heather', note: 'Baltic travels across Latvia' },
  '440': { owner: 'heather', note: 'Baltic travels across Lithuania' },
  '642': { owner: 'heather', note: 'European travels across Romania' },
  '100': { owner: 'heather', note: 'European travels across Bulgaria' },

  // Heather — Northern Africa, Middle East, East Asia, South America & Oceania
  '504': { owner: 'heather', note: 'Northern Africa travels across Morocco' },
  '788': { owner: 'heather', note: 'Northern Africa travels across Tunisia' },
  '012': { owner: 'heather', note: 'Northern Africa travels across Algeria' },
  '818': { owner: 'heather', note: 'Egypt & Nile historical routes' },
  '682': { owner: 'heather', note: 'Saudi Arabia desert & heritage routes' },
  '410': { owner: 'heather', note: 'Korea — city culture & regional itineraries' },
  '604': { owner: 'heather', note: 'Peru — Lima, Cusco & Andean routes' },
  '036': { owner: 'heather', note: 'Australia coastlines, cities & natural landscapes' },
  '554': { owner: 'heather', note: 'New Zealand fjords, alpine passes & islands' },
};

const REGION_PRESETS: RegionPreset[] = [
  { id: 'east-asia', label: 'East Asia', rotation: [-122, -32, 0], zoom: 2.2 },
  { id: 'europe', label: 'Europe', rotation: [-14, -52, 0], zoom: 2.05 },
  { id: 'americas', label: 'The Americas', rotation: [88, -18, 0], zoom: 1.4 },
];

const DEFAULT_ROTATION: [number, number, number] = [-122, -31, 0];
const DEFAULT_ZOOM = 1;
const MIN_ZOOM = 1;
const MAX_ZOOM = 3;

function normalizeLon(deg: number): number {
  return ((deg + 180) % 360 + 360) % 360 - 180;
}

function shortestAngleDiff(from: number, to: number): number {
  return normalizeLon(to - from);
}

function isOwnerActive(owner: OwnerGroup, scope: TravelerScope): boolean {
  if (scope === 'all') return true;
  if (scope === 'shared') return owner === 'shared';
  if (scope === 'heather') return owner === 'heather' || owner === 'shared';
  return owner === 'kevin' || owner === 'shared';
}

export function VisitedGlobe() {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [scope, setScope] = useState<TravelerScope>('all');
  const [isRotating, setIsRotating] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    return !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });
  const [activeRegionId, setActiveRegionId] = useState<string>('');
  const [zoomDisplay, setZoomDisplay] = useState<number>(DEFAULT_ZOOM);
  const [selectedInfo, setSelectedInfo] = useState<{
    title: string;
    owner: OwnerGroup | null;
    note: string;
  }>({
    title: 'Japan',
    owner: 'shared',
    note: '150 combined vacation days across Japan · Next trip January 2027',
  });

  // Mutable animation state kept in refs for smooth 60fps canvas updates
  const rotationRef = useRef<[number, number, number]>([...DEFAULT_ROTATION]);
  const targetRotationRef = useRef<[number, number, number] | null>(null);
  const zoomRef = useRef<number>(DEFAULT_ZOOM);
  const targetZoomRef = useRef<number | null>(null);
  const isDraggingRef = useRef<boolean>(false);
  const dragStartRef = useRef<{ x: number; y: number; rot: [number, number, number] } | null>(null);
  const hoveredIdRef = useRef<string | null>(null);
  const sizeRef = useRef<number>(420);
  const scopeRef = useRef<TravelerScope>(scope);
  const isRotatingRef = useRef<boolean>(isRotating);

  useEffect(() => {
    scopeRef.current = scope;
  }, [scope]);

  useEffect(() => {
    isRotatingRef.current = isRotating;
  }, [isRotating]);

  const countries = useMemo(() => {
    const topology = countriesAtlas as unknown as Topology;
    const objects = topology.objects as Record<string, Parameters<typeof feature>[1]>;
    const collection = feature(topology, objects.countries) as unknown as FeatureCollection<
      Geometry,
      CountryProperties
    >;
    return collection.features;
  }, []);

  const graticule = useMemo(() => geoGraticule10(), []);

  const drawGlobe = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = sizeRef.current;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetWidth = Math.round(size * dpr);
    const targetHeight = Math.round(size * dpr);

    if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
      canvas.width = targetWidth;
      canvas.height = targetHeight;
    }

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, size, size);

    const baseRadius = size * 0.46;
    const zoom = zoomRef.current;
    const center = size / 2;

    const projection = geoOrthographic()
      .scale(baseRadius * zoom)
      .translate([center, center])
      .clipAngle(90)
      .rotate(rotationRef.current);

    const path = geoPath(projection, ctx);

    // Clip to circular globe porthole so zoomed views expand cleanly inside the frame
    ctx.save();
    ctx.beginPath();
    ctx.arc(center, center, baseRadius, 0, Math.PI * 2);
    ctx.clip();

    // Subtle ocean gradient inside the globe aperture
    const oceanGradient = ctx.createRadialGradient(
      center - baseRadius * 0.28,
      center - baseRadius * 0.28,
      baseRadius * 0.1,
      center,
      center,
      baseRadius
    );
    oceanGradient.addColorStop(0, '#F4F7FB');
    oceanGradient.addColorStop(0.75, '#E8EFF6');
    oceanGradient.addColorStop(1, '#DCE5F0');

    ctx.fillStyle = oceanGradient;
    ctx.fillRect(0, 0, size, size);

    // Fine lat/lon graticule
    ctx.beginPath();
    path(graticule);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.24)';
    ctx.lineWidth = 0.65;
    ctx.stroke();

    // Draw countries (zero dots or floating labels)
    const currentScope = scopeRef.current;
    const hoveredId = hoveredIdRef.current;

    for (const country of countries) {
      const id = String(country.id ?? '').padStart(3, '0');
      const meta = VISITED_COUNTRIES[id];
      const active = meta ? isOwnerActive(meta.owner, currentScope) : false;
      const isHovered = hoveredId === `country:${id}`;

      ctx.beginPath();
      path(country);

      if (meta && active) {
        const palette = COLORS[meta.owner];
        ctx.fillStyle = isHovered ? palette.highlight : palette.fill;
        ctx.fill();
        ctx.strokeStyle = '#F7F5F0';
        ctx.lineWidth = 0.8;
        ctx.stroke();
      } else {
        ctx.fillStyle = isHovered ? '#DDD6C7' : '#E8E3D9';
        ctx.fill();
        ctx.strokeStyle = '#CFC7B7';
        ctx.lineWidth = 0.55;
        ctx.stroke();
      }
    }

    ctx.restore();

    // Globe rim border
    ctx.beginPath();
    ctx.arc(center, center, baseRadius, 0, Math.PI * 2);
    ctx.strokeStyle = '#C9C2B3';
    ctx.lineWidth = 1.25;
    ctx.stroke();

    ctx.restore();
  }, [countries, graticule]);

  // Observe container size for responsive crisp rendering
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const updateSize = () => {
      const width = container.clientWidth;
      const clamped = Math.max(260, Math.min(440, width));
      sizeRef.current = clamped;
      drawGlobe();
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(container);
    return () => observer.disconnect();
  }, [drawGlobe]);

  // Animation loop for smooth rotation + zoom transitions
  useEffect(() => {
    let rafId = 0;

    const tick = () => {
      let needsRedraw = false;

      const targetRot = targetRotationRef.current;
      if (targetRot) {
        const [curLon, curLat, curRoll] = rotationRef.current;
        const dLon = shortestAngleDiff(curLon, targetRot[0]);
        const dLat = targetRot[1] - curLat;

        if (Math.abs(dLon) < 0.25 && Math.abs(dLat) < 0.25) {
          rotationRef.current = [targetRot[0], targetRot[1], targetRot[2]];
          targetRotationRef.current = null;
        } else {
          rotationRef.current = [
            normalizeLon(curLon + dLon * 0.12),
            curLat + dLat * 0.12,
            curRoll,
          ];
        }
        needsRedraw = true;
      } else if (isRotatingRef.current && !isDraggingRef.current) {
        const [lon, lat, roll] = rotationRef.current;
        rotationRef.current = [normalizeLon(lon + 0.18), lat, roll];
        needsRedraw = true;
      }

      const targetZoom = targetZoomRef.current;
      if (targetZoom !== null) {
        const curZoom = zoomRef.current;
        const dZoom = targetZoom - curZoom;
        if (Math.abs(dZoom) < 0.01) {
          zoomRef.current = targetZoom;
          targetZoomRef.current = null;
          setZoomDisplay(Number(targetZoom.toFixed(2)));
        } else {
          const nextZoom = curZoom + dZoom * 0.12;
          zoomRef.current = nextZoom;
        }
        needsRedraw = true;
      }

      if (needsRedraw) {
        drawGlobe();
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [drawGlobe]);

  // Redraw immediately when filter scope changes
  useEffect(() => {
    drawGlobe();
  }, [scope, drawGlobe]);

  const inspectPoint = useCallback(
    (clientX: number, clientY: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const x = clientX - rect.left;
      const y = clientY - rect.top;
      const size = sizeRef.current;
      const baseRadius = size * 0.46;
      const center = size / 2;

      const dx = x - center;
      const dy = y - center;
      if (dx * dx + dy * dy > baseRadius * baseRadius) {
        if (hoveredIdRef.current !== null) {
          hoveredIdRef.current = null;
          drawGlobe();
        }
        return;
      }

      const projection = geoOrthographic()
        .scale(baseRadius * zoomRef.current)
        .translate([center, center])
        .clipAngle(90)
        .rotate(rotationRef.current);

      const inverted = projection.invert?.([x, y]);
      if (!inverted) return;

      const currentScope = scopeRef.current;

      for (const country of countries) {
        if (geoContains(country as Feature<Geometry>, inverted)) {
          const id = String(country.id ?? '').padStart(3, '0');
          const countryName = country.properties?.name || 'Country';
          const meta = VISITED_COUNTRIES[id];
          hoveredIdRef.current = `country:${id}`;

          if (meta && isOwnerActive(meta.owner, currentScope)) {
            setSelectedInfo({
              title: countryName,
              owner: meta.owner,
              note: meta.note,
            });
          } else {
            setSelectedInfo({
              title: countryName,
              owner: null,
              note: 'Not yet on our personal travel log — open to planning it for you.',
            });
          }
          drawGlobe();
          return;
        }
      }

      if (hoveredIdRef.current !== null) {
        hoveredIdRef.current = null;
        drawGlobe();
      }
    },
    [countries, drawGlobe]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    isDraggingRef.current = true;
    targetRotationRef.current = null;
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      rot: [...rotationRef.current],
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (isDraggingRef.current && dragStartRef.current) {
      const dx = e.clientX - dragStartRef.current.x;
      const dy = e.clientY - dragStartRef.current.y;
      const sensitivity = 0.35 / Math.max(1, zoomRef.current);
      const nextLon = normalizeLon(dragStartRef.current.rot[0] + dx * sensitivity);
      const nextLat = Math.max(-75, Math.min(75, dragStartRef.current.rot[1] - dy * sensitivity));
      rotationRef.current = [nextLon, nextLat, 0];
      setActiveRegionId('');
      drawGlobe();
      return;
    }
    inspectPoint(e.clientX, e.clientY);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragStartRef.current) {
      const moved = Math.hypot(
        e.clientX - dragStartRef.current.x,
        e.clientY - dragStartRef.current.y
      );
      if (moved < 5) {
        inspectPoint(e.clientX, e.clientY);
      }
    }
    isDraggingRef.current = false;
    dragStartRef.current = null;
  };

  const jumpToRegion = (preset: RegionPreset) => {
    setActiveRegionId(preset.id);
    setIsRotating(false);
    targetRotationRef.current = [...preset.rotation];
    targetZoomRef.current = preset.zoom;
    setZoomDisplay(preset.zoom);

    if (preset.id === 'east-asia') {
      setSelectedInfo({
        title: 'East Asia · Japan, China & South Korea',
        owner: 'shared',
        note: 'Japan and China (Shared), plus South Korea (Heather)',
      });
    } else if (preset.id === 'europe') {
      setSelectedInfo({
        title: 'Europe, Iceland & Greenland',
        owner: 'heather',
        note: 'Most of Europe plus Arctic routes through Iceland and Greenland',
      });
    } else if (preset.id === 'americas') {
      setSelectedInfo({
        title: 'The Americas · Canada, US, Mexico & Peru',
        owner: 'shared',
        note: 'Canada, United States & Mexico (Shared), plus Peru (Heather)',
      });
    }
  };

  const handleScopeChange = (nextScope: TravelerScope) => {
    setScope(nextScope);
    if (nextScope === 'kevin') {
      jumpToRegion(REGION_PRESETS[2]);
    } else if (nextScope === 'heather') {
      jumpToRegion(REGION_PRESETS[1]);
    } else if (nextScope === 'shared') {
      jumpToRegion(REGION_PRESETS[0]);
    }
  };

  const handleZoomStep = (delta: number) => {
    const base = targetZoomRef.current ?? zoomRef.current;
    const clamped = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Number((base + delta).toFixed(2))));
    targetZoomRef.current = clamped;
    setZoomDisplay(clamped);
    if (clamped > 1.05) {
      setIsRotating(false);
    }
  };

  const handleResetView = () => {
    setScope('all');
    setActiveRegionId('');
    targetRotationRef.current = [...DEFAULT_ROTATION];
    targetZoomRef.current = DEFAULT_ZOOM;
    setZoomDisplay(DEFAULT_ZOOM);
    setIsRotating(true);
    setSelectedInfo({
      title: 'Japan',
      owner: 'shared',
      note: '150 combined vacation days across Japan · Next trip January 2027',
    });
  };

  return (
    <section className="mt-10 bg-white border border-[#E4DFD5] rounded-2xl p-6 sm:p-8 shadow-sm">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        {/* Left: Interactive Rotating & Zoomable Globe */}
        <div className="lg:col-span-6 flex flex-col items-center">
          <div
            ref={containerRef}
            className="w-full max-w-[440px] flex items-center justify-center relative"
          >
            <canvas
              ref={canvasRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={() => {
                isDraggingRef.current = false;
                dragStartRef.current = null;
              }}
              onPointerLeave={() => {
                hoveredIdRef.current = null;
                drawGlobe();
              }}
              style={{
                width: '100%',
                maxWidth: '440px',
                aspectRatio: '1 / 1',
                touchAction: 'none',
              }}
              className="cursor-grab active:cursor-grabbing select-none"
              aria-label="Interactive rotating and zoomable globe highlighting places Heather and Kevin have visited"
            />
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => setIsRotating((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#18181B] bg-[#F7F5F0] hover:bg-[#EFECE4] border border-[#E4DFD5] rounded-lg transition-colors"
            >
              {isRotating ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              {isRotating ? 'Pause' : 'Rotate'}
            </button>

            <div className="inline-flex items-center border border-[#E4DFD5] rounded-lg overflow-hidden bg-[#F7F5F0]">
              <button
                type="button"
                onClick={() => handleZoomStep(-0.4)}
                disabled={zoomDisplay <= MIN_ZOOM}
                className="p-1.5 text-[#18181B] hover:bg-[#EFECE4] disabled:opacity-40 disabled:pointer-events-none transition-colors"
                aria-label="Zoom out"
                title="Zoom out"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="font-mono-tabular text-[11px] font-medium text-stone-700 px-2 select-none">
                {zoomDisplay.toFixed(1)}×
              </span>
              <button
                type="button"
                onClick={() => handleZoomStep(0.4)}
                disabled={zoomDisplay >= MAX_ZOOM}
                className="p-1.5 text-[#18181B] hover:bg-[#EFECE4] disabled:opacity-40 disabled:pointer-events-none transition-colors"
                aria-label="Zoom in"
                title="Zoom in"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={handleResetView}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-stone-600 hover:text-[#18181B] bg-white hover:bg-[#F7F5F0] border border-[#E4DFD5] rounded-lg transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
          </div>
        </div>

        {/* Right: Editorial Key, Filters & Regional Breakdown */}
        <div className="lg:col-span-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-[#1E3A8A]">
              <Compass className="w-3.5 h-3.5" />
              <span>Footprint Atlas</span>
            </div>
            <h2 className="font-display text-3xl sm:text-4xl font-medium tracking-tight text-[#18181B] mt-2 leading-tight">
              Where we&apos;ve traveled so far.
            </h2>
            <p className="text-sm sm:text-base text-stone-600 leading-relaxed mt-3">
              Select a region below to zoom straight in, or drag the globe to explore where we have
              traveled across East Asia, Europe, North Africa, Australia, New Zealand, and the
              Americas.
            </p>
          </div>

          {/* Filter by Traveler */}
          <div className="mt-6">
            <div className="text-[11px] uppercase tracking-wider text-stone-500 mb-2">
              Filter Globe By Traveler
            </div>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { id: 'all', label: 'All Places' },
                  { id: 'shared', label: 'Both of Us' },
                  { id: 'heather', label: 'Heather' },
                  { id: 'kevin', label: 'Kevin' },
                ] as const
              ).map((tab) => {
                const active = scope === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => handleScopeChange(tab.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                      active
                        ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]'
                        : 'bg-[#F7F5F0] text-[#18181B] border-[#E4DFD5] hover:bg-[#EFECE4]'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Focus Region (Zoom-to-region controls) */}
          <div className="mt-5">
            <div className="text-[11px] uppercase tracking-wider text-stone-500 mb-2">
              Focus Region (Zoom In)
            </div>
            <div className="flex flex-wrap gap-2">
              {REGION_PRESETS.map((preset) => {
                const isSelected = activeRegionId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => jumpToRegion(preset)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors ${
                      isSelected
                        ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]'
                        : 'bg-white text-[#18181B] border-[#E4DFD5] hover:border-[#1E3A8A]'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Selected Country / Region Readout */}
          <div className="mt-6 p-4 rounded-xl bg-[#F7F5F0] border border-[#E4DFD5]">
            <div className="flex items-center justify-between gap-3">
              <div className="text-sm font-semibold text-[#18181B]">{selectedInfo.title}</div>
              {selectedInfo.owner && (
                <div className="flex items-center gap-1.5 text-xs font-medium text-stone-700 shrink-0">
                  <span
                    className="w-2.5 h-2.5 rounded-full inline-block"
                    style={{ backgroundColor: COLORS[selectedInfo.owner].fill }}
                  />
                  <span>{COLORS[selectedInfo.owner].label}</span>
                </div>
              )}
            </div>
            <p className="text-xs sm:text-sm text-stone-600 mt-1.5 leading-relaxed">
              {selectedInfo.note}
            </p>
          </div>

          {/* Color Key */}
          <div className="mt-5 pt-4 border-t border-[#EFECE4] grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="flex items-start gap-2 text-stone-700">
              <span className="w-3 h-3 rounded-sm bg-[#1E3A8A] shrink-0 mt-0.5" />
              <span>Shared (Both) · Japan, China, Canada, US, Mexico</span>
            </div>
            <div className="flex items-start gap-2 text-stone-700">
              <span className="w-3 h-3 rounded-sm bg-[#0F766E] shrink-0 mt-0.5" />
              <span>Heather · South Korea, Europe, Arctic, MENA, Peru, AU &amp; NZ</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
