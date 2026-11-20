import type { ReactNode } from "react";

export type DataTableColumn<Row> = {
  id?: string;
  key: string;
  header: string;
  render?: (row: Row) => ReactNode;
};

type DataTableProps<Row> = {
  caption: string;
  className?: string;
  columns: DataTableColumn<Row>[];
  rows: Row[];
  rowKey: (row: Row) => string;
  emptyMessage: string;
  footer?: ReactNode;
  rowClassName?: (row: Row) => string | undefined;
};

export function DataTable<Row>({ caption, columns, rows, rowKey, emptyMessage, footer, rowClassName, className }: DataTableProps<Row>) {
  const columnIdentity = (column: DataTableColumn<Row>, index: number) => column.id ?? `${String(column.key)}-${index}`;

  return (
    <div className="table-scroll-region" role="region" aria-label={`${caption}. En pantallas pequeñas, cada fila se muestra como una tarjeta.`} tabIndex={0}>
      <table className={className ? `data-table ${className}` : "data-table"}>
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>{columns.map((column, index) => <th key={columnIdentity(column, index)} scope="col" data-column={column.id ?? column.key}>{column.header}</th>)}</tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr><td colSpan={columns.length}>{emptyMessage}</td></tr>
          ) : rows.map((row) => (
            <tr key={rowKey(row)} className={rowClassName?.(row)}>
              {columns.map((column, index) => (
                <td key={columnIdentity(column, index)} data-label={column.header} data-action-cell={column.id === "actions" ? "true" : undefined}>{column.render ? column.render(row) : String(row[column.key as keyof Row] ?? "—")}</td>
              ))}
            </tr>
          ))}
        </tbody>
        {footer ? <tfoot>{footer}</tfoot> : null}
      </table>
    </div>
  );
}
