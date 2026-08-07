import { j as head, b as attr, c as ensure_array_like, e as escape_html } from "../../../../chunks/index.js";
import { a as api } from "../../../../chunks/client.js";
import { t as toasts, f as formatCurrency } from "../../../../chunks/index3.js";
import { L as LoadingSpinner } from "../../../../chunks/LoadingSpinner.js";
import { M as Modal } from "../../../../chunks/Modal.js";
import { C as ConfirmModal } from "../../../../chunks/ConfirmModal.js";
function _page($$renderer, $$props) {
  $$renderer.component(($$renderer2) => {
    let rules = [];
    let taxReport = null;
    let categoriesList = [];
    let loading = true;
    let selectedYear = (/* @__PURE__ */ new Date()).getFullYear();
    let showModal = false;
    let ruleName = "";
    let matchKeyword = "";
    let selectedCategoryId = "";
    let ruleTags = "";
    let savingRule = false;
    let deletingRuleId = null;
    let deletingRule = false;
    async function loadData() {
      loading = true;
      try {
        const [r, t, c] = await Promise.all([
          api.get("/rules"),
          api.get(`/analytics/tax-report?year=${selectedYear}`),
          api.categories.list()
        ]);
        rules = r;
        taxReport = t;
        categoriesList = c;
      } catch (err) {
        toasts.error(err instanceof Error ? err.message : "Failed to load rules & tax report");
      } finally {
        loading = false;
      }
    }
    async function confirmDeleteRule() {
      if (!deletingRuleId) return;
      deletingRule = true;
      try {
        await api.delete(`/rules/${deletingRuleId}`);
        toasts.success("Rule deleted");
        deletingRuleId = null;
        await loadData();
      } catch (err) {
        toasts.error(err instanceof Error ? err.message : "Failed to delete rule");
      } finally {
        deletingRule = false;
      }
    }
    head("knblft", $$renderer2, ($$renderer3) => {
      $$renderer3.title(($$renderer4) => {
        $$renderer4.push(`<title>Automation Rules &amp; Tax — Finance Tracker</title>`);
      });
    });
    $$renderer2.push(`<div class="page"><div class="page-header"><div><h1 class="page-title"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="text-accent"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg> Automations &amp; Tax Tools</h1> <p class="text-muted text-sm">Manage automated categorization rules and generate tax deduction summaries.</p></div> <button class="btn btn-primary"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg> Create Auto-Rule</button></div> `);
    if (loading) {
      $$renderer2.push("<!--[0-->");
      $$renderer2.push(`<div style="padding:60px;text-align:center;">`);
      LoadingSpinner($$renderer2, {});
      $$renderer2.push(`<!----></div>`);
    } else {
      $$renderer2.push("<!--[-1-->");
      $$renderer2.push(`<div class="card p-5"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;"><div style="display:flex;align-items:center;gap:10px;"><div class="stat-icon svelte-knblft" style="background:rgba(99,102,241,0.12);color:var(--color-accent);"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line></svg></div> <div><h2 class="text-lg font-semibold">Tax Deduction Summary</h2> <p class="text-muted text-xs">Aggregates tax-deductible items, healthcare, education, and business expenses.</p></div></div> `);
      $$renderer2.select(
        {
          class: "input input-sm",
          style: "width:120px;",
          value: selectedYear,
          onchange: loadData
        },
        ($$renderer3) => {
          $$renderer3.push(`<!--[-->`);
          const each_array = ensure_array_like([2026, 2025, 2024]);
          for (let $$index = 0, $$length = each_array.length; $$index < $$length; $$index++) {
            let yr = each_array[$$index];
            $$renderer3.option({ value: yr }, ($$renderer4) => {
              $$renderer4.push(`${escape_html(yr)} Tax Year`);
            });
          }
          $$renderer3.push(`<!--]-->`);
        }
      );
      $$renderer2.push(`</div> `);
      if (taxReport) {
        $$renderer2.push("<!--[0-->");
        $$renderer2.push(`<div class="grid-4 gap-4" style="margin-bottom:20px;"><div class="card card-sm bg-elevated"><div class="text-xs text-muted">Gross Annual Income</div> <div class="text-xl font-bold text-income">${escape_html(formatCurrency(taxReport.grossIncome))}</div></div> <div class="card card-sm bg-elevated"><div class="text-xs text-muted">Total Expenses</div> <div class="text-xl font-bold text-expense">${escape_html(formatCurrency(taxReport.totalExpenses))}</div></div> <div class="card card-sm bg-elevated"><div class="text-xs text-muted">Tax Deductible Expenses</div> <div class="text-xl font-bold text-accent">${escape_html(formatCurrency(taxReport.totalDeductible))}</div></div> <div class="card card-sm bg-elevated"><div class="text-xs text-muted">Est. Taxable Income</div> <div class="text-xl font-bold text-primary">${escape_html(formatCurrency(taxReport.netTaxableIncome))}</div></div></div> `);
        if (taxReport.deductibleTransactions.length > 0) {
          $$renderer2.push("<!--[0-->");
          $$renderer2.push(`<div class="table-wrapper"><table><thead><tr><th>Date</th><th>Description</th><th>Category</th><th>Tags</th><th style="text-align:right;">Deductible Amount</th></tr></thead><tbody><!--[-->`);
          const each_array_1 = ensure_array_like(taxReport.deductibleTransactions);
          for (let $$index_2 = 0, $$length = each_array_1.length; $$index_2 < $$length; $$index_2++) {
            let tx = each_array_1[$$index_2];
            $$renderer2.push(`<tr><td class="text-muted text-xs">${escape_html(tx.date)}</td><td class="font-medium text-sm">${escape_html(tx.description)}</td><td><span class="badge badge-default">${escape_html(tx.categoryName ?? "General")}</span></td><td><!--[-->`);
            const each_array_2 = ensure_array_like(tx.tags);
            for (let $$index_1 = 0, $$length2 = each_array_2.length; $$index_1 < $$length2; $$index_1++) {
              let tag = each_array_2[$$index_1];
              $$renderer2.push(`<span class="badge badge-accent text-xs" style="margin-right:4px;">${escape_html(tag)}</span>`);
            }
            $$renderer2.push(`<!--]--></td><td style="text-align:right;" class="font-semibold text-expense">${escape_html(formatCurrency(tx.amount, tx.currency))}</td></tr>`);
          }
          $$renderer2.push(`<!--]--></tbody></table></div>`);
        } else {
          $$renderer2.push("<!--[-1-->");
          $$renderer2.push(`<div class="empty-state text-sm text-muted" style="padding:24px 0;text-align:center;">No tax-deductible expenses recorded for ${escape_html(selectedYear)}. Tag transactions with <code>#tax</code> or <code>#business</code> to include them here.</div>`);
        }
        $$renderer2.push(`<!--]-->`);
      } else {
        $$renderer2.push("<!--[-1-->");
      }
      $$renderer2.push(`<!--]--></div> <div class="card p-5"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;"><div style="display:flex;align-items:center;gap:10px;"><div class="stat-icon svelte-knblft" style="background:rgba(16,185,129,0.12);color:var(--color-income);"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg></div> <div><h2 class="text-lg font-semibold">Automated Categorization Rules</h2> <p class="text-muted text-xs">Automatically assign categories and tags when new transactions match text patterns.</p></div></div></div> `);
      if (rules.length > 0) {
        $$renderer2.push("<!--[0-->");
        $$renderer2.push(`<div class="table-wrapper"><table><thead><tr><th>Rule Name</th><th>Keyword Match</th><th>Auto-Category</th><th>Auto-Tags</th><th style="width:80px;text-align:right;">Action</th></tr></thead><tbody><!--[-->`);
        const each_array_3 = ensure_array_like(rules);
        for (let $$index_4 = 0, $$length = each_array_3.length; $$index_4 < $$length; $$index_4++) {
          let rule = each_array_3[$$index_4];
          $$renderer2.push(`<tr><td class="font-semibold text-sm">${escape_html(rule.name)}</td><td><code style="background:rgba(99,102,241,0.15);padding:2px 8px;border-radius:4px;color:var(--color-accent);">"${escape_html(rule.matchKeyword)}"</code></td><td>${escape_html(rule.categoryName ?? "—")}</td><td><!--[-->`);
          const each_array_4 = ensure_array_like(rule.autoTags);
          for (let $$index_3 = 0, $$length2 = each_array_4.length; $$index_3 < $$length2; $$index_3++) {
            let tag = each_array_4[$$index_3];
            $$renderer2.push(`<span class="badge badge-default text-xs" style="margin-right:4px;">${escape_html(tag)}</span>`);
          }
          $$renderer2.push(`<!--]--></td><td style="text-align:right;"><button class="btn btn-ghost btn-icon-sm" title="Delete Rule"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg></button></td></tr>`);
        }
        $$renderer2.push(`<!--]--></tbody></table></div>`);
      } else {
        $$renderer2.push("<!--[-1-->");
        $$renderer2.push(`<div class="empty-state text-sm text-muted" style="padding:32px 0;text-align:center;">No automation rules configured yet. Create one or ask the AI Assistant (e.g. <em>"Create an auto rule for Starbucks"</em>).</div>`);
      }
      $$renderer2.push(`<!--]--></div>`);
    }
    $$renderer2.push(`<!--]--></div> `);
    Modal($$renderer2, {
      open: showModal,
      title: "Create Automation Rule",
      onclose: () => showModal = false,
      children: ($$renderer3) => {
        $$renderer3.push(`<form class="flex-col gap-4"><div><label class="label" for="ruleNameInput">Rule Name</label> <input id="ruleNameInput" class="input" placeholder="e.g. Coffee Shops"${attr("value", ruleName)} required=""/></div> <div><label class="label" for="keywordInput">Matching Keyword (in Description)</label> <input id="keywordInput" class="input" placeholder="e.g. Starbucks"${attr("value", matchKeyword)} required=""/></div> <div><label class="label" for="catSelect">Auto Assign Category</label> `);
        $$renderer3.select({ id: "catSelect", class: "input", value: selectedCategoryId }, ($$renderer4) => {
          $$renderer4.option({ value: "" }, ($$renderer5) => {
            $$renderer5.push(`None`);
          });
          $$renderer4.push(`<!--[-->`);
          const each_array_5 = ensure_array_like(categoriesList);
          for (let $$index_5 = 0, $$length = each_array_5.length; $$index_5 < $$length; $$index_5++) {
            let cat = each_array_5[$$index_5];
            $$renderer4.option({ value: cat.id }, ($$renderer5) => {
              $$renderer5.push(`${escape_html(cat.name)}`);
            });
          }
          $$renderer4.push(`<!--]-->`);
        });
        $$renderer3.push(`</div> <div><label class="label" for="tagsInput">Auto Apply Tags (comma separated)</label> <input id="tagsInput" class="input" placeholder="e.g. #Daily, #Coffee"${attr("value", ruleTags)}/></div> <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:12px;"><button type="button" class="btn btn-secondary">Cancel</button> <button type="submit" class="btn btn-primary"${attr("disabled", savingRule, true)}>${escape_html("Save Rule")}</button></div></form>`);
      }
    });
    $$renderer2.push(`<!----> `);
    ConfirmModal($$renderer2, {
      open: deletingRuleId !== null,
      title: "Delete Automation Rule",
      message: "Are you sure you want to delete this rule?",
      confirmText: "Delete Rule",
      loading: deletingRule,
      oncancel: () => deletingRuleId = null,
      onconfirm: confirmDeleteRule
    });
    $$renderer2.push(`<!---->`);
  });
}
export {
  _page as default
};
