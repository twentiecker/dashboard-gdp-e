<script setup>
import { useFileActions } from "@/composables/useFileActions";
import BaseCard from "./BaseCard.vue";

const props = defineProps({
  items: {
    type: Array,
    default: () => [],
  },
});

const { downloadFile } = useFileActions();
</script>

<template>
  <div class="py-4">
    <div
      class="grid gap-6 grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4"
    >
      <BaseCard
        v-for="item in items"
        :key="item.id"
        :filename="item.filename"
        :size="item.size"
        :date="item.date"
        :jenis-file="item.jenisFile"
        @click="downloadFile(item.id, item.filename)"
      />
    </div>
  </div>
</template>
