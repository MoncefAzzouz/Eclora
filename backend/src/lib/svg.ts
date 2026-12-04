import createDOMPurify from 'dompurify';
import { JSDOM } from 'jsdom';
import { badRequest } from './http.js';

/** Uploaded SVGs stay vector images; remove executable/embedded document content. */
export function sanitizeSvg(body: Buffer): Buffer {
  const source = body.toString('utf8');
  if (/<!DOCTYPE|<!ENTITY/i.test(source)) throw badRequest('SVG invalide : exportez le logo sans déclaration DOCTYPE.');
  let dom: JSDOM;
  try { dom = new JSDOM(source, { contentType: 'image/svg+xml' }); }
  catch { throw badRequest('Le fichier SVG est invalide.'); }
  try {
    const root = dom.window.document.documentElement;
    if (root.localName !== 'svg' || root.namespaceURI !== 'http://www.w3.org/2000/svg') throw badRequest('Le fichier doit contenir une image SVG.');
    // Illustrator exports can contain CDATA in styles/metadata. Normalize those
    // XML text nodes before DOMPurify imports the tree into its HTML document.
    const walker = dom.window.document.createTreeWalker(root, dom.window.NodeFilter.SHOW_CDATA_SECTION);
    const cdata: Node[] = [];
    while (walker.nextNode()) cdata.push(walker.currentNode);
    for (const node of cdata) node.parentNode?.replaceChild(dom.window.document.createTextNode(node.textContent ?? ''), node);
    const purify = createDOMPurify(dom.window);
    purify.addHook('uponSanitizeAttribute', (_node, data) => {
      if (['href', 'xlink:href', 'src'].includes(data.attrName.toLowerCase()) && !/^#|^data:image\/(png|jpeg|webp|gif);base64,/i.test(data.attrValue)) data.keepAttr = false;
    });
    const clean = purify.sanitize(root, { USE_PROFILES: { svg: true, svgFilters: true }, ADD_TAGS: ['use'], FORBID_TAGS: ['script', 'foreignObject', 'iframe', 'object', 'embed', 'a', 'animate', 'animateMotion', 'animateTransform', 'set'] });
    return Buffer.from(clean);
  } finally { dom.window.close(); }
}

export const SVG_CSP = "default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox";
