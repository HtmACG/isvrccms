<template>
  <el-dialog v-model="dialogVisible" title="个人信息" width="500px" draggable>
    <el-descriptions :column="1" border>
      <el-descriptions-item label="头像">
        <el-avatar :size="48" :src="userInfo.avatar || undefined">{{ (userInfo.name || "U").slice(0, 1) }}</el-avatar>
      </el-descriptions-item>
      <el-descriptions-item label="昵称">{{ userInfo.nickname || userInfo.name }}</el-descriptions-item>
      <el-descriptions-item label="用户名">{{ userInfo.username }}</el-descriptions-item>
      <el-descriptions-item label="FUR ID">{{ userInfo.fur_id ?? userInfo.furId ?? "-" }}</el-descriptions-item>
      <el-descriptions-item label="系统角色">{{ roleText }}</el-descriptions-item>
      <el-descriptions-item label="后台角色">{{ userInfo.adminRole || "-" }}</el-descriptions-item>
    </el-descriptions>
    <template #footer>
      <el-button type="primary" @click="dialogVisible = false">关闭</el-button>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";

import { useUserStore } from "@/stores/modules/user";

const userStore = useUserStore();
const userInfo = computed(() => userStore.userInfo as any);
const roleText = computed(() => {
  const map: Record<string, string> = { super: "超级管理员", admin: "管理员", user: "普通用户" };
  return map[userInfo.value.role] || userInfo.value.role || "-";
});

const dialogVisible = ref(false);
const openDialog = () => {
  dialogVisible.value = true;
};

defineExpose({ openDialog });
</script>