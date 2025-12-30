const { chromium } = require('playwright');
const readline = require('readline');
const fs = require('fs');
const { answersDatabase, saveAnswer, handleNewQuestion, calculateSimilarity, getMostSimilarQuestion, normalizeAndTokenize } = require('./utils_Numeric.js');
const { answerDropDown, handleNewAnswerDropDown } = require('./utils_DropDown');
const { answerBinaryQuestions, handleNewQuestionBinary } = require('./utils_Binary.js');

// ================= CONFIGURATION =================
const CONFIG = {
  USE_EXISTING_BROWSER: true,
  DEBUG_PORT: 9222,
  EMAIL: 'wattsoneric1@gmail.com',
  PASSWORD: 'Vishal.qsv123',
  JOB_KEYWORD: 'Full Stack Developer',
  PHONE_NUMBER: '758507879',
  PHONE_COUNTRY: 'Kenya (+254)',
  RESUME_PATH: 'CURRICULUM VITAE.pdf',
  MAX_PARALLEL_TABS: 3,
  TAB_DELAY: 2000
};

console.log('\n' + '='.repeat(70));
console.log('LinkedIn Job Application Automation (Playwright)');
console.log('='.repeat(70));

if (CONFIG.USE_EXISTING_BROWSER) {
  console.log('\n⚠️  IMPORTANT: Make sure you have:');
  console.log('1. Opened Chrome with remote debugging enabled:');
  console.log('   chrome.exe --remote-debugging-port=9222');
  console.log('2. Logged into LinkedIn in that Chrome window');
  console.log('='.repeat(70) + '\n');
}

// ---------------- Numeric response HANDLER ----------------
async function answerNumericQuestions(page) {
  const questionElements = await page.$$('label.artdeco-text-input--label');
  for (let questionElement of questionElements) {
    const questionText = (await questionElement.textContent()) || '';
    console.log("Question:", questionText.trim());
    const inputId = await questionElement.getAttribute('for');
    if (!inputId) continue;
    const answerElement = await page.$(`#${inputId}`);

    const result = getMostSimilarQuestion(questionText.trim());
    let mostSimilarQuestion = null;
    let maxSimilarity = 0;

    if (result) {
      mostSimilarQuestion = result.mostSimilarQuestion;
      maxSimilarity = result.maxSimilarity;
    }

    let answer = null;
    if (mostSimilarQuestion && maxSimilarity > 0.7) {
      answer = answersDatabase[mostSimilarQuestion];
    } else {
      answer = await handleNewQuestion(questionText.trim());
    }

    if (answerElement && answer !== null) {
      try {
        await answerElement.fill(String(answer));
      } catch (e) {
        console.log(`Failed to fill answer for "${questionText.trim()}": ${e.message}`);
      }
    } else {
      console.log(`No answer found or no suitable question found for: "${questionText.trim()}".`);
    }
  }
}

// ---------------- RESPONSE HANDLER ----------------
// async function answerQuestions(page) {
//   await answerNumericQuestions(page);
//   await answerBinaryQuestions(page);
//   await answerDropDown(page);
// }

async function answerQuestions(page) {
  await answerNumericQuestions(page);
  await answerBinaryQuestions(page);

  try {
    await answerDropDown(page);
  } catch (err) {
    console.log('Warning: dropdown handler failed for this page. Continuing. Error:', err.message || err);
  }
}



async function handleNextOrReview(page) {
  let hasNextButton = true;

  while (hasNextButton) {
    try {
      const nextButton = await page.$('button[aria-label="Continue to next step"]');
      if (nextButton) {
        await nextButton.click();
        await page.waitForTimeout(3000);
        await answerQuestions(page);
      } else {
        hasNextButton = false;
      }
    } catch (error) {
      hasNextButton = false;
    }
  }

  try {
    const reviewButton = await page.$('button[aria-label="Review your application"]');
    if (reviewButton) {
      await reviewButton.click();
      console.log("Review button successfully clicked");

      const submitButton = await page.$('button[aria-label="Submit application"]');
      if (submitButton) {
        await submitButton.click();
        console.log("Submit button clicked");

        await page.waitForTimeout(5000);
        await page.waitForSelector('button[aria-label="Dismiss"]', { visible: true, timeout: 10000 }).catch(() => null);
        let modalButton = await page.$('button[aria-label="Dismiss"]');
        let attempts = 0;
        const maxAttempts = 10;

        while (attempts < maxAttempts && modalButton) {
          try {
            await modalButton.evaluate(b => b.click());
            console.log("Dismiss button clicked");
            break;
          } catch (error) {
            console.log(`Attempt ${attempts + 1} failed: ${error.message}`);
            attempts++;
            await page.waitForTimeout(500);
            modalButton = await page.$('button[aria-label="Dismiss"]');
          }
        }

        if (attempts === maxAttempts) {
          console.log("Failed to click the Dismiss button after multiple attempts.");
        }
      }
    }
  } catch (error) {
    console.log('Review button not found or failed to click:', error.message);
  }
}

// ---------------- Helper: fill phone ----------------
async function fillPhoneNumber(page, phoneNumber) {
  try {
    // Try exact label matches first
    const labelCandidates = ["Mobile phone number", "Phone", "Phone number", "Mobile phone"];
    for (const labelName of labelCandidates) {
      try {
        const inputElement = await page.getByLabel(labelName, { exact: true });
        if (inputElement) {
          await inputElement.fill(phoneNumber);
          console.log(`Filled ${labelName} with ${phoneNumber}`);
          return;
        }
      } catch (e) {
        // continue trying other labels
      }
    }

    // Fallback: try common input selectors
    const possibleInputs = await page.$$('input[type="tel"], input[name*="phone"], input[id*="phone"]');
    if (possibleInputs.length > 0) {
      try {
        await possibleInputs[0].fill(phoneNumber);
        console.log(`Filled fallback phone input with ${phoneNumber}`);
        return;
      } catch (e) {
        console.log('Fallback phone fill failed:', e.message);
      }
    }

    console.log("Phone input field not found.");
  } catch (error) {
    console.error("Error filling phone number:", error);
  }
}

// ---------------- Helper: get job name ----------------
async function getJobName(page) {
  try {
    const titleSelectors = [
      'h1.jobs-unified-top-card__job-title',
      'h1.topcard__title',
      'h1[class*="job-title"]',
      'h1'
    ];
    for (const sel of titleSelectors) {
      try {
        const el = await page.$(sel);
        if (el) {
          const text = (await el.textContent()) || '';
          const trimmed = text.trim();
          if (trimmed.length > 0) return trimmed;
        }
      } catch (e) {
        continue;
      }
    }
    // fallback to document title
    const docTitle = await page.title();
    return docTitle || 'Unknown Job';
  } catch (e) {
    return 'Unknown Job';
  }
}

// ---------------- Process single job in a tab ----------------
async function processJobInTab(context, jobUrl, jobIndex, pageNumber) {
  const page = await context.newPage();

  try {
    console.log(`\n[Tab ${jobIndex}] 🔄 Opening job in new tab...`);
    await page.goto(jobUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForTimeout(2000);

    // Check if already applied
    const alreadyApplied = await page.$('span.artdeco-inline-feedback__message:has-text("Applied")');
    if (alreadyApplied) {
      const jobName = await getJobName(page);
      console.log(`[Tab ${jobIndex}] ⏭️  Already applied to: ${jobName}. Skipping.`);
      await page.close();
      return { success: false, reason: 'already_applied' };
    }

    // Check for Easy Apply button
    let easyApplyButton;
    try {
      easyApplyButton = await page.waitForSelector('button.jobs-apply-button', { timeout: 5000 });
      const jobName = await getJobName(page);
      console.log(`[Tab ${jobIndex}] 📝 Applying to: ${jobName}`);
      await easyApplyButton.click();
    } catch (error) {
      console.log(`[Tab ${jobIndex}] ❌ No Easy Apply button found. Skipping.`);
      await page.close();
      return { success: false, reason: 'no_easy_apply' };
    }

    await page.waitForTimeout(3000);

    // Fill static data (email)
    try {
      const emailLabel = await page.$('label:has-text("Email address")') || await page.$('label:has-text("Email")');
      if (emailLabel) {
        const emailInputId = await emailLabel.getAttribute('for');
        if (emailInputId) {
          const emailEl = await page.$(`#${emailInputId}`);
          if (emailEl) {
            const tag = (await emailEl.evaluate(el => el.tagName)).toLowerCase();
            if (tag === 'select') {
              // try to select option that contains the email text
              const options = await emailEl.$$('option');
              for (const opt of options) {
                const val = (await opt.textContent()) || '';
                if (val.includes(CONFIG.EMAIL)) {
                  const valueAttr = await opt.getAttribute('value');
                  if (valueAttr) {
                    await emailEl.selectOption(valueAttr);
                    break;
                  }
                }
              }
            } else {
              await emailEl.fill(CONFIG.EMAIL);
            }
          }
        }
      }
    } catch (e) {
      console.log('Email fill error:', e.message);
    }

    // Phone country code (if select)
    try {
      const phoneCountryLabel = await page.$('label:has-text("Phone country code")');
      if (phoneCountryLabel) {
        const phoneCountryInputId = await phoneCountryLabel.getAttribute('for');
        if (phoneCountryInputId) {
          const phoneCountryEl = await page.$(`#${phoneCountryInputId}`);
          if (phoneCountryEl) {
            const tag = (await phoneCountryEl.evaluate(el => el.tagName)).toLowerCase();
            if (tag === 'select') {
              // try to find option that contains the country text
              const options = await phoneCountryEl.$$('option');
              for (const opt of options) {
                const val = (await opt.textContent()) || '';
                if (val.includes(CONFIG.PHONE_COUNTRY) || val.includes('+91')) {
                  const valueAttr = await opt.getAttribute('value');
                  if (valueAttr) {
                    await phoneCountryEl.selectOption(valueAttr);
                    break;
                  }
                }
              }
            } else {
              // if it's an input, fill it
              await phoneCountryEl.fill(CONFIG.PHONE_COUNTRY);
            }
          }
        }
      }
    } catch (e) {
      // ignore if not found
    }

    // Fill phone number
    await fillPhoneNumber(page, CONFIG.PHONE_NUMBER);
    await page.waitForTimeout(2000);

    // Answer questions and navigate
    await answerQuestions(page);
    await handleNextOrReview(page);

    console.log(`[Tab ${jobIndex}] ✅ Application completed!`);
    await page.close();
    return { success: true };

  } catch (error) {
    console.error(`[Tab ${jobIndex}] ❌ Error:`, error.message);
    await page.close();
    return { success: false, reason: 'error', error: error.message };
  }
}

// ---------------- Get job URLs from current page ----------------
async function getJobUrlsFromPage(page) {
  const jobUrls = [];

  try {
    await page.waitForSelector('//div[contains(@class,"display-flex job-card-container")]', { timeout: 10000 });
    const jobListings = await page.$$('//div[contains(@class,"display-flex job-card-container")]');

    for (let job of jobListings) {
      try {
        const jobLink = await job.$('a.job-card-list__title, a.job-card-list__link');
        if (jobLink) {
          const href = await jobLink.getAttribute('href');
          if (href) {
            const fullUrl = href.startsWith('http') ? href : `https://www.linkedin.com${href}`;
            jobUrls.push(fullUrl);
          }
        }
      } catch (e) {
        continue;
      }
    }
  } catch (e) {
    console.log('Error getting job URLs:', e.message);
  }

  return jobUrls;
}

// ---------------- Connect to existing browser ----------------
async function connectToExistingBrowser(debugPort) {
  console.log(`Attempting to connect to Chrome on port ${debugPort}...`);

  try {
    const browser = await chromium.connectOverCDP(`http://localhost:${debugPort}`);
    console.log('✅ Successfully connected to existing Chrome browser!');

    const contexts = browser.contexts();
    let context, page;

    if (contexts.length > 0) {
      context = contexts[0];
      const pages = context.pages();
      if (pages.length > 0) {
        page = pages[0];
      } else {
        page = await context.newPage();
      }
    } else {
      throw new Error('No browser context found');
    }

    return { browser, context, page };
  } catch (error) {
    console.error('\n❌ Failed to connect to Chrome!');
    console.error('Error:', error.message);
    console.log('\n📋 To fix this:');
    console.log('1. Close all Chrome windows');
    console.log('2. Open Command Prompt and run:');
    console.log('   "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe" --remote-debugging-port=9222');
    console.log('3. Log into LinkedIn in that Chrome window');
    console.log('4. Run this script again\n');
    throw error;
  }
}

// ---------------- Verify LinkedIn login ----------------
async function verifyLinkedInLogin(page) {
  console.log('Verifying LinkedIn login status...');

  try {
    await page.goto('https://www.linkedin.com/feed/', { timeout: 30000 });
    await page.waitForTimeout(3000);

    const selectors = [
      'nav.global-nav',
      'div.global-nav',
      'button[aria-label*="Start a post"]',
      'div.share-box-feed-entry'
    ];

    for (const selector of selectors) {
      try {
        const element = await page.$(selector);
        if (element) {
          console.log('✅ Already logged in to LinkedIn!');
          return true;
        }
      } catch (e) {
        continue;
      }
    }

    const currentUrl = page.url();
    if (currentUrl.includes('linkedin.com/feed') || currentUrl.includes('linkedin.com/mynetwork')) {
      console.log('✅ Login verified via URL!');
      return true;
    }

    console.log('❌ Not logged in to LinkedIn');
    return false;

  } catch (error) {
    console.error('Error verifying login:', error.message);
    return false;
  }
}

// ---------------- MAIN ----------------
(async () => {
  let browser, context, page;

  try {
    if (CONFIG.USE_EXISTING_BROWSER) {
      const connection = await connectToExistingBrowser(CONFIG.DEBUG_PORT);
      browser = connection.browser;
      context = connection.context;
      page = connection.page;

      const isLoggedIn = await verifyLinkedInLogin(page);
      if (!isLoggedIn) {
        console.log('\n⚠️  Please log into LinkedIn manually in your Chrome window.');
        console.log('Press Enter when you\'re logged in...');
        await new Promise(resolve => {
          const rl = readline.createInterface({
            input: process.stdin,
            output: process.stdout
          });
          rl.question('', () => {
            rl.close();
            resolve();
          });
        });
      }

    } else {
      console.log('Launching new browser...');
      browser = await chromium.launch({ headless: false });
      context = await browser.newContext();
      page = await context.newPage();

      console.log('Logging in to LinkedIn...');
      await page.goto('https://www.linkedin.com/login');
      await page.fill('input[name="session_key"]', CONFIG.EMAIL);
      await page.fill('input[name="session_password"]', CONFIG.PASSWORD);
      await page.click('button[type="submit"]');
      await page.waitForSelector('a.global-nav__primary-link--active', { timeout: 0 });
      console.log('✅ Login successful!');
    }

    // Navigate to Jobs page
    console.log('Navigating to Jobs page...');
    const searchUrl = `https://www.linkedin.com/jobs/search/?keywords=${encodeURIComponent(CONFIG.JOB_KEYWORD)}&f_AL=true`;
    await page.goto(searchUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
    console.log(`✅ Searched for: ${CONFIG.JOB_KEYWORD} with Easy Apply filter`);
    await page.waitForTimeout(5000);

    // Close any popups that might appear
    try {
      const dismissButtons = await page.$$('button[aria-label*="Dismiss"], button[data-test-modal-close-btn]');
      if (Array.isArray(dismissButtons) && dismissButtons.length > 0) {
        for (const btn of dismissButtons) {
          try {
            await btn.click();
            await page.waitForTimeout(500);
          } catch (e) {
            // ignore
          }
        }
      }
    } catch (e) {
      console.log('No popups to dismiss');
    }

    // Start applying jobs
    let currentPage = 1;
    let jobCounter = 0;

    while (true) {
      console.log(`\n📄 Navigating to page ${currentPage}`);

      try {
        await page.waitForSelector('//div[contains(@class,"display-flex job-card-container")]', { timeout: 10000 });
      } catch (e) {
        console.log('Waiting for job listings to load...');
        await page.waitForTimeout(5000);
      }

      const jobListings = await page.$$('//div[contains(@class,"display-flex job-card-container")]');
      const count = Array.isArray(jobListings) ? jobListings.length : 0;
      console.log(`📊 Number of jobs listed on page ${currentPage}: ${count}`);

      if (count === 0) {
        console.log(`No jobs found on page ${currentPage}. Exiting.`);
        break;
      }

      for (let job of jobListings) {
        jobCounter++;
        console.log(`\n🔄 Processing job ${jobCounter} on page ${currentPage}`);

        try {
          await job.click();
        } catch (e) {
          console.log('Failed to click job listing:', e.message);
          continue;
        }

        // Check already applied
        const alreadyApplied = await page.$('span.artdeco-inline-feedback__message:has-text("Applied")');
        if (alreadyApplied) {
          const jobName = await getJobName(page);
          console.log(`⏭️  Already applied to: ${jobName}. Skipping.`);
          continue;
        }

        // Try Easy Apply
        try {
          const easyApplyButton = await page.waitForSelector('button.jobs-apply-button', { timeout: 5000 });
          if (!easyApplyButton) {
            console.log('❌ No Easy Apply button found. Skipping this job.');
            continue;
          }
          await easyApplyButton.click();
        } catch (error) {
          console.log('❌ No Easy Apply button found. Skipping this job.');
          continue;
        }

        await page.waitForTimeout(3000);

        // Fill static fields
        try {
          const emailLabel = await page.$('label:has-text("Email address")') || await page.$('label:has-text("Email")');
          if (emailLabel) {
            const emailInputId = await emailLabel.getAttribute('for');
            if (emailInputId) {
              const emailEl = await page.$(`#${emailInputId}`);
              if (emailEl) {
                const tag = (await emailEl.evaluate(el => el.tagName)).toLowerCase();
                if (tag === 'select') {
                  const options = await emailEl.$$('option');
                  for (const opt of options) {
                    const val = (await opt.textContent()) || '';
                    if (val.includes(CONFIG.EMAIL)) {
                      const valueAttr = await opt.getAttribute('value');
                      if (valueAttr) {
                        await emailEl.selectOption(valueAttr);
                        break;
                      }
                    }
                  }
                } else {
                  await emailEl.fill(CONFIG.EMAIL);
                }
              }
            }
          }
        } catch (e) {
          console.log('Email fill error:', e.message);
        }

        // Phone country
        try {
          const phoneCountryLabel = await page.$('label:has-text("Phone country code")');
          if (phoneCountryLabel) {
            const phoneCountryInputId = await phoneCountryLabel.getAttribute('for');
            if (phoneCountryInputId) {
              const phoneCountryEl = await page.$(`#${phoneCountryInputId}`);
              if (phoneCountryEl) {
                const tag = (await phoneCountryEl.evaluate(el => el.tagName)).toLowerCase();
                if (tag === 'select') {
                  const options = await phoneCountryEl.$$('option');
                  for (const opt of options) {
                    const val = (await opt.textContent()) || '';
                    if (val.includes(CONFIG.PHONE_COUNTRY) || val.includes('+91')) {
                      const valueAttr = await opt.getAttribute('value');
                      if (valueAttr) {
                        await phoneCountryEl.selectOption(valueAttr);
                        break;
                      }
                    }
                  }
                } else {
                  await phoneCountryEl.fill(CONFIG.PHONE_COUNTRY);
                }
              }
            }
          }
        } catch (e) {
          console.log('Phone country code dropdown not found:', e.message);
        }

        // Fill phone number
        await fillPhoneNumber(page, CONFIG.PHONE_NUMBER);
        await page.waitForTimeout(3000);

        // Handle questions and review/submit
        await answerQuestions(page);
        await handleNextOrReview(page);
      }

      // Next page
      currentPage++;
      const nextPageButton = await page.$(`button[aria-label="Page ${currentPage}"]`);
      if (nextPageButton) {
        await nextPageButton.click();
        await page.waitForTimeout(5000);
        console.log(`Navigated to page ${currentPage}`);
      } else {
        console.log(`\n✅ No more pages found. Job application process complete!`);
        break;
      }
    }

  } catch (error) {
    console.error("\n❌ Script error:", error);
  } finally {
    if (browser && !CONFIG.USE_EXISTING_BROWSER) {
      await browser.close();
    } else if (CONFIG.USE_EXISTING_BROWSER) {
      console.log('\n✅ Automation finished. Your browser will remain open.');
    }
  }
})();
