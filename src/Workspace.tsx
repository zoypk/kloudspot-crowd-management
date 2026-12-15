// Adapted from the Astryx Sidebar Shell template (MIT).
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { AppShell } from '@astryxdesign/core/AppShell';
import { SideNav, SideNavItem, SideNavSection } from '@astryxdesign/core/SideNav';
import { Button } from '@astryxdesign/core/Button';
import { Selector } from '@astryxdesign/core/Selector';
import { StatusDot } from '@astryxdesign/core/StatusDot';
import { Spinner } from '@astryxdesign/core/Spinner';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { Avatar } from '@astryxdesign/core/Avatar';
import { VisuallyHidden } from '@astryxdesign/core/VisuallyHidden';
import { Building2, LayoutDashboard, ListOrdered, LogOut, RefreshCw } from 'lucide-react';
import { api, ApiError, type EntriesData, type LiveStatus, type Session, type Site } from './api';
import { alertSeverity, useAlertHistory, type AlertItem } from './alertHistory';
import { getTimeRange } from './time';
import { defaultWorkspaceRoute, parseWorkspaceHash, rangeOptions, workspaceHash, type WorkspaceRoute } from './workspaceRoute';
import { Brand } from './Login';
import { ThemeSelector } from './ThemeSelector';
import { useDashboardPanels } from './useDashboardPanels';
import type { OccupancyReading } from './Dashboard';

const Dashboard = lazy(() => {
  const view = import('./Dashboard');
  // Start downloading the plots alongside the view.
  void import('./DashboardCharts').catch(() => undefined);
  return view.then(module => ({ default: module.Dashboard }));
});
const Entries = lazy(() => import('./Entries').then(module => ({ default: module.Entries })));
const dashboardRefreshInterval = 30_000;

export default function Workspace({ session, onSignOut }: { session: Session; onSignOut: (message?: string) => void }) {
  const [hash, setHash] = useState(() => location.hash);
  const [sites, setSites] = useState<Site[] | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const change = () => setHash(location.hash);
    window.addEventListener('popstate', change);
    window.addEventListener('hashchange', change);
    return () => {
      window.removeEventListener('popstate', change);
      window.removeEventListener('hashchange', change);
    };
  }, []);

  const navigate = useCallback((route: WorkspaceRoute, replace = false) => {
    const next = workspaceHash(route);
    if (location.hash !== next) {
      if (replace) history.replaceState(null, '', next);
      else history.pushState(null, '', next);
    }
    setHash(next);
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

  const requestedRoute = parseWorkspaceHash(hash) ?? defaultWorkspaceRoute;
  const site = sites?.find(value => value.siteId === requestedRoute.siteId) ?? sites?.[0];
  const alertHistory = useAlertHistory(site?.siteId);
  const route = site && requestedRoute.siteId !== site.siteId
    ? { ...requestedRoute, siteId: site.siteId, page: requestedRoute.siteId ? 1 : requestedRoute.page }
    : requestedRoute;
  const canonicalHash = workspaceHash(route);
  useEffect(() => {
    if (sites && hash === location.hash && canonicalHash !== hash) {
      history.replaceState(null, '', canonicalHash);
      setHash(canonicalHash);
    }
  }, [sites, hash, canonicalHash]);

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
      <SideNavItem label="Overview" href={workspaceHash({ ...route, view: 'overview' })}
        icon={<LayoutDashboard size={18} />} isSelected={route.view === 'overview'} />
      <SideNavItem label="Crowd entries" href={workspaceHash({ ...route, view: 'entries', openOnly: false })}
        icon={<ListOrdered size={18} />} isSelected={route.view === 'entries'} />
    </SideNavSection>
  </SideNav>;

  return <AppShell sideNav={sideNav} className="workspace" variant="section" contentPadding={0}>
    <div className="workspace-bar">
      <span className="workspace-label">{session.mode === 'demo' ? 'Demo workspace' : 'Venue workspace'}</span>
      <div className="workspace-controls"><div className="venue-switch">
        <Building2 size={17} aria-hidden="true" />
        {sites && site ? <Selector label="Venue" isLabelHidden variant="ghost" value={site.siteId}
          options={sites.map(item => ({ value: item.siteId, label: item.name }))}
          onChange={siteId => navigate({ ...route, siteId, page: 1 })} />
          : <span>Venue</span>}
      </div><ThemeSelector /></div>
    </div>
    <div className="workspace-content">
      {error ? <ErrorPanel message={error} onRetry={() => { setError(''); setAttempt(value => value + 1); }} /> :
        sites === null ? <div className="loading-state" role="status"><Spinner /> Loading venues…</div> :
        !site ? <EmptyState title="No venues available" description="Your account has no venues to display." /> :
        <SiteView key={site.siteId} session={session} site={site} route={route} navigate={navigate}
          onSignOut={onSignOut} alertHistory={alertHistory} />}
    </div>
  </AppShell>;
}

function SiteView({ session, site, route, navigate, onSignOut, alertHistory }: {
  session: Session; site: Site; route: WorkspaceRoute;
  navigate: (route: WorkspaceRoute, replace?: boolean) => void;
  onSignOut: (message?: string) => void;
  alertHistory: ReturnType<typeof useAlertHistory>;
}) {
  const [{ status, connection }, setFeed] = useState<{ status: LiveStatus; connection: symbol }>(
    () => ({ status: 'connecting', connection: Symbol() }),
  );
  const { alerts, updateAlerts, receiveAlert, claimDemoSeed } = alertHistory;
  const [urgentAlert, setUrgentAlert] = useState<AlertItem>();
  const [liveUpdate, setLiveUpdate] = useState<OccupancyReading | null>(null);
  const [zoneReadings, setZoneReadings] = useState<ReadonlyMap<string, OccupancyReading>>(new Map());
  const [attempt, setAttempt] = useState(0);
  const [alertReceipt, setAlertReceipt] = useState(0);
  const dashboardSnapshot = useRef({ latestAlert: 0, coveredAlert: 0, startedAt: 0 });
  type Result = { key: string; attempt: number; entries?: EntriesData; error?: string };
  const [result, setResult] = useState<Result | null>(null);
  const { range, page, pageSize } = route;
  const overview = route.view === 'overview';
  const key = JSON.stringify([range, page, pageSize]);
  const loaded = result?.key === key ? result : null;
  const { timezone } = site;
  const onDashboardRefresh = useCallback(() => {
    const snapshot = dashboardSnapshot.current;
    snapshot.coveredAlert = snapshot.latestAlert;
    snapshot.startedAt = performance.now();
  }, []);
  const dashboard = useDashboardPanels({ session, site, range, active: overview, onSignOut, onRefresh: onDashboardRefresh });
  const pending = overview ? dashboard.pending : loaded?.attempt !== attempt;
  const lastPage = loaded?.entries && !pending ? Math.max(1, Math.ceil(loaded.entries.total / pageSize)) : null;

  useEffect(() => {
    if (!overview && lastPage !== null && page > lastPage && location.hash === workspaceHash(route)) {
      navigate({ ...route, page: lastPage }, true);
    }
  }, [lastPage, navigate, overview, page, route]);

  useEffect(() => {
    let connection = Symbol();
    let subscribed = false;
    const acceptSeed = session.mode !== 'demo' || claimDemoSeed(site.siteId);
    const unsubscribe = api.subscribe(session, site, update => {
      if (update.type === 'occupancy') {
        const reading = { occupancy: update.occupancy, timestamp: update.timestamp, connection };
        setLiveUpdate(value => !value || reading.timestamp >= value.timestamp ? reading : value);
        const zone = update.zone;
        if (zone) setZoneReadings(previous => {
          const existing = previous.get(zone.id);
          if (existing && reading.timestamp < existing.timestamp) return previous;
          return new Map(previous).set(zone.id, { ...reading, occupancy: zone.occupancy });
        });
        return;
      }
      // Demo seeds its recent activity during subscription, before the initial snapshot.
      if (!subscribed && !acceptSeed) return;
      const item = receiveAlert(site.siteId, update);
      if (item && subscribed) {
        setAlertReceipt(++dashboardSnapshot.current.latestAlert);
        if (alertSeverity(item.severity).urgent) setUrgentAlert(item);
      }
    }, status => {
      if (status === 'disconnected') connection = Symbol();
      setFeed({ status, connection });
    });
    subscribed = true;
    return unsubscribe;
  }, [session, site, receiveAlert, claimDemoSeed]);

  useEffect(() => {
    if (overview) return;
    const controller = new AbortController();
    const dates = getTimeRange(range, timezone);
    const save = (value: Omit<Result, 'key' | 'attempt'>) => {
      if (!controller.signal.aborted) setResult({ key, attempt, ...value });
    };
    const task = api.entries(session, site, dates, page, pageSize, controller.signal)
      .then(entries => save({ entries }));
    task.catch(failure => {
      if (controller.signal.aborted) return;
      if (failure instanceof ApiError && failure.status === 401) {
        onSignOut('Your session expired. Please sign in again.');
      } else {
        setResult(previous => {
          const lastResult = previous?.key === key ? previous : null;
          const error = lastResult?.entries
            ? 'Refresh failed. Showing the previous snapshot.'
            : 'Visit records could not be loaded.';
          return { ...lastResult, key, attempt, error };
        });
      }
    });
    return () => controller.abort();
  }, [session, site, overview, range, timezone, page, pageSize, key, attempt, onSignOut]);

  useEffect(() => {
    const { coveredAlert, startedAt } = dashboardSnapshot.current;
    if (!overview || pending || alertReceipt <= coveredAlert) return;
    const delay = Math.max(0, dashboardRefreshInterval - (performance.now() - startedAt));
    const timer = window.setTimeout(dashboard.refresh, delay);
    return () => window.clearTimeout(timer);
  }, [overview, pending, alertReceipt, dashboard.refresh]);

  const refresh = overview ? dashboard.refresh : () => setAttempt(value => value + 1);
  return <>
    <VisuallyHidden role="status" aria-label="Urgent movement alerts" aria-atomic="true">
      {urgentAlert && <span key={urgentAlert.key}>
        {alertSeverity(urgentAlert.severity).label} severity alert: {urgentAlert.action} · {urgentAlert.zone || 'Unknown zone'}
      </span>}
    </VisuallyHidden>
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
            if (option) navigate({ ...route, range: option.value, page: 1 });
          }} />
        <Button label="Refresh" isIconOnly variant="secondary" icon={<RefreshCw size={16} />}
          onClick={refresh} isLoading={pending} />
      </div>
    </header>
    {!overview && loaded?.error && <ErrorPanel message={loaded.error} onRetry={refresh} />}
    <Suspense fallback={<div className="loading-state" role="status"><Spinner /> Loading view…</div>}>
      {overview ? <Dashboard panels={dashboard.panels} onRetry={dashboard.retry} alerts={alerts} updateAlerts={updateAlerts}
        status={status} connection={connection} zones={site.zones}
        openVisitsHref={workspaceHash({ ...route, view: 'entries', page: 1, openOnly: true })}
        range={range} zone={timezone} liveUpdate={liveUpdate} zoneReadings={zoneReadings} /> :
        (!loaded?.error || loaded.entries) && <Entries entries={loaded?.entries ?? null}
          loading={!loaded} zone={timezone} openOnly={route.openOnly}
          onOpenOnly={openOnly => navigate({ ...route, openOnly })}
          page={page} pageSize={pageSize}
          onPage={page => navigate({ ...route, page })}
          onSize={pageSize => navigate({ ...route, pageSize, page: 1 })} />}
    </Suspense>
  </>;
}

function ErrorPanel({ message, onRetry }: { message: string; onRetry: () => void }) {
  return <div className="error-panel" role="alert"><span>{message}</span>
    <Button label="Try again" variant="secondary" size="sm" onClick={onRetry} /></div>;
}
