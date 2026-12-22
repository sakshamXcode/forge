# How to use Forge

## What Forge is
Forge is a study system that runs on your own computer. Every day you do three things, in order:
**Learn** (short lessons with videos), **Build** (a real feature in your project, checked automatically) and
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
  The orange dot marks what comes next. Each one also arrives on your phone if Telegram is connected.
- **Today's flow** walks you through the day; the marble shows where you are (Learn, Build or Assess).
  Click a stop to go there, or **Replay** to watch the walkthrough again.
- The **target** tells you which day must be finished tonight. If you miss it, Forge closes the day as missed,
  your streak resets and the Today page offers **Catch up now** or **Re-plan with mentor**.

## Learn
- Open **Learn** from the sidebar. Each day has about three lessons: why it matters, the explanation,
  videos to watch, resources to read and a short practice.
- Tick **Done** on each lesson when you finish it. The list at the right shows your progress.
- Use the day selector (top right) to revisit past days or peek at the next day.

## Build
- **Build** shows today's mission: the goal, numbered steps, the contract (exact names and paths the checks expect),
  stretch goals and a demo.
- Write the code in your project folder (shown on the page), then press **Run checks**. Forge runs its tests,
  checks that the files exist, and that you committed and pushed today.
- **Git & GitHub** shows your branch and recent commits. Typing the git commands yourself is better practice;
  **Commit all & push** is the shortcut.
- **Request review** asks the mentor to read your code and judge each criterion; the verdict appears on the page.

## Assess
- **Assess** has three rounds: Easy (need 75%), Medium (67%) and Hard (60%). Each round unlocks the next.
- Questions are multiple choice, predict-the-output, fill-in and small coding tasks that run in a sandbox.
- Retries draw new questions from a larger pool, so you can't just memorise answers.
- **Warm-up review** brings back questions you missed after 1, 3, 7 and 14 days (spaced repetition). Not graded.
- Passing all three rounds plus the build checks qualifies you for the next day.

## Plan
- **Plan** shows the whole programme day by day: done, current and upcoming days, with titles and tracks.
- Your projected finish date moves with your pace and pauses.

## Code Map
- **Code Map** draws your project's files and how they import each other, so you can see how data flows.
  Today's mission files are highlighted. Click a file to see its functions and code.
- It starts empty and fills in as you build.

## Mentor & Admin
- The **Mentor** chat (left side of Mentor & Admin) is one continuous conversation with Claude. Ask it anything:
  explain a concept, help with a failing test, change your pace, add a rest day. It can change Forge for you.
- Every change the mentor makes to Forge is committed locally and listed under **Changes**.
- Admin tabs on the right:
  - **Schedule** - pace (0.25x to 3x), rest weekdays, pauses (holidays), reminder times, and
    **Accept the delay** to be on track again from today.
  - **AI** - which engine Forge uses: Claude Code (your subscription) or an Anthropic API key, plus model settings.
  - **Alerts** - connect Telegram, quiet hours and desktop notifications.
  - **GitHub** - your project repository and pushing.
  - **Changes** - Forge changes waiting to be published to the public Forge repository; press **Publish** to send them.
  - **Jobs** - the daily background jobs (morning brief, review, content preparation, commit & push) and when they last ran.
  - **System** - start Forge with your computer, restart the server.

## Phone alerts (Telegram)
1. In Telegram, open **@BotFather**, send `/newbot` and follow the steps. Copy the token it gives you.
2. In Forge, go to **Mentor & Admin → Alerts**, paste the token and press **Connect**.
3. Send any message to your new bot, then press **Send test**. You'll get the morning brief, evening nudge,
   final call and missed-target alerts there. Quiet hours mute the sound at night.

## Falling behind, pace and pauses
- Behind schedule? The Today page shows how many days and what it costs. Options:
  - Study more today (finishing extra days catches you up).
  - **Pause** days you can't study (Admin → Schedule), e.g. a trip or exams.
  - Lower the **pace** (e.g. 0.75x) so each day has more calendar time.
  - **Accept the delay** - reset the schedule so you're on track from today (the finish date moves).
  - Or ask the mentor: "I fell behind, make a realistic plan" - it proposes options and applies the one you pick.

## Focus timer
- The timer button in the top bar tracks your study time for today. Start it when you sit down, stop it when you
  take a break. Today's total shows on the Today page.

## Search and shortcuts
- **Ctrl + K** opens search: jump to any page or day, start the next round, ask the mentor, switch the theme
  or start the tour.
- The theme button at the bottom of the sidebar switches Light, Dark or System.
- **Ctrl + Alt + F** opens Forge from anywhere (desktop shortcut).

## Starting a new programme
- The setup wizard (shown the first time) asks for your name, schedule, resume and goals, recommends a product
  to build that uses your whole stack, then writes the programme and creates the project repository.
- To start over with a different programme, open http://127.0.0.1:8770/setup.

## Troubleshooting
- **Page says server offline** - use the desktop icon (it restarts the server), or Admin → System → Restart.
- **A check fails but you think it should pass** - open the check's details on Build; the failing test name and
  message are shown. Ask the mentor if you're stuck.
- **No questions for a day yet** - Forge writes upcoming days every morning at 05:00; the mentor can write one now.
- **Telegram stopped** - Admin → Alerts → Send test; reconnect if the token changed.
- Logs live in the Forge folder under `state/logs/forge.log`.

## Privacy
Everything runs locally on 127.0.0.1 - other devices can't open Forge. Your keys and tokens are stored in
`state/secrets.json` and never shown in the pages. Only your project code (to your GitHub) and alerts (to your
Telegram) leave the computer, plus requests to Claude for the mentor and content.
