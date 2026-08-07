import { j as head, e as escape_html, s as store_get, u as unsubscribe_stores, d as derived, b as attr, c as ensure_array_like } from "../../../../chunks/index.js";
import { f as formatCurrency, b as autoConvert, c as activeTargetCurrency, d as settings } from "../../../../chunks/index3.js";
import { M as Modal } from "../../../../chunks/Modal.js";
import { L as LoadingSpinner } from "../../../../chunks/LoadingSpinner.js";
function _page($$renderer, $$props) {
  $$renderer.component(($$renderer2) => {
    var $$store_subs;
    let bills = [];
    let categories = [];
    let showModal = false;
    let showDeleteModal = false;
    let saving = false;
    let form = {
      name: "",
      amount: "",
      currency: "USD",
      frequency: "monthly",
      nextDueDate: "",
      categoryId: "",
      notes: "",
      isActive: true,
      autoLog: false
    };
    let activeBills = derived(() => bills.filter((b) => b.isActive));
    let monthlyTotal = derived(() => activeBills().reduce(
      (s, b) => {
        const mults = {
          daily: 30,
          weekly: 4.33,
          biweekly: 2.17,
          monthly: 1,
          quarterly: 1 / 3,
          yearly: 1 / 12
        };
        return s + b.amount * (mults[b.frequency] ?? 1);
      },
      0
    ));
    head("1grjm5c", $$renderer2, ($$renderer3) => {
      $$renderer3.title(($$renderer4) => {
        $$renderer4.push(`<title>Recurring Bills — Finance Tracker</title>`);
      });
    });
    $$renderer2.push(`<div class="page"><div class="page-header"><div class="page-title"><h1>Recurring Bills</h1> <p>${escape_html(activeBills().length)} active bills • ${escape_html((store_get($$store_subs ??= {}, "$autoConvert", autoConvert), store_get($$store_subs ??= {}, "$activeTargetCurrency", activeTargetCurrency), formatCurrency(monthlyTotal(), store_get($$store_subs ??= {}, "$settingsStore", settings)?.currency)))}/month estimated</p></div> <div class="page-actions"><button class="btn btn-primary"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg> Add Bill</button></div></div> `);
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
        $$renderer3.push(`<!--]--> ${escape_html("Add Bill")}</button>`);
      };
      Modal($$renderer2, {
        open: showModal,
        title: "Add Recurring Bill",
        onclose: () => showModal = false,
        footer,
        children: ($$renderer3) => {
          $$renderer3.push(`<div class="flex-col gap-4"><div class="form-group"><label class="form-label">Bill Name</label> <input type="text" class="form-input" placeholder="e.g. Netflix, Rent, Gym"${attr("value", form.name)}/></div> <div class="grid-2 gap-4"><div class="form-group"><label class="form-label">Amount</label> <input type="number" step="0.01" min="0" class="form-input" placeholder="0.00"${attr("value", form.amount)}/></div> <div class="form-group"><label class="form-label">Currency Code / Symbol</label> <input type="text" class="form-input font-mono" placeholder="USD, MYR, RM, $"${attr("value", form.currency)}/></div></div> <div class="grid-2 gap-4"><div class="form-group"><label class="form-label">Frequency</label> `);
          $$renderer3.select({ class: "form-input", value: form.frequency }, ($$renderer4) => {
            $$renderer4.option({ value: "daily" }, ($$renderer5) => {
              $$renderer5.push(`Daily`);
            });
            $$renderer4.option({ value: "weekly" }, ($$renderer5) => {
              $$renderer5.push(`Weekly`);
            });
            $$renderer4.option({ value: "biweekly" }, ($$renderer5) => {
              $$renderer5.push(`Every 2 Weeks`);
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
          $$renderer3.push(`</div> <div class="form-group"><label class="form-label">Next Due Date</label> <input type="date" class="form-input"${attr("value", form.nextDueDate)}/></div></div> <div class="form-group"><label class="form-label">Category (optional)</label> `);
          $$renderer3.select({ class: "form-input", value: form.categoryId }, ($$renderer4) => {
            $$renderer4.option({ value: "" }, ($$renderer5) => {
              $$renderer5.push(`No category`);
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
          $$renderer3.push(`</div> <div class="form-group"><label class="form-label">Notes (optional)</label> <textarea class="form-input" rows="2">`);
          const $$body = escape_html(form.notes);
          if ($$body) {
            $$renderer3.push(`${$$body}`);
          }
          $$renderer3.push(`</textarea></div> <div style="display:flex;gap:16px;"><label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:0.886rem;"><input type="checkbox"${attr("checked", form.isActive, true)}/> Active</label> <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:0.886rem;" title="Automatically create a transaction when this bill is due"><input type="checkbox"${attr("checked", form.autoLog, true)}/> Auto-log transactions</label></div></div>`);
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
        title: "Delete Bill",
        onclose: () => showDeleteModal = false,
        size: "sm",
        footer,
        children: ($$renderer3) => {
          $$renderer3.push(`<p>Are you sure you want to delete this recurring bill?</p>`);
        }
      });
    }
    $$renderer2.push(`<!---->`);
    if ($$store_subs) unsubscribe_stores($$store_subs);
  });
}
export {
  _page as default
};
