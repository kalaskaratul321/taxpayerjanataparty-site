(function () {
  const API = "/.netlify/functions/visitor";
  const SESSION_KEY = "tjp_visit_tracked";
  const KNOWN_COUNTRIES_KEY = "tjp_known_countries";
  const COUNTAPI_NS = "tjp";
  const COUNTAPI_VISITS = "visits";
  const COMMON_COUNTRIES = ["IN", "US", "GB", "CA", "AU", "DE", "AE", "SG", "FR", "NL"];

  const els = {
    total: document.getElementById("visitor-total"),
    you: document.getElementById("visitor-you"),
    countries: document.getElementById("visitor-countries"),
    recent: document.getElementById("visitor-recent"),
  };

  if (!els.total) return;

  const regionNames = new Intl.DisplayNames(["en"], { type: "region" });

  function countryName(code) {
    if (!code || code === "XX") return "Unknown";
    try {
      return regionNames.of(code) || code;
    } catch {
      return code;
    }
  }

  function flagEmoji(code) {
    if (!code || code.length !== 2) return "🌍";
    const upper = code.toUpperCase();
    return [...upper]
      .map((c) => String.fromCodePoint(127397 + c.charCodeAt(0)))
      .join("");
  }

  function formatYou(you) {
    if (!you) return "Unknown";
    const place = [you.city, you.region, you.country].filter(Boolean).join(", ");
    return `${flagEmoji(you.code)} ${place}`;
  }

  function formatTime(iso) {
    try {
      return new Date(iso).toLocaleString("en-IN", {
        dateStyle: "medium",
        timeStyle: "short",
      });
    } catch {
      return "";
    }
  }

  function renderCountries(list) {
    if (!els.countries) return;
    els.countries.innerHTML = "";
    if (!list || list.length === 0) {
      els.countries.innerHTML = "<li class='visitor-empty'>No location data yet</li>";
      return;
    }
    const max = list[0].count || 1;
    list.forEach(({ code, count }) => {
      const li = document.createElement("li");
      const pct = Math.round((count / max) * 100);
      li.innerHTML = `
        <span class="visitor-country-label">${flagEmoji(code)} ${countryName(code)}</span>
        <span class="visitor-country-bar" style="width:${pct}%"></span>
        <span class="visitor-country-count">${count.toLocaleString("en-IN")}</span>
      `;
      els.countries.appendChild(li);
    });
  }

  function renderRecent(list) {
    if (!els.recent) return;
    els.recent.innerHTML = "";
    if (!list || list.length === 0) {
      els.recent.innerHTML = "<li class='visitor-empty'>Waiting for first visits…</li>";
      return;
    }
    list.forEach((row) => {
      const li = document.createElement("li");
      const place = [row.city, row.region, row.country].filter(Boolean).join(", ");
      li.innerHTML = `
        <span class="visitor-recent-place">${flagEmoji(row.code)} ${place}</span>
        <span class="visitor-recent-time">${formatTime(row.at)}</span>
      `;
      els.recent.appendChild(li);
    });
  }

  function render(data) {
    if (els.total && data.total != null) {
      els.total.textContent = Number(data.total).toLocaleString("en-IN");
    }
    if (els.you && data.you) {
      els.you.textContent = formatYou(data.you);
    }
    renderCountries(data.topCountries);
    renderRecent(data.recent);
  }

  async function fetchGeo() {
    const res = await fetch(
      "https://ip-api.com/json/?fields=status,country,countryCode,regionName,city"
    );
    const data = await res.json();
    if (data.status !== "success") throw new Error("geo lookup failed");
    return {
      country: data.country,
      code: data.countryCode,
      city: data.city,
      region: data.regionName,
    };
  }

  function rememberCountry(code) {
    if (!code) return;
    const known = JSON.parse(localStorage.getItem(KNOWN_COUNTRIES_KEY) || "[]");
    if (!known.includes(code)) {
      known.push(code);
      localStorage.setItem(KNOWN_COUNTRIES_KEY, JSON.stringify(known));
    }
  }

  async function countApiHit(key) {
    await fetch(`https://api.countapi.xyz/hit/${COUNTAPI_NS}/${key}`);
  }

  async function countApiGet(key) {
    const res = await fetch(`https://api.countapi.xyz/get/${COUNTAPI_NS}/${key}`);
    const data = await res.json();
    return Number(data.value) || 0;
  }

  async function fallbackTrack() {
    const you = await fetchGeo();
    rememberCountry(you.code);

    await countApiHit(COUNTAPI_VISITS);
    await countApiHit(`country-${you.code.toLowerCase()}`);

    const total = await countApiGet(COUNTAPI_VISITS);
    const topCountries = await fallbackTopCountries();

    return {
      total,
      you,
      topCountries,
      recent: [
        {
          country: you.country,
          code: you.code,
          city: you.city,
          region: you.region,
          at: new Date().toISOString(),
        },
      ],
      fallback: true,
    };
  }

  async function fallbackTopCountries() {
    const known = JSON.parse(localStorage.getItem(KNOWN_COUNTRIES_KEY) || "[]");
    const codes = [...new Set([...COMMON_COUNTRIES, ...known])];
    const counts = await Promise.all(
      codes.map(async (code) => ({
        code,
        count: await countApiGet(`country-${code.toLowerCase()}`),
      }))
    );
    return counts.filter((c) => c.count > 0).sort((a, b) => b.count - a.count).slice(0, 8);
  }

  async function fallbackStats() {
    const total = await countApiGet(COUNTAPI_VISITS);
    let you = null;
    try {
      you = await fetchGeo();
    } catch {
      /* ignore */
    }
    return {
      total,
      you,
      topCountries: await fallbackTopCountries(),
      recent: [],
      fallback: true,
    };
  }

  async function apiGet() {
    const res = await fetch(API);
    if (!res.ok) throw new Error("stats unavailable");
    return res.json();
  }

  async function apiTrack() {
    const res = await fetch(API, { method: "POST" });
    if (!res.ok) throw new Error("track failed");
    return res.json();
  }

  async function init() {
    try {
      if (!sessionStorage.getItem(SESSION_KEY)) {
        sessionStorage.setItem(SESSION_KEY, "1");
        try {
          render(await apiTrack());
          return;
        } catch {
          render(await fallbackTrack());
          return;
        }
      }
      try {
        render(await apiGet());
      } catch {
        render(await fallbackStats());
      }
    } catch {
      if (els.total) els.total.textContent = "—";
      if (els.you) els.you.textContent = "Unavailable";
    }
  }

  init();
})();
