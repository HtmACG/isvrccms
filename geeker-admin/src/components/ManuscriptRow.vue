<template>
  <div class="manuscript-row">
    <div class="byline">
      <span>#{{ row.id }}</span>
      <span>{{ typeName[row.type] || row.type }}</span>
      <span>{{ row.author?.nickname || "-" }}</span>
      <span v-if="row.is_pinned && !deleted">置顶</span>
      <span v-if="row.is_featured && !deleted">精选</span>
      <strong v-if="!deleted">{{ statusEnum.find(item => item.value === row.status)?.label }}</strong>
    </div>
    <div class="manuscript-title">
      <slot>{{ row.title || "未命名稿件" }}</slot>
    </div>
    <div class="byline">
      <span>{{ deleted ? "删除" : "创建" }}于 {{ date(deleted ? row.deleted_at : row.created_at) }}</span>
      <span v-if="!deleted && row.scheduled_at">计划 {{ date(row.scheduled_at) }}</span>
    </div>
    <slot name="details" />
  </div>
</template>

<script setup lang="ts">
import dayjs from "dayjs";
import { statusEnum } from "@/utils/manuscript";

defineProps<{ row: Record<string, any>; deleted?: boolean }>();
const typeName: Record<string, string> = { post: "帖子", work: "图文", article: "文章", video: "视频" };
const date = (value: string) => value ? dayjs(value).format("YYYY-MM-DD HH:mm") : "-";
</script>
