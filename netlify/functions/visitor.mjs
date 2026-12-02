import { getStore } from "@netlify/blobs";

const STORE_NAME = "tjp-visitors";
const STATS_KEY = "stats";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

function defaultStats() {
  return { total: 0, byCountry: {}, recent: [] };
}

async function readStats(store) {
  const raw = await store.get(STATS_KEY, { type: "text" });
  if (!raw) return defaultStats();
  try {
    const parsed = JSON.parse(raw);
    return {
      total: Number(parsed.total) || 0,
      byCountry: parsed.byCountry || {},
      recent: Array.isArray(parsed.recent) ? parsed.recent : [],
    };
  } catch {
    return defaultStats();
  }
}

async function writeStats(store, stats) {
  await store.set(STATS_KEY, JSON.stringify(stats));
}

function geoFromContext(context) {
  const geo = context.geo || {};
  const code = geo.country?.code || "XX";
  const country = geo.country?.name || "Unknown";
  const city = geo.city || "Unknown";
  const region = geo.subdivision?.name || geo.subdivision?.code || "";
  return { code, country, city, region };
}

function topCountries(byCountry, limit = 8) {
  return Object.entries(byCountry)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([code, count]) => ({ code, count }));
}

export default async (req, context) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  const store = getStore(STORE_NAME);

  if (req.method === "GET") {
    const stats = await readStats(store);
    return Response.json(
      {
        total: stats.total,
        topCountries: topCountries(stats.byCountry),
        recent: stats.recent.slice(0, 10),
      },
      { headers: corsHeaders }
    );
  }

  if (req.method === "POST") {
    const stats = await readStats(store);
    const { code, country, city, region } = geoFromContext(context);

    stats.total += 1;
    stats.byCountry[code] = (stats.byCountry[code] || 0) + 1;
    stats.recent.unshift({
      country,
      code,
      city,
      region,
      at: new Date().toISOString(),
    });
    stats.recent = stats.recent.slice(0, 20);

    await writeStats(store, stats);

    return Response.json(
      {
        total: stats.total,
        topCountries: topCountries(stats.byCountry),
        recent: stats.recent.slice(0, 10),
        you: { country, code, city, region },
      },
      { headers: corsHeaders }
    );
  }

  return new Response("Method not allowed", { status: 405, headers: corsHeaders });
};
