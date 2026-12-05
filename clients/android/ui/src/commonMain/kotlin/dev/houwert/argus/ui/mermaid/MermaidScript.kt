package dev.houwert.argus.ui.mermaid

// The page and glue every platform's renderer runs the bundled `mermaid.min.js` in.

/** Mermaid's parse errors end in a long list of expected tokens nobody reads. */
internal fun tidyMermaidError(message: String): String = message.trim().substringBefore("\nExpecting ")

/** No network, no frames, no forms: the bundled library is the only script. */
internal const val MERMAID_PAGE = """<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:">
<style>body{margin:0;background:transparent;font-family:Roboto,system-ui,sans-serif}</style>
</head><body><div id="stage"></div></body></html>"""

/** Labels as SVG text, not HTML in `foreignObject`, so the picture can be drawn to a canvas. */
internal const val MERMAID_GLUE = """
window.argusRender = async (id, source, theme) => {
  mermaid.initialize({
    startOnLoad: false, securityLevel: 'strict', suppressErrorRendering: true,
    theme: 'base', themeVariables: theme, htmlLabels: false,
    flowchart: { htmlLabels: false }, class: { htmlLabels: false },
    fontFamily: 'Roboto, system-ui, sans-serif',
    themeCSS: '.edgeLabel rect, .labelBkg { opacity: 1 !important; }'
  });
  try { await mermaid.parse(source); } catch (e) { return { error: String((e && e.message) || e) }; }
  try {
    const { svg } = await mermaid.render(id, source, document.getElementById('stage'));
    return await argusRaster(svg);
  } catch (e) {
    return { error: String((e && e.message) || e) };
  } finally {
    document.getElementById('stage').replaceChildren();
    document.getElementById('d' + id)?.remove();
  }
};
window.argusRaster = async (markup) => {
  const doc = new DOMParser().parseFromString(markup, 'image/svg+xml');
  const svg = doc.documentElement;
  if (!svg || svg.nodeName.toLowerCase() !== 'svg') return { error: 'Not an SVG image.' };
  const box = (svg.getAttribute('viewBox') || '').split(/[\s,]+/).map(Number);
  let width = parseFloat(svg.getAttribute('width')), height = parseFloat(svg.getAttribute('height'));
  if (box.length === 4 && box[2] > 0 && box[3] > 0) {
    if (!(width > 0) || String(svg.getAttribute('width')).includes('%')) width = box[2];
    if (!(height > 0) || String(svg.getAttribute('height')).includes('%')) height = box[3];
  }
  if (!(width > 0 && height > 0)) { width = 300; height = 150; }
  svg.setAttribute('width', width); svg.setAttribute('height', height);
  svg.style.maxWidth = '';
  const xml = new XMLSerializer().serializeToString(svg);
  const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);
  const image = new Image();
  image.src = url;
  try { await image.decode(); } catch (e) { return { error: 'The image could not be drawn.' }; }
  const scale = Math.max(1, Math.min(3, Math.sqrt(16e6 / (width * height))));
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(width * scale); canvas.height = Math.ceil(height * scale);
  const context = canvas.getContext('2d');
  context.scale(scale, scale);
  context.drawImage(image, 0, 0, width, height);
  const png = canvas.toDataURL('image/png').split(',')[1];
  return { png, width, height, scale };
};
"""
