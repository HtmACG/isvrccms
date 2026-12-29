<!-- 纵向布局 -->
<template>
  <el-container class="layout">
    <el-aside>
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
        <ToolBarLeft />
        <ToolBarRight />
      </el-header>
      <Main />
    </el-container>
  </el-container>
</template>

<script setup lang="ts" name="layoutVertical">
import { computed, onMounted, ref } from "vue";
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

/**
 * 窄屏自动折叠侧栏。
 * 不写回 globalStore，因为那个 store 会持久化到 localStorage —— 手机上折一次，
 * 回桌面就一直是折叠态。这里与用户手动折叠做「或」运算：
 * 窄屏一定折叠，宽屏仍尊重用户自己的选择。
 */
const { isNarrow } = useNarrow();
const isCollapse = computed(() => globalStore.isCollapse || isNarrow.value);
</script>

<style scoped lang="scss">
@use "./index";
</style>
