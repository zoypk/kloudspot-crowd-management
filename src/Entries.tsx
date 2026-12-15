// Adapted from the Astryx Table Page template (MIT).
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Table, type TableColumn } from '@astryxdesign/core/Table';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { Avatar } from '@astryxdesign/core/Avatar';
import { Selector } from '@astryxdesign/core/Selector';
import { Spinner } from '@astryxdesign/core/Spinner';
import { ChevronLeft, ChevronRight, UsersRound } from 'lucide-react';
import type { EntriesData, VisitorRecord } from './api';
import { formatDateTime } from './time';

const pageSizes = [10, 25, 50].map(size => ({ value: String(size), label: String(size) }));

export function Entries({ entries, loading, zone, page, pageSize, onPage, onSize }: {
  entries: EntriesData | null;
  loading: boolean;
  zone: string;
  page: number;
  pageSize: number;
  onPage: (page: number) => void;
  onSize: (size: number) => void;
}) {
  const total = entries?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const columns: TableColumn<VisitorRecord>[] = [
    { key: 'name', header: 'Visitor', renderCell: row => <span className="visitor">
      <Avatar name={row.name} size="sm" /><strong>{row.name}</strong>
    </span> },
    { key: 'gender', header: 'Gender', renderCell: row => row.gender },
    { key: 'entryTime', header: 'Entry time', renderCell: row => formatDateTime(row.entryTime, zone) },
    { key: 'exitTime', header: 'Exit time', renderCell: row => row.exitTime === null ? '—' : formatDateTime(row.exitTime, zone) },
    { key: 'dwellMinutes', header: 'Dwell time', renderCell: row => row.dwellMinutes === null ? '—' : `${Math.round(row.dwellMinutes)} min` },
    { key: 'status', header: 'Status', renderCell: row => <span className={row.exitTime === null ? 'visit-status inside' : 'visit-status'}>{row.exitTime === null ? 'On site' : 'Exited'}</span> },
  ];

  return <Card className="entries-card" padding={0} width="100%">
    <div className="entries-top"><h2>Visitor activity</h2><p>Visit-level records in {zone.replaceAll('_', ' ')} local time.</p></div>
    {loading ? <div className="loading-state" role="status"><Spinner /> Loading visits…</div> :
      entries?.rows.length ? <div className="entries-scroll">
        <Table<VisitorRecord> data={entries.rows} columns={columns} idKey="id" density="balanced" dividers="rows" hasHover />
      </div> : <div className="entries-empty"><EmptyState title="No visits found"
        description="Choose a different venue or date range to view more activity." icon={<UsersRound size={25} />} /></div>}
    <div className="entries-footer">
      <span aria-live="polite">{loading ? 'Loading visits…' : total > 0
        ? `${((page - 1) * pageSize + 1).toLocaleString()}–${Math.min(page * pageSize, total).toLocaleString()} of ${total.toLocaleString()} visits`
        : '0 visits'}</span>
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
  </Card>;
}
