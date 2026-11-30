import type { Metadata } from 'next';
import { EdgeAtlas } from './EdgeAtlas';

export const metadata: Metadata = { title: 'Edge Atlas · PER100' };

export default function EdgeAtlasPage() {
  return <EdgeAtlas />;
}
