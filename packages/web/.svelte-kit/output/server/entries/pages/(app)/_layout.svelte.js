import { g as getContext, a as attr_class, s as store_get, b as attr, c as ensure_array_like, e as escape_html, u as unsubscribe_stores, d as derived } from "../../../chunks/index.js";
import "@sveltejs/kit/internal";
import "../../../chunks/exports.js";
import "../../../chunks/utils2.js";
import "@sveltejs/kit/internal/server";
import "../../../chunks/root.js";
import "../../../chunks/state.svelte.js";
import { s as sidebarOpen, a as auth } from "../../../chunks/index3.js";
import "clsx";
const getStores = () => {
  const stores$1 = getContext("__svelte__");
  return {
    /** @type {typeof page} */
    page: {
      subscribe: stores$1.page.subscribe
    },
    /** @type {typeof navigating} */
    navigating: {
      subscribe: stores$1.navigating.subscribe
    },
    /** @type {typeof updated} */
    updated: stores$1.updated
  };
};
const page = {
  subscribe(fn) {
    const store = getStores().page;
    return store.subscribe(fn);
  }
};
function NavIcon($$renderer, name) {
  if (name === "layout-dashboard") {
    $$renderer.push("<!--[0-->");
    $$renderer.push(`<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="9" rx="1"></rect><rect x="14" y="3" width="7" height="5" rx="1"></rect><rect x="14" y="12" width="7" height="9" rx="1"></rect><rect x="3" y="16" width="7" height="5" rx="1"></rect></svg>`);
  } else if (name === "arrow-left-right") {
    $$renderer.push("<!--[1-->");
    $$renderer.push(`<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M8 3 4 7l4 4"></path><path d="M4 7h16"></path><path d="m16 21 4-4-4-4"></path><path d="M20 17H4"></path></svg>`);
  } else if (name === "repeat") {
    $$renderer.push("<!--[2-->");
    $$renderer.push(`<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m17 2 4 4-4 4"></path><path d="M3 11v-1a4 4 0 0 1 4-4h14"></path><path d="m7 22-4-4 4-4"></path><path d="M21 13v1a4 4 0 0 1-4 4H3"></path></svg>`);
  } else if (name === "wallet") {
    $$renderer.push("<!--[3-->");
    $$renderer.push(`<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3v4a1 1 0 0 1-1 1H5a2 2 0 0 1-2-2V7"></path></svg>`);
  } else if (name === "tag") {
    $$renderer.push("<!--[4-->");
    $$renderer.push(`<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2H2v10l11.29 11.29a1 1 0 0 0 1.41 0l7.3-7.3a1 1 0 0 0 0-1.41L12 2z"></path><circle cx="7" cy="7" r="1.5" fill="currentColor"></circle></svg>`);
  } else if (name === "sparkles") {
    $$renderer.push("<!--[5-->");
    $$renderer.push(`<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z"></path></svg>`);
  } else if (name === "download") {
    $$renderer.push("<!--[6-->");
    $$renderer.push(`<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>`);
  } else if (name === "zap") {
    $$renderer.push("<!--[7-->");
    $$renderer.push(`<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg>`);
  } else if (name === "receipt") {
    $$renderer.push("<!--[8-->");
    $$renderer.push(`<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1-2-1Z"></path><line x1="8" y1="6" x2="16" y2="6"></line><line x1="8" y1="10" x2="16" y2="10"></line><line x1="8" y1="14" x2="12" y2="14"></line></svg>`);
  } else if (name === "settings") {
    $$renderer.push("<!--[9-->");
    $$renderer.push(`<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg>`);
  } else {
    $$renderer.push("<!--[-1-->");
  }
  $$renderer.push(`<!--]-->`);
}
function Sidebar($$renderer, $$props) {
  $$renderer.component(($$renderer2) => {
    var $$store_subs;
    const navItems = [
      {
        href: "/dashboard",
        label: "Dashboard",
        icon: "layout-dashboard"
      },
      {
        href: "/transactions",
        label: "Transactions",
        icon: "arrow-left-right"
      },
      { href: "/bills", label: "Recurring Bills", icon: "repeat" },
      { href: "/budgets", label: "Budgets", icon: "wallet" },
      { href: "/categories", label: "Categories", icon: "tag" },
      { href: "/automations", label: "Automations", icon: "zap" },
      { href: "/tax", label: "Tax Center", icon: "receipt" },
      { href: "/ai", label: "AI Assistant", icon: "sparkles" },
      { href: "/export", label: "Export", icon: "download" }
    ];
    const bottomItems = [{ href: "/settings", label: "Settings", icon: "settings" }];
    let currentPath = derived(() => store_get($$store_subs ??= {}, "$page", page).url.pathname);
    function isActive(href) {
      return currentPath() === href || href !== "/dashboard" && currentPath().startsWith(href);
    }
    $$renderer2.push(`<aside${attr_class("sidebar svelte-6dohdz", void 0, {
      "collapsed": !store_get($$store_subs ??= {}, "$sidebarOpen", sidebarOpen)
    })}><div class="sidebar-brand svelte-6dohdz"><div class="brand-icon svelte-6dohdz"></div> `);
    if (store_get($$store_subs ??= {}, "$sidebarOpen", sidebarOpen)) {
      $$renderer2.push("<!--[0-->");
      $$renderer2.push(`<span class="brand-name svelte-6dohdz">Finance Tracker</span>`);
    } else {
      $$renderer2.push("<!--[-1-->");
    }
    $$renderer2.push(`<!--]--> <button class="btn btn-ghost btn-icon collapse-btn svelte-6dohdz"${attr("title", store_get($$store_subs ??= {}, "$sidebarOpen", sidebarOpen) ? "Collapse sidebar" : "Expand sidebar")}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">`);
    if (store_get($$store_subs ??= {}, "$sidebarOpen", sidebarOpen)) {
      $$renderer2.push("<!--[0-->");
      $$renderer2.push(`<path d="M11 19l-7-7 7-7"></path><path d="M18 19l-7-7 7-7"></path>`);
    } else {
      $$renderer2.push("<!--[-1-->");
      $$renderer2.push(`<path d="M13 5l7 7-7 7"></path><path d="M6 5l7 7-7 7"></path>`);
    }
    $$renderer2.push(`<!--]--></svg></button></div> <nav class="sidebar-nav svelte-6dohdz"><ul class="svelte-6dohdz"><!--[-->`);
    const each_array = ensure_array_like(navItems);
    for (let $$index = 0, $$length = each_array.length; $$index < $$length; $$index++) {
      let item = each_array[$$index];
      $$renderer2.push(`<li><a${attr("href", item.href)}${attr_class("nav-item svelte-6dohdz", void 0, { "active": isActive(item.href) })}${attr("title", !store_get($$store_subs ??= {}, "$sidebarOpen", sidebarOpen) ? item.label : "")}><span class="nav-icon svelte-6dohdz">`);
      NavIcon($$renderer2, item.icon);
      $$renderer2.push(`<!----></span> `);
      if (store_get($$store_subs ??= {}, "$sidebarOpen", sidebarOpen)) {
        $$renderer2.push("<!--[0-->");
        $$renderer2.push(`<span class="nav-label svelte-6dohdz">${escape_html(item.label)}</span>`);
      } else {
        $$renderer2.push("<!--[-1-->");
      }
      $$renderer2.push(`<!--]--></a></li>`);
    }
    $$renderer2.push(`<!--]--></ul></nav> <div class="sidebar-bottom svelte-6dohdz"><!--[-->`);
    const each_array_1 = ensure_array_like(bottomItems);
    for (let $$index_1 = 0, $$length = each_array_1.length; $$index_1 < $$length; $$index_1++) {
      let item = each_array_1[$$index_1];
      $$renderer2.push(`<a${attr("href", item.href)}${attr_class("nav-item svelte-6dohdz", void 0, { "active": isActive(item.href) })}${attr("title", !store_get($$store_subs ??= {}, "$sidebarOpen", sidebarOpen) ? item.label : "")}><span class="nav-icon svelte-6dohdz">`);
      NavIcon($$renderer2, item.icon);
      $$renderer2.push(`<!----></span> `);
      if (store_get($$store_subs ??= {}, "$sidebarOpen", sidebarOpen)) {
        $$renderer2.push("<!--[0-->");
        $$renderer2.push(`<span class="nav-label svelte-6dohdz">${escape_html(item.label)}</span>`);
      } else {
        $$renderer2.push("<!--[-1-->");
      }
      $$renderer2.push(`<!--]--></a>`);
    }
    $$renderer2.push(`<!--]--> `);
    if (store_get($$store_subs ??= {}, "$auth", auth).user && store_get($$store_subs ??= {}, "$sidebarOpen", sidebarOpen)) {
      $$renderer2.push("<!--[0-->");
      $$renderer2.push(`<div class="user-section svelte-6dohdz"><div class="user-avatar svelte-6dohdz">${escape_html(store_get($$store_subs ??= {}, "$auth", auth).user.displayName[0].toUpperCase())}</div> <div class="user-info min-w-0 svelte-6dohdz"><div class="truncate" style="font-size:0.836rem;font-weight:500;">${escape_html(store_get($$store_subs ??= {}, "$auth", auth).user.displayName)}</div> <div class="truncate text-muted" style="font-size:0.714rem;">${escape_html(store_get($$store_subs ??= {}, "$auth", auth).user.username)}</div></div> <button class="btn btn-ghost btn-icon-sm" title="Sign out"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path><polyline points="16 17 21 12 16 7"></polyline><line x1="21" y1="12" x2="9" y2="12"></line></svg></button></div>`);
    } else {
      $$renderer2.push("<!--[-1-->");
    }
    $$renderer2.push(`<!--]--></div></aside>`);
    if ($$store_subs) unsubscribe_stores($$store_subs);
  });
}
function AppShell($$renderer, $$props) {
  var $$store_subs;
  let { children } = $$props;
  $$renderer.push(`<div class="app-shell svelte-vr1z90">`);
  Sidebar($$renderer);
  $$renderer.push(`<!----> <main${attr_class("main-content svelte-vr1z90", void 0, {
    "sidebar-collapsed": !store_get($$store_subs ??= {}, "$sidebarOpen", sidebarOpen)
  })}><div class="content-inner svelte-vr1z90">`);
  children($$renderer);
  $$renderer.push(`<!----></div></main></div>`);
  if ($$store_subs) unsubscribe_stores($$store_subs);
}
function _layout($$renderer, $$props) {
  $$renderer.component(($$renderer2) => {
    var $$store_subs;
    let { children } = $$props;
    if (store_get($$store_subs ??= {}, "$auth", auth).loading) {
      $$renderer2.push("<!--[0-->");
      $$renderer2.push(`<div style="display:flex;align-items:center;justify-content:center;height:100vh;background:var(--color-bg)"><div style="width:32px;height:32px;background:var(--color-accent);border-radius:8px;animation:pulse 2s infinite;"></div></div>`);
    } else if (store_get($$store_subs ??= {}, "$auth", auth).user) {
      $$renderer2.push("<!--[1-->");
      AppShell($$renderer2, {
        children: ($$renderer3) => {
          children($$renderer3);
          $$renderer3.push(`<!---->`);
        }
      });
    } else {
      $$renderer2.push("<!--[-1-->");
    }
    $$renderer2.push(`<!--]-->`);
    if ($$store_subs) unsubscribe_stores($$store_subs);
  });
}
export {
  _layout as default
};
