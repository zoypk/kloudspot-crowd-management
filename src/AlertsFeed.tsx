import { useId, useState } from 'react';
import { Badge } from '@astryxdesign/core/Badge';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { VStack } from '@astryxdesign/core/Layout';
import { StatusDot, type StatusDotVariant } from '@astryxdesign/core/StatusDot';
import { Heading, Text } from '@astryxdesign/core/Text';
import { Bell, LogIn, LogOut } from 'lucide-react';
import type { useAlertHistory } from './alertHistory';
import { alertSeverity } from './alertHistory';
import type { LiveStatus } from './api';
import { formatDateTime } from './time';
import './alerts.css';

export type AlertsProps = Pick<ReturnType<typeof useAlertHistory>, 'alerts' | 'updateAlerts'>;

const recentAlerts = 5;
const feedStatus: Record<LiveStatus, { label: string; variant: StatusDotVariant }> = {
  connected: { label: 'Live', variant: 'success' },
  connecting: { label: 'Connecting…', variant: 'warning' },
  disconnected: { label: 'Offline', variant: 'neutral' },
};

export function AlertsFeed({ alerts, updateAlerts, status, zone }: AlertsProps & { status: LiveStatus; zone: string }) {
  const [expanded, setExpanded] = useState(false);
  const titleId = useId();
  const listId = useId();
  const connection = feedStatus[status];
  const unread = alerts.filter(alert => alert.unread).length;
  const visible = expanded ? alerts : alerts.slice(0, recentAlerts);

  return (
    <Card padding={5} role="region" aria-labelledby={titleId}>
      <VStack gap={4}>
        <div className="dashboard-panel-heading">
          <VStack gap={1}>
            <Heading id={titleId} level={2} className="dashboard-panel-title">Live alerts</Heading>
            <Text type="supporting" color="secondary">Latest zone entries and exits</Text>
          </VStack>
          <span className="dashboard-connection" role="status">
            <StatusDot label="Alert stream status" variant={connection.variant} />
            {connection.label}
          </span>
        </div>
        <div className="alert-history-controls">
          <Badge variant={unread ? 'blue' : 'neutral'} label={`${unread} unread`} />
          <div className="alert-history-actions">
            <Button label="Mark all as read" size="sm" variant="ghost" aria-disabled={!unread}
              onClick={() => { if (unread) updateAlerts('mark-all-read'); }} />
            <Button label="Clear alerts" size="sm" variant="ghost" aria-disabled={!alerts.length}
              onClick={() => { if (alerts.length) updateAlerts('clear'); }} />
          </div>
        </div>
        {visible.length ? (
          <ul id={listId} className="dashboard-alerts alert-history-list" aria-label="Recent movement alerts">
            {visible.map(alert => {
              const EntryIcon = alert.action === 'entry' ? LogIn : LogOut;
              const title = `${alert.action === 'entry' ? 'Entry' : 'Exit'} · ${alert.zone || 'Unknown zone'}`;
              const date = formatDateTime(alert.timestamp, zone);
              const severity = alertSeverity(alert.severity);
              const action = alert.unread ? 'Mark read' : 'Mark unread';
              return (
                <li key={alert.key}>
                  <span className={`dashboard-alert-icon dashboard-alert-icon--${alert.action}`}><EntryIcon size={16} aria-hidden /></span>
                  <div className="dashboard-alert-detail">
                    <strong>{title}</strong>
                    <small>{date}{alert.unread ? ' · Unread' : ''}</small>
                  </div>
                  <div className="alert-history-row-actions">
                    <Badge variant={severity.variant} label={`${severity.label} severity`} />
                    <Button label={action} size="sm" variant="ghost" aria-label={`${action}: ${title}, ${date}`}
                      onClick={() => updateAlerts({ toggleUnread: alert.key })} />
                  </div>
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
        {alerts.length > recentAlerts && (
          <div className="alert-history-expand">
            <Button label={expanded ? 'Show recent alerts' : `Show all alerts (${alerts.length})`}
              size="sm" variant="secondary" aria-controls={listId} aria-expanded={expanded}
              onClick={() => setExpanded(value => !value)} />
          </div>
        )}
      </VStack>
    </Card>
  );
}
