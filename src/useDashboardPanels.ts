import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError, getDashboardQuery, type DashboardPanel, type DashboardPanelData, type Session, type Site } from './api';
import type { DashboardPanels, PanelState } from './Dashboard';
import { getTimeRange, type RangePreset } from './time';

const panelNames = [
  'occupancy', 'demographics', 'footfall', 'dwell',
  'priorOccupancy', 'priorFootfall', 'priorDwell',
] as const satisfies readonly DashboardPanel[];
const idle = { status: 'idle', data: undefined } as const;
const emptyPanels: DashboardPanels = {
  occupancy: idle, demographics: idle, footfall: idle, dwell: idle,
  priorOccupancy: idle, priorFootfall: idle, priorDwell: idle,
};

export function useDashboardPanels({
  session, site, range, active, onSignOut, onRefresh,
}: {
  session: Session;
  site: Site;
  range: RangePreset;
  active: boolean;
  onSignOut: (message: string) => void;
  onRefresh: () => void;
}) {
  const [snapshot, setSnapshot] = useState<{ range: RangePreset; panels: DashboardPanels }>();
  const revision = useRef(0);
  const batch = useRef<{
    range: RangePreset;
    revision: number;
    query: ReturnType<typeof getDashboardQuery>;
    pending: Map<DashboardPanel, AbortController>;
  }>(null);

  const stop = useCallback(() => {
    batch.current?.pending.forEach(controller => controller.abort());
    batch.current = null;
  }, []);

  const load = useCallback(<K extends DashboardPanel>(panel: K) => {
    const current = batch.current;
    if (!current || current.range !== range || current.pending.has(panel)) return;
    const controller = new AbortController();
    current.pending.set(panel, controller);

    const update = (state: (previous: PanelState<DashboardPanelData[K]>) => PanelState<DashboardPanelData[K]>) => {
      setSnapshot(previous => {
        if (controller.signal.aborted || batch.current !== current) return previous;
        const panels = previous?.range === current.range ? previous.panels : emptyPanels;
        return { range: current.range, panels: { ...panels, [panel]: state(panels[panel]) } };
      });
    };
    update(previous => ({ ...previous, status: 'loading' }));
    void api.dashboardPanel(session, site, current.query, panel, controller.signal)
      .then(data => update(() => ({ data, status: 'ready', revision: current.revision })))
      .catch(failure => {
        if (controller.signal.aborted || batch.current !== current) return;
        if (failure instanceof ApiError && failure.status === 401) {
          stop();
          onSignOut('Your session expired. Please sign in again.');
        } else {
          update(previous => ({ ...previous, status: 'error' }));
        }
      })
      .finally(() => current.pending.delete(panel));
  }, [session, site, range, onSignOut, stop]);

  const refresh = useCallback(() => {
    stop();
    onRefresh();
    const now = Date.now();
    batch.current = {
      range,
      revision: ++revision.current,
      query: getDashboardQuery(site, getTimeRange(range, site.timezone, now), now),
      pending: new Map(),
    };
    panelNames.forEach(load);
  }, [load, onRefresh, range, site, stop]);

  useEffect(() => {
    if (active) refresh();
    return stop;
  }, [active, refresh, stop]);

  const panels = active && snapshot?.range === range ? snapshot.panels : emptyPanels;
  const pending = panelNames.some(panel => panels[panel].status === 'idle' || panels[panel].status === 'loading');
  return { panels, pending, refresh, retry: load };
}
