// Creates a Yoco Checkout for a package and returns the hosted payment page URL.
// Docs: https://developer.yoco.com/online/api-reference/checkout/payments/accept-payments/
//
// Security:
// - The amount is ALWAYS looked up here, server-side, from data/packages.json.
//   Any amount sent by the browser is ignored.
// - The Yoco secret key is read from the YOCO_SECRET_KEY environment variable
//   (set in Netlify). It must never be committed to the repository.

const crypto = require("crypto");
const catalogue = require("../../data/packages.json");

const YOCO_CHECKOUT_URL = "https://payments.yoco.com/api/checkouts";
const PUBLIC_SITE = "https://earthsigntravel.co.za";
const PAYMENT_TYPES = ["deposit", "full"];
const MIN_TRAVELLERS = 1;
const MAX_TRAVELLERS = 60;

function json(statusCode, body) {
  return {
    statusCode,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
    body: JSON.stringify(body),
  };
}

function siteUrl(event) {
  // Yoco return pages stay on the live site. Netlify's URL is often still
  // https://earthsigntravelagency.netlify.app, including on deploy previews.
  const host = (event.headers && (event.headers.host || event.headers.Host)) || "";
  if (host.startsWith("localhost") || host.startsWith("127.")) return `http://${host}`;
  return PUBLIC_SITE;
}

function parseTravellers(value) {
  if (value === null || value === undefined || value === "" || typeof value === "boolean") {
    return { error: "Enter the number of travellers (1 to 60)." };
  }
  const travellers = typeof value === "number" ? value : Number(String(value).trim());
  if (!Number.isInteger(travellers) || travellers < MIN_TRAVELLERS || travellers > MAX_TRAVELLERS) {
    return { error: "Enter the number of travellers (1 to 60)." };
  }
  return { travellers };
}

// Half of an integer cent total, rounded to the nearest cent (half rounds up).
function halfRoundedToCents(totalCents) {
  return Math.round(totalCents / 2);
}

function findPrice(packageId, paymentType, travellersInput) {
  const pkg = (catalogue.packages || []).find((p) => p.id === packageId && p.active !== false);
  if (!pkg) return { error: "Unknown package." };
  if (!pkg.pricing) return { error: "This trip is quote-only. Please request a quote." };

  // A from-price is per person. The charged amount is that rate times the
  // number of travellers. Any amount in the request is ignored.
  if (pkg.pricing.from) {
    const perPerson = pkg.pricing.full;
    if (!Number.isInteger(perPerson) || perPerson < 1) {
      return { error: "No per-person price is set for this package." };
    }
    const parsed = parseTravellers(travellersInput);
    if (parsed.error) return parsed;
    const total = perPerson * parsed.travellers;
    if (!Number.isSafeInteger(total)) return { error: "That group is too large to price online." };
    const amount = paymentType === "deposit" ? halfRoundedToCents(total) : total;
    if (amount < 200) return { error: "Yoco does not accept payments below R2." };
    return { pkg, amount, travellers: parsed.travellers, total, perPerson };
  }

  const amount = pkg.pricing[paymentType];
  if (!Number.isInteger(amount)) return { error: `No ${paymentType} price is set for this package.` };
  if (amount < 200) return { error: "Yoco does not accept payments below R2." };
  return { pkg, amount };
}

exports.handler = async (event) => {
  if (event.httpMethod === "OPTIONS") return { statusCode: 204, body: "" };
  if (event.httpMethod !== "POST") return json(405, { error: "Method not allowed." });

  const secretKey = process.env.YOCO_SECRET_KEY;
  if (!secretKey) {
    console.error("YOCO_SECRET_KEY is not set");
    return json(503, { error: "Online payments are not configured yet." });
  }

  let input;
  try {
    input = JSON.parse(event.body || "{}");
  } catch (e) {
    return json(400, { error: "Invalid request." });
  }

  const packageId = String(input.packageId || "");
  const paymentType = String(input.paymentType || "");
  if (!PAYMENT_TYPES.includes(paymentType)) return json(400, { error: "Choose deposit or full payment." });

  // travellers is a count, not a price. input.amount is never read.
  const found = findPrice(packageId, paymentType, input.travellers);
  if (found.error) return json(400, { error: found.error });
  const { pkg, amount } = found;

  // Never let the R10 test package take real money once live keys are in place.
  if (pkg.test && secretKey.startsWith("sk_live_")) {
    return json(400, { error: "The test package cannot be paid with live keys." });
  }

  const base = siteUrl(event);
  const payload = {
    amount,
    currency: catalogue.currency || "ZAR",
    successUrl: `${base}/payment-success.html?package=${encodeURIComponent(pkg.id)}`,
    cancelUrl: `${base}/payment-cancelled.html?package=${encodeURIComponent(pkg.id)}`,
    failureUrl: `${base}/payment-failed.html?package=${encodeURIComponent(pkg.id)}`,
    metadata: {
      packageId: pkg.id,
      packageName: pkg.name,
      paymentType,
      priceBasis: (pkg.pricing && pkg.pricing.basis) || "",
      source: "earthsigntravel.co.za",
      ...(found.travellers
        ? { travellers: String(found.travellers), totalCents: String(found.total) }
        : {}),
    },
  };

  try {
    const res = await fetch(YOCO_CHECKOUT_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${secretKey}`,
        "Idempotency-Key": crypto.randomUUID(),
      },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.redirectUrl) {
      console.error("Yoco checkout failed", res.status, data && (data.errorCode || data.message || data.description));
      return json(502, { error: "We couldn't start the payment. Please try again or WhatsApp us." });
    }
    console.log("Yoco checkout created", {
      checkoutId: data.id,
      packageId: pkg.id,
      paymentType,
      amount,
      travellers: found.travellers,
      mode: data.processingMode,
    });
    return json(200, { redirectUrl: data.redirectUrl, checkoutId: data.id });
  } catch (err) {
    console.error("Yoco request error", err && err.message);
    return json(502, { error: "We couldn't reach the payment provider. Please try again." });
  }
};

// Exported for tests and scripts.
exports.findPrice = findPrice;
exports.halfRoundedToCents = halfRoundedToCents;
exports.MAX_TRAVELLERS = MAX_TRAVELLERS;
exports.siteUrl = siteUrl;
exports.PUBLIC_SITE = PUBLIC_SITE;
