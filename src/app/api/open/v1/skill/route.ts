import type { NextRequest } from 'next/server';
import { skillResponse, apiOptions } from '@/lib/open-api';

export const dynamic = 'force-dynamic';

/** AI skill 说明：默认 JSON，?format=md 返回 Markdown */
export function GET(request: NextRequest) {
  return skillResponse(request);
}

export function OPTIONS() {
  return apiOptions();
}
