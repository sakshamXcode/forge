# How to use Forge

## What Forge is
Forge is a study system that runs on your own computer. Every day you do three things, in order:
**Learn** (short lessons with videos), **Build** (a real feature in your project, written in Forge itself and checked automatically) and
**Assess** (three rounds of questions, easy to hard). Finishing all three completes the day and unlocks the next one.
A mentor (Claude) watches your progress, reviews your work every night and can change the plan for you.

Forge runs in the background at http://127.0.0.1:8770 and starts with your computer. Nothing is shared online
except your project's code (pushed to your GitHub) and the alerts you choose (Telegram).

## Opening Forge
- Double-click the **Forge** icon on the desktop, press **Ctrl + Alt + F**, or search "Forge" in the Start menu.
  It opens in its own window and starts the server first if it isn't running.
- Or open http://127.0.0.1:8770 in any browser.
- If you ever see "server offline", use the desktop icon - it starts Forge again.

## Your day
- The **Today** page shows the **day clock**: the time left before today's work is judged (the day ends at 04:00,
  so late-night study still counts for "today").
- Under the clock is today's rhythm: morning brief, evening nudge, final call, commit & push and day close.
  Gold marks what comes next. Each one also arrives on your phone if Telegram is connected.
- Further down, **Today step by step** walks you through the day and shows where you are (Learn, Build or Assess).
  Click a stop to go there, or **Replay** to watch it again.
- The **gold button** always leads to the next thing to do. When the day's target is reached, the clock makes way for "Day 3 is done",
  and you can stop there or start the next day early.
- If you miss a day, Today says how many days you are behind. **Accept the delay** counts from today again (your finish date moves),
  **Plan it with me** asks the Mentor for a way to catch up.

- **Ready to explain** shows the resume line of the day, the interview questions that are due, and your commits of the last week.
- Behind every page is a live Earth: white land, golden water. It keeps turning while you move between pages, and slows down when
  you read or switch to another window, to go easy on the battery.

## Questions before you come in
- Once a study day, the first time you open Forge, the Mentor asks **three questions from the lectures you have
  finished**, old and new. Forge opens when all of them are right. It starts three days after the first round you pass.
- One you missed before comes first. The others go through **all your lectures so far**: the one you have not seen for longest, then the
  newest. The more days you finish, the more there is to go through, so choose five or seven questions later on.
- **A wrong answer is no dead end.** You read why, and the same question returns before you go in. It also comes back in the next days.
- Keys **1** to **6** choose, **Enter** answers. For an answer you type over several lines, use **Ctrl + Enter**.
- It never interrupts you: nobody is asked in a Focus session, or within an hour of the last thing they did in Forge.
- Change how often, how many and which lectures in **Settings → Schedule**, or tell the Mentor, for example "ask me five questions every day".

## Fuel
- **Fuel** is a full-screen show with **your own photos**: a line written for each picture, then verses, dialogues and short
  stories from the Bhagavad Gita, the Upanishads, the Mahabharata, the Ramayana and the Greeks, each with one line about today's work.
- It plays the first time you open Forge each day (switch that off on the Fuel page), and any time from the Fuel tab, the
  **Fuel me** button on Today, or by telling the Mentor bar "motivate me".
- The buttons at the bottom go back, on and pause; the keys **←**, **→** and **Space** do the same. The heart saves a story.
  **Skip to work** or **Esc** closes it. After 23:00 the show is shorter.
- Your photos live in `media/p` with their lines in `media/photos.json`. To add one, put the photo in the list in
  `media/portraits.spec.json` and run `python tools/media/portraits.py <folder> media/portraits.spec.json`, or ask the Mentor to do it.

## Learn and Build
**Learn and Build** is one page with two views. Switch between them at the top: **Read** shows the lessons with the mission below them,
**Code** shows the mission and the lessons next to your code. You do not need another editor.

### Read: the lessons
- Each day has about three lessons: why it matters, the explanation, videos to watch, resources to read and a short practice.
- **Run the code in the lesson:** Python and JavaScript examples have a **Run** button. Click the code to change it and run it again;
  **Reset** brings the original back.
- **On your resume** at the end of a lesson shows where you used this yourself, and up to three questions an interviewer would ask about it.
- **Did not get something at once, or sure you will forget it?** Select it and press **Add to notes**. More under **Notes** below.
- **My notes** under each lesson saves as you type.
- **Mark as done. Next lesson** at the end of each lesson ticks it off and takes you on. The list at the right shows your progress,
  and **Continue** at the top jumps to the first unfinished lesson.
- Use the day selector in the page header to revisit past days or look at the next day.

### Code: the mission, your files and the Mentor side by side
- **Left, the steps.** Each step says what you are building and why, what goes in and what comes out, what to do one after the other, when it is finished and
  what is **easy to get wrong**. Under **Stuck?** the hints open one at a time, from a nudge to nearly there, and **Look at my code** asks the Mentor. The Mentor writes these explanations once a day, for your own code as it is now.
  **Explain it again** writes one step anew, with your own question if you want.
- **From a step to the lesson.** Under **You need this from the lesson** each button opens a small window with the exact passage that the step needs, marked. Your code stays
  where it is. **Esc** closes the window, and **Open the whole lesson** shows it in the left column.
- **Middle, your project.** This is the editor of VS Code, working on your real project folder. It completes names, explains what is under the pointer and
  underlines mistakes in Python and TypeScript while you type. Every change is **saved by itself**. **Ctrl + P** opens a file by its name.
- If a file was changed somewhere else at the same moment, Forge asks which version to keep. It never throws one away without asking.
- **Files** lists the whole project. Make, rename or remove files there. A removed file can be brought back with **Undo**.
- **Below the code** are **Terminal** (a real one, in your project, with its Python environment switched on), **Checks** and **Git**.
  **Run this file** above the code runs the file you are in. A line under the code says what is wrong where you are, and the Mentor can explain it.
- **Right, the Mentor.** It sees the step you are on, your file, the line you are at, the problems in it and what the terminal said last. Ask "what do I do now" or
  "why does this fail". It can point at a line, open a lesson passage or a step, and you get hints before you get solutions. Code in an answer has **Put in my file**,
  commands have **Run it in my terminal**.
- Drag the lines between the columns to make them wider. Hide the Mentor with its button at the top right.
- On a phone or in a narrow window, **Guide**, **Code** and **Mentor** are three tabs at the bottom.

### Checks, Git and the review
- **Run the checks** runs Forge's tests, looks whether the files exist, and whether you committed and pushed today. A check that failed says why, and
  **Ask for a hint** lets the Mentor look at it with you. Commit and push wait (no red cross) until the code checks are green: get the code right
  first, then commit, push and run the checks again.
- Your Python environment can have any name (`.venv`, `.myenv`...): Forge finds it, runs the checks with it, and keeps it out of the
  nightly commit and the Code Map. Python projects usually call it `.venv`, which this project's `.gitignore` already covers.
- **Git** shows your branch, what you changed (click a file to compare it with the last commit) and recent commits. Typing the git commands in the terminal
  yourself is better practice; **Commit and push everything** is the shortcut.
- When all checks pass, the button at the top becomes **Take the next round**.
- **Explain your last commit** opens the newest commit, so you can put it into words while you still remember it.
- **Ask for a review** in the checks lets the Mentor read your code and judge each criterion; the verdict appears there.
- Prefer your own editor? The files are the same. Change them wherever you like, Forge notices it.

## Assess
- **Assess** has three rounds, easy to hard: 75%, 67% and 60% to pass. Each round opens the next.
- Questions are multiple choice, predict-the-output, fill-in and small coding tasks that run in a sandbox. Keys **1** to **6** pick an answer,
  **Enter** goes to the next question; only the button hands the round in.
- **Your answers are kept as you give them.** Leave the page, close Forge or lose power: the round opens again where you stopped.
- A round you did not pass can be taken again whenever you like: **Take it again now**. A ten-minute break is only a suggestion, with a small
  countdown. **See what I missed** shows the right answers with explanations. A retry prefers questions you have not seen, but it can repeat some, so read the explanations first.
- **The Mentor takes a second look.** When you typed almost the right thing, Forge shows both answers one above the other, marks the exact
  character and says why it matters. After a round you did not pass, the Mentor also reads your typed answers again by itself (about 15 seconds).
  If an answer is right after all, it counts: your score goes up, and the round can become passed. If not, the Mentor tells you why.
- Not convinced? Under every wrong answer is a box: write why you think it is right, or leave it empty, and press **Ask the Mentor to check it again**.
  Up to three looks per question. An answer the Mentor accepted is right from then on, also in Review and at the door.
- **Review** brings back questions you missed after 1, 3, 7 and 14 days, one at a time. It is not graded.
- Passing all three rounds plus the build checks qualifies you for the next day.

## Notes
- **Select any text** in Forge (a lesson, code, a step on Build, a question, an interview answer, an answer of the Mentor) and press
  **Add to notes** in the small box beside it. If you like, write first why you keep it.
- At the same moment the Mentor writes down **how it works**: the key sentence, underlined, then the explanation, a small example you can run,
  and **why you saved it**. It takes a little while, so keep reading. A message tells you when it is there.
- The passage stays **underlined in gold** in the lesson. Click it to read the note right there. **You marked this** at the end of a lesson lists them.
- **Notes** in the menu has all of them, with a search. Add your own words, press **Explain it again** (with your own question, if you want),
  or **I know this now** to move a note out of the way. **Remove** has an Undo.
- Want to be asked about them? Press **Quiz me on my notes** in the Mentor bar on that page.
- It also works at the questions before you come in, and by telling the Mentor "add this to my notes" with something selected.
- While a round on Assess is open, a note on one of its questions explains the idea but does not give the answer away.
- Your passage is saved at once, also when your Claude session is used up. The explanation then follows by itself as soon as there is room again.

## Memory
- Everything you ask the Mentor is kept here, **by itself**. A few minutes after a conversation ends, the Mentor reads it again and makes one card for
  every doubt. Open **Memory** in the menu and it starts at once.
- A card says **where** you asked (day, page, lesson), **what you asked**, **what was unclear**, **how it was solved**, the one sentence to **remember**, and
  a way to keep it: a picture or a question to ask yourself. Often there is a small example you can run.
- **Read the conversation** shows your own questions with the full answers.
- Asked about the same thing again some days later? It stays one card, marked **Came back**, and is written again with both conversations.
  **Still open** marks what was not solved when you stopped.
- At the top you see **what keeps coming back**, and a box to ask about anything you discussed. **Quiz me on these** asks you one question at a time; what you
  typed in the box goes along as your instructions.
- **I know this now** moves a card out of the way. **Explain it again** writes it anew, with your own question if you want. **Your words** is for your own version.
  **Remove** has an Undo.
- Messages without a doubt (an order, a short check) are listed at the bottom under **Everything else you said**.
- This uses a little of your Claude session. When that is used up, nothing is lost: the reading goes on by itself later.

## Resume
- **Resume** shows your resume the way others see it. **Click any line**: beside it you get the one-minute answer, and **Open the full story** has
  how it works, why it was built that way, what went wrong, your own part, the honest limits, and every question people may ask about it.
- The ring beside a line shows how ready you are. A line is ready when you answer 7 of 10 of its questions well and have said it aloud.
- **Say it aloud** opens a full screen with a clock and a few cue words. Speak for a minute, then tick what you said. Nothing is recorded.
- The buttons at the top: **Numbers** has the working behind every figure (how it was counted, and what to say when somebody doubts it), **Say it right** lists wordings
  that need an honest explanation and old claims you should never use again, **Skills** has every technology with your own example of it, and **Big picture** shows how everything fits together.
- In a story, **Newer than the notes** keeps a fact that changed after the notes were written, and **In my words** keeps the version you would really say.
- New version of your notes? Drop the files into the box on the Resume page, or press **Choose files**: the question bank (`.md`), the number workings (`.html`), the resume
  (`.docx`, and the `.pdf` to look at). Your marks stay with every question that is still in it, and the version before is kept.

## Interview
- **Interview** asks you the questions from your own notes. **Start today's five** brings back what is due and adds new ones about the line of the day.
- Write the answer or say it aloud first, press **Show the answer**, compare, and mark yourself: **Got it**, **Partly** or **Not yet** (keys **1** to **3**).
  A question you know comes back after 1, 3, 7, 14 and 30 days. One you missed comes back tomorrow.
- **Let the Mentor judge it** compares your answer with your notes and shows what was right, what was missing, a better way to say it and the next question
  they would ask. It also warns you when an answer claims more than your notes do. This uses a little of your Claude session; everything else here is free.
- **Attack my numbers** asks where each figure comes from. **Every line in one minute** goes through the whole resume aloud. **What you missed** collects the weak ones.
- **Mock interview**: 15, 30 or 45 minutes, for full stack, backend, frontend or AI engineer. The answers stay hidden until the end. Then the Mentor can review all of them at once, or
  you compare them yourself. If you leave halfway, you can go on where you stopped, within 12 hours.
- **Find a question** searches every question and every answer.

## Commits
- **Commits** collects the commits you made in all your projects and helps you to explain each one: what was the problem, what you changed, why this way, and how you checked it.
- Open a commit to see its files and changes, and answer the four short questions under **Tell it**. Three of them count as told.
- **Draft it for me** lets the Mentor read the commit and suggest how to tell it. The draft stands beside your words and never replaces them. It comes from the code itself, not
  from the message, and says what only you can know.
- Choose a repository, a day in the year, or **Not told yet**. **At work** collects the commits that your notes mention from projects that are not on this computer.
- **Add or remove a repository** follows another project folder and can connect it to a line of your resume. Forge only reads it.
- Forge recognises your commits by the author name. It uses your first name from the setup; tell the Mentor if you use another name.

## Plan
- **Plan** is your trip around the world: one city for every study day, eastward from Mumbai until you are home again. Finish a day
  and you travel to the next city. Your photo marks where you are, a solid line shows where you have been, dots show the way ahead.
- Drag the Earth to spin it. Point at a stop to see its day, click it to open the lessons, the mission or the outline.
- Below the Earth are the phases and every week, with each day's city, title and expected date.
- Your projected finish date moves with your pace and pauses.

## Progress
- **Progress** shows your focused minutes for the last two weeks, how you score by topic (from your real answers, weakest
  first), the questions coming back for review, and **every note you have written**, searchable, with a link to its lesson.
  What you marked in the text is on **Notes**, what you asked the Mentor on **Memory**.
- **Your resume** shows how ready you are for each line. Click one to open its story.
- Ask the Mentor bar "what should I revise first" on this page: it reads the same data and your notes.

## Code Map
- **Code Map** draws your project's files and how they import each other, so you can see how data flows.
  Today's mission files are highlighted. Click a file to see its functions and code. **Open in the editor** takes you to it.
- **Your commits** beside a file shows when and why you changed it, with a link to the full story.
- It starts empty and fills in as you build.

## The Mentor bar
- The bar at the top of every page runs the whole app. Click it, or press **Ctrl + K** (or **/**), and write anything in the box:
  a question in your own words, or something to do. **Enter** or **Ask** sends it, **Shift + Enter** starts a new line.
- **Ready-made actions** (Explain, Example, Quiz me, Review my code...) sit under the box. Click one to run it as it is.
  Press its **+** to add your own instructions first, for example Explain + "compare it with JavaScript". If you already
  wrote something, clicking an action uses your text as its instructions.
- **Direct commands happen instantly and are free:** "open the plan", "day 5", "focus for 25 minutes", "take tomorrow off",
  "pace 0.75", "slow down", "play the Greek stories", "run the checks", "start the next round", "commit and push",
  "am I on track", "what's next", "when do I finish", "dark mode". Changes come with an **Undo**.
- **For interviews:** "interview me", "attack my numbers", "mock interview 30 minutes backend", "every line in one minute", "explain my last commit",
  "practise redis", or a line by its number, for example "teach me B2" and "grill me on E1".
- **Anything else goes to Claude**, who sees the page you are on: "explain this simpler", "why is my check failing",
  "make a realistic plan with me", "add five practice questions on closures", "make the plan page show weekends in grey".
- **Select any text** on a page and a small box opens beside it. Write your own question about it and press Enter, or click
  Explain, Example or Quiz me. Anything you wrote goes along as instructions. **Add to notes** keeps it, with an explanation.
- Buttons on the pages that ask the Mentor (a hint for a failed check, "Plan it with me") show the request in the box first.
  Press Enter to send it as it is, or add your instructions.
- Close the bar and keep working while it thinks. It shows what it is doing, and the answer slides out under the bar.
- The small percentage is how much of your Claude session is used. Forge stops AI work at 85% (change it in
  Settings → AI and limits), so you never spill into paid credits. Direct commands keep working.

## Focus mode
- Press **Focus** at the top right (or say "focus for 50 minutes"). Pick 15, 25, 50 or 90 minutes and one thing to do.
- Space pauses, **Five more minutes** extends, **Keep it in the corner** or Esc returns to the app with the countdown in the top bar.
- It keeps running when you change pages, and your focused minutes count on Today and Progress. A break rings too, but it does not count.

## Settings
Schedule (pace, rest days, pauses, reminder times, questions before you come in), Alerts (Telegram), AI and limits, GitHub, Daily jobs, Publish Forge and
System (start with your computer, restart, logs). You can also just tell the Mentor.

## Phone alerts (Telegram)
1. In Telegram, open **@BotFather**, send `/newbot` and follow the steps. Copy the token it gives you.
2. In Forge, go to **Settings → Alerts**, paste the token and press **Connect**.
3. Send any message to your new bot, then press **Send test**. You'll get the morning brief, evening nudge,
   final call and missed-target alerts there. Quiet hours mute the sound at night.

## Falling behind, pace and pauses
- Behind schedule? The Today page shows how many days and what it costs. Options:
  - Study more today (finishing extra days catches you up).
  - **Pause** days you can't study (Settings → Schedule, or say "take Friday off"), e.g. a trip or exams.
  - Lower the **pace** (e.g. 0.75x) so each day has more calendar time.
  - **Accept the delay** - reset the schedule so you're on track from today (the finish date moves).
  - Or tell the Mentor bar "I fell behind, make a realistic plan" - it proposes options and applies the one you pick.

## Shortcuts
- **Ctrl + K** or **/** opens the Mentor bar. **Esc** closes it, and also the small box beside selected text and an open note.
- In the editor: **Ctrl + P** opens a file, **Ctrl + S** saves at once, **Ctrl + F** searches, **Ctrl + Space** suggests, **F12** goes to where a name comes from.
- **Ctrl + Enter** runs the lesson code you are editing. In Interview it shows the answer, then the next question. **1** to **3** mark your answer.
- **Ctrl + Alt + F** opens Forge from anywhere (desktop shortcut).
- The theme button at the bottom of the sidebar switches Light, Dark or System.

## Starting a new programme
- The setup wizard (shown the first time) asks for your name, schedule, resume and goals, recommends a product
  to build that uses your whole stack, then writes the programme and creates the project repository.
- The programme has as many days as your product needs. The AI cuts the product into parts and says how long each part
  takes you. Tell it more ("I have to be ready by 15 March") and let it work it out again, or type your own number:
  7 to 365 days. Forge adds the review days itself: every 7th day, and the last one.
- To start over with a different programme, open http://127.0.0.1:8770/setup.

## Troubleshooting
- **Page says server offline** - use the desktop icon (it restarts the server), or Settings → System → Restart.
- **The terminal does not open** - run `npm install` in the Forge folder and restart Forge. The editor works without it.
- **A step has no explanation yet** - your Claude session was used up, or nobody opened that day yet. The task itself is there, and
  **Write them now** above the steps writes the explanations as soon as there is room again.
- **A check fails but you think it should pass** - open the check's details on Build; the failing test name and
  message are shown. Ask the mentor if you're stuck.
- **No questions for a day yet** - Forge writes upcoming days every morning at 05:00; the mentor can write one now.
- **Forge only shows a question** - that is the Mentor at the door. Answer it (guessing is fine, the explanation follows) and Forge opens.
- **"has no sections with questions that Forge can read"** when you add your notes - the file is not in the expected format. `docs/RESUME_BANK.md` in the Forge folder shows it with an example.
- **A commit is missing on Commits** - it was made with another name or email, or the project is not followed yet. Add the repository on the Commits page.
- **A note says it is waiting** - your Claude session is used up, or Claude did not answer. The explanation follows by itself; **Explain it again** tries at once.
- **Telegram stopped** - Settings → Alerts → Send test; reconnect if the token changed.
- Logs live in the Forge folder under `state/logs/forge.log`.
- **After a power cut** - nothing to do: Forge saves every change safely, repairs a damaged file from its last good copy, and keeps
  daily backups in `state/backups`.
- **The Earth is a still picture** - your graphics card is still waking up (a few seconds after a cold start), or your browser has
  hardware acceleration switched off. Everything else works the same.

## Privacy
Your resume, the question bank, your notes and everything you practise stay in `state/`, which is never committed or published.
Everything runs locally on 127.0.0.1 - other devices can't open Forge. Your keys and tokens are stored in
`state/secrets.json` and never shown in the pages. Only your project code (to your GitHub) and alerts (to your
Telegram) leave the computer, plus requests to Claude for the mentor and content.
