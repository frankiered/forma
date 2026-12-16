import { openPageStore } from '@/retailers/open-page';

export default openPageStore({ id: 'bloomingdales', label: 'Bloomingdale’s', host: 'bloomingdales.com', keep: ['ID'], item: /[?&]ID=(\d+)/ });
