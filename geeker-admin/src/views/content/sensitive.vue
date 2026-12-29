<template>
  <div class="table-box">
    <ProTable ref="proTable" title="敏感词库" :columns="columns" :request-api="getTableList" :pagination="false">
      <template #tableHeader>
        <el-button type="primary" :icon="CirclePlus" @click="dialogVisible = true">批量添加</el-button>
      </template>
      <template #operation="scope">
        <el-button type="danger" link :icon="Delete" @click="remove(scope.row)">删除</el-button>
      </template>
    </ProTable>

    <el-dialog v-model="dialogVisible" title="批量添加敏感词" width="520px" draggable>
      <el-input v-model="words" type="textarea" :rows="8" placeholder="每行一个，或用逗号分隔" />
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="save">添加</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="tsx" name="contentSensitive">
import { CirclePlus, Delete } from "@element-plus/icons-vue";
import dayjs from "dayjs";
import { ElMessage } from "element-plus";
import { reactive, ref } from "vue";

import { cmsCreate, cmsDelete, cmsList } from "@/api/modules/cms";
import ProTable from "@/components/ProTable/index.vue";
import { ColumnProps, ProTableInstance } from "@/components/ProTable/interface";
import { useHandleData } from "@/hooks/useHandleData";

const proTable = ref<ProTableInstance>();
const getTableList = () => cmsList("sensitive");

const columns = reactive<ColumnProps[]>([
  { type: "index", label: "#", width: 60 },
  { prop: "id", label: "ID", width: 90 },
  { prop: "word", label: "敏感词", minWidth: 200 },
  { prop: "created_at", label: "添加时间", width: 180, render: scope => <span>{scope.row.created_at ? dayjs(scope.row.created_at).format("YYYY-MM-DD HH:mm") : "-"}</span> },
  { prop: "operation", label: "操作", fixed: "right", width: 120 }
]);

const dialogVisible = ref(false);
const saving = ref(false);
const words = ref("");

const save = async () => {
  if (!words.value.trim()) return ElMessage.warning("请输入敏感词");
  saving.value = true;
  try {
    const res = await cmsCreate("sensitive", { words: words.value });
    ElMessage.success(res.msg || "已添加");
    words.value = "";
    dialogVisible.value = false;
    proTable.value?.getTableList();
  } finally {
    saving.value = false;
  }
};

const remove = async (row: any) => {
  const done = await useHandleData((p: any) => cmsDelete("sensitive", p.id), { id: row.id }, `删除敏感词「${row.word}」`).catch(() => false);
  if (done) proTable.value?.getTableList();
};
</script>