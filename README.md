# Doable

A very simple task tool built on the ADHD prompt-card habit: **one task per card**, kept in piles.

- **To do:** every card you write goes on top of this pile.
- **Today:** each day you go through the pile and pick the cards you can do today.
- **Done:** ticked-off cards land here with the day and time, so you can check what you did and when.

A card can also be held until a **date**. On that day it comes back to the To do pile by itself, so you don't have to remember it.

## The first screen: pick today's tasks

The first time you open Doable each day, you see the logo, *Hello, welcome to your day*, the date and **Pick today's tasks**, with your To do pile.

- The top card of the pile is showing. **Today** adds it to today's list and brings up the next card. **Not today** puts it at the bottom of the pile.
- **Hold a card until a date:** tap the date icon in the card's top-right corner and pick a day (tomorrow at the earliest). The card is set aside until then; that day it's back on top of your To do pile, marked with its date.
- **Throw away** is under the buttons, with Undo.
- You can also swipe: right for Today, left for Not today. On a computer, use the → and ← keys.
- When you reach the end of the pile, or tap **×**, you go to Today. For the rest of the day Doable opens straight on Today.
- **If the pile is empty,** a writing box appears right there. Cards you write go on the pile, ready to pick.

## The Today screen

- The logo and the date, then your two piles:
  - **To do,** with how many cards are in it. Tap it to pick from it again.
  - **Done,** with how many you've done today (0 if none yet). Tap it for the calendar.
- **Today:** the cards you picked. Tap a card's circle to tick it off: it flies onto the Done pile, with **Undo** for a few seconds.
- At the bottom, the writing box: type a card and press **+** (or Enter), or tap the microphone and say it. New cards go on the To do pile; the note that pops up has **Do today** if it's for today.

**A card's popup.** Tap anywhere on a card in Today (except its circle) to open it:
- its **name** and **details** (on ruled lines: a number to call, what to ask, anything that helps) are editable, and save as soon as you tap away;
- the **date icon** in its top-right corner adds a date, or changes it if it has one (a × beside it takes the date off);
- underneath: **Done** or **Not today** (back to the bottom of the To do pile), and **Throw away**. Thrown-away cards are deleted for good after 30 days.

A small lines icon on a card shows it has details.

## The Done calendar

Tap the **Done** pile, or the date at the top of Today.
- **Search** at the top looks through every card, done or not, by name and details. Each result says plainly where it stands: *Done on Tuesday 3 November at 2:14 pm*, *Not done yet · on your pile*, or *Coming up on Thursday 4 December*.
- The **calendar** opens on this month with today selected. Days when you completed tasks are marked; tap a day to see what you did, in order, with the time.
- Tap any completed task to open it: its name and details are editable, and **Put back in pile** puts it back on your To do pile.

## A new day

Today starts empty each morning. Anything left from yesterday goes back **on top** of the To do pile, with any held cards whose day has come, so they come up first on the first screen.

**Signing out**, and setting or changing your password, are at the very bottom of the Today screen: scroll down past the writing box.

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
