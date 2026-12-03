/* Decay app embed – shows a Decay code in a signup form's success message.
 *
 * Providers:
 *  - Klaviyo: listens for `klaviyoForms` submit events on window.
 *  - Shopify: the theme's own newsletter form. It reloads the page after a
 *    signup (?customer_posted=true), so the email is kept in sessionStorage
 *    across that reload and the code is shown in a small card.
 *  - Custom: call `window.Decay.issue(formId, email)` (returns a Promise of
 *    {ok, code?}), or dispatch `new CustomEvent("decay:submit", {detail: {formId, email}})`
 *    on document. Map these forms in the app as "Other form".
 */
(function () {
  "use strict";
  if (window.Decay && window.Decay.__loaded) return;

  var S = window.DecayEmbedSettings || {};
  var PROXY = S.proxy || "/apps/decay";
  var PLACEHOLDER = "{DECAY_CODE}";
  var WATCH_MS = 60000;

  var config = null; // {token, reveal, forms: [{provider, formId}]}
  var configPromise = null;
  var lastEmail = "";
  var display = null; // text that replaces the placeholder (null = still loading)
  var replaced = []; // text nodes we wrote the loading text into
  var observer = null;
  var stopTimer = null;
  var PENDING_KEY = "decay:pending";

  function loadConfig() {
    if (!configPromise) {
      configPromise = fetch(PROXY + "/config", { credentials: "same-origin", headers: { Accept: "application/json" } })
        .then(function (r) { return r.ok ? r.json() : { forms: [] }; })
        .catch(function () { return { forms: [] }; })
        .then(function (c) { config = c; return c; });
    }
    return configPromise;
  }

  function isMapped(provider, formId) {
    return ((config && config.forms) || []).some(function (f) {
      return f.provider === provider && String(f.formId) === String(formId);
    });
  }

  // ---------- placeholder replacement ----------

  function currentText() {
    return display === null ? (S.loadingText || "…") : display;
  }

  function setText(node, value) {
    // Only write when the value changes: writing the same text would trigger the
    // MutationObserver again and loop forever.
    if (node.nodeValue !== value) node.nodeValue = value;
  }

  function scan() {
    if (!document.body) return;
    var walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null);
    var node;
    var found = [];
    while ((node = walker.nextNode())) {
      if (node.nodeValue && node.nodeValue.indexOf(PLACEHOLDER) !== -1) found.push(node);
    }
    found.forEach(function (n) {
      var parts = n.nodeValue.split(PLACEHOLDER);
      replaced.push({ node: n, parts: parts });
      setText(n, parts.join(currentText()));
    });
  }

  function refreshReplaced() {
    replaced.forEach(function (r) {
      if (r.node.isConnected) setText(r.node, r.parts.join(currentText()));
    });
  }

  function watch() {
    scan();
    if (!observer && window.MutationObserver) {
      observer = new MutationObserver(function () { scan(); });
      observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    }
    clearTimeout(stopTimer);
    stopTimer = setTimeout(function () {
      if (observer) observer.disconnect();
      observer = null;
    }, WATCH_MS);
  }

  function show(text) {
    display = text;
    refreshReplaced();
    watch();
  }

  // ---------- code card (theme newsletter form) ----------

  function showCard(res) {
    if (!document.body) return;
    var old = document.getElementById("decay-card");
    if (old) old.remove();
    // A custom element, not a div: many themes hide empty divs (div:empty
    // {display:none}), and the card's content lives in a shadow root.
    var host = document.createElement("decay-card");
    host.id = "decay-card";
    host.style.cssText =
      "display:block !important;position:fixed;right:16px;bottom:16px;z-index:2147483000;max-width:calc(100vw - 32px)";
    var root = host.attachShadow ? host.attachShadow({ mode: "open" }) : host;
    var style = document.createElement("style");
    style.textContent =
      ".c{width:320px;max-width:100%;box-sizing:border-box;background:#fff7ec;color:#2b1407;border-radius:18px;padding:20px 20px 16px;" +
      "font:15px/1.4 system-ui,-apple-system,sans-serif;box-shadow:0 20px 50px -12px rgba(43,20,7,.45)}" +
      ".l{color:#6b3f22;font-size:13px;margin:0 32px 6px 0}.v{font-size:34px;font-weight:800;letter-spacing:-.03em;margin:0 0 8px}" +
      ".k{font:600 16px ui-monospace,Menlo,monospace;letter-spacing:.04em;background:#ffe2cc;border-radius:10px;padding:10px 12px;margin:0 0 10px;word-break:break-all}" +
      ".n{font-size:13px;color:#6b3f22;margin:0 0 12px}.r{display:flex;gap:8px}" +
      "button{font:600 14px system-ui,sans-serif;border:0;border-radius:999px;padding:0 16px;min-height:40px;cursor:pointer}" +
      ".p{background:#2b1407;color:#fff7ec}.x{position:absolute;top:10px;right:10px;background:transparent;color:#6b3f22;min-height:36px;padding:0 10px}";
    var card = document.createElement("div");
    card.className = "c";
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-label", "Your discount code");
    card.style.position = "relative";
    function el(tag, cls, text) {
      var e = document.createElement(tag);
      if (cls) e.className = cls;
      if (text) e.textContent = text;
      return e;
    }
    var close = el("button", "x", "\u00d7");
    close.setAttribute("aria-label", "Close");
    close.onclick = function () { host.remove(); };
    card.appendChild(close);
    if (res.code) {
      card.appendChild(el("p", "l", "Thanks for subscribing! Your welcome code"));
      if (res.value) card.appendChild(el("p", "v", res.value));
      card.appendChild(el("p", "k", res.code));
      card.appendChild(el("p", "n", S.autoApply ? "It's applied to your cart. Its value drops over time, so use it soon." : "Its value drops over time, so use it soon."));
      var row = el("div", "r");
      var copy = el("button", "p", "Copy code");
      copy.onclick = function () {
        try {
          navigator.clipboard.writeText(res.code);
          copy.textContent = "Copied";
        } catch (e) {}
      };
      row.appendChild(copy);
      card.appendChild(row);
    } else {
      card.appendChild(el("p", "l", "Thanks for subscribing!"));
      card.appendChild(el("p", "n", "Your welcome code is on its way to your inbox."));
    }
    root.appendChild(style);
    root.appendChild(card);
    document.body.appendChild(host);
  }

  function isNewsletterForm(form) {
    if (!form || !form.querySelector) return false;
    if (!form.querySelector('input[name="contact[email]"]')) return false;
    var tags = form.querySelector('input[name="contact[tags]"]');
    return !!(tags && /newsletter/i.test(tags.value));
  }

  document.addEventListener("submit", function (e) {
    var form = e.target;
    if (!isNewsletterForm(form)) return;
    var email = (form.querySelector('input[name="contact[email]"]').value || "").trim();
    if (!/@/.test(email)) return;
    try {
      sessionStorage.setItem(PENDING_KEY, JSON.stringify({ email: email, t: Date.now() }));
    } catch (err) {}
  }, true);

  function resumeNewsletterSignup() {
    var pending = null;
    try {
      pending = JSON.parse(sessionStorage.getItem(PENDING_KEY) || "null");
    } catch (err) {}
    if (!pending || !pending.email) return;
    if (!/customer_posted=true/.test(location.search)) return;
    try {
      sessionStorage.removeItem(PENDING_KEY);
    } catch (err) {}
    if (Date.now() - pending.t > 15 * 60 * 1000) return;
    issue("shopify", "newsletter", pending.email);
  }

  // ---------- issuing ----------

  function post(body) {
    return fetch(PROXY + "/issue", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(body),
    }).then(function (r) {
      return r.json().catch(function () { return { ok: false, error: "bad_response" }; });
    });
  }

  function wait(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  }

  function issue(provider, formId, email) {
    return loadConfig().then(function () {
      if (!isMapped(provider, formId)) return { ok: false, error: "form_not_mapped" };
      display = null;
      watch(); // show the loading text as soon as the success step appears
      if (!email) {
        show(S.errorText || "");
        return { ok: false, error: "no_email" };
      }
      var body = { provider: provider, formId: String(formId), email: email, token: config.token };
      return post(body)
        .then(function (res) {
          if (res && res.error === "too_fast") return wait(2500).then(function () { return post(body); });
          return res;
        })
        .then(function (res) {
          if (provider === "shopify" && res && res.ok) showCard(res);
          if (res && res.ok && res.code) {
            show(res.code);
            if (S.autoApply) {
              fetch("/discount/" + encodeURIComponent(res.code) + "?redirect=" + encodeURIComponent("/cart.js"), {
                credentials: "same-origin",
              }).catch(function () {});
            }
          } else if (res && res.ok && res.emailed) {
            show(S.emailedText || "");
          } else {
            show(S.errorText || "");
          }
          return res;
        });
    }).catch(function () {
      show(S.errorText || "");
      return { ok: false, error: "network" };
    });
  }

  // ---------- providers ----------

  // Remember the last email typed anywhere, as a fallback when a provider's
  // event doesn't include it.
  document.addEventListener("input", function (e) {
    var t = e.target;
    if (!t || t.tagName !== "INPUT") return;
    var looksLikeEmail = t.type === "email" || /email/i.test(t.name || "") || /email/i.test(t.autocomplete || "");
    if (looksLikeEmail && /@/.test(t.value)) lastEmail = t.value.trim();
  }, true);

  window.addEventListener("klaviyoForms", function (e) {
    var d = e && e.detail;
    if (!d || d.type !== "submit") return;
    var email = (d.metaData && (d.metaData.$email || d.metaData.email)) || lastEmail;
    issue("klaviyo", d.formId, email);
  });

  document.addEventListener("decay:submit", function (e) {
    var d = (e && e.detail) || {};
    issue("custom", d.formId, d.email || lastEmail);
  });

  window.Decay = {
    __loaded: true,
    issue: function (formId, email) { return issue("custom", formId, email); },
  };

  // Fetch the config early so the page token is old enough by the time the
  // customer submits a form.
  loadConfig().then(resumeNewsletterSignup);
})();
