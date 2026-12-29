<template>
  <div class="table-box manuscript-table">
    <ProTable ref="proTable" :border="false" :title="fixedType ? `${typeName}列表` : '内容列表'" :columns="columns" :request-api="getTableList" :init-param="initParam">
      <template #tableHeader>
        <el-button plain :icon="Download" @click="exportMd">导出 MD</el-button>
      </template>
      <!-- 标题 -->
      <template #title="scope">
        <el-link type="primary" :href="contentUrl(scope.row)" target="_blank" :underline="false">
          {{ scope.row.title || "(无标题)" }}
        </el-link>
      </template>
      <!-- 作者 -->
      <template #author="scope">
        <div class="author-cell">
          <el-avatar :size="24" :src="scope.row.author?.avatar || undefined">
            {{ (scope.row.author?.nickname || "U").slice(0, 1) }}
          </el-avatar>
          <span>{{ scope.row.author?.nickname || scope.row.nickname || "-" }}</span>
        </div>
      </template>
      <!-- 操作 -->
      <template #status="{ row }">
        {{ statusEnum.find(item => item.value === row.status)?.label }}
        <small v-if="row.scheduled_at" class="plan-time">计划 {{ dayjs(row.scheduled_at).format("YYYY-MM-DD HH:mm") }}</small>
      </template>
      <template #compact="{ row }">
        <ManuscriptRow :row="row">
          <a :href="contentUrl(row)" target="_blank" rel="noopener">{{ row.title || "未命名稿件" }}</a>
          <template #details>
            <details>
              <summary>稿件详情</summary>
              <div>分类 {{ row.category?.name || "-" }} · 标签 {{ row.tags?.map((item: any) => item.name).join("、") || "-" }}</div>
              <div>{{ wordCount(row.content) }} 字 · {{ row.location || row.ip_location || "-" }}</div>
              <div>浏览 {{ row.view_count }} · 点赞 {{ row.like_count }} · 收藏 {{ row.favorite_count }} · 评论 {{ row.comment_count }}</div>
              <div v-if="row.type === 'video'">
                {{ resOf(row.video_meta?.width, row.video_meta?.height) }} · {{ fmtRate(row.video_meta) }} ·
                {{ fmtSize(row.video_meta?.size) }} · {{ fmtDur(row.video_meta?.duration) }}
              </div>
              <div v-if="row.type === 'work'">{{ row.image_count }} 图 · {{ resOf(row.cover_meta?.width, row.cover_meta?.height) }}</div>
            </details>
          </template>
        </ManuscriptRow>
      </template>
      <template #operation="scope">
        <el-button v-if="canManage('review') && scope.row.status === 'pending'" type="primary" link @click="$router.push('/audit/content')">去审核</el-button>
        <el-button v-if="canManage('edit') && scope.row.status === 'published'" type="info" link @click="review(scope.row, 'offline')">下架</el-button>
        <el-button v-if="canManage('edit') && scope.row.status === 'offline'" type="success" link @click="review(scope.row, 'relist')">
          上架
        </el-button>
        <el-button v-if="canManage('edit') && scope.row.status === 'published' && scope.row.visibility === 'public'" link @click="toggle(scope.row, 'is_pinned')">{{ scope.row.is_pinned ? "取消置顶" : "置顶" }}</el-button>
        <el-button v-if="canManage('edit') && scope.row.status === 'published' && scope.row.visibility === 'public'" link @click="toggle(scope.row, 'is_featured')">{{ scope.row.is_featured ? "取消精选" : "精选" }}</el-button>
        <el-button v-if="canManage('delete')" type="danger" link :icon="Delete" @click="remove(scope.row)">删除</el-button>
      </template>
    </ProTable>
  </div>
</template>

<script setup lang="tsx" name="contentList">
import { Delete, Download } from "@element-plus/icons-vue";
import dayjs from "dayjs";
import { ElMessage } from "element-plus";
import { reactive, ref } from "vue";

import { cmsDelete, cmsPage, cmsUpdate } from "@/api/modules/cms";
import ManuscriptRow from "@/components/ManuscriptRow.vue";
import ProTable from "@/components/ProTable/index.vue";
import { ColumnProps, ProTableInstance } from "@/components/ProTable/interface";
import { useHandleData } from "@/hooks/useHandleData";
import { useManuscriptList, canManage, contentUrl, statusEnum } from "@/utils/manuscript";
import { exportContentsMd } from "@/utils/exportMd";

const props = defineProps<{ fixedType?: string }>();
const typeName = ({ post: "帖子", work: "图文", article: "文章", video: "视频" } as any)[props.fixedType || ""] || "内容";

const proTable = ref<ProTableInstance>();
const { act } = useManuscriptList(() => proTable.value?.getTableList());
const initParam = reactive<Record<string, any>>(props.fixedType ? { type: props.fixedType } : {});

const getTableList = (params: any) => cmsPage("contents", params);

/** 字数：正文 HTML 去标签后的字符数 */
const wordCount = (html?: string) => {
  if (!html) return 0;
  return html
    .replace(/<[^>]+>/g, "")
    .replace(/&[a-z#0-9]+;/gi, " ")
    .replace(/\s/g, "").length;
};

/** 媒体元信息展示辅助 */
const fmtSize = (n?: number | null) => (!n ? "-" : n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${(n / 1024).toFixed(1)} KB`);
const fmtDur = (s?: number | null) => {
  if (!s || !Number.isFinite(s)) return "-";
  return `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
};
const fmtRate = (v?: { size?: number | null; duration?: number | null } | null) => {
  if (!v?.size || !v?.duration) return "-";
  const kbps = (v.size * 8) / v.duration / 1000;
  return kbps >= 1000 ? `${(kbps / 1000).toFixed(1)} Mbps` : `${Math.round(kbps)} kbps`;
};
const resOf = (w?: number | null, h?: number | null) => (w && h ? `${w}×${h}` : "-");

const typeEnum = [
  { label: "帖子", value: "post" },
  { label: "图文", value: "work" },
  { label: "文章", value: "article" },
  { label: "视频", value: "video" }
];
const columns = reactive<ColumnProps[]>([
  { type: "selection", width: 45 },
  { prop: "id", label: "ID", width: 80 },
  { prop: "title", label: "标题", align: "left", showOverflowTooltip: false, minWidth: 220, search: { el: "input", key: "q", props: { placeholder: "标题或作者" } } },
  ...(props.fixedType
    ? []
    : [{ prop: "type", label: "类型", width: 90, enum: typeEnum, search: { el: "select", props: { placeholder: "全部类型" } }, render: scope => <el-tag size="small" effect="plain">{typeEnum.find(t => t.value === scope.row.type)?.label || scope.row.type}</el-tag> } as ColumnProps]),
  { prop: "status", label: "状态", width: 146, enum: statusEnum, search: { el: "select", props: { placeholder: "全部状态" } } },
  { prop: "author", label: "作者", width: 150 },
  { prop: "category", label: "分类", width: 90, render: scope => <span>{scope.row.category?.name || "-"}</span> },
  { prop: "tags", label: "标签", minWidth: 140, render: scope => (scope.row.tags?.length ? <div class="tag-cell">{scope.row.tags.slice(0, 3).map((t: any) => <el-tag size="small" effect="plain">{t.name}</el-tag>)}{scope.row.tags.length > 3 ? <span class="tag-more">+{scope.row.tags.length - 3}</span> : null}</div> : <span>-</span>) },
  { prop: "view_count", label: "浏览", width: 70 },
  { prop: "like_count", label: "点赞", width: 70 },
  { prop: "favorite_count", label: "收藏", width: 70 },
  { prop: "comment_count", label: "评论", width: 70 },
  ...(props.fixedType === "video"
    ? ([
        { prop: "video_res", label: "分辨率", width: 110, render: scope => <span>{resOf(scope.row.video_meta?.width, scope.row.video_meta?.height)}</span> },
        { prop: "video_rate", label: "码率", width: 100, render: scope => <span>{fmtRate(scope.row.video_meta)}</span> },
        { prop: "video_size", label: "大小", width: 90, render: scope => <span>{fmtSize(scope.row.video_meta?.size)}</span> },
        { prop: "video_dur", label: "时长", width: 80, render: scope => <span>{fmtDur(scope.row.video_meta?.duration)}</span> }
      ] as ColumnProps[])
    : props.fixedType === "work"
      ? ([
          { prop: "image_count", label: "图片数", width: 80, render: scope => <span>{scope.row.image_count ?? scope.row.images?.length ?? 0}</span> },
          { prop: "cover_res", label: "主图分辨率", width: 110, render: scope => <span>{resOf(scope.row.cover_meta?.width, scope.row.cover_meta?.height)}</span> }
        ] as ColumnProps[])
      : props.fixedType
        ? []
        : ([
            {
              prop: "media_info",
              label: "媒体信息",
              minWidth: 170,
              render: scope =>
                scope.row.type === "video" ? (
                  <span>
                    {resOf(scope.row.video_meta?.width, scope.row.video_meta?.height)} · {fmtRate(scope.row.video_meta)} · {fmtSize(scope.row.video_meta?.size)}
                  </span>
                ) : scope.row.type === "work" ? (
                  <span>
                    {scope.row.image_count ?? 0} 图 · {resOf(scope.row.cover_meta?.width, scope.row.cover_meta?.height)}
                  </span>
                ) : (
                  <span>-</span>
                )
            }
          ] as ColumnProps[])),
  { prop: "words", label: "字数", width: 70, render: scope => <span>{wordCount(scope.row.content)}</span> },
  { prop: "location", label: "发布地点", width: 100, render: scope => <span>{scope.row.location || scope.row.ip_location || "-"}</span> },
  { prop: "is_pinned", label: "置顶", width: 70, render: scope => (scope.row.is_pinned ? <el-tag size="small" type="danger">顶</el-tag> : <span>-</span>) },
  { prop: "is_featured", label: "精选", width: 70, render: scope => (scope.row.is_featured ? <el-tag size="small" type="warning">精</el-tag> : <span>-</span>) },
  { prop: "created_at", label: "创建时间", width: 160, render: scope => <span>{scope.row.created_at ? dayjs(scope.row.created_at).format("YYYY-MM-DD HH:mm") : "-"}</span> },
  { prop: "operation", label: "操作", fixed: "right", width: 248 }
]);

const review = (row: any, status: "offline" | "relist") => act(() =>
  useHandleData(() => cmsUpdate("contents", row.id, { status, revision: row.revision }), {}, status === "relist" ? "重新上架" : "下架")
);

const toggle = (row: any, field: "is_pinned" | "is_featured") => act(async () => {
  await cmsUpdate("contents", row.id, { revision: row.revision, [field]: row[field] ? 0 : 1 });
  ElMessage.success((row[field] ? "已取消" : "已设为") + (field === "is_pinned" ? "置顶" : "精选"));
  return true;
});

const remove = (row: any) => act(() =>
  useHandleData(() => cmsDelete("contents", row.id, row.revision), {}, "移入回收站")
);

/** 勾选内容批量导出 Markdown（单篇 .md，多篇打包 .zip） */
const exportMd = () => {
  const rows = proTable.value?.selectedList || [];
  if (!rows.length) return ElMessage.warning("请先勾选要导出的内容");
  const n = exportContentsMd(rows);
  ElMessage.success(`已导出 ${n} 篇 MD${n > 1 ? "（ZIP 打包）" : ""}`);
};
</script>

<style scoped lang="scss">
.author-cell {
  display: flex;
  gap: 6px;
  align-items: center;
}
:deep(.tag-cell) {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  align-items: center;
  .tag-more {
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }
}
</style>