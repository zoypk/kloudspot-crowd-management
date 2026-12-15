import type { VisitorRecord } from './api';

const headings = ['Visitor', 'Gender', 'Entry time (UTC)', 'Exit time (UTC)', 'Dwell minutes', 'Status', 'Zone', 'Severity'];

function csvCell(value: string | number | null | undefined): string {
  const text = String(value ?? '');
  const formulaLike = typeof value === 'string' && /^(?:[\t\r\n]|[\p{White_Space}\p{Cc}\p{Cf}]*[=+\-@＝＋－＠])/u.test(text);
  return `"${formulaLike ? "'" : ''}${text.replaceAll('"', '""')}"`;
}

export function entriesCsv(rows: readonly VisitorRecord[]): string {
  const values = rows.map(row => [
    row.name,
    row.gender,
    new Date(row.entryTime).toISOString(),
    row.exitTime === null ? null : new Date(row.exitTime).toISOString(),
    row.dwellMinutes,
    row.exitTime === null ? 'No exit recorded' : 'Exited',
    row.zoneName,
    row.severity,
  ]);
  return [headings, ...values].map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

export function downloadEntriesCsv(rows: readonly VisitorRecord[], page: number, openOnly: boolean): void {
  const url = URL.createObjectURL(new Blob(['\uFEFF', entriesCsv(rows)], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `crowd-entries-page-${page}${openOnly ? '-open' : ''}.csv`;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
