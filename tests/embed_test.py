import json, sys, time
from playwright.sync_api import sync_playwright

JS = open(sys.argv[1]).read()
PAGE = """<!doctype html><html><body>
<input type="email" name="email" id="em">
<div id="form"></div>
<script>
window.DecayEmbedSettings = {proxy: "/apps/decay", loadingText: "...", emailedText: "check your inbox", errorText: "ERR", autoApply: true};
window.__calls = [];
window.fetch = function(url, opts) {
  window.__calls.push(String(url));
  if (String(url).endsWith('/config')) return Promise.resolve(new Response(JSON.stringify({token:'tok', reveal:true, forms:[{provider:'klaviyo', formId:'ABC'}]})));
  if (String(url).endsWith('/issue')) {
    var b = JSON.parse(opts.body);
    window.__lastBody = b;
    return new Promise(r => setTimeout(() => r(new Response(JSON.stringify({ok:true, code:'FK-0J3G2X7QPM'}))), 300));
  }
  return Promise.resolve(new Response('{}'));
};
</script>
<script>%s</script>
</body></html>""" % JS

with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page()
    errors = []
    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.set_content(PAGE)
    # customer types an email; Klaviyo event without $email (fallback path)
    pg.fill("#em", "ann@example.com")
    pg.evaluate("window.dispatchEvent(new CustomEvent('klaviyoForms', {detail:{type:'submit', formId:'ABC', metaData:{}}}))")
    # success step drawn 100 ms later, before the code is ready
    pg.wait_for_timeout(100)
    pg.evaluate("document.getElementById('form').innerHTML = '<p>Your code: <b>{DECAY_CODE}</b> – use it soon</p>'")
    pg.wait_for_timeout(50)
    loading = pg.inner_text("#form")
    pg.wait_for_timeout(600)
    final = pg.inner_text("#form")
    # success step redrawn later (some forms re-render) → replaced again
    pg.evaluate("document.getElementById('form').innerHTML = '<p>Again: {DECAY_CODE}</p>'")
    pg.wait_for_timeout(100)
    redrawn = pg.inner_text("#form")
    # unmapped form → untouched
    pg.evaluate("window.dispatchEvent(new CustomEvent('klaviyoForms', {detail:{type:'submit', formId:'OTHER', metaData:{$email:'x@y.com'}}}))")
    pg.wait_for_timeout(200)
    body = pg.evaluate("window.__lastBody")
    calls = pg.evaluate("window.__calls")
    # loop check: page must stay responsive
    t0 = time.time(); pg.evaluate("1+1"); responsive = time.time() - t0 < 1
    b.close()

print(json.dumps({"loading": loading, "final": final, "redrawn": redrawn, "body": body, "calls": calls, "errors": errors, "responsive": responsive}, indent=1))
assert "..." in loading and "{DECAY_CODE}" not in loading
assert final == "Your code: FK-0J3G2X7QPM – use it soon", final
assert redrawn == "Again: FK-0J3G2X7QPM"
assert body["email"] == "ann@example.com" and body["formId"] == "ABC" and body["token"] == "tok"
assert sum(1 for c in calls if c.endswith('/issue')) == 1
assert any('/discount/FK-0J3G2X7QPM' in c for c in calls)
assert not errors and responsive
print("EMBED OK")

# ---- Theme newsletter form: signup reloads the page, code shows in a card ----
NEWS = """<!doctype html><html><body>
<style>div:empty{display:none}</style>
<form method="post" action="/contact#footer" id="nl">
  <input type="hidden" name="contact[tags]" value="newsletter">
  <input type="email" name="contact[email]" id="nle">
  <button type="submit">Subscribe</button>
</form>
<script>
window.DecayEmbedSettings = {proxy: "/apps/decay", loadingText: "...", emailedText: "inbox", errorText: "ERR", autoApply: true};
window.__calls = [];
window.fetch = function(url, opts) {
  window.__calls.push(String(url));
  if (String(url).endsWith('/config')) return Promise.resolve(new Response(JSON.stringify({token:'tok', reveal:true, forms:[{provider:'shopify', formId:'newsletter'}]})));
  if (String(url).endsWith('/issue')) { window.__lastBody = JSON.parse(opts.body); return Promise.resolve(new Response(JSON.stringify({ok:true, code:'FK-NEWS000001', value:'50% off'}))); }
  return Promise.resolve(new Response('{}'));
};
</script>
<script>__JS__</script></body></html>""".replace("__JS__", JS)

with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page()
    errors = []
    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.route("http://shop.test/**", lambda route: route.fulfill(status=200, content_type="text/html", body=NEWS))
    pg.goto("http://shop.test/")
    pg.fill("#nle", "nina@example.com")
    pg.click("button[type=submit]")          # theme posts and reloads
    pg.goto("http://shop.test/?customer_posted=true#footer")
    pg.wait_for_timeout(500)
    card = pg.evaluate("(() => { const h = document.getElementById('decay-card'); return h && h.getBoundingClientRect().height > 50 ? h.shadowRoot.textContent : null })()")
    body = pg.evaluate("window.__lastBody")
    b.close()
print("card:", card, "body:", body)
assert card and "FK-NEWS000001" in card and "50% off" in card, card
assert body["provider"] == "shopify" and body["formId"] == "newsletter" and body["email"] == "nina@example.com"
assert not errors, errors
print("NEWSLETTER OK")
