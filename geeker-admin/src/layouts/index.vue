<!-- 💥 这里是一次性加载 LayoutComponents -->
<template>
  <el-watermark id="watermark" :font="font" :content="watermark ? ['Geeker Admin', 'Happy Working'] : ''">
    <component :is="LayoutComponents[layout]" />
    <ThemeDrawer />
  </el-watermark>
</template>

<script setup lang="ts" name="layout">
import { type Component, computed, reactive, watch } from "vue";

import { useNarrow } from "@/hooks/useNarrow";
import { LayoutType } from "@/stores/interface";
import { useGlobalStore } from "@/stores/modules/global";

import ThemeDrawer from "./components/ThemeDrawer/index.vue";
import LayoutClassic from "./LayoutClassic/index.vue";
import LayoutColumns from "./LayoutColumns/index.vue";
import LayoutTransverse from "./LayoutTransverse/index.vue";
import LayoutVertical from "./LayoutVertical/index.vue";

const LayoutComponents: Record<LayoutType, Component> = {
  vertical: LayoutVertical,
  classic: LayoutClassic,
  transverse: LayoutTransverse,
  columns: LayoutColumns
};

const globalStore = useGlobalStore();
const { isNarrow } = useNarrow();

const isDark = computed(() => globalStore.isDark);
/**
 * 窄屏强制回落到纵向布局。
 * 横向布局（transverse）的菜单在 390px 上无论怎么压缩都放不下，
 * 分栏布局（columns）光两级侧栏就要 280px。与其把三种布局各改一套响应式，
 * 不如窄屏统一用 vertical —— 这也是后台类产品的常见做法。
 * 用户选的布局存在 store 里不受影响，回到宽屏会自动还原。
 */
const layout = computed<LayoutType>(() => (isNarrow.value ? "vertical" : globalStore.layout));
const watermark = computed(() => globalStore.watermark);

const font = reactive({ color: "rgba(0, 0, 0, .15)" });
watch(isDark, () => (font.color = isDark.value ? "rgba(255, 255, 255, .15)" : "rgba(0, 0, 0, .15)"), {
  immediate: true
});
</script>

<style scoped lang="scss">
.layout {
  /* 原来是 min-width: 600px —— 在 390px 手机上会把整页撑出横向滚动条，
     而桌面端本来就不会窄于 600px，这条下限对桌面没有实际收益。
     真正的窄屏可用性由「侧栏自动折叠 + 头部压缩」保证，见 LayoutVertical。 */
  min-width: 0;
}
</style>
