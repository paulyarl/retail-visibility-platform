/**
 * The published demo storefront used by the homepage hero, the demo panel and
 * the public chrome's Demo nav item. One constant so the three can't drift;
 * swap the id here if the demo tenant changes.
 */
export const DEMO_TENANT_ID = 'tid-25we5qgj';
export const DEMO_STOREFRONT_ORIGIN = 'https://visibleshelf.com';
export const DEMO_STOREFRONT_PATH = `/tenant/${DEMO_TENANT_ID}`;
export const DEMO_STOREFRONT_URL = `${DEMO_STOREFRONT_ORIGIN}${DEMO_STOREFRONT_PATH}`;
