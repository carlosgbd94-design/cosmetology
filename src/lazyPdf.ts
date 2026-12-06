// Generación de PDF bajo demanda: @react-pdf/renderer pesa ~1.3 MB y solo se necesita al exportar,
// así que se descarga la primera vez que se pulsa "PDF" y no en el arranque de la app.
import { createElement, ComponentProps } from 'react';
import type { RoutinePDF } from './RoutinePDF';
import type { ClinicalReportPDF } from './ClinicalReportPDF';
import type { ReceiptPDF } from './ReceiptPDF';

export async function routinePdfBlob(props: ComponentProps<typeof RoutinePDF>): Promise<Blob> {
  const [{ pdf }, { RoutinePDF: C }] = await Promise.all([import('@react-pdf/renderer'), import('./RoutinePDF')]);
  return pdf(createElement(C, props)).toBlob();
}
export async function clinicalPdfBlob(props: ComponentProps<typeof ClinicalReportPDF>): Promise<Blob> {
  const [{ pdf }, { ClinicalReportPDF: C }] = await Promise.all([import('@react-pdf/renderer'), import('./ClinicalReportPDF')]);
  return pdf(createElement(C, props)).toBlob();
}
export async function receiptPdfBlob(props: ComponentProps<typeof ReceiptPDF>): Promise<Blob> {
  const [{ pdf }, { ReceiptPDF: C }] = await Promise.all([import('@react-pdf/renderer'), import('./ReceiptPDF')]);
  return pdf(createElement(C, props)).toBlob();
}
