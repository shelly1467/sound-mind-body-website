(() => {
  const measurementId = "G-DWY07139HF";
  const preferenceKey = "smb-analytics-choice";
  const disableFlag = `ga-disable-${measurementId}`;
  const preferenceLifetime = 180 * 24 * 60 * 60 * 1000;
  const origin = "https://soundmindanbody.com";
  const publicReferrers = new Set([
    "www.google.com", "www.google.co.uk", "www.google.ca", "www.google.com.au", "www.bing.com",
    "search.yahoo.com", "duckduckgo.com", "search.brave.com", "chatgpt.com", "www.perplexity.ai",
    "copilot.microsoft.com", "www.youtube.com", "youtu.be", "sm-b-shop.fourthwall.com",
    "grateful.org", "everydaypower.com", "aspiremag.net", "www.myhopemag.com", "www.expertonyourlife.com",
    "yourdream.liveyourdream.org", "insighttimer.com", "curlie.org", "www.elephantjournal.com",
    "tinybuddha.com", "theabilitytoolbox.com", "themighty.com", "mstrust.org.uk", "ms-uk.org"
  ]);
  const siteSections = new Map([
    ["/", "Home"], ["/about/", "About"], ["/blog/", "Blog"], ["/videos/", "Videos"],
    ["/affirmation-music/", "Affirmation Music"], ["/privacy/", "Privacy"]
  ]);
  let active = false;
  let tagAdded = false;
  let temporaryChoice;
  let shouldReturnFocus = false;

  function recordedChoice() {
    if (navigator.globalPrivacyControl === true) return "decline";
    if (temporaryChoice) return temporaryChoice;
    try {
      const saved = JSON.parse(localStorage.getItem(preferenceKey));
      if (saved?.expiresAt > Date.now() && ["allow", "decline"].includes(saved.choice)) {
        return saved.choice;
      }
    } catch {
      // The current page can still honor a choice when browser storage is blocked.
    }
  }

  function analyticsPage() {
    const path = location.pathname.replace(/\/index\.html$/, "/");
    if (path.startsWith("/blog/")) return "/blog/";
    if (["/self-love-affirmations/", "/confidence-affirmations/", "/abundance-affirmations/", "/healing-music/"].includes(path)) {
      return "/affirmation-music/";
    }
    return siteSections.has(path) ? path : "/";
  }

  function analyticsReferrer() {
    if (!document.referrer) return origin + "/";
    try {
      const referrer = new URL(document.referrer);
      if (referrer.origin === origin) return origin + "/";
      if (publicReferrers.has(referrer.hostname)) return `https://${referrer.hostname}/`;
    } catch {
      return origin + "/";
    }
    return "https://other-referral.invalid/";
  }

  function startAnalytics() {
    if (active || location.origin !== origin || recordedChoice() !== "allow") return;
    active = true;
    window[disableFlag] = false;
    if (!tagAdded) {
      tagAdded = true;
      window.dataLayer = window.dataLayer || [];
      window.gtag = function () { window.dataLayer.push(arguments); };
      window.gtag("consent", "default", {
        analytics_storage: "granted", ad_storage: "denied", ad_user_data: "denied",
        ad_personalization: "denied"
      });
      const path = analyticsPage();
      window.gtag("set", {
        page_location: origin + path,
        page_referrer: analyticsReferrer(),
        page_title: siteSections.get(path),
        url_passthrough: false
      });
      window.gtag("js", new Date());
      window.gtag("config", measurementId, {
        send_page_view: false, allow_google_signals: false, allow_ad_personalization_signals: false,
        cookie_expires: preferenceLifetime / 1000, cookie_update: false
      });
      const tag = document.createElement("script");
      tag.async = true;
      tag.referrerPolicy = "no-referrer";
      tag.src = `https://www.googletagmanager.com/gtag/js?id=${measurementId}`;
      document.head.append(tag);
    } else {
      window.gtag("consent", "update", { analytics_storage: "granted" });
    }
    window.gtag("event", "page_view");
  }

  function stopAnalytics() {
    active = false;
    window[disableFlag] = true;
    if (tagAdded) window.gtag("consent", "update", { analytics_storage: "denied" });
    for (const name of ["_ga", `_ga_${measurementId.slice(2)}`]) {
      document.cookie = `${name}=; Max-Age=0; Path=/`;
      if (location.origin === origin) {
        document.cookie = `${name}=; Max-Age=0; Path=/; Domain=soundmindanbody.com; Secure`;
      }
    }
  }

  function record(choice) {
    const allowed = choice === "allow" && navigator.globalPrivacyControl !== true;
    temporaryChoice = allowed ? "allow" : "decline";
    try {
      localStorage.setItem(preferenceKey, JSON.stringify({
        choice: temporaryChoice, expiresAt: Date.now() + preferenceLifetime
      }));
    } catch {
      // The choice stays effective until the visitor leaves this page.
    }
    if (allowed) startAnalytics();
    else stopAnalytics();
  }

  function eventName(target) {
    if (target.closest("#topics .topic-card")) return "affirmation_generate";
    if (target.closest("#generate-another")) return "affirmation_another";
    if (target.closest("#listen-affirmation")) return "affirmation_listen_click";
    if (target.closest(".youtube-lite-button")) return "music_play_click";
    const link = target.closest("a[href]");
    if (!link || link.protocol !== "https:") return;
    if (link.hostname === "sm-b-shop.fourthwall.com") return "shop_click";
    if (link.relList.contains("sponsored") && (
      ["link.amazon", "amzn.to", "amazon.com"].includes(link.hostname) || link.hostname.endsWith(".amazon.com")
    )) return "affiliate_click";
    if (["www.youtube.com", "youtube.com", "youtu.be"].includes(link.hostname) &&
        (/^\/(watch|playlist)$/.test(link.pathname) || link.hostname === "youtu.be")) return "music_outbound_click";
  }

  const choicesLink = document.querySelector(".analytics-settings-link");
  const globalControlNote = document.querySelector("#analytics-global-privacy-control");
  if (globalControlNote && navigator.globalPrivacyControl === true) globalControlNote.hidden = false;
  const panel = document.createElement("section");
  panel.className = "analytics-notice";
  panel.hidden = true;
  panel.setAttribute("aria-labelledby", "analytics-notice-heading");
  panel.innerHTML = `
    <h2 id="analytics-notice-heading" tabindex="-1">Optional site analytics</h2>
    <p>Allow Google Analytics to measure page visits and use of site features. You can change your choice at any time.</p>
    <div class="analytics-notice-actions">
      <button type="button" data-analytics-choice="allow">Allow analytics</button>
      <button type="button" data-analytics-choice="decline">Keep analytics off</button>
      <a href="/privacy/">Privacy details</a>
    </div>`;
  document.body.append(panel);

  function showChoices(focusHeading = false) {
    panel.hidden = false;
    shouldReturnFocus = focusHeading;
    if (focusHeading) panel.querySelector("h2").focus();
  }

  document.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (target.closest("[data-open-analytics]") && navigator.globalPrivacyControl !== true) {
      event.preventDefault();
      showChoices(true);
      return;
    }
    const choice = target.closest("[data-analytics-choice]");
    if (choice) {
      record(choice.dataset.analyticsChoice);
      panel.hidden = true;
      if (shouldReturnFocus) choicesLink?.focus();
      return;
    }
    if (!active || recordedChoice() !== "allow") return;
    const name = eventName(target);
    if (name) window.gtag("event", name);
  }, true);

  window.addEventListener("storage", (event) => {
    if (event.key !== preferenceKey && event.key !== null) return;
    temporaryChoice = undefined;
    if (recordedChoice() === "allow") startAnalytics();
    else stopAnalytics();
    panel.hidden = recordedChoice() !== undefined;
  });

  const choice = recordedChoice();
  if (choice === "allow") startAnalytics();
  else {
    stopAnalytics();
    if (!choice) showChoices();
  }
})();
