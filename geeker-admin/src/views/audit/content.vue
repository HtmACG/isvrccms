<template>
  <div class="table-box manuscript-table">
    <el-alert v-if="reviewStrategy" class="strategy-alert" type="info" :closable="false" show-icon>
      <template #title>审核策略</template>
      <div class="strategy-text">{{ reviewStrategy }}</div>
    </el-alert>
    <ProTable ref="proTable" :border="false" title="内容审核" :columns="columns" :request-api="getTableList" :init-param="initParam">
      <template #tableHeader>
        <el-radio-group v-model="initParam.type">
          <el-radio-button value="all">全部</el-radio-button>
          <el-radio-button value="post">帖子</el-radio-button>
          <el-radio-button value="work">图文</el-radio-button>
          <el-radio-button value="video">视频</el-radio-button>
          <el-radio-button value="article">文章</el-radio-button>
        </el-radio-group>
      </template>
      <template #status="{ row }">
        {{ statusEnum.find(item => item.value === row.status)?.label }}
        <small v-if="row.scheduled_at" class="plan-time">计划 {{ dayjs(row.scheduled_at).format("YYYY-MM-DD HH:mm") }}</small>
      </template>
      <template #compact="{ row }">
        <ManuscriptRow :row="row" />
      </template>
      <template #operation="scope">
        <el-button v-if="canManage('review') && scope.row.status === 'pending'" type="primary" link @click="review(scope.row, 'published')">通过</el-button>
        <el-button v-if="canManage('review') && scope.row.status === 'pending'" link @click="review(scope.row, 'rejected')">驳回</el-button>
        <el-button link @click="preview(scope.row)">查看</el-button>
      </template>
    </ProTable>
  </div>
</template>

<script setup lang="tsx" name="auditContent">
import { ElMessage, ElMessageBox } from "element-plus";
import dayjs from "dayjs";
import { onMounted, reactive, ref } from "vue";

import { cmsPage, cmsUpdate, getSettingsApi } from "@/api/modules/cms";
import ManuscriptRow from "@/components/ManuscriptRow.vue";
import ProTable from "@/components/ProTable/index.vue";
import { ColumnProps, ProTableInstance } from "@/components/ProTable/interface";
import { useManuscriptList, canManage, contentUrl, statusEnum } from "@/utils/manuscript";
import { useUserStore } from "@/stores/modules/user";

const proTable = ref<ProTableInstance>();
const { reload } = useManuscriptList(() => proTable.value?.getTableList());
const initParam = reactive({ type: "all" });
const getTableList = (params: any) => cmsPage("contents", { ...params, projection: "queue" });

/** 审核策略说明：来自系统设置「缓存与其他 → 审核策略说明」 */
const reviewStrategy = ref("");
const user = useUserStore();
onMounted(async () => {
  if (!user.userInfo.permissions?.some((p: string) => p === "*" || p === "setting")) return;
  try {
    const { data } = await getSettingsApi();
    reviewStrategy.value = String(data?.review_strategy || "").trim();
  } catch {
    reviewStrategy.value = "";
  }
});

const columns = reactive<ColumnProps[]>([
  { prop: "id", label: "ID", width: 80 },
  { prop: "title", label: "标题", align: "left", showOverflowTooltip: false, minWidth: 240, search: { el: "input", key: "q", props: { placeholder: "标题或作者" } } },
  { prop: "author.nickname", label: "作者", width: 130 },
  { prop: "status", label: "状态", width: 146, enum: [...statusEnum, {label: "全部状态", value: "all"}], search: { el: "select", defaultValue: "pending", props: { placeholder: "待审核" } } },
  { prop: "is_pinned", label: "置顶", width: 80, render: scope => (scope.row.is_pinned ? <el-tag size="small" type="warning">置顶</el-tag> : <span>-</span>) },
  { prop: "created_at", label: "创建时间", width: 160, render: scope => <span>{scope.row.created_at ? dayjs(scope.row.created_at).format("YYYY-MM-DD HH:mm") : "-"}</span> },
  { prop: "operation", label: "操作", fixed: "right", width: 190 }
]);

const reviewing = ref(false);
const review = async (row: any, status: "published" | "rejected") => {
  if (reviewing.value) return;
  reviewing.value = true;
  const reject = status === "rejected";
  const plan = row.scheduled_at && dayjs(row.scheduled_at).isAfter(dayjs());
  const action = reject ? "驳回" : "通过";
  let saving = false;
  try {
    await ElMessageBox({
      title: action + "审核",
      message: "《" + (row.title || "无标题") + "》" + (!reject && plan ? " · 计划 " + dayjs(row.scheduled_at).format("YYYY-MM-DD HH:mm") + " 发布" : ""),
      showCancelButton: true,
      confirmButtonText: action,
      cancelButtonText: "取消",
      boxType: reject ? "prompt" : "confirm",
      showInput: reject,
      inputType: "textarea",
      inputPlaceholder: "驳回原因（选填，最多 200 字）",
      inputValidator: value => !reject || (value || "").trim().length <= 200 || "驳回原因不能超过 200 字",
      beforeClose: async (result, dialog, done) => {
        if (saving) return;
        if (result !== "confirm") return done();
        saving = dialog.confirmButtonLoading = true;
        try {
          const { data } = await cmsUpdate("contents", row.id, { status, revision: row.revision, reason: dialog.inputValue?.trim() || "" });
          ElMessage.success(reject ? "已驳回" : data.status === "scheduled" ? "已定时" : "已发布");
        } catch (error: any) {
          // 请求失败保留输入，版本冲突则关闭旧弹窗并刷新列表。
          if (error?.code !== 409) return;
        } finally {
          saving = dialog.confirmButtonLoading = false;
        }
        done();
        await reload();
      }
    });
  } catch (action) {
    if (action !== "close" && action !== "cancel") throw action;
  } finally {
    reviewing.value = false;
  }
};

const preview = (row: any) => window.open(contentUrl(row), "_blank", "noopener");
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