import { openPageStore } from '@/retailers/open-page';

export default openPageStore({ id: 'nordstrom', label: 'Nordstrom', host: 'nordstrom.com', item: /\/s\/[^/]+\/(\d+)/ });
