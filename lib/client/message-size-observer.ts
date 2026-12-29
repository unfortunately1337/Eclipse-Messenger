export type MessageSizeSubscription = { disconnect: () => void };
type Notify = (entry?: ResizeObserverEntry) => void;
const callbacks = new Map<Element, Notify>();
let observer: ResizeObserver | undefined;

/** Share native observer delivery; consumers can use the completed border box without forcing layout. */
function subscribe(node: HTMLElement, notify: Notify): MessageSizeSubscription {
  if (typeof ResizeObserver === "undefined") {
    notify();
    return { disconnect() {} };
  }
  observer ??= new ResizeObserver(entries => {
    for (const entry of entries) callbacks.get(entry.target)?.(entry);
  });
  callbacks.set(node, notify);
  observer.observe(node, { box: "border-box" });
  return {
    disconnect() {
      if (callbacks.get(node) !== notify) return;
      callbacks.delete(node);
      observer?.unobserve(node);
      if (!callbacks.size) { observer?.disconnect(); observer = undefined; }
    },
  };
}

export function observeMessageSize(node: HTMLElement, onHeight: (height: number) => void) {
  return subscribe(node, entry => onHeight(entry?.borderBoxSize?.[0]?.blockSize ?? node.offsetHeight));
}

export function observeMessageBox(node: HTMLElement, onSize: (height: number, width: number) => void) {
  return subscribe(node, entry => {
    const box = entry?.borderBoxSize?.[0];
    onSize(box?.blockSize ?? node.offsetHeight, box?.inlineSize ?? node.offsetWidth);
  });
}
