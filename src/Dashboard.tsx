// Adapted from the Astryx Analytics, Portfolio, and Service Monitoring Dashboard templates (MIT).
import { useId } from 'react';
import { Badge } from '@astryxdesign/core/Badge';
import { Card } from '@astryxdesign/core/Card';
import { Grid } from '@astryxdesign/core/Grid';
import { HStack, VStack } from '@astryxdesign/core/Layout';
import { StatusDot, type StatusDotVariant } from '@astryxdesign/core/StatusDot';
import { Heading, Text } from '@astryxdesign/core/Text';
import {
  Activity, ArrowDownRight, ArrowUpRight, Bell, Clock3, Footprints, LogIn, LogOut, Users,
  type LucideIcon,
} from 'lucide-react';
import {
  Area, AreaChart, CartesianGrid, Line, LineChart, Pie, PieChart, ResponsiveContainer,
  Tooltip, XAxis, YAxis,
} from 'recharts';
import type { DashboardData, LiveStatus, LiveUpdate } from './api';
import { formatDateTime, formatTime, type RangePreset } from './time';
import './dashboard.css';

type AlertUpdate = Extract<LiveUpdate, { type: 'alert' }>;

export interface DashboardProps {
  data: DashboardData | null;
  alerts: AlertUpdate[];
  liveUpdate?: Extract<LiveUpdate, { type: 'occupancy' }> | null;
  status: LiveStatus;
  range: RangePreset;
  zone: string;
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
const countFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
const percentFormat = new Intl.NumberFormat(undefined, {
  maximumFractionDigits: 1, style: 'percent', signDisplay: 'exceptZero',
});

function MetricCard({
  label, icon: Icon, tone, value, unit, comparison, fallback, isLoading,
}: {
  label: string;
  icon: LucideIcon;
  tone: 'blue' | 'teal' | 'violet';
  value: number | null;
  unit: string;
  comparison: number | null | undefined;
  fallback: string;
  isLoading?: boolean;
}) {
  const Direction = (comparison ?? 0) < 0 ? ArrowDownRight : ArrowUpRight;

  return (
    <Card padding={5}>
      <VStack gap={3}>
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
              <Text type="supporting" color="secondary">vs. yesterday</Text>
            </>
          ) : (
            <Text type="supporting" color="secondary">{isLoading && value === null ? 'Loading…' : fallback}</Text>
          )}
        </HStack>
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
          <PanelTitle title="Live alerts" subtitle="Zone entry and exit activity" />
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

export function Dashboard({ data, alerts, liveUpdate, status, range, zone, isLoading }: DashboardProps) {
  const gradientId = useId();
  const occupancy = data?.occupancy ?? [];
  const demographics = data?.demographics ?? [];
  const liveOccupancy = liveUpdate?.occupancy ?? data?.liveOccupancy ?? null;
  const baseline = data?.comparison.occupancyBaseline;
  const occupancyComparison = liveOccupancy != null && baseline != null && baseline > 0
    ? ((liveOccupancy - baseline) / baseline) * 100
    : data?.comparison.occupancy;
  const groups = genders.map(gender => ({
    ...gender, count: demographics.reduce((sum, point) => sum + point[gender.key], 0),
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
          comparison={occupancyComparison}
          fallback={liveOccupancy === null ? 'Awaiting a live reading' : 'People currently inside'}
        />
        <MetricCard
          label="Today's footfall" icon={Footprints} tone="teal" value={data?.footfall ?? null} unit="entries"
          comparison={data?.comparison.footfall} fallback="Entries recorded today" isLoading={isLoading}
        />
        <MetricCard
          label="Average dwell time" icon={Clock3} tone="violet" value={data?.averageDwellMinutes ?? null} unit="min"
          comparison={data?.comparison.dwell} fallback="Time spent per visit today" isLoading={isLoading}
        />
      </Grid>

      <div className="dashboard-panel-grid">
        <Card padding={5}>
          <VStack gap={4}>
            <div className="dashboard-panel-heading">
              <PanelTitle title="Occupancy over time" subtitle="Hourly average number of people on site" />
              <Badge label={ranges[range]} variant="neutral" />
            </div>
            <div className="dashboard-chart dashboard-chart--main">
              {occupancy.length ? (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={occupancy} margin={chartMargin} title="Occupancy over time">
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
                      dataKey="occupancy" name="Occupancy" stroke={seriesBlue} fill={`url(#${gradientId})`}
                      type="monotone" strokeWidth={2.5} dot={occupancy.length === 1} isAnimationActive={false}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              ) : <ChartEmpty loading={isLoading} description="No occupancy readings for this period." />}
            </div>
          </VStack>
        </Card>

        <Card padding={5}>
          <VStack gap={4}>
            <PanelTitle title="Audience breakdown" subtitle="Recorded demographics in this period" />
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
                      {visitorCount > 0 && <Tooltip contentStyle={tooltipStyle} />}
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="dashboard-donut-center" aria-hidden>
                    <strong>{countFormat.format(visitorCount)}</strong>
                    <span>Total recorded</span>
                  </div>
                </div>
                <ul className="dashboard-breakdown" aria-label={`Audience breakdown, ${countFormat.format(visitorCount)} total recorded`}>
                  {visibleGroups.map(group => (
                    <li key={group.key}>
                      <Swatch label={group.label} fill={group.fill} />
                      <strong>{countFormat.format(group.count)}</strong>
                      <small>{visitorCount > 0 ? Math.round(group.count / visitorCount * 100) : 0}%</small>
                    </li>
                  ))}
                </ul>
              </>
            ) : <ChartEmpty loading={isLoading} description="No demographics for this period." />}
          </VStack>
        </Card>

        <Card padding={5}>
          <VStack gap={4}>
            <div className="dashboard-panel-heading">
              <PanelTitle title="Demographic trends" subtitle="Recorded counts over time" />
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
                    <Tooltip labelFormatter={value => formatDateTime(Number(value), zone)} contentStyle={tooltipStyle} />
                    {visibleGroups.map(group => (
                      <Line
                        key={group.key} dataKey={group.key} name={group.label} stroke={group.fill} type="monotone"
                        strokeWidth={2.5} dot={demographics.length === 1} isAnimationActive={false}
                      />
                    ))}
                  </LineChart>
                </ResponsiveContainer>
              ) : <ChartEmpty loading={isLoading} description="No demographic readings for this period." />}
            </div>
          </VStack>
        </Card>

        <AlertsFeed alerts={alerts} status={status} zone={zone} />
      </div>
    </div>
  );
}
