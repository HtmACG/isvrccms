<template>
  <div class="table-box">
    <div class="card">
      <div class="monitor-header">
        <div>
          <h3 class="monitor-title">私信记录监控</h3>
          <p class="monitor-desc">仅展示全站最新 50 条私信记录，用于内容安全巡查；表情以图片展示，@提及高亮。</p>
        </div>
        <el-button :icon="Refresh" :loading="loading" @click="load">刷新</el-button>
      </div>
      <el-table v-loading="loading" :data="items" stripe style="width: 100%">
        <el-table-column type="index" label="#" width="55" />
        <el-table-column label="时间" width="160">
          <template #default="scope">{{ fmtTime(scope.row.created_at) }}</template>
        </el-table-column>
        <el-table-column label="发送方" min-width="140">
          <template #default="scope">
            <div class="user-cell">
              <el-avatar :size="24" :src="scope.row.sender_avatar || undefined">{{ (scope.row.sender_nickname || "U").slice(0, 1) }}</el-avatar>
              <span>{{ scope.row.sender_nickname || `用户${scope.row.sender_id}` }}</span>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="接收方" min-width="140">
          <template #default="scope">
            <div class="user-cell">
              <el-avatar :size="24" :src="scope.row.receiver_avatar || undefined">{{ (scope.row.receiver_nickname || "U").slice(0, 1) }}</el-avatar>
              <span>{{ scope.row.receiver_nickname || "-" }}</span>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="内容" min-width="320">
          <template #default="scope">
            <div class="msg-content">
              <template v-for="(part, i) in splitContent(scope.row.content)" :key="i">
                <img v-if="part.emoji" :src="`/emoji/emoji_${part.emoji}.png`" class="msg-emoji" alt="[表情]" />
                <span v-else>{{ part.text }}</span>
              </template>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="会话" width="90">
          <template #default="scope">#{{ scope.row.conversation_id }}</template>
        </el-table-column>
        <template #empty>
          <div class="monitor-empty">暂无私信记录</div>
        </template>
      </el-table>
    </div>
  </div>
</template>

<script setup lang="ts" name="commentMessages">
import { Refresh } from "@element-plus/icons-vue";
import dayjs from "dayjs";
import { onMounted, ref } from "vue";

import { cmsList } from "@/api/modules/cms";

const items = ref<any[]>([]);
const loading = ref(false);

const load = async () => {
  loading.value = true;
  try {
    const res: any = await cmsList("messages");
    items.value = res.data?.items || res.data || [];
  } finally {
    loading.value = false;
  }
};
onMounted(load);

const fmtTime = (v: string) => (v ? dayjs(v).format("YYYY-MM-DD HH:mm:ss") : "-");

/** 拆分 [emoji:N] 令牌为图片段 */
const splitContent = (content: string) => {
  const parts: { text?: string; emoji?: number }[] = [];
  const re = /\[emoji:(\d{1,3})\]/g;
  let last = 0;
  let m: RegExpExecArray | null;
  const text = String(content || "");
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push({ text: text.slice(last, m.index) });
    const n = Number(m[1]);
    if (n >= 1 && n <= 141) parts.push({ emoji: n });
    else parts.push({ text: m[0] });
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts;
};
</script>

<style scoped lang="scss">
.monitor-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  margin-bottom: 14px;
  .monitor-title {
    margin: 0;
    font-size: 15px;
    font-weight: 600;
  }
  .monitor-desc {
    margin: 4px 0 0;
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }
}
.user-cell {
  display: flex;
  gap: 6px;
  align-items: center;
}
.msg-content {
  line-height: 1.7;
  word-break: break-word;
  .msg-emoji {
    display: inline-block;
    width: 22px;
    height: 22px;
    vertical-align: -5px;
  }
}
.monitor-empty {
  padding: 60px 0;
  color: var(--el-text-color-secondary);
}
</style>