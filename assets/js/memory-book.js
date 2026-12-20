(() => {
  "use strict";
  const base = "https://bncqcdlzmawlmfworalq.supabase.co/rest/v1/btp_records_memories";
  const publicKey = "sb_publishable_yz-vrCD_has1enE2Zh5qyQ_IAz7gk80";
  const headers = {apikey:publicKey, Authorization:"Bearer "+publicKey, Accept:"application/json"};
  const $ = id => document.getElementById(id);
  const form = $("memory-form");
  const submit = $("memory-submit");
  const status = $("memory-form-status");
  const story = $("memory-story");
  const list = $("memory-entries");
  const galleryStatus = $("memory-gallery-status");
  const more = $("memory-more");
  const pageSize = 12;
  let offset = 0;
  let loading = false;
  let sending = false;
  function message(text, error = false) {
    status.textContent = text;
    status.dataset.error = String(error);
  }
  function count() {
    $("memory-count").textContent = story.value.length.toLocaleString("en-US") + " / 2,000 characters";
  }
  function node(tag, content, className) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    el.textContent = content;
    return el;
  }
  async function request(url, options = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetch(url, {...options,headers:{...headers,...(options.headers || {})},signal:controller.signal,cache:"no-store"});
      if (!response.ok) {
        const error = new Error("Request failed");
        error.status = response.status;
        try { error.code = (await response.json()).code; } catch (_) {}
        throw error;
      }
      return response;
    } finally { clearTimeout(timer); }
  }
  async function loadEntries() {
    if (loading) return;
    loading = true;
    more.disabled = true;
    galleryStatus.textContent = "Loading approved memories…";
    try {
      const query = "?select=id,display_name,hometown,era,story,created_at&status=eq.approved&order=created_at.desc,id.desc&limit=" + (pageSize + 1) + "&offset=" + offset;
      const rows = await (await request(base + query)).json();
      if (!Array.isArray(rows)) throw new Error("Invalid response");
      rows.slice(0,pageSize).forEach(row => {
        const article = node("article","","memory-entry");
        article.append(node("h3",row.display_name), node("p",[row.hometown,row.era].filter(Boolean).join(" · "),"memory-meta"),node("p",row.story,"memory-text"));
        list.append(article);
      });
      offset += Math.min(rows.length,pageSize);
      more.hidden = rows.length <= pageSize;
      more.textContent = "Load more memories";
      galleryStatus.textContent = offset ? offset + (offset === 1 ? " memory" : " memories") + " shown." : "No approved memories yet. Be the first to share a story.";
    } catch (_) {
      galleryStatus.textContent = "Memories couldn't be loaded. Please try again.";
      more.hidden = false;
      more.textContent = "Try again";
    } finally { loading = false; more.disabled = false; }
  }
  story.addEventListener("input",count);
  more.addEventListener("click",loadEntries);
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (sending || !form.reportValidity()) return;
    const get = id => $(id).value.trim();
    const payload = {display_name:get("memory-name"),hometown:get("memory-town"),era:get("memory-era"),story:get("memory-story"),consent:$("memory-consent").checked};
    if (form.elements.website.value) { message("Could not submit this entry. Please leave the extra field blank.",true); return; }
    if (!payload.display_name || payload.hometown.length<2 || payload.story.length<20 || !payload.consent) {
      message("Add your name, hometown, and at least 20 characters of your memory, then check the permission box.",true); return;
    }
    if (/https?:\/\/|www\.|[\w.+-]+@[\w.-]+\.[a-z]{2,}/i.test([payload.display_name,payload.hometown,payload.era,payload.story].join(" "))) {
      message("Please remove links and email addresses before submitting.",true); return;
    }
    sending=true; submit.disabled=true; submit.textContent="Submitting…"; message("");
    try {
      await request(base,{method:"POST",headers:{"Content-Type":"application/json",Prefer:"return=minimal"},body:JSON.stringify(payload)});
      form.reset(); count();
      message("Thank you for signing the Bootheel Memory Book! Your memory was received and is awaiting review. It will appear publicly if approved.");
    } catch (error) {
      message(error.code==="P0001" || error.status===429 ? "The Memory Book is busy. Please try again later; your words are still here." : "We couldn't confirm your submission. Your words are still here. Please try again later.",true);
    } finally { sending=false; submit.disabled=false; submit.textContent="Submit for review"; }
  });
  submit.disabled=false;
  count();
  loadEntries();
})();
