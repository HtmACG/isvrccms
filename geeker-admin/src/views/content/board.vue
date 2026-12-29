<template>
  <div class="card board-page">
    <el-tabs v-model="activeTab">
      <el-tab-pane label="帖子" name="post" lazy>
        <ContentList fixed-type="post" />
      </el-tab-pane>
      <el-tab-pane label="图文" name="work" lazy>
        <ContentList fixed-type="work" />
      </el-tab-pane>
      <el-tab-pane label="视频" name="video" lazy>
        <ContentList fixed-type="video" />
      </el-tab-pane>
      <el-tab-pane label="文章" name="article" lazy>
        <ContentList fixed-type="article" />
      </el-tab-pane>
      <el-tab-pane label="匿名墙" name="bottle" lazy>
        <Bottle />
      </el-tab-pane>
      <el-tab-pane v-if="canReadMessages" label="私信会话" name="message" lazy>
        <Message />
      </el-tab-pane>
      <el-tab-pane label="分类" name="category" lazy>
        <Category />
      </el-tab-pane>
      <el-tab-pane label="标签" name="tag" lazy>
        <Tag />
      </el-tab-pane>
    </el-tabs>
  </div>
</template>

<script setup lang="ts" name="contentBoard">
import { computed, ref } from "vue";
import { useUserStore } from "@/stores/modules/user";
const canReadMessages = computed(() => (useUserStore().userInfo.permissions || []).some((p: string) => ["*", "message"].includes(p)));

import ContentList from "@/views/content/list.vue";
import Bottle from "@/views/operate/bottle.vue";
import Message from "@/views/content/message.vue";
import Category from "@/views/content/category.vue";
import Tag from "@/views/content/tag.vue";

const activeTab = ref("post");
</script>

<style scoped lang="scss">
.board-page {
  display: flex;
  flex-direction: column;
  height: 100%;
  padding: 8px 16px 16px;
  :deep(.el-tabs) {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
  }
  :deep(.el-tabs__content) {
    flex: 1;
    min-height: 0;
  }
  :deep(.el-tab-pane) {
    display: flex;
    flex-direction: column;
    height: 100%;
  }
  :deep(.table-box) {
    margin: 0;
  }
  :deep(.card) {
    border: none;
    box-shadow: none;
  }
}
</style>