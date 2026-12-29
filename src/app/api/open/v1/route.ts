import type { NextRequest } from 'next/server';
import { skillResponse, apiOptions } from '@/lib/open-api';

export const dynamic = 'force-dynamic';

/** 开放 API 根路径：默认返回 AI skill 说明 */
export function GET(request: NextRequest) {
  return skillResponse(request);
}

export function OPTIONS() {
  return apiOptions();
}
