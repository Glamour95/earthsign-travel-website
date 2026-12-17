/* Earthsign Travel - site script
   - Mobile menu
   - Packages rendered from data/packages.json, with filters
   - Pay deposit / Pay in full -> /api/create-checkout (Netlify function) -> Yoco
   - Enquiry forms: Netlify Forms, with an email fallback */

(function () {
  "use strict";

  var EMAIL = "bookings@earthsigntravel.co.za";
  var WHATSAPP = "27737409310";
  var CHECKOUT_ENDPOINT = "/api/create-checkout";

  /* ---------- Menu ---------- */
  var toggle = document.querySelector(".nav-toggle");
  var nav = document.getElementById("nav");
  if (toggle && nav) {
    toggle.addEventListener("click", function () {
      var open = nav.classList.toggle("open");
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
    });
    nav.querySelectorAll("a").forEach(function (a) {
      a.addEventListener("click", function () {
        nav.classList.remove("open");
        toggle.setAttribute("aria-expanded", "false");
      });
    });
  }

  document.querySelectorAll("[data-year]").forEach(function (el) {
    el.textContent = new Date().getFullYear();
  });

  /* ---------- Reveal on scroll ---------- */
  var reveals = document.querySelectorAll(".reveal");
  if ("IntersectionObserver" in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); }
      });
    }, { rootMargin: "0px 0px -40px 0px" });
    reveals.forEach(function (el) { io.observe(el); });
  } else {
    reveals.forEach(function (el) { el.classList.add("in"); });
  }

  /* ---------- Helpers ---------- */
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function rand(cents) {
    var r = cents / 100;
    return "R" + r.toLocaleString("en-ZA", { minimumFractionDigits: r % 1 ? 2 : 0, maximumFractionDigits: 2 });
  }
  function prefillInterest(value) {
    document.querySelectorAll("[data-interest]").forEach(function (sel) {
      var found = Array.prototype.some.call(sel.options, function (o) { return o.text === value; });
      if (!found && value) {
        var opt = document.createElement("option");
        opt.text = value;
        sel.add(opt);
      }
      sel.value = value;
    });
  }

  document.addEventListener("click", function (e) {
    var q = e.target.closest("[data-quote]");
    if (q) prefillInterest(q.getAttribute("data-quote"));
  });

  /* Catalogue cards link here as index.html?package=<slug>#enquire. */
  var packageSlug = new URLSearchParams(window.location.search).get("package");
  if (packageSlug && document.querySelector("[data-interest]")) {
    fetch("data/catalogue.json", { cache: "no-cache" })
      .then(function (r) { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
      .then(function (data) {
        var match = (data.packages || []).find(function (p) {
          return p.slug === packageSlug && !p.do_not_publish;
        });
        prefillInterest(match && match.title ? match.title : packageSlug);
      })
      .catch(function () { prefillInterest(packageSlug); });
  }

  /* ---------- Packages ---------- */
  var grid = document.querySelector("[data-packages]");
  var filters = document.querySelector("[data-filters]");
  var catalogue = null;

  function lengthMatches(p, len) {
    if (!len) return true;
    var min = p.nightsMin || 0, max = p.nightsMax || min;
    var ranges = { weekend: [1, 3], short: [4, 6], week: [7, 99] };
    var r = ranges[len];
    return max >= r[0] && min <= r[1];
  }

  function waBookHref(name) {
    var text = "Hello Earthsign Travel, I'd like to book the " + name + " package.";
    return "https://wa.me/" + WHATSAPP + "?text=" + encodeURIComponent(text);
  }

  function card(p) {
    var regions = catalogue.regions || {}, budgets = catalogue.budgets || {};
    var pricing = p.pricing || null;
    var full = pricing && pricing.full;
    var dep = pricing && pricing.deposit;
    var priced = !!pricing && (Number.isInteger(full) || Number.isInteger(dep));
    var tag = p.test ? '<span class="pkg-tag pkg-tag--test">Test only</span>'
      : '<span class="pkg-tag">' + esc(regions[p.region] || p.region) + "</span>";
    var includes = (p.includes || []).map(function (i) { return "<li>" + esc(i) + "</li>"; }).join("");
    var price, actions;
    var wa = '<a class="btn btn--outline btn--sm" href="' + esc(waBookHref(p.name)) + '" target="_blank" rel="noopener">Book on WhatsApp</a>';
    if (priced && pricing.from && Number.isInteger(full)) {
      price = '<div class="pkg-price">From ' + rand(full) +
        ' <small>' + esc(pricing.basis || "per person") + "</small></div>" +
        '<p class="pkg-note">The total is this from price times the number of travellers. Pay now charges that total. Pay deposit charges half of the total.</p>' +
        (pricing.note ? '<p class="pkg-note">' + esc(pricing.note) + "</p>" : "") +
        '<label class="pkg-travellers">Number of travellers' +
        '<input type="number" name="travellers" min="1" max="60" step="1" required inputmode="numeric" data-travellers data-per-person="' + full + '" aria-required="true">' +
        "</label>" +
        '<p class="pkg-totals" data-totals aria-live="polite">Enter the number of travellers (1 to 60) to see the total and the deposit.</p>';
      actions = wa +
        '<button class="btn btn--outline btn--sm" type="button" data-pay="deposit" data-id="' + esc(p.id) + '" aria-label="Pay deposit for ' + esc(p.name) + '">Pay deposit</button>' +
        '<button class="btn btn--gold btn--sm" type="button" data-pay="full" data-id="' + esc(p.id) + '" aria-label="Pay now for ' + esc(p.name) + '">Pay now</button>';
    } else if (priced) {
      var show = Number.isInteger(full) ? full : dep;
      price = '<div class="pkg-price">' + rand(show) +
        ' <small>' + esc(pricing.basis || "") + "</small></div>" +
        (Number.isInteger(dep) && Number.isInteger(full) ? '<div class="pkg-quote">Deposit ' + rand(dep) + "</div>" : "");
      if (pricing.note) price += '<p class="pkg-note">' + esc(pricing.note) + "</p>";
      actions = wa +
        (Number.isInteger(dep) ? '<button class="btn btn--outline btn--sm" type="button" data-pay="deposit" data-id="' + esc(p.id) + '" aria-label="Pay deposit for ' + esc(p.name) + '">Pay deposit</button>' : "") +
        (Number.isInteger(full) ? '<button class="btn btn--gold btn--sm" type="button" data-pay="full" data-id="' + esc(p.id) + '" aria-label="Pay now for ' + esc(p.name) + '">Pay now</button>' : "");
    } else {
      price = '<div class="pkg-quote">Enquire for price</div>';
      actions = wa + '<a class="btn btn--gold btn--sm" href="#enquire" data-quote="' + esc(p.name) + '">Enquire for price</a>';
    }
    return '<article class="pkg">' +
      '<div class="pkg-media"><img src="' + esc(p.image || "images/logo-banner.webp") + '" alt="" loading="lazy">' + tag + "</div>" +
      '<div class="pkg-body">' +
      '<div class="pkg-meta"><span class="chip">' + esc(budgets[p.budget] || p.budget) + '</span><span class="chip">' + esc(p.lengthLabel || "") + "</span></div>" +
      "<h3>" + esc(p.name) + "</h3><p>" + esc(p.summary) + "</p>" +
      (includes ? "<ul>" + includes + "</ul>" : "") + price +
      '<div class="pkg-actions">' + actions + "</div>" +
      '<p class="pkg-error" role="alert"></p>' +
      "</div></article>";
  }

  function render() {
    if (!grid || !catalogue) return;
    var f = filters ? new FormData(filters) : new FormData();
    var region = f.get("region") || "", budget = f.get("budget") || "", len = f.get("length") || "";
    var list = (catalogue.packages || []).filter(function (p) {
      if (p.active === false) return false;
      // Keep the test package in the catalogue so checkout can still price it,
      // but do not show a card or pay button for it.
      if (p.test) return false;
      if (region && p.region !== region) return false;
      if (budget && p.budget !== budget) return false;
      if (len && !lengthMatches(p, len)) return false;
      return true;
    });
    // Priced packages first, test package last.
    list.sort(function (a, b) {
      return (a.test ? 2 : a.pricing ? 0 : 1) - (b.test ? 2 : b.pricing ? 0 : 1);
    });
    grid.innerHTML = list.length ? list.map(card).join("")
      : '<p class="empty">No packages match those filters yet. <a href="#enquire">Ask us for a custom quote</a> and we\'ll find options.</p>';
  }

  function fillSelect(name, map) {
    var sel = filters && filters.querySelector('[name="' + name + '"]');
    if (!sel) return;
    Object.keys(map).forEach(function (k) {
      if (k === "test") return;
      var o = document.createElement("option");
      o.value = k; o.text = map[k];
      sel.add(o);
    });
  }

  if (grid) {
    fetch("data/packages.json", { cache: "no-cache" })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (data) {
        catalogue = data;
        fillSelect("region", data.regions || {});
        fillSelect("budget", data.budgets || {});
        render();
      })
      .catch(function () {
        grid.innerHTML = '<p class="empty">Packages could not load. Please <a href="#enquire">ask us for a quote</a>.</p>';
      });
    if (filters) {
      filters.addEventListener("change", render);
      filters.addEventListener("reset", function () { setTimeout(render, 0); });
      filters.addEventListener("submit", function (e) { e.preventDefault(); });
    }

    function bookingFigures(perPersonCents, travellers) {
      var total = perPersonCents * travellers;
      return { total: total, deposit: Math.round(total / 2) };
    }

    function showBookingTotals(cardEl) {
      var input = cardEl.querySelector("[data-travellers]");
      var out = cardEl.querySelector("[data-totals]");
      if (!input || !out) return;
      var perPerson = Number(input.getAttribute("data-per-person"));
      var raw = String(input.value).trim();
      var travellers = Number(raw);
      if (!raw || !Number.isInteger(travellers) || travellers < 1 || travellers > 60) {
        out.textContent = "Enter the number of travellers (1 to 60) to see the total and the deposit.";
        return;
      }
      var figures = bookingFigures(perPerson, travellers);
      var people = travellers === 1 ? "traveller" : "travellers";
      out.textContent = "Total " + rand(figures.total) + " for " + travellers + " " + people + ". Deposit " + rand(figures.deposit) + ", half the total.";
    }

    grid.addEventListener("input", function (e) {
      var input = e.target.closest("[data-travellers]");
      if (!input) return;
      showBookingTotals(input.closest(".pkg"));
    });

    grid.addEventListener("click", function (e) {
      var btn = e.target.closest("[data-pay]");
      if (!btn) return;
      var cardEl = btn.closest(".pkg");
      var errEl = cardEl.querySelector(".pkg-error");
      errEl.textContent = "";
      var travellersInput = cardEl.querySelector("[data-travellers]");
      var payload = { packageId: btn.getAttribute("data-id"), paymentType: btn.getAttribute("data-pay") };
      if (travellersInput) {
        var raw = String(travellersInput.value).trim();
        var travellers = Number(raw);
        if (!raw || !Number.isInteger(travellers) || travellers < 1 || travellers > 60) {
          errEl.textContent = "Enter the number of travellers (1 to 60).";
          travellersInput.focus();
          return;
        }
        payload.travellers = travellers;
      }
      var buttons = btn.parentNode.querySelectorAll("button");
      buttons.forEach(function (b) { b.disabled = true; });
      var label = btn.textContent;
      btn.textContent = "Opening secure checkout…";
      fetch(CHECKOUT_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // Package id, payment type, and traveller count only. The server sets the amount.
        body: JSON.stringify(payload)
      })
        .then(function (r) {
          return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, d: d }; });
        })
        .then(function (res) {
          if (res.ok && res.d.redirectUrl) {
            window.location.href = res.d.redirectUrl;
            return;
          }
          throw new Error(res.d.error || "Online payments are not available right now.");
        })
        .catch(function (err) {
          var msg = err && err.message && err.message.indexOf("Failed to fetch") === -1 ? err.message : "Online payments are not available right now.";
          errEl.innerHTML = esc(msg) + ' <a href="https://wa.me/' + WHATSAPP + '" target="_blank" rel="noopener">WhatsApp us</a> to book.';
          buttons.forEach(function (b) { b.disabled = false; });
          btn.textContent = label;
        });
    });
  }

  /* ---------- Enquiry forms ----------
     On Netlify, submissions go to Netlify Forms (set email notifications to
     bookings@earthsigntravel.co.za in the Netlify dashboard). If the POST fails,
     we open a pre-filled email to that address. */
  document.querySelectorAll("[data-enquiry-form]").forEach(function (form) {
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var status = form.querySelector(".form-status");
      var submit = form.querySelector('[type="submit"]');
      var data = new FormData(form);
      if (data.get("bot-field")) return;
      submit.disabled = true;
      status.className = "form-status";
      status.textContent = "Sending…";

      var body = new URLSearchParams(data).toString();
      fetch("/", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: body })
        .then(function (r) {
          if (!r.ok) throw new Error(r.status);
          window.location.href = "enquiry-sent.html";
        })
        .catch(function () {
          var lines = [];
          data.forEach(function (v, k) {
            if (["form-name", "bot-field"].indexOf(k) === -1 && v) lines.push(k.replace(/_/g, " ") + ": " + v);
          });
          var subject = "Travel enquiry: " + (data.get("interest") || "New trip") + " - " + (data.get("name") || "");
          window.location.href = "mailto:" + EMAIL + "?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(lines.join("\n"));
          status.className = "form-status ok";
          status.textContent = "Your email app should open with your enquiry ready to send. If it doesn't, email " + EMAIL + " or WhatsApp +27 73 740 9310.";
          submit.disabled = false;
        });
    });
  });

  /* ---------- Newsletter (Netlify Forms, form name "newsletter") ---------- */
  document.querySelectorAll("[data-newsletter-form]").forEach(function (form) {
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var status = form.querySelector(".form-status");
      var submit = form.querySelector('[type="submit"]');
      var data = new FormData(form);
      if (data.get("bot-field")) return;
      submit.disabled = true;
      status.className = "form-status";
      status.textContent = "Sending…";
      fetch("/", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams(data).toString()
      })
        .then(function (r) {
          if (!r.ok) throw new Error(String(r.status));
          form.hidden = true;
          var thanks = form.parentNode.querySelector(".newsletter-thanks");
          if (thanks) thanks.hidden = false;
        })
        .catch(function () {
          status.className = "form-status err";
          status.textContent = "We couldn't sign you up just now. Email " + EMAIL + " and we'll add you.";
          submit.disabled = false;
        });
    });
  });
})();
