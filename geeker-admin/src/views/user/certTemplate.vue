<template>
  <div class="table-box">
    <ProTable ref="proTable" title="认证模板" :columns="columns" :request-api="getTableList" :pagination="false">
      <template #tableHeader>
        <el-button type="primary" :icon="CirclePlus" @click="openDialog()">新增认证</el-button>
      </template>
      <template #operation="scope">
        <el-button type="primary" link :icon="EditPen" @click="openDialog(scope.row)">编辑</el-button>
        <el-button type="danger" link :icon="Delete" @click="remove(scope.row)">删除</el-button>
      </template>
    </ProTable>

    <el-dialog v-model="dialogVisible" :title="form.id ? '编辑认证模板' : '新增认证模板'" width="560px" draggable>
      <el-form ref="formRef" :model="form" :rules="rules" label-width="100px">
        <el-form-item label="认证名称" prop="name">
          <el-input v-model="form.name" placeholder="如：画师" />
        </el-form-item>
        <el-form-item label="标识 code" prop="code">
          <el-input v-model="form.code" :disabled="!!form.id" placeholder="如：illustrator（创建后不可改）" />
        </el-form-item>
        <el-form-item label="分类">
          <el-select v-model="form.category">
            <el-option label="领域达人" value="domain" />
            <el-option label="官方认证" value="official" />
          </el-select>
        </el-form-item>
        <el-form-item label="图标">
          <el-input v-model="form.icon" placeholder="如：ri:brush-line" class="w260" />
          <el-color-picker v-model="form.color" style="margin-left: 12px" />
        </el-form-item>
        <el-form-item label="说明">
          <el-input v-model="form.description" type="textarea" :rows="2" placeholder="认证简介" />
        </el-form-item>
        <el-form-item label="申请条件">
          <el-input v-model="form.requirement" type="textarea" :rows="3" placeholder="申请该认证需要满足的条件" />
        </el-form-item>
        <el-form-item label="需要凭证">
          <el-switch v-model="form.need_materials" :active-value="1" :inactive-value="0" />
        </el-form-item>
        <el-form-item label="排序">
          <el-input-number v-model="form.sort" :min="0" />
        </el-form-item>
        <el-form-item label="启用">
          <el-switch v-model="form.status" :active-value="1" :inactive-value="0" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="save">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="tsx" name="userCertTemplate">
import { CirclePlus, Delete, EditPen } from "@element-plus/icons-vue";
import type { ElForm } from "element-plus";
import { ElMessage } from "element-plus";
import { reactive, ref } from "vue";

import { cmsCreate, cmsDelete, cmsList, cmsUpdate } from "@/api/modules/cms";
import ProTable from "@/components/ProTable/index.vue";
import { ColumnProps, ProTableInstance } from "@/components/ProTable/interface";
import { useHandleData } from "@/hooks/useHandleData";

const proTable = ref<ProTableInstance>();
const getTableList = async (params: any) => {
  const res = await cmsList("cert-templates");
  let list = res.data || [];
  if (params.q) {
    const q = String(params.q).toLowerCase();
    list = list.filter((r: any) => [r.name, r.code, r.description].some(v => String(v || "").toLowerCase().includes(q)));
  }
  return { data: list };
};

const columns = reactive<ColumnProps[]>([
  { type: "index", label: "#", width: 60 },
  {
    prop: "name",
    label: "认证",
    minWidth: 180,
    search: { el: "input", key: "q", props: { placeholder: "认证名称 / 标识 / 说明" } },
    render: scope => (
      <div>
        <div>{scope.row.name}</div>
        <div style="font-size:12px;color:var(--el-text-color-secondary)">{scope.row.code}</div>
      </div>
    )
  },
  {
    prop: "category",
    label: "分类",
    width: 110,
    render: scope => (scope.row.category === "official" ? <el-tag size="small" type="warning">官方认证</el-tag> : <el-tag size="small" effect="plain">领域达人</el-tag>)
  },
  { prop: "description", label: "说明", minWidth: 200, showOverflowTooltip: true },
  { prop: "requirement", label: "申请条件", minWidth: 220, showOverflowTooltip: true },
  { prop: "need_materials", label: "凭证", width: 80, render: scope => <span>{scope.row.need_materials ? "需要" : "不需要"}</span> },
  { prop: "sort", label: "排序", width: 80 },
  { prop: "status", label: "状态", width: 90, render: scope => (scope.row.status ? <el-tag size="small" type="success">启用中</el-tag> : <el-tag size="small" type="info">停用</el-tag>) },
  { prop: "operation", label: "操作", fixed: "right", width: 160 }
]);

const dialogVisible = ref(false);
const saving = ref(false);
const formRef = ref<InstanceType<typeof ElForm>>();
const empty = { id: 0, name: "", code: "", category: "domain", icon: "", color: "#1677ff", description: "", requirement: "", need_materials: 1, sort: 0, status: 1 };
const form = reactive<any>({ ...empty });
const rules = {
  name: [{ required: true, message: "请输入认证名称", trigger: "blur" }],
  code: [{ required: true, message: "请输入标识 code", trigger: "blur" }]
};

const openDialog = (row?: any) => {
  Object.assign(form, row ? { ...row, need_materials: row.need_materials ? 1 : 0, status: row.status ? 1 : 0 } : { ...empty });
  dialogVisible.value = true;
};

const save = () => {
  formRef.value?.validate(async valid => {
    if (!valid) return;
    saving.value = true;
    try {
      const body = {
        name: form.name,
        code: form.code,
        category: form.category,
        icon: form.icon,
        color: form.color,
        description: form.description,
        requirement: form.requirement,
        need_materials: form.need_materials,
        sort: form.sort,
        status: form.status
      };
      if (form.id) await cmsUpdate("cert-templates", form.id, body);
      else await cmsCreate("cert-templates", body);
      ElMessage.success("已保存");
      dialogVisible.value = false;
      proTable.value?.getTableList();
    } finally {
      saving.value = false;
    }
  });
};

const remove = async (row: any) => {
  const done = await useHandleData((p: any) => cmsDelete("cert-templates", p.id), { id: row.id }, `删除认证模板「${row.name}」`).catch(() => false);
  if (done) proTable.value?.getTableList();
};
</script>

<style scoped>
.w260 {
  width: 260px;
}
</style>