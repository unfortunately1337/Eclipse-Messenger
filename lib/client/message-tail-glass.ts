/** One listener for all mounted tails, including setting changes made by the persistent layout. */
const listeners = new Set<(enabled: boolean) => void>();
let observer: MutationObserver | undefined;

export function watchGlassMessageTails(listener: (enabled: boolean) => void): () => void {
  const root = document.documentElement;
  const enabled = () => root.dataset.appGlassMessages === "true";
  if (!observer && typeof MutationObserver !== "undefined") {
    observer = new MutationObserver(() => {
      const current = enabled();
      for (const notify of listeners) notify(current);
    });
    observer.observe(root, { attributes: true, attributeFilter: ["data-app-glass-messages"] });
  }
  listeners.add(listener);
  listener(enabled());
  return () => {
    listeners.delete(listener);
    if (!listeners.size) { observer?.disconnect(); observer = undefined; }
  };
}
