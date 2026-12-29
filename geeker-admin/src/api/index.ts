import axios, { AxiosError, AxiosInstance, AxiosRequestConfig, AxiosResponse, InternalAxiosRequestConfig } from "axios";
import { ElMessage } from "element-plus";

import { ResultData } from "@/api/interface";
import { showFullScreenLoading, tryHideFullScreenLoading } from "@/components/Loading/fullScreen";
import { ResultEnum } from "@/enums/httpEnum";
import router from "@/routers";
import { useUserStore } from "@/stores/modules/user";
import { exitToSiteLogin } from "@/utils/session";

import { AxiosCanceler } from "./helper/axiosCancel";
import { checkStatus } from "./helper/checkStatus";

export interface CustomAxiosRequestConfig extends InternalAxiosRequestConfig {
  loading?: boolean;
  cancel?: boolean;
  inlineError?: boolean;
}

const config = {
  // 默认地址请求地址，可在 .env.** 文件中修改
  baseURL: import.meta.env.VITE_API_URL as string,
  // 设置超时时间
  timeout: ResultEnum.TIMEOUT as number,
  // 跨域时候允许携带凭证
  withCredentials: true
};

let csrf: Promise<string> | undefined;
function csrfToken() {
  return csrf ??= fetch("/api/auth/csrf", { credentials: "same-origin", cache: "no-store" })
    .then(async response => {
      const { token } = await response.json();
      if (!response.ok || !/^[a-f0-9]{64}$/.test(token)) throw new Error("请求验证失败");
      return token as string;
    })
    .catch(error => {
      csrf = undefined;
      throw error;
    });
}

const axiosCanceler = new AxiosCanceler();

class RequestHttp {
  service: AxiosInstance;
  public constructor(config: AxiosRequestConfig) {
    // instantiation
    this.service = axios.create(config);

    /**
     * @description 请求拦截器
     * 客户端发送请求 -> [请求拦截器] -> 服务器
     * token校验(JWT) : 接受服务器返回的 token,存储到 vuex/pinia/本地储存当中
     */
    this.service.interceptors.request.use(
      async (config: CustomAxiosRequestConfig) => {
        if (!/^(get|head|options)$/i.test(config.method || "get")) {
          config.headers.set("X-CSRF-Token", await csrfToken());
        }
        // 重复请求不需要取消，在 api 服务中通过指定的第三个参数: { cancel: false } 来控制
        config.cancel ??= true;
        if (config.cancel) axiosCanceler.addPending(config);
        // 当前请求不需要显示 loading，在 api 服务中通过指定的第三个参数: { loading: false } 来控制
        config.loading ??= true;
        if (config.loading) showFullScreenLoading();
        // IsvrcCMS 后端使用 HttpOnly Cookie 会话鉴权，无需携带 token 请求头
        return config;
      },
      (error: AxiosError) => {
        return Promise.reject(error);
      }
    );

    /**
     * @description 响应拦截器
     *  服务器换返回信息 -> [拦截统一处理] -> 客户端JS获取到信息
     */
    this.service.interceptors.response.use(
      (response: AxiosResponse & { config: CustomAxiosRequestConfig }) => {
        const { data, config } = response;

        const userStore = useUserStore();
        axiosCanceler.removePending(config);
        if (config.loading) tryHideFullScreenLoading();
        // IsvrcCMS 后端响应格式为 { code, message, data }，统一映射为 Geeker 的 { code, msg, data }
        if (data && data.msg === undefined && data.message !== undefined) data.msg = data.message;
        // 登录失效
        if (data.code == ResultEnum.OVERDUE || data.code == 401) {
          userStore.setToken("");
          exitToSiteLogin();
          ElMessage.error(data.msg);
          return Promise.reject(data);
        }
        // 全局错误信息拦截（防止下载文件的时候返回数据流，没有 code 直接报错）
        if (data.code && data.code !== ResultEnum.SUCCESS) {
          ElMessage.error(data.msg);
          return Promise.reject(data);
        }
        // 成功请求（在页面上除非特殊情况，否则不用处理失败逻辑）
        return data;
      },
      async (error: AxiosError) => {
        if (error.response?.status === 403) csrf = undefined;
        const { response } = error;
        const config = error.config as CustomAxiosRequestConfig | undefined;
        if (config?.loading) tryHideFullScreenLoading();
        if (config?.inlineError && response?.status !== 401 && response?.status !== 428) {
          return Promise.reject(response?.data ?? error);
        }
        // 请求超时 && 网络错误单独判断，没有 response
        if (error.message.indexOf("timeout") !== -1) ElMessage.error("请求超时！请您稍后重试");
        if (error.message.indexOf("Network Error") !== -1) ElMessage.error("网络错误！请您稍后重试");
        // IsvrcCMS 后端错误也返回 JSON（{ code, message }），优先展示后端错误信息
        if (response) {
          const data = response.data as { code?: number; message?: string; msg?: string } | undefined;
          if (data && typeof data === "object" && data.message !== undefined) data.msg = data.message;
          if (response.status === 401) {
            const userStore = useUserStore();
            userStore.setToken("");
            exitToSiteLogin();
          }
          // 428：后台二步验证未通过（全局开启或本人已绑定），静默跳转到二步验证页，不弹错误提示
          if (response.status === 428) {
            if (router.currentRoute.value.path !== "/two-factor") {
              try {
                sessionStorage.setItem("admin_2fa_next", window.location.pathname + window.location.hash);
              } catch {
                /* 忽略 */
              }
              // 同步把缓存里的二步验证状态标记为未通过，否则路由守卫会用旧状态把 /two-factor 再弹回首页
              const userStore = useUserStore();
              const info: any = userStore.userInfo || {};
              userStore.setUserInfo({ ...info, twoFactor: { ...(info.twoFactor || {}), enforced: true, verified: false, required: true } });
              router.replace("/two-factor");
            }
            return Promise.reject(data ?? error);
          }
          if (data?.message) ElMessage.error(data.message);
          else checkStatus(response.status);
          // 服务器结果都没有返回(可能服务器错误可能客户端断网)，断网处理:可以跳转到断网页面
          if (!window.navigator.onLine) router.replace("/500");
          return Promise.reject(data ?? error);
        }
        if (!window.navigator.onLine) router.replace("/500");
        return Promise.reject(error);
      }
    );
  }

  /**
   * @description 常用请求方法封装
   */
  get<T>(url: string, params?: object, _object = {}): Promise<ResultData<T>> {
    return this.service.get(url, { params, ..._object });
  }
  post<T>(url: string, params?: object | string, _object = {}): Promise<ResultData<T>> {
    return this.service.post(url, params, _object);
  }
  put<T>(url: string, params?: object, _object = {}): Promise<ResultData<T>> {
    return this.service.put(url, params, _object);
  }
  patch<T>(url: string, params?: object | string, _object = {}): Promise<ResultData<T>> {
    return this.service.patch(url, params, _object);
  }
  delete<T>(url: string, params?: any, _object = {}): Promise<ResultData<T>> {
    return this.service.delete(url, { params, ..._object });
  }
  download(url: string, params?: object, _object = {}): Promise<BlobPart> {
    return this.service.post(url, params, { ..._object, responseType: "blob" });
  }
}

export default new RequestHttp(config);
