import { j as head, e as escape_html, b as attr, c as ensure_array_like, a as attr_class, d as derived, h as attr_style, i as stringify, f as clsx } from "../../../../chunks/index.js";
import { a as api } from "../../../../chunks/client.js";
import { t as toasts, h as formatAmountWithConversion } from "../../../../chunks/index3.js";
import { M as Modal } from "../../../../chunks/Modal.js";
import { L as LoadingSpinner } from "../../../../chunks/LoadingSpinner.js";
function _page($$renderer, $$props) {
  $$renderer.component(($$renderer2) => {
    let loading = true;
    let transactions = [];
    let categories = [];
    let pagination = { page: 1, limit: 50, total: 0, totalPages: 1 };
    let search = "";
    let filterType = "";
    let filterCategory = "";
    let filterFrom = "";
    let filterTo = "";
    let minAmount = "";
    let maxAmount = "";
    let filterTag = "";
    let sortBy = "date_desc";
    let datePreset = "all";
    let showAdvancedFilters = false;
    let currentPage = 1;
    let showModal = false;
    let showDeleteModal = false;
    let form = {
      type: "expense",
      amount: "",
      currency: "USD",
      description: "",
      date: (/* @__PURE__ */ new Date()).toISOString().slice(0, 10),
      categoryId: "",
      notes: "",
      tags: ""
    };
    async function load() {
      loading = true;
      try {
        const params = { page: String(currentPage), limit: "50" };
        if (search) ;
        if (filterType) ;
        if (filterCategory) ;
        if (filterFrom) params.from = filterFrom;
        if (filterTo) params.to = filterTo;
        if (minAmount) ;
        if (maxAmount) ;
        if (filterTag) ;
        if (sortBy) params.sortBy = sortBy;
        const res = await api.transactions.list(params);
        transactions = res.data;
        pagination = res.pagination;
      } catch (err) {
        toasts.error("Failed to load transactions", err instanceof Error ? err.message : "");
      } finally {
        loading = false;
      }
    }
    function applyDatePreset(preset) {
      datePreset = preset;
      const now = /* @__PURE__ */ new Date();
      if (preset === "all") {
        filterFrom = "";
        filterTo = "";
      } else if (preset === "this_month") {
        const start = new Date(now.getFullYear(), now.getMonth(), 1);
        const end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
        filterFrom = start.toISOString().slice(0, 10);
        filterTo = end.toISOString().slice(0, 10);
      } else if (preset === "last_month") {
        const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
        const end = new Date(now.getFullYear(), now.getMonth(), 0);
        filterFrom = start.toISOString().slice(0, 10);
        filterTo = end.toISOString().slice(0, 10);
      } else if (preset === "this_year") {
        filterFrom = `${now.getFullYear()}-01-01`;
        filterTo = `${now.getFullYear()}-12-31`;
      }
      currentPage = 1;
      load();
    }
    const hasActiveFilters = derived(() => filterFrom || filterTo || minAmount || maxAmount || filterTag || sortBy !== "date_desc" || datePreset !== "all");
    head("yb5gkr", $$renderer2, ($$renderer3) => {
      $$renderer3.title(($$renderer4) => {
        $$renderer4.push(`<title>Transactions — Finance Tracker</title>`);
      });
    });
    $$renderer2.push(`<div class="page"><div class="page-header"><div class="page-title"><h1>Transactions</h1> <p>${escape_html(pagination.total)} total transactions found</p></div> <div class="page-actions"><button class="btn btn-primary"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg> Add Transaction</button></div></div> <div class="filters-bar card card-sm"><div class="input-wrapper" style="flex:2;min-width:220px;"><svg class="input-icon-left" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg> <input class="form-input has-icon-left" placeholder="Search description, notes..."${attr("value", search)}/></div> `);
    $$renderer2.select(
      {
        class: "form-input",
        style: "flex:1;min-width:130px;",
        value: filterType,
        onchange: () => {
          currentPage = 1;
          load();
        }
      },
      ($$renderer3) => {
        $$renderer3.option({ value: "" }, ($$renderer4) => {
          $$renderer4.push(`All Types`);
        });
        $$renderer3.option({ value: "income" }, ($$renderer4) => {
          $$renderer4.push(`Income`);
        });
        $$renderer3.option({ value: "expense" }, ($$renderer4) => {
          $$renderer4.push(`Expense`);
        });
      }
    );
    $$renderer2.push(` `);
    $$renderer2.select(
      {
        class: "form-input",
        style: "flex:1;min-width:150px;",
        value: filterCategory,
        onchange: () => {
          currentPage = 1;
          load();
        }
      },
      ($$renderer3) => {
        $$renderer3.option({ value: "" }, ($$renderer4) => {
          $$renderer4.push(`All Categories`);
        });
        $$renderer3.push(`<!--[-->`);
        const each_array = ensure_array_like(categories);
        for (let $$index = 0, $$length = each_array.length; $$index < $$length; $$index++) {
          let cat = each_array[$$index];
          $$renderer3.option({ value: cat.id }, ($$renderer4) => {
            $$renderer4.push(`${escape_html(cat.name)}`);
          });
        }
        $$renderer3.push(`<!--]-->`);
      }
    );
    $$renderer2.push(` `);
    $$renderer2.select(
      {
        class: "form-input",
        style: "flex:1;min-width:140px;",
        value: datePreset,
        onchange: (e) => applyDatePreset(e.target.value)
      },
      ($$renderer3) => {
        $$renderer3.option({ value: "all" }, ($$renderer4) => {
          $$renderer4.push(`All Time`);
        });
        $$renderer3.option({ value: "this_month" }, ($$renderer4) => {
          $$renderer4.push(`This Month`);
        });
        $$renderer3.option({ value: "last_month" }, ($$renderer4) => {
          $$renderer4.push(`Last Month`);
        });
        $$renderer3.option({ value: "this_year" }, ($$renderer4) => {
          $$renderer4.push(`This Year`);
        });
        $$renderer3.option({ value: "custom" }, ($$renderer4) => {
          $$renderer4.push(`Custom Date`);
        });
      }
    );
    $$renderer2.push(` `);
    $$renderer2.select(
      {
        class: "form-input",
        style: "flex:1;min-width:160px;",
        value: sortBy,
        onchange: () => {
          currentPage = 1;
          load();
        }
      },
      ($$renderer3) => {
        $$renderer3.option({ value: "date_desc" }, ($$renderer4) => {
          $$renderer4.push(`Newest First`);
        });
        $$renderer3.option({ value: "date_asc" }, ($$renderer4) => {
          $$renderer4.push(`Oldest First`);
        });
        $$renderer3.option({ value: "amount_desc" }, ($$renderer4) => {
          $$renderer4.push(`Amount (High → Low)`);
        });
        $$renderer3.option({ value: "amount_asc" }, ($$renderer4) => {
          $$renderer4.push(`Amount (Low → High)`);
        });
      }
    );
    $$renderer2.push(` <button${attr_class("btn btn-secondary", void 0, { "active": showAdvancedFilters })} title="Toggle Advanced Filters"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"></polygon></svg> Filter</button></div> `);
    {
      $$renderer2.push("<!--[-1-->");
    }
    $$renderer2.push(`<!--]--> `);
    if (hasActiveFilters()) {
      $$renderer2.push("<!--[0-->");
      $$renderer2.push(`<div class="active-filters-bar svelte-yb5gkr"><span class="text-xs text-muted font-medium">ACTIVE FILTERS:</span> `);
      {
        $$renderer2.push("<!--[-1-->");
      }
      $$renderer2.push(`<!--]--> `);
      {
        $$renderer2.push("<!--[-1-->");
      }
      $$renderer2.push(`<!--]--> `);
      {
        $$renderer2.push("<!--[-1-->");
      }
      $$renderer2.push(`<!--]--> `);
      if (filterFrom || filterTo) {
        $$renderer2.push("<!--[0-->");
        $$renderer2.push(`<span class="badge badge-default">Date: ${escape_html(filterFrom || "...")} → ${escape_html(filterTo || "...")}</span>`);
      } else {
        $$renderer2.push("<!--[-1-->");
      }
      $$renderer2.push(`<!--]--> `);
      {
        $$renderer2.push("<!--[-1-->");
      }
      $$renderer2.push(`<!--]--> `);
      {
        $$renderer2.push("<!--[-1-->");
      }
      $$renderer2.push(`<!--]--> `);
      {
        $$renderer2.push("<!--[-1-->");
      }
      $$renderer2.push(`<!--]--> `);
      {
        $$renderer2.push("<!--[-1-->");
      }
      $$renderer2.push(`<!--]--> <button type="button" class="btn btn-ghost btn-xs text-expense svelte-yb5gkr">Clear All Filters</button></div>`);
    } else {
      $$renderer2.push("<!--[-1-->");
    }
    $$renderer2.push(`<!--]--> <div class="card" style="padding:0;">`);
    if (loading) {
      $$renderer2.push("<!--[0-->");
      $$renderer2.push(`<div style="display:flex;align-items:center;justify-content:center;padding:48px;">`);
      LoadingSpinner($$renderer2, { size: 28 });
      $$renderer2.push(`<!----></div>`);
    } else if (transactions.length === 0) {
      $$renderer2.push("<!--[1-->");
      $$renderer2.push(`<div class="empty-state"><svg class="empty-state-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2" y="5" width="20" height="14" rx="2"></rect><line x1="2" y1="10" x2="22" y2="10"></line></svg> <div style="font-weight:500;">No transactions found</div> <p>Try adjusting your search criteria or clear your active filters.</p> <button type="button" class="btn btn-secondary btn-sm" style="margin-top:12px;">Reset Filters</button></div>`);
    } else {
      $$renderer2.push("<!--[-1-->");
      $$renderer2.push(`<div class="table-wrapper" style="border:none;"><table><thead><tr><th>Date</th><th>Description</th><th>Category</th><th>Type</th><th style="text-align:right;">Amount</th><th style="text-align:right;">Actions</th></tr></thead><tbody><!--[-->`);
      const each_array_1 = ensure_array_like(transactions);
      for (let $$index_2 = 0, $$length = each_array_1.length; $$index_2 < $$length; $$index_2++) {
        let tx = each_array_1[$$index_2];
        const convertedInfo = formatAmountWithConversion(tx.amount, tx.currency);
        $$renderer2.push(`<tr><td class="text-muted text-sm" style="white-space:nowrap;">${escape_html(tx.date)}</td><td><div class="truncate font-medium" style="max-width:280px;color:var(--color-text-primary);">${escape_html(tx.description)}</div> `);
        if (tx.notes) {
          $$renderer2.push("<!--[0-->");
          $$renderer2.push(`<div class="text-xs text-muted truncate" style="max-width:280px;">${escape_html(tx.notes)}</div>`);
        } else {
          $$renderer2.push("<!--[-1-->");
        }
        $$renderer2.push(`<!--]--> `);
        if (tx.tags.length > 0) {
          $$renderer2.push("<!--[0-->");
          $$renderer2.push(`<div style="display:flex;gap:4px;margin-top:4px;flex-wrap:wrap;"><!--[-->`);
          const each_array_2 = ensure_array_like(tx.tags);
          for (let $$index_1 = 0, $$length2 = each_array_2.length; $$index_1 < $$length2; $$index_1++) {
            let tag = each_array_2[$$index_1];
            $$renderer2.push(`<button type="button" class="badge badge-default" style="cursor:pointer;">${escape_html(tag)}</button>`);
          }
          $$renderer2.push(`<!--]--></div>`);
        } else {
          $$renderer2.push("<!--[-1-->");
        }
        $$renderer2.push(`<!--]--></td><td>`);
        if (tx.categoryName) {
          $$renderer2.push("<!--[0-->");
          $$renderer2.push(`<span class="badge badge-default"><span class="color-dot"${attr_style(`background:${stringify(tx.categoryColor ?? "#6366F1")};width:6px;height:6px;`)}></span> ${escape_html(tx.categoryName)}</span>`);
        } else {
          $$renderer2.push("<!--[-1-->");
          $$renderer2.push(`<span class="text-muted text-xs">—</span>`);
        }
        $$renderer2.push(`<!--]--></td><td><span${attr_class(`badge ${tx.type === "income" ? "badge-income" : "badge-expense"}`)}>${escape_html(tx.type)}</span></td><td style="text-align:right;font-weight:600;"${attr_class(clsx(tx.type === "income" ? "text-income" : ""))}><div>${escape_html(tx.type === "income" ? "+" : "-")}${escape_html(convertedInfo.formatted)}</div> `);
        if (convertedInfo.isConverted) {
          $$renderer2.push("<!--[0-->");
          $$renderer2.push(`<div class="text-xs text-muted font-normal" style="font-size:0.714rem;" title="Native logged amount">(${escape_html(tx.type === "income" ? "+" : "-")}${escape_html(convertedInfo.nativeFormatted)})</div>`);
        } else {
          $$renderer2.push("<!--[-1-->");
        }
        $$renderer2.push(`<!--]--></td><td style="text-align:right;"><div style="display:flex;justify-content:flex-end;gap:4px;"><button class="btn btn-ghost btn-icon-sm" title="Edit"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg></button> <button class="btn btn-ghost btn-icon-sm text-expense" title="Delete"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg></button></div></td></tr>`);
      }
      $$renderer2.push(`<!--]--></tbody></table></div> `);
      if (pagination.totalPages > 1) {
        $$renderer2.push("<!--[0-->");
        $$renderer2.push(`<div style="display:flex;align-items:center;justify-content:space-between;padding:16px 20px;border-top:1px solid var(--color-border);"><span class="text-sm text-muted">Page ${escape_html(pagination.page)} of ${escape_html(pagination.totalPages)} (${escape_html(pagination.total)} total)</span> <div style="display:flex;gap:8px;"><button class="btn btn-secondary btn-sm"${attr("disabled", currentPage <= 1, true)}>Previous</button> <button class="btn btn-secondary btn-sm"${attr("disabled", currentPage >= pagination.totalPages, true)}>Next</button></div></div>`);
      } else {
        $$renderer2.push("<!--[-1-->");
      }
      $$renderer2.push(`<!--]-->`);
    }
    $$renderer2.push(`<!--]--></div></div> `);
    Modal($$renderer2, {
      open: showModal,
      title: "Add Transaction",
      onclose: () => showModal = false,
      children: ($$renderer3) => {
        $$renderer3.push(`<div class="flex-col gap-4"><div class="grid-2 gap-4"><div class="form-group"><span class="form-label">Type</span> <div style="display:flex;gap:8px;"><button type="button"${attr_class("btn flex-1", void 0, {
          "btn-primary": form.type === "expense",
          "btn-secondary": form.type !== "expense"
        })}>Expense</button> <button type="button"${attr_class("btn flex-1", void 0, {
          "btn-primary": form.type === "income",
          "btn-secondary": form.type !== "income"
        })}>Income</button></div></div> <div class="grid-2 gap-4"><div class="form-group"><label class="form-label" for="tx-amount">Amount</label> <input id="tx-amount" type="number" step="0.01" class="form-input" placeholder="0.00"${attr("value", form.amount)} required=""/></div> <div class="form-group"><label class="form-label" for="tx-curr">Currency Code / Symbol</label> <input id="tx-curr" type="text" class="form-input font-mono" placeholder="e.g. USD, MYR, RM, $"${attr("value", form.currency)} required=""/></div></div></div> <div class="form-group"><label class="form-label" for="tx-desc">Description</label> <input id="tx-desc" type="text" class="form-input" placeholder="e.g. Grocery Shopping"${attr("value", form.description)} required=""/></div> <div class="grid-2 gap-4"><div class="form-group"><label class="form-label" for="tx-date">Date</label> <input id="tx-date" type="date" class="form-input"${attr("value", form.date)} required=""/></div> <div class="form-group"><label class="form-label" for="tx-cat">Category</label> `);
        $$renderer3.select({ id: "tx-cat", class: "form-input", value: form.categoryId }, ($$renderer4) => {
          $$renderer4.option({ value: "" }, ($$renderer5) => {
            $$renderer5.push(`No Category`);
          });
          $$renderer4.push(`<!--[-->`);
          const each_array_3 = ensure_array_like(categories);
          for (let $$index_3 = 0, $$length = each_array_3.length; $$index_3 < $$length; $$index_3++) {
            let cat = each_array_3[$$index_3];
            $$renderer4.option({ value: cat.id }, ($$renderer5) => {
              $$renderer5.push(`${escape_html(cat.name)}`);
            });
          }
          $$renderer4.push(`<!--]-->`);
        });
        $$renderer3.push(`</div></div> <div class="form-group"><label class="form-label" for="tx-tags">Tags (comma-separated)</label> <input id="tx-tags" type="text" class="form-input" placeholder="e.g. #groceries, essential"${attr("value", form.tags)}/></div> <div class="form-group"><label class="form-label" for="tx-notes">Notes (optional)</label> <textarea id="tx-notes" class="form-input" rows="2" placeholder="Additional details...">`);
        const $$body = escape_html(form.notes);
        if ($$body) {
          $$renderer3.push(`${$$body}`);
        }
        $$renderer3.push(`</textarea></div> <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:12px;"><button type="button" class="btn btn-secondary">Cancel</button> <button type="button" class="btn btn-primary"${attr("disabled", true, true)}>`);
        {
          $$renderer3.push("<!--[-1-->");
        }
        $$renderer3.push(`<!--]--> ${escape_html("Add Transaction")}</button></div></div>`);
      }
    });
    $$renderer2.push(`<!----> `);
    Modal($$renderer2, {
      open: showDeleteModal,
      title: "Delete Transaction",
      onclose: () => showDeleteModal = false,
      children: ($$renderer3) => {
        $$renderer3.push(`<div class="flex-col gap-4"><p>Are you sure you want to delete this transaction? This action cannot be undone.</p> <div style="display:flex;justify-content:flex-end;gap:10px;"><button type="button" class="btn btn-secondary">Cancel</button> <button type="button" class="btn btn-danger">Delete</button></div></div>`);
      }
    });
    $$renderer2.push(`<!---->`);
  });
}
export {
  _page as default
};
