import type { MetadataRoute } from 'next';
import { serverEnv } from '@/src/server/env';

const baseUrl = serverEnv.appUrl.replace(/\/$/, '');

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: ['/api/', '/auth/'],
    },
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
