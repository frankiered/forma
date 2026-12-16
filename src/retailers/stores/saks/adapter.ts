import { openPageStore } from '@/retailers/open-page';

export default openPageStore({ id: 'saks', label: 'Saks Fifth Avenue', host: 'saksfifthavenue.com', item: /-(\d{8,})\.html/ });
