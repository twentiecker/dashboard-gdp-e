export function createRenderNotifyPlugin(onRendered) {
  let notified = false;

  return {
    id: `render-notify-${Math.random().toString(36).slice(2)}`,

    afterRender() {
      if (notified) return;

      notified = true;

      if (typeof onRendered === "function") {
        onRendered();
      }
    },
  };
}
