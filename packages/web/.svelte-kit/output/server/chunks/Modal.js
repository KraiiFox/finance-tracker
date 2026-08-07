import { h as attr_style, e as escape_html, i as stringify } from "./index.js";
function Modal($$renderer, $$props) {
  $$renderer.component(($$renderer2) => {
    let { open, title, onclose, children, footer, size = "md" } = $$props;
    const maxWidths = { sm: "400px", md: "520px", lg: "720px" };
    if (open) {
      $$renderer2.push("<!--[0-->");
      $$renderer2.push(`<div class="modal-overlay" role="presentation"><div class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title-heading"${attr_style(`max-width: ${stringify(maxWidths[size])}`)}><div class="modal-header"><h3 id="modal-title-heading">${escape_html(title)}</h3> `);
      if (onclose) {
        $$renderer2.push("<!--[0-->");
        $$renderer2.push(`<button class="btn btn-ghost btn-icon" aria-label="Close modal" title="Close"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg></button>`);
      } else {
        $$renderer2.push("<!--[-1-->");
      }
      $$renderer2.push(`<!--]--></div> `);
      children($$renderer2);
      $$renderer2.push(`<!----> `);
      if (footer) {
        $$renderer2.push("<!--[0-->");
        $$renderer2.push(`<div class="modal-footer">`);
        footer($$renderer2);
        $$renderer2.push(`<!----></div>`);
      } else {
        $$renderer2.push("<!--[-1-->");
      }
      $$renderer2.push(`<!--]--></div></div>`);
    } else {
      $$renderer2.push("<!--[-1-->");
    }
    $$renderer2.push(`<!--]-->`);
  });
}
export {
  Modal as M
};
