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
    let displayName = "";
    let email = "";
    let loading = false;
    head("ydeots", $$renderer2, ($$renderer3) => {
      $$renderer3.title(($$renderer4) => {
        $$renderer4.push(`<title>Create Account — Finance Tracker</title>`);
      });
    });
    $$renderer2.push(`<div class="login-card animate-scale-in svelte-ydeots"><div class="login-brand svelte-ydeots"><div class="brand-mark svelte-ydeots"></div> <span class="brand-name svelte-ydeots">Finance Tracker</span></div> <div class="login-header svelte-ydeots"><h1 class="svelte-ydeots">Create your account</h1> <p class="svelte-ydeots">Start tracking your expenses and recurring bills.</p></div> <form class="login-form svelte-ydeots">`);
    {
      $$renderer2.push("<!--[-1-->");
    }
    $$renderer2.push(`<!--]--> <div class="form-group svelte-ydeots"><label class="form-label" for="reg-username">Username</label> <input id="reg-username" type="text" class="form-input" placeholder="Choose a username"${attr("value", username)} autocomplete="username" required=""/></div> <div class="form-group svelte-ydeots"><label class="form-label" for="reg-name">Display Name (Optional)</label> <input id="reg-name" type="text" class="form-input" placeholder="e.g. Alex Morgan"${attr("value", displayName)}/></div> <div class="form-group svelte-ydeots"><label class="form-label" for="reg-email">Email Address (Optional)</label> <input id="reg-email" type="email" class="form-input" placeholder="alex@example.com"${attr("value", email)}/></div> <div class="form-group svelte-ydeots"><label class="form-label" for="reg-password">Password</label> <input id="reg-password" type="password" class="form-input" placeholder="At least 8 characters"${attr("value", password)} autocomplete="new-password" required=""/></div> <button type="submit" class="btn btn-primary w-full btn-lg"${attr("disabled", loading, true)}>${escape_html("Create Account")}</button></form> <p class="login-footer svelte-ydeots">Already have an account? <a href="/login" style="color:var(--color-accent);font-weight:500;">Sign in</a></p></div>`);
  });
}
export {
  _page as default
};
