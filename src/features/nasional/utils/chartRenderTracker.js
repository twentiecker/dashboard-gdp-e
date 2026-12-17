import { reactive, computed } from "vue";

const targets = reactive({});

export function useRenderTracker() {
  const reset = () => {
    Object.keys(targets).forEach((key) => {
      delete targets[key];
    });
  };

  const expect = (name, total = 1) => {
    targets[name] = {
      expected: Math.max(0, Number(total)),
      rendered: 0,
    };
  };

  const markRendered = (name) => {
    const target = targets[name];

    if (!target) return;

    // abaikan render berikutnya
    if (target.rendered >= target.expected) return;

    target.rendered++;

    console.log(
      `[RenderTracker] ${name}: ${target.rendered}/${target.expected}`,
    );
  };

  const isReady = computed(() => {
    const list = Object.values(targets);

    // if (!list.length) return true;

    // return list.every((item) => item.rendered >= item.expected);

    const ready =
      !list.length || list.every((item) => item.rendered >= item.expected);

    console.log("[Tracker Ready]", ready, JSON.parse(JSON.stringify(targets)));

    return ready;
  });

  const status = computed(() => targets);

  const start = (config) => {
    reset();

    Object.entries(config).forEach(([name, total]) => {
      expect(name, total);
    });

    // console.log("[RenderTracker] START", targets);
  };

  return {
    start,
    reset,
    expect,
    markRendered,
    isReady,
    status,
  };
}
