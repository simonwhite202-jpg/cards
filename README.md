# Doable

A very simple task tool built on the ADHD prompt-card habit: **one task per card**, kept in piles.

- **To do:** every card you write goes on top of this pile.
- **Today:** each day you go through the pile and pick the cards you can do today.
- **Done:** ticked-off cards land here with the day and time, so you can check what you did and when.

A card can also be held until a **date**. On that day it comes back to the To do pile by itself, so you don't have to remember it.

## Each day, in three steps

1. **Open Doable.** The first time each day, you see just the date, your To do pile and **Pick today's tasks**.
2. **Pick today's tasks.** Cards come up one at a time:
   - **Today** adds the card to today's list and brings up the next one.
   - **Not today** gives two choices. **Back to To do** puts the card at the bottom of the pile, like a real card. **Pick a date** holds it until that day; then it's back in your To do pile to consider again. **Throw away** is there too.
   - You can also swipe: right for Today, left for Not today. On a computer, use the → and ← keys.
   - The **×** ends the sort whenever you like.
3. **Get on with Today.** At the end of the pile, or when you close the sort, you're on Today: the cards you picked, ready to tick off, with the writing box at the bottom and the To do and Done piles at the top.

For the rest of the day Doable opens straight on Today. If the pile is empty, it skips step 1. You can go through the pile again any time with **Pick today's tasks**.

## Using it

**Write a card.** Type in the writing box and press Enter or **+**. Or tap the microphone in the box and say it: your words appear in the box, and **+** adds the card. Cards go on top of the To do pile. The note that pops up has **Do today** if it's for today.

**Hold a card until a date.** Pick a date while sorting (**Not today → Pick a date**), from the calendar button that appears in the writing box while you write, or by tapping the card. A date always means "not until then", so the earliest is tomorrow. Until then:
- the card isn't in the daily sort, but it's listed under **Coming up** at the bottom of the To do pile;
- on its day it's back on top of the To do pile, marked with its date, ready for that day's sort. If several come back together, the earliest date comes first.

To change or take off a date, tap the card.

**Do them.** Tap the circle on a card to tick it off. It flies onto the Done pile, and **Undo** is there for a few seconds.

**Open the full card.** Tap anywhere on a card in Today (except its tick), or tap any card in the piles or the calendar. The full card shows where the card is ("In Today", "On your To do pile", "Coming up…", "Done on…") and when it was written. From there you can:
- change its words with **Edit** (or tap them);
- add **notes** on the ruled lines: a number to call, what to ask, anything that helps. A small lines icon on a card shows it has notes, and search looks through notes too;
- add, change or take off its date;
- move it: *Do today*, *Back to pile*, *Done* or *Put back on the pile*;
- throw it away (with Undo). Thrown-away cards are deleted for good after 30 days.

Changes save as soon as you tap away, and a note says **Saved**.

**A new day.** Today starts empty each morning. Anything left from yesterday goes back **on top** of the To do pile, with any held cards whose day has come, so they come up first when you pick today's cards.

**Checking what you did: the calendar.** Tap the **Done** pile, or the date at the top. A month calendar opens on today:
- a green dot marks a day you finished things;
- a coral ring marks a dated card that isn't done yet;
- tap a day to see its cards, in the order you did them, each marked *Done at 2:14 pm* or *Not done yet*.

The arrows move between months.

**Searching.** The box at the top of the calendar searches **every** card, done or not. Each result says plainly where it stands: *Done on Tuesday 3 November at 2:14 pm*, *Not done yet · on your pile*, or *Coming up on Thursday 4 December*. That answers "did I do this?".

**The piles.** The To do deck (top left) shows how many cards are waiting to be picked. Cards set aside for a date don't count. The Done deck (top right) shows how many you've done.

**Signing out**, and setting or changing your password, are at the very bottom of the main screen: scroll down past the writing box.

## Signing up and signing in

You sign in with your **email and password**, and a device stays signed in for a year from its last use.

- **New here?** Tap **Create an account** and choose a password of at least 8 characters.
- **Forgot your password?** Tap **Forgot password?**. Doable emails a 6-digit code; enter it with a new password. Codes work for 15 minutes and allow five tries. Setting a new password this way signs out your other devices.
- **Accounts made before passwords existed** have no password yet. While signed in, use **Set a password** at the bottom of the main screen (scroll past the writing box). On a new device, use **Forgot password?**. Nobody can give a password-less account a password from the sign-in screen without a code.
- **Change password** is also at the bottom of the main screen.

Codes are emailed through [Resend](https://resend.com) once two variables are set:
- `RESEND_API_KEY`
- `EMAIL_FROM`, e.g. `Doable <doable@basedesigns.co.uk>`, from a domain verified in Resend

Until then, nothing is emailed. Each code is printed in the server's log instead (`[email not set up] Doable code for …`), which is enough to try it out yourself.

## Run it on your computer

Needs **Node.js 22.13 or newer**. There's nothing else to install.

```
node server.js
```

Open http://localhost:3000 in any browser and create an account. If you need a code (for a forgotten password), it's printed in the terminal. Data is stored in `data/cards.db` (SQLite). Back up that one file.

## Putting it live (Railway)

1. In Railway, choose **New Project → Deploy from GitHub repo** and pick this repository. Railway sees `package.json` and runs `npm start`.
2. **Storage:** add a volume mounted at `/data`. Without one, every card is lost on each redeploy. The database goes on the volume automatically, or set `DB_FILE=/data/cards.db`.
3. **Variables:** `RESEND_API_KEY` and `EMAIL_FROM` (see above).
4. **Domain:** under **Settings → Networking**, generate a domain or add your own. HTTPS is automatic. For your own, such as `doable.basedesigns.co.uk`, Railway shows two records to add where the domain's DNS is managed: a CNAME for the address and a TXT record proving you own it.

It works in any modern browser, on a computer, tablet or phone. Your cards live on the server, so you see the same piles everywhere you sign in.

**On your phone:** open the site and use **Add to Home Screen** (Safari's share menu, or Chrome's menu). It then opens full screen like an app, with its own icon.

**Updating:** a database made by an earlier version is upgraded automatically on the first start, keeping every card.

## Notes

- **Voice** uses the browser's built-in speech recognition, which works in Chrome, Edge and Safari (on iPhone, Siri must be switched on). Firefox doesn't support it, so the microphone button isn't shown there. The phone keyboard's own dictation works everywhere. The browser sends what you say to its speech service (Google's in Chrome, Apple's in Safari) to turn it into text.
- **Dates** use the browser's own date picker. "Today" is always your device's date, so a card for Thursday turns up on Thursday wherever you are.
- **Security:** passwords are stored only as scrypt hashes, and codes and sessions only as hashes. Sign-in attempts are limited per email and per connection. Each person sees only their own cards. Pages are served with a strict content security policy.
- **Design:** warm paper index cards on a warm white background. While you're choosing (the pile and the sort), cards have an index card's thin coral header line; in Today and Done they're plain. The logo is a forest-green tick box with **doable** in lowercase.
  - **Type:** Lexend throughout, at the sizes in the type table. The wordmark keeps the logo's own lettering (DM Sans Bold).
  - **Colour:** forest green is kept for the main button on each screen, ticked boxes, the selected day and the pile counts.
  - All colours and type sizes are tokens at the top of `public/styles.css`.

## Files

| File | What it is |
|---|---|
| `server.js` | The whole server: sign-in, cards, dates, calendar and search. No dependencies. |
| `public/app.js` | The whole app: piles, picking, writing and talking, dates, calendar and search, sign-in. |
| `public/styles.css` | All the styling, with the colour tokens at the top. |
| `public/index.html`, `manifest.webmanifest`, `icon*` | The page shell, and what makes it installable on a phone. |
