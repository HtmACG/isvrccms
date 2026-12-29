<template>
  <div class="table-box">
    <ProTable ref="proTable" title="后台角色" :columns="columns" :request-api="getTableList" :pagination="false">
      <template #tableHeader>
        <el-button v-if="isSuper" type="primary" :icon="CirclePlus" @click="openDialog()">新增角色</el-button>
        <el-alert v-else type="info" :closable="false" title="角色管理仅超级管理员可编辑" />
      </template>
      <template #operation="scope">
        <template v-if="isSuper">
          <el-button type="primary" link :icon="EditPen" @click="openDialog(scope.row)">编辑</el-button>
          <el-button v-if="!scope.row.is_builtin" type="danger" link :icon="Delete" @click="remove(scope.row)">删除</el-button>
        </template>
        <span v-else>-</span>
      </template>
    </ProTable>

    <el-dialog v-model="dialogVisible" :title="form.id ? '编辑角色' : '新增角色'" width="640px" draggable>
      <el-form ref="formRef" :model="form" :rules="rules" label-width="90px">
        <el-form-item label="角色代码" prop="code">
          <el-input v-model="form.code" :disabled="!!form.id" placeholder="如 editor（唯一，创建后不可改）" />
        </el-form-item>
        <el-form-item label="角色名称" prop="name">
          <el-input v-model="form.name" placeholder="如 内容编辑" />
        </el-form-item>
        <el-form-item label="数据范围">
          <el-select v-model="form.data_scope">
            <el-option label="仅本人" value="self" />
            <el-option label="本部门" value="department" />
            <el-option label="全部" value="all" />
          </el-select>
        </el-form-item>
        <el-form-item label="功能权限">
          <el-checkbox v-model="allChecked" :indeterminate="indeterminate" @change="toggleAll">全部权限（*）</el-checkbox>
          <el-checkbox-group v-model="form.permissions" class="perm-group" @change="syncAll">
            <el-checkbox v-for="p in permOptions" :key="p.value" :value="p.value">{{ p.label }}</el-checkbox>
          </el-checkbox-group>
        </el-form-item>
        <el-form-item label="备注">
          <el-input v-model="form.remark" type="textarea" :rows="2" />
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

<script setup lang="tsx" name="systemRole">
import { CirclePlus, Delete, EditPen } from "@element-plus/icons-vue";
import type { ElForm } from "element-plus";
import { ElMessage } from "element-plus";
import { computed, reactive, ref } from "vue";

import { cmsCreate, cmsDelete, cmsList, cmsUpdate } from "@/api/modules/cms";
import ProTable from "@/components/ProTable/index.vue";
import { ColumnProps, ProTableInstance } from "@/components/ProTable/interface";
import { useHandleData } from "@/hooks/useHandleData";
import { useUserStore } from "@/stores/modules/user";

const userStore = useUserStore();
const isSuper = computed(() => (userStore.userInfo as any).role === "super");

const proTable = ref<ProTableInstance>();
const getTableList = () => cmsList("roles");

const permOptions = [
  { label: "内容查看", value: "content:view" },
  { label: "内容审核", value: "content:review" },
  { label: "编辑与恢复", value: "content:edit" },
  { label: "内容删除", value: "content:delete" },
  { label: "媒体库", value: "media" },
  { label: "私信监控", value: "message:view" },
  { label: "评论管理", value: "comment" },
  { label: "举报处理", value: "report" },
  { label: "留言墙", value: "bottle" },
  { label: "投票", value: "vote" },
  { label: "友链", value: "link" },
  { label: "用户管理", value: "user" },
  { label: "角色权限", value: "role" },
  { label: "站点设置", value: "setting" },
  { label: "实名审核", value: "realname" },
  { label: "认证证书", value: "cert" },
  { label: "操作日志", value: "log" },
  { label: "公告通知", value: "notify" }
];

const scopeName = (s: string) => (({ self: "仅本人", department: "本部门", all: "全部" }) as any)[s] || s;
const parsePerms = (raw: any): string[] => {
  if (Array.isArray(raw)) return raw;
  try {
    const p = JSON.parse(raw || "[]");
    return Array.isArray(p) ? p : [];
  } catch {
    return [];
  }
};

const columns = reactive<ColumnProps[]>([
  { type: "index", label: "#", width: 60 },
  { prop: "id", label: "ID", width: 70 },
  { prop: "name", label: "角色名称", minWidth: 130 },
  { prop: "code", label: "代码", width: 120 },
  { prop: "data_scope", label: "数据范围", width: 100, render: scope => <span>{scopeName(scope.row.data_scope)}</span> },
  {
    prop: "permissions",
    label: "权限",
    minWidth: 220,
    render: scope => {
      const perms = [...new Set(parsePerms(scope.row.permissions))];
      if (perms.includes("*")) return <el-tag size="small" type="danger">全部权限</el-tag>;
      if (!perms.length) return <span>-</span>;
      return (
        <div class="perm-tags">
          {perms.map(p => (
            <el-tag key={p} size="small" effect="plain">
              {permOptions.find(o => o.value === p)?.label || p}
            </el-tag>
          ))}
        </div>
      );
    }
  },
  { prop: "user_count", label: "成员数", width: 90 },
  { prop: "status", label: "状态", width: 90, render: scope => (scope.row.status ? <el-tag size="small" type="success">启用</el-tag> : <el-tag size="small" type="info">停用</el-tag>) },
  { prop: "operation", label: "操作", fixed: "right", width: 160 }
]);

const dialogVisible = ref(false);
const saving = ref(false);
const formRef = ref<InstanceType<typeof ElForm>>();
const form = reactive<any>({ id: 0, code: "", name: "", data_scope: "self", permissions: [] as string[], remark: "", sort: 0, status: 1 });
const rules = {
  code: [{ required: true, message: "请输入角色代码", trigger: "blur" }],
  name: [{ required: true, message: "请输入角色名称", trigger: "blur" }]
};

const allChecked = ref(false);
const indeterminate = computed(() => form.permissions.length > 0 && form.permissions.length < permOptions.length && !allChecked.value);
const toggleAll = (checked: any) => {
  form.permissions = checked ? ["*"] : [];
};
const syncAll = () => {
  allChecked.value = form.permissions.includes("*");
  if (allChecked.value) form.permissions = ["*"];
};

const openDialog = (row?: any) => {
  if (row) {
    // A-01：兼容旧「模块:动作」写法，归一成裸模块名再勾选，保存后统一为裸名
    const perms = [...new Set(parsePerms(row.permissions).flatMap(p => ["content", "content:*"].includes(p) ? permOptions.filter(o => o.value.startsWith("content:")).map(o => o.value) : [p]))];
    Object.assign(form, { ...row, permissions: perms.includes("*") ? ["*"] : perms, status: row.status ? 1 : 0 });
    allChecked.value = perms.includes("*");
  } else {
    Object.assign(form, { id: 0, code: "", name: "", data_scope: "self", permissions: [], remark: "", sort: 0, status: 1 });
    allChecked.value = false;
  }
  dialogVisible.value = true;
};

const save = () => {
  formRef.value?.validate(async valid => {
    if (!valid) return;
    saving.value = true;
    try {
      const body = {
        code: form.code,
        name: form.name,
        data_scope: form.data_scope,
        permissions: allChecked.value ? ["*"] : form.permissions.filter((p: string) => p !== "*"),
        remark: form.remark,
        sort: form.sort,
        status: form.status
      };
      if (form.id) await cmsUpdate("roles", form.id, body);
      else await cmsCreate("roles", body);
      ElMessage.success("已保存");
      dialogVisible.value = false;
      proTable.value?.getTableList();
    } finally {
      saving.value = false;
    }
  });
};

const remove = async (row: any) => {
  const done = await useHandleData((p: any) => cmsDelete("roles", p.id), { id: row.id }, `删除角色「${row.name}」`).catch(() => false);
  if (done) proTable.value?.getTableList();
};
</script>

<style scoped lang="scss">
.perm-group {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 16px;
  margin-top: 8px;
}
:deep(.perm-tags) {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
</style>