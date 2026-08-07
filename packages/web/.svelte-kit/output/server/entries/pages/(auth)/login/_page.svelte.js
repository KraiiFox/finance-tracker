import { j as head, b as attr, e as escape_html } from "../../../../chunks/index.js";
import "@sveltejs/kit/internal";
import "../../../../chunks/exports.js";
import "../../../../chunks/utils2.js";
import "@sveltejs/kit/internal/server";
import "../../../../chunks/root.js";
import "../../../../chunks/state.svelte.js";
import "../../../../chunks/index3.js";
function _page($$renderer, $$props) {
  $$renderer.component(($$renderer2) => {
    let username = "";
    let password = "";
    let loading = false;
    head("8k30lk", $$renderer2, ($$renderer3) => {
      $$renderer3.title(($$renderer4) => {
        $$renderer4.push(`<title>Sign In — Finance Tracker</title>`);
      });
    });
    $$renderer2.push(`<div class="login-card animate-scale-in svelte-8k30lk"><div class="login-brand svelte-8k30lk"><div class="brand-mark svelte-8k30lk"></div> <span class="brand-name svelte-8k30lk">Finance Tracker</span></div> <div class="login-header svelte-8k30lk"><h1 class="svelte-8k30lk">Sign in to your account</h1> <p class="svelte-8k30lk">Personal finance, intelligently tracked.</p></div> <form class="login-form svelte-8k30lk">`);
    {
      $$renderer2.push("<!--[-1-->");
    }
    $$renderer2.push(`<!--]--> <div class="form-group"><label class="form-label" for="username">Username</label> <input id="username" type="text" class="form-input" placeholder="Enter your username"${attr("value", username)} autocomplete="username" required=""/></div> <div class="form-group"><label class="form-label" for="password">Password</label> <input id="password" type="password" class="form-input" placeholder="Enter your password"${attr("value", password)} autocomplete="current-password" required=""/></div> <button type="submit" class="btn btn-primary w-full btn-lg"${attr("disabled", loading, true)}>${escape_html("Sign in")}</button></form> <p class="login-footer svelte-8k30lk">Don't have an account? <a href="/register" style="color:var(--color-accent);font-weight:500;">Sign up</a></p></div>`);
  });
}
export {
  _page as default
};
