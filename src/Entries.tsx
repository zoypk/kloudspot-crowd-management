// Adapted from the Astryx Table Page template (MIT).
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput';
import { Dialog, DialogHeader } from '@astryxdesign/core/Dialog';
import { Table, proportional, type TableColumn } from '@astryxdesign/core/Table';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { Avatar } from '@astryxdesign/core/Avatar';
import { Selector } from '@astryxdesign/core/Selector';
import { Spinner } from '@astryxdesign/core/Spinner';
import { ChevronLeft, ChevronRight, Download, UsersRound } from 'lucide-react';
import { useState } from 'react';
import type { EntriesData, VisitorRecord } from './api';
import { downloadEntriesCsv } from './entriesCsv';
import { formatDateTime } from './time';
import './entries.css';

const pageSizes = [10, 25, 50].map(size => ({ value: String(size), label: String(size) }));

export function Entries({ entries, loading, zone, page, pageSize, onPage, onSize, openOnly, onOpenOnly }: {
  entries: EntriesData | null;
  loading: boolean;
  zone: string;
  page: number;
  pageSize: number;
  onPage: (page: number) => void;
  onSize: (size: number) => void;
  openOnly: boolean;
  onOpenOnly: (open: boolean) => void;
}) {
  const [visit, setVisit] = useState<VisitorRecord | null>(null);
  const total = entries?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const rows = entries?.rows ?? [];
  const visibleRows = openOnly ? rows.filter(row => row.exitTime === null) : rows;
  const exactTime = new Intl.DateTimeFormat('en-US', {
    timeZone: zone, month: 'short', day: 'numeric', year: 'numeric',
    hour: 'numeric', minute: '2-digit', second: '2-digit', fractionalSecondDigits: 3,
    timeZoneName: 'shortOffset',
  });
  const closeVisit = () => setVisit(null);
  const columns: TableColumn<VisitorRecord>[] = [
    { key: 'name', header: 'Visitor', width: proportional(1.5, { minWidth: 192 }), renderCell: row => <span className="visitor">
      <Avatar name={row.name} size="sm" tooltip={false} aria-hidden="true" />
      <Button className="visit-link" size="sm" variant="ghost" label={`View visit for ${row.name}`}
        aria-haspopup="dialog" endContent={<ChevronRight size={15} aria-hidden="true" />}
        onClick={() => setVisit(row)}>{row.name}</Button>
    </span> },
    { key: 'gender', header: 'Gender', width: proportional(0.7, { minWidth: 82 }), renderCell: row => row.gender },
    { key: 'entryTime', header: 'Entry time', renderCell: row => formatDateTime(row.entryTime, zone) },
    { key: 'exitTime', header: 'Exit time', renderCell: row => row.exitTime === null ? '—' : formatDateTime(row.exitTime, zone) },
    { key: 'dwellMinutes', header: 'Dwell time', width: proportional(0.7, { minWidth: 94 }), renderCell: row => row.dwellMinutes === null ? '—' : `${Math.round(row.dwellMinutes)} min` },
    { key: 'status', header: 'Status', width: proportional(1, { minWidth: 136 }), renderCell: row => <span className={row.exitTime === null ? 'visit-status open' : 'visit-status'}>{row.exitTime === null ? 'No exit recorded' : 'Exited'}</span> },
  ];

  return <Card className="entries-card" padding={0} width="100%">
    <div className="entries-top">
      <div><h2>Visitor activity</h2><p>Visit-level records in {zone.replaceAll('_', ' ')} local time.</p></div>
      <CheckboxInput label="Open visits on this page" description="Show only visits with no recorded exit."
        value={openOnly} onChange={onOpenOnly} />
      <Button size="sm" variant="secondary" label="Download page CSV" icon={<Download size={16} aria-hidden="true" />}
        isDisabled={loading || visibleRows.length === 0} onClick={() => downloadEntriesCsv(visibleRows, page, openOnly)} />
    </div>
    {loading ? <div className="loading-state" role="status"><Spinner /> Loading visits…</div> :
      visibleRows.length ? <div className="entries-scroll" role="region" aria-label="Visitor records" tabIndex={0}>
        <Table<VisitorRecord> data={visibleRows} columns={columns} idKey="id" density="balanced" dividers="rows" hasHover />
      </div> : <div className="entries-empty"><EmptyState
        title={openOnly && rows.length ? 'No open visits on this page' : 'No visits found'}
        description={openOnly && rows.length ? 'Turn off the filter to see all visits on this page.' : 'Choose a different venue or date range to view more activity.'}
        icon={<UsersRound size={25} />} /></div>}
    <div className="entries-footer">
      <span aria-live="polite">
        {loading ? 'Loading visits…' : rows.length > 0
          ? `${((page - 1) * pageSize + 1).toLocaleString()}–${((page - 1) * pageSize + rows.length).toLocaleString()} of ${total.toLocaleString()} visits`
          : `${total.toLocaleString()} visits`}
        {!loading && openOnly && rows.length > 0 && ` · ${visibleRows.length} open on this page`}
      </span>
      <div className="pagination">
        <span>Rows per page</span>
        <Selector label="Rows per page" isLabelHidden variant="secondary" size="sm"
          options={pageSizes} value={String(pageSize)} onChange={value => onSize(Number(value))} />
        <Button size="sm" variant="secondary" label="Previous page" isIconOnly icon={<ChevronLeft size={16} />}
          onClick={() => onPage(page - 1)} isDisabled={loading || page <= 1} />
        <span>Page {page} of {pages}</span>
        <Button size="sm" variant="secondary" label="Next page" isIconOnly icon={<ChevronRight size={16} />}
          onClick={() => onPage(page + 1)} isDisabled={loading || page >= pages} />
      </div>
    </div>
    <Dialog isOpen={visit !== null} onOpenChange={closeVisit}>
      {visit && <>
        <DialogHeader title="Visit details" subtitle={visit.name} onOpenChange={closeVisit} hasDivider />
        <dl className="visit-details">
          <dt>Entry time</dt><dd>{exactTime.format(visit.entryTime)}</dd>
          <dt>Exit time</dt><dd>{visit.exitTime === null ? 'No exit recorded' : exactTime.format(visit.exitTime)}</dd>
          <dt>Dwell time</dt><dd>{visit.dwellMinutes === null ? 'Unavailable' : `${visit.dwellMinutes} min`}</dd>
          <dt>Venue time zone</dt><dd>{zone}</dd>
          {visit.zoneName && <><dt>Zone</dt><dd>{visit.zoneName}</dd></>}
          {visit.severity && <><dt>Severity</dt><dd>{visit.severity}</dd></>}
        </dl>
      </>}
    </Dialog>
  </Card>;
}
