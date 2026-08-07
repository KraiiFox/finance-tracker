import { j as head, b as attr, c as ensure_array_like, e as escape_html } from "../../../../chunks/index.js";
import "../../../../chunks/index3.js";
import { M as Modal } from "../../../../chunks/Modal.js";
import { L as LoadingSpinner } from "../../../../chunks/LoadingSpinner.js";
function _page($$renderer, $$props) {
  $$renderer.component(($$renderer2) => {
    let categories = [];
    let showModal = false;
    let showDeleteModal = false;
    let saving = false;
    let form = {
      name: "",
      amount: "",
      period: "monthly",
      categoryId: "",
      startDate: (/* @__PURE__ */ new Date()).toISOString().slice(0, 7) + "-01",
      isActive: true
    };
    head("lp8rpk", $$renderer2, ($$renderer3) => {
      $$renderer3.title(($$renderer4) => {
        $$renderer4.push(`<title>Budgets — Finance Tracker</title>`);
      });
    });
    $$renderer2.push(`<div class="page"><div class="page-header"><div class="page-title"><h1>Budgets</h1> <p>Track your spending limits and goals</p></div> <div class="page-actions"><button class="btn btn-primary"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg> New Budget</button></div></div> `);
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
        $$renderer3.push(`<!--]--> ${escape_html("Create Budget")}</button>`);
      };
      Modal($$renderer2, {
        open: showModal,
        title: "New Budget",
        onclose: () => showModal = false,
        footer,
        children: ($$renderer3) => {
          $$renderer3.push(`<div class="flex-col gap-4"><div class="form-group"><label class="form-label">Budget Name</label> <input type="text" class="form-input" placeholder="e.g. Monthly Groceries"${attr("value", form.name)}/></div> <div class="grid-2"><div class="form-group"><label class="form-label">Amount</label> <input type="number" step="0.01" min="0" class="form-input" placeholder="0.00"${attr("value", form.amount)}/></div> <div class="form-group"><label class="form-label">Period</label> `);
          $$renderer3.select({ class: "form-input", value: form.period }, ($$renderer4) => {
            $$renderer4.option({ value: "weekly" }, ($$renderer5) => {
              $$renderer5.push(`Weekly`);
            });
            $$renderer4.option({ value: "monthly" }, ($$renderer5) => {
              $$renderer5.push(`Monthly`);
            });
            $$renderer4.option({ value: "quarterly" }, ($$renderer5) => {
              $$renderer5.push(`Quarterly`);
            });
            $$renderer4.option({ value: "yearly" }, ($$renderer5) => {
              $$renderer5.push(`Yearly`);
            });
          });
          $$renderer3.push(`</div></div> <div class="form-group"><label class="form-label">Category (optional)</label> `);
          $$renderer3.select({ class: "form-input", value: form.categoryId }, ($$renderer4) => {
            $$renderer4.option({ value: "" }, ($$renderer5) => {
              $$renderer5.push(`All spending (no category filter)`);
            });
            $$renderer4.push(`<!--[-->`);
            const each_array_1 = ensure_array_like(categories.filter((c) => c.type === "expense" || c.type === "both"));
            for (let $$index_1 = 0, $$length = each_array_1.length; $$index_1 < $$length; $$index_1++) {
              let cat = each_array_1[$$index_1];
              $$renderer4.option({ value: cat.id }, ($$renderer5) => {
                $$renderer5.push(`${escape_html(cat.name)}`);
              });
            }
            $$renderer4.push(`<!--]-->`);
          });
          $$renderer3.push(`</div> <div class="form-group"><label class="form-label">Start Date</label> <input type="date" class="form-input"${attr("value", form.startDate)}/></div> <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:0.886rem;"><input type="checkbox"${attr("checked", form.isActive, true)}/> Active</label></div>`);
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
        title: "Delete Budget",
        onclose: () => showDeleteModal = false,
        size: "sm",
        footer,
        children: ($$renderer3) => {
          $$renderer3.push(`<p>Are you sure you want to delete this budget?</p>`);
        }
      });
    }
    $$renderer2.push(`<!---->`);
  });
}
export {
  _page as default
};
