import type { Sheet } from './standingsSheet';
import { zip } from './zip';

const ROWS_PER_SLIDE = 12;
const WIDTH = 12192000;
const HEIGHT = 6858000;
const MARGIN = 365760;

const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const TYPE = 'application/vnd.openxmlformats-officedocument';
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const EMPTY_TREE = '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>';

const escape = (s: string) =>
  s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

const rels = (list: [type: string, target: string][]) =>
  `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list
    .map(([type, target], i) => `<Relationship Id="rId${i + 1}" Type="${REL}/${type}" Target="${target}"/>`)
    .join('')}</Relationships>`;

const run = (text: string, size: number, bold = false, color = '111827') =>
  `<a:r><a:rPr lang="en-US" sz="${size}" b="${bold ? 1 : 0}"><a:solidFill><a:srgbClr val="${color}"/></a:solidFill></a:rPr><a:t>${escape(text)}</a:t></a:r>`;

function textBox(id: number, y: number, height: number, content: string) {
  return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="Text ${id}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${MARGIN}" y="${y}"/><a:ext cx="${WIDTH - 2 * MARGIN}" cy="${height}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:txBody><a:bodyPr wrap="square" lIns="0" rIns="0"/><a:lstStyle/><a:p>${content}</a:p></p:txBody></p:sp>`;
}

/** Name columns get three shares of the width, numbers one. */
function columnWidths(columns: string[]) {
  const shares = columns.map((c) => (c === 'Team' || c === 'Player' ? 3.5 : c === '#' ? 0.6 : 1));
  const total = shares.reduce((a, b) => a + b, 0);
  return shares.map((s) => Math.floor(((WIDTH - 2 * MARGIN) * s) / total));
}

function table(sheet: Sheet, rows: string[][]) {
  const widths = columnWidths(sheet.columns);
  const size = sheet.columns.length > 10 ? 1100 : 1400;
  const row = (cells: string[], header: boolean, shade: boolean) =>
    `<a:tr h="370000">${cells
      .map((cell, i) => {
        const align = sheet.columns[i] === 'Team' || sheet.columns[i] === 'Player' ? 'l' : 'ctr';
        const fill = header ? '047857' : shade ? 'F3F4F6' : 'FFFFFF';
        return `<a:tc><a:txBody><a:bodyPr/><a:lstStyle/><a:p><a:pPr algn="${align}"/>${run(cell, size, header, header ? 'FFFFFF' : '111827')}</a:p></a:txBody><a:tcPr marL="60000" marR="60000" anchor="ctr"><a:solidFill><a:srgbClr val="${fill}"/></a:solidFill></a:tcPr></a:tc>`;
      })
      .join('')}</a:tr>`;
  return `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="4" name="Standings"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="${MARGIN}" y="1371600"/><a:ext cx="${widths.reduce((a, b) => a + b, 0)}" cy="${370000 * (rows.length + 1)}"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr firstRow="1"/><a:tblGrid>${widths
    .map((w) => `<a:gridCol w="${w}"/>`)
    .join('')}</a:tblGrid>${row(sheet.columns, true, false)}${rows.map((r, i) => row(r, false, i % 2 === 1)).join('')}</a:tbl></a:graphicData></a:graphic></p:graphicFrame>`;
}

function theme() {
  const colors = { dk1: '000000', lt1: 'FFFFFF', dk2: '111827', lt2: 'F3F4F6', accent1: '047857', accent2: '2563EB', accent3: 'D97706', accent4: '7C3AED', accent5: 'DB2777', accent6: '0891B2', hlink: '2563EB', folHlink: '7C3AED' };
  const font = '<a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/>';
  const fill = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>';
  const three = (xml: string) => xml.repeat(3);
  return `${XML}<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Standings"><a:themeElements><a:clrScheme name="Standings">${Object.entries(colors)
    .map(([name, hex]) => `<a:${name}><a:srgbClr val="${hex}"/></a:${name}>`)
    .join('')}</a:clrScheme><a:fontScheme name="Standings"><a:majorFont>${font}</a:majorFont><a:minorFont>${font}</a:minorFont></a:fontScheme><a:fmtScheme name="Standings"><a:fillStyleLst>${three(fill)}</a:fillStyleLst><a:lnStyleLst>${three(`<a:ln w="9525">${fill}</a:ln>`)}</a:lnStyleLst><a:effectStyleLst>${three('<a:effectStyle><a:effectLst/></a:effectStyle>')}</a:effectStyleLst><a:bgFillStyleLst>${three(fill)}</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`;
}

/** Wraps slides (their shapes, and the picture each one shows, if any) into a .pptx. */
function deck(slides: { shapes: string; picture?: Uint8Array }[]): Uint8Array<ArrayBuffer> {
  const numbers = slides.map((_, i) => i + 1);

  return zip([
    [
      '[Content_Types].xml',
      `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/ppt/presentation.xml" ContentType="${TYPE}.presentationml.presentation.main+xml"/><Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="${TYPE}.presentationml.slideMaster+xml"/><Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="${TYPE}.presentationml.slideLayout+xml"/><Override PartName="/ppt/theme/theme1.xml" ContentType="${TYPE}.theme+xml"/>${numbers
        .map((n) => `<Override PartName="/ppt/slides/slide${n}.xml" ContentType="${TYPE}.presentationml.slide+xml"/>`)
        .join('')}</Types>`,
    ],
    ['_rels/.rels', rels([['officeDocument', 'ppt/presentation.xml']])],
    [
      'ppt/presentation.xml',
      `${XML}<p:presentation ${NS}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>${numbers
        .map((n) => `<p:sldId id="${255 + n}" r:id="rId${n + 2}"/>`)
        .join('')}</p:sldIdLst><p:sldSz cx="${WIDTH}" cy="${HEIGHT}"/><p:notesSz cx="${HEIGHT}" cy="${WIDTH}"/></p:presentation>`,
    ],
    [
      'ppt/_rels/presentation.xml.rels',
      rels([['slideMaster', 'slideMasters/slideMaster1.xml'], ['theme', 'theme/theme1.xml'], ...numbers.map((n): [string, string] => ['slide', `slides/slide${n}.xml`])]),
    ],
    [
      'ppt/slideMasters/slideMaster1.xml',
      `${XML}<p:sldMaster ${NS}><p:cSld><p:spTree>${EMPTY_TREE}</p:spTree></p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst></p:sldMaster>`,
    ],
    ['ppt/slideMasters/_rels/slideMaster1.xml.rels', rels([['slideLayout', '../slideLayouts/slideLayout1.xml'], ['theme', '../theme/theme1.xml']])],
    ['ppt/slideLayouts/slideLayout1.xml', `${XML}<p:sldLayout ${NS} type="blank"><p:cSld name="Blank"><p:spTree>${EMPTY_TREE}</p:spTree></p:cSld></p:sldLayout>`],
    ['ppt/slideLayouts/_rels/slideLayout1.xml.rels', rels([['slideMaster', '../slideMasters/slideMaster1.xml']])],
    ['ppt/theme/theme1.xml', theme()],
    ...slides.map((slide, i): [string, string] => [
      `ppt/slides/slide${i + 1}.xml`,
      `${XML}<p:sld ${NS}><p:cSld><p:spTree>${EMPTY_TREE}${slide.shapes}</p:spTree></p:cSld></p:sld>`,
    ]),
    ...slides.map((slide, i): [string, string] => [
      `ppt/slides/_rels/slide${i + 1}.xml.rels`,
      rels([
        ['slideLayout', '../slideLayouts/slideLayout1.xml'],
        ...(slide.picture ? [['image', `../media/image${i + 1}.jpeg`] as [string, string]] : []),
      ]),
    ]),
    ...slides.flatMap((slide, i): [string, Uint8Array][] => (slide.picture ? [[`ppt/media/image${i + 1}.jpeg`, slide.picture]] : [])),
  ]);
}

/** A 16:9 deck with the standings as editable tables, a dozen rows a slide. */
export function buildPptx(sheet: Sheet): Uint8Array<ArrayBuffer> {
  const count = Math.max(1, Math.ceil(sheet.rows.length / ROWS_PER_SLIDE));
  const slides = Array.from({ length: count }, (_, i) => {
    const rows = sheet.rows.slice(i * ROWS_PER_SLIDE, (i + 1) * ROWS_PER_SLIDE);
    const page = count > 1 ? ` (${i + 1}/${count})` : '';
    return { shapes: `${textBox(2, 274320, 609600, run(sheet.title, 2800, true))}${textBox(3, 883920, 365760, run(sheet.subtitle + page, 1600, false, '6B7280'))}${table(sheet, rows)}` };
  });
  return deck(slides);
}


/** A deck of full-slide pictures, centred and kept in proportion. */
export function buildPicturePptx(pages: { jpeg: Uint8Array; width: number; height: number }[]): Uint8Array<ArrayBuffer> {
  return deck(
    pages.map((page) => {
      const scale = Math.min(WIDTH / page.width, HEIGHT / page.height);
      const [w, h] = [Math.round(page.width * scale), Math.round(page.height * scale)];
      return {
        picture: page.jpeg,
        shapes: `<p:pic><p:nvPicPr><p:cNvPr id="2" name="Slide"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId2"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="${Math.round((WIDTH - w) / 2)}" y="${Math.round((HEIGHT - h) / 2)}"/><a:ext cx="${w}" cy="${h}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`,
      };
    })
  );
}
