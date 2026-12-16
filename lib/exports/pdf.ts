import { concatBytes } from './zip';

export interface JpegPage {
  jpeg: Uint8Array;
  width: number;
  height: number;
}

/** A PDF with one picture per landscape A4 page, so any script or emoji prints as it looks on screen. */
export function buildPdf(pages: JpegPage[]): Uint8Array<ArrayBuffer> {
  const encoder = new TextEncoder();
  const [W, H] = [842, 595];
  const objects: Uint8Array[][] = [];
  const text = (s: string) => encoder.encode(s);
  const stream = (dict: string, data: Uint8Array) => [text(`<< ${dict} /Length ${data.length} >>\nstream\n`), data, text('\nendstream')];

  objects.push([text('<< /Type /Catalog /Pages 2 0 R >>')]);
  objects.push([text(`<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}] >>`)]);

  pages.forEach((page, i) => {
    const id = 3 + i * 3;
    const scale = Math.min(W / page.width, H / page.height);
    const [w, h] = [page.width * scale, page.height * scale];
    objects.push([text(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im ${id + 2} 0 R >> >> /Contents ${id + 1} 0 R >>`)]);
    // Centred across the page, against the top.
    objects.push(stream('', text(`q ${w.toFixed(2)} 0 0 ${h.toFixed(2)} ${((W - w) / 2).toFixed(2)} ${(H - h).toFixed(2)} cm /Im Do Q`)));
    objects.push(stream(`/Type /XObject /Subtype /Image /Width ${page.width} /Height ${page.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode`, page.jpeg));
  });

  const parts: Uint8Array[] = [text('%PDF-1.4\n')];
  let length = parts[0].length;
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(length);
    const whole = concatBytes([text(`${i + 1} 0 obj\n`), ...body, text('\nendobj\n')]);
    parts.push(whole);
    length += whole.length;
  });
  parts.push(
    text(
      `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${length}\n%%EOF\n`
    )
  );
  return concatBytes(parts);
}
