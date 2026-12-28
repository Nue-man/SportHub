import { useId, type ReactNode } from 'react';

export interface TableColumn<T> {
  key: string;
  header: string;
  isRowHeader?: boolean;
  render: (row: T) => ReactNode;
}

interface ResponsiveTableProps<T> {
  caption: string;
  rows: T[];
  rowKey: (row: T) => string;
  columns: TableColumn<T>[];
  emptyMessage?: string;
}

export function ResponsiveTable<T>({
  caption,
  rows,
  rowKey,
  columns,
  emptyMessage = 'No records found.',
}: ResponsiveTableProps<T>) {
  const captionId = useId();

  if (rows.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white shadow-sm p-8 text-center text-sm text-slate-500">
        {emptyMessage}
      </div>
    );
  }

  return (
    <div
      tabIndex={0}
      role="region"
      aria-labelledby={captionId}
      className="sh-table-wrapper"
    >
      <table className="sh-table">
        <caption id={captionId} className="sr-only">
          {caption}
        </caption>
        <thead>
          <tr>
            {columns.map((col) => (
              <th key={col.key} scope="col">
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={rowKey(row)}>
              {columns.map((col) =>
                col.isRowHeader ? (
                  <th key={col.key} scope="row">
                    {col.render(row)}
                  </th>
                ) : (
                  <td key={col.key} data-label={col.header}>
                    {col.render(row)}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
