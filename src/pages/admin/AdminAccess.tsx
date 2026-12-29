import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import './AdminAccessActivity.css';
import { SYSTEMS } from '@/config/systems';
import { geoEqualEarth, geoGraticule10, geoPath } from 'd3-geo';
import { feature, mesh } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import worldAtlasSource from 'world-atlas/countries-110m.json?raw';
import {
  Activity,
  Check,
  ChevronDown,
  ChevronRight,
  Gamepad2,
  Loader2,
  MapPinned,
  RefreshCw,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Trophy,
  Users,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { toast } from '@/hooks/use-toast';
import { API_BASE } from '@/config/api';
import { cn } from '@/lib/utils';

const AdminAccessCharts = lazy(() => import('./AdminAccessCharts'));
const VISITOR_PAGE_SIZE = 100;

type AccessTab = 'overview' | 'visitors' | 'blocked';
type ThreatStatus = 'allowed' | 'watching' | 'blocked' | 'action-required' | 'local-review';
type ThreatSeverity = 'none' | 'noise' | 'medium' | 'high';
type VisitorTrafficFilter = 'all' | 'public' | 'lan' | 'probe';
type VisitorSortMode = 'lastSeen' | 'hits' | 'firstSeen' | 'ip';

interface VisitorThreat {
  status: ThreatStatus;
  severity: ThreatSeverity;
  rule?: string;
  target?: string;
  evidenceCount?: number;
  rules?: string[];
}

interface VisitorRecord {
  id: string;
  ip: string;
  firstSeen: string;
  lastSeen: string;
  hits: number;
  lastPath?: string;
  lastUserAgent?: string;
  lastReferrer?: string;
  ipSource?: string;
  proxyDetected?: boolean;
  proxyChain?: string[];
  blocked?: boolean;
  paths?: string[];
  pathHits?: Record<string, number>;
  threat?: VisitorThreat;
  geo?: {
    status?: string;
    label?: string;
    country?: string;
    region?: string;
    city?: string;
    latitude?: number | null;
    longitude?: number | null;
    timezone?: string;
    isp?: string;
    org?: string;
    checkedAt?: string;
  } | null;
}

interface BlockedVisitorIp {
  ip: string;
  blockedAt: string;
  reason?: string;
  automatic?: boolean;
  rule?: string;
  path?: string;
}

interface VisitorAnalytics {
  totalHits: number;
  uniqueVisitors: number;
  updatedAt: string | null;
  autoBlockMaliciousProbesEnabled?: boolean;
  blockedIpCount?: number;
  automaticBlockedIpCount?: number;
  blockedMatchCount?: number;
  blockedOffset?: number;
  blockedLimit?: number;
  blockedIps?: BlockedVisitorIp[];
  locations?: {
    mappedHits: number;
    mappedVisitors: number;
    totalLocations: number;
    countries: number;
    hotspots: Array<{
      key: string;
      label: string;
      country: string;
      region: string;
      city: string;
      latitude: number;
      longitude: number;
      hits: number;
      visitors: number;
    }>;
  };
  visitors: VisitorRecord[];
}

interface AccessOverview {
  launchRankings?: Array<{
    id: string;
    label: string;
    count: number;
    network?: { lan: number; wan: number; unknown: number };
    timeline?: Array<{ date: string; launches: number; active: number; lan: number; wan: number; unknown: number }>;
    topGames: Array<{ systemId: string; systemName: string; gameKey: string; title: string; launches: number }>;
    topSystems: Array<{ systemId: string; name: string; launches: number }>;
  }> | null;
  generatedAt: string;
  nativeClients?: Array<{ platform: string; count: number; lastSeen: string | null }> | null;
  traffic: {
    lan: { visitors: number; requests: number };
    wan: { visitors: number; requests: number };
    unknown: { visitors: number; requests: number };
    updatedAt: string | null;
  };
  play: {
    totalViews: number;
    uniqueGames: number;
    uniqueSystems: number;
    updatedAt: string | null;
    metadataReady?: boolean;
    timeline: Array<{ date: string; label: string; views: number }>;
    topGames: Array<{
      systemId: string;
      systemName: string;
      gameKey: string;
      title: string;
      views: number;
      lastSeen: string;
    }>;
    topSystems: Array<{ systemId: string; name: string; views: number }>;
  };
  accounts: {
    available: boolean;
    registered: number;
    active: number;
    administrators: number;
    signedInRecently: number;
    neverSignedIn: number;
    achievementsLinked: number;
    recentUsers: Array<{
      id: string;
      username: string;
      nickname: string;
      role: string;
      status: string;
      lastLoginAt: string;
      createdAt: string;
      achievementsLinked: boolean;
    }>;
  };
  achievements: {
    state: string;
    refreshing: boolean;
    linkedPlayers: number;
    profilesLoaded: number;
    profilesSkipped: number;
    achievementsEarned: number;
    achievementsAvailable: number;
    completedGames: number;
    providerPoints: number;
    updatedAt: string | null;
    topPlayers: Array<{
      userId: string;
      name: string;
      username: string;
      providerUsername: string;
      achievementsEarned: number;
      completedGames: number;
      points: number;
    }>;
    recentUnlocks: Array<{
      achievementId: number;
      player: string;
      providerUsername: string;
      title: string;
      gameTitle: string;
      points: number;
      awardedAt: string;
    }>;
  };
}

const EMPTY_VISITORS: VisitorRecord[] = [];
const EMPTY_BLOCKED_IPS: BlockedVisitorIp[] = [];
const BLOCKED_PAGE_SIZE = 100;
const PROBE_PATH_PATTERN = /(?:^|\/)(?:\.env(?:$|[./_-])|\.(?:git|svn|hg)(?:$|\/)|etc\/(?:passwd|shadow)|(?:root|home\/[^/]+)\/\.ssh|\.aws\/credentials|wp-config(?:\.[^/]+)?\.php|wp-admin|wp-login\.php|xmlrpc\.php|phpmyadmin|adminer|vendor\/phpunit|actuator\/(?:env|configprops|heapdump|jolokia)|telescope\/requests|(?:phpinfo|info|webshell|shell|cmd|c99|r57|wso)\.php|cgi-bin|boaform)(?:$|[/?])/i;

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}

function formatVisitorDate(value?: string | null) {
  if (!value) return 'Never';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

function formatShortTime(value?: string | null) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ''
    : date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatCount(value: number) {
  return new Intl.NumberFormat([], { notation: value >= 10_000 ? 'compact' : 'standard' }).format(value || 0);
}

type VisitorHotspot = NonNullable<VisitorAnalytics['locations']>['hotspots'][number];

const VISITOR_MAP_WIDTH = 960;
const VISITOR_MAP_HEIGHT = 440;
const VISITOR_MAP_MIN_ZOOM = 1;
const VISITOR_MAP_MAX_ZOOM = 5;
const VISITOR_MAP_ZOOM_STEP = 1.5;
const VISITOR_MAP_WHEEL_STEP = 1.25;
const VISITOR_MAP_KEYBOARD_PAN = 0.14;
const VISITOR_MAP_CENTER = { x: VISITOR_MAP_WIDTH / 2, y: VISITOR_MAP_HEIGHT / 2 };
const VISITOR_MAP_SPHERE = { type: 'Sphere' } as const;
const visitorWorldTopology = JSON.parse(worldAtlasSource) as Topology<{
  countries: GeometryCollection;
  land: GeometryCollection;
}>;
const visitorMapProjection = geoEqualEarth().fitExtent(
  [[14, 14], [VISITOR_MAP_WIDTH - 14, VISITOR_MAP_HEIGHT - 14]],
  VISITOR_MAP_SPHERE,
);
const visitorMapPath = geoPath(visitorMapProjection);
const visitorSpherePath = visitorMapPath(VISITOR_MAP_SPHERE) || undefined;
const visitorGraticulePath = visitorMapPath(geoGraticule10()) || undefined;
const visitorLandPath = visitorMapPath(feature(visitorWorldTopology, visitorWorldTopology.objects.land)) || undefined;
const visitorBorderPath = visitorMapPath(mesh(
  visitorWorldTopology,
  visitorWorldTopology.objects.countries,
  (left, right) => left !== right,
)) || undefined;

function projectVisitorCoordinate(longitude: number, latitude: number) {
  const projected = visitorMapProjection([longitude, latitude]);
  return projected ? { x: projected[0], y: projected[1] } : null;
}

function clampVisitorMapCenter(center: { x: number; y: number }, zoom: number) {
  const width = VISITOR_MAP_WIDTH / zoom;
  const height = VISITOR_MAP_HEIGHT / zoom;
  return {
    x: Math.min(VISITOR_MAP_WIDTH - width / 2, Math.max(width / 2, center.x)),
    y: Math.min(VISITOR_MAP_HEIGHT - height / 2, Math.max(height / 2, center.y)),
  };
}

function visitorMapViewport(zoom: number, center: { x: number; y: number }) {
  const width = VISITOR_MAP_WIDTH / zoom;
  const height = VISITOR_MAP_HEIGHT / zoom;
  const clampedCenter = clampVisitorMapCenter(center, zoom);
  return {
    x: clampedCenter.x - width / 2,
    y: clampedCenter.y - height / 2,
    width,
    height,
    center: clampedCenter,
  };
}

function formatTrafficShare(hits: number, totalHits: number) {
  if (totalHits <= 0) return '0%';
  const percentage = (hits / totalHits) * 100;
  return `${percentage >= 10 ? percentage.toFixed(0) : percentage.toFixed(1)}%`;
}

function formatDetectedCoordinates(hotspot: VisitorHotspot) {
  const latitude = `${Math.abs(hotspot.latitude).toFixed(4)}°${hotspot.latitude >= 0 ? 'N' : 'S'}`;
  const longitude = `${Math.abs(hotspot.longitude).toFixed(4)}°${hotspot.longitude >= 0 ? 'E' : 'W'}`;
  return `${latitude}, ${longitude}`;
}

export function VisitorWorldMap({ locations }: { locations: NonNullable<VisitorAnalytics['locations']> | undefined }) {
  const hotspots = locations?.hotspots || [];
  const maximumHits = Math.max(1, ...hotspots.map((hotspot) => hotspot.hits));
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [mapZoom, setMapZoom] = useState(VISITOR_MAP_MIN_ZOOM);
  const [mapCenter, setMapCenter] = useState(VISITOR_MAP_CENTER);
  const [isDraggingMap, setIsDraggingMap] = useState(false);
  const mapSvgRef = useRef<SVGSVGElement | null>(null);
  const mapDragRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startCenter: { x: number; y: number };
    moved: boolean;
  } | null>(null);
  const suppressMapClickRef = useRef(false);
  const activeKey = hoveredKey || selectedKey;
  const activeHotspot = hotspots.find((hotspot) => hotspot.key === activeKey);
  const mapViewport = visitorMapViewport(mapZoom, mapCenter);
  const mapViewBox = `${mapViewport.x} ${mapViewport.y} ${mapViewport.width} ${mapViewport.height}`;

  const toggleHotspot = (hotspot: VisitorHotspot) => {
    setSelectedKey((current) => current === hotspot.key ? null : hotspot.key);
    const point = projectVisitorCoordinate(hotspot.longitude, hotspot.latitude);
    if (point) setMapCenter(point);
  };

  const adjustMapZoom = (factor: number, anchor?: { x: number; y: number }) => {
    const nextZoom = Math.min(VISITOR_MAP_MAX_ZOOM, Math.max(VISITOR_MAP_MIN_ZOOM, mapZoom * factor));
    if (nextZoom === mapZoom) return;
    setMapZoom(nextZoom);
    setMapCenter((current) => {
      if (!anchor) return clampVisitorMapCenter(current, nextZoom);
      const currentViewport = visitorMapViewport(mapZoom, current);
      const anchoredPoint = {
        x: currentViewport.x + currentViewport.width * anchor.x,
        y: currentViewport.y + currentViewport.height * anchor.y,
      };
      const nextWidth = VISITOR_MAP_WIDTH / nextZoom;
      const nextHeight = VISITOR_MAP_HEIGHT / nextZoom;
      return clampVisitorMapCenter({
        x: anchoredPoint.x + (0.5 - anchor.x) * nextWidth,
        y: anchoredPoint.y + (0.5 - anchor.y) * nextHeight,
      }, nextZoom);
    });
  };

  const handleMapWheel = (event: WheelEvent) => {
    if (!event.deltaY) return;
    const map = mapSvgRef.current;
    if (!map) return;
    const bounds = map.getBoundingClientRect();
    if (bounds.width <= 0 || bounds.height <= 0) return;
    event.preventDefault();
    const anchor = {
      x: Math.min(1, Math.max(0, (event.clientX - bounds.left) / bounds.width)),
      y: Math.min(1, Math.max(0, (event.clientY - bounds.top) / bounds.height)),
    };
    adjustMapZoom(event.deltaY < 0 ? VISITOR_MAP_WHEEL_STEP : 1 / VISITOR_MAP_WHEEL_STEP, anchor);
  };

  useEffect(() => {
    const map = mapSvgRef.current;
    if (!map) return;
    map.addEventListener('wheel', handleMapWheel, { passive: false });
    return () => map.removeEventListener('wheel', handleMapWheel);
  }, [handleMapWheel]);

  const resetMapZoom = () => {
    setMapZoom(VISITOR_MAP_MIN_ZOOM);
    setMapCenter(VISITOR_MAP_CENTER);
  };

  const panMapBy = (horizontal: number, vertical: number) => {
    if (mapZoom <= VISITOR_MAP_MIN_ZOOM) return;
    setMapCenter((current) => clampVisitorMapCenter({
      x: current.x + mapViewport.width * horizontal,
      y: current.y + mapViewport.height * vertical,
    }, mapZoom));
  };

  const handleMapPointerDown = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (mapZoom <= VISITOR_MAP_MIN_ZOOM || event.button !== 0) return;
    mapDragRef.current = {
      pointerId: event.pointerId,
      startClientX: event.clientX,
      startClientY: event.clientY,
      startCenter: mapViewport.center,
      moved: false,
    };
    event.currentTarget.setPointerCapture?.(event.pointerId);
    setIsDraggingMap(true);
  };

  const handleMapPointerMove = (event: ReactPointerEvent<SVGSVGElement>) => {
    const drag = mapDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const deltaX = event.clientX - drag.startClientX;
    const deltaY = event.clientY - drag.startClientY;
    if (!drag.moved && Math.hypot(deltaX, deltaY) < 3) return;
    drag.moved = true;
    const bounds = event.currentTarget.getBoundingClientRect();
    if (bounds.width <= 0 || bounds.height <= 0) return;
    event.preventDefault();
    setMapCenter(clampVisitorMapCenter({
      x: drag.startCenter.x - deltaX * (mapViewport.width / bounds.width),
      y: drag.startCenter.y - deltaY * (mapViewport.height / bounds.height),
    }, mapZoom));
  };

  const finishMapPan = (event: ReactPointerEvent<SVGSVGElement>) => {
    const drag = mapDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (drag.moved) {
      suppressMapClickRef.current = true;
      window.setTimeout(() => { suppressMapClickRef.current = false; }, 0);
    }
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    mapDragRef.current = null;
    setIsDraggingMap(false);
  };

  const handleMapKeyDown = (event: ReactKeyboardEvent<SVGSVGElement>) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === 'ArrowLeft') panMapBy(-VISITOR_MAP_KEYBOARD_PAN, 0);
    else if (event.key === 'ArrowRight') panMapBy(VISITOR_MAP_KEYBOARD_PAN, 0);
    else if (event.key === 'ArrowUp') panMapBy(0, -VISITOR_MAP_KEYBOARD_PAN);
    else if (event.key === 'ArrowDown') panMapBy(0, VISITOR_MAP_KEYBOARD_PAN);
    else if (event.key === '+' || event.key === '=') adjustMapZoom(VISITOR_MAP_ZOOM_STEP);
    else if (event.key === '-' || event.key === '_') adjustMapZoom(1 / VISITOR_MAP_ZOOM_STEP);
    else if (event.key === '0') resetMapZoom();
    else return;
    event.preventDefault();
  };

  return (
    <section className="overflow-hidden rounded-lg border border-border/70 bg-card/55">
      <div className="flex items-center justify-between gap-3 border-b border-border/60 px-3 py-2.5">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-medium"><MapPinned className="size-3.5 text-cyan-300" />Visitor locations</h2>
          <p className="mt-0.5 text-[10px] text-muted-foreground">Approximate IP locations · {hotspots.length.toLocaleString()}{(locations?.totalLocations || 0) > hotspots.length ? ` of ${locations?.totalLocations.toLocaleString()}` : ''} plotted</p>
        </div>
        <div className="flex gap-4 text-right text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
          <span><strong className="block text-sm font-semibold tracking-normal text-foreground">{(locations?.countries || 0).toLocaleString()}</strong>countries</span>
          <span><strong className="block text-sm font-semibold tracking-normal text-foreground">{(locations?.mappedHits || 0).toLocaleString()}</strong>mapped hits</span>
        </div>
      </div>
      <div className="grid lg:grid-cols-[minmax(0,1fr)_280px]">
        <div className="relative h-[clamp(280px,36vw,520px)] overflow-hidden border-b border-border/60 bg-slate-950/65 lg:border-b-0 lg:border-r">
          <span id="visitor-map-instructions" className="sr-only">Use the mouse wheel or plus and minus keys to zoom up to 500 percent. Drag the map or use the arrow keys to pan. Press zero to reset.</span>
          <svg
            ref={mapSvgRef}
            viewBox={mapViewBox}
            className={cn(
              'size-full select-none outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-400/70',
              mapZoom > VISITOR_MAP_MIN_ZOOM && (isDraggingMap ? 'cursor-grabbing' : 'cursor-grab'),
            )}
            role="group"
            tabIndex={0}
            aria-label={`World map with ${hotspots.length} approximate visitor locations`}
            aria-describedby="visitor-map-instructions"
            style={{ touchAction: mapZoom > VISITOR_MAP_MIN_ZOOM ? 'none' : 'pan-y' }}
            onPointerDown={handleMapPointerDown}
            onPointerMove={handleMapPointerMove}
            onPointerUp={finishMapPan}
            onPointerCancel={finishMapPan}
            onClickCapture={(event) => {
              if (!suppressMapClickRef.current) return;
              event.preventDefault();
              event.stopPropagation();
              suppressMapClickRef.current = false;
            }}
            onKeyDown={handleMapKeyDown}
          >
            <defs>
              <filter id="access-map-glow" x="-150%" y="-150%" width="400%" height="400%">
                <feGaussianBlur stdDeviation={3 / mapZoom} result="blur" />
                <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
              </filter>
            </defs>
            <path d={visitorSpherePath} fill="hsl(217 34% 8%)" stroke="hsl(var(--border) / 0.9)" strokeWidth="1.4" vectorEffect="non-scaling-stroke" />
            <path d={visitorGraticulePath} fill="none" stroke="hsl(188 80% 75% / 0.09)" strokeWidth="0.75" vectorEffect="non-scaling-stroke" />
            <path data-testid="visitor-world-land" d={visitorLandPath} fill="hsl(var(--muted-foreground) / 0.19)" stroke="hsl(var(--muted-foreground) / 0.4)" strokeWidth="1.1" vectorEffect="non-scaling-stroke" />
            <path d={visitorBorderPath} fill="none" stroke="hsl(var(--background) / 0.62)" strokeWidth="0.55" vectorEffect="non-scaling-stroke" />
            {hotspots.map((hotspot) => {
              const point = projectVisitorCoordinate(hotspot.longitude, hotspot.latitude);
              if (!point) return null;
              const baseRadius = 3.5 + Math.sqrt(hotspot.hits / maximumHits) * 7.5;
              const markerRadius = baseRadius / Math.pow(mapZoom, 1.5);
              const markerGap = 5 / mapZoom;
              const hitRadius = Math.max(12 / mapZoom, markerRadius + markerGap);
              const isActive = hotspot.key === activeKey;
              const markerLabel = `${hotspot.label}: ${hotspot.hits.toLocaleString()} requests from ${hotspot.visitors.toLocaleString()} unique visitors`;
              return (
                <g
                  key={hotspot.key}
                  transform={`translate(${point.x} ${point.y})`}
                  role="button"
                  tabIndex={0}
                  aria-label={markerLabel}
                  aria-pressed={isActive}
                  className={cn(
                    'outline-none',
                    mapZoom > VISITOR_MAP_MIN_ZOOM
                      ? (isDraggingMap ? 'cursor-grabbing' : 'cursor-grab')
                      : 'cursor-pointer',
                  )}
                  onMouseEnter={() => setHoveredKey(hotspot.key)}
                  onMouseLeave={() => setHoveredKey(null)}
                  onFocus={() => setHoveredKey(hotspot.key)}
                  onBlur={() => setHoveredKey(null)}
                  onClick={() => toggleHotspot(hotspot)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      toggleHotspot(hotspot);
                    } else if (event.key === 'Escape') {
                      setSelectedKey(null);
                    }
                  }}
                >
                  <circle r={hitRadius} fill="transparent" />
                  <circle r={markerRadius + markerGap} fill={isActive ? 'hsl(188 95% 55% / 0.22)' : 'hsl(38 92% 55% / 0.13)'} />
                  <circle
                    data-testid={`visitor-hotspot-dot-${hotspot.key}`}
                    r={markerRadius}
                    fill={isActive ? 'hsl(188 95% 55% / 0.82)' : 'hsl(38 92% 55% / 0.72)'}
                    stroke="hsl(var(--background))"
                    strokeWidth="1.5"
                    vectorEffect="non-scaling-stroke"
                    filter="url(#access-map-glow)"
                  />
                  <circle r={2.1 / mapZoom} fill="hsl(var(--background))" stroke={isActive ? 'hsl(188 95% 72%)' : 'hsl(38 92% 72%)'} strokeWidth="1.2" vectorEffect="non-scaling-stroke" />
                  {isActive ? <circle r={markerRadius + 3.5 / mapZoom} fill="none" stroke="hsl(188 95% 68%)" strokeWidth="1.2" vectorEffect="non-scaling-stroke" /> : null}
                  <title>{markerLabel}</title>
                </g>
              );
            })}
          </svg>
          <div role="group" aria-label="Map zoom controls" className="absolute right-3 top-3 z-10 flex items-center overflow-hidden rounded-md border border-slate-700/80 bg-slate-950/90 shadow-lg backdrop-blur-sm">
            <button
              type="button"
              aria-label="Zoom out"
              title="Zoom out"
              disabled={mapZoom <= VISITOR_MAP_MIN_ZOOM}
              className="grid size-8 place-items-center text-slate-300 transition-colors hover:bg-slate-800 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-400 disabled:cursor-not-allowed disabled:text-slate-700"
              onClick={() => adjustMapZoom(1 / VISITOR_MAP_ZOOM_STEP)}
            >
              <ZoomOut className="size-3.5" />
            </button>
            <button
              type="button"
              aria-label={`Reset map zoom, currently ${Math.round(mapZoom * 100)} percent`}
              title="Reset map zoom"
              disabled={mapZoom === VISITOR_MAP_MIN_ZOOM}
              className="h-8 min-w-12 border-x border-slate-700/80 px-1.5 font-mono text-[9px] text-slate-400 transition-colors hover:bg-slate-800 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-400 disabled:cursor-not-allowed disabled:text-slate-600"
              onClick={resetMapZoom}
            >
              {Math.round(mapZoom * 100)}%
            </button>
            <button
              type="button"
              aria-label="Zoom in"
              title="Zoom in"
              disabled={mapZoom >= VISITOR_MAP_MAX_ZOOM}
              className="grid size-8 place-items-center text-slate-300 transition-colors hover:bg-slate-800 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-400 disabled:cursor-not-allowed disabled:text-slate-700"
              onClick={() => adjustMapZoom(VISITOR_MAP_ZOOM_STEP)}
            >
              <ZoomIn className="size-3.5" />
            </button>
          </div>
          {activeHotspot ? (
            <div role="status" className="pointer-events-none absolute left-3 top-3 w-[calc(100%_-_1.5rem)] max-w-[310px] rounded-md border border-cyan-400/35 bg-slate-950/95 px-3 py-2.5 shadow-[0_12px_35px_rgba(0,0,0,0.4)] backdrop-blur-sm">
              <div className="truncate text-xs font-semibold text-slate-100" title={activeHotspot.label}>{activeHotspot.label}</div>
              <div className="mt-2 grid grid-cols-3 gap-2 text-[10px] uppercase tracking-[0.08em] text-muted-foreground">
                <span><strong className="block text-sm tracking-normal text-cyan-300">{activeHotspot.hits.toLocaleString()}</strong>requests</span>
                <span><strong className="block text-sm tracking-normal text-slate-100">{activeHotspot.visitors.toLocaleString()}</strong>visitors</span>
                <span><strong className="block text-sm tracking-normal text-amber-300">{formatTrafficShare(activeHotspot.hits, locations?.mappedHits || 0)}</strong>traffic</span>
              </div>
              <div className="mt-2 font-mono text-[9px] text-slate-500">{formatDetectedCoordinates(activeHotspot)}</div>
            </div>
          ) : null}
          <div className="pointer-events-none absolute bottom-2 left-3 rounded bg-slate-950/70 px-1.5 py-0.5 font-mono text-[9px] text-slate-400">
            {isDraggingMap ? 'Panning map' : mapZoom > VISITOR_MAP_MIN_ZOOM ? 'Drag to pan · scroll to zoom' : 'Scroll to zoom'}
          </div>
          <div className="pointer-events-none absolute bottom-2 right-3 text-[9px] text-slate-500">Natural Earth · IP location approximate</div>
          {hotspots.length === 0 ? <div className="absolute inset-0 grid place-items-center text-xs text-muted-foreground">Location data will appear as public visitors arrive.</div> : null}
        </div>
        <div className="divide-y divide-border/50 bg-card/25">
          <div className="px-3 py-2 text-[10px] font-medium uppercase tracking-[0.12em] text-muted-foreground">Popular locations</div>
          {hotspots.slice(0, 6).map((hotspot, index) => (
            <button
              type="button"
              key={hotspot.key}
              aria-pressed={hotspot.key === selectedKey}
              className={cn(
                'grid min-h-[52px] w-full grid-cols-[20px_minmax(0,1fr)_auto] items-center gap-2 px-3 py-1.5 text-left text-xs transition-colors hover:bg-muted/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-400/70',
                hotspot.key === activeKey && 'bg-cyan-400/[0.07]',
              )}
              onMouseEnter={() => setHoveredKey(hotspot.key)}
              onMouseLeave={() => setHoveredKey(null)}
              onFocus={() => setHoveredKey(hotspot.key)}
              onBlur={() => setHoveredKey(null)}
              onClick={() => toggleHotspot(hotspot)}
            >
              <span className="font-mono text-[10px] text-muted-foreground">{String(index + 1).padStart(2, '0')}</span>
              <span className="min-w-0">
                <span className="block truncate" title={hotspot.label}>{hotspot.label}</span>
                <span className="mt-0.5 block text-[10px] text-muted-foreground">{hotspot.visitors.toLocaleString()} {hotspot.visitors === 1 ? 'visitor' : 'visitors'}</span>
              </span>
              <span className="text-right tabular-nums text-muted-foreground"><strong className="block text-xs font-medium text-foreground">{hotspot.hits.toLocaleString()}</strong><span className="text-[9px]">hits</span></span>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}

function shortChartLabel(value: string, maximum = 22) {
  const text = String(value || '');
  return text.length > maximum ? `${text.slice(0, maximum - 3)}...` : text;
}

function getVisitorGeoLabel(visitor: VisitorRecord) {
  const geo = visitor.geo;
  if (!geo) return 'Location pending';
  if (geo.status === 'private') return 'Local network';
  if (geo.status === 'error' || geo.status === 'unavailable') return 'Location unavailable';
  const parts = [geo.city, geo.region, geo.country].filter(Boolean);
  return parts.length ? parts.join(', ') : 'Unknown location';
}

function isPrivateVisitor(visitor: VisitorRecord) {
  const ip = String(visitor.ip || '').trim().toLowerCase();
  return visitor.geo?.status === 'private'
    || ip === 'localhost'
    || ip === '::1'
    || ip === '0.0.0.0'
    || ip.startsWith('127.')
    || ip.startsWith('10.')
    || ip.startsWith('192.168.')
    || ip.startsWith('169.254.')
    || /^172\.(1[6-9]|2\d|3[0-1])\./.test(ip)
    || ip.startsWith('fc')
    || ip.startsWith('fd')
    || ip.startsWith('fe80:');
}

function normalizeProbeTarget(pathValue?: string) {
  let target = String(pathValue || '').slice(0, 4096).normalize('NFKC').replace(/[\\\u2215\u2044\uff0f]/g, '/');
  for (let pass = 0; pass < 3; pass += 1) {
    try {
      const decoded = decodeURIComponent(target);
      if (decoded === target) break;
      target = decoded.normalize('NFKC').replace(/[\\\u2215\u2044\uff0f]/g, '/');
    } catch {
      break;
    }
  }
  return target.toLowerCase();
}

function isProbePath(pathValue?: string) {
  return PROBE_PATH_PATTERN.test(normalizeProbeTarget(pathValue));
}

function getVisitorPaths(visitor: VisitorRecord) {
  const paths = Array.isArray(visitor.paths) ? visitor.paths : [];
  return [...new Set([...paths, visitor.lastPath || '/'].map((value) => String(value || '/')).filter(Boolean))];
}

function getVisitorThreat(visitor: VisitorRecord): VisitorThreat {
  if (visitor.threat) return visitor.threat;
  if (visitor.blocked) return { status: 'blocked', severity: 'none', evidenceCount: 0 };
  const evidenceCount = getVisitorPaths(visitor).filter(isProbePath).length;
  if (evidenceCount > 0) {
    return {
      status: isPrivateVisitor(visitor) ? 'local-review' : 'watching',
      severity: 'medium',
      evidenceCount,
    };
  }
  return { status: 'allowed', severity: 'none', evidenceCount: 0 };
}

function getVisitorThreatScore(visitor: VisitorRecord) {
  return getVisitorThreat(visitor).evidenceCount || 0;
}

function isVisitorThreatPath(visitor: VisitorRecord, pathValue?: string) {
  const threatTarget = visitor.threat?.target;
  return Boolean(threatTarget && normalizeProbeTarget(threatTarget) === normalizeProbeTarget(pathValue)) || isProbePath(pathValue);
}

function getClientLabel(visitor: VisitorRecord) {
  const userAgent = String(visitor.lastUserAgent || '');
  if (/EmuHubRemote\/[^ ]+ \(iOS Native\)/i.test(userAgent)) return 'iOS native';
  if (/EmuHubRemote|CFNetwork.*Darwin/i.test(userAgent)) return 'iOS';
  if (/Web0S|webOS|EmuHub-webOS/i.test(userAgent)) return 'LG webOS';
  if (/AFT|Fire TV/i.test(userAgent)) return 'Fire TV';
  if (/Android/i.test(userAgent)) return 'Android';
  return 'Browser';
}

function formatThreatRule(rule?: string) {
  if (!rule) return 'No threat signal';
  return rule.replace(/-/g, ' ').replace(/\b\w/g, (value) => value.toUpperCase());
}

function MetricCell({ label, value, detail, tone = 'default' }: {
  label: string;
  value: string | number;
  detail: string;
  tone?: 'default' | 'safe' | 'warning' | 'danger';
}) {
  return (
    <div className="min-w-0 border-b border-border/60 px-3 py-2.5 last:border-b-0 sm:border-b-0 sm:border-r sm:last:border-r-0">
      <p className="text-[10px] font-medium uppercase tracking-[0.13em] text-muted-foreground">{label}</p>
      <div className="mt-0.5 flex min-w-0 items-baseline gap-2">
        <span className={cn(
          'truncate text-lg font-semibold tabular-nums tracking-tight',
          tone === 'safe' && 'text-emerald-300',
          tone === 'warning' && 'text-amber-300',
          tone === 'danger' && 'text-red-300',
        )}>{value}</span>
        <span className="truncate text-[10px] text-muted-foreground">{detail}</span>
      </div>
    </div>
  );
}
function accessSystemName(id: string, label: string) {
  return !label || label === id ? SYSTEMS[id]?.name || id : label;
}

function AccessFilter({ children, ...props }: React.ComponentProps<'select'>) {
  return <div className="access-filter">
    <select {...props}>{children}</select>
    <ChevronDown aria-hidden="true" className="size-4" />
  </div>;
}

function AccessActivity({ overview }: { overview: AccessOverview }) {
  const [scope, setScope] = useState('all');
  const [platform, setPlatform] = useState('');
  const { launchRankings, nativeClients, traffic } = overview;
  const selected = launchRankings?.find(group => group.id === scope);
  const selectedPlatform = nativeClients?.some(row => row.platform === platform) ? platform : '';
  const launchesByPlatform = new Map(launchRankings?.map(group => [group.label, group.count]));
  const clients = nativeClients?.filter(row => selectedPlatform
    ? row.platform === selectedPlatform
    : row.count > 0 || launchesByPlatform.get(row.platform));
  const activity = launchRankings?.find(group => selectedPlatform
    ? group.label === selectedPlatform : group.id === 'native')?.timeline;
  const today = activity?.at(-1);
  const networkRequests = traffic ? traffic.lan.requests + traffic.wan.requests : 0;
  const systems = selected?.topSystems || [];
  const games = (selected?.topGames || []).map(game => ({
    ...game, systemName: accessSystemName(game.systemId, game.systemName),
  }));

  function ranking(title: string, rows: Array<{ key: string; systemId: string; name: ReactNode; count: number }>) {
    return (
      <div className="access-list">
        <h3>{title}</h3>
        <ol>
          {rows.map(({ key, systemId, name, count }, index) => (
            <li key={key}>
              <span className="access-position">{String(index + 1).padStart(2, '0')}</span>
              <img alt="" src={'/api/platform-icon/' + encodeURIComponent(systemId)} width="28" height="22"
                onError={event => { event.currentTarget.style.visibility = 'hidden'; }} />
              <span className="access-name">{name}
                <span className="access-track" aria-hidden="true">
                  <span style={{ width: `${100 * count / Math.max(1, rows[0].count)}%` }} />
                </span>
              </span>
              <strong>{count.toLocaleString()}</strong>
            </li>
          ))}
        </ol>
      </div>
    );
  }

  return (
    <div className="access-activity">
      <section className="access-panel access-launches" aria-label="Game launches">
        <header>
          <h2><Gamepad2 className="size-4 text-primary" />Game launches</h2>
          <span aria-live="polite">{selected ? `${formatCount(selected.count)} in the last 30 days` : 'Unavailable'}</span>
          {!selected?.count && (
            <span className="access-empty" role="status">{selected ? 'No confirmed launches yet.' : 'Launch counts unavailable.'}</span>
          )}
          <AccessFilter aria-label="Launch client" disabled={!launchRankings?.length} value={scope}
            onChange={event => setScope(event.target.value)}>
            {launchRankings?.map(group => <option key={group.id} value={group.id}>{group.label}</option>)}
          </AccessFilter>
        </header>
        {!!selected?.timeline?.length && !!selected.count && (
          <div className="access-trend">
            <div className="access-caption">
              <span>Daily starts &middot; 14 days (UTC)</span>
              {selected.network && <span title="Network at confirmation. Earlier records have no network label.">
                30 days: LAN {formatCount(selected.network.lan)} &middot; WAN {formatCount(selected.network.wan)}
                {!!selected.network.unknown && <> &middot; Unclassified {formatCount(selected.network.unknown)}</>}
              </span>}
            </div>
            <Suspense fallback={<div className="h-28" />}>
              <AdminAccessCharts variant="starts" timelineData={selected.timeline} />
            </Suspense>
          </div>
        )}
        {!!selected?.count && (
          <div className="access-ranks">
            {ranking('Top systems', systems.map(system => ({
              key: system.systemId, systemId: system.systemId,
              name: accessSystemName(system.systemId, system.name), count: system.launches,
            })))}
            {ranking('Top games', games.map(game => ({
              key: JSON.stringify([game.systemId, game.gameKey]), systemId: game.systemId,
              name: <>{game.title}<span className="text-muted-foreground"> - {game.systemName}</span></>,
              count: game.launches,
            })))}
          </div>
        )}
      </section>
      <CompactSection
        title="Achievement activity"
        icon={<Trophy className="size-3.5 text-amber-300" />}
        footer={overview.achievements.refreshing
          ? 'Refreshing linked player activity...'
          : `${formatCount(overview.achievements.achievementsEarned)} earned · ${overview.achievements.linkedPlayers} linked`}
      >
        {overview.achievements.recentUnlocks.length === 0 ? (
          <div className="px-3 py-8 text-center text-xs text-muted-foreground">
            {overview.achievements.state === 'setup-needed' ? 'RetroAchievements service setup is needed.' : 'No recent unlocks.'}
          </div>
        ) : overview.achievements.recentUnlocks.slice(0, 7).map((unlock) => (
          <div key={`${unlock.providerUsername}:${unlock.achievementId}:${unlock.awardedAt}`} className="flex min-h-10 items-center justify-between gap-3 px-3 py-2 text-xs">
            <span className="min-w-0">
              <span className="block truncate font-medium">{unlock.title}</span>
              <span className="block truncate text-[10px] text-muted-foreground">{unlock.player} · {unlock.gameTitle}</span>
            </span>
            <span className="shrink-0 text-right text-[10px] text-amber-300">+{unlock.points}<span className="block text-muted-foreground">{formatVisitorDate(unlock.awardedAt)}</span></span>
          </div>
        ))}
      </CompactSection>

      {traffic && (
        <section className="access-connections" aria-label="LAN and WAN access activity">
          <div className="access-panel access-network">
            <header>
              <h2>Web access</h2>
              <span>Last visit {formatVisitorDate(traffic.updatedAt)}</span>
            </header>
            <table>
              <thead><tr><th>Network</th><th>Source IPs</th><th>Requests</th></tr></thead>
              <tbody>
                {(['lan', 'wan', 'unknown'] as const).map(network => (
                  network === 'unknown' && !traffic.unknown.visitors ? null :
                  <tr key={network}>
                    <th scope="row">{network === 'unknown' ? 'Other' : network.toUpperCase()}</th>
                    <td>{formatCount(traffic[network].visitors)}</td>
                    <td>{formatCount(traffic[network].requests)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {networkRequests > 0 && (
              <div className="access-share">
                <div><span>LAN {Math.round(100 * traffic.lan.requests / networkRequests)}%</span>
                  <span>WAN {100 - Math.round(100 * traffic.lan.requests / networkRequests)}%</span>
                </div>
                <div aria-hidden="true"><span style={{ width: `${100 * traffic.lan.requests / networkRequests}%` }} /></div>
              </div>
            )}
            <p className="border-t border-border/60 px-3 py-2 text-[11px] text-muted-foreground">
              Web requests are not confirmed plays or unique people.
            </p>
          </div>
          <div className="access-panel access-native">
            <header>
              <h2>Native clients</h2>
              <AccessFilter aria-label="Native platform" value={selectedPlatform} onChange={event => setPlatform(event.target.value)}>
                <option value="">All platforms</option>
                {nativeClients?.map(row => <option key={row.platform}>{row.platform}</option>)}
              </AccessFilter>
            </header>
            {activity?.length && today ? (
              <div className="access-trend">
                <div className="access-caption">
                  <span title="Distinct registrations with successful authenticated requests. A registration can use both networks.">
                    {formatCount(today.active)} active today (UTC)
                  </span>
                  <span>LAN {today.lan} &middot; WAN {today.wan}{!!today.unknown && <> &middot; Other {today.unknown}</>}</span>
                </div>
                {activity.some(d => d.active > 0) && (
                  <Suspense fallback={<div className="h-28" />}>
                    <AdminAccessCharts variant="active" timelineData={activity} />
                  </Suspense>
                )}
              </div>
            ) : null}
            {clients?.length ? (
              <table>
                <thead><tr>
                  <th>Platform</th><th title="Confirmed launches only, from clients that report game starts">Starts (30d)</th>
                  <th className="access-records" title="Includes repeat registrations">Registrations</th><th>Last seen</th>
                </tr></thead>
                <tbody>
                  {clients.map(client => (
                    <tr key={client.platform}>
                      <th scope="row"><span className="font-medium">{client.platform}</span></th>
                      <td className="access-count">{launchesByPlatform.get(client.platform)?.toLocaleString() ?? '-'}</td>
                      <td className="access-records">{formatCount(client.count)}</td>
                      <td>{client.lastSeen ? formatVisitorDate(client.lastSeen) : 'Never'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : <p className="px-3 py-3 text-muted-foreground">{nativeClients ? 'No connections yet.' : 'Native activity unavailable.'}</p>}
          </div>
        </section>
      )}
    </div>
  );
}

function ThreatBadge({ threat }: { threat: VisitorThreat }) {
  const status = threat.status;
  const label = status === 'blocked'
    ? 'Blocked'
    : status === 'action-required'
      ? 'Review now'
      : status === 'watching'
        ? 'Watching'
        : status === 'local-review'
          ? 'Local review'
          : 'Allowed';
  return (
    <Badge
      variant="outline"
      className={cn(
        'h-5 w-fit gap-1 border-border/70 px-1.5 text-[10px] font-medium',
        status === 'allowed' && 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
        (status === 'watching' || status === 'local-review') && 'border-amber-500/35 bg-amber-500/10 text-amber-300',
        (status === 'blocked' || status === 'action-required') && 'border-red-500/35 bg-red-500/10 text-red-300',
      )}
    >
      {status === 'allowed' ? <Check className="size-3" /> : status === 'blocked' ? <ShieldAlert className="size-3" /> : <Shield className="size-3" />}
      {label}
    </Badge>
  );
}

function CompactSection({ title, icon, children, footer }: {
  title: string;
  icon: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <section className="min-w-0 overflow-hidden rounded-lg border border-border/70 bg-card/55">
      <div className="flex h-10 items-center gap-2 border-b border-border/60 px-3 text-sm font-medium">
        {icon}
        {title}
      </div>
      <div className="divide-y divide-border/45">{children}</div>
      {footer ? <div className="border-t border-border/60 px-3 py-2 text-[10px] text-muted-foreground">{footer}</div> : null}
    </section>
  );
}

export default function AdminAccess() {
  const [activeTab, setActiveTab] = useState<AccessTab>('overview');
  const [analytics, setAnalytics] = useState<VisitorAnalytics | null>(null);
  const [overview, setOverview] = useState<AccessOverview | null>(null);
  const [loading, setLoading] = useState(false);
  const [overviewLoading, setOverviewLoading] = useState(false);
  const [overviewError, setOverviewError] = useState('');
  const [clearing, setClearing] = useState(false);
  const [blockingIp, setBlockingIp] = useState('');
  const [trafficFilter, setTrafficFilter] = useState<VisitorTrafficFilter>('public');
  const [sortMode, setSortMode] = useState<VisitorSortMode>('lastSeen');
  const [searchText, setSearchText] = useState('');
  const [blockedIpSearch, setBlockedIpSearch] = useState('');
  const [blockedIpOffset, setBlockedIpOffset] = useState(0);
  const [expandedVisitorId, setExpandedVisitorId] = useState('');
  const [visibleVisitorCount, setVisibleVisitorCount] = useState(VISITOR_PAGE_SIZE);
  const [metadataRefreshAttempts, setMetadataRefreshAttempts] = useState(0);
  const overviewLoadedAtRef = useRef(0);
  const visitorsLoadedAtRef = useRef(0);

  const loadOverview = useCallback(async () => {
    setOverviewLoading(true);
    setOverviewError('');
    try {
      const response = await fetch(`${API_BASE}/api/admin/access/overview`, { cache: 'no-store' });
      if (!response.ok) throw new Error(`Server returned ${response.status}`);
      setOverview(await response.json());
      overviewLoadedAtRef.current = Date.now();
    } catch (error) {
      const message = errorMessage(error, 'Could not load access activity.');
      setOverviewError(message);
      toast({ title: 'Access overview failed', description: message, variant: 'destructive' });
    } finally {
      setOverviewLoading(false);
    }
  }, []);

  const loadVisitors = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch(`${API_BASE}/api/admin/visitors`, { cache: 'no-store' });
      if (!response.ok) throw new Error(`Server returned ${response.status}`);
      setAnalytics(await response.json());
      visitorsLoadedAtRef.current = Date.now();
    } catch (error) {
      toast({
        title: 'Visitor analytics failed',
        description: errorMessage(error, 'Could not load visitors.'),
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  const loadBlockedIps = useCallback(async () => {
    try {
      const params = new URLSearchParams({
        blockedQuery: blockedIpSearch.trim(),
        blockedOffset: String(blockedIpOffset),
        blockedLimit: String(BLOCKED_PAGE_SIZE),
      });
      const response = await fetch(`${API_BASE}/api/admin/visitors/blocked?${params}`, { cache: 'no-store' });
      if (!response.ok) throw new Error(`Server returned ${response.status}`);
      const page = await response.json();
      setAnalytics((current) => current ? { ...current, ...page } : current);
    } catch (error) {
      toast({
        title: 'Blocked-IP list failed',
        description: errorMessage(error, 'Could not load the blocked-IP page.'),
        variant: 'destructive',
      });
    }
  }, [blockedIpOffset, blockedIpSearch]);

  useEffect(() => {
    if (activeTab === 'overview') {
      if (!overview || Date.now() - overviewLoadedAtRef.current > 30000) void loadOverview();
      return;
    }
    if (!analytics || Date.now() - visitorsLoadedAtRef.current > 30000) void loadVisitors();
  }, [activeTab, analytics, loadOverview, loadVisitors, overview]);

  useEffect(() => {
    if (activeTab !== 'blocked') return;
    const timeout = window.setTimeout(() => { void loadBlockedIps(); }, 250);
    return () => window.clearTimeout(timeout);
  }, [activeTab, loadBlockedIps]);

  useEffect(() => {
    if (activeTab !== 'overview' || !overview?.achievements.refreshing) return;
    const timeout = window.setTimeout(() => { void loadOverview(); }, 1500);
    return () => window.clearTimeout(timeout);
  }, [activeTab, loadOverview, overview?.achievements.refreshing]);

  useEffect(() => {
    if (activeTab !== 'overview' || overview?.play.metadataReady !== false || metadataRefreshAttempts >= 8) return;
    const timeout = window.setTimeout(() => {
      setMetadataRefreshAttempts((attempts) => attempts + 1);
      void loadOverview();
    }, 15000);
    return () => window.clearTimeout(timeout);
  }, [activeTab, loadOverview, metadataRefreshAttempts, overview?.play.metadataReady]);

  const refreshActiveTab = async () => {
    if (activeTab === 'overview') {
      await loadOverview();
      return;
    }
    await loadVisitors();
    if (activeTab === 'blocked') await loadBlockedIps();
  };

  const clearVisitors = async () => {
    if (!window.confirm('Clear all stored visitor analytics? This does not change the blocked-IP list.')) return;
    setClearing(true);
    try {
      const response = await fetch(`${API_BASE}/api/admin/visitors/clear`, { method: 'POST' });
      if (!response.ok) throw new Error(`Server returned ${response.status}`);
      setAnalytics(await response.json());
      setOverview(null);
      toast({ title: 'Visitor analytics cleared' });
    } catch (error) {
      toast({ title: 'Clear failed', description: errorMessage(error, 'Could not clear visitor analytics.'), variant: 'destructive' });
    } finally {
      setClearing(false);
    }
  };

  const setVisitorBlocked = async (ip: string, blocked: boolean) => {
    const action = blocked ? 'block' : 'unblock';
    if (blocked && !window.confirm(`Block frontend requests from ${ip}?`)) return;
    setBlockingIp(ip);
    try {
      const response = await fetch(`${API_BASE}/api/admin/visitors/${action}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ip }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error || `Server returned ${response.status}`);
      setAnalytics((current) => current ? {
        ...current,
        visitors: current.visitors.map((visitor) => {
          if (visitor.ip !== ip) return visitor;
          const threat = getVisitorThreat(visitor);
          const status: ThreatStatus = blocked
            ? 'blocked'
            : threat.severity === 'high'
              ? (isPrivateVisitor(visitor) ? 'local-review' : 'action-required')
              : threat.severity === 'none'
                ? 'allowed'
                : (isPrivateVisitor(visitor) ? 'local-review' : 'watching');
          return { ...visitor, blocked, threat: { ...threat, status } };
        }),
      } : current);
      await loadVisitors();
      await loadBlockedIps();
      toast({ title: blocked ? 'Visitor blocked' : 'Visitor unblocked', description: ip });
    } catch (error) {
      toast({
        title: blocked ? 'Block failed' : 'Unblock failed',
        description: errorMessage(error, 'Could not update the frontend blocklist.'),
        variant: 'destructive',
      });
    } finally {
      setBlockingIp('');
    }
  };

  const visitors = analytics?.visitors || EMPTY_VISITORS;
  const blockedIps = analytics?.blockedIps || EMPTY_BLOCKED_IPS;
  const blockedIpCount = analytics?.blockedIpCount ?? blockedIps.length;
  const automaticBlockedIpCount = analytics?.automaticBlockedIpCount ?? blockedIps.filter((entry) => entry.automatic).length;
  const blockedMatchCount = analytics?.blockedMatchCount ?? blockedIps.length;

  const filteredVisitors = useMemo(() => {
    const needle = searchText.trim().toLowerCase();
    return visitors
      .filter((visitor) => {
        const privateTraffic = isPrivateVisitor(visitor);
        const threatTraffic = getVisitorThreat(visitor).status !== 'allowed';
        if (trafficFilter === 'public' && privateTraffic) return false;
        if (trafficFilter === 'lan' && !privateTraffic) return false;
        if (trafficFilter === 'probe' && !threatTraffic) return false;
        if (!needle) return true;
        return [
          visitor.ip,
          visitor.lastPath,
          visitor.lastUserAgent,
          visitor.lastReferrer,
          visitor.ipSource,
          getVisitorGeoLabel(visitor),
          getClientLabel(visitor),
          getVisitorThreat(visitor).rule,
          ...(visitor.paths || []),
        ].join(' ').toLowerCase().includes(needle);
      })
      .sort((left, right) => {
        if (sortMode === 'hits') return (right.hits || 0) - (left.hits || 0);
        if (sortMode === 'firstSeen') return Date.parse(right.firstSeen || '') - Date.parse(left.firstSeen || '');
        if (sortMode === 'ip') return String(left.ip || '').localeCompare(String(right.ip || ''));
        return Date.parse(right.lastSeen || '') - Date.parse(left.lastSeen || '');
      });
  }, [searchText, sortMode, trafficFilter, visitors]);

  useEffect(() => {
    setVisibleVisitorCount(VISITOR_PAGE_SIZE);
  }, [searchText, sortMode, trafficFilter]);

  const visibleVisitors = filteredVisitors.slice(0, visibleVisitorCount);

  const visitorStats = useMemo(() => {
    const result = {
      publicVisitors: 0,
      publicHits: 0,
      lanVisitors: 0,
      lanHits: 0,
      reviewVisitors: 0,
      returningVisitors: 0,
      activeToday: 0,
      locations: new Set<string>(),
      clients: new Map<string, number>(),
    };
    const activeCutoff = Date.now() - 86400000;
    for (const visitor of visitors) {
      const privateTraffic = isPrivateVisitor(visitor);
      if (privateTraffic) {
        result.lanVisitors += 1;
        result.lanHits += visitor.hits || 0;
      } else {
        result.publicVisitors += 1;
        result.publicHits += visitor.hits || 0;
        const location = visitor.geo?.country || visitor.geo?.region;
        if (location) result.locations.add(location);
      }
      if ((visitor.hits || 0) > 1) result.returningVisitors += 1;
      if (Date.parse(visitor.lastSeen || '') >= activeCutoff) result.activeToday += 1;
      const client = getClientLabel(visitor);
      result.clients.set(client, (result.clients.get(client) || 0) + 1);
      const threatStatus = getVisitorThreat(visitor).status;
      if (threatStatus === 'watching' || threatStatus === 'action-required' || threatStatus === 'local-review') {
        result.reviewVisitors += 1;
      }
    }
    const topClient = [...result.clients.entries()].sort((left, right) => right[1] - left[1])[0];
    return { ...result, topClient: topClient?.[0] || 'None', locationCount: result.locations.size };
  }, [visitors]);

  const securityTimelineData = useMemo(() => {
    const buckets = new Map<string, { label: string; probes: number; blocks: number }>();
    const now = Date.now();
    for (let index = 11; index >= 0; index -= 1) {
      const date = new Date(now - index * 60 * 60 * 1000);
      buckets.set(date.toISOString().slice(0, 13), {
        label: formatShortTime(date.toISOString()),
        probes: 0,
        blocks: 0,
      });
    }
    for (const visitor of visitors) {
      const date = new Date(visitor.lastSeen || visitor.firstSeen || '');
      if (Number.isNaN(date.getTime())) continue;
      const bucket = buckets.get(date.toISOString().slice(0, 13));
      if (bucket) bucket.probes += getVisitorThreatScore(visitor);
    }
    for (const entry of blockedIps) {
      const date = new Date(entry.blockedAt || '');
      if (Number.isNaN(date.getTime())) continue;
      const bucket = buckets.get(date.toISOString().slice(0, 13));
      if (bucket) bucket.blocks += 1;
    }
    return [...buckets.values()];
  }, [blockedIps, visitors]);

  const probePathData = useMemo(() => {
    const counts = new Map<string, { path: string; hits: number; probes: number }>();
    for (const visitor of visitors) {
      for (const pathValue of getVisitorPaths(visitor)) {
        if (!isVisitorThreatPath(visitor, pathValue)) continue;
        const entry = counts.get(pathValue) || { path: pathValue, hits: 0, probes: 0 };
        entry.hits += Math.max(1, Number(visitor.pathHits?.[pathValue]) || 1);
        entry.probes += 1;
        counts.set(pathValue, entry);
      }
    }
    return [...counts.values()]
      .sort((left, right) => (right.hits - left.hits) || (right.probes - left.probes))
      .slice(0, 8)
      .map((entry) => ({ ...entry, label: shortChartLabel(entry.path, 24) }));
  }, [visitors]);

  const topGameData = useMemo(() => (overview?.play.topGames || []).map((game) => ({
    ...game,
    systemName: accessSystemName(game.systemId, game.systemName),
    label: shortChartLabel(game.title),
  })), [overview]);

  const achievementCompletion = overview?.achievements.achievementsAvailable
    ? Math.round((overview.achievements.achievementsEarned / overview.achievements.achievementsAvailable) * 100)
    : 0;

  return (
    <div className="flex w-full max-w-none flex-col gap-4 pb-6">
      <div className="flex flex-col gap-3 border-b border-border/70 pb-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight">Access</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">Play activity, player access, visitors, and frontend protection.</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => void refreshActiveTab()} disabled={loading || overviewLoading}>
            {loading || overviewLoading ? <Loader2 className="animate-spin" /> : <RefreshCw />}
            Refresh
          </Button>
          {activeTab !== 'overview' ? (
            <Button type="button" variant="ghost" size="sm" onClick={() => void clearVisitors()} disabled={clearing || visitors.length === 0}>
              {clearing ? <Loader2 className="animate-spin" /> : <Trash2 />}
              Clear history
            </Button>
          ) : null}
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={(value) => setActiveTab(value as AccessTab)} className="flex flex-col gap-3">
        <TabsList className="h-10 w-full justify-start gap-5 rounded-none border-b border-border/70 bg-transparent p-0">
          <TabsTrigger value="overview" className="h-10 gap-2 rounded-none border-b-2 border-transparent px-0 text-xs data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none">
            <Activity className="size-3.5" />Overview
          </TabsTrigger>
          <TabsTrigger value="visitors" className="h-10 gap-2 rounded-none border-b-2 border-transparent px-0 text-xs data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none">
            <Users className="size-3.5" />Visitors {analytics ? <span className="tabular-nums text-muted-foreground">{visitors.length}</span> : null}
          </TabsTrigger>
          <TabsTrigger value="blocked" className="h-10 gap-2 rounded-none border-b-2 border-transparent px-0 text-xs data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none">
            <ShieldAlert className="size-3.5" />Blocked {analytics ? <span className="tabular-nums text-muted-foreground">{blockedIpCount}</span> : null}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="mt-0 space-y-3">
          {overviewLoading && !overview ? (
            <div className="space-y-3" aria-label="Loading access overview">
              <div className="h-[62px] animate-pulse rounded-lg border border-border/70 bg-card/55" />
              <div className="grid gap-3 xl:grid-cols-5">
                <div className="h-[266px] animate-pulse rounded-lg border border-border/70 bg-card/55 xl:col-span-3" />
                <div className="h-[266px] animate-pulse rounded-lg border border-border/70 bg-card/55 xl:col-span-2" />
              </div>
            </div>
          ) : overviewError && !overview ? (
            <div className="grid h-44 place-items-center rounded-lg border border-red-500/25 bg-red-500/5 text-sm text-red-200">{overviewError}</div>
          ) : overview ? (
            <>
              <div className="access-metrics grid overflow-hidden rounded-lg border border-border/70 bg-card/55 sm:grid-cols-2 xl:grid-cols-6">
                <MetricCell label="Game launches" value={overview.launchRankings?.find(group => group.id === 'all')?.count.toLocaleString() ?? '-'} detail="last 30 days" />
                <MetricCell label="Web page visits" value={formatCount(overview.play.totalViews)} detail={`${overview.play.uniqueGames} games`} />
                <MetricCell label="Players" value={overview.accounts.registered} detail={`${overview.accounts.active} active`} />
                <MetricCell label="Recent sign-ins" value={overview.accounts.signedInRecently} detail="last 30 days" tone={overview.accounts.signedInRecently ? 'safe' : 'default'} />
                <MetricCell label="Achievements" value={formatCount(overview.achievements.achievementsEarned)} detail={`${achievementCompletion}% earned`} />
                <MetricCell label="Mastered" value={formatCount(overview.achievements.completedGames)} detail={`${overview.achievements.linkedPlayers} linked`} />
              </div>
              {overview.play.metadataReady === false ? (
                <p className="px-1 text-[11px] text-muted-foreground">Game names are finishing in the background; activity totals are ready.</p>
              ) : null}

              <Suspense fallback={(
                <div className="grid gap-3 xl:grid-cols-5" aria-label="Loading play charts">
                  <div className="h-[266px] animate-pulse rounded-lg border border-border/70 bg-card/55 xl:col-span-3" />
                  <div className="h-[266px] animate-pulse rounded-lg border border-border/70 bg-card/55 xl:col-span-2" />
                </div>
              )}>
                <AdminAccessCharts variant="overview" timelineData={overview.play.timeline} topData={topGameData} />
              </Suspense>
              <AccessActivity overview={overview} />
            </>
          ) : null}
        </TabsContent>

        <TabsContent value="visitors" className="mt-0 space-y-3">
          <div className="grid overflow-hidden rounded-lg border border-border/70 bg-card/55 sm:grid-cols-2 xl:grid-cols-6">
            <MetricCell label="Visitors" value={visitors.length} detail={`${analytics?.totalHits || 0} requests`} />
            <MetricCell label="WAN IPs" value={visitorStats.publicVisitors} detail={`${visitorStats.publicHits} page requests`} />
            <MetricCell label="LAN IPs" value={visitorStats.lanVisitors} detail={`${visitorStats.lanHits} page requests`} />
            <MetricCell label="Returning" value={visitorStats.returningVisitors} detail={`${visitorStats.activeToday} seen today`} tone={visitorStats.returningVisitors ? 'safe' : 'default'} />
            <MetricCell label="Page agent" value={visitorStats.topClient} detail="user-agent hint" />
            <MetricCell label="Locations" value={visitorStats.locationCount} detail="public regions" />
          </div>

          <VisitorWorldMap locations={analytics?.locations} />

          <section className="overflow-hidden rounded-lg border border-border/70 bg-card/55">
            <div className="flex flex-col gap-2 border-b border-border/60 p-2.5 lg:flex-row lg:items-center">
              <div className="relative min-w-0 flex-1">
                <Search className="absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input value={searchText} onChange={(event) => setSearchText(event.target.value)} placeholder="Search IP, route, client, or location" className="h-8 pl-8 text-xs" />
              </div>
              <Select value={trafficFilter} onValueChange={(value) => setTrafficFilter(value as VisitorTrafficFilter)}>
                <SelectTrigger className="h-8 w-full text-xs lg:w-40"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value="public">Public traffic</SelectItem>
                    <SelectItem value="probe">Threat activity</SelectItem>
                    <SelectItem value="lan">Local traffic</SelectItem>
                    <SelectItem value="all">All traffic</SelectItem>
                  </SelectGroup>
                </SelectContent>
              </Select>
              <Select value={sortMode} onValueChange={(value) => setSortMode(value as VisitorSortMode)}>
                <SelectTrigger className="h-8 w-full text-xs lg:w-36"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value="lastSeen">Newest first</SelectItem>
                    <SelectItem value="hits">Most requests</SelectItem>
                    <SelectItem value="firstSeen">First seen</SelectItem>
                    <SelectItem value="ip">IP address</SelectItem>
                  </SelectGroup>
                </SelectContent>
              </Select>
            </div>

            {loading && !analytics ? (
              <div className="grid h-44 place-items-center text-sm text-muted-foreground"><span><Loader2 className="mr-2 inline size-4 animate-spin" />Loading visitor activity...</span></div>
            ) : visitors.length === 0 ? (
              <div className="grid h-44 place-items-center text-sm text-muted-foreground">No frontend visitors recorded.</div>
            ) : filteredVisitors.length === 0 ? (
              <div className="grid h-44 place-items-center text-sm text-muted-foreground">No visitors match these filters.</div>
            ) : (
              <div className="max-h-[calc(100vh-20rem)] min-h-64 overflow-auto">
                <div className="min-w-[930px]">
                  <div className="sticky top-0 z-10 grid grid-cols-[minmax(200px,1.2fr)_120px_70px_minmax(230px,1.5fr)_150px_104px] items-center border-b border-border/70 bg-muted/90 px-2.5 py-2 text-[10px] font-medium uppercase tracking-[0.12em] text-muted-foreground backdrop-blur">
                    <span>Visitor</span><span>Decision</span><span>Hits</span><span>Last route</span><span>Last seen</span><span className="text-right">Action</span>
                  </div>
                  {visibleVisitors.map((visitor) => {
                    const privateTraffic = isPrivateVisitor(visitor);
                    const paths = getVisitorPaths(visitor);
                    const threat = getVisitorThreat(visitor);
                    const blocked = visitor.blocked === true;
                    const expanded = expandedVisitorId === visitor.id;
                    return (
                      <div key={visitor.id} className={cn('border-b border-border/50 last:border-b-0', (threat.status === 'watching' || threat.status === 'local-review') && 'bg-amber-500/[0.025]', (threat.status === 'blocked' || threat.status === 'action-required') && 'bg-red-500/[0.025]')}>
                        <div className="grid min-h-12 grid-cols-[minmax(200px,1.2fr)_120px_70px_minmax(230px,1.5fr)_150px_104px] items-center px-2.5 text-xs">
                          <button type="button" className="flex min-w-0 items-center gap-2 text-left" onClick={() => setExpandedVisitorId(expanded ? '' : visitor.id)} aria-expanded={expanded}>
                            {expanded ? <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" /> : <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />}
                            <span className="min-w-0">
                              <code className="block truncate font-medium text-foreground">{visitor.ip}</code>
                              <span className="block truncate text-[10px] text-muted-foreground">{getClientLabel(visitor)} · {getVisitorGeoLabel(visitor)}</span>
                            </span>
                          </button>
                          <ThreatBadge threat={threat} />
                          <span className="tabular-nums text-muted-foreground">{visitor.hits}</span>
                          <code className={cn('truncate pr-4 text-[11px] text-muted-foreground', isVisitorThreatPath(visitor, visitor.lastPath) && 'text-amber-300')} title={visitor.lastPath || '/'}>{visitor.lastPath || '/'}</code>
                          <span className="truncate text-[11px] text-muted-foreground" title={formatVisitorDate(visitor.lastSeen)}>{formatVisitorDate(visitor.lastSeen)}</span>
                          <div className="text-right">
                            <Button
                              type="button"
                              variant={blocked ? 'outline' : 'ghost'}
                              size="sm"
                              className={cn('h-7 px-2 text-[11px]', !blocked && !privateTraffic && 'text-red-300 hover:bg-red-500/10 hover:text-red-200')}
                              onClick={() => void setVisitorBlocked(visitor.ip, !blocked)}
                              disabled={blockingIp === visitor.ip || (privateTraffic && !blocked)}
                              title={privateTraffic && !blocked ? 'Local addresses are not eligible for frontend blocking' : undefined}
                            >
                              {blockingIp === visitor.ip ? <Loader2 className="animate-spin" /> : blocked ? <ShieldCheck /> : <Shield />}
                              {blocked ? 'Unblock' : 'Block'}
                            </Button>
                          </div>
                        </div>

                        {expanded ? (
                          <div className="grid gap-3 border-t border-border/40 bg-background/35 px-4 py-3 text-[11px] lg:grid-cols-2">
                            <div className="min-w-0">
                              <p className="font-medium text-foreground">Request evidence</p>
                              <div className="mt-1.5 flex flex-wrap gap-1.5">
                                {paths.slice(0, 10).map((pathValue) => (
                                  <code key={pathValue} className={cn('max-w-full truncate rounded bg-muted px-1.5 py-0.5 text-muted-foreground', isVisitorThreatPath(visitor, pathValue) && 'bg-amber-500/10 text-amber-300')} title={pathValue}>
                                    {pathValue}{visitor.pathHits?.[pathValue] ? ` × ${visitor.pathHits[pathValue]}` : ''}
                                  </code>
                                ))}
                                {paths.length > 10 ? <Badge variant="outline" className="h-5 text-[10px]">+{paths.length - 10}</Badge> : null}
                              </div>
                              {threat.rule ? <p className="mt-2 text-amber-300">Signal: {formatThreatRule(threat.rule)}</p> : null}
                            </div>
                            <div className="min-w-0 text-muted-foreground">
                              <p><span className="text-foreground">Client:</span> {getClientLabel(visitor)}</p>
                              <p className="mt-1"><span className="text-foreground">First seen:</span> {formatVisitorDate(visitor.firstSeen)}</p>
                              {(visitor.geo?.isp || visitor.geo?.org) ? <p className="mt-1 truncate"><span className="text-foreground">Network:</span> {[visitor.geo?.isp, visitor.geo?.org].filter(Boolean).join(' / ')}</p> : null}
                              <details className="mt-2">
                                <summary className="cursor-pointer text-foreground">Connection details</summary>
                                <div className="mt-1.5 space-y-1 break-all rounded bg-muted/55 p-2">
                                  <p>Source: <code>{visitor.ipSource || 'unknown'}</code>{visitor.proxyChain?.length ? ` · ${visitor.proxyChain.join(' -> ')}` : ''}</p>
                                  {visitor.lastUserAgent ? <p>User agent: {visitor.lastUserAgent}</p> : null}
                                  {visitor.lastReferrer ? <p>Referrer: <code>{visitor.lastReferrer}</code></p> : null}
                                </div>
                              </details>
                            </div>
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                  {visibleVisitors.length < filteredVisitors.length ? (
                    <div className="flex items-center justify-between gap-3 px-3 py-3 text-xs text-muted-foreground">
                      <span>Showing {visibleVisitors.length.toLocaleString()} of {filteredVisitors.length.toLocaleString()} visitors</span>
                      <Button type="button" variant="outline" size="sm" onClick={() => setVisibleVisitorCount((count) => count + VISITOR_PAGE_SIZE)}>
                        Show 100 more
                      </Button>
                    </div>
                  ) : null}
                </div>
              </div>
            )}
          </section>
        </TabsContent>

        <TabsContent value="blocked" className="mt-0 space-y-3">
          <div className="grid overflow-hidden rounded-lg border border-border/70 bg-card/55 sm:grid-cols-2 xl:grid-cols-5">
            <MetricCell
              label="Protection"
              value={analytics?.autoBlockMaliciousProbesEnabled ? 'Armed' : 'Off'}
              detail={analytics?.autoBlockMaliciousProbesEnabled ? 'high-risk probes' : 'manual blocks'}
              tone={analytics?.autoBlockMaliciousProbesEnabled ? 'safe' : 'warning'}
            />
            <MetricCell label="Blocked" value={blockedIpCount} detail="frontend IPs" tone={blockedIpCount ? 'danger' : 'default'} />
            <MetricCell label="Automatic" value={automaticBlockedIpCount} detail="classifier blocks" tone={automaticBlockedIpCount ? 'warning' : 'default'} />
            <MetricCell label="Review" value={visitorStats.reviewVisitors} detail="active signals" tone={visitorStats.reviewVisitors ? 'warning' : 'safe'} />
            <MetricCell label="Probe targets" value={probePathData.length} detail="recent paths" />
          </div>

          <Suspense fallback={(
            <div className="grid gap-3 xl:grid-cols-5" aria-label="Loading security charts">
              <div className="h-[266px] animate-pulse rounded-lg border border-border/70 bg-card/55 xl:col-span-3" />
              <div className="h-[266px] animate-pulse rounded-lg border border-border/70 bg-card/55 xl:col-span-2" />
            </div>
          )}>
            <AdminAccessCharts variant="security" timelineData={securityTimelineData} topData={probePathData} />
          </Suspense>

          <section className="overflow-hidden rounded-lg border border-border/70 bg-card/55">
            <div className="flex flex-col gap-2 border-b border-border/60 p-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="relative w-full sm:max-w-md">
                <Search className="absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input value={blockedIpSearch} onChange={(event) => { setBlockedIpSearch(event.target.value); setBlockedIpOffset(0); }} placeholder="Search IP, reason, rule, or route" className="h-8 pl-8 text-xs" />
              </div>
              <span className="text-xs tabular-nums text-muted-foreground">{blockedIpCount} blocked</span>
            </div>

            {loading && !analytics ? (
              <div className="grid h-44 place-items-center text-sm text-muted-foreground"><span><Loader2 className="mr-2 inline size-4 animate-spin" />Loading protection activity...</span></div>
            ) : blockedIpCount === 0 ? (
              <div className="grid h-44 place-items-center text-sm text-muted-foreground"><span><ShieldCheck className="mr-2 inline size-4 text-emerald-300" />No frontend IPs are blocked.</span></div>
            ) : blockedIps.length === 0 ? (
              <div className="grid h-44 place-items-center text-sm text-muted-foreground">No blocked IPs match this search.</div>
            ) : (
              <div className="max-h-[calc(100vh-24rem)] min-h-64 overflow-auto">
                <div className="min-w-[940px]">
                  <div className="sticky top-0 z-10 grid grid-cols-[170px_90px_minmax(240px,1.5fr)_minmax(190px,1fr)_155px_100px] items-center border-b border-border/70 bg-muted/90 px-2.5 py-2 text-[10px] font-medium uppercase tracking-[0.12em] text-muted-foreground backdrop-blur">
                    <span>IP address</span><span>Source</span><span>Reason</span><span>Route</span><span>Blocked</span><span className="text-right">Action</span>
                  </div>
                  {blockedIps.map((entry) => (
                    <div key={entry.ip} className="grid min-h-12 grid-cols-[170px_90px_minmax(240px,1.5fr)_minmax(190px,1fr)_155px_100px] items-center border-b border-border/50 px-2.5 text-xs last:border-b-0">
                      <code className="truncate font-medium">{entry.ip}</code>
                      <Badge variant="outline" className="h-5 w-fit border-red-500/30 bg-red-500/10 px-1.5 text-[10px] text-red-300">{entry.automatic ? 'Automatic' : 'Manual'}</Badge>
                      <span className="truncate pr-4 text-[11px] text-muted-foreground" title={entry.reason}>{entry.reason || formatThreatRule(entry.rule)}</span>
                      <code className="truncate pr-4 text-[11px] text-muted-foreground" title={entry.path}>{entry.path || '--'}</code>
                      <span className="truncate text-[11px] text-muted-foreground" title={formatVisitorDate(entry.blockedAt)}>{formatVisitorDate(entry.blockedAt)}</span>
                      <div className="text-right">
                        <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-[11px]" onClick={() => void setVisitorBlocked(entry.ip, false)} disabled={blockingIp === entry.ip}>
                          {blockingIp === entry.ip ? <Loader2 className="animate-spin" /> : <ShieldCheck />}
                          Unblock
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {blockedMatchCount > BLOCKED_PAGE_SIZE ? (
              <div className="flex items-center justify-between border-t border-border/60 px-3 py-2 text-xs text-muted-foreground">
                <span>{blockedIpOffset + 1}-{Math.min(blockedIpOffset + blockedIps.length, blockedMatchCount)} of {blockedMatchCount}</span>
                <div className="flex gap-2">
                  <Button type="button" variant="outline" size="sm" className="h-7 text-xs" disabled={blockedIpOffset === 0} onClick={() => setBlockedIpOffset(Math.max(0, blockedIpOffset - BLOCKED_PAGE_SIZE))}>Previous</Button>
                  <Button type="button" variant="outline" size="sm" className="h-7 text-xs" disabled={blockedIpOffset + BLOCKED_PAGE_SIZE >= blockedMatchCount} onClick={() => setBlockedIpOffset(blockedIpOffset + BLOCKED_PAGE_SIZE)}>Next</Button>
                </div>
              </div>
            ) : null}
          </section>
        </TabsContent>
      </Tabs>
    </div>
  );
}
