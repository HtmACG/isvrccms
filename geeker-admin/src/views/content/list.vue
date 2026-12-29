<template>
  <div class="table-box">
    <ProTable ref="proTable" :title="fixedType ? `${typeName}列表` : '内容列表'" :columns="columns" :request-api="getTableList" :init-param="initParam">
      <template #tableHeader>
        <el-button type="primary" plain :icon="Refresh" @click="proTable?.getTableList()">刷新</el-button>
        <el-button type="success" plain :icon="Download" @click="exportMd">导出 MD</el-button>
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
      <template #operation="scope">
        <el-button v-if="scope.row.status === 'pending'" type="primary" link @click="$router.push('/audit/content')">去审核</el-button>
        <el-button v-if="scope.row.status === 'published'" type="info" link @click="review(scope.row, 'offline')">下架</el-button>
        <el-button v-if="scope.row.status === 'offline'" type="success" link @click="review(scope.row, 'relist')">
          上架
        </el-button>
        <el-button v-if="scope.row.status === 'published' && scope.row.visibility === 'public'" type="primary" link @click="togglePin(scope.row)">{{ scope.row.is_pinned ? "取消置顶" : "置顶" }}</el-button>
        <el-button v-if="scope.row.status === 'published' && scope.row.visibility === 'public'" type="primary" link @click="toggleFeatured(scope.row)">{{ scope.row.is_featured ? "取消精选" : "精选" }}</el-button>
        <el-button type="danger" link :icon="Delete" @click="remove(scope.row)">删除</el-button>
      </template>
    </ProTable>
  </div>
</template>

<script setup lang="tsx" name="contentList">
import { Delete, Download, Refresh } from "@element-plus/icons-vue";
import dayjs from "dayjs";
import { ElMessage } from "element-plus";
import { reactive, ref } from "vue";

import { cmsDelete, cmsPage, cmsUpdate } from "@/api/modules/cms";
import ProTable from "@/components/ProTable/index.vue";
import { ColumnProps, ProTableInstance } from "@/components/ProTable/interface";
import { useHandleData } from "@/hooks/useHandleData";
import { exportContentsMd } from "@/utils/exportMd";

const props = defineProps<{ fixedType?: string }>();
const typeName = ({ post: "帖子", work: "图文", article: "文章", video: "视频" } as any)[props.fixedType || ""] || "内容";

const proTable = ref<ProTableInstance>();
const initParam = reactive<Record<string, any>>(props.fixedType ? { type: props.fixedType } : {});

const getTableList = (params: any) => cmsPage("contents", params);

const contentUrl = (row: any) =>
  (row.type === "article" ? `/article/${row.slug}` : row.type === "work" ? `/work/${row.id}` : `/detail/${row.id}`) + "?preview=1";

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
const statusEnum = [
  { label: "已定时", value: "scheduled" },
  { label: "待审核", value: "pending", tagType: "warning" },
  { label: "已发布", value: "published", tagType: "success" },
  { label: "未通过", value: "rejected", tagType: "danger" },
  { label: "草稿", value: "draft", tagType: "info" },
  { label: "已下架", value: "offline", tagType: "info" }
];

const columns = reactive<ColumnProps[]>([
  { type: "selection", width: 45 },
  { type: "index", label: "#", width: 60 },
  { prop: "id", label: "ID", width: 80 },
  { prop: "title", label: "标题", minWidth: 220, search: { el: "input", key: "q", props: { placeholder: "标题 / 作者昵称" } } },
  ...(props.fixedType
    ? []
    : [{ prop: "type", label: "类型", width: 90, enum: typeEnum, search: { el: "select", props: { placeholder: "全部类型" } }, render: scope => <el-tag size="small" effect="plain">{typeEnum.find(t => t.value === scope.row.type)?.label || scope.row.type}</el-tag> } as ColumnProps]),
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
  { prop: "status", label: "状态", width: 100, enum: statusEnum, search: { el: "select", props: { placeholder: "全部状态" } } },
  { prop: "is_pinned", label: "置顶", width: 70, render: scope => (scope.row.is_pinned ? <el-tag size="small" type="danger">顶</el-tag> : <span>-</span>) },
  { prop: "is_featured", label: "精选", width: 70, render: scope => (scope.row.is_featured ? <el-tag size="small" type="warning">精</el-tag> : <span>-</span>) },
  { prop: "created_at", label: "发布时间", width: 160, render: scope => <span>{scope.row.created_at ? dayjs(scope.row.created_at).format("YYYY-MM-DD HH:mm") : "-"}</span> },
  { prop: "operation", label: "操作", fixed: "right", width: 300 }
]);

const patchContent = (params: { id: number; body: any }) => cmsUpdate("contents", params.id, params.body);
const review = async (row: any, status: string) => {
  const label: any = { relist: "上架", offline: "下架" };
  const done = await useHandleData(patchContent, { id: row.id, body: { status, revision: row.revision } }, label[status]).catch(() => false);
  if (done) proTable.value?.getTableList();
};

const togglePin = async (row: any) => {
  await cmsUpdate("contents", row.id, { revision: row.revision, is_pinned: row.is_pinned ? 0 : 1 });
  ElMessage.success(row.is_pinned ? "已取消置顶" : "已置顶");
  proTable.value?.getTableList();
};

const toggleFeatured = async (row: any) => {
  await cmsUpdate("contents", row.id, { revision: row.revision, is_featured: row.is_featured ? 0 : 1 });
  ElMessage.success(row.is_featured ? "已取消精选" : "已设为精选");
  proTable.value?.getTableList();
};

const remove = async (row: any) => {
  const done = await useHandleData((p: any) => cmsDelete("contents", p.id), { id: row.id }, "移入回收站").catch(() => false);
  if (done) proTable.value?.getTableList();
};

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