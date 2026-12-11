import { readFileSync } from 'node:fs';
import { PDFDocument, PDFTextField, PDFCheckBox } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';

const templates = new Map();
let fontBytes;

export async function fillPdf(template, values) {
  if (!templates.has(template)) templates.set(template,readFileSync(new URL('../templates/'+template,import.meta.url)));
  fontBytes ??= readFileSync(process.env.FINTRUST_PDF_FONT_PATH || '/System/Library/Fonts/Supplemental/Arial.ttf');
  const pdf = await PDFDocument.load(templates.get(template));
  pdf.registerFontkit(fontkit);
  const font = await pdf.embedFont(fontBytes,{subset:true});
  const form = pdf.getForm();
  for (const [name,value] of Object.entries(values)) {
    if (value == null) continue;
    const field = form.getField(name);
    if (field instanceof PDFTextField) {
      const string = String(value);
      const minWidth = Math.min(...field.acroField.getWidgets().map(widget=>widget.getRectangle().width))-6;
      if (!field.isMultiline() && minWidth>0) {
        field.setFontSize(Math.min(10,minWidth / Math.max(font.widthOfTextAtSize(string,1),1)));
      }
      field.setText(string);
      field.enableReadOnly();
    } else if (field instanceof PDFCheckBox) {
      if (value) field.check(); else field.uncheck();
      field.enableReadOnly();
    } else throw new Error('Unsupported PDF field type');
  }
  form.updateFieldAppearances(font);
  return Buffer.from(await pdf.save({updateFieldAppearances:false}));
}
