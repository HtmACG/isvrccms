<template>
  <div class="table-box">
    <div class="card">
      <div class="monitor-header">
        <div>
          <h3 class="monitor-title">私信记录监控</h3>
          <p class="monitor-desc">仅展示全站最新 50 条私信记录，用于内容安全巡查；表情以图片展示，@提及高亮。私信图片与语音统一仅保留 24 小时，过期自动清理，未过期的图片和语音可在此直接预览、播放。</p>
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
        <el-table-column label="类型" width="80">
          <template #default="scope">
            <el-tag size="small" effect="plain" :type="typeTag(scope.row.msg_type)">{{ typeLabel(scope.row.msg_type) }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="内容" min-width="320">
          <template #default="scope">
            <div class="msg-content">
              <template v-if="scope.row.status === 'recalled'">
                <span class="msg-expired">消息已撤回</span>
              </template>
              <template v-else-if="scope.row.msg_type === 'image'">
                <el-image
                  v-if="scope.row.media_url && !scope.row.media_expired"
                  :src="scope.row.media_url"
                  :preview-src-list="[scope.row.media_url]"
                  :initial-index="0"
                  fit="cover"
                  class="msg-image"
                  preview-teleported
                  hide-on-click-modal
                />
                <span v-else class="msg-expired">图片已过期，已自动清理</span>
              </template>
              <template v-else-if="scope.row.msg_type === 'voice'">
                <div v-if="scope.row.media_url && !scope.row.media_expired" class="msg-voice">
                  <audio :src="scope.row.media_url" controls preload="metadata" class="msg-audio"></audio>
                  <span class="msg-voice-dur">{{ Number(scope.row.duration) || 0 }}″</span>
                </div>
                <span v-else class="msg-expired">语音已过期，已自动清理</span>
              </template>
              <template v-else>
                <template v-for="(part, i) in splitContent(scope.row.content)" :key="i">
                  <img v-if="part.emoji" :src="`/emoji/emoji_${part.emoji}.png`" class="msg-emoji" alt="[表情]" />
                  <span v-else>{{ part.text }}</span>
                </template>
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

const TYPE_TEXT: Record<string, string> = { text: "文字", image: "图片", voice: "语音" };
const typeLabel = (type: string) => TYPE_TEXT[type] || type || "文字";
const typeTag = (type: string) => (type === "image" ? "success" : type === "voice" ? "warning" : "info");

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
.msg-image {
  display: block;
  width: 96px;
  height: 96px;
  cursor: zoom-in;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 4px;
}
.msg-voice {
  display: flex;
  gap: 8px;
  align-items: center;
  min-height: 40px;
  .msg-audio {
    width: 240px;
    max-width: 100%;
    height: 36px;
  }
  .msg-voice-dur {
    flex-shrink: 0;
    font-size: 12px;
    color: var(--el-text-color-secondary);
    font-variant-numeric: tabular-nums;
  }
}
.msg-expired {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.monitor-empty {
  padding: 60px 0;
  color: var(--el-text-color-secondary);
}
</style>