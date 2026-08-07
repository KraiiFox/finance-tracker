import { j as head, c as ensure_array_like, a as attr_class, s as store_get, e as escape_html, u as unsubscribe_stores } from "../../../../chunks/index.js";
import { e as selectedPeriod } from "../../../../chunks/index3.js";
import { S as StatCard } from "../../../../chunks/StatCard.js";
/* empty css                                                              */
import "d3-sankey";
function _page($$renderer, $$props) {
  $$renderer.component(($$renderer2) => {
    var $$store_subs;
    let loading = true;
    const periodLabels = {
      weekly: "This Week",
      monthly: "This Month",
      quarterly: "This Quarter",
      yearly: "This Year"
    };
    head("1tyszyy", $$renderer2, ($$renderer3) => {
      $$renderer3.title(($$renderer4) => {
        $$renderer4.push(`<title>Dashboard — Finance Tracker</title>`);
      });
    });
    $$renderer2.push(`<div class="page"><div class="page-header"><div class="page-title"><h1>Dashboard</h1> <p>Your financial overview at a glance</p></div> <div class="page-actions"><div class="tabs"><!--[-->`);
    const each_array = ensure_array_like(["weekly", "monthly", "quarterly", "yearly"]);
    for (let $$index = 0, $$length = each_array.length; $$index < $$length; $$index++) {
      let period = each_array[$$index];
      $$renderer2.push(`<button${attr_class("tab", void 0, {
        "active": store_get($$store_subs ??= {}, "$selectedPeriod", selectedPeriod) === period
      })}>${escape_html(periodLabels[period])}</button>`);
    }
    $$renderer2.push(`<!--]--></div></div></div> <div class="grid-4 stagger">`);
    StatCard($$renderer2, {
      label: "Total Income",
      value: "$0.00",
      accent: "var(--color-income)",
      loading
    });
    $$renderer2.push(`<!----> `);
    StatCard($$renderer2, {
      label: "Total Expenses",
      value: "$0.00",
      accent: "var(--color-expense)",
      loading
    });
    $$renderer2.push(`<!----> `);
    StatCard($$renderer2, {
      label: "Net Savings",
      value: "$0.00",
      accent: "var(--color-accent)",
      loading
    });
    $$renderer2.push(`<!----> `);
    StatCard($$renderer2, {
      label: "Savings Rate",
      value: "0%",
      accent: "var(--color-warning)",
      loading
    });
    $$renderer2.push(`<!----></div> <div class="charts-row svelte-1tyszyy"><div class="card" style="flex: 2; min-height: 280px;"><div class="card-header svelte-1tyszyy"><h3>Income vs Expenses</h3> <span class="text-muted text-sm">6-month trend</span></div> <div class="chart-container svelte-1tyszyy" style="height: 220px; margin-top: 16px;">`);
    {
      $$renderer2.push("<!--[0-->");
      $$renderer2.push(`<div class="skeleton" style="width:100%;height:100%;"></div>`);
    }
    $$renderer2.push(`<!--]--></div></div> <div class="card" style="flex: 1; min-height: 280px;"><div class="card-header svelte-1tyszyy"><h3>Spending by Category</h3> <span class="text-muted text-sm">${escape_html(periodLabels[store_get($$store_subs ??= {}, "$selectedPeriod", selectedPeriod)])}</span></div> `);
    {
      $$renderer2.push("<!--[0-->");
      $$renderer2.push(`<div class="skeleton" style="width:180px;height:180px;border-radius:50%;margin: 20px auto;"></div>`);
    }
    $$renderer2.push(`<!--]--></div></div> `);
    {
      $$renderer2.push("<!--[-1-->");
    }
    $$renderer2.push(`<!--]--> <div class="bottom-row svelte-1tyszyy"><div class="card" style="flex:1;"><div class="card-header svelte-1tyszyy" style="margin-bottom:16px;"><h3>Actionable Insights</h3></div> `);
    {
      $$renderer2.push("<!--[0-->");
      $$renderer2.push(`<!--[-->`);
      const each_array_2 = ensure_array_like([1, 2, 3]);
      for (let $$index_2 = 0, $$length = each_array_2.length; $$index_2 < $$length; $$index_2++) {
        each_array_2[$$index_2];
        $$renderer2.push(`<div class="skeleton" style="height:60px;border-radius:10px;margin-bottom:8px;"></div>`);
      }
      $$renderer2.push(`<!--]-->`);
    }
    $$renderer2.push(`<!--]--></div> <div class="card" style="flex:1;"><div class="card-header svelte-1tyszyy" style="margin-bottom:16px;"><h3>Due This Week</h3> <a href="/bills" class="text-sm text-accent">View all</a></div> `);
    {
      $$renderer2.push("<!--[0-->");
      $$renderer2.push(`<!--[-->`);
      const each_array_4 = ensure_array_like([1, 2]);
      for (let $$index_4 = 0, $$length = each_array_4.length; $$index_4 < $$length; $$index_4++) {
        each_array_4[$$index_4];
        $$renderer2.push(`<div class="skeleton" style="height:52px;border-radius:10px;margin-bottom:8px;"></div>`);
      }
      $$renderer2.push(`<!--]-->`);
    }
    $$renderer2.push(`<!--]--></div></div> <div class="card"><div class="card-header svelte-1tyszyy" style="margin-bottom:16px;"><h3>Recent Transactions</h3> <a href="/transactions" class="text-sm text-accent">View all</a></div> `);
    {
      $$renderer2.push("<!--[0-->");
      $$renderer2.push(`<!--[-->`);
      const each_array_6 = ensure_array_like([1, 2, 3, 4, 5]);
      for (let $$index_6 = 0, $$length = each_array_6.length; $$index_6 < $$length; $$index_6++) {
        each_array_6[$$index_6];
        $$renderer2.push(`<div class="skeleton" style="height:44px;border-radius:8px;margin-bottom:6px;"></div>`);
      }
      $$renderer2.push(`<!--]-->`);
    }
    $$renderer2.push(`<!--]--></div></div>`);
    if ($$store_subs) unsubscribe_stores($$store_subs);
  });
}
export {
  _page as default
};
