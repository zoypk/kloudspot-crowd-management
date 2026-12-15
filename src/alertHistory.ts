import { useCallback, useRef, useState } from 'react';
import type { LiveUpdate } from './api';

export type AlertUpdate = Extract<LiveUpdate, { type: 'alert' }>;
export type AlertItem = AlertUpdate & { key: string; unread: boolean };
type AlertAction = 'mark-all-read' | 'clear' | { toggleUnread: string };

const historyLimit = 50;
const recentEventLimit = 256;
const empty: AlertItem[] = [];

export function useAlertHistory(siteId: string | undefined) {
  const [history, setHistory] = useState<ReadonlyMap<string, AlertItem[]>>(new Map());
  const latestHistory = useRef(history);
  const recentEvents = useRef(new Map<string, Set<string>>());
  const seededDemoSites = useRef(new Set<string>());

  const publish = useCallback((venueId: string, alerts: AlertItem[]) => {
    latestHistory.current = new Map(latestHistory.current).set(venueId, alerts);
    setHistory(latestHistory.current);
  }, []);

  const claimDemoSeed = useCallback((venueId: string) => {
    if (seededDemoSites.current.has(venueId)) return false;
    seededDemoSites.current.add(venueId);
    return true;
  }, []);

  const receiveAlert = useCallback((venueId: string, event: AlertUpdate) => {
    const key = event.id ? `id:${event.id}` : JSON.stringify([event.action, event.zone, event.timestamp]);
    const existing = latestHistory.current.get(venueId) ?? empty;
    let seen = recentEvents.current.get(venueId);
    if (!seen) {
      seen = new Set();
      recentEvents.current.set(venueId, seen);
    }
    if (seen.has(key) || existing.some(alert => alert.key === key)) return;
    seen.add(key);
    if (seen.size > recentEventLimit) {
      const oldest = seen.values().next();
      if (!oldest.done) seen.delete(oldest.value);
    }

    const item = { ...event, key, unread: true };
    const latest = [item, ...existing].sort((a, b) => b.timestamp - a.timestamp).slice(0, historyLimit);
    publish(venueId, latest);
    return item;
  }, [publish]);

  const updateAlerts = (action: AlertAction) => {
    if (!siteId) return;
    const alerts = latestHistory.current.get(siteId) ?? empty;
    const updated = action === 'clear' ? empty : alerts.map(alert => {
      if (action === 'mark-all-read') return alert.unread ? { ...alert, unread: false } : alert;
      return action.toggleUnread === alert.key ? { ...alert, unread: !alert.unread } : alert;
    });
    publish(siteId, updated);
  };

  return { alerts: siteId ? history.get(siteId) ?? empty : empty, updateAlerts, receiveAlert, claimDemoSeed };
}

export function alertSeverity(severity: string) {
  const value = severity.trim().toLowerCase();
  const label = value ? value[0].toUpperCase() + value.slice(1) : 'Unknown';
  const urgent = ['critical', 'high', 'error'].includes(value);
  const variant = urgent ? 'red' : ['warning', 'medium'].includes(value) ? 'yellow' : 'neutral';
  return { label, variant, urgent } as const;
}
