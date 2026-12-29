<template>
  <div class="tf-page">
    <div class="tf-card">
      <div class="tf-head">
        <div class="tf-badge">
          <el-icon :size="24"><ShieldCheck /></el-icon>
        </div>
        <h2 class="tf-title">后台二步验证</h2>
        <p class="tf-desc">{{ descText }}</p>
      </div>

      <div v-if="!status" class="tf-loading">
        <el-icon class="is-loading" :size="20"><Loading /></el-icon>
        <span>正在获取二步验证状态…</span>
      </div>

      <template v-else>
        <!-- 未绑定身份验证器：首次进入引导绑定 -->
        <div v-if="!status.bound" class="tf-setup">
          <ol class="tf-steps">
            <li>在手机安装 Google Authenticator、Microsoft Authenticator 或 1Password 等身份验证器</li>
            <li>扫描下方二维码（或手动添加密钥）</li>
            <li>输入身份验证器显示的 6 位动态验证码完成绑定</li>
          </ol>
          <div v-if="setup" class="tf-qr-wrap">
            <img :src="setup.qr" alt="二步验证二维码" class="tf-qr" />
            <div class="tf-qr-side">
              <div class="tf-account">
                <span class="tf-label">账号</span>
                <span class="tf-value">{{ setup.account }}</span>
              </div>
              <div class="tf-secret">
                <span class="tf-label">密钥</span>
                <code class="tf-value tf-code">{{ setup.secret }}</code>
              </div>
              <div class="tf-qr-actions">
                <el-button size="small" @click="copySecret">{{ copied ? "已复制" : "复制密钥" }}</el-button>
                <el-button size="small" text :loading="setupLoading" @click="refreshSetup">重新生成二维码</el-button>
              </div>
            </div>
          </div>
        </div>

        <!-- 已绑定：输入当前动态码 -->
        <div v-else class="tf-bound-tip">
          <span class="tf-label">当前管理员</span>
          <span class="tf-value">{{ accountName }}</span>
        </div>

        <form class="tf-form" @submit.prevent="submit">
          <el-input
            v-model="code"
            class="tf-input"
            size="large"
            maxlength="6"
            inputmode="numeric"
            autocomplete="one-time-code"
            placeholder="请输入 6 位动态验证码"
            @input="onCodeInput"
          />
          <el-button type="primary" size="large" class="tf-submit" native-type="submit" :loading="submitting" :disabled="code.length !== 6">
            {{ status.bound ? "验证并进入后台" : "绑定并进入后台" }}
          </el-button>
        </form>

        <p v-if="error" class="tf-error">{{ error }}</p>
      </template>

      <div class="tf-foot">
        <button type="button" class="tf-link" @click="logout">退出当前账号</button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts" name="twoFactor">
import { computed, onMounted, ref } from "vue";
import { ElMessage } from "element-plus";
import { useRouter } from "vue-router";
import http from "@/api";
import { logoutApi } from "@/api/modules/login";
import { useUserStore } from "@/stores/modules/user";
import { exitToSiteLogin } from "@/utils/session";

const router = useRouter();
const userStore = useUserStore();

interface TwoFactorStatus {
  bound: boolean;
  verified: boolean;
  enforced: boolean;
  required: boolean;
  globalRequired: boolean;
}
interface SetupData {
  secret: string;
  otpauth: string;
  qr: string;
  issuer: string;
  account: string;
}

const status = ref<TwoFactorStatus | null>(null);
const setup = ref<SetupData | null>(null);
const code = ref("");
const error = ref("");
const submitting = ref(false);
const setupLoading = ref(false);
const copied = ref(false);

const base = ((import.meta.env.VITE_PUBLIC_PATH as string) || "/").replace(/\/?$/, "/");
const accountName = computed(() => {
  try {
    const raw = localStorage.getItem("geeker-user");
    const info = raw ? JSON.parse(raw)?.userInfo : null;
    return info?.username || setup.value?.account || "管理员";
  } catch {
    return "管理员";
  }
});
const descText = computed(() => {
  if (!status.value) return "正在校验后台访问权限";
  return status.value.bound ? "请输入身份验证器中当前显示的 6 位动态验证码" : "管理员已开启进入后台二步验证，请先绑定身份验证器";
});

const nextUrl = () => {
  try {
    return sessionStorage.getItem("admin_2fa_next") || `${base}#/home/index`;
  } catch {
    return `${base}#/home/index`;
  }
};

/** 校验通过后把内存里的二步验证状态置为已通过，再进入原目标页（路由守卫据此放行并初始化动态菜单） */
const enterAdmin = () => {
  const target = nextUrl();
  const info: any = userStore.userInfo || {};
  userStore.setUserInfo({ ...info, twoFactor: { ...(info.twoFactor || {}), enforced: true, bound: true, verified: true, required: false } });
  let routePath = "/home/index";
  const hashIdx = target.indexOf("#");
  if (hashIdx >= 0) routePath = target.slice(hashIdx + 1) || "/home/index";
  try {
    sessionStorage.removeItem("admin_2fa_next");
  } catch {
    /* 忽略 */
  }
  router.replace(routePath);
};

const refreshSetup = async () => {
  error.value = "";
  setupLoading.value = true;
  try {
    const { data } = await http.post<SetupData>("/admin/2fa/setup", {}, { loading: false });
    setup.value = data || null;
    code.value = "";
  } catch (e: any) {
    error.value = e?.message || e?.msg || "生成绑定二维码失败，请重试";
  } finally {
    setupLoading.value = false;
  }
};

const loadStatus = async () => {
  error.value = "";
  try {
    const { data } = await http.get<TwoFactorStatus>("/admin/2fa/status", {}, { loading: false, cancel: false });
    status.value = data || null;
    if (data?.verified) return enterAdmin();
    if (data && !data.bound) await refreshSetup();
  } catch (e: any) {
    error.value = e?.message || e?.msg || "获取二步验证状态失败，请刷新页面重试";
  }
};

const onCodeInput = (val: string) => {
  code.value = String(val || "")
    .replace(/\D/g, "")
    .slice(0, 6);
  error.value = "";
};

const copySecret = async () => {
  if (!setup.value?.secret) return;
  try {
    await navigator.clipboard.writeText(setup.value.secret);
    copied.value = true;
    setTimeout(() => (copied.value = false), 1500);
  } catch {
    error.value = "复制失败，请长按密钥手动复制";
  }
};

const submit = async () => {
  if (!status.value) return;
  if (!/^\d{6}$/.test(code.value)) {
    error.value = "请输入 6 位数字动态验证码";
    return;
  }
  error.value = "";
  submitting.value = true;
  try {
    const path = status.value.bound ? "/admin/2fa/verify" : "/admin/2fa/activate";
    await http.post(path, { code: code.value }, { loading: false, cancel: false });
    ElMessage.success(status.value.bound ? "二步验证通过" : "二步验证已绑定");
    enterAdmin();
  } catch (e: any) {
    error.value = e?.message || e?.msg || "验证失败，请重试";
    code.value = "";
  } finally {
    submitting.value = false;
  }
};

const logout = async () => {
  try {
    await logoutApi();
  } catch {
    /* 忽略 */
  }
  try {
    localStorage.removeItem("geeker-user");
  } catch {
    /* 忽略 */
  }
  exitToSiteLogin();
};

onMounted(loadStatus);
</script>

<style scoped lang="scss">
.tf-page {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px 16px;
  background: var(--el-fill-color-lighter, #f5f6f7);
  box-sizing: border-box;
}
.tf-card {
  width: 100%;
  max-width: 460px;
  background: var(--el-bg-color, #fff);
  border: 1px solid var(--el-border-color-light, #e4e7ed);
  border-radius: 8px;
  padding: 32px 28px 20px;
  box-sizing: border-box;
}
.tf-head {
  text-align: center;
  margin-bottom: 20px;
}
.tf-badge {
  width: 48px;
  height: 48px;
  margin: 0 auto 12px;
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--el-color-primary, #2563eb);
  background: var(--el-color-primary-light-9, #eff6ff);
}
.tf-title {
  margin: 0 0 6px;
  font-size: 18px;
  font-weight: 600;
  color: var(--el-text-color-primary, #303133);
}
.tf-desc {
  margin: 0;
  font-size: 13px;
  color: var(--el-text-color-secondary, #909399);
  line-height: 1.6;
}
.tf-loading {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 28px 0;
  font-size: 13px;
  color: var(--el-text-color-secondary, #909399);
}
.tf-steps {
  margin: 0 0 16px;
  padding-left: 18px;
  font-size: 13px;
  line-height: 1.9;
  color: var(--el-text-color-regular, #606266);
}
.tf-qr-wrap {
  display: flex;
  gap: 16px;
  padding: 14px;
  border: 1px solid var(--el-border-color-light, #e4e7ed);
  border-radius: 6px;
  background: var(--el-fill-color-lighter, #fafafa);
}
.tf-qr {
  width: 148px;
  height: 148px;
  flex-shrink: 0;
  border: 1px solid var(--el-border-color-light, #e4e7ed);
  background: #fff;
  border-radius: 4px;
}
.tf-qr-side {
  min-width: 0;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.tf-account,
.tf-secret,
.tf-bound-tip {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.tf-bound-tip {
  flex-direction: row;
  align-items: center;
  gap: 8px;
  margin-bottom: 16px;
  padding: 10px 12px;
  border: 1px solid var(--el-border-color-light, #e4e7ed);
  border-radius: 6px;
  background: var(--el-fill-color-lighter, #fafafa);
  font-size: 13px;
}
.tf-label {
  font-size: 12px;
  color: var(--el-text-color-secondary, #909399);
}
.tf-value {
  font-size: 13px;
  color: var(--el-text-color-primary, #303133);
  word-break: break-all;
}
.tf-code {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  letter-spacing: 0.5px;
}
.tf-qr-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: auto;
  .el-button + .el-button {
    margin-left: 0;
  }
}
.tf-form {
  margin-top: 18px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.tf-input :deep(.el-input__inner) {
  text-align: center;
  letter-spacing: 6px;
  font-size: 18px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}
.tf-submit {
  width: 100%;
}
.tf-error {
  margin: 12px 0 0;
  font-size: 13px;
  color: var(--el-color-danger, #f56c6c);
  text-align: center;
}
.tf-foot {
  margin-top: 18px;
  text-align: center;
}
.tf-link {
  border: none;
  background: none;
  padding: 0;
  font-size: 13px;
  color: var(--el-text-color-secondary, #909399);
  cursor: pointer;
  &:hover {
    color: var(--el-color-primary, #2563eb);
  }
}
</style>