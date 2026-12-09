/**
 * Tiny cookieless tracker for the public site (getdecay.site). Sends a page
 * view on load and one event per click on a link or button. No cookies; the
 * only thing stored in the browser is the owner's own "don't count me" switch
 * (visit any page with ?notrack=1, undo with ?notrack=0).
 */
export const TRACKER = `(function(){try{
var s=new URLSearchParams(location.search),n=s.get("notrack");
if(n==="1")localStorage.setItem("decay:notrack","1");if(n==="0")localStorage.removeItem("decay:notrack");
if(localStorage.getItem("decay:notrack")==="1")return;
}catch(e){}
function send(d){d.p=location.pathname;var b=JSON.stringify(d);
if(navigator.sendBeacon){navigator.sendBeacon("/e",new Blob([b],{type:"text/plain"}))}
else{fetch("/e",{method:"POST",body:b,keepalive:true})}}
send({k:"pageview",r:document.referrer,q:location.search});
var used={};
document.addEventListener("click",function(e){var el=e.target&&e.target.closest&&e.target.closest("[data-track],a,button,summary");if(!el)return;
var l=el.getAttribute("data-track")||(el.textContent||"").replace(/\\s+/g," ").trim().slice(0,60)||el.getAttribute("aria-label")||"(no text)";
send({k:"click",l:l,h:el.getAttribute("href")||""})},true);
document.addEventListener("change",function(e){var el=e.target;if(!el||el.type!=="range")return;
var l=el.getAttribute("data-track")||el.getAttribute("aria-label")||"Slider";if(used[l])return;used[l]=1;send({k:"click",l:l,h:""})},true);
})();`;
