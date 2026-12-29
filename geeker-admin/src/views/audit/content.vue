<template>
  <div class="table-box">
    <el-alert v-if="reviewStrategy" class="strategy-alert" type="info" :closable="false" show-icon>
      <template #title>审核策略</template>
      <div class="strategy-text">{{ reviewStrategy }}</div>
    </el-alert>
    <ProTable ref="proTable" title="内容审核" :columns="columns" :request-api="getTableList" :init-param="initParam">
      <template #tableHeader>
        <el-radio-group v-model="initParam.type">
          <el-radio-button value="all">全部</el-radio-button>
          <el-radio-button value="post">动态</el-radio-button>
          <el-radio-button value="work">图文</el-radio-button>
          <el-radio-button value="video">视频</el-radio-button>
          <el-radio-button value="article">文章</el-radio-button>
        </el-radio-group>
      </template>
      <template #operation="scope">
        <el-button v-if="scope.row.status === 'pending'" type="success" link @click="review(scope.row, 'published')">通过</el-button>
        <el-button v-if="scope.row.status === 'pending'" type="warning" link @click="review(scope.row, 'rejected')">驳回</el-button>
        <el-button type="primary" link @click="preview(scope.row)">查看</el-button>
      </template>
    </ProTable>
  </div>
</template>

<script setup lang="tsx" name="auditContent">
import { ElMessageBox } from "element-plus";
import dayjs from "dayjs";
import { onMounted, reactive, ref } from "vue";

import { cmsPage, cmsUpdate, getSettingsApi } from "@/api/modules/cms";
import ProTable from "@/components/ProTable/index.vue";
import { ColumnProps, ProTableInstance } from "@/components/ProTable/interface";
import { useHandleData } from "@/hooks/useHandleData";

const proTable = ref<ProTableInstance>();
const initParam = reactive({ type: "all", status: "pending" });
const getTableList = (params: any) => cmsPage("contents", params);

/** 审核策略说明：来自系统设置「缓存与其他 → 审核策略说明」 */
const reviewStrategy = ref("");
onMounted(async () => {
  try {
    const { data } = await getSettingsApi();
    reviewStrategy.value = String(data?.review_strategy || "").trim();
  } catch {
    reviewStrategy.value = "";
  }
});

const statusEnum = [
  { label: "待审核", value: "pending", tagType: "warning" },
  { label: "已发布", value: "published", tagType: "success" },
  { label: "已驳回", value: "rejected", tagType: "danger" },
  { label: "草稿", value: "draft", tagType: "info" },
  { label: "已下线", value: "offline", tagType: "info" },
  { label: "全部状态", value: "all", tagType: "info" }
];

const columns = reactive<ColumnProps[]>([
  { type: "index", label: "#", width: 60 },
  { prop: "id", label: "ID", width: 80 },
  { prop: "title", label: "标题", minWidth: 240, showOverflowTooltip: true, search: { el: "input", key: "q", props: { placeholder: "标题 / 作者昵称" } } },
  { prop: "author.nickname", label: "作者", width: 130 },
  { prop: "status", label: "状态", width: 110, enum: statusEnum, search: { el: "select", props: { placeholder: "待审核" } } },
  { prop: "is_pinned", label: "置顶", width: 80, render: scope => (scope.row.is_pinned ? <el-tag size="small" type="warning">置顶</el-tag> : <span>-</span>) },
  { prop: "created_at", label: "提交时间", width: 160, render: scope => <span>{scope.row.created_at ? dayjs(scope.row.created_at).format("YYYY-MM-DD HH:mm") : "-"}</span> },
  { prop: "operation", label: "操作", fixed: "right", width: 190 }
]);

const review = async (row: any, status: string) => {
  const reason = status === "rejected" ? await ElMessageBox.prompt("驳回原因（选填）", "驳回").then(r => r.value || "").catch(() => null) : "";
  if (reason === null) return;
  const done = await useHandleData(
    (p: any) => cmsUpdate("contents", p.id, { status: p.status, revision: row.revision, reason }),
    { id: row.id, status },
    status === "published" ? `通过《${row.title}》的审核` : `驳回《${row.title}》`
  ).catch(() => false);
  if (done) proTable.value?.getTableList();
};

const preview = (row: any) => {
  const url = row.type === "article" ? `/article/${row.slug || row.id}` : row.type === "work" ? `/work/${row.id}` : `/detail/${row.id}`;
  window.open(url + "?preview=1", "_blank");
};
</script>

<style scoped lang="scss">
.strategy-alert {
  margin-bottom: 12px;
  .strategy-text {
    font-size: 13px;
    line-height: 1.6;
    white-space: pre-wrap;
  }
}
</style>