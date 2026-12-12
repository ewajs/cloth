import { html, type TemplateResult } from 'lit';
import { unsafeSVG } from 'lit/directives/unsafe-svg.js';
import type { IconNode } from 'lucide';

const markup = new WeakMap<IconNode, string>();

function iconMarkup(node: IconNode): string {
  let inner = markup.get(node);
  if (inner === undefined) {
    inner = node
      .map(([tag, attrs]) => {
        const attributes = Object.entries(attrs)
          .filter(([, value]) => value !== undefined)
          .map(([name, value]) => `${name}="${String(value)}"`)
          .join(' ');
        return `<${tag} ${attributes}/>`;
      })
      .join('');
    markup.set(node, inner);
  }
  return inner;
}

/**
 * Renders a [Lucide](https://lucide.dev) icon (ISC license) in the text color, as in Lux Studio.
 * Import each icon by name from `lucide` so only the ones used are bundled. The icon data comes
 * from the package, never from the visitor, so building SVG markup from it is safe.
 */
export function icon(node: IconNode): TemplateResult {
  return html`<svg
    class="icon"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.75"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    ${unsafeSVG(iconMarkup(node))}
  </svg>`;
}
