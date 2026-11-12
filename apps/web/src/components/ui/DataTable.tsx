import type { ReactNode } from "react";

export type DataTableColumn<Row> = {
  key: keyof Row;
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
  return (
    <div className="table-scroll-region" role="region" aria-label={`${caption}. En pantallas pequeñas, desplaza sólo esta tabla si es necesario.`} tabIndex={0}>
      <table className="data-table">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>{columns.map((column) => <th key={String(column.key)} scope="col">{column.header}</th>)}</tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr><td colSpan={columns.length}>{emptyMessage}</td></tr>
          ) : rows.map((row) => (
            <tr key={rowKey(row)}>
              {columns.map((column) => (
                <td key={String(column.key)}>{column.render ? column.render(row) : String(row[column.key] ?? "—")}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
