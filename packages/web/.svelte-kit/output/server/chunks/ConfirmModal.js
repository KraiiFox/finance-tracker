import { e as escape_html, b as attr, a as attr_class } from "./index.js";
import { M as Modal } from "./Modal.js";
function ConfirmModal($$renderer, $$props) {
  let {
    open,
    title = "Confirm Action",
    message,
    confirmText = "Confirm",
    cancelText = "Cancel",
    variant = "danger",
    loading = false,
    onconfirm,
    oncancel
  } = $$props;
  {
    let footer = function($$renderer2) {
      $$renderer2.push(`<button type="button" class="btn btn-secondary"${attr("disabled", loading, true)}>${escape_html(cancelText)}</button> <button type="button"${attr_class(`btn ${variant === "danger" ? "btn-danger" : "btn-primary"}`)}${attr("disabled", loading, true)}>${escape_html(loading ? "Processing..." : confirmText)}</button>`);
    };
    Modal($$renderer, {
      open,
      title,
      onclose: oncancel,
      size: "sm",
      footer,
      children: ($$renderer2) => {
        $$renderer2.push(`<div style="padding: 16px 0 8px;"><p style="font-size: 0.886rem; color: var(--color-text-secondary); line-height: 1.5;">${escape_html(message)}</p></div>`);
      }
    });
  }
}
export {
  ConfirmModal as C
};
