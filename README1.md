# EasyApply-Automator (LinkedIn Job Bot with Playwright)

Automated the boring part of job hunting and taught a browser to do the heavy lifting.  
This script connects Playwright to an already‑open Chrome session, navigates to LinkedIn Jobs, filters for **Easy Apply**, and then clicks, fills, and submits applications where possible.

The fun bits are the edge cases: dropdowns that aren’t real `<select>`s, fields that change labels, and modals that appear only sometimes. Those are handled with robust selectors, fallbacks, and a tiny local database of answers so the bot “learns” common questions.  
When something can’t be auto‑answered, the script logs it and moves on—no infinite waits.  

**End result:** fewer manual clicks, consistent applications, and a lot less tedium. Not perfect, but it saves hours and shows where automation helps and where human judgment still wins.

---

## ✨ Features
- Connects to an existing Chrome session (`--remote-debugging-port=9222`)  
- Filters LinkedIn Jobs for **Easy Apply** postings  
- Auto‑fills static fields (email, phone, resume)  
- Handles numeric, binary, and dropdown questions with reusable utilities  
- Local answer database for “learning” common questions  
- Graceful fallback: logs unanswered questions and skips safely  
- Parallel tab support for multiple job applications  

---

## 🛠 Requirements

- **Node.js** (v16+ recommended)  
  ```bash
  node -v
npm (comes with Node.js)

bash
npm -v
Playwright

bash
npm install playwright
npx playwright install
Natural (NLP library)

bash
npm install natural
Chrome with remote debugging enabled:

bash
"C:\Program Files\Google\Chrome\Application\chrome.exe" --remote-debugging-port=9222
🚀 Instructions
Clone the repository

bash
git clone https://github.com/mathewekuwam/-LinkedIn-Job-Bot-Playwright.git
cd LinkedIn-Job-Bot-Playwright
Install dependencies

bash
npm install
Start Chrome with debugging enabled

bash
"C:\Program Files\Google\Chrome\Application\chrome.exe" --remote-debugging-port=9222
Log into LinkedIn manually in that Chrome window.

Run the script

bash
node send_application5.js
Watch it work

The bot will navigate to LinkedIn Jobs, filter for Easy Apply, and begin submitting applications.

If a question can’t be answered automatically, it will log the issue and skip gracefully.

⚠️ Notes
This script is for personal use only. Respect LinkedIn’s terms of service.

Automation can’t replace human judgment — review applications before submitting.

Edge cases may require manual intervention.

📌 Roadmap
Add support for more question types

Improve answer database persistence

Configurable job filters (location, experience level, etc.)

Code

---

👉 This version now has **Requirements + Instructions** clearly laid out. It’s ready to drop into your repo as `README.md`.  

Would you like me to also generate a **`.gitignore` file** tailored for Node.js/Playwright projects (ignoring `node_modules`, logs, and temp files) so your repo stays clean?