'use client';
import { useParams } from 'next/navigation';
import { AdminApp } from '@/components/admin/admin-app';

export default function Page() {
  const { slug } = useParams<{ slug?: string[] }>();
  return <AdminApp path={slug || []} />;
}
