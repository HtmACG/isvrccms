import type { NextRequest } from 'next/server';
import { fail, ok } from '@/lib/http';
import { getSettings } from '@/lib/settings';
import { captchaRequiredFor } from '@/lib/login-guard';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const username = new URL(request.url).searchParams.get('username')?.trim() || '';
    const settings = await getSettings();
    return ok({ captchaRequired: username ? await captchaRequiredFor(username, settings) : Boolean(settings.captcha_enable && settings.captcha_login) });
  } catch (error) { return fail(error); }
}