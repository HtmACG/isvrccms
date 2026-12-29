<template>
  <div class="table-box">
    <ProTable ref="proTable" title="标签列表" :columns="columns" :request-api="getTableList" :pagination="false">
      <template #tableHeader>
        <el-button type="primary" :icon="CirclePlus" @click="openDialog()">新增标签</el-button>
      </template>
      <template #operation="scope">
        <el-button type="primary" link :icon="EditPen" @click="openDialog(scope.row)">编辑</el-button>
        <el-button type="danger" link :icon="Delete" @click="remove(scope.row)">删除</el-button>
      </template>
    </ProTable>

    <el-dialog v-model="dialogVisible" :title="form.id ? '编辑标签' : '新增标签'" width="480px" draggable>
      <el-form ref="formRef" :model="form" :rules="rules" label-width="90px">
        <el-form-item label="标签名称" prop="name">
          <el-input v-model="form.name" placeholder="标签名称" />
        </el-form-item>
        <el-form-item label="标识 slug">
          <el-input v-model="form.slug" placeholder="留空自动生成" />
        </el-form-item>
        <el-form-item label="热门标签">
          <el-switch v-model="form.is_hot" :active-value="1" :inactive-value="0" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="save">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="tsx" name="contentTag">
import { CirclePlus, Delete, EditPen } from "@element-plus/icons-vue";
import type { ElForm } from "element-plus";
import { ElMessage } from "element-plus";
import { reactive, ref } from "vue";

import { cmsCreate, cmsDelete, cmsList, cmsUpdate } from "@/api/modules/cms";
import ProTable from "@/components/ProTable/index.vue";
import { ColumnProps, ProTableInstance } from "@/components/ProTable/interface";
import { useHandleData } from "@/hooks/useHandleData";

const proTable = ref<ProTableInstance>();
const getTableList = () => cmsList("tags");

const columns = reactive<ColumnProps[]>([
  { type: "index", label: "#", width: 60 },
  { prop: "id", label: "ID", width: 80 },
  { prop: "name", label: "标签名称", minWidth: 160 },
  { prop: "slug", label: "标识", minWidth: 160 },
  { prop: "is_hot", label: "热门", width: 90, render: scope => (scope.row.is_hot ? <el-tag size="small" type="danger">热门</el-tag> : <span>-</span>) },
  { prop: "operation", label: "操作", fixed: "right", width: 160 }
]);

const dialogVisible = ref(false);
const saving = ref(false);
const formRef = ref<InstanceType<typeof ElForm>>();
const form = reactive<any>({ id: 0, name: "", slug: "", is_hot: 0 });
const rules = { name: [{ required: true, message: "请输入标签名称", trigger: "blur" }] };

const openDialog = (row?: any) => {
  Object.assign(form, row ? { ...row, is_hot: row.is_hot ? 1 : 0 } : { id: 0, name: "", slug: "", is_hot: 0 });
  dialogVisible.value = true;
};

const save = () => {
  formRef.value?.validate(async valid => {
    if (!valid) return;
    saving.value = true;
    try {
      const body = { name: form.name, slug: form.slug, is_hot: form.is_hot };
      if (form.id) await cmsUpdate("tags", form.id, body);
      else await cmsCreate("tags", body);
      ElMessage.success("已保存");
      dialogVisible.value = false;
      proTable.value?.getTableList();
    } finally {
      saving.value = false;
    }
  });
};

const remove = async (row: any) => {
  const done = await useHandleData((p: any) => cmsDelete("tags", p.id), { id: row.id }, `删除标签「${row.name}」`).catch(() => false);
  if (done) proTable.value?.getTableList();
};
</script>