import { j as head, b as attr, a as attr_class, c as ensure_array_like, h as attr_style, e as escape_html, i as stringify } from "../../../../chunks/index.js";
import "../../../../chunks/index3.js";
import { M as Modal } from "../../../../chunks/Modal.js";
import { L as LoadingSpinner } from "../../../../chunks/LoadingSpinner.js";
function _page($$renderer, $$props) {
  $$renderer.component(($$renderer2) => {
    let showModal = false;
    let showDeleteModal = false;
    let saving = false;
    const PRESET_COLORS = [
      "#6366F1",
      "#10B981",
      "#F59E0B",
      "#EF4444",
      "#0EA5E9",
      "#8B5CF6",
      "#EC4899",
      "#14B8A6",
      "#F97316",
      "#84CC16",
      "#22D3EE",
      "#A855F7"
    ];
    let form = { name: "", color: "#6366F1", type: "expense" };
    head("10wza6s", $$renderer2, ($$renderer3) => {
      $$renderer3.title(($$renderer4) => {
        $$renderer4.push(`<title>Categories — Finance Tracker</title>`);
      });
    });
    $$renderer2.push(`<div class="page"><div class="page-header"><div class="page-title"><h1>Categories</h1> <p>Organize your transactions with categories</p></div> <div class="page-actions"><button class="btn btn-primary"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg> New Category</button></div></div> `);
    {
      $$renderer2.push("<!--[0-->");
      $$renderer2.push(`<div class="flex items-center justify-center" style="padding:64px;">`);
      LoadingSpinner($$renderer2, { size: 32 });
      $$renderer2.push(`<!----></div>`);
    }
    $$renderer2.push(`<!--]--></div> `);
    {
      let footer = function($$renderer3) {
        $$renderer3.push(`<button class="btn btn-secondary">Cancel</button> <button class="btn btn-primary"${attr("disabled", saving, true)}>`);
        {
          $$renderer3.push("<!--[-1-->");
        }
        $$renderer3.push(`<!--]--> ${escape_html("Create")}</button>`);
      };
      Modal($$renderer2, {
        open: showModal,
        title: "New Category",
        onclose: () => showModal = false,
        footer,
        children: ($$renderer3) => {
          $$renderer3.push(`<div class="flex-col gap-4"><div class="form-group"><label class="form-label">Name</label> <input type="text" class="form-input" placeholder="Category name"${attr("value", form.name)}/></div> <div class="form-group"><label class="form-label">Type</label> <div class="tabs"><button${attr_class("tab", void 0, { "active": form.type === "expense" })}>Expense</button> <button${attr_class("tab", void 0, { "active": form.type === "income" })}>Income</button> <button${attr_class("tab", void 0, { "active": form.type === "both" })}>Both</button></div></div> <div class="form-group"><label class="form-label">Color</label> <div class="color-grid svelte-10wza6s"><!--[-->`);
          const each_array_2 = ensure_array_like(PRESET_COLORS);
          for (let $$index_2 = 0, $$length = each_array_2.length; $$index_2 < $$length; $$index_2++) {
            let color = each_array_2[$$index_2];
            $$renderer3.push(`<button${attr_class("color-swatch svelte-10wza6s", void 0, { "selected": form.color === color })}${attr_style(`background:${stringify(color)};`)}></button>`);
          }
          $$renderer3.push(`<!--]--></div></div> <div class="form-group"><label class="form-label">Preview</label> <div class="cat-preview svelte-10wza6s"><div class="cat-icon svelte-10wza6s"${attr_style(`background:${stringify(form.color)}20;color:${stringify(form.color)};width:40px;height:40px;`)}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle></svg></div> <span style="font-weight:500;">${escape_html("Category name")}</span></div></div></div>`);
        }
      });
    }
    $$renderer2.push(`<!----> `);
    {
      let footer = function($$renderer3) {
        $$renderer3.push(`<button class="btn btn-secondary">Cancel</button> <button class="btn btn-danger">Delete</button>`);
      };
      Modal($$renderer2, {
        open: showDeleteModal,
        title: "Delete Category",
        onclose: () => showDeleteModal = false,
        size: "sm",
        footer,
        children: ($$renderer3) => {
          $$renderer3.push(`<p>Are you sure you want to delete this category? Transactions using it will become uncategorized.</p>`);
        }
      });
    }
    $$renderer2.push(`<!---->`);
  });
}
export {
  _page as default
};
