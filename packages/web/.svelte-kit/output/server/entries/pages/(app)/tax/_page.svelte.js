import { j as head, e as escape_html, c as ensure_array_like } from "../../../../chunks/index.js";
import { a as api } from "../../../../chunks/client.js";
import { t as toasts, f as formatCurrency } from "../../../../chunks/index3.js";
import { S as StatCard } from "../../../../chunks/StatCard.js";
import { L as LoadingSpinner } from "../../../../chunks/LoadingSpinner.js";
function _page($$renderer, $$props) {
  $$renderer.component(($$renderer2) => {
    let selectedYear = 2026;
    let taxStandard = "irs";
    let loading = true;
    let report = null;
    async function loadReport() {
      loading = true;
      try {
        report = await api.get(`/analytics/tax-report?year=${selectedYear}`);
      } catch (err) {
        toasts.error("Failed to load tax report", err instanceof Error ? err.message : "");
      } finally {
        loading = false;
      }
    }
    head("mjan4j", $$renderer2, ($$renderer3) => {
      $$renderer3.title(($$renderer4) => {
        $$renderer4.push(`<title>Submission-Ready IRS / LHDN Tax Return — Finance Tracker</title>`);
      });
    });
    $$renderer2.push(`<div class="page print-page svelte-mjan4j"><div class="page-header no-print svelte-mjan4j"><div class="page-title"><h1>Tax Center &amp; Return Generator</h1> <p>Official submission-ready tax deduction statement for IRS (US 1040 Schedule C) and LHDN Malaysia e-Filing.</p></div> <div class="page-actions" style="display:flex;gap:12px;align-items:center;">`);
    $$renderer2.select({ class: "input", style: "width:190px;", value: taxStandard }, ($$renderer3) => {
      $$renderer3.option({ value: "irs" }, ($$renderer4) => {
        $$renderer4.push(`IRS (US 1040 Schedule C)`);
      });
      $$renderer3.option({ value: "lhdn" }, ($$renderer4) => {
        $$renderer4.push(`LHDN (Malaysia e-Filing)`);
      });
    });
    $$renderer2.push(` `);
    $$renderer2.select(
      {
        class: "input",
        style: "width:130px;",
        value: selectedYear,
        onchange: loadReport
      },
      ($$renderer3) => {
        $$renderer3.option({ value: 2026 }, ($$renderer4) => {
          $$renderer4.push(`Tax Year 2026`);
        });
        $$renderer3.option({ value: 2025 }, ($$renderer4) => {
          $$renderer4.push(`Tax Year 2025`);
        });
        $$renderer3.option({ value: 2024 }, ($$renderer4) => {
          $$renderer4.push(`Tax Year 2024`);
        });
      }
    );
    $$renderer2.push(` <button type="button" class="btn btn-primary"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 6 2 18 2 18 9"></polyline><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"></path><rect x="6" y="14" width="12" height="8"></rect></svg> Print Official Tax Return</button></div></div> `);
    if (loading) {
      $$renderer2.push("<!--[0-->");
      $$renderer2.push(`<div style="display:flex;justify-content:center;padding:64px;" class="no-print svelte-mjan4j">`);
      LoadingSpinner($$renderer2, { size: 32 });
      $$renderer2.push(`<!----></div>`);
    } else if (report) {
      $$renderer2.push("<!--[1-->");
      $$renderer2.push(`<div class="grid-4 stagger no-print svelte-mjan4j" style="margin-bottom:24px;">`);
      StatCard($$renderer2, {
        label: "Gross Annual Receipts",
        value: formatCurrency(report.grossIncome),
        accent: "var(--color-income)"
      });
      $$renderer2.push(`<!----> `);
      StatCard($$renderer2, {
        label: "Schedule C Total Expenses",
        value: formatCurrency(
          report.totalDeductible
        ),
        accent: "var(--color-accent)"
      });
      $$renderer2.push(`<!----> `);
      StatCard($$renderer2, {
        label: "Net Profit / Taxable Income",
        value: formatCurrency(
          report.netTaxableIncome
        ),
        accent: "var(--color-warning)"
      });
      $$renderer2.push(`<!----> `);
      StatCard($$renderer2, {
        label: "Deductible Line Items",
        value: String(report.deductibleItemCount),
        accent: "var(--color-text-primary)"
      });
      $$renderer2.push(`<!----></div>  <div class="official-tax-document svelte-mjan4j">`);
      {
        $$renderer2.push("<!--[0-->");
        $$renderer2.push(`<div class="irs-form-header svelte-mjan4j"><div class="irs-header-left svelte-mjan4j"><div class="form-num font-bold svelte-mjan4j">SCHEDULE C</div> <div class="form-sub">(Form 1040)</div> <div class="dept-text text-xs">Department of the Treasury<br/>Internal Revenue Service (99)</div></div> <div class="irs-header-center svelte-mjan4j"><h2 class="font-bold text-lg">Profit or Loss From Business</h2> <div class="text-xs font-serif">(Sole Proprietorship)</div> <div class="text-xs text-muted" style="margin-top:4px;">Attach to Form 1040, 1040-SR, 1040-NR, or 1041.</div></div> <div class="irs-header-right svelte-mjan4j"><div class="omb-no svelte-mjan4j">OMB No. 1545-0074</div> <div class="tax-year-banner font-bold text-xl">${escape_html(selectedYear)}</div> <div class="text-xs">Attachment Sequence No. 09</div></div></div> <div class="official-grid-box svelte-mjan4j"><div class="box-cell cell-span-2 svelte-mjan4j"><span class="cell-label svelte-mjan4j">Name of proprietor</span> <span class="cell-value font-bold svelte-mjan4j">${escape_html(report.taxpayer.name)}</span></div> <div class="box-cell svelte-mjan4j"><span class="cell-label svelte-mjan4j">Social Security Number (SSN) / EIN</span> <span class="cell-value font-mono svelte-mjan4j">${escape_html(report.taxpayer.ssn_tin)}</span></div> <div class="box-cell cell-span-2 svelte-mjan4j"><span class="cell-label svelte-mjan4j">A Principal business or profession</span> <span class="cell-value svelte-mjan4j">${escape_html(report.taxpayer.businessName)}</span></div> <div class="box-cell svelte-mjan4j"><span class="cell-label svelte-mjan4j">C Business name</span> <span class="cell-value svelte-mjan4j">${escape_html(report.taxpayer.businessName)}</span></div> <div class="box-cell svelte-mjan4j"><span class="cell-label svelte-mjan4j">F Accounting method</span> <span class="cell-value svelte-mjan4j">☒ (1) Cash  ☐ (2) Accrual</span></div></div> <div class="part-banner font-bold svelte-mjan4j">Part I — Income</div> <div class="form-table svelte-mjan4j"><div class="table-row svelte-mjan4j"><div class="line-num font-bold svelte-mjan4j">1</div> <div class="line-desc svelte-mjan4j">Gross receipts or sales. Caution: See instructions if this is a statutory employee...</div> <div class="line-amount font-bold svelte-mjan4j">${escape_html(formatCurrency(report.irsScheduleC.grossReceipts))}</div></div> <div class="table-row svelte-mjan4j"><div class="line-num font-bold svelte-mjan4j">3</div> <div class="line-desc svelte-mjan4j">Subtract line 2 from line 1 (Gross profit)</div> <div class="line-amount font-bold svelte-mjan4j">${escape_html(formatCurrency(report.irsScheduleC.grossReceipts))}</div></div> <div class="table-row total-row svelte-mjan4j"><div class="line-num font-bold svelte-mjan4j">7</div> <div class="line-desc font-bold svelte-mjan4j">Gross income. Add lines 3 and 6</div> <div class="line-amount font-bold text-income svelte-mjan4j">${escape_html(formatCurrency(report.irsScheduleC.grossReceipts))}</div></div></div> <div class="part-banner font-bold svelte-mjan4j">Part II — Expenses. Enter expenses for business use of your home only on line 30.</div> <div class="form-table svelte-mjan4j"><!--[-->`);
        const each_array = ensure_array_like(Object.entries(report.irsScheduleC.categories));
        for (let $$index = 0, $$length = each_array.length; $$index < $$length; $$index++) {
          let [lineItem, amount] = each_array[$$index];
          $$renderer2.push(`<div class="table-row svelte-mjan4j"><div class="line-num svelte-mjan4j">✓</div> <div class="line-desc font-medium svelte-mjan4j">${escape_html(lineItem)}</div> <div class="line-amount svelte-mjan4j">${escape_html(formatCurrency(amount))}</div></div>`);
        }
        $$renderer2.push(`<!--]--> <div class="table-row total-row svelte-mjan4j"><div class="line-num font-bold svelte-mjan4j">28</div> <div class="line-desc font-bold svelte-mjan4j">Total expenses for business use. Add lines 8 through 27b</div> <div class="line-amount font-bold text-expense svelte-mjan4j">${escape_html(formatCurrency(report.irsScheduleC.totalDeductions))}</div></div> <div class="table-row total-row highlights svelte-mjan4j"><div class="line-num font-bold svelte-mjan4j">31</div> <div class="line-desc font-bold svelte-mjan4j">Net profit or (loss). Subtract line 28 from line 7 (Form 1040 Schedule 1 Line 3)</div> <div class="line-amount font-bold text-lg text-income svelte-mjan4j">${escape_html(formatCurrency(report.irsScheduleC.netProfitLoss))}</div></div></div>`);
      }
      $$renderer2.push(`<!--]--> <div class="part-banner font-bold svelte-mjan4j" style="margin-top:24px;">${escape_html(
        "Schedule C Itemized Receipt & Deduction Ledger (Audit Trail)"
      )}</div> <div class="table-wrapper" style="border:1px solid #000;border-radius:0;"><table class="official-ledger-table svelte-mjan4j"><thead><tr><th style="width:100px;" class="svelte-mjan4j">Date</th><th class="svelte-mjan4j">Description / Merchant</th><th class="svelte-mjan4j">Category</th><th class="svelte-mjan4j">${escape_html("IRS Form Line")}</th><th style="text-align:right;width:120px;" class="svelte-mjan4j">Amount</th></tr></thead><tbody><!--[-->`);
      const each_array_2 = ensure_array_like(report.deductibleTransactions);
      for (let $$index_2 = 0, $$length = each_array_2.length; $$index_2 < $$length; $$index_2++) {
        let tx = each_array_2[$$index_2];
        $$renderer2.push(`<tr><td style="white-space:nowrap;font-family:monospace;" class="svelte-mjan4j">${escape_html(tx.date)}</td><td class="font-medium svelte-mjan4j">${escape_html(tx.description)}</td><td class="svelte-mjan4j">${escape_html(tx.categoryName ?? "General")}</td><td style="font-weight:500;" class="svelte-mjan4j">${escape_html(tx.irsCategory)}</td><td style="text-align:right;font-weight:600;" class="svelte-mjan4j">${escape_html(formatCurrency(tx.amount, tx.currency))}</td></tr>`);
      }
      $$renderer2.push(`<!--]--></tbody></table></div> <div class="official-signature-block svelte-mjan4j"><div class="declaration-text svelte-mjan4j">`);
      {
        $$renderer2.push("<!--[0-->");
        $$renderer2.push(`<strong>TAX DECLARATION &amp; LEGAL AFFIRMATION:</strong> Under penalties of perjury, I declare that I have examined this return and accompanying schedules and statements, and to the best of my knowledge and belief, they are true, correct, and complete. Declaration of preparer (other than taxpayer) is based on all information of which preparer has any knowledge.`);
      }
      $$renderer2.push(`<!--]--></div> <div class="signature-lines-grid svelte-mjan4j"><div class="sig-box svelte-mjan4j"><div class="sig-line svelte-mjan4j"></div> <div class="sig-label svelte-mjan4j">Taxpayer Signature (Tandatangan Pembayar Cukai)</div></div> <div class="sig-box svelte-mjan4j"><div class="sig-line svelte-mjan4j"></div> <div class="sig-label svelte-mjan4j">Date (Tarikh)</div></div> <div class="sig-box svelte-mjan4j"><div class="sig-line svelte-mjan4j"></div> <div class="sig-label svelte-mjan4j">Paid Preparer / CPA Signature &amp; PTIN</div></div></div></div></div>`);
    } else {
      $$renderer2.push("<!--[-1-->");
    }
    $$renderer2.push(`<!--]--></div>`);
  });
}
export {
  _page as default
};
