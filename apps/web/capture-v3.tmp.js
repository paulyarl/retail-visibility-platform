
const { chromium } = require('@playwright/test');
const out = 'C:/Users/pauly/AppData/Local/Temp/hallmark-captures';
(async () => {
  const browser = await chromium.launch({
    executablePath: 'C:/Users/pauly/AppData/Local/ms-playwright/chromium_headless_shell-1259/chrome-headless-shell-win64/chrome-headless-shell.exe',
    headless: true,
  });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.goto('http://localhost:3000/place/asiaw-kii-grocery-store', { waitUntil: 'networkidle', timeout: 45000 });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${out}/entry-mobile-v3.png`, fullPage: true });
  console.log('captured v3');
  await browser.close();
})();
