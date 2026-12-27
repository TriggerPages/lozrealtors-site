var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// build/worker.js
var worker_default = {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === "/api/lead" && request.method === "POST") {
      let lead;
      try {
        lead = JSON.parse(await request.text());
      } catch (e) {
        lead = { parse_error: true };
      }
      const json = /* @__PURE__ */ __name((ok, status) => new Response(JSON.stringify({ ok }), {
        status,
        headers: { "content-type": "application/json", "cache-control": "no-store" }
      }), "json");
      const token = lead && lead["cf-turnstile-response"];
      const trapped = !!(lead && String(lead._hp || "").trim());
      if (lead) {
        delete lead["cf-turnstile-response"];
        delete lead._hp;
      }
      if (trapped) return json(true, 200);
      let human = false;
      if (token && env.TURNSTILE_SECRET) {
        try {
          const body = new FormData();
          body.append("secret", env.TURNSTILE_SECRET);
          body.append("response", String(token).slice(0, 2048));
          const ip = request.headers.get("cf-connecting-ip");
          if (ip) body.append("remoteip", ip);
          const r = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body });
          human = (await r.json()).success === true;
        } catch (e) {
          console.log("turnstile verify error", e && e.message);
        }
      }
      if (!human) return json(false, 403);
      const ts = (/* @__PURE__ */ new Date()).toISOString();
      const rec = Object.assign({}, lead, {
        _received: ts,
        _ip: request.headers.get("cf-connecting-ip") || "",
        _country: request.cf && request.cf.country || "",
        _ua: request.headers.get("user-agent") || ""
      });
      let delivered = false;
      try {
        const fwd = await fetch("https://leads.triggerportal.com/lead", {
          method: "POST",
          headers: { "content-type": "application/json", "origin": "https://lozrealtors.com" },
          body: JSON.stringify(Object.assign({}, lead, { form: lead.form || "realtors" }))
        });
        delivered = fwd.ok;
      } catch (e) {
        console.log("central forward failed", e && e.message);
      }
      if (!delivered) {
        try {
          if (env.LEADS) {
            const key = "lead:" + ts + ":" + Math.random().toString(36).slice(2, 8);
            await env.LEADS.put(key, JSON.stringify(rec));
          }
        } catch (e) {
        }
      }
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "content-type": "application/json", "cache-control": "no-store" }
      });
    }
    return env.ASSETS.fetch(request);
  }
};
export {
  worker_default as default
};
