import { ApiError } from './http';
import { numeric, truthy, type RawSettings } from './settings';

/** 统一密码策略：最小长度 + 复杂度（字母与数字组合），注册 / 找回密码 / 修改密码 / 后台重置共用 */
export function assertPasswordPolicy(password: string, settings: RawSettings, label = '密码') {
  const min = Math.max(6, numeric(settings.password_min_length, 6));
  if (password.length < min) throw new ApiError(400, `${label}至少 ${min} 位`, 'bad_request');
  if (truthy(settings.password_complex, false) && !(/[a-zA-Z]/.test(password) && /\d/.test(password))) {
    throw new ApiError(400, `${label}需同时包含字母和数字`, 'bad_request');
  }
}