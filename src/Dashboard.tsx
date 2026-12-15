// Adapted from the Astryx Analytics, Portfolio, and Service Monitoring Dashboard templates (MIT).
import { lazy, Suspense, useState, type ReactNode } from 'react';
import { Badge } from '@astryxdesign/core/Badge';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Grid } from '@astryxdesign/core/Grid';
import { HStack, VStack } from '@astryxdesign/core/Layout';
import { Heading, Text } from '@astryxdesign/core/Text';
import {
  Activity, ArrowDownRight, ArrowRight, ArrowUpRight, Clock3, Footprints, Users,
  type LucideIcon,
} from 'lucide-react';
import { AlertsFeed, type AlertsProps } from './AlertsFeed';
import { percentChange, type DashboardPanel, type DashboardPanelData, type LiveStatus, type Zone } from './api';
import { formatDateTime, formatTime, nextLocalDay, type RangePreset } from './time';
import './dashboard.css';

const chartModule = import('./DashboardCharts');
const OccupancyChart = lazy(() => chartModule.then(module => ({ default: module.OccupancyChart })));
const DemographicsChart = lazy(() => chartModule.then(module => ({ default: module.DemographicsChart })));
const AudienceChart = lazy(() => chartModule.then(module => ({ default: module.AudienceChart })));
const chartLoading = <div className="dashboard-chart-placeholder" role="status">Loading chart…</div>;

export type OccupancyReading = { occupancy: number; timestamp: number; connection: symbol };
export type PanelState<Data = unknown> = {
  data: Data | undefined;
  status: 'loading' | 'ready' | 'error' | 'idle';
  revision?: number;
};
export type DashboardPanels = { [Panel in DashboardPanel]: PanelState<DashboardPanelData[Panel]> };

export interface DashboardProps extends AlertsProps {
  panels: DashboardPanels;
  onRetry: (panel: DashboardPanel) => void;
  liveUpdate: OccupancyReading | null;
  zones: Zone[];
  zoneReadings: ReadonlyMap<string, OccupancyReading>;
  status: LiveStatus;
  connection: symbol;
  range: RangePreset;
  zone: string;
  openVisitsHref: string;
}

const ranges: Record<RangePreset, string> = {
  today: 'Today', yesterday: 'Yesterday', last7: 'Last 7 days', last30: 'Last 30 days',
};
const genders = [
  { key: 'male', label: 'Male', fill: 'var(--chart-blue)' },
  { key: 'female', label: 'Female', fill: 'var(--chart-teal)' },
  { key: 'unknown', label: 'Unknown', fill: 'var(--chart-unknown)' },
] as const;
const seriesBlue = 'var(--chart-blue)';
const countFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
const percentFormat = new Intl.NumberFormat(undefined, {
  maximumFractionDigits: 1, style: 'percent', signDisplay: 'exceptZero',
});

function MetricCard({
  label, icon: Icon, tone, value, unit, comparison, comparisonLabel, fallback, updated, children,
}: {
  label: string;
  icon: LucideIcon;
  tone: 'blue' | 'teal' | 'violet';
  value: number | null;
  unit: string;
  comparison: number | null | undefined;
  comparisonLabel?: string;
  fallback?: string;
  updated?: string;
  children?: ReactNode;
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
        {comparison != null && value != null ? (
          <HStack gap={2} vAlign="center" wrap="wrap">
            <Badge
              variant="blue"
              label={percentFormat.format(comparison / 100)}
              icon={comparison !== 0 && <Direction size={13} aria-hidden />}
            />
            <Text type="supporting" color="secondary">{comparisonLabel ?? 'vs. same time yesterday'}</Text>
          </HStack>
        ) : fallback && <Text type="supporting" color="secondary">{fallback}</Text>}
        {updated && <Text type="supporting" color="secondary">{updated}</Text>}
        {children}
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

function PanelStatus({ state, label, onRetry, fallback, comparison }: {
  state: PanelState;
  label: string;
  onRetry: () => void;
  fallback?: string;
  comparison?: boolean;
}) {
  const retained = state.data !== undefined;
  const copy = comparison ? {
    loading: 'Loading yesterday’s comparison…',
    refreshing: 'Updating yesterday’s comparison…',
    failed: 'Yesterday’s comparison is unavailable.',
    stale: 'Could not update yesterday’s comparison.',
  } : {
    loading: 'Loading…',
    refreshing: 'Refreshing… Showing the last snapshot.',
    failed: 'Temporarily unavailable.',
    stale: 'Refresh failed. Showing the last snapshot.',
  };
  const message = state.status === 'ready' ? fallback
    : state.status === 'error' ? retained ? copy.stale : copy.failed
      : retained ? copy.refreshing : copy.loading;
  if (!message) return null;

  return (
    <HStack gap={2} vAlign="center" wrap="wrap">
      <div role="status" aria-label={label}>
        <Text type="supporting" color="secondary">{message}</Text>
      </div>
      {state.status === 'error' &&
        <Button label={`Retry ${label}`} variant="secondary" size="sm" onClick={onRetry} />}
    </HStack>
  );
}

function ChartEmpty({ state, label, description, onRetry }: {
  state: PanelState; label: string; description: string; onRetry: () => void;
}) {
  return (
    <div className="dashboard-chart-empty">
      <span className="dashboard-empty-icon"><Activity size={21} aria-hidden /></span>
      <PanelStatus state={state} label={label} onRetry={onRetry} fallback={description} />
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

function comparePanels(current: PanelState<number | null>, prior: PanelState<number | null>) {
  return current.status === 'ready' && prior.status === 'ready' && current.revision === prior.revision
    ? percentChange(current.data ?? null, prior.data ?? null) : null;
}

export function Dashboard({ panels, onRetry, alerts, updateAlerts, liveUpdate, status, connection, range, zone, zones, zoneReadings, openVisitsHref }: DashboardProps) {
  const { occupancy: occupancyPanel, priorOccupancy, demographics: demographicPanel, footfall, priorFootfall, dwell, priorDwell } = panels;
  const occupancy = occupancyPanel.data?.points ?? [];
  const previousDay = range === 'today' && occupancyPanel.status === 'ready' && priorOccupancy.status === 'ready'
    && occupancyPanel.revision === priorOccupancy.revision && priorOccupancy.data?.points.length
    ? new Map(priorOccupancy.data.points.map(point => [nextLocalDay(point.timestamp, zone), point.occupancy]))
    : null;
  const occupancySeries = previousDay
    ? occupancy.map(point => ({ ...point, yesterday: previousDay.get(point.timestamp) }))
    : occupancy;
  const hasPriorDay = occupancy.some(point => previousDay?.has(point.timestamp));
  const demographics = demographicPanel.data ?? [];
  const liveOccupancy = liveUpdate?.occupancy ?? occupancyPanel.data?.liveOccupancy ?? null;
  const baseline = priorOccupancy.status === 'ready' ? priorOccupancy.data?.baseline : null;
  const liveReading = status === 'connected' && liveUpdate?.connection === connection;
  const occupancyComparison = liveReading ? percentChange(liveOccupancy, baseline ?? null) : null;
  const currentReading = liveUpdate && new Intl.DateTimeFormat(undefined, {
    hour: 'numeric', minute: '2-digit', second: '2-digit', timeZone: zone,
  }).format(liveUpdate.timestamp);
  const noDemographics = 'No demographics for this period.';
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
    <div className="dashboard">
      <Grid columns={{ minWidth: 205, max: 3, repeat: 'fit' }} gap={4}>
        <MetricCard
          label="Live occupancy" icon={Users} tone="blue" value={liveOccupancy} unit="people"
          comparison={occupancyComparison} comparisonLabel="vs. yesterday’s hourly average"
          fallback={liveOccupancy === null ? 'Awaiting a live reading' : liveReading ? 'People currently inside' : 'Latest received count'}
          updated={currentReading ? `${liveReading ? 'Updated' : 'Last known at'} ${currentReading} venue time` : undefined}
        >
          {range !== 'today' && <PanelStatus state={priorOccupancy} label="yesterday’s occupancy comparison"
            onRetry={() => onRetry('priorOccupancy')} comparison />}
        </MetricCard>
        <MetricCard
          label="Today's footfall" icon={Footprints} tone="teal" value={footfall.data ?? null} unit="entries"
          comparison={comparePanels(footfall, priorFootfall)}
          fallback={footfall.status === 'ready' ? 'Entries recorded today' : undefined}
        >
          <PanelStatus state={footfall} label="today’s footfall" onRetry={() => onRetry('footfall')} />
          {footfall.data !== undefined && <PanelStatus state={priorFootfall} label="yesterday’s footfall"
            onRetry={() => onRetry('priorFootfall')} comparison />}
        </MetricCard>
        <MetricCard
          label="Today’s average dwell time" icon={Clock3} tone="violet" value={dwell.data ?? null} unit="min"
          comparison={comparePanels(dwell, priorDwell)}
          fallback={dwell.status === 'ready'
            ? dwell.data == null ? 'No dwell times recorded today' : 'Based on recorded dwell times'
            : undefined}
        >
          <PanelStatus state={dwell} label="today’s dwell time" onRetry={() => onRetry('dwell')} />
          {dwell.data != null && <PanelStatus state={priorDwell} label="yesterday’s dwell time"
            onRetry={() => onRetry('priorDwell')} comparison />}
        </MetricCard>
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
            {occupancy.length > 0 && <PanelStatus state={occupancyPanel} label="historical occupancy"
              onRetry={() => onRetry('occupancy')} />}
            {range === 'today' && <PanelStatus state={priorOccupancy} label="yesterday’s occupancy comparison"
              onRetry={() => onRetry('priorOccupancy')} comparison />}
            <div className="dashboard-chart dashboard-chart--main">
              {occupancy.length ? (
                <Suspense fallback={chartLoading}>
                  <OccupancyChart occupancySeries={occupancySeries} axisTime={axisTime} zone={zone} hasPriorDay={hasPriorDay} />
                </Suspense>
              ) : <ChartEmpty state={occupancyPanel} label="historical occupancy"
                description="No occupancy readings for this period." onRetry={() => onRetry('occupancy')} />}
            </div>
            {occupancy.length > 0 && <HistoryTable label="Occupancy" points={occupancySeries} zone={zone}
              caption={hasPriorDay ? 'Hourly averages (people), with yesterday aligned by local hour' : 'Hourly occupancy averages (people)'}
              columns={hasPriorDay ? [{ key: 'occupancy', label: 'Today' }, { key: 'yesterday', label: 'Yesterday' }]
                : [{ key: 'occupancy', label: 'Occupancy' }]} />}
          </VStack>
        </Card>

        <AlertsFeed alerts={alerts} updateAlerts={updateAlerts} status={status} zone={zone} />

        <Card padding={5} className="dashboard-demographics">
          <VStack gap={4}>
            <div className="dashboard-panel-heading">
              <PanelTitle title="Demographic trends" subtitle="Hourly average occupancy by recorded gender" />
              <div className="dashboard-chart-legend">
                {visibleGroups.map(group => <Swatch key={group.key} label={group.label} fill={group.fill} />)}
              </div>
            </div>
            {demographics.length > 0 && <PanelStatus state={demographicPanel} label="demographic trends"
              onRetry={() => onRetry('demographics')} />}
            <div className="dashboard-chart dashboard-chart--trends">
              {demographics.length ? (
                <Suspense fallback={chartLoading}>
                  <DemographicsChart demographics={demographics} axisTime={axisTime} zone={zone} visibleGroups={visibleGroups} />
                </Suspense>
              ) : <ChartEmpty state={demographicPanel} label="demographic trends"
                description={noDemographics} onRetry={() => onRetry('demographics')} />}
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
                <PanelStatus state={demographicPanel} label="audience breakdown" onRetry={() => onRetry('demographics')} />
                <div className="dashboard-donut">
                  <Suspense fallback={chartLoading}>
                    <AudienceChart visibleGroups={visibleGroups} visitorCount={visitorCount} />
                  </Suspense>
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
            ) : <ChartEmpty state={demographicPanel} label="audience breakdown"
              description={noDemographics} onRetry={() => onRetry('demographics')} />}
          </VStack>
        </Card>
      </div>
    </div>
  );
}
