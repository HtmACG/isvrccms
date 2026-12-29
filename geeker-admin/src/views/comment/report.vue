<template>
  <div class="table-box">
    <ProTable ref="proTable" title="举报列表" :columns="columns" :request-api="getTableList">
      <template #operation="scope">
        <el-button v-if="scope.row.status === 0" type="primary" link @click="openHandle(scope.row)">处理</el-button>
        <span v-else class="handled-note">{{ scope.row.handle_note || "已处理" }}</span>
      </template>
    </ProTable>

    <el-dialog v-model="dialogVisible" title="处理举报" width="520px" draggable>
      <el-form label-width="90px">
        <el-form-item label="举报原因">
          <span>{{ current?.reason || "-" }}</span>
        </el-form-item>
        <el-form-item label="处理结果">
          <el-radio-group v-model="handleForm.status">
            <el-radio :value="1">已处理</el-radio>
            <el-radio :value="2">忽略</el-radio>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="处理备注">
          <el-input v-model="handleForm.handle_note" type="textarea" :rows="3" placeholder="处理说明（可选）" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="submit">确认</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="tsx" name="commentReport">
import dayjs from "dayjs";
import { ElMessage } from "element-plus";
import { reactive, ref } from "vue";

import { cmsPage, cmsUpdate } from "@/api/modules/cms";
import ProTable from "@/components/ProTable/index.vue";
import { ColumnProps, ProTableInstance } from "@/components/ProTable/interface";

const proTable = ref<ProTableInstance>();
const getTableList = (params: any) => cmsPage("reports", params);

const statusEnum = [
  { label: "待处理", value: 0, tagType: "warning" },
  { label: "已处理", value: 1, tagType: "success" },
  { label: "已忽略", value: 2, tagType: "info" }
];

const columns = reactive<ColumnProps[]>([
  { type: "index", label: "#", width: 60 },
  { prop: "id", label: "ID", width: 80 },
  { prop: "target_type", label: "目标类型", width: 100 },
  { prop: "content_title", label: "关联内容", minWidth: 180, showOverflowTooltip: true },
  { prop: "reason", label: "举报原因", minWidth: 180, showOverflowTooltip: true },
  { prop: "reporter", label: "举报人", width: 130 },
  { prop: "status", label: "状态", width: 100, enum: statusEnum, search: { el: "select", props: { placeholder: "全部状态" } } },
  { prop: "handler", label: "处理人", width: 120, render: scope => <span>{scope.row.handler || "-"}</span> },
  { prop: "created_at", label: "举报时间", width: 160, render: scope => <span>{scope.row.created_at ? dayjs(scope.row.created_at).format("YYYY-MM-DD HH:mm") : "-"}</span> },
  { prop: "operation", label: "操作", fixed: "right", width: 140 }
]);

const dialogVisible = ref(false);
const saving = ref(false);
const current = ref<any>(null);
const handleForm = reactive({ status: 1, handle_note: "" });

const openHandle = (row: any) => {
  current.value = row;
  handleForm.status = 1;
  handleForm.handle_note = "";
  dialogVisible.value = true;
};

const submit = async () => {
  saving.value = true;
  try {
    await cmsUpdate("reports", current.value.id, { status: handleForm.status, handle_note: handleForm.handle_note });
    ElMessage.success("已处理");
    dialogVisible.value = false;
    proTable.value?.getTableList();
  } finally {
    saving.value = false;
  }
};
</script>

<style scoped lang="scss">
.handled-note {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
</style>