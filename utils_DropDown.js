// utils_DropDown.js
const fs = require('fs');

const dropdownAnswersFilePath = './dropdown_response.json';
let dropdownAnswersDatabase = {};
if (fs.existsSync(dropdownAnswersFilePath)) {
  try {
    const data = fs.readFileSync(dropdownAnswersFilePath, 'utf8');
    dropdownAnswersDatabase = JSON.parse(data);
  } catch (e) {
    console.log('Failed to read dropdown_response.json, starting with empty DB.');
    dropdownAnswersDatabase = {};
  }
} else {
  fs.writeFileSync(dropdownAnswersFilePath, JSON.stringify(dropdownAnswersDatabase, null, 2));
}

async function safeSelectOption(selectHandle, optionLabelOrValue) {
  try {
    // Try selecting by label first
    await selectHandle.selectOption({ label: optionLabelOrValue, timeout: 3000 });
    return true;
  } catch (e) {
    try {
      // Try selecting by value
      await selectHandle.selectOption({ value: optionLabelOrValue, timeout: 3000 });
      return true;
    } catch (e2) {
      // Try selecting the first non-empty option as a last resort
      try {
        const options = await selectHandle.$$('option');
        for (const opt of options) {
          const text = (await opt.textContent()) || '';
          const val = await opt.getAttribute('value');
          if (text.trim().length > 0) {
            await selectHandle.selectOption(val || text);
            return true;
          }
        }
      } catch (e3) {
        // give up
      }
    }
  }
  return false;
}

async function answerDropDown(page) {
  // Candidate container selector for dropdown questions
  const dropdownQuestionSelector = 'div[data-test-text-entity-list-form-component], div.jobs-form__dropdown, div.jobs-easy-apply-form__field';

  const dropdownElements = await page.$$(dropdownQuestionSelector);
  if (!dropdownElements || dropdownElements.length === 0) return;

  for (const dropdownElement of dropdownElements) {
    try {
      // Try to get a human-friendly question label
      let questionText = '';
      try {
        const labelEl = await dropdownElement.$('label, span, p');
        if (labelEl) {
          questionText = (await labelEl.textContent()) || '';
          questionText = questionText.trim().replace(/\s+/g, ' ');
        }
      } catch (e) {
        questionText = '';
      }

      if (!questionText) questionText = 'Dropdown question';

      console.log('Dropdown Question:', questionText);

      // Try to find a native select inside the container
      const selectElement = await dropdownElement.$('select');

      if (selectElement) {
        // If we have a saved answer, try to apply it
        const saved = dropdownAnswersDatabase[questionText];
        if (saved) {
          const ok = await safeSelectOption(selectElement, saved);
          if (!ok) {
            console.log(`Could not apply saved dropdown answer for "${questionText}".`);
          }
          continue;
        }

        // No saved answer: try to pick a reasonable default (first non-empty option)
        try {
          const options = await selectElement.$$('option');
          let chosen = null;
          for (const opt of options) {
            const text = (await opt.textContent()) || '';
            const val = await opt.getAttribute('value');
            if (text.trim().length > 0 && !text.toLowerCase().includes('select')) {
              chosen = { label: text.trim(), value: val };
              break;
            }
          }
          if (chosen) {
            const ok = await safeSelectOption(selectElement, chosen.label || chosen.value);
            if (ok) {
              dropdownAnswersDatabase[questionText] = chosen.label || chosen.value;
              fs.writeFileSync(dropdownAnswersFilePath, JSON.stringify(dropdownAnswersDatabase, null, 2));
            } else {
              console.log(`Failed to select option for "${questionText}".`);
            }
          } else {
            console.log(`No suitable option found for "${questionText}".`);
          }
        } catch (e) {
          console.log(`Error handling native select for "${questionText}":`, e.message);
        }

        continue;
      }

      // If no native select, attempt to handle custom dropdowns
      // Click the container or a clickable child to open the dropdown
      try {
        // prefer clickable child
        const clickable = await dropdownElement.$('button, div[role="button"], [role="combobox"], .artdeco-dropdown__trigger');
        if (clickable) {
          await clickable.click().catch(() => {});
        } else {
          await dropdownElement.click().catch(() => {});
        }
      } catch (e) {
        // ignore
      }

      // Wait briefly for options to appear
      await page.waitForTimeout(300);

      // Try common option selectors and click the first visible option
      const optionSelectors = [
        'div[role="option"]',
        'li[role="option"]',
        '.artdeco-dropdown__item',
        '.jobs-form__dropdown-option',
        '.ember-view .dropdown-option',
        '.jobs-easy-apply-form__option'
      ];

      let clicked = false;
      for (const sel of optionSelectors) {
        const opt = await page.$(sel);
        if (opt) {
          try {
            await opt.click({ timeout: 2000 });
            clicked = true;
            break;
          } catch (e) {
            // try next selector
          }
        }
      }

      if (!clicked) {
        // As a last resort, try keyboard navigation
        try {
          await page.keyboard.press('ArrowDown');
          await page.keyboard.press('Enter');
          clicked = true;
        } catch (e) {
          // nothing else to do
        }
      }

      if (!clicked) {
        console.log(`Could not automatically answer custom dropdown for "${questionText}".`);
      } else {
        // Optionally save a generic marker so next time we try the same approach
        dropdownAnswersDatabase[questionText] = 'auto-chosen';
        fs.writeFileSync(dropdownAnswersFilePath, JSON.stringify(dropdownAnswersDatabase, null, 2));
      }

    } catch (err) {
      console.log('Dropdown handling error (non-fatal):', err.message || err);
      continue;
    }
  }
}

async function handleNewAnswerDropDown(questionText, page) {
  // Non-blocking fallback: return null so caller can decide what to do
  return null;
}

module.exports = {
  answerDropDown,
  handleNewAnswerDropDown
};
