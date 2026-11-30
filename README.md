# Earthsign Travel website

**Explore. Inspire. Journey.**

The website for Earthsign Travel Agency at [earthsigntravels.co.za](https://earthsigntravels.co.za): Kruger and luxury safaris, Mpumalanga getaways, accommodation, island and international escapes, flights, corporate and group travel, retreats, romantic escapes and custom trips.

It's a fast static site (plain HTML, CSS and JavaScript, no build step). Two small Netlify Functions take card payments through **Yoco Checkout**.

Contact details used on the site:
- Email: bookings@earthsigntravel.co.za
- Call: +27 79 199 4049
- WhatsApp: +27 73 740 9310

---

## What's in the repo

```text
index.html                 Home: hero, services, packages (with filters), festive note, corporate, enquiry form
corporate.html             Corporate & group travel landing page (for campaigns)
payment-success.html       Yoco sends customers here after paying
payment-cancelled.html     ...after cancelling
payment-failed.html        ...after a failed payment
enquiry-sent.html          Shown after an enquiry form is sent
404.html
style.css, script.js
data/packages.json         THE package list (website cards + checkout prices)
images/                    Logos and photos (see "Images" below)
netlify.toml               Netlify deploy settings
netlify/functions/
  create-checkout.js       Creates a Yoco checkout (server-side price lookup)
  yoco-webhook.js          Receives Yoco payment events
  register-yoco-webhook.js Registers the webhook (no signing secret stored)
scripts/
  test-checkout.js         Local test: creates one R10 Yoco TEST checkout
  register-yoco-webhook.js Optional local register (secret omitted unless asked)
  payments.test.js         Node tests for webhook confirmation and registration
CNAME, _config.yml         GitHub Pages settings (only used until the domain moves to Netlify)
```

## How payments work

1. A customer clicks **Pay deposit** or **Pay in full** on a package.
2. The browser sends only the package id and payment type to `/api/create-checkout`.
3. The function looks up the price in `data/packages.json` (the browser can't change the amount), then calls `POST https://payments.yoco.com/api/checkouts` with the secret key from the `YOCO_SECRET_KEY` environment variable.
4. Yoco returns a `redirectUrl`, and the customer pays on Yoco's secure page.
5. Yoco sends the customer back to `payment-success.html`, `payment-cancelled.html` or `payment-failed.html`.
6. Yoco also calls `/api/yoco-webhook`. That call, not the success page, is what the site treats as payment. It is logged in Netlify (Functions > yoco-webhook > Logs). If `YOCO_WEBHOOK_SECRET` is set, the function checks Yoco's signature and then uses the event. If it is not set, the function does not trust the event's amount or metadata. It loads the checkout with `GET https://payments.yoco.com/api/checkouts/{id}` and the `YOCO_SECRET_KEY`, and logs only that response.

**The secret key is never stored in this repository.** It lives only in Netlify's environment variables. The public key (`pk_test_...`) is not needed by this integration, because Yoco Checkout is a hosted page.

GitHub Pages cannot run server code, so **payments only work once the site is hosted on Netlify**. On GitHub Pages the Pay buttons show a friendly "WhatsApp us to book" message instead.

---

## Setup (one time)

### 1. Put the site on Netlify
1. Create a free account at [netlify.com](https://app.netlify.com/signup) (sign up with GitHub).
2. **Add new site > Import an existing project > GitHub** and pick `Glamour95/earthsign-travel-website`.
3. Leave the build settings as they are (they come from `netlify.toml`: no build command, publish directory `.`, functions in `netlify/functions`), then click **Deploy**.
4. You get a temporary address like `https://earthsign-travel.netlify.app`. Test everything there first.

### 2. Add the Yoco keys (environment variables)
In Netlify: **Site configuration > Environment variables > Add a variable**.

| Key | Value | Notes |
| --- | --- | --- |
| `YOCO_SECRET_KEY` | `sk_test_...` now, `sk_live_...` when you go live | The same variable. Yoco uses a test key as test mode and a live key as live mode. Mark it as secret. |
| `YOCO_WEBHOOK_SECRET` (optional) | A `whsec_...` signing secret | Leave this unset. Payments are confirmed by reading the checkout back from Yoco. Set it only if you saved a signing secret and want signature checks as well. |
| `ADMIN_SETUP_TOKEN` (optional) | Any private string | Only if you want to choose the token for step 3. If unset, the token is derived from `YOCO_SECRET_KEY`. |

After adding or changing variables, go to **Deploys > Trigger deploy > Deploy site** so the functions pick them up.

### 3. Register the webhook with Yoco
Do this once, after this version is deployed and `YOCO_SECRET_KEY` is already set in Netlify. You do not copy a `whsec_` secret anywhere.

On your computer (Node 18 or later), print the admin token. This prints the token only, not the Yoco key:

```bash
YOCO_SECRET_KEY=sk_test_xxx node -e "console.log(require('crypto').createHmac('sha256', process.env.YOCO_SECRET_KEY).update('earthsign-register-webhook').digest('hex'))"
```

Use the same secret key that is stored in Netlify. Then:

```bash
curl -sS -X POST https://earthsigntravel.co.za/api/register-yoco-webhook \
  -H "x-admin-token: PASTE_THE_HEX_HERE"
```

A new registration responds with `{"status":"registered","id":"sub_...","url":"https://earthsigntravel.co.za/api/yoco-webhook"}`. Running it again responds with `"status":"already_registered"` and the same id and url. The response never includes the signing secret.

Success, cancel, and failure pages sent to Yoco are `https://earthsigntravel.co.za/payment-success.html`, `payment-cancelled.html`, and `payment-failed.html`. Local `netlify dev` on localhost keeps local return pages.

If you set `ADMIN_SETUP_TOKEN` in Netlify, send that value as `x-admin-token` instead of the hex above, and redeploy before calling so the function can see it.

Yoco's register call is `POST https://payments.yoco.com/api/webhooks` with `Authorization: Bearer <secret key>`. A 403 from that call means the key was authenticated and webhook registration was refused. Details are under "Going live". The local script `scripts/register-yoco-webhook.js` is only a fallback, and it strips the signing secret before printing. Do not commit its output.

### 4. Test a payment
1. Open the site on Netlify and find **"Yoco test package - R10 (test only)"** under Packages.
2. Click **Pay in full** (or **Pay deposit**, R5). You'll land on Yoco's checkout page in test mode.
3. Pay with a Yoco test card (see Yoco's developer docs > Testing), and you'll come back to the success page.
4. Check **Netlify > Logs > Functions > yoco-webhook** for a `Payment succeeded` line.

You can also test the function from your computer without deploying:

```bash
YOCO_SECRET_KEY=sk_test_xxx node scripts/test-checkout.js
# Function status: 200
# redirectUrl returned: yes, host = c.yoco.com
```

### 5. Point earthsigntravels.co.za to Netlify
1. In Netlify: **Domain management > Add a domain** and enter `earthsigntravels.co.za` (add `www.earthsigntravels.co.za` too).
2. Netlify shows the DNS records to use. At GoDaddy (DNS for earthsigntravels.co.za), either:
   - **Easiest:** switch the nameservers to the Netlify DNS nameservers Netlify gives you, **or**
   - **Keep GoDaddy DNS:** change the `A` record for `@` to Netlify's load balancer IP (shown in Netlify, currently `75.2.60.5`) and set `www` as a `CNAME` to your `*.netlify.app` address. Remove the old GitHub Pages `A` records (`185.199.108-111.153`).
3. Wait for DNS to update (minutes to a few hours). Netlify then issues the free HTTPS certificate automatically.
4. Once it's live on Netlify, you can turn off GitHub Pages (repo **Settings > Pages**) so there's only one copy of the site.

Make sure the domain stays renewed at GoDaddy, or the site and all payment links stop working.

### 6. Enquiry form emails
The enquiry forms use **Netlify Forms** (no server needed). Netlify detects them on deploy.
In Netlify: **Forms > Form notifications > Add notification > Email notification**, and send to `bookings@earthsigntravel.co.za` for the forms `enquiry` (home page) and `corporate-enquiry` (corporate page). Submissions are also listed under **Forms**.
If a form can't post, the visitor's email app opens with the enquiry filled in, addressed to bookings@earthsigntravel.co.za.

---

## Adding or changing packages

Everything comes from **`data/packages.json`**. Edit it on GitHub (pencil icon) and commit; Netlify redeploys automatically.

Each package looks like this:

```json
{
  "id": "kruger-3-night-lodge",
  "active": true,
  "name": "3-night Greater Kruger lodge safari",
  "region": "kruger-mpumalanga",
  "budget": "mid-range",
  "nightsMin": 3,
  "nightsMax": 3,
  "lengthLabel": "3 nights",
  "summary": "One or two sentences about the trip.",
  "includes": ["Accommodation", "All meals", "Two game drives a day"],
  "image": "images/hero-leopard.webp",
  "pricing": { "basis": "per person sharing", "full": 1250000, "deposit": 300000 }
}
```

- **Prices are in cents**: R12,500.00 = `1250000`, R3,000 = `300000`. Yoco's minimum is R2.
- `pricing.full` shows a **Pay in full** button and `pricing.deposit` shows a **Pay deposit** button. Leave either one out to hide that button.
- `"pricing": null` makes it a **Get a quote** card (no online payment).
- `id` must be unique and should never change after people have paid (it's sent to Yoco as metadata).
- `region` must be one of the keys in `regions` (`kruger-mpumalanga`, `south-africa`, `indian-ocean`, `international`). `budget` must be one of `budget`, `mid-range`, `luxury`. You can add new regions or budgets to those lists.
- `nightsMin` and `nightsMax` drive the Length filter (Weekend 1-3, Short break 4-6, A week or more 7+).
- `"active": false` hides a package without deleting it.
- The trips listed now are **quote-only ideas without prices**. Add real Earthsign prices only when they're confirmed.

## Going live (switching to live keys)

Once Yoco has verified the test integration:
1. In the Yoco portal, copy your **live secret key** (`sk_live_...`).
2. In Netlify, change `YOCO_SECRET_KEY` to the live key (`sk_live_...`). Leave every other variable as it is. Redeploy so the function picks up the new key.
3. Register the webhook again with step 3, using the live key to print the admin token. The webhook URL stays `https://earthsigntravel.co.za/api/yoco-webhook`. The admin token changes when the secret key changes, unless `ADMIN_SETUP_TOKEN` is set. Leave `YOCO_WEBHOOK_SECRET` unset.
4. In `data/packages.json`, set the test package to `"active": false`. (The checkout function also refuses to charge the test package with a live key.)
5. Trigger a redeploy. No code changes are needed.

If registration returns 403, the Checkout secret key reached `POST https://payments.yoco.com/api/webhooks` and Yoco refused permission. A missing key, a public key, or a fake secret key on that same URL returns 401, with `"path": "/subscriptions"` in the body. That path is the gateway's name for `/api/webhooks`: listing webhooks returns `{ "subscriptions": [...] }` and ids look like `sub_...`. The [register webhook](https://developer.yoco.com/api-reference/checkout-api/webhooks/register-webhook) reference describes this 403 as lack of permission. The Checkout API uses `sk_test_` / `sk_live_` with `Authorization: Bearer`. The separate Yoco API endpoint `POST https://api.yoco.com/v1/webhooks/subscriptions/` expects a JWT with scopes `application/webhooks:read` and `application/webhooks:write`, and its forbidden docs also cover a business that has not finished onboarding.

## Tests

The site has no package install. Node's built-in test runner covers the payment functions:

```bash
node --test scripts/payments.test.js
```

## Images

Photos and logos in `images/` are compressed `.webp` files (about 20-40 KB each), plus `safari.jpg` for the Kruger self-drive package. To use a new photo, add a compressed `.jpg` or `.webp` (under about 200 KB, around 1200 px wide) to `images/` and point the page or package at it.

## Local preview

Any static server works for the pages, for example `npx serve .`. To run the payment function locally too, install the Netlify CLI (`npm i -g netlify-cli`) and run `netlify dev` with `YOCO_SECRET_KEY` set in your shell.
