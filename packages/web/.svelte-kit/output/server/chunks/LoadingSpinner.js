import { b as attr } from "./index.js";
/* empty css                                             */
function LoadingSpinner($$renderer, $$props) {
  let { size = 20, color = "var(--color-accent)" } = $$props;
  $$renderer.push(`<svg${attr("width", size)}${attr("height", size)} viewBox="0 0 24 24" fill="none"${attr("stroke", color)} stroke-width="2.5" stroke-linecap="round" style="animation: spin 0.8s linear infinite;"><path d="M21 12a9 9 0 1 1-6.219-8.56"></path></svg>`);
}
export {
  LoadingSpinner as L
};
