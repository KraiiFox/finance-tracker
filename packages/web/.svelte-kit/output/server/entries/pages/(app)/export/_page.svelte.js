import { j as head, b as attr, c as ensure_array_like, a as attr_class, i as stringify, e as escape_html } from "../../../../chunks/index.js";
import "../../../../chunks/index3.js";
/* empty css                                                              */
function _page($$renderer, $$props) {
  $$renderer.component(($$renderer2) => {
    let fromDate = "";
    let toDate = "";
    let exportingCsv = false;
    let exportingJson = false;
    head("zcbzoe", $$renderer2, ($$renderer3) => {
      $$renderer3.title(($$renderer4) => {
        $$renderer4.push(`<title>Export — Finance Tracker</title>`);
      });
    });
    $$renderer2.push(`<div class="page"><div class="page-header"><div class="page-title"><h1>Export Data</h1> <p>Download your financial data in various formats</p></div></div> <div class="card" style="max-width:600px;"><h3 style="margin-bottom:20px;">Export Transactions</h3> <div class="grid-2" style="margin-bottom:24px;"><div class="form-group"><label class="form-label">From Date (optional)</label> <input type="date" class="form-input"${attr("value", fromDate)}/></div> <div class="form-group"><label class="form-label">To Date (optional)</label> <input type="date" class="form-input"${attr("value", toDate)}/></div></div> <div style="display:flex;flex-direction:column;gap:12px;"><div class="export-option svelte-zcbzoe"><div class="export-info svelte-zcbzoe"><div class="export-icon svelte-zcbzoe" style="background:var(--color-income-subtle);color:var(--color-income);"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line><polyline points="10 9 9 9 8 9"></polyline></svg></div> <div><div style="font-weight:600;">CSV Export</div> <div class="text-muted text-sm">Spreadsheet-compatible format. Works with Excel, Google Sheets.</div></div></div> <button class="btn btn-secondary"${attr("disabled", exportingCsv, true)}>`);
    {
      $$renderer2.push("<!--[-1-->");
      $$renderer2.push(`<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>`);
    }
    $$renderer2.push(`<!--]--> Export CSV</button></div> <div class="export-option svelte-zcbzoe"><div class="export-info svelte-zcbzoe"><div class="export-icon svelte-zcbzoe" style="background:var(--color-info-subtle);color:var(--color-info);"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="16 18 22 12 16 6"></polyline><polyline points="8 6 2 12 8 18"></polyline></svg></div> <div><div style="font-weight:600;">JSON Export</div> <div class="text-muted text-sm">Machine-readable format. Ideal for IFTTT and automations.</div></div></div> <button class="btn btn-secondary"${attr("disabled", exportingJson, true)}>`);
    {
      $$renderer2.push("<!--[-1-->");
      $$renderer2.push(`<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>`);
    }
    $$renderer2.push(`<!--]--> Export JSON</button></div></div></div> <div class="card" style="max-width:600px;"><h3 style="margin-bottom:12px;">REST API Integration</h3> <p class="text-sm" style="margin-bottom:16px;">Use the REST API for IFTTT automations and integrations. Create API keys in <a href="/settings" style="color:var(--color-accent);">Settings</a>.</p> <div class="api-endpoints svelte-zcbzoe"><!--[-->`);
    const each_array = ensure_array_like([
      {
        method: "GET",
        path: "/api/transactions",
        desc: "List transactions"
      },
      {
        method: "POST",
        path: "/api/transactions",
        desc: "Create transaction"
      },
      {
        method: "GET",
        path: "/api/analytics/summary",
        desc: "Get financial summary"
      },
      {
        method: "GET",
        path: "/api/export/json",
        desc: "Export as JSON"
      },
      {
        method: "GET",
        path: "/api/bills",
        desc: "List recurring bills"
      }
    ]);
    for (let $$index = 0, $$length = each_array.length; $$index < $$length; $$index++) {
      let ep = each_array[$$index];
      $$renderer2.push(`<div class="endpoint-row svelte-zcbzoe"><span${attr_class(`method-badge method-${stringify(ep.method.toLowerCase())}`, "svelte-zcbzoe")}>${escape_html(ep.method)}</span> <code class="font-mono text-sm" style="color:var(--color-text-secondary);">${escape_html(ep.path)}</code> <span class="text-muted text-sm">${escape_html(ep.desc)}</span></div>`);
    }
    $$renderer2.push(`<!--]--></div> <p class="text-xs text-muted" style="margin-top:12px;">API docs: <a href="/api/docs" target="_blank" style="color:var(--color-accent);">localhost:3001/api/docs</a></p></div></div>`);
  });
}
export {
  _page as default
};
