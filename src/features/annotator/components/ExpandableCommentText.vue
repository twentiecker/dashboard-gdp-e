<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useId, watch } from "vue";

const props = defineProps<{ text: string; quote?: boolean }>();
const content = ref<HTMLElement | null>(null);
const contentId = useId();
const expanded = ref(false);
const overflows = ref(false);
const lines = computed(() => (props.quote ? 3 : 4));
let observer: ResizeObserver | undefined;

function measureOverflow() {
  const element = content.value;
  if (!element || element.clientWidth === 0) return;

  const lineHeight = Number.parseFloat(getComputedStyle(element).lineHeight);
  // Measure the full text against the collapsed height in either state.
  overflows.value = element.scrollHeight > lineHeight * lines.value + 1;
  if (!overflows.value) expanded.value = false;
}

onMounted(() => {
  measureOverflow();
  if (content.value) {
    observer = new ResizeObserver(measureOverflow);
    observer.observe(content.value);
  }
  document.fonts?.addEventListener("loadingdone", measureOverflow);
});

onBeforeUnmount(() => {
  observer?.disconnect();
  document.fonts?.removeEventListener("loadingdone", measureOverflow);
});

watch(
  [() => props.text, lines],
  () => {
    expanded.value = false;
    measureOverflow();
  },
  { flush: "post" },
);
</script>

<template>
  <div class="expandable-text" :class="{ quote }">
    <p
      :id="contentId"
      ref="content"
      class="text-content"
      :class="{ collapsed: !expanded }"
      :style="{ '--preview-lines': lines }"
    >{{ quote ? `"${text}"` : text }}</p>
    <button
      v-if="overflows"
      type="button"
      class="text-toggle"
      :aria-controls="contentId"
      :aria-expanded="expanded"
      :aria-label="`${expanded ? 'Ringkas' : 'Lihat selengkapnya'} ${quote ? 'kutipan highlight' : 'komentar'}`"
      @click.stop="expanded = !expanded"
    >
      {{ expanded ? "Ringkas" : "Lihat selengkapnya" }}
    </button>
  </div>
</template>

<style scoped>
.expandable-text {
  min-width: 0;
  color: var(--color-text);
  font-size: 13px;
  line-height: 1.55;
}

.quote {
  padding: 5px 8px;
  border-left: 2px solid #f59e0b;
  border-radius: 0 4px 4px 0;
  background: #fefce8;
  color: #92400e;
  font-size: 11px;
  font-style: italic;
  line-height: 1.5;
}

.text-content {
  margin: 0;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}

.collapsed {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: var(--preview-lines);
  overflow: hidden;
}

.text-toggle {
  padding: 2px 0;
  font-size: 11px;
  font-style: normal;
  font-weight: 600;
  cursor: pointer;
  text-decoration: underline;
  text-underline-offset: 2px;
}
</style>
