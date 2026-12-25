import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';

export interface ReportExportMeta {
  title: string;
  subjectLabel: string;
  yearRange: string;
  calculationMethod: string;
  generatedAt: string;
  sourceNote: string;
}

export interface ReportTableDataset {
  columns: string[];
  rows: Array<Array<string | number>>;
}

function escapeCsvCell(val: string | number): string {
  const s = String(val ?? '');
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function makeSlug(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'report';
}

export function exportReportCsv(meta: ReportExportMeta, data: ReportTableDataset) {
  const lines: string[] = [
    `# ${meta.title}`,
    `# Subject: ${meta.subjectLabel}`,
    `# Academic Years: ${meta.yearRange}`,
    `# Generated: ${meta.generatedAt}`,
    `# Method: ${meta.calculationMethod}`,
    `# Note: ${meta.sourceNote}`,
    data.columns.map(escapeCsvCell).join(','),
    ...data.rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  triggerDownload(blob, `hari-exam-${makeSlug(meta.title)}.csv`);
}

export function exportReportXlsx(meta: ReportExportMeta, data: ReportTableDataset) {
  const wb = XLSX.utils.book_new();
  const metaRows = [
    ['Report', meta.title],
    ['Subject', meta.subjectLabel],
    ['Academic Years', meta.yearRange],
    ['Generated At', meta.generatedAt],
    ['Calculation Method', meta.calculationMethod],
    ['Source / Note', meta.sourceNote],
  ];
  const wsMeta = XLSX.utils.aoa_to_sheet(metaRows);
  XLSX.utils.book_append_sheet(wb, wsMeta, 'Report Info');

  const wsData = XLSX.utils.aoa_to_sheet([data.columns, ...data.rows]);
  XLSX.utils.book_append_sheet(wb, wsData, 'Data');

  XLSX.writeFile(wb, `hari-exam-${makeSlug(meta.title)}.xlsx`);
}

export function exportReportPdf(meta: ReportExportMeta, data: ReportTableDataset) {
  const doc = new jsPDF({ orientation: data.columns.length > 6 ? 'landscape' : 'portrait', unit: 'pt', format: 'a4' });
  doc.setFontSize(15);
  doc.setTextColor(17, 24, 39);
  doc.text(`Hari Examination Tracker — ${meta.title}`, 40, 42);

  doc.setFontSize(9);
  doc.setTextColor(82, 94, 117);
  doc.text(`Subject: ${meta.subjectLabel}   |   Years: ${meta.yearRange}`, 40, 60);
  doc.text(`Generated: ${meta.generatedAt}   |   Method: ${meta.calculationMethod}`, 40, 74);
  doc.text(meta.sourceNote, 40, 88, { maxWidth: doc.internal.pageSize.getWidth() - 80 });

  autoTable(doc, {
    startY: 106,
    head: [data.columns],
    body: data.rows.map((r) => r.map((c) => String(c ?? ''))),
    styles: { fontSize: 8, cellPadding: 5, textColor: [17, 24, 39] },
    headStyles: { fillColor: [37, 99, 235], textColor: [255, 255, 255], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [241, 245, 249] },
    margin: { left: 40, right: 40 },
  });

  doc.save(`hari-exam-${makeSlug(meta.title)}.pdf`);
}
