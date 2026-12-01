import express from "express";
import cors from "cors";
import pg from "pg";

const app = express();
app.use(cors()); // pour restreindre : cors({ origin: "https://VOTRE_USER.github.io" })

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL, // postgresql://user:pass@postgresql-COMPTE.alwaysdata.net:5432/base
  ssl: process.env.PGSSL === "false" ? false : { rejectUnauthorized: false },
});

const SRID = parseInt(process.env.SRID || "2154", 10); // SRID de vos tables
const GEOM = /^\w+$/.test(process.env.GEOM_COL || "geom") ? process.env.GEOM_COL || "geom" : "geom";
const TABLES = { 2019: "public.stock_carbone_2019", 2022: "public.stock_carbone_2022" };

const sql = (table) => `
WITH b AS (SELECT ST_TileEnvelope($1,$2,$3) AS g),
q AS (
  SELECT t.fid, t.id_ocsge,
         t."stock_polygone_tC" AS stock_tc, t.insee, t.lib_com,
         t."CODE_CS" AS code_cs, t."CODE_US" AS code_us, t."MILLESIME" AS millesime,
         t.surface_ha, t.categorie_aldo, t."coef_tC_ha" AS coef_tc_ha,
         ST_AsMVTGeom(ST_Transform(t.${GEOM}, 3857), b.g, 4096, 64, true) AS geom
  FROM ${table} t, b
  WHERE t.${GEOM} && ST_Transform(b.g, ${SRID})
)
SELECT ST_AsMVT(q.*, 'stock', 4096, 'geom') AS mvt FROM q`;

app.get("/", (_, res) => res.send("API stock carbone OK"));

app.get("/tiles/:year/:z/:x/:y.pbf", async (req, res) => {
  const table = TABLES[req.params.year];
  const [z, x, y] = ["z", "x", "y"].map((k) => parseInt(req.params[k], 10));
  if (!table || [z, x, y].some(Number.isNaN)) return res.status(400).end();
  try {
    const { rows } = await pool.query(sql(table), [z, x, y]);
    res.set({ "Content-Type": "application/x-protobuf", "Cache-Control": "public, max-age=3600" });
    res.send(rows[0].mvt);
  } catch (e) {
    console.error(e.message);
    res.status(500).send(e.message);
  }
});

app.listen(process.env.PORT || 3000);
