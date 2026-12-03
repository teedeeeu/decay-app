/* Decay app embed – shows a Decay code in a signup form's success message.
 *
 * Providers:
 *  - Klaviyo: listens for `klaviyoForms` submit events on window.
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
  loadConfig();
})();
