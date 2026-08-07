import { d as derived, c as ensure_array_like, e as escape_html, a as attr_class, f as clsx, h as attr_style, i as stringify, j as head, b as attr } from "../../../../chunks/index.js";
import { f as formatCurrency } from "../../../../chunks/index3.js";
/* empty css                                                              */
import { marked } from "marked";
function html(value) {
  var html2 = String(value ?? "");
  var open = "<!---->";
  return open + html2 + "<!---->";
}
function MarkdownRenderer($$renderer, $$props) {
  $$renderer.component(($$renderer2) => {
    let { content = "" } = $$props;
    marked.setOptions({ gfm: true, breaks: true });
    let parsedHtml = derived(() => marked.parse(content));
    $$renderer2.push(`<div class="markdown-body svelte-14fnod5">${html(parsedHtml())}</div>`);
  });
}
function AIToolWidget($$renderer, $$props) {
  $$renderer.component(($$renderer2) => {
    let { toolCalls = [] } = $$props;
    let expandedIndex = null;
    $$renderer2.push(`<div class="ai-tool-widgets flex-col gap-3 svelte-1y36mor"><!--[-->`);
    const each_array = ensure_array_like(toolCalls);
    for (let i = 0, $$length = each_array.length; i < $$length; i++) {
      let call = each_array[i];
      $$renderer2.push(`<div class="tool-card animate-fade-in svelte-1y36mor"><div class="tool-header svelte-1y36mor" role="button" tabindex="0"><div class="tool-header-left svelte-1y36mor"><div class="tool-icon svelte-1y36mor">⚡</div> <span class="tool-name svelte-1y36mor">${escape_html(call.name)}</span> <span class="badge badge-default text-xs">${escape_html(Array.isArray(call.result) ? `${call.result.length} items` : "Executed")}</span></div> <div${attr_class("tool-toggle-icon svelte-1y36mor", void 0, { "expanded": expandedIndex === i })}><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg></div></div> `);
      if (expandedIndex === i) {
        $$renderer2.push("<!--[0-->");
        $$renderer2.push(`<div class="tool-details animate-fade-in svelte-1y36mor"><div class="text-xs text-muted font-mono" style="margin-bottom:6px;">Parameters: ${escape_html(JSON.stringify(call.args))}</div> <pre class="tool-json svelte-1y36mor">${escape_html(JSON.stringify(call.result, null, 2))}</pre></div>`);
      } else {
        $$renderer2.push("<!--[-1-->");
      }
      $$renderer2.push(`<!--]-->  `);
      if (call.name === "search_transactions" && Array.isArray(call.result) && call.result.length > 0) {
        $$renderer2.push("<!--[0-->");
        $$renderer2.push(`<div class="rich-widget card card-sm svelte-1y36mor"><div class="widget-title svelte-1y36mor"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg> Matched Transactions (${escape_html(call.result.length)})</div> <div class="table-wrapper" style="border:none;"><table><thead><tr><th>Date</th><th>Description</th><th>Category</th><th style="text-align:right;">Amount</th></tr></thead><tbody><!--[-->`);
        const each_array_1 = ensure_array_like(call.result.slice(0, 10));
        for (let $$index = 0, $$length2 = each_array_1.length; $$index < $$length2; $$index++) {
          let tx = each_array_1[$$index];
          $$renderer2.push(`<tr><td class="text-muted text-xs" style="white-space:nowrap;">${escape_html(tx.date)}</td><td class="font-medium text-sm">${escape_html(tx.description)}</td><td>`);
          if (tx.categoryName) {
            $$renderer2.push("<!--[0-->");
            $$renderer2.push(`<span class="badge badge-default">${escape_html(tx.categoryName)}</span>`);
          } else {
            $$renderer2.push("<!--[-1-->");
            $$renderer2.push(`<span class="text-muted text-xs">—</span>`);
          }
          $$renderer2.push(`<!--]--></td><td style="text-align:right;"><span${attr_class(clsx(tx.type === "income" ? "amount-income" : "amount-expense"))}>${escape_html(tx.type === "income" ? "+" : "-")}${escape_html(formatCurrency(tx.amount, tx.currency))}</span></td></tr>`);
        }
        $$renderer2.push(`<!--]--></tbody></table></div></div>`);
      } else {
        $$renderer2.push("<!--[-1-->");
      }
      $$renderer2.push(`<!--]--> `);
      if (call.name === "get_spending_by_category" && call.result?.categories && Array.isArray(call.result.categories)) {
        $$renderer2.push("<!--[0-->");
        $$renderer2.push(`<div class="rich-widget card card-sm svelte-1y36mor"><div class="widget-title svelte-1y36mor"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21.21 15.89A10 10 0 1 1 8 2.83"></path><path d="M22 12A10 10 0 0 0 12 2v10z"></path></svg> Category Spending (${escape_html(call.result.period)}) — Total ${escape_html(formatCurrency(call.result.grandTotal))}</div> <div class="cat-bars flex-col gap-2 svelte-1y36mor"><!--[-->`);
        const each_array_2 = ensure_array_like(call.result.categories);
        for (let $$index_1 = 0, $$length2 = each_array_2.length; $$index_1 < $$length2; $$index_1++) {
          let cat = each_array_2[$$index_1];
          $$renderer2.push(`<div><div style="display:flex;justify-content:space-between;font-size:0.836rem;margin-bottom:4px;"><span class="font-semibold">${escape_html(cat.categoryName ?? "Other")}</span> <span>${escape_html(formatCurrency(cat.total))} (${escape_html(cat.percentage)}%)</span></div> <div class="progress-bar"><div class="progress-fill"${attr_style(`width:${stringify(cat.percentage)}%;background:var(--color-accent);`)}></div></div></div>`);
        }
        $$renderer2.push(`<!--]--></div></div>`);
      } else {
        $$renderer2.push("<!--[-1-->");
      }
      $$renderer2.push(`<!--]--> `);
      if (call.name === "get_budget_analysis" && Array.isArray(call.result) && call.result.length > 0) {
        $$renderer2.push("<!--[0-->");
        $$renderer2.push(`<div class="rich-widget card card-sm svelte-1y36mor"><div class="widget-title svelte-1y36mor"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="5" width="20" height="14" rx="2"></rect><line x1="2" y1="10" x2="22" y2="10"></line></svg> Budget Overview</div> <div class="grid-2 gap-3"><!--[-->`);
        const each_array_3 = ensure_array_like(call.result);
        for (let $$index_2 = 0, $$length2 = each_array_3.length; $$index_2 < $$length2; $$index_2++) {
          let b = each_array_3[$$index_2];
          $$renderer2.push(`<div class="budget-mini-card svelte-1y36mor"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;"><span class="font-semibold text-sm">${escape_html(b.name)}</span> <span class="text-xs text-muted">${escape_html(b.percentage)}%</span></div> <div class="progress-bar"><div class="progress-fill"${attr_style(`width:${stringify(Math.min(b.percentage, 100))}%;background:${b.percentage < 75 ? "var(--color-income)" : b.percentage < 90 ? "var(--color-warning)" : "var(--color-expense)"};`)}></div></div> <div style="display:flex;justify-content:space-between;font-size:0.75rem;margin-top:4px;" class="text-muted"><span>${escape_html(formatCurrency(b.spent))} spent</span> <span>${escape_html(formatCurrency(b.amount))} target</span></div></div>`);
        }
        $$renderer2.push(`<!--]--></div></div>`);
      } else {
        $$renderer2.push("<!--[-1-->");
      }
      $$renderer2.push(`<!--]--> `);
      if (call.name === "generate_tax_report" && call.result?.grossIncome !== void 0) {
        $$renderer2.push("<!--[0-->");
        $$renderer2.push(`<div class="rich-widget card card-sm svelte-1y36mor"><div class="widget-title svelte-1y36mor"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line></svg> Tax Summary Report (${escape_html(call.result.year)})</div> <div class="grid-3 gap-2 text-center" style="margin-top:6px;"><div class="budget-mini-card svelte-1y36mor"><div class="text-xs text-muted">Gross Income</div> <div class="font-bold text-income">${escape_html(formatCurrency(call.result.grossIncome))}</div></div> <div class="budget-mini-card svelte-1y36mor"><div class="text-xs text-muted">Total Expenses</div> <div class="font-bold text-expense">${escape_html(formatCurrency(call.result.totalExpenses))}</div></div> <div class="budget-mini-card svelte-1y36mor"><div class="text-xs text-muted">Tax Deductibles</div> <div class="font-bold text-accent">${escape_html(formatCurrency(call.result.totalDeductible))} (${escape_html(call.result.deductibleItemCount)} items)</div></div></div></div>`);
      } else {
        $$renderer2.push("<!--[-1-->");
      }
      $$renderer2.push(`<!--]--> `);
      if (call.result?.success) {
        $$renderer2.push("<!--[0-->");
        $$renderer2.push(`<div class="rich-widget action-banner svelte-1y36mor"><div class="action-icon svelte-1y36mor">✓</div> <div class="action-message svelte-1y36mor">${escape_html(call.result.message)}</div></div>`);
      } else {
        $$renderer2.push("<!--[-1-->");
      }
      $$renderer2.push(`<!--]--></div>`);
    }
    $$renderer2.push(`<!--]--></div>`);
  });
}
function _page($$renderer, $$props) {
  $$renderer.component(($$renderer2) => {
    let messages = [];
    let inputMessage = "";
    let sending = false;
    head("puq4qy", $$renderer2, ($$renderer3) => {
      $$renderer3.title(($$renderer4) => {
        $$renderer4.push(`<title>AI Assistant — Finance Tracker</title>`);
      });
    });
    $$renderer2.push(`<div class="ai-layout svelte-puq4qy"><div class="ai-sidebar svelte-puq4qy"><div class="ai-sidebar-header svelte-puq4qy"><h2 style="font-size:0.929rem;" class="svelte-puq4qy">Conversations</h2> <button class="btn btn-ghost btn-icon-sm svelte-puq4qy" title="New conversation"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="svelte-puq4qy"><line x1="12" y1="5" x2="12" y2="19" class="svelte-puq4qy"></line><line x1="5" y1="12" x2="19" y2="12" class="svelte-puq4qy"></line></svg></button></div> `);
    {
      $$renderer2.push("<!--[0-->");
      $$renderer2.push(`<div style="padding:16px;display:flex;flex-direction:column;gap:8px;" class="svelte-puq4qy"><!--[-->`);
      const each_array = ensure_array_like([1, 2, 3]);
      for (let $$index = 0, $$length = each_array.length; $$index < $$length; $$index++) {
        each_array[$$index];
        $$renderer2.push(`<div class="skeleton svelte-puq4qy" style="height:40px;border-radius:8px;"></div>`);
      }
      $$renderer2.push(`<!--]--></div>`);
    }
    $$renderer2.push(`<!--]--></div> <div class="ai-chat svelte-puq4qy"><div class="chat-header svelte-puq4qy"><div class="svelte-puq4qy"><h1 class="svelte-puq4qy">AI Financial Assistant</h1> <p class="text-muted text-sm svelte-puq4qy">Ask about your spending, budgets, and financial health</p></div> `);
    if (messages.length > 0) {
      $$renderer2.push("<!--[0-->");
      $$renderer2.push(`<button class="btn btn-secondary btn-sm svelte-puq4qy">New Chat</button>`);
    } else {
      $$renderer2.push("<!--[-1-->");
    }
    $$renderer2.push(`<!--]--></div> `);
    {
      $$renderer2.push("<!--[-1-->");
    }
    $$renderer2.push(`<!--]--> <div class="messages svelte-puq4qy">`);
    if (messages.length === 0 && true) {
      $$renderer2.push("<!--[0-->");
      $$renderer2.push(`<div class="welcome-screen svelte-puq4qy"><div class="welcome-icon svelte-puq4qy"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" class="svelte-puq4qy"><path d="M9.5 2A2.5 2.5 0 0 1 12 4.5v15a2.5 2.5 0 0 1-4.96.44 2.5 2.5 0 0 1-2.96-3.08 3 3 0 0 1-.34-5.58 2.5 2.5 0 0 1 1.32-4.24 2.5 2.5 0 0 1 1.44-4.04A2.5 2.5 0 0 1 9.5 2Z" class="svelte-puq4qy"></path><path d="M14.5 2A2.5 2.5 0 0 0 12 4.5v15a2.5 2.5 0 0 0 4.96.44 2.5 2.5 0 0 0 2.96-3.08 3 3 0 0 0 .34-5.58 2.5 2.5 0 0 0-1.32-4.24 2.5 2.5 0 0 0-1.44-4.04A2.5 2.5 0 0 0 14.5 2Z" class="svelte-puq4qy"></path></svg></div> <h2 style="font-size:1.143rem;" class="svelte-puq4qy">How can I help you today?</h2> <p class="text-muted text-sm svelte-puq4qy" style="max-width:400px;text-align:center;">I have access to your transaction history, budgets, and financial data. Ask me anything.</p> <div class="suggestions svelte-puq4qy"><!--[-->`);
      const each_array_2 = ensure_array_like([
        "How much did I spend this month?",
        "What is my biggest expense category?",
        "Am I on track with my savings goals?",
        "Which bills are coming up this week?"
      ]);
      for (let $$index_2 = 0, $$length = each_array_2.length; $$index_2 < $$length; $$index_2++) {
        let suggestion = each_array_2[$$index_2];
        $$renderer2.push(`<button class="suggestion-btn svelte-puq4qy">${escape_html(suggestion)}</button>`);
      }
      $$renderer2.push(`<!--]--></div></div>`);
    } else {
      $$renderer2.push("<!--[-1-->");
      $$renderer2.push(`<!--[-->`);
      const each_array_3 = ensure_array_like(messages);
      for (let i = 0, $$length = each_array_3.length; i < $$length; i++) {
        let msg = each_array_3[i];
        $$renderer2.push(`<div${attr_class(`message ${stringify(msg.role)}`, "svelte-puq4qy", { "animate-fade-in": i === messages.length - 1 })}><div class="message-avatar svelte-puq4qy">`);
        if (msg.role === "user") {
          $$renderer2.push("<!--[0-->");
          $$renderer2.push(`<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="svelte-puq4qy"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" class="svelte-puq4qy"></path><circle cx="12" cy="7" r="4" class="svelte-puq4qy"></circle></svg>`);
        } else {
          $$renderer2.push("<!--[-1-->");
          $$renderer2.push(`<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" class="svelte-puq4qy"><path d="M9.5 2A2.5 2.5 0 0 1 12 4.5v15a2.5 2.5 0 0 1-4.96.44 2.5 2.5 0 0 1-2.96-3.08 3 3 0 0 1-.34-5.58 2.5 2.5 0 0 1 1.32-4.24 2.5 2.5 0 0 1 1.44-4.04A2.5 2.5 0 0 1 9.5 2Z" class="svelte-puq4qy"></path></svg>`);
        }
        $$renderer2.push(`<!--]--></div> <div class="message-content svelte-puq4qy">`);
        if (msg.toolCalls) {
          $$renderer2.push("<!--[0-->");
          AIToolWidget($$renderer2, { toolCalls: msg.toolCalls });
        } else {
          $$renderer2.push("<!--[-1-->");
        }
        $$renderer2.push(`<!--]--> <div class="message-bubble svelte-puq4qy">`);
        if (msg.role === "user") {
          $$renderer2.push("<!--[0-->");
          $$renderer2.push(`<p style="margin:0;" class="svelte-puq4qy">${escape_html(msg.content)}</p>`);
        } else {
          $$renderer2.push("<!--[-1-->");
          MarkdownRenderer($$renderer2, { content: msg.content });
        }
        $$renderer2.push(`<!--]--></div></div></div>`);
      }
      $$renderer2.push(`<!--]--> `);
      {
        $$renderer2.push("<!--[-1-->");
      }
      $$renderer2.push(`<!--]-->`);
    }
    $$renderer2.push(`<!--]--></div> <div class="chat-input-area svelte-puq4qy"><textarea class="chat-input svelte-puq4qy" placeholder="Ask about your finances..." rows="1"${attr("disabled", sending, true)}>`);
    const $$body = escape_html(inputMessage);
    if ($$body) {
      $$renderer2.push(`${$$body}`);
    }
    $$renderer2.push(`</textarea> <button class="btn btn-primary btn-icon svelte-puq4qy"${attr("disabled", !inputMessage.trim(), true)}>`);
    {
      $$renderer2.push("<!--[-1-->");
      $$renderer2.push(`<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="svelte-puq4qy"><line x1="22" y1="2" x2="11" y2="13" class="svelte-puq4qy"></line><polygon points="22 2 15 22 11 13 2 9 22 2" class="svelte-puq4qy"></polygon></svg>`);
    }
    $$renderer2.push(`<!--]--></button></div></div></div>`);
  });
}
export {
  _page as default
};
