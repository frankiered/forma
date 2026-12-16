import { openPageStore } from '@/retailers/open-page';

export default openPageStore({ id: 'neimanmarcus', label: 'Neiman Marcus', host: 'neimanmarcus.com', item: /-(prod\d+)(?:$|\?)/ });
