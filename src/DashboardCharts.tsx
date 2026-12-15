import { useId } from 'react';
import {
  Area, AreaChart, CartesianGrid, Line, LineChart, Pie, PieChart, ResponsiveContainer,
  Tooltip, XAxis, YAxis,
} from 'recharts';
import type { DemographicPoint, OccupancyPoint } from './api';
import { formatDateTime } from './time';

const seriesBlue = 'var(--chart-blue)';
const seriesPrior = 'var(--chart-prior)';
const countFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
const chartMargin = { left: 0, right: 14, top: 9, bottom: 0 };
const chartTick = { fill: 'var(--muted)', fontSize: 12 };
const tooltipColor = { color: 'var(--ink)' };
const tooltipTheme = {
  contentStyle: { ...tooltipColor, background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 10, fontSize: 13 },
  labelStyle: tooltipColor,
  itemStyle: tooltipColor,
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

export function OccupancyChart({ occupancySeries, axisTime, zone, hasPriorDay }: {
  occupancySeries: (OccupancyPoint & { yesterday?: number })[];
  axisTime: (timestamp: number) => string; zone: string; hasPriorDay: boolean;
}) {
  const gradientId = useId();
  return (
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart data={occupancySeries} margin={chartMargin} title="Occupancy over time">
        <defs>
          <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
            <stop offset="4%" stopColor={seriesBlue} stopOpacity={0.19} />
            <stop offset="100%" stopColor={seriesBlue} stopOpacity={0.01} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} stroke="var(--chart-grid)" strokeDasharray="4 4" />
        <XAxis
          dataKey="timestamp" type="number" domain={['dataMin', 'dataMax']}
          ticks={distinctTicks(occupancySeries, axisTime)} tickFormatter={axisTime} tick={chartTick}
          tickLine={false} axisLine={false} minTickGap={22}
        />
        <YAxis width={36} tick={chartTick} tickLine={false} axisLine={false} allowDecimals={false} />
        <Tooltip labelFormatter={value => formatDateTime(Number(value), zone)}
          cursor={{ stroke: 'var(--chart-grid)' }} {...tooltipTheme} />
        <Area
          dataKey="occupancy" name={hasPriorDay ? 'Today' : 'Occupancy'} stroke={seriesBlue} fill={`url(#${gradientId})`}
          type="monotone" strokeWidth={2.5} dot={occupancySeries.length === 1} isAnimationActive={false}
        />
        {hasPriorDay && <Area dataKey="yesterday" name="Yesterday" type="monotone"
          stroke={seriesPrior} strokeWidth={1.6} strokeDasharray="6 4" fill="none"
          dot={occupancySeries.length === 1} isAnimationActive={false} />}
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function DemographicsChart({ demographics, axisTime, zone, visibleGroups }: {
  demographics: DemographicPoint[]; axisTime: (timestamp: number) => string; zone: string;
  visibleGroups: { key: 'male' | 'female' | 'unknown'; label: string; fill: string }[];
}) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={demographics} margin={chartMargin} title="Demographic trends over time">
        <CartesianGrid vertical={false} stroke="var(--chart-grid)" strokeDasharray="4 4" />
        <XAxis
          dataKey="timestamp" type="number" domain={['dataMin', 'dataMax']}
          ticks={distinctTicks(demographics, axisTime)} tickFormatter={axisTime} tick={chartTick}
          tickLine={false} axisLine={false} minTickGap={22}
        />
        <YAxis width={36} tick={chartTick} tickLine={false} axisLine={false} allowDecimals={false} />
        <Tooltip labelFormatter={value => formatDateTime(Number(value), zone)}
          formatter={value => countFormat.format(Number(value))} cursor={{ stroke: 'var(--chart-grid)' }} {...tooltipTheme} />
        {visibleGroups.map(group => (
          <Line
            key={group.key} dataKey={group.key} name={group.label} stroke={group.fill} type="monotone"
            strokeWidth={2.5} strokeDasharray={group.key === 'female' ? '6 4' : group.key === 'unknown' ? '2 3' : undefined}
            dot={demographics.length === 1} isAnimationActive={false}
          />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}

export function AudienceChart({ visibleGroups, visitorCount }: {
  visibleGroups: { label: string; count: number; fill: string }[]; visitorCount: number;
}) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <PieChart title="Audience breakdown by recorded gender">
        <Pie
          data={visitorCount > 0 ? visibleGroups.filter(group => group.count > 0) : [{ label: 'No visitors', count: 1, fill: 'var(--chart-empty)' }]}
          dataKey="count" nameKey="label" innerRadius="70%" outerRadius="93%" startAngle={90} endAngle={-270}
          paddingAngle={visibleGroups.filter(group => group.count > 0).length > 1 ? 3 : 0}
          stroke="none" cornerRadius={4} isAnimationActive={false}
        />
        {visitorCount > 0 && <Tooltip formatter={value => countFormat.format(Number(value))} {...tooltipTheme} />}
      </PieChart>
    </ResponsiveContainer>
  );
}
