# Cards

A very simple task tool built on the ADHD prompt-card habit: **one task per card**, kept in piles.

- **To do:** every card you write goes on top of this pile.
- **Today:** each day you go through the pile and pick the cards you can do today.
- **Done:** ticked-off cards land here with the day and time, so you can check what you did and when.

That's all it does.

## Using it

**Write a card.** Type in the box at the bottom and press Enter. Or tap the microphone and say it: your words appear in the box, and the button next to it adds the card. Cards go on top of the To do pile. The note that pops up has **Do today** if it's for today.

**Pick today's cards.** Tap **Pick today's cards** (or open the To do pile). Cards come up one at a time: **Today** or **Not today**. You can also swipe right or left, or use the → and ← keys on a computer. *Not today* puts the card at the bottom of the pile, like a real card. Stop whenever you like with ✕.

**Do them.** Tap the circle on a card to tick it off. It flies onto the Done pile, and **Undo** is there for a few seconds.

**Pick a card up.** Tap the words on any card to see it large. You can change the words, move it (*Do today*, *Back to pile*, *Done*, *Put back on the pile*) or throw it away (with Undo). Thrown-away cards are deleted for good after 30 days.

**A new day.** Today starts empty each morning. Anything left from yesterday goes back **on top** of the To do pile, so it comes up first when you pick today's cards.

**The piles.** The To do deck (top left) and the Done deck (top right) show how many cards each holds. Tap one to spread it out. The Done pile is grouped by day, newest first, with the time each card was done.

**Signing out** is at the very bottom of the main screen: scroll down past the writing box.

Light and dark follow your device's setting.

## Signing up and signing in

There are no passwords. You enter your email and get a 6-digit code. A new email address simply starts a new account. Codes work for 15 minutes and allow five tries. A device stays signed in for a year from its last use.

Codes are emailed through [Resend](https://resend.com), the same service the Nab Camas portal uses, once two variables are set:
- `RESEND_API_KEY`
- `EMAIL_FROM`, e.g. `Cards <cards@your-domain>`, from a domain verified in Resend

Until then, nothing is emailed. Each code is printed in the server's log instead (`[email not set up] Cards code for …`), which is enough to try it out yourself.

## Run it on your computer

Needs **Node.js 22.5 or newer**. There's nothing else to install.

```
cd cards
node server.js
```

Open http://localhost:3000, enter any email, and copy the code from the terminal. Data is stored in `cards/data/cards.db` (SQLite). Back up that one file.

## Putting it live (Railway)

It deploys like the portal, as a **separate service** pointed at this folder:

1. In Railway, add a service from this GitHub repository, and under **Settings → Source** set **Root Directory** to `cards`.
2. **Storage:** add a volume mounted at `/data`. Without one, every card is lost on each redeploy. The database goes on the volume automatically, or set `DB_FILE=/data/cards.db`.
3. **Variables:** `RESEND_API_KEY` and `EMAIL_FROM` (see above).
4. **Domain:** under **Settings → Networking**, generate a domain or add your own. HTTPS is automatic.

**On your phone:** open the site and use **Add to Home Screen** (Safari's share menu, or Chrome's menu). It then opens full screen like an app, with its own icon.

## Notes

- **Voice** uses the browser's built-in speech recognition, which works in Chrome, Edge and Safari (on iPhone, Siri must be switched on). Firefox doesn't support it, so the microphone button isn't shown there. The phone keyboard's own dictation works everywhere. The browser sends what you say to its speech service (Google's in Chrome, Apple's in Safari) to turn it into text.
- **Security:** codes and sessions are stored only as hashes. Sign-in is rate limited per email and per connection. Each person sees only their own cards. Pages are served with a strict content security policy.
- **Design:** paper cards on a warm desk, with an index card's red line along the top of each card. The font is **Lexend**, designed for easy reading. All colours are tokens at the top of `public/styles.css`.

## Files

| File | What it is |
|---|---|
| `server.js` | The whole server: sign-in, cards API, static files. No dependencies. |
| `public/app.js` | The whole app: piles, picking, writing and talking, sign-in. |
| `public/styles.css` | All the styling, with the colour tokens at the top. |
| `public/index.html`, `manifest.webmanifest`, `icon*` | The page shell, and what makes it installable on a phone. |
