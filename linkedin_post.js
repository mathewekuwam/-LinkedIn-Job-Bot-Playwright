// linkedin_post.js
const { chromium } = require('playwright');

const CONFIG = {
  USE_EXISTING_BROWSER: true,
  DEBUG_PORT: 9222,
  // If you want to run with a fresh browser, set USE_EXISTING_BROWSER=false and provide credentials.
  USE_FRESH_BROWSER: false,
  EMAIL: '', // only used if USE_FRESH_BROWSER true
  PASSWORD: '', // only used if USE_FRESH_BROWSER true
  POST_TEXT: `Automating LinkedIn posts with Playwright — testing a small script to save time and keep my network updated. #automation #playwright`
};

async function connectToExistingBrowser(debugPort) {
  console.log(`Connecting to Chrome on port ${debugPort}...`);
  const browser = await chromium.connectOverCDP(`http://localhost:${debugPort}`);
  const contexts = browser.contexts();
  let context = contexts.length ? contexts[0] : await browser.newContext();
  const pages = context.pages();
  const page = pages.length ? pages[0] : await context.newPage();
  return { browser, context, page };
}

async function verifyLoggedIn(page) {
  try {
    await page.goto('https://www.linkedin.com/feed/', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForTimeout(2000);
    // Try a few selectors that indicate a logged-in feed
    const loggedInSelectors = [
      'button[aria-label*="Start a post"]',
      'div.share-box-feed-entry',
      'nav.global-nav'
    ];
    for (const sel of loggedInSelectors) {
      const el = await page.$(sel);
      if (el) return true;
    }
    return false;
  } catch (e) {
    return false;
  }
}

async function createTextPost(page, text) {
  console.log('Creating LinkedIn post...');
  // Ensure we're on feed
  await page.goto('https://www.linkedin.com/feed/', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(1500);

  // Open "Start a post" composer
  const startPostBtn = await page.$('button[aria-label="Start a post"], button:has-text("Start a post")');
  if (!startPostBtn) throw new Error('Start a post button not found. Are you logged in?');
  await startPostBtn.click();
  await page.waitForTimeout(800);

  // Find the editable textbox inside the composer
  // LinkedIn uses a contenteditable div with role="textbox"
  const editor = await page.waitForSelector('div[role="textbox"][contenteditable="true"], div[role="textbox"]', { timeout: 5000 });
  if (!editor) throw new Error('Post editor not found.');

  // Focus and type the post text (use fill via keyboard to preserve formatting)
  await editor.click();
  // Clear any placeholder content (just in case)
  await page.keyboard.press('Control+A');
  await page.keyboard.press('Backspace');
  // Type the text (you can also use clipboard paste if text is long)
  await editor.type(text, { delay: 20 });
  await page.waitForTimeout(500);

  // Click the Post button
  // There may be multiple buttons; prefer the one inside the composer modal
  const postButtonSelectors = [
    'div[role="dialog"] button[aria-label="Post"]',
    'div[role="dialog"] button:has-text("Post")',
    'button[aria-label="Post"]',
    'button:has-text("Post")'
  ];

  let posted = false;
  for (const sel of postButtonSelectors) {
    try {
      const btn = await page.$(sel);
      if (btn) {
        // Ensure button is enabled
        const disabled = await btn.getAttribute('disabled');
        if (!disabled) {
          await btn.click();
          posted = true;
          break;
        }
      }
    } catch (e) {
      // try next selector
    }
  }

  if (!posted) {
    // As a fallback, try pressing Ctrl+Enter inside the editor (sometimes works)
    try {
      await page.keyboard.down('Control');
      await page.keyboard.press('Enter');
      await page.keyboard.up('Control');
      posted = true;
    } catch (e) {
      // ignore
    }
  }

  if (!posted) throw new Error('Failed to click Post button.');

  // Wait a bit for the post to be submitted and composer to close
  await page.waitForTimeout(2000);
  console.log('Post submitted (or at least the action was triggered).');
}

(async () => {
  let browser, context, page;
  try {
    if (CONFIG.USE_EXISTING_BROWSER) {
      const conn = await connectToExistingBrowser(CONFIG.DEBUG_PORT);
      browser = conn.browser;
      context = conn.context;
      page = conn.page;

      const loggedIn = await verifyLoggedIn(page);
      if (!loggedIn) {
        console.log('Not logged in. Please log into LinkedIn in the connected Chrome window and press Enter to continue.');
        await new Promise(resolve => {
          const rl = require('readline').createInterface({ input: process.stdin, output: process.stdout });
          rl.question('', () => { rl.close(); resolve(); });
        });
      }
    } else {
      // Optional fresh browser flow (not recommended if you want to reuse existing logged-in session)
      browser = await chromium.launch({ headless: false });
      context = await browser.newContext();
      page = await context.newPage();
      await page.goto('https://www.linkedin.com/login');
      await page.fill('input[name="session_key"]', CONFIG.EMAIL);
      await page.fill('input[name="session_password"]', CONFIG.PASSWORD);
      await page.click('button[type="submit"]');
      await page.waitForNavigation({ waitUntil: 'networkidle' });
    }

    // Create the post
    await createTextPost(page, CONFIG.POST_TEXT);

  } catch (err) {
    console.error('Error:', err.message);
  } finally {
    // If you connected to an existing browser, leave it open. If you launched a fresh browser, close it.
    if (browser && !CONFIG.USE_EXISTING_BROWSER) {
      await browser.close();
    } else {
      console.log('Done. Browser left open (existing browser mode).');
    }
    process.exit(0);
  }
})();
