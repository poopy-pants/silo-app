/**
 * Where people get the browser extension. Silo says nothing about it until both stores have it:
 * put both addresses in, and the next release shows it once on a card, and for good in Settings › Importing.
 */
export const STORES = {
  chrome: '',
  firefox: '',
};
export const inStores = () => !!STORES.chrome && !!STORES.firefox;
