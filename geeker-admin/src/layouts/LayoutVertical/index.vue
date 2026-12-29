<!-- 纵向布局 -->
<template>
  <el-container class="layout">
    <el-drawer v-if="isNarrow" v-model="drawer" title="导航" direction="ltr" size="min(82vw, 290px)" append-to-body>
      <el-menu :default-active="activeMenu" :unique-opened="accordion" @select="drawer = false">
        <SubMenu :menu-list="menuList" />
      </el-menu>
    </el-drawer>
    <el-aside v-else>
      <div class="aside-box" :style="{ width: isCollapse ? '65px' : '210px' }">
        <div class="logo flx-center">
          <img class="logo-img" src="@/assets/images/logo.png" alt="logo" />
          <div v-show="!isCollapse" class="logo-texts">
            <span class="logo-text">{{ title }}</span>
            <span v-if="subtitle" class="logo-subtitle">{{ subtitle }}</span>
          </div>
        </div>
        <el-scrollbar>
          <el-menu
            :router="false"
            :default-active="activeMenu"
            :collapse="isCollapse"
            :unique-opened="accordion"
            :collapse-transition="false"
          >
            <SubMenu :menu-list="menuList" />
          </el-menu>
        </el-scrollbar>
      </div>
    </el-aside>
    <el-container>
      <el-header>
        <el-button v-if="isNarrow" class="mobile-menu" text :icon="Expand" aria-label="打开导航" @click="drawer = true" />
        <ToolBarLeft v-else />
        <ToolBarRight />
      </el-header>
      <Main />
    </el-container>
  </el-container>
</template>

<script setup lang="ts" name="layoutVertical">
import { Expand } from "@element-plus/icons-vue";
import { computed, onMounted, ref, watch } from "vue";
import { useRoute } from "vue-router";

import { useNarrow } from "@/hooks/useNarrow";
import ToolBarLeft from "@/layouts/components/Header/ToolBarLeft.vue";
import ToolBarRight from "@/layouts/components/Header/ToolBarRight.vue";
import Main from "@/layouts/components/Main/index.vue";
import SubMenu from "@/layouts/components/Menu/SubMenu.vue";
import { useAuthStore } from "@/stores/modules/auth";
import { useGlobalStore } from "@/stores/modules/global";

const title = import.meta.env.VITE_GLOB_APP_TITLE;

/** 小标题：站点设置中的「站点标语」 */
const subtitle = ref("");
onMounted(async () => {
  try {
    const res = await fetch("/api/common/init");
    const json = await res.json();
    subtitle.value = json?.data?.site?.slogan || "";
  } catch {
    subtitle.value = "";
  }
});

const route = useRoute();
const authStore = useAuthStore();
const globalStore = useGlobalStore();
const accordion = computed(() => globalStore.accordion);
const menuList = computed(() => authStore.showMenuListGet);
const activeMenu = computed(() => (route.meta.activeMenu ? route.meta.activeMenu : route.path) as string);

const { isNarrow } = useNarrow();
const isCollapse = computed(() => globalStore.isCollapse);
const drawer = ref(false);
watch([isNarrow, () => route.fullPath], () => { drawer.value = false; });
</script>

<style scoped lang="scss">
@use "./index";
.mobile-menu {
  width: 44px;
  height: 44px;
  padding: 0;
  font-size: 20px;
}
@media (max-width: 768px) {
  .layout {
    height: 100dvh;
    padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);
    box-sizing: border-box;
  }
  .el-container .el-header { padding: 0 5px; }
  .layout :deep(.el-main) { padding: 8px; }
  .layout :deep(.tool-bar-ri) { padding-right: 3px; }
  .layout :deep(.header-icon > *) {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: clamp(36px, 11vw, 44px);
    min-height: 44px;
    margin: 0;
  }
}
</style>
