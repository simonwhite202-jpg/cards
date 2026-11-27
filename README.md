# Doable

A very simple task tool built on the ADHD prompt-card habit: **one task per card**, kept in piles.

- **To do:** every card you write goes on top of this pile.
- **Today:** each day you go through the pile and pick the cards you can do today.
- **Done:** ticked-off cards land here with the day and time, so you can check what you did and when.

A card can also have a **date**. It waits until that day, then puts itself in Today, so you don't have to remember it.

## Using it

**Write a card.** Type in the box at the bottom and press Enter. Or tap the microphone and say it: your words appear in the box, and the button next to it adds the card. Cards go on top of the To do pile. The note that pops up has **Do today** if it's for today.

**Give it a date (if it needs one).** While you're writing, a calendar button appears next to the add button. Pick a day and the card is set aside until then:
- it isn't in the daily sort, but it's listed under **Coming up** at the bottom of the To do pile;
- on its day it appears in Today by itself, marked with its date;
- if it isn't done that day, it goes back on the pile like any other leftover, still showing its date.

A card dated today goes straight into Today. To add, change or take off a date later, tap the card.

**Pick today's cards.** Tap **Pick today's cards** (or open the To do pile). Cards come up one at a time: **Today** or **Not today**. You can also swipe right or left, or use the → and ← keys on a computer. *Not today* puts the card at the bottom of the pile, like a real card. Stop whenever you like with ✕.

**Do them.** Tap the circle on a card to tick it off. It flies onto the Done pile, and **Undo** is there for a few seconds.

**Pick a card up.** Tap the words on any card to see it large. From there you can:
- change the words, or add, change or take off its date;
- move it: *Do today*, *Back to pile*, *Done* or *Put back on the pile*;
- throw it away (with Undo). Thrown-away cards are deleted for good after 30 days.

**A new day.** Today starts each morning with only the cards dated for that day. Anything left from yesterday goes back **on top** of the To do pile, so it comes up first when you pick today's cards.

**Checking what you did: the calendar.** Tap the **Done** pile, or the date at the top. A month calendar opens on today:
- a green dot marks a day you finished things;
- a coral ring marks a dated card that isn't done yet;
- tap a day to see its cards, in the order you did them, each marked *Done at 2:14 pm* or *Not done yet*.

The arrows move between months.

**Searching.** The box at the top of the calendar searches **every** card, done or not. Each result says plainly where it stands: *Done on Tuesday 3 November at 2:14 pm*, *Not done yet · on your pile*, or *Coming up on Thursday 4 December*. That answers "did I do this?".

**The piles.** The To do deck (top left) shows how many cards are waiting to be picked. Cards set aside for a date don't count. The Done deck (top right) shows how many you've done.

**Signing out** is at the very bottom of the main screen: scroll down past the writing box.

## Signing up and signing in

There are no passwords. You enter your email and get a 6-digit code. A new email address simply starts a new account. Codes work for 15 minutes and allow five tries. A device stays signed in for a year from its last use.

Codes are emailed through [Resend](https://resend.com) once two variables are set:
- `RESEND_API_KEY`
- `EMAIL_FROM`, e.g. `Doable <doable@basedesigns.co.uk>`, from a domain verified in Resend

Until then, nothing is emailed. Each code is printed in the server's log instead (`[email not set up] Doable code for …`), which is enough to try it out yourself.

## Run it on your computer

Needs **Node.js 22.13 or newer**. There's nothing else to install.

```
node server.js
```

Open http://localhost:3000 in any browser, enter any email, and copy the code from the terminal. Data is stored in `data/cards.db` (SQLite). Back up that one file.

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
- **Security:** codes and sessions are stored only as hashes. Sign-in is rate limited per email and per connection. Each person sees only their own cards. Pages are served with a strict content security policy.
- **Design:** white index cards, each with a thin red line near the top, on a warm white background. The logo is a forest-green tick box with **doable** in lowercase.
  - **Type:** DM Sans for headings and tasks, Inter for everything else.
  - **Colour:** forest green is kept for the main button on each screen, ticked boxes, the selected day and the pile counts.
  - All colours and type sizes are tokens at the top of `public/styles.css`.

## Files

| File | What it is |
|---|---|
| `server.js` | The whole server: sign-in, cards, dates, calendar and search. No dependencies. |
| `public/app.js` | The whole app: piles, picking, writing and talking, dates, calendar and search, sign-in. |
| `public/styles.css` | All the styling, with the colour tokens at the top. |
| `public/index.html`, `manifest.webmanifest`, `icon*` | The page shell, and what makes it installable on a phone. |
