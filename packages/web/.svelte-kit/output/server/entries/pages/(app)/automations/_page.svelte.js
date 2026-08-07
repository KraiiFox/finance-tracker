import { j as head, b as attr, c as ensure_array_like, e as escape_html } from "../../../../chunks/index.js";
import { a as api } from "../../../../chunks/client.js";
import { t as toasts } from "../../../../chunks/index3.js";
import { L as LoadingSpinner } from "../../../../chunks/LoadingSpinner.js";
import { M as Modal } from "../../../../chunks/Modal.js";
import { C as ConfirmModal } from "../../../../chunks/ConfirmModal.js";
function _page($$renderer, $$props) {
  $$renderer.component(($$renderer2) => {
    let rules = [];
    let categoriesList = [];
    let loading = true;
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
        const [r, c] = await Promise.all([api.get("/rules"), api.categories.list()]);
        rules = r;
        categoriesList = c;
      } catch (err) {
        toasts.error(err instanceof Error ? err.message : "Failed to load rules");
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
    head("19omgnu", $$renderer2, ($$renderer3) => {
      $$renderer3.title(($$renderer4) => {
        $$renderer4.push(`<title>Automations &amp; Rules — Finance Tracker</title>`);
      });
    });
    $$renderer2.push(`<div class="page"><div class="page-header"><div><h1 class="page-title"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="text-accent"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg> Automations &amp; Rules</h1> <p class="text-muted text-sm">Automatically assign categories and tags when new transactions match keyword patterns.</p></div> <button class="btn btn-primary"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg> Create Auto-Rule</button></div> `);
    if (loading) {
      $$renderer2.push("<!--[0-->");
      $$renderer2.push(`<div style="padding:60px;text-align:center;">`);
      LoadingSpinner($$renderer2, {});
      $$renderer2.push(`<!----></div>`);
    } else {
      $$renderer2.push("<!--[-1-->");
      $$renderer2.push(`<div class="card p-5">`);
      if (rules.length > 0) {
        $$renderer2.push("<!--[0-->");
        $$renderer2.push(`<div class="table-wrapper"><table><thead><tr><th>Rule Name</th><th>Keyword Match</th><th>Auto Category</th><th>Auto Tags</th><th style="width:80px;text-align:right;">Action</th></tr></thead><tbody><!--[-->`);
        const each_array = ensure_array_like(rules);
        for (let $$index_1 = 0, $$length = each_array.length; $$index_1 < $$length; $$index_1++) {
          let rule = each_array[$$index_1];
          $$renderer2.push(`<tr><td class="font-semibold text-sm">${escape_html(rule.name)}</td><td><code style="background:rgba(99,102,241,0.15);padding:2px 8px;border-radius:4px;color:var(--color-accent);">"${escape_html(rule.matchKeyword)}"</code></td><td>${escape_html(rule.categoryName ?? "—")}</td><td><!--[-->`);
          const each_array_1 = ensure_array_like(rule.autoTags);
          for (let $$index = 0, $$length2 = each_array_1.length; $$index < $$length2; $$index++) {
            let tag = each_array_1[$$index];
            $$renderer2.push(`<span class="badge badge-default text-xs" style="margin-right:4px;">${escape_html(tag)}</span>`);
          }
          $$renderer2.push(`<!--]--></td><td style="text-align:right;"><button class="btn btn-ghost btn-icon-sm" title="Delete Rule"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg></button></td></tr>`);
        }
        $$renderer2.push(`<!--]--></tbody></table></div>`);
      } else {
        $$renderer2.push("<!--[-1-->");
        $$renderer2.push(`<div class="empty-state text-sm text-muted" style="padding:48px 0;text-align:center;">No automation rules configured yet. Click <strong>Create Auto-Rule</strong> above or ask the AI Assistant (e.g. <em>"Create an auto rule for Starbucks"</em>).</div>`);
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
          const each_array_2 = ensure_array_like(categoriesList);
          for (let $$index_2 = 0, $$length = each_array_2.length; $$index_2 < $$length; $$index_2++) {
            let cat = each_array_2[$$index_2];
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
      message: "Are you sure you want to delete this automation rule?",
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
