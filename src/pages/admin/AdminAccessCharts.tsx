import { Activity, Gamepad2, Radar, ShieldAlert } from 'lucide-react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, XAxis, YAxis } from 'recharts';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ChartContainer, ChartTooltip, ChartTooltipContent } from '@/components/ui/chart';

interface PlayTimelinePoint {
  date: string;
  label: string;
  views: number;
}

interface PlayedGamePoint {
  systemId: string;
  gameKey: string;
  label: string;
  title: string;
  systemName: string;
  views: number;
}

interface SecurityTimelinePoint {
  label: string;
  probes: number;
  blocks: number;
}

interface SecurityPathPoint {
  label: string;
  path: string;
  hits: number;
  probes: number;
}

type AdminAccessChartsProps = {
  variant: 'active' | 'starts';
  timelineData: Array<{ date: string; launches: number; active: number; lan: number; wan: number; unknown: number }>;
} | {
  variant: 'overview';
  timelineData: PlayTimelinePoint[];
  topData: PlayedGamePoint[];
} | {
  variant: 'security';
  timelineData: SecurityTimelinePoint[];
  topData: SecurityPathPoint[];
};

function EmptyChart({ children }: { children: string }) {
  return <div className="grid h-52 place-items-center text-xs text-muted-foreground">{children}</div>;
}

export default function AdminAccessCharts(props: AdminAccessChartsProps) {
  if (!('topData' in props)) {
    const native = props.variant === 'active';
    const field = native ? 'active' : 'launches';
    const label = native ? 'Active registrations' : 'Confirmed starts';
    const data = props.timelineData.map(day => ({ ...day, label: day.date.slice(5).replace('-', '/') }));
    if (!data.some(d => d[field])) return <p className="py-2 text-muted-foreground">No activity in the past 14 days.</p>;
    return (
      <div role="group" aria-label={label + ' by day'}>
        <span className="sr-only">{data.map(d => d.date + ': ' + d[field]).join('; ')}</span>
        <ChartContainer className="h-28 w-full aspect-auto" config={{
          [field]: { label, color: native ? '#67d5e6' : 'hsl(var(--primary))' },
        }}>
          <BarChart data={data} margin={{ left: 0, right: 6, top: 6, bottom: 0 }}>
            <CartesianGrid vertical={false} strokeDasharray="3 3" />
            <XAxis dataKey="label" axisLine={false} tickLine={false} minTickGap={12} height={22} />
            <YAxis allowDecimals={false} axisLine={false} tickLine={false} width={32} tickCount={4} />
            <ChartTooltip cursor={{ fill: 'hsl(var(--muted) / .4)' }} content={<ChartTooltipContent />} />
            <Bar dataKey={field} radius={[3, 3, 0, 0]} maxBarSize={38} fill={`var(--color-${field})`} isAnimationActive={false} />
          </BarChart>
        </ChartContainer>
      </div>
    );
  }
  if (props.variant === 'security') {
    const hasTimeline = props.timelineData.some((point) => point.probes > 0 || point.blocks > 0);
    return (
      <div className="grid gap-3 xl:grid-cols-5">
        <Card className="min-w-0 overflow-hidden rounded-lg border-border/70 bg-card/55 xl:col-span-3">
          <CardHeader className="px-3 pb-1 pt-3">
            <CardTitle className="flex items-center gap-2 text-sm"><ShieldAlert className="size-3.5 text-amber-300" />Probe activity</CardTitle>
          </CardHeader>
          <CardContent className="px-3 pb-3">
            {!hasTimeline ? <EmptyChart>No recent probe activity.</EmptyChart> : (
              <ChartContainer className="h-52 w-full" config={{
                probes: { label: 'Probe evidence', color: 'hsl(38 92% 55%)' },
                blocks: { label: 'Addresses blocked', color: 'hsl(0 76% 62%)' },
              }}>
                <AreaChart data={props.timelineData} margin={{ left: 0, right: 8, top: 8, bottom: 0 }}>
                  <defs>
                    <linearGradient id="accessProbe" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="var(--color-probes)" stopOpacity={0.55} />
                      <stop offset="95%" stopColor="var(--color-probes)" stopOpacity={0.03} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid vertical={false} strokeDasharray="3 3" />
                  <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} />
                  <YAxis width={28} allowDecimals={false} tickLine={false} axisLine={false} />
                  <ChartTooltip content={<ChartTooltipContent />} />
                  <Area type="monotone" dataKey="probes" stroke="var(--color-probes)" fill="url(#accessProbe)" strokeWidth={2} />
                  <Area type="stepAfter" dataKey="blocks" stroke="var(--color-blocks)" fill="transparent" strokeWidth={2} />
                </AreaChart>
              </ChartContainer>
            )}
          </CardContent>
        </Card>

        <Card className="min-w-0 overflow-hidden rounded-lg border-border/70 bg-card/55 xl:col-span-2">
          <CardHeader className="px-3 pb-1 pt-3">
            <CardTitle className="flex items-center gap-2 text-sm"><Radar className="size-3.5 text-amber-300" />Targeted paths</CardTitle>
          </CardHeader>
          <CardContent className="px-3 pb-3">
            {props.topData.length === 0 ? <EmptyChart>No malicious targets recorded.</EmptyChart> : (
              <ChartContainer className="h-52 w-full" config={{
                hits: { label: 'Requests', color: 'hsl(38 92% 55%)' },
              }}>
                <BarChart data={props.topData} layout="vertical" margin={{ left: 8, right: 8, top: 8, bottom: 0 }}>
                  <CartesianGrid horizontal={false} strokeDasharray="3 3" />
                  <XAxis type="number" hide />
                  <YAxis dataKey="label" type="category" width={116} tickLine={false} axisLine={false} tickMargin={6} />
                  <ChartTooltip content={<ChartTooltipContent />} />
                  <Bar dataKey="hits" fill="var(--color-hits)" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ChartContainer>
            )}
          </CardContent>
        </Card>
      </div>
    );
  }

  const hasPlayTraffic = props.timelineData.some((point) => point.views > 0);
  const visits = props.timelineData.reduce((total, day) => total + day.views, 0);
  const peak = Math.max(0, ...props.timelineData.map(day => day.views));
  return (
    <section className="access-history" aria-label="Web page activity">
      <header>
        <div>
          <h2><Activity className="size-3.5 text-cyan-300" />Game page activity</h2>
          <p>Web visits{props.timelineData.length > 0 && <> &middot; {props.timelineData[0].label} to {props.timelineData.at(-1)?.label}</>}</p>
        </div>
        <dl>
          <div><dt>Visits</dt><dd>{visits.toLocaleString()}</dd></div>
          <div><dt>Daily peak</dt><dd>{peak.toLocaleString()}</dd></div>
        </dl>
      </header>
      <div className="access-history-body">
        <div className="access-scope">
        {!hasPlayTraffic ? <EmptyChart>Play-page visits will appear here.</EmptyChart> : (
          <ChartContainer className="access-plot w-full" config={{
            views: { label: 'Play-page visits', color: 'hsl(var(--primary))' },
          }}>
            <AreaChart data={props.timelineData} margin={{ left: 0, right: 8, top: 8, bottom: 0 }}>
              <defs>
                <linearGradient id="accessPlay" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="var(--color-views)" stopOpacity={0.42} />
                  <stop offset="95%" stopColor="var(--color-views)" stopOpacity={0.03} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} strokeDasharray="3 3" />
              <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} minTickGap={18} />
              <YAxis width={28} allowDecimals={false} tickLine={false} axisLine={false} />
              <ChartTooltip content={<ChartTooltipContent />} />
              <Area type="monotone" dataKey="views" stroke="var(--color-views)" fill="url(#accessPlay)" strokeWidth={2} />
            </AreaChart>
          </ChartContainer>
        )}
        </div>
        <aside>
          <h3><Gamepad2 className="size-3.5" />Most visited game pages</h3>
          <ol>
            {props.topData.map((game, i) => (
              <li key={JSON.stringify([game.systemId, game.gameKey])}>
                <span>{String(i + 1).padStart(2, '0')}</span>
                <img alt="" width="28" height="22" src={'/api/platform-icon/' + encodeURIComponent(game.systemId)}
                  onError={event => { event.currentTarget.style.visibility = 'hidden'; }} />
                <div><strong title={game.title}>{game.title}</strong><small>{game.systemName}</small></div>
                <b>{game.views.toLocaleString()}</b>
              </li>
            ))}
          </ol>
          {!props.topData.length && <p>No visits yet.</p>}
        </aside>
      </div>
    </section>
  );
}
