const { chromium } = require('playwright');

(async () => {
  // Point to your actual Edge profile directory
  const userDataDir = 'C:\\Users\\user\\AppData\\Local\\Microsoft\\Edge\\User Data\\Default';

  // Launch Edge with that profile
  const browser = await chromium.launchPersistentContext(userDataDir, {
    headless: false,   // show the browser
    channel: 'msedge'  // use Edge
  });

  const page = await browser.newPage();

  // Now LinkedIn should open already logged in
  await page.goto('https://www.linkedin.com');
  await page.waitForSelector('a.global-nav__primary-link--active', { timeout: 0 });
  console.log('Reached LinkedIn Home Page successfully');

  // Continue with your job search automation
  await page.goto('https://www.linkedin.com/jobs/');
  // ... rest of your script logic ...
})();
