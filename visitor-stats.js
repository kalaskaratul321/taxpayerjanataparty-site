(function () {
  const API = "/api/visitor";
  const SESSION_KEY = "tjp_visit_tracked";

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
        const data = await apiTrack();
        render(data);
        // Mark the visit only after it was counted, so a failed attempt is retried.
        sessionStorage.setItem(SESSION_KEY, JSON.stringify(data.you || null));
      } else {
        const data = await apiGet();
        try {
          data.you = JSON.parse(sessionStorage.getItem(SESSION_KEY));
        } catch {
          /* older session value */
        }
        render(data);
      }
    } catch {
      if (els.total) els.total.textContent = "—";
      if (els.you) els.you.textContent = "Unavailable";
    }
  }

  init();
})();
