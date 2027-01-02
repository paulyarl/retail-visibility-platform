
const { chromium } = require('@playwright/test');

const routes = [
  ['entry', '/place/baraka-international-market-inc'],
  ['entry-shelf', '/place/baraka-international-market-inc?shelf=place%2Fcategory%2Fafrican-grocery-store'],
  ['category', '/place/category/african-grocery-store'],
  ['city', '/place/city/indianapolis-in'],
];
const out = 'C:/Users/pauly/AppData/Local/Temp/hallmark-captures';

(async () => {
  const browser = await chromium.launch({
    executablePath: 'C:/Users/pauly/AppData/Local/ms-playwright/chromium_headless_shell-1259/chrome-headless-shell-win64/chrome-headless-shell.exe',
    headless: true,
  });
  for (const [name, path] of routes) {
    for (const [label, width, height] of [['mobile', 390, 844], ['desktop', 1280, 900]]) {
      const page = await browser.newPage({ viewport: { width, height } });
      try {
        await page.goto(`http://localhost:3000${path}`, { waitUntil: 'networkidle', timeout: 45000 });
        await page.waitForTimeout(1500);
        await page.screenshot({ path: `${out}/${name}-${label}.png`, fullPage: true });
        console.log(`captured ${name}-${label}`);
      } catch (e) {
        console.error(`FAIL ${name}-${label}: ${e.message.split('\n')[0]}`);
      }
      await page.close();
    }
  }
  await browser.close();
})();
