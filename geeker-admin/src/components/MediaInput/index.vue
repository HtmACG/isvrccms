<template>
  <el-input :model-value="modelValue" :placeholder="placeholder" @update:model-value="(v: string) => emit('update:modelValue', v)">
    <template #append>
      <el-button :icon="Picture" @click="picker?.open()">选择</el-button>
    </template>
  </el-input>
  <MediaPicker ref="picker" @pick="(u: string) => emit('update:modelValue', u)" />
</template>

<script setup lang="ts" name="MediaInput">
import { Picture } from "@element-plus/icons-vue";
import { ref } from "vue";

import MediaPicker from "@/components/MediaPicker/index.vue";

defineProps<{ modelValue?: string; placeholder?: string }>();
const emit = defineEmits<{ (e: "update:modelValue", v: string): void }>();
const picker = ref<InstanceType<typeof MediaPicker>>();
</script>