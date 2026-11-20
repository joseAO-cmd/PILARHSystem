"use client";

import { flushSync } from "react-dom";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { csvToXlsx, parseCsv } from "@/lib/xlsx-export";

function downloadReport(blob: Blob, fileBaseName: string, extension: "csv" | "xlsx") {
  const safeName = fileBaseName.replace(/[^a-z0-9_-]/gi, "-") || "reporte";
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${safeName}.${extension}`;
  document.body.append(link);
  try {
    link.click();
  } finally {
    link.remove();
    // The browser may start reading the blob after the click handler returns.
    window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }
}

export function ReportExportActions({ csvUrl, csvContent, fileBaseName, sheetName, printDataset = false }: { csvUrl?: string; csvContent?: string; fileBaseName: string; sheetName: string; printDataset?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [printRows, setPrintRows] = useState<string[][] | null>(null);

  async function readDataset() {
    if (csvContent !== undefined) return csvContent;
    if (!csvUrl) throw new Error("No hay datos para exportar.");
    const response = await fetch(csvUrl, { credentials: "include", cache: "no-store" });
    if (!response.ok) {
      const body = await response.json().catch(() => null);
      const message = Array.isArray(body?.message) ? body.message.join(" ") : body?.message;
      throw new Error(typeof message === "string" && message ? message : `No se pudo preparar el reporte (HTTP ${response.status}).`);
    }
    if (!response.headers.get("content-type")?.includes("text/csv")) {
      throw new Error("El servidor no devolvió un archivo CSV.");
    }
    return response.text();
  }

  async function printReport() {
    if (!printDataset) { window.print(); return; }
    setBusy(true); setError(null);
    try {
      const rows = parseCsv(await readDataset());
      flushSync(() => setPrintRows(rows));
      document.documentElement.classList.add("printing-export-dataset");
      const logo = document.querySelector<HTMLImageElement>(".export-print-sheet img");
      await logo?.decode().catch(() => undefined);
      window.print();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo preparar la impresión."); }
    finally {
      document.documentElement.classList.remove("printing-export-dataset");
      setPrintRows(null); setBusy(false);
    }
  }

  async function exportCsv() {
    setBusy(true); setError(null);
    try {
      const content = (await readDataset()).replace(/^\uFEFF/, "");
      const file = new Blob([`\uFEFF${content}`], { type: "text/csv;charset=utf-8" });
      downloadReport(file, fileBaseName, "csv");
    }
    catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo descargar el CSV."); }
    finally { setBusy(false); }
  }

  async function exportXlsx() {
    setBusy(true); setError(null);
    try {
      const archive = csvToXlsx(await readDataset(), sheetName);
      const file = new Blob([archive], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
      downloadReport(file, fileBaseName, "xlsx");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo descargar el archivo XLSX."); }
    finally { setBusy(false); }
  }
  return <><div className="report-export-actions no-print">
    {csvContent !== undefined || csvUrl ? <Button variant="secondary" disabled={busy} onClick={() => void exportCsv()}>Descargar CSV</Button> : null}
    {csvContent !== undefined || csvUrl ? <Button variant="secondary" loading={busy} onClick={() => void exportXlsx()}>Descargar XLSX</Button> : null}
    <Button variant="secondary" disabled={busy} onClick={() => void printReport()}>Imprimir / Guardar PDF</Button>
    {error ? <Notice tone="error" title="Error de exportación" announce>{error}</Notice> : null}
  </div>{printRows ? <div className="export-print-sheet">
    <header className="export-print-header"><img src="/LogoPILARHplano.png" width={90} height={40} alt="PILARH" /><span>Sistema de Registro · {sheetName}</span></header>
    <h1>{sheetName}</h1>
    <table>
      <thead><tr>{printRows[0]?.map((value, index) => <th scope="col" key={index}>{value}</th>)}</tr></thead>
      <tbody>{printRows.slice(1).map((row, index) => <tr key={index}>{row.map((value, column) => <td key={column}>{value}</td>)}</tr>)}</tbody>
    </table>
  </div> : null}</>;
}
