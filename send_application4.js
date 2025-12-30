const { chromium } = require('playwright');
const readline = require('readline');
const fs = require('fs');
const { answersDatabase, saveAnswer, handleNewQuestion, calculateSimilarity, getMostSimilarQuestion, normalizeAndTokenize } = require('./utils_Numeric.js');
const { answerDropDown, handleNewAnswerDropDown } = require('./utils_DropDown');
const { answerBinaryQuestions, handleNewQuestionBinary} = require('./utils_Binary.js');

// ================= CONFIGURATION =================
const CONFIG = {
  // Set to true to use existing Chrome browser, false to start new browser
  USE_EXISTING_BROWSER: true,
  
  // Remote debugging port (must match Chrome launch command)
  DEBUG_PORT: 9222,
  
  // Auto-login credentials (only used if USE_EXISTING_BROWSER is false)
  EMAIL: 'wattsoneric1@gmail.com',
  PASSWORD: 'Vishal.qsv123',
  
  // Job search configuration
  JOB_KEYWORD: 'Data Engineer',
  PHONE_NUMBER: '9390365005',
  PHONE_COUNTRY: 'India (+91)',
  
  // Resume path (optional)
  RESUME_PATH: 'Cashier Resume.pdf'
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

//------------------------------------------------1.Numeric response HANDLER-------------------------

async function answerNumericQuestions(page) {
  const questionElements = await page.$$('label.artdeco-text-input--label');
  for (let questionElement of questionElements) {
    const questionText = await questionElement.textContent();
    console.log("Question", questionText);
    const inputId = await questionElement.getAttribute('for');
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
      await answerElement.fill(answer);
    } else {
      console.log(`No answer found or no suitable question found for: "${questionText.trim()}".`);
    }
  }
}

// -------------------RESPONSE HANDLER---------------

async function answerQuestions(page){
  await answerNumericQuestions(page)
  await answerBinaryQuestions(page)
  await answerDropDown(page)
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
        await page.waitForSelector('button[aria-label="Dismiss"]', { visible: true });
        let modalButton = await page.$('button[aria-label="Dismiss"]');
        let attempts = 0;
        const maxAttempts = 10;

        while (attempts < maxAttempts) {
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

//--------- Main assist Functions--------------
async function fillPhoneNumber(page, phoneNumber) {
  try {
    let inputElement;

    try {
      let labelName = "Mobile phone number";
      inputElement = await page.getByLabel(labelName, { exact: true });
      await inputElement.fill(phoneNumber);
      console.log(`Filled ${labelName} with ${phoneNumber}`);
      return;
    } catch (error) {
      console.log("Mobile phone number input field not found, trying Phone label.");
    }

    try {
      let labelName = "Phone";
      inputElement = await page.getByLabel(labelName, { exact: true });
      await inputElement.fill(phoneNumber);
      console.log(`Filled ${labelName} with ${phoneNumber}`);
    } catch (error) {
      console.log("Phone input field not found.");
    }

  } catch (error) {
    console.error("Error filling phone number:", error);
  }
}

async function getJobName(page) {
  try {
    const jobNameElement = await page.$('//h1[contains(@class,"t-24 t-bold")]//a[1]');
    if (jobNameElement) {
      const jobName = await jobNameElement.textContent();
      return jobName.trim();
    } else {
      return "Unknown Job";
    }
  } catch (error) {
    console.error("Error extracting job name:", error);
    return "Unknown Job";
  }
}

// ========== NEW: Connect to existing browser ==========
async function connectToExistingBrowser(debugPort) {
  console.log(`Attempting to connect to Chrome on port ${debugPort}...`);
  
  try {
    const browser = await chromium.connectOverCDP(`http://localhost:${debugPort}`);
    console.log('✅ Successfully connected to existing Chrome browser!');
    
    // Get the default context and page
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

// ========== NEW: Verify LinkedIn login ==========
async function verifyLinkedInLogin(page) {
  console.log('Verifying LinkedIn login status...');
  
  try {
    // Navigate to LinkedIn feed
    await page.goto('https://www.linkedin.com/feed/', { timeout: 30000 });
    await page.waitForTimeout(3000);
    
    // Try multiple selectors to verify login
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
    
    // Check URL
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

//###########################-----------MAIN FUNCTION----------###############################
(async () => {
  let browser, context, page;
  
  try {
    // ========== Initialize browser based on configuration ==========
    if (CONFIG.USE_EXISTING_BROWSER) {
      // Connect to existing Chrome with remote debugging
      const connection = await connectToExistingBrowser(CONFIG.DEBUG_PORT);
      browser = connection.browser;
      context = connection.context;
      page = connection.page;
      
      // Verify login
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
      // Launch new browser and auto-login
      console.log('Launching new browser...');
      browser = await chromium.launch({ headless: false });
      context = await browser.newContext();
      page = await context.newPage();
      
      // Auto-login
      console.log('Logging in to LinkedIn...');
      await page.goto('https://www.linkedin.com/login');
      await page.fill('input[name="session_key"]', CONFIG.EMAIL);
      await page.fill('input[name="session_password"]', CONFIG.PASSWORD);
      await page.click('button[type="submit"]');
      await page.waitForSelector('a.global-nav__primary-link--active', { timeout: 0 });
      console.log('✅ Login successful!');
    }
  
    //---------------------------2.Go to Job Search-----------------------------------------------
    
    console.log('Navigating to Jobs page...');
    
    // Navigate directly to job search with keyword and Easy Apply filter
    const searchUrl = `https://www.linkedin.com/jobs/search/?keywords=${encodeURIComponent(CONFIG.JOB_KEYWORD)}&f_AL=true`;
    await page.goto(searchUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
    console.log(`✅ Searched for: ${CONFIG.JOB_KEYWORD} with Easy Apply filter`);
    await page.waitForTimeout(5000);
    
    // Close any popups that might appear
    try {
      const dismissButtons = await page.$('button[aria-label*="Dismiss"], button[data-test-modal-close-btn]');
      for (const btn of dismissButtons) {
        try {
          await btn.click();
          await page.waitForTimeout(1000);
        } catch (e) {
          // Ignore if button is not clickable
        }
      }
    } catch (e) {
      console.log('No popups to dismiss');
    }
    
    //------------------------------------3.Start Applying Jobs-----------------------------------------------
    
    let currentPage = 1;
    let jobCounter = 0;

    while (true) {
      console.log(`\n📄 Navigating to page ${currentPage}`);

      // Wait for job listings to load
      try {
        await page.waitForSelector('//div[contains(@class,"display-flex job-card-container")]', { timeout: 10000 });
      } catch (e) {
        console.log('Waiting for job listings to load...');
        await page.waitForTimeout(5000);
      }

      const jobListings = await page.$('//div[contains(@class,"display-flex job-card-container")]');
      console.log(`📊 Number of jobs listed on page ${currentPage}: ${jobListings.length}`);

      if (jobListings.length === 0) {
        console.log(`No jobs found on page ${currentPage}. Exiting.`);
        break;
      }

      // Start applying jobs in Current Page
      for (let job of jobListings) {
        
        jobCounter++;
        console.log(`\n🔄 Processing job ${jobCounter} on page ${currentPage}`);
        await job.click();
        
        //----------------------------------CASE 1: ALREADY APPLIED----------------
        
        const alreadyApplied = await page.$('span.artdeco-inline-feedback__message:has-text("Applied")');
        if (alreadyApplied) { 
          const jobName = await getJobName(page);
          console.log(`⏭️  Already applied to: ${jobName}. Skipping.`);
          continue;
        }
        
        //----------------------------------CASE 2: NOT EASY APPLY---------------
        
        let easyApplyButton;

        try {
          easyApplyButton = await page.waitForSelector('button.jobs-apply-button', { timeout: 5000 });
          await easyApplyButton.click();
        } catch(error) {
          console.log('❌ No Easy Apply button found. Skipping this job.');
          continue;
        }

        //----------------------------------CASE 3: APPLYING NOW ------------------
        
        await page.waitForTimeout(3000);

        // -------------- Fill the Static Data ------------------- 
     
        // 1.Check for both possible email labels and select the email address
        const emailLabel = await page.$('label:has-text("Email address")') || await page.$('label:has-text("Email")');
        if (emailLabel) {
          const emailInputId = await emailLabel.getAttribute('for');
          await page.selectOption(`#${emailInputId}`, CONFIG.EMAIL);
        }

        // 2.Attempt to select the phone country code from the dropdown
        try {
          const phoneCountryLabel = await page.$('label:has-text("Phone country code")');
          if (phoneCountryLabel) {
            const phoneCountryInputId = await phoneCountryLabel.getAttribute('for');
            await page.selectOption(`#${phoneCountryInputId}`, CONFIG.PHONE_COUNTRY);
          }
        } catch (error) {
          console.log('Phone country code dropdown not found:', error.message);
        }

        // 3.Check for both possible phone labels and fill in the phone number
        await fillPhoneNumber(page, CONFIG.PHONE_NUMBER);

        await page.waitForTimeout(3000);

        // Handles all Templates Questions
        await answerQuestions(page);
        await handleNextOrReview(page); // recursive answers questions until it reaches review

      }
      
      // Move to the next page if available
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