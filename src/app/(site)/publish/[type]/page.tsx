'use client';
import { useParams } from 'next/navigation';
import { PublishEditor } from '@/components/publish-editor';

export default function PublishPage() {
  const { type } = useParams<{ type: string }>();
  const kind = type === 'video' ? 'video' : type === 'article' ? 'article' : type === 'work' ? 'work' : 'post';
  return <PublishEditor kind={kind} />;
}
