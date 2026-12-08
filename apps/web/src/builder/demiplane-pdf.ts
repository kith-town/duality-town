/**
 * The form fields of a PDF, read in the browser with pdf.js. Loaded only when
 * someone imports one, so the Builder does not carry pdf.js otherwise.
 */
import type { PdfFields } from './demiplane'

export async function readPdfFields(data: ArrayBuffer): Promise<PdfFields> {
  const pdfjs = await import('pdfjs-dist')
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default
  const task = pdfjs.getDocument({ data: new Uint8Array(data) })
  const doc = await task.promise
  const fields: PdfFields = {}
  try {
    // Each page's widgets, not the form's field list: Demiplane's file leaves
    // some fields (the story page's) out of that list.
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i)
      for (const a of await page.getAnnotations()) {
        if (typeof a.fieldName !== 'string' || !a.fieldName) continue
        if (a.checkBox) fields[a.fieldName] = !!a.fieldValue && a.fieldValue !== 'Off'
        else if (typeof a.fieldValue === 'string') fields[a.fieldName] = a.fieldValue
      }
    }
  } finally {
    await task.destroy()
  }
  return fields
}
