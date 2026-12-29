<template>
  <el-dialog v-model="dialogVisible" title="修改密码" width="500px" draggable>
    <el-form ref="formRef" :model="form" :rules="rules" label-width="90px">
      <el-form-item label="当前密码" prop="currentPassword">
        <el-input v-model="form.currentPassword" type="password" show-password autocomplete="current-password" />
      </el-form-item>
      <el-form-item label="新密码" prop="newPassword">
        <el-input v-model="form.newPassword" type="password" show-password autocomplete="new-password" placeholder="至少 6 位" />
      </el-form-item>
      <el-form-item label="确认密码" prop="confirmPassword">
        <el-input v-model="form.confirmPassword" type="password" show-password autocomplete="new-password" />
      </el-form-item>
    </el-form>
    <template #footer>
      <span class="dialog-footer">
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="loading" @click="submit">确认</el-button>
      </span>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import type { ElForm } from "element-plus";
import { ElMessage } from "element-plus";
import { reactive, ref } from "vue";

import http from "@/api";

const dialogVisible = ref(false);
const loading = ref(false);
const formRef = ref<InstanceType<typeof ElForm>>();
const form = reactive({ currentPassword: "", newPassword: "", confirmPassword: "" });
const rules = {
  currentPassword: [{ required: true, message: "请输入当前密码", trigger: "blur" }],
  newPassword: [
    { required: true, message: "请输入新密码", trigger: "blur" },
    { min: 6, message: "新密码至少 6 位", trigger: "blur" }
  ],
  confirmPassword: [
    { required: true, message: "请再次输入新密码", trigger: "blur" },
    {
      validator: (_rule: any, value: string, callback: (e?: Error) => void) =>
        value === form.newPassword ? callback() : callback(new Error("两次输入的密码不一致")),
      trigger: "blur"
    }
  ]
};

const openDialog = () => {
  form.currentPassword = "";
  form.newPassword = "";
  form.confirmPassword = "";
  dialogVisible.value = true;
};

const submit = () => {
  formRef.value?.validate(async valid => {
    if (!valid) return;
    loading.value = true;
    try {
      await http.patch(`/me/password`, { currentPassword: form.currentPassword, newPassword: form.newPassword });
      ElMessage.success("密码已修改");
      dialogVisible.value = false;
    } finally {
      loading.value = false;
    }
  });
};

defineExpose({ openDialog });
</script>