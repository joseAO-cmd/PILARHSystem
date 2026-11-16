"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { csvToXlsx, downloadXlsx } from "@/lib/xlsx-export";

function downloadCsv(content: string, fileBaseName: string) {
  const safeName = fileBaseName.replace(/[^a-z0-9_-]/gi, "-");
  const blob = new Blob([`\uFEFF${content}`], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a"); link.href = url; link.download = `${safeName}.csv`; link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function ReportExportActions({ csvUrl, csvContent, fileBaseName, sheetName }: { csvUrl?: string; csvContent?: string; fileBaseName: string; sheetName: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function exportXlsx() {
    setBusy(true); setError(null);
    try {
      let content = csvContent;
      if (content === undefined && csvUrl) {
        const response = await fetch(csvUrl, { credentials: "include", cache: "no-store" });
        if (!response.ok) throw new Error(response.status === 413 ? "El reporte es muy grande. Aplica filtros y vuelve a intentarlo." : "No se pudo preparar el archivo XLSX.");
        content = await response.text();
      }
      if (content === undefined) throw new Error("No hay datos para exportar.");
      const archive = csvToXlsx(content, sheetName);
      downloadXlsx(archive, `${fileBaseName}.xlsx`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo descargar el archivo XLSX."); }
    finally { setBusy(false); }
  }
  return <div className="report-export-actions">
    {csvContent !== undefined ? <Button variant="secondary" onClick={() => downloadCsv(csvContent, fileBaseName)}>CSV</Button> : csvUrl ? <a className="button button-secondary" href={csvUrl}>CSV</a> : null}
    {csvContent !== undefined || csvUrl ? <Button variant="secondary" loading={busy} onClick={() => void exportXlsx()}>XLSX</Button> : null}
    <Button variant="secondary" onClick={() => window.print()}>Imprimir / PDF</Button>
    {error ? <Notice tone="error" title="Error de exportación" announce>{error}</Notice> : null}
  </div>;
}
