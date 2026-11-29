/*
 * One PDF page that pdf.js can only draw from its own data files.
 *
 * - Japanese in a font the PDF does not embed, encoded UniJIS-UCS2-H:
 *   pdf.js needs its packed CMaps to read the codes at all.
 * - ZapfDingbats, not embedded: pdf.js draws it from FoxitDingbats.pfb,
 *   one of its standard fonts. A system face gives squares about half as big.
 */
export function fontsPdf() {
  const content = [
    'BT /F4 18 Tf 50 740 Td (ZapfDingbats, not embedded:) Tj ET',
    'BT /F1 60 Tf 50 660 Td (nnnn) Tj ET',
    'BT /F4 18 Tf 50 600 Td (Symbol, not embedded:) Tj ET',
    'BT /F2 60 Tf 50 520 Td (abgdp) Tj ET',
    'BT /F4 18 Tf 50 460 Td (Japanese, UniJIS-UCS2-H, not embedded:) Tj ET',
    'BT /F3 60 Tf 50 380 Td <65E5672C8A9E65E5672C8A9E> Tj ET',
    '',
  ].join('\n');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] '
      + '/Resources << /Font << /F1 4 0 R /F2 5 0 R /F3 6 0 R /F4 7 0 R >> >> /Contents 10 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /ZapfDingbats >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Symbol >>',
    '<< /Type /Font /Subtype /Type0 /BaseFont /KozMinPr6N-Regular /Encoding /UniJIS-UCS2-H '
      + '/DescendantFonts [8 0 R] >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Type /Font /Subtype /CIDFontType0 /BaseFont /KozMinPr6N-Regular '
      + '/CIDSystemInfo << /Registry (Adobe) /Ordering (Japan1) /Supplement 6 >> /FontDescriptor 9 0 R /DW 1000 >>',
    '<< /Type /FontDescriptor /FontName /KozMinPr6N-Regular /Flags 6 /FontBBox [-437 -340 1147 1317] '
      + '/ItalicAngle 0 /Ascent 1317 /Descent -349 /CapHeight 742 /StemV 80 >>',
    `<< /Length ${content.length} >>\nstream\n${content}endstream`,
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = [];
  objects.forEach((body, i) => {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) pdf += `${String(offset).padStart(10, '0')} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf, 'latin1');
}
