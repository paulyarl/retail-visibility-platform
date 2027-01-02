
const { chromium } = require('@playwright/test');
const routes = [
  ['entry', '/place/asiaw-kii-grocery-store'],
  ['category', '/place/category/asian-grocery-store'],
];
const out = 'C:/Users/pauly/AppData/Local/Temp/hallmark-captures';
(async () => {
  const browser = await chromium.launch({
    executablePath: 'C:/Users/pauly/AppData/Local/ms-playwright/chromium_headless_shell-1259/chrome-headless-shell-win64/chrome-headless-shell.exe',
    headless: true,
  });
  for (const [name, path] of routes) {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    try {
      await page.goto(`http://localhost:3000${path}`, { waitUntil: 'networkidle', timeout: 45000 });
      await page.waitForTimeout(1500);
      await page.screenshot({ path: `${out}/${name}-mobile-v2.png`, fullPage: true });
      console.log(`captured ${name}-mobile-v2`);
    } catch (e) { console.error(`FAIL ${name}: ${e.message.split('\n')[0]}`); }
    await page.close();
  }
  await browser.close();
})();
