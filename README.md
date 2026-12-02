# G.T.A. — Gaining Traffic Awareness: setup guide

The site has two parts:

- **The website** (`index.html` + the `fonts` folder), hosted on GitHub Pages like Basecamp.
- **The G.T.A. Tracker**, a new Google Sheet with a small Apps Script that handles sign-in and saves progress. It is completely separate from Avalanche HQ and Basecamp.

Setup takes about 20 minutes.

---

## 1. Make the tracker sheet (10 min)

1. In Google Drive, make a new Google Sheet. Name it **G.T.A. Tracker**.
2. Click **Extensions → Apps Script**. Delete what's there, paste in all of `apps-script/Code.gs`, and click **Save** 💾.
3. In the function menu at the top, choose **setup** and click **Run**. Google will ask for permission. Click **Review permissions**, choose your account, then **Advanced → Go to (project name) → Allow**.
4. Go back to the sheet and refresh it. You'll now have these tabs: **Students, Settings, Log, Question Text, Summary, Questions**, plus a **G.T.A.** menu.

## 2. Add your students (5 min)

On the **Students** tab:

- Delete the two example rows (NeonRider, SunsetCruiser).
- Type each student's **Nickname** and **Class** (for example "Period 2"). Leave Student ID and PIN blank.
- Click **G.T.A. → Fill in missing IDs and PINs**. Every student gets an ID and a random 4-digit PIN. You can type your own PINs instead if you'd like.
- Row **T01 "Teacher"** is your own sign-in. **Change its PIN** from 0000. When you sign in as Teacher you see every built district, and nothing you do gets saved.
- To turn a student off, untick **Active**.

## 3. Put the tracker online (3 min)

1. In Apps Script, click **Deploy → New deployment**. Click the gear ⚙ and choose **Web app**.
2. Set **Execute as: Me** and **Who has access: Anyone**. Click **Deploy**.
3. Copy the **Web app URL** (it ends in `/exec`).

"Anyone" means the site can reach the script without students needing Google accounts. The script only ever gives out nicknames and each student's own progress, and only after they enter the right PIN.

## 4. Put the website online (5 min)

1. Open `index.html` in a text editor. Near the top of the script you'll find:
   `const API_URL = "";`
   Paste your web app URL between the quotes and save.
2. On GitHub, make a new repository (for example **gta**). Upload `index.html` and the `fonts` folder.
3. Go to **Settings → Pages → Branch: main → Save**. The site will be at `https://YOUR-NAME.github.io/gta/`.

---

## Opening districts as you teach

On the **Settings** tab, tick **Open to students** next to a district. Students see it the next time they load the page.

- This week only **Licensing District** is ticked.
- **Final Mission: Registry Run** is a separate box. When you open it, it only uses questions from the districts that are open. It runs 30 questions (or fewer if there aren't 30 yet), with the same 83% pass mark as the real test.
- All six districts are built. Each one has Mission Intel, flashcards, a sorting game, Rule or Myth, and a Mission Check. The question bank has 103 questions.

## What gets tracked

Every attempt adds a row to the **Log** tab:

| Column | What it tells you |
|---|---|
| Type / Activity | Reading time on Mission Intel, flashcards finished, sort game, Rule or Myth, Mission Check, Registry Run |
| Score / Out of / % | Result of that attempt |
| Seconds | Time spent |
| Mode | For Registry Runs: test mode or practice mode |
| Confidence | After each check, the student rates how ready they feel, from 1 (not yet) to 4 (test ready) |
| Reading tools | Read-aloud, dyslexia font, text size or full reading, if they were in use |
| Asked / Missed | Which questions came up and which ones they got wrong |

**G.T.A. → Refresh reports** rebuilds the two report tabs. They also refresh by themselves every hour.

- **Summary:** one row per student showing last active, minutes on the site, best check score per district, Registry Run attempts and best score, **"Last 2 runs passed"** (✔ Ready once their last two test-mode runs both pass), average confidence, and the reading tools they use. You can type the date in the **Real test passed** column on the Students tab when a student passes at the registry, and it shows up here.
- **Questions:** every question with how often it was asked and missed, sorted with the most-missed first. These are good ones to reteach.

## Adding videos and handouts

In `index.html`, near the top of the script:

- `VIDEOS`: add `{title:"…", url:"https://…", mins:5}` under the district.
- `MATERIALS` → Teaching Materials: add `{title:"…", url:"https://…", note:"…", tag:"Handout"}`.

## If you change Code.gs later

Use **Deploy → Manage deployments → ✏ Edit → Version: New version → Deploy**. This keeps the same URL. If you choose "New deployment" instead, you get a new URL and need to paste it into `index.html` again.

## Good to know

- Sign-ins last 6 hours, or until the student closes the browser tab. After 5 wrong PINs, that nickname has to wait 5 minutes.
- If the internet drops, results are kept in the browser and sent the next time it can reach the tracker.
- Opening `index.html` with no API_URL runs **preview mode**: no sign-in, every built district is visible, and nothing is saved.
