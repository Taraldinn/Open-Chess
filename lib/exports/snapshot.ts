/**
 * Draws part of the page to a canvas, without a library: the element is copied with every computed
 * style written onto it, wrapped in an SVG, and painted as a picture. Parts marked data-no-export are left out.
 */

const toDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

/** The page's web fonts as inline rules: a picture cannot fetch them itself. */
export async function embeddedFontCss(): Promise<string> {
  const rules: string[] = [];
  for (const sheet of Array.from(document.styleSheets)) {
    let list: CSSRuleList;
    try {
      list = sheet.cssRules;
    } catch {
      continue; // another origin
    }
    for (const rule of Array.from(list)) {
      if (!(rule instanceof CSSFontFaceRule)) continue;
      let css = rule.cssText;
      for (const [match, url] of Array.from(css.matchAll(/url\("?([^")]+)"?\)/g))) {
        if (url.startsWith('data:')) continue;
        try {
          const response = await fetch(new URL(url, sheet.href ?? document.baseURI));
          if (response.ok) css = css.replace(match, `url("${await toDataUrl(await response.blob())}")`);
        } catch {
          // The system font stands in.
        }
      }
      rules.push(css);
    }
  }
  return rules.join('\n');
}

function copyWithStyles(node: Element): Element | null {
  if (node.hasAttribute('data-no-export')) return null;
  const copy = node.cloneNode(false) as Element;
  const computed = getComputedStyle(node);
  let style = '';
  for (let i = 0; i < computed.length; i++) {
    const name = computed[i];
    if (!name.startsWith('--')) style += `${name}:${computed.getPropertyValue(name)};`;
  }
  copy.setAttribute('style', style);
  copy.removeAttribute('class');
  for (const child of Array.from(node.childNodes)) {
    if (child instanceof Element) {
      const inner = copyWithStyles(child);
      if (inner) copy.appendChild(inner);
    } else if (child.nodeType === Node.TEXT_NODE) {
      copy.appendChild(child.cloneNode());
    }
  }
  return copy;
}

export async function snapshot(element: HTMLElement, fontCss: string): Promise<HTMLCanvasElement> {
  const { width, height } = element.getBoundingClientRect();
  const scale = Math.max(1, 1920 / width);
  const copy = copyWithStyles(element) as HTMLElement;
  copy.style.position = 'relative';
  copy.style.inset = 'auto';
  const markup = new XMLSerializer().serializeToString(copy);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width * scale}" height="${height * scale}" viewBox="0 0 ${width} ${height}"><foreignObject width="${width}" height="${height}"><div xmlns="http://www.w3.org/1999/xhtml"><style><![CDATA[${fontCss}]]></style>${markup}</div></foreignObject></svg>`;

  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const context = canvas.getContext('2d')!;
  context.fillStyle = getComputedStyle(element).backgroundColor;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0);
  return canvas;
}
