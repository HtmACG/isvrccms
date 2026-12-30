<template>
  <svg :style="iconStyle" aria-hidden="true">
    <image v-if="iconUrl" :href="iconUrl" width="100%" height="100%" />
    <use v-else :xlink:href="symbolId" />
  </svg>
</template>

<script setup lang="ts" name="SvgIcon">
import { computed, CSSProperties } from "vue";

interface SvgProps {
  name: string; // 图标的名称 ==> 必传
  prefix?: string; // 图标的前缀 ==> 非必传（默认为"icon"）
  iconStyle?: CSSProperties; // 图标的样式 ==> 非必传
}

const props = withDefaults(defineProps<SvgProps>(), {
  prefix: "icon",
  iconStyle: () => ({ width: "100px", height: "100px" })
});

// 只引用构建时收集的本地图标，自定义前缀沿用外部 SVG symbol。
const icons = import.meta.glob<string>("../../assets/icons/*.svg", { eager: true, query: "?url", import: "default" });
const iconUrl = computed(() => props.prefix === "icon" && icons[`../../assets/icons/${props.name}.svg`]);
const symbolId = computed(() => `#${props.prefix}-${props.name}`);
</script>
