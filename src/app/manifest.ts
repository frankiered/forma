import type { MetadataRoute } from 'next';
import { BRAND } from '@/brand';

const png = (size: number, purpose: 'any' | 'maskable' = 'any') => ({ src: `/icons/f${purpose === 'maskable' ? '-maskable' : ''}-${size}.png`, sizes: `${size}x${size}`, type: 'image/png', purpose });

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/', name: BRAND.name, short_name: BRAND.name, description: BRAND.line, lang: 'en', start_url: '/', scope: '/', display: 'standalone', background_color: '#f7f2e8', theme_color: '#f7f2e8', categories: ['shopping', 'lifestyle'],
    icons: [png(192), png(512), png(512, 'maskable'), { src: '/icons/f.svg', sizes: 'any', type: 'image/svg+xml' }],
    shortcuts: [{ name: 'Saved', url: '/saved' }, { name: 'Wardrobe', url: '/wardrobe' }],
    share_target: { action: '/share', method: 'get', enctype: 'application/x-www-form-urlencoded', params: { title: 'title', text: 'text', url: 'url' } },
  };
}
