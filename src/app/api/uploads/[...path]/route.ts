import { serveUpload } from '@/lib/serve-upload';

export async function GET(request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  return serveUpload(request, (await params).path);
}
