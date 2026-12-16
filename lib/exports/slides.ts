import { buildPdf } from './pdf';
import { buildPicturePptx } from './pptx';
import { zip } from './zip';

export type SlideFormat = 'pdf' | 'pptx' | 'png';

async function bytes(canvas: HTMLCanvasElement, type: string): Promise<Uint8Array> {
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.92));
  if (!blob) throw new Error('The slide is too large to save.');
  return new Uint8Array(await blob.arrayBuffer());
}

/** One PDF or PowerPoint with a page a slide; PNG gives a picture, or a zip of them when there are several. */
export async function saveSlides(canvases: HTMLCanvasElement[], format: SlideFormat, name: string): Promise<void> {
  let file: Blob;
  let extension: string = format;

  if (format === 'png') {
    const images = [];
    for (const canvas of canvases) images.push(await bytes(canvas, 'image/png'));
    if (images.length === 1) {
      file = new Blob([images[0] as BlobPart], { type: 'image/png' });
    } else {
      extension = 'zip';
      file = new Blob([zip(images.map((data, i) => [`slide-${String(i + 1).padStart(2, '0')}.png`, data]))], { type: 'application/zip' });
    }
  } else {
    const pages = [];
    for (const canvas of canvases) {
      pages.push({ jpeg: await bytes(canvas, 'image/jpeg'), width: canvas.width, height: canvas.height });
    }
    file =
      format === 'pdf'
        ? new Blob([buildPdf(pages)], { type: 'application/pdf' })
        : new Blob([buildPicturePptx(pages)], { type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' });
  }

  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${name}.${extension}`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
