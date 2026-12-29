import { redirect } from 'next/navigation';

export default async function SearchKeywordPage({ params }: { params: Promise<{ keyword: string }> }) {
  const { keyword } = await params;
  redirect(`/search?q=${encodeURIComponent(decodeURIComponent(keyword))}`);
}
