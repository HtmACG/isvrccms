<template>
  <div class="tool-bar-ri">
    <div class="header-icon">
      <AssemblySize id="assemblySize" />
      <Language id="language" />
      <SearchMenu id="searchMenu" />
      <ThemeSetting id="themeSetting" />
      <Message id="message" />
      <Fullscreen id="fullscreen" />
    </div>
    <span class="username">{{ username }}</span>
    <Avatar />
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";

import { useUserStore } from "@/stores/modules/user";

import AssemblySize from "./components/AssemblySize.vue";
import Avatar from "./components/Avatar.vue";
import Fullscreen from "./components/Fullscreen.vue";
import Language from "./components/Language.vue";
import Message from "./components/Message.vue";
import SearchMenu from "./components/SearchMenu.vue";
import ThemeSetting from "./components/ThemeSetting.vue";

const userStore = useUserStore();
const username = computed(() => userStore.userInfo.name);
</script>

<style scoped lang="scss">
.tool-bar-ri {
  display: flex;
  align-items: center;
  justify-content: center;
  padding-right: 25px;
  .header-icon {
    display: flex;
    align-items: center;
    & > * {
      margin-left: 21px;
      color: var(--el-header-text-color);
    }
  }
  .username {
    max-width: 10em;
    margin: 0 20px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 15px;
    color: var(--el-header-text-color);
  }
}

/* 窄屏：收起用户名、压缩图标间距，让工具条能塞进手机宽度 */
@media (max-width: 1024px) {
  .tool-bar-ri {
    flex: 0 0 auto;
    padding-right: 8px;
    .header-icon > * {
      margin-left: 12px;
    }
    .username {
      display: none;
    }
  }
}

@media (max-width: 480px) {
  .tool-bar-ri {
    padding-right: 4px;
    .header-icon > * {
      margin-left: 8px;
    }
  }
}
</style>
