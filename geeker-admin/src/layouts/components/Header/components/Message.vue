<template>
  <div class="message">
    <el-popover placement="bottom" :width="330" trigger="click" @show="load">
      <template #reference>
        <el-badge :value="unread" :hidden="!unread" :max="99" class="item">
          <i :class="'iconfont icon-xiaoxi'" class="toolBar-icon"></i>
        </el-badge>
      </template>
      <div class="message-head">
        <span>通知{{ unread ? `（${unread} 条未读）` : "" }}</span>
        <el-button v-if="unread" type="primary" link size="small" @click="readAll">全部已读</el-button>
      </div>
      <div v-if="items.length" class="message-list">
        <div v-for="item in items" :key="item.id" class="message-item" :class="{ unread: !item.is_read }" @click="readOne(item)">
          <el-avatar :size="36" :src="item.actor?.avatar || undefined" class="message-icon">
            {{ (item.actor?.nickname || "系").slice(0, 1) }}
          </el-avatar>
          <div class="message-content">
            <span class="message-title">{{ item.title }}</span>
            <span v-if="item.content" class="message-body">{{ item.content }}</span>
            <span class="message-date">{{ item.actor?.nickname || "系统" }} · {{ formatTime(item.created_at) }}</span>
          </div>
        </div>
      </div>
      <div v-else class="message-empty">
        <img src="@/assets/images/notData.png" alt="notData" />
        <div>暂无通知</div>
      </div>
    </el-popover>
  </div>
</template>

<script setup lang="ts">
import dayjs from "dayjs";
import { onMounted, ref } from "vue";

import http from "@/api";

const items = ref<any[]>([]);
const unread = ref(0);

const formatTime = (t: string) => (t ? dayjs(t).format("MM-DD HH:mm") : "");

const load = async () => {
  try {
    const { data } = await http.get<any>(`/notifications`, {}, { loading: false });
    items.value = data.items || [];
    unread.value = data.unread || 0;
  } catch {
    /* 通知加载失败不打扰后台操作 */
  }
};

const readOne = async (item: any) => {
  if (item.is_read) return;
  await http.post(`/notifications/read`, { id: item.id }, { loading: false });
  load();
};

const readAll = async () => {
  await http.post(`/notifications/read`, {}, { loading: false });
  load();
};

onMounted(load);
</script>

<style scoped lang="scss">
.message-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-bottom: 8px;
  font-size: 13px;
  font-weight: 600;
  border-bottom: 1px solid var(--el-border-color-light);
}
.message-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  height: 220px;
  line-height: 45px;
}
.message-list {
  display: flex;
  flex-direction: column;
  max-height: 360px;
  overflow-y: auto;
  .message-item {
    display: flex;
    align-items: flex-start;
    padding: 12px 4px;
    cursor: pointer;
    border-bottom: 1px solid var(--el-border-color-lighter);
    &:last-child {
      border: none;
    }
    &:hover {
      background: var(--el-fill-color-light);
    }
    &.unread .message-title::before {
      display: inline-block;
      width: 6px;
      height: 6px;
      margin-right: 6px;
      vertical-align: middle;
      content: "";
      background: var(--el-color-danger);
      border-radius: 50%;
    }
    .message-icon {
      flex-shrink: 0;
      margin: 2px 10px 0 2px;
    }
    .message-content {
      display: flex;
      flex-direction: column;
      min-width: 0;
      .message-title {
        margin-bottom: 3px;
        font-size: 13px;
      }
      .message-body {
        margin-bottom: 3px;
        overflow: hidden;
        font-size: 12px;
        color: var(--el-text-color-regular);
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .message-date {
        font-size: 12px;
        color: var(--el-text-color-secondary);
      }
    }
  }
}
</style>