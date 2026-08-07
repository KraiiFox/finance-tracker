import { h as attr_style, e as escape_html, a as attr_class, i as stringify } from "./index.js";
function StatCard($$renderer, $$props) {
  $$renderer.component(($$renderer2) => {
    let { label, value, change, changeLabel, accent, loading = false } = $$props;
    let animating = false;
    $$renderer2.push(`<div class="stat-card svelte-jdvkwj"${attr_style(accent ? `border-color: ${accent}20;` : "")}>`);
    if (accent) {
      $$renderer2.push("<!--[0-->");
      $$renderer2.push(`<div class="accent-line svelte-jdvkwj"${attr_style(`background: ${stringify(accent)}`)}></div>`);
    } else {
      $$renderer2.push("<!--[-1-->");
    }
    $$renderer2.push(`<!--]--> <div class="stat-label svelte-jdvkwj">${escape_html(label)}</div> `);
    if (loading) {
      $$renderer2.push("<!--[0-->");
      $$renderer2.push(`<div class="skeleton" style="height: 32px; width: 140px;"></div>`);
    } else {
      $$renderer2.push("<!--[-1-->");
      $$renderer2.push(`<div${attr_class("stat-value svelte-jdvkwj", void 0, { "animating": animating })}>${escape_html(value)}</div>`);
    }
    $$renderer2.push(`<!--]--> `);
    if (change !== void 0 && !loading) {
      $$renderer2.push("<!--[0-->");
      $$renderer2.push(`<div${attr_class("stat-change svelte-jdvkwj", void 0, { "positive": change >= 0, "negative": change < 0 })}><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">`);
      if (change >= 0) {
        $$renderer2.push("<!--[0-->");
        $$renderer2.push(`<polyline points="18 15 12 9 6 15"></polyline>`);
      } else {
        $$renderer2.push("<!--[-1-->");
        $$renderer2.push(`<polyline points="6 9 12 15 18 9"></polyline>`);
      }
      $$renderer2.push(`<!--]--></svg> ${escape_html(Math.abs(change).toFixed(1))}% ${escape_html(changeLabel ?? "vs last period")}</div>`);
    } else {
      $$renderer2.push("<!--[-1-->");
    }
    $$renderer2.push(`<!--]--></div>`);
  });
}
export {
  StatCard as S
};
