<template>
  <div class="table-box">
    <ProTable ref="proTable" title="实名认证审核" :columns="columns" :request-api="getTableList" :pagination="false">
      <template #operation="scope">
        <el-button v-if="scope.row.status === 'pending'" type="success" link @click="openReview(scope.row, 'approved')">通过</el-button>
        <el-button v-if="scope.row.status === 'pending'" type="danger" link @click="openReview(scope.row, 'rejected')">驳回</el-button>
        <el-button type="primary" link @click="openDetail(scope.row)">详情</el-button>
      </template>
    </ProTable>

    <el-dialog v-model="reviewVisible" :title="reviewForm.status === 'approved' ? '通过实名认证' : '驳回实名认证'" width="460px">
      <el-form label-width="90px">
        <el-form-item label="申请人">{{ reviewForm.nickname }}</el-form-item>
        <el-form-item label="真实姓名">{{ reviewForm.real_name }}</el-form-item>
        <el-form-item v-if="reviewForm.status === 'rejected'" label="驳回原因">
          <el-input v-model="reviewForm.reject_reason" type="textarea" :rows="3" placeholder="将随通知发送给申请人" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="reviewVisible = false">取消</el-button>
        <el-button :type="reviewForm.status === 'approved' ? 'success' : 'danger'" :loading="saving" @click="submitReview">
          确认{{ reviewForm.status === "approved" ? "通过" : "驳回" }}
        </el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="detailVisible" title="实名认证详情" width="560px">
      <el-descriptions :column="1" border>
        <el-descriptions-item label="申请人">{{ detail.nickname }}（{{ detail.username }}）</el-descriptions-item>
        <el-descriptions-item label="真实姓名">{{ detail.real_name || "-" }}</el-descriptions-item>
        <el-descriptions-item label="证件号码">{{ detail.id_no_masked || "-" }}</el-descriptions-item>
        <el-descriptions-item label="联系方式">{{ detail.contact || "-" }}</el-descriptions-item>
        <el-descriptions-item label="凭证材料">
          <div v-if="materialList(detail.materials).length" class="material-list">
            <template v-for="(m, i) in materialList(detail.materials)" :key="i">
              <el-image v-if="isImage(m)" :src="m" :preview-src-list="materialList(detail.materials).filter(isImage)" fit="cover" class="material-img" preview-teleported />
              <a v-else :href="m" target="_blank" class="material-link">{{ m }}</a>
            </template>
          </div>
          <span v-else>-</span>
        </el-descriptions-item>
        <el-descriptions-item label="状态">{{ statusName(detail.status) }}</el-descriptions-item>
        <el-descriptions-item label="驳回原因">{{ detail.reject_reason || "-" }}</el-descriptions-item>
        <el-descriptions-item label="申请时间">{{ detail.created_at ? dayjs(detail.created_at).format("YYYY-MM-DD HH:mm") : "-" }}</el-descriptions-item>
      </el-descriptions>
    </el-dialog>
  </div>
</template>

<script setup lang="tsx" name="userRealname">
import dayjs from "dayjs";
import { ElMessage } from "element-plus";
import { reactive, ref } from "vue";

import { cmsList, cmsUpdate } from "@/api/modules/cms";
import ProTable from "@/components/ProTable/index.vue";
import { ColumnProps, ProTableInstance } from "@/components/ProTable/interface";

const proTable = ref<ProTableInstance>();
const getTableList = async (params: any) => {
  const res = await cmsList("realname");
  let list = res.data || [];
  if (params.status && params.status !== "all") list = list.filter((r: any) => r.status === params.status);
  if (params.q) {
    const q = String(params.q).toLowerCase();
    list = list.filter((r: any) => [r.nickname, r.username, r.real_name].some(v => String(v || "").toLowerCase().includes(q)));
  }
  return { data: list };
};

const statusName = (s: string) => (({ pending: "待审核", approved: "已通过", rejected: "已驳回" }) as any)[s] || s;
const statusEnum = [
  { label: "待审核", value: "pending", tagType: "warning" },
  { label: "已通过", value: "approved", tagType: "success" },
  { label: "已驳回", value: "rejected", tagType: "danger" },
  { label: "全部状态", value: "all", tagType: "info" }
];

const columns = reactive<ColumnProps[]>([
  { type: "index", label: "#", width: 60 },
  { prop: "nickname", label: "申请人", width: 140, search: { el: "input", key: "q", props: { placeholder: "昵称 / 用户名 / 姓名" } } },
  { prop: "real_name", label: "真实姓名", width: 120 },
  { prop: "id_no_masked", label: "证件号码", width: 180 },
  { prop: "contact", label: "联系方式", minWidth: 150, showOverflowTooltip: true },
  {
    prop: "status",
    label: "状态",
    width: 100,
    enum: statusEnum,
    search: { el: "select", props: { placeholder: "全部状态" } },
    render: scope => {
      const map: any = { pending: "warning", approved: "success", rejected: "danger" };
      return <el-tag size="small" type={map[scope.row.status] || "info"}>{statusName(scope.row.status)}</el-tag>;
    }
  },
  { prop: "created_at", label: "申请时间", width: 160, render: scope => <span>{scope.row.created_at ? dayjs(scope.row.created_at).format("YYYY-MM-DD HH:mm") : "-"}</span> },
  { prop: "operation", label: "操作", fixed: "right", width: 170 }
]);

const materialList = (raw: any): string[] => {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw.map(String);
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed.map((x: any) => String(x?.url || x));
  } catch {
    /* 非 JSON 按单条文本处理 */
  }
  return String(raw)
    .split(/[\n,，]/)
    .map(s => s.trim())
    .filter(Boolean);
};
const isImage = (url: string) => /\.(png|jpe?g|gif|webp|bmp)(\?|$)/i.test(url) || url.startsWith("/uploads/");

const reviewVisible = ref(false);
const saving = ref(false);
const reviewForm = reactive<any>({ id: 0, nickname: "", real_name: "", status: "approved", reject_reason: "" });
const openReview = (row: any, status: string) => {
  Object.assign(reviewForm, { id: row.id, nickname: row.nickname, real_name: row.real_name, status, reject_reason: "" });
  reviewVisible.value = true;
};
const submitReview = async () => {
  saving.value = true;
  try {
    await cmsUpdate("realname", reviewForm.id, { status: reviewForm.status, reject_reason: reviewForm.reject_reason });
    ElMessage.success("已处理");
    reviewVisible.value = false;
    proTable.value?.getTableList();
  } finally {
    saving.value = false;
  }
};

const detailVisible = ref(false);
const detail = reactive<any>({});
const openDetail = (row: any) => {
  Object.keys(detail).forEach(k => delete detail[k]);
  Object.assign(detail, row);
  detailVisible.value = true;
};
</script>

<style scoped lang="scss">
.material-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  .material-img {
    width: 72px;
    height: 72px;
    border-radius: 6px;
  }
  .material-link {
    width: 100%;
    color: var(--el-color-primary);
    word-break: break-all;
  }
}
</style>