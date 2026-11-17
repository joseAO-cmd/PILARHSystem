import type { ReactNode } from "react";

export type DataTableColumn<Row> = {
  id?: string;
  key: string;
  header: string;
  render?: (row: Row) => ReactNode;
};

type DataTableProps<Row> = {
  caption: string;
  columns: DataTableColumn<Row>[];
  rows: Row[];
  rowKey: (row: Row) => string;
  emptyMessage: string;
};

export function DataTable<Row>({ caption, columns, rows, rowKey, emptyMessage }: DataTableProps<Row>) {
  const columnIdentity = (column: DataTableColumn<Row>, index: number) => column.id ?? `${String(column.key)}-${index}`;

  return (
    <div className="table-scroll-region" role="region" aria-label={`${caption}. En pantallas pequeñas, cada fila se muestra como una tarjeta.`} tabIndex={0}>
      <table className="data-table">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>{columns.map((column, index) => <th key={columnIdentity(column, index)} scope="col">{column.header}</th>)}</tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr><td colSpan={columns.length}>{emptyMessage}</td></tr>
          ) : rows.map((row) => (
            <tr key={rowKey(row)}>
              {columns.map((column, index) => (
                <td key={columnIdentity(column, index)} data-label={column.header} data-action-cell={column.id === "actions" ? "true" : undefined}>{column.render ? column.render(row) : String(row[column.key as keyof Row] ?? "—")}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
