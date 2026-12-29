/** 主页背景纯前端/服务端共用常量与判定（不放服务端依赖，客户端可安全引用） */
export const DEFAULT_PROFILE_COVERS = ['/brand/covers/cover-1.svg', '/brand/covers/cover-2.svg', '/brand/covers/cover-3.svg'];

/** 纯色背景以「#RRGGBB」复用 users.cover 字段（免加列） */
export const COVER_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
export const isCoverColor = (v?: string | null) => COVER_COLOR_RE.test(String(v || ''));