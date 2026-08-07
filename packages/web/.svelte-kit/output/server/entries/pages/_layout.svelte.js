import "clsx";
import { t as toasts } from "../../chunks/index3.js";
import { c as ensure_array_like, s as store_get, a as attr_class, i as stringify, e as escape_html, u as unsubscribe_stores } from "../../chunks/index.js";
function Toaster($$renderer, $$props) {
  $$renderer.component(($$renderer2) => {
    var $$store_subs;
    $$renderer2.push(`<div class="toaster svelte-1dnmrtz"><!--[-->`);
    const each_array = ensure_array_like(store_get($$store_subs ??= {}, "$toasts", toasts));
    for (let $$index = 0, $$length = each_array.length; $$index < $$length; $$index++) {
      let toast = each_array[$$index];
      $$renderer2.push(`<div${attr_class(`toast toast-${stringify(toast.type)} animate-slide-in`, "svelte-1dnmrtz")}><div class="toast-icon svelte-1dnmrtz">`);
      if (toast.type === "success") {
        $$renderer2.push("<!--[0-->");
        $$renderer2.push(`<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"></polyline></svg>`);
      } else if (toast.type === "error") {
        $$renderer2.push("<!--[1-->");
        $$renderer2.push(`<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>`);
      } else if (toast.type === "warning") {
        $$renderer2.push("<!--[2-->");
        $$renderer2.push(`<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>`);
      } else {
        $$renderer2.push("<!--[-1-->");
        $$renderer2.push(`<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>`);
      }
      $$renderer2.push(`<!--]--></div> <div class="toast-content svelte-1dnmrtz"><div class="toast-title svelte-1dnmrtz">${escape_html(toast.title)}</div> `);
      if (toast.message) {
        $$renderer2.push("<!--[0-->");
        $$renderer2.push(`<div class="toast-message svelte-1dnmrtz">${escape_html(toast.message)}</div>`);
      } else {
        $$renderer2.push("<!--[-1-->");
      }
      $$renderer2.push(`<!--]--></div> <button class="toast-close svelte-1dnmrtz" aria-label="Dismiss toast" title="Dismiss"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg></button></div>`);
    }
    $$renderer2.push(`<!--]--></div>`);
    if ($$store_subs) unsubscribe_stores($$store_subs);
  });
}
function _layout($$renderer, $$props) {
  $$renderer.component(($$renderer2) => {
    let { children } = $$props;
    children($$renderer2);
    $$renderer2.push(`<!----> `);
    Toaster($$renderer2);
    $$renderer2.push(`<!---->`);
  });
}
export {
  _layout as default
};
