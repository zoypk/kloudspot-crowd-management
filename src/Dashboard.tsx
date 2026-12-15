// Adapted from the Astryx Analytics, Portfolio, and Service Monitoring Dashboard templates (MIT).
import { useId, useState } from 'react';
import { Badge } from '@astryxdesign/core/Badge';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Grid } from '@astryxdesign/core/Grid';
import { HStack, VStack } from '@astryxdesign/core/Layout';
import { StatusDot, type StatusDotVariant } from '@astryxdesign/core/StatusDot';
import { Heading, Text } from '@astryxdesign/core/Text';
import {
  Activity, ArrowDownRight, ArrowRight, ArrowUpRight, Bell, Clock3, Footprints, LogIn, LogOut, Users,
  type LucideIcon,
} from 'lucide-react';
import {
  Area, AreaChart, CartesianGrid, Line, LineChart, Pie, PieChart, ResponsiveContainer,
  Tooltip, XAxis, YAxis,
} from 'recharts';
import { percentChange, type DashboardData, type LiveStatus, type LiveUpdate, type Zone } from './api';
import { formatDateTime, formatTime, nextLocalDay, type RangePreset } from './time';
import './dashboard.css';

type AlertUpdate = Extract<LiveUpdate, { type: 'alert' }>;
export type OccupancyReading = { occupancy: number; timestamp: number; connection: symbol };

export interface DashboardProps {
  data: DashboardData | null;
  alerts: AlertUpdate[];
  liveUpdate: OccupancyReading | null;
  zones: Zone[];
  zoneReadings: ReadonlyMap<string, OccupancyReading>;
  status: LiveStatus;
  connection: symbol;
  range: RangePreset;
  zone: string;
  openVisitsHref: string;
  isLoading?: boolean;
}

const ranges: Record<RangePreset, string> = {
  today: 'Today', yesterday: 'Yesterday', last7: 'Last 7 days', last30: 'Last 30 days',
};
const feedStatus: Record<LiveStatus, { label: string; variant: StatusDotVariant }> = {
  connected: { label: 'Live', variant: 'success' },
  connecting: { label: 'Connecting…', variant: 'warning' },
  disconnected: { label: 'Offline', variant: 'neutral' },
};
const genders = [
  { key: 'male', label: 'Male', fill: 'var(--blue, #315de8)' },
  { key: 'female', label: 'Female', fill: 'var(--teal, #0e9c89)' },
  { key: 'unknown', label: 'Unknown', fill: '#919caf' },
] as const;
const seriesBlue = 'var(--blue, #315de8)';
const seriesPrior = '#64748b';
const countFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
const percentFormat = new Intl.NumberFormat(undefined, {
  maximumFractionDigits: 1, style: 'percent', signDisplay: 'exceptZero',
});

function MetricCard({
  label, icon: Icon, tone, value, unit, comparison, comparisonLabel, fallback, isLoading, updated,
}: {
  label: string;
  icon: LucideIcon;
  tone: 'blue' | 'teal' | 'violet';
  value: number | null;
  unit: string;
  comparison: number | null | undefined;
  comparisonLabel?: string;
  fallback: string;
  isLoading?: boolean;
  updated?: string;
}) {
  const Direction = (comparison ?? 0) < 0 ? ArrowDownRight : ArrowUpRight;

  return (
    <Card padding={5} className={updated ? 'dashboard-metric-live' : undefined}>
      <VStack gap={2}>
        <HStack gap={3} vAlign="center">
          <span className={`dashboard-metric-icon dashboard-metric-icon--${tone}`}><Icon size={19} aria-hidden /></span>
          <Heading level={2} className="dashboard-metric-title">{label}</Heading>
        </HStack>
        <div className="dashboard-metric-value">
          <strong>{value === null ? '—' : countFormat.format(value)}</strong>
          {value !== null && <Text type="supporting" color="secondary">{unit}</Text>}
        </div>
        <HStack gap={2} vAlign="center" wrap="wrap">
          {comparison != null && value != null ? (
            <>
              <Badge
                variant="blue"
                label={percentFormat.format(comparison / 100)}
                icon={comparison !== 0 && <Direction size={13} aria-hidden />}
              />
              <Text type="supporting" color="secondary">{comparisonLabel ?? 'vs. same time yesterday'}</Text>
            </>
          ) : (
            <Text type="supporting" color="secondary">{isLoading && value === null ? 'Loading…' : fallback}</Text>
          )}
        </HStack>
        {updated && <Text type="supporting" color="secondary">{updated}</Text>}
      </VStack>
    </Card>
  );
}

function Swatch({ fill, label }: { fill: string; label: string }) {
  return (
    <HStack gap={2} vAlign="center">
      <span className="dashboard-swatch" style={{ background: fill }} aria-hidden />
      <Text type="supporting" color="secondary">{label}</Text>
    </HStack>
  );
}

function PanelTitle({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <VStack gap={1}>
      <Heading level={2} className="dashboard-panel-title">{title}</Heading>
      <Text type="supporting" color="secondary">{subtitle}</Text>
    </VStack>
  );
}

function ChartEmpty({ loading, description }: { loading?: boolean; description: string }) {
  return (
    <div className="dashboard-chart-empty" role="status">
      <span className="dashboard-empty-icon"><Activity size={21} aria-hidden /></span>
      <Text type="supporting" color="secondary">{loading ? 'Loading analytics…' : description}</Text>
    </div>
  );
}

function HistoryTable<Key extends string>({ label, caption, zone, points, columns }: {
  label: string;
  caption: string;
  zone: string;
  points: ({ timestamp: number } & Partial<Record<Key, number>>)[];
  columns: readonly { key: Key; label: string }[];
}) {
  const [open, setOpen] = useState(false);
  const dateFormat = open ? new Intl.DateTimeFormat('en-US', {
    timeZone: zone, month: 'short', day: 'numeric', year: 'numeric',
    hour: 'numeric', minute: '2-digit', timeZoneName: 'shortOffset',
  }) : null;

  return (
    <details className="dashboard-history" onToggle={event => setOpen(event.currentTarget.open)}>
      <summary>{label} data table</summary>
      {dateFormat && <div className="dashboard-history-scroll" role="region" aria-label={`${label} readings`} tabIndex={0}>
        <table>
          <caption>{caption} · {zone.replaceAll('_', ' ')} local time</caption>
          <thead>
            <tr>
              <th scope="col">Date and time</th>
              {columns.map(({ key, label }) => <th key={key} scope="col">{label}</th>)}
            </tr>
          </thead>
          <tbody>
            {points.map(point => (
              <tr key={point.timestamp}>
                <th scope="row">{dateFormat.format(point.timestamp)}</th>
                {columns.map(({ key }) => {
                  const value = point[key];
                  return <td key={key}>{value === undefined ? 'Unavailable' : countFormat.format(value)}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>}
    </details>
  );
}

const chartMargin = { left: 0, right: 14, top: 9, bottom: 0 };
const chartTick = { fill: 'var(--muted, #53647a)', fontSize: 12 };
const tooltipStyle = {
  background: '#fff', border: '1px solid var(--line, #e2e7ef)', borderRadius: 10,
  boxShadow: '0 8px 20px rgba(24, 39, 68, 0.08)', fontSize: 13,
};

function distinctTicks(points: { timestamp: number }[], format: (timestamp: number) => string): number[] {
  const labels = new Set<string>();
  const ticks: number[] = [];
  for (const { timestamp } of points) {
    const label = format(timestamp);
    if (!labels.has(label)) {
      labels.add(label);
      ticks.push(timestamp);
    }
  }
  return ticks;
}

function severityVariant(severity: string) {
  const value = severity.toLowerCase();
  if (['critical', 'high', 'error'].includes(value)) return 'red';
  if (['warning', 'medium'].includes(value)) return 'yellow';
  return 'neutral';
}

function AlertsFeed({ alerts, status, zone }: Pick<DashboardProps, 'alerts' | 'status' | 'zone'>) {
  const connection = feedStatus[status];

  return (
    <Card padding={5}>
      <VStack gap={4}>
        <div className="dashboard-panel-heading">
          <PanelTitle title="Live alerts" subtitle="Latest zone entries and exits" />
          <span className="dashboard-connection" role="status">
            <StatusDot label="Alert stream status" variant={connection.variant} />
            {connection.label}
          </span>
        </div>
        {alerts.length ? (
          <ul className="dashboard-alerts" aria-label="Recent movement alerts">
            {alerts.slice(0, 5).map((alert, index) => {
              const EntryIcon = alert.action === 'entry' ? LogIn : LogOut;
              return (
                <li key={alert.id ?? `${alert.timestamp}/${alert.action}/${alert.zone}/${index}`}>
                  <span className={`dashboard-alert-icon dashboard-alert-icon--${alert.action}`}><EntryIcon size={16} aria-hidden /></span>
                  <div className="dashboard-alert-detail">
                    <strong>{alert.action === 'entry' ? 'Entry' : 'Exit'} · {alert.zone}</strong>
                    <small>{alert.site} · {formatTime(alert.timestamp, zone)}</small>
                  </div>
                  {alert.severity && <Badge variant={severityVariant(alert.severity)} label={alert.severity} />}
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="dashboard-alert-empty">
            <span className="dashboard-empty-icon"><Bell size={19} aria-hidden /></span>
            <strong>No recent alerts</strong>
            <Text type="supporting" color="secondary">
              {status === 'disconnected' ? 'The live alert stream is offline.' : 'New activity will appear here.'}
            </Text>
          </div>
        )}
      </VStack>
    </Card>
  );
}

function ZoneOccupancy({ zones, zoneReadings, status, connection, zone, openVisitsHref }: Pick<DashboardProps, 'zones' | 'zoneReadings' | 'status' | 'connection' | 'zone' | 'openVisitsHref'>) {
  if (!zones.length) return null;
  return (
    <Card padding={3} className="dashboard-zones">
      <div className="dashboard-zone-heading">
        <Heading level={2} className="dashboard-panel-title">Occupancy by zone</Heading>
        <Button href={openVisitsHref} label="Review open visits" variant="ghost" size="sm"
          endContent={<ArrowRight size={15} aria-hidden />} />
      </div>
      <dl className="dashboard-zone-list">
        {zones.map(({ id, name }) => {
          const reading = zoneReadings.get(id);
          return <div className="dashboard-zone" key={id}>
            <dt>{name}</dt>
            {reading
              ? <dd><strong>{countFormat.format(reading.occupancy)}</strong> <span>people</span>
                <small>{status === 'connected' && reading.connection === connection ? 'Updated' : 'Last known'} {formatTime(reading.timestamp, zone)}</small></dd>
              : <dd className="dashboard-zone-pending">Waiting for a reading</dd>}
          </div>;
        })}
      </dl>
    </Card>
  );
}

export function Dashboard({ data, alerts, liveUpdate, status, connection, range, zone, isLoading, zones, zoneReadings, openVisitsHref }: DashboardProps) {
  const gradientId = useId();
  const occupancy = data?.occupancy ?? [];
  const previousDay = range === 'today' && data?.previousOccupancy.length
    ? new Map(data.previousOccupancy.map(point => [nextLocalDay(point.timestamp, zone), point.occupancy]))
    : null;
  const occupancySeries = previousDay
    ? occupancy.map(point => ({ ...point, yesterday: previousDay.get(point.timestamp) }))
    : occupancy;
  const hasPriorDay = occupancy.some(point => previousDay?.has(point.timestamp));
  const demographics = data?.demographics ?? [];
  const liveOccupancy = liveUpdate?.occupancy ?? data?.liveOccupancy ?? null;
  const baseline = data?.comparison.occupancyBaseline;
  const liveReading = status === 'connected' && liveUpdate?.connection === connection;
  const occupancyComparison = liveReading ? percentChange(liveOccupancy, baseline ?? null) : null;
  const currentReading = liveUpdate && new Intl.DateTimeFormat(undefined, {
    hour: 'numeric', minute: '2-digit', second: '2-digit', timeZone: zone,
  }).format(liveUpdate.timestamp);
  const unavailable = data?.unavailable ?? [];
  const noDemographics = unavailable.includes('demographics') ? 'Demographics are temporarily unavailable.' : 'No demographics for this period.';
  const groups = genders.map(gender => ({
    ...gender, count: demographics.length
      ? demographics.reduce((sum, point) => sum + point[gender.key], 0) / demographics.length
      : 0,
  }));
  const visibleGroups = groups.filter(group => group.key !== 'unknown' || group.count > 0);
  const visitorCount = groups.reduce((sum, group) => sum + group.count, 0);
  const calendarFormat = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', timeZone: zone });
  const axisTime = (value: number) => range === 'today' || range === 'yesterday'
    ? formatTime(value, zone) : calendarFormat.format(value);

  return (
    <div className="dashboard" aria-busy={isLoading || undefined}>
      <Grid columns={{ minWidth: 205, max: 3, repeat: 'fit' }} gap={4}>
        <MetricCard
          label="Live occupancy" icon={Users} tone="blue" value={liveOccupancy} unit="people"
          comparison={occupancyComparison} comparisonLabel="vs. yesterday’s hourly average"
          fallback={liveOccupancy === null ? 'Awaiting a live reading' : liveReading ? 'People currently inside' : 'Latest received count'}
          updated={currentReading ? `${liveReading ? 'Updated' : 'Last known at'} ${currentReading} venue time` : undefined}
        />
        <MetricCard
          label="Today's footfall" icon={Footprints} tone="teal" value={data?.footfall ?? null} unit="entries"
          comparison={data?.comparison.footfall}
          fallback={unavailable.includes('footfall') ? 'Footfall is temporarily unavailable.' : 'Entries recorded today'}
          isLoading={isLoading}
        />
        <MetricCard
          label="Today’s average dwell time" icon={Clock3} tone="violet" value={data?.averageDwellMinutes ?? null} unit="min"
          comparison={data?.comparison.dwell}
          fallback={unavailable.includes('dwell') ? 'Dwell time is temporarily unavailable.'
            : data?.averageDwellMinutes == null ? 'No dwell times recorded today' : 'Based on recorded dwell times'}
          isLoading={isLoading}
        />
      </Grid>

      <ZoneOccupancy zones={zones} zoneReadings={zoneReadings} status={status} connection={connection} zone={zone}
        openVisitsHref={openVisitsHref} />
      <div className="dashboard-panel-grid">
        <Card padding={5}>
          <VStack gap={4}>
            <div className="dashboard-panel-heading">
              <PanelTitle title="Occupancy over time" subtitle="Hourly average number of people on site" />
              {hasPriorDay
                ? <div className="dashboard-chart-legend">
                  <Swatch fill={seriesBlue} label="Today" />
                  <span className="dashboard-prior-label"><span aria-hidden="true" />Yesterday</span>
                </div>
                : <Badge label={ranges[range]} variant="neutral" />}
            </div>
            <div className="dashboard-chart dashboard-chart--main">
              {occupancy.length ? (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={occupancySeries} margin={chartMargin} title="Occupancy over time">
                    <defs>
                      <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
                        <stop offset="4%" stopColor={seriesBlue} stopOpacity={0.19} />
                        <stop offset="100%" stopColor={seriesBlue} stopOpacity={0.01} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid vertical={false} stroke="var(--line, #e2e7ef)" strokeDasharray="4 4" />
                    <XAxis
                      dataKey="timestamp" type="number" domain={['dataMin', 'dataMax']}
                      ticks={distinctTicks(occupancy, axisTime)} tickFormatter={axisTime} tick={chartTick}
                      tickLine={false} axisLine={false} minTickGap={22}
                    />
                    <YAxis width={36} tick={chartTick} tickLine={false} axisLine={false} allowDecimals={false} />
                    <Tooltip labelFormatter={value => formatDateTime(Number(value), zone)} contentStyle={tooltipStyle} />
                    <Area
                      dataKey="occupancy" name={hasPriorDay ? 'Today' : 'Occupancy'} stroke={seriesBlue} fill={`url(#${gradientId})`}
                      type="monotone" strokeWidth={2.5} dot={occupancy.length === 1} isAnimationActive={false}
                    />
                    {hasPriorDay && <Area dataKey="yesterday" name="Yesterday" type="monotone"
                      stroke={seriesPrior} strokeWidth={1.6} strokeDasharray="6 4" fill="none"
                      dot={occupancy.length === 1} isAnimationActive={false} />}
                  </AreaChart>
                </ResponsiveContainer>
              ) : <ChartEmpty loading={isLoading} description={unavailable.includes('occupancy')
                ? 'Historical occupancy is temporarily unavailable.' : 'No occupancy readings for this period.'} />}
            </div>
            {occupancy.length > 0 && <HistoryTable label="Occupancy" points={occupancySeries} zone={zone}
              caption={hasPriorDay ? 'Hourly averages (people), with yesterday aligned by local hour' : 'Hourly occupancy averages (people)'}
              columns={hasPriorDay ? [{ key: 'occupancy', label: 'Today' }, { key: 'yesterday', label: 'Yesterday' }]
                : [{ key: 'occupancy', label: 'Occupancy' }]} />}
          </VStack>
        </Card>

        <AlertsFeed alerts={alerts} status={status} zone={zone} />

        <Card padding={5} className="dashboard-demographics">
          <VStack gap={4}>
            <div className="dashboard-panel-heading">
              <PanelTitle title="Demographic trends" subtitle="Hourly average occupancy by recorded gender" />
              <div className="dashboard-chart-legend">
                {visibleGroups.map(group => <Swatch key={group.key} label={group.label} fill={group.fill} />)}
              </div>
            </div>
            <div className="dashboard-chart dashboard-chart--trends">
              {demographics.length ? (
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={demographics} margin={chartMargin} title="Demographic trends over time">
                    <CartesianGrid vertical={false} stroke="var(--line, #e2e7ef)" strokeDasharray="4 4" />
                    <XAxis
                      dataKey="timestamp" type="number" domain={['dataMin', 'dataMax']}
                      ticks={distinctTicks(demographics, axisTime)} tickFormatter={axisTime} tick={chartTick}
                      tickLine={false} axisLine={false} minTickGap={22}
                    />
                    <YAxis width={36} tick={chartTick} tickLine={false} axisLine={false} allowDecimals={false} />
                      <Tooltip labelFormatter={value => formatDateTime(Number(value), zone)} contentStyle={tooltipStyle}
                        formatter={value => countFormat.format(Number(value))} />
                    {visibleGroups.map(group => (
                      <Line
                        key={group.key} dataKey={group.key} name={group.label} stroke={group.fill} type="monotone"
                        strokeWidth={2.5} strokeDasharray={group.key === 'female' ? '6 4' : group.key === 'unknown' ? '2 3' : undefined}
                        dot={demographics.length === 1} isAnimationActive={false}
                      />
                    ))}
                  </LineChart>
                </ResponsiveContainer>
              ) : <ChartEmpty loading={isLoading} description={noDemographics} />}
            </div>
            {demographics.length > 0 && <HistoryTable label="Demographics" points={demographics} zone={zone}
              caption="Hourly averages by recorded gender (people)" columns={visibleGroups} />}
          </VStack>
        </Card>

        <Card padding={5} className="dashboard-audience">
          <VStack gap={4}>
            <PanelTitle title="Audience breakdown" subtitle="Average occupancy by recorded gender" />
            {demographics.length ? (
              <>
                <div className="dashboard-donut">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart title="Audience breakdown by recorded gender">
                      <Pie
                        data={visitorCount > 0 ? visibleGroups.filter(group => group.count > 0) : [{ label: 'No visitors', count: 1, fill: '#e9edf4' }]}
                        dataKey="count" nameKey="label" innerRadius="70%" outerRadius="93%" startAngle={90} endAngle={-270}
                        paddingAngle={visibleGroups.filter(group => group.count > 0).length > 1 ? 3 : 0}
                        stroke="none" cornerRadius={4} isAnimationActive={false}
                      />
                      {visitorCount > 0 && <Tooltip contentStyle={tooltipStyle} formatter={value => countFormat.format(Number(value))} />}
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="dashboard-donut-center" aria-hidden>
                    <strong>{countFormat.format(visitorCount)}</strong>
                    <span>Average present</span>
                  </div>
                </div>
                <ul className="dashboard-breakdown" aria-label={`Audience breakdown, ${countFormat.format(visitorCount)} people present on average`}>
                  {visibleGroups.map(group => (
                    <li key={group.key}>
                      <Swatch label={group.label} fill={group.fill} />
                      <strong>{countFormat.format(group.count)}</strong>
                      <small>{visitorCount > 0 ? Math.round(group.count / visitorCount * 100) : 0}%</small>
                    </li>
                  ))}
                </ul>
              </>
            ) : <ChartEmpty loading={isLoading} description={noDemographics} />}
          </VStack>
        </Card>
      </div>
    </div>
  );
}
