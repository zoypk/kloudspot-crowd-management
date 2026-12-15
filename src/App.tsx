// Adapted from the Astryx Sidebar Shell template (MIT).
import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { AppShell } from '@astryxdesign/core/AppShell';
import { SideNav, SideNavItem, SideNavSection } from '@astryxdesign/core/SideNav';
import { Button } from '@astryxdesign/core/Button';
import { Selector } from '@astryxdesign/core/Selector';
import { StatusDot } from '@astryxdesign/core/StatusDot';
import { Spinner } from '@astryxdesign/core/Spinner';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { Avatar } from '@astryxdesign/core/Avatar';
import { Building2, LayoutDashboard, ListOrdered, LogOut, RefreshCw } from 'lucide-react';
import { api, ApiError, type DashboardData, type EntriesData, type LiveStatus, type LiveUpdate, type Session, type Site } from './api';
import { getTimeRange, type RangePreset } from './time';
import { Brand, Login } from './Login';

const Dashboard = lazy(() => import('./Dashboard').then(module => ({ default: module.Dashboard })));
const Entries = lazy(() => import('./Entries').then(module => ({ default: module.Entries })));

type Route = 'overview' | 'entries' | 'openVisits';
const currentRoute = (): Route => {
  if (location.hash === '#/entries?open=1') return 'openVisits';
  return location.hash === '#/entries' ? 'entries' : 'overview';
};
const rangeOptions = [
  { value: 'today', label: 'Today' },
  { value: 'yesterday', label: 'Yesterday' },
  { value: 'last7', label: 'Last 7 days' },
  { value: 'last30', label: 'Last 30 days' },
] satisfies { value: RangePreset; label: string }[];

export function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [notice, setNotice] = useState('');
  const signOut = useCallback((message?: string) => {
    location.hash = '/login';
    setNotice(message ?? '');
    setSession(null);
  }, []);
  if (!session) return <Login notice={notice} onLogin={value => {
    location.hash = '/overview';
    setNotice('');
    setSession(value);
  }} />;
  return <Workspace session={session} onSignOut={signOut} />;
}

function Workspace({ session, onSignOut }: { session: Session; onSignOut: (message?: string) => void }) {
  const [route, setRoute] = useState(currentRoute);
  const [sites, setSites] = useState<Site[] | null>(null);
  const [selection, setSelection] = useState('');
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const change = () => setRoute(currentRoute());
    window.addEventListener('hashchange', change);
    return () => window.removeEventListener('hashchange', change);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    api.sites(session, controller.signal).then(result => {
      if (!controller.signal.aborted) setSites(result);
    }).catch(failure => {
      if (controller.signal.aborted) return;
      if (failure instanceof ApiError && failure.status === 401) {
        onSignOut('Your session expired. Please sign in again.');
      } else {
        setError('The venue list could not be loaded.');
      }
    });
    return () => controller.abort();
  }, [session, attempt, onSignOut]);

  const site = sites?.find(value => value.siteId === selection) ?? sites?.[0];
  const sideNav = <SideNav className="sidebar" header={<Brand />}
    footer={<div className="sidebar-foot">
      <Avatar className="sidebar-avatar" name={session.mode === 'demo' ? 'Demo workspace' : session.email}
        size="sm" tooltip={false} aria-hidden="true" />
      <div className="sidebar-account">
        <strong>{session.mode === 'demo' ? 'Demo workspace' : session.email}</strong>
        <span>{session.mode === 'demo' ? 'Sample data' : 'Signed in'}</span>
      </div>
      <Button className="sign-out" variant="ghost" label="Sign out" isIconOnly
        icon={<LogOut size={17} />} onClick={() => onSignOut()} />
    </div>}>
    <SideNavSection title="Workspace" className="workspace-section">
      <SideNavItem label="Overview" href="#/overview" icon={<LayoutDashboard size={18} />} isSelected={route === 'overview'} />
      <SideNavItem label="Crowd entries" href="#/entries" icon={<ListOrdered size={18} />} isSelected={route !== 'overview'} />
    </SideNavSection>
  </SideNav>;

  return <AppShell sideNav={sideNav} className="workspace" variant="section" contentPadding={0}>
    <div className="workspace-bar">
      <span className="workspace-label">{session.mode === 'demo' ? 'Demo workspace' : 'Venue workspace'}</span>
      <div className="venue-switch">
        <Building2 size={17} aria-hidden="true" />
        {sites && site ? <Selector label="Venue" isLabelHidden variant="ghost" value={site.siteId}
          options={sites.map(item => ({ value: item.siteId, label: item.name }))} onChange={setSelection} />
          : <span>Venue</span>}
      </div>
    </div>
    <div className="workspace-content">
      {error ? <ErrorPanel message={error} onRetry={() => { setError(''); setAttempt(value => value + 1); }} /> :
        sites === null ? <div className="loading-state" role="status"><Spinner /> Loading venues…</div> :
        !site ? <EmptyState title="No venues available" description="Your account has no venues to display." /> :
        <SiteView key={site.siteId} session={session} site={site} route={route} onSignOut={onSignOut} />}
    </div>
  </AppShell>;
}

function SiteView({ session, site, route, onSignOut }: {
  session: Session; site: Site; route: Route; onSignOut: (message?: string) => void;
}) {
  const [status, setStatus] = useState<LiveStatus>('connecting');
  const [alerts, setAlerts] = useState<Extract<LiveUpdate, { type: 'alert' }>[]>([]);
  const [liveUpdate, setLiveUpdate] = useState<Extract<LiveUpdate, { type: 'occupancy' }> | null>(null);
  const [zoneReadings, setZoneReadings] = useState<ReadonlyMap<string, { occupancy: number; timestamp: number }>>(new Map());
  const [filter, setFilter] = useState({ range: 'today' as RangePreset, page: 1, pageSize: 10 });
  const [attempt, setAttempt] = useState(0);
  type Result = { key: string; attempt: number; dashboard?: DashboardData; entries?: EntriesData; error?: string };
  const [result, setResult] = useState<Result | null>(null);
  const { range, page, pageSize } = filter;
  const overview = route === 'overview';
  const key = JSON.stringify([overview, range, overview ? 0 : page, overview ? 0 : pageSize]);
  const loaded = result?.key === key ? result : null;
  const pending = loaded?.attempt !== attempt;
  const { timezone } = site;

  useEffect(() => api.subscribe(session, site, update => {
    if (update.type === 'occupancy') {
      setLiveUpdate(value => !value || update.timestamp >= value.timestamp ? update : value);
      const reading = update.zone;
      if (reading) setZoneReadings(previous => {
        const existing = previous.get(reading.id);
        if (existing && update.timestamp < existing.timestamp) return previous;
        return new Map(previous).set(reading.id, { occupancy: reading.occupancy, timestamp: update.timestamp });
      });
    } else {
      setAlerts(value => {
        if (update.id && value.some(alert => alert.id === update.id)) return value;
        return [update, ...value].sort((a, b) => b.timestamp - a.timestamp).slice(0, 5);
      });
    }
  }, setStatus), [session, site]);

  useEffect(() => {
    const controller = new AbortController();
    const dates = getTimeRange(range, timezone);
    const save = (value: Omit<Result, 'key' | 'attempt'>) => {
      if (!controller.signal.aborted) setResult({ key, attempt, ...value });
    };
    const task = overview
      ? api.dashboard(session, site, dates, controller.signal).then(dashboard => save({ dashboard }))
      : api.entries(session, site, dates, page, pageSize, controller.signal).then(entries => save({ entries }));
    task.catch(failure => {
      if (controller.signal.aborted) return;
      if (failure instanceof ApiError && failure.status === 401) {
        onSignOut('Your session expired. Please sign in again.');
      } else {
        setResult(previous => {
          const lastResult = previous?.key === key ? previous : null;
          const message = overview ? 'Venue analytics could not be loaded.' : 'Visit records could not be loaded.';
          const error = lastResult?.dashboard || lastResult?.entries
            ? 'Refresh failed. Showing the previous snapshot.'
            : message;
          return { ...lastResult, key, attempt, error };
        });
      }
    });
    return () => controller.abort();
  }, [session, site, overview, range, timezone, page, pageSize, key, attempt, onSignOut]);

  const refresh = () => setAttempt(value => value + 1);
  return <>
    <header className="page-head">
      <div>
        <h1>{overview ? 'Overview' : 'Crowd entries'}</h1>
        <p>{overview ? 'Track live crowd conditions and venue trends.' : 'Review visits, movement between zones, and time spent on site.'}</p>
      </div>
      <div className="page-actions">
        {overview && <span className="feed-state" role="status">
          <StatusDot label={status} variant={status === 'connected' ? 'success' : 'neutral'} />
          {session.mode === 'demo' ? 'Demo feed' : status === 'connected' ? 'Live feed' : status === 'connecting' ? 'Connecting' : 'Offline'}
        </span>}
        <Selector label={overview ? 'Chart date range' : 'Visit date range'} isLabelHidden variant="secondary"
          value={range} options={rangeOptions} onChange={value => {
            const option = rangeOptions.find(item => item.value === value);
            if (option) setFilter(old => ({ ...old, range: option.value, page: 1 }));
          }} />
        <Button label="Refresh" isIconOnly variant="secondary" icon={<RefreshCw size={16} />}
          onClick={refresh} isLoading={pending} />
      </div>
    </header>
    {loaded?.error && <ErrorPanel message={loaded.error} onRetry={refresh} />}
    <Suspense fallback={<div className="loading-state" role="status"><Spinner /> Loading view…</div>}>
      {overview ? <Dashboard data={loaded?.dashboard ?? null} alerts={alerts} status={status} zones={site.zones}
        range={range} zone={timezone} isLoading={!loaded} liveUpdate={liveUpdate} zoneReadings={zoneReadings} /> :
        (!loaded?.error || loaded.entries) && <Entries key={route} entries={loaded?.entries ?? null}
          loading={!loaded} zone={timezone} initialOpenOnly={route === 'openVisits'}
          page={page} pageSize={pageSize}
          onPage={next => setFilter(old => ({ ...old, page: next }))}
          onSize={next => setFilter(old => ({ ...old, pageSize: next, page: 1 }))} />}
    </Suspense>
  </>;
}

function ErrorPanel({ message, onRetry }: { message: string; onRetry: () => void }) {
  return <div className="error-panel" role="alert"><span>{message}</span>
    <Button label="Try again" variant="secondary" size="sm" onClick={onRetry} /></div>;
}
