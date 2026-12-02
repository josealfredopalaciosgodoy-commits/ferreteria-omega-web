// =====================================================
//  Productos desde Relbase (corre en los servidores de Netlify)
//  Usa las mismas claves que el programa de fidelización:
//    RELBASE_TOKEN_USUARIO  → "Tu clave API" del perfil de usuario
//    RELBASE_TOKEN_EMPRESA  → token de la empresa
//  Las claves NUNCA quedan visibles para los visitantes.
//
//  Cada llamada trae UNA página de Relbase (100 productos) y
//  Netlify la guarda 30 minutos, así casi no se consume cuota.
// =====================================================

const RELBASE_API = "https://api.relbase.cl/api/v1";
const POR_PAGINA = 100;
const MINUTOS_CACHE = 30;

const env = (k) => (process.env[k] || "").trim();
const siActivo = (k) => ["si", "sí", "true", "1"].includes(env(k).toLowerCase());

function json(datos, status = 200, cachear = false) {
  const headers = { "Content-Type": "application/json; charset=utf-8" };
  if (cachear) {
    headers["Cache-Control"] = "public, max-age=300";
    headers["Netlify-CDN-Cache-Control"] = `public, s-maxage=${MINUTOS_CACHE * 60}, stale-while-revalidate=3600`;
  } else {
    headers["Cache-Control"] = "no-store";
  }
  return new Response(JSON.stringify(datos), { status, headers });
}

// ---------- Leer la respuesta de Relbase (acepta varios formatos) ----------
function extraerLista(d) {
  if (Array.isArray(d)) return d;
  const candidatos = [d?.data?.products, d?.data?.productos, d?.data, d?.products, d?.productos];
  for (const c of candidatos) if (Array.isArray(c)) return c;
  return [];
}

function totalPaginas(d) {
  const m = d?.meta || d?.data?.meta || d || {};
  const n = Number(m.total_pages || m.totalPages || m.last_page || 0);
  return n > 0 ? n : null;
}

function texto(v) {
  if (v === null || v === undefined) return "";
  if (typeof v === "object") return String(v.name || v.nombre || v.description || "");
  return String(v).trim();
}

// Para categoría, marca y unidad: si Relbase solo entrega un número (id), lo ignoramos
function nombreDe(...vals) {
  for (const v of vals) {
    const t = texto(v);
    if (t && !/^\d+$/.test(t)) return t;
  }
  return "";
}

function numero(...vals) {
  for (const v of vals) {
    if (v === null || v === undefined || v === "") continue;
    const n = Number(String(v).replace(/[^0-9.,-]/g, "").replace(",", "."));
    if (!Number.isNaN(n) && n > 0) return n;
  }
  return null;
}

// ---------- Convertir un producto de Relbase al formato de la página ----------
// Solo se copian campos públicos (nunca costos ni datos internos).
function convertir(p) {
  if (p.active === false || p.enabled === false || p.activo === false || p.deleted || p.deleted_at) return null;

  const nombre = texto(p.name || p.nombre || p.description || p.descripcion);
  if (!nombre) return null;

  // Precio: primero buscamos uno que ya incluya IVA
  let precio = numero(p.price_tax, p.price_with_tax, p.precio_con_iva, p.total_price, p.precio_venta);
  if (precio === null) {
    precio = numero(p.price, p.precio, p.unit_price, p.sale_price);
    if (precio !== null && siActivo("RELBASE_PRECIO_ES_NETO")) precio = precio * 1.19;
  }
  if (precio !== null) precio = Math.round(precio);

  // Stock: aquí el 0 sí vale (significa "sin stock")
  let stock = null;
  for (const v of [p.stock, p.quantity, p.cantidad, p.inventory, p.real_stock]) {
    if (v === null || v === undefined || v === "" || typeof v === "object") continue;
    const n = Number(v);
    if (!Number.isNaN(n)) { stock = n; break; }
  }
  const descripcion = texto(p.description || p.descripcion);

  return {
    codigo: texto(p.code || p.sku || p.codigo),
    nombre,
    categoria: nombreDe(p.category, p.category_name, p.categoria, p.product_category, p.family) || "Otros",
    marca: nombreDe(p.brand, p.brand_name, p.marca),
    precio,
    unidad: nombreDe(p.unit_item, p.unit, p.unidad, p.unit_name) || "unidad",
    descripcion: descripcion && descripcion !== nombre ? descripcion : "",
    imagen: texto(p.image_url || p.image || p.imagen || p.photo_url),
    stock
  };
}

export default async (req) => {
  const tokenUsuario = env("RELBASE_TOKEN_USUARIO");
  const tokenEmpresa = env("RELBASE_TOKEN_EMPRESA");
  if (!tokenUsuario || !tokenEmpresa) {
    // Sin claves: la página usará data/productos.json
    return json({ error: "Relbase no configurado" }, 503);
  }

  const url = new URL(req.url);
  const pagina = Math.min(Math.max(parseInt(url.searchParams.get("pagina") || "1", 10) || 1, 1), 500);
  const diagnostico = url.searchParams.get("diagnostico") === "1" && siActivo("RELBASE_DIAGNOSTICO");

  let r;
  try {
    r = await fetch(`${RELBASE_API}/productos?page=${pagina}&per_page=${POR_PAGINA}`, {
      headers: {
        Authorization: tokenUsuario,
        Company: tokenEmpresa,
        Accept: "application/json"
      }
    });
  } catch (e) {
    console.error("No se pudo conectar con Relbase:", e);
    return json({ error: "Sin conexión con Relbase" }, 502);
  }

  if (!r.ok) {
    const detalle = (await r.text()).slice(0, 300);
    console.error("Relbase respondió", r.status, detalle);
    return json({ error: `Relbase respondió ${r.status}`, ...(diagnostico ? { detalle } : {}) }, 502);
  }

  const datos = await r.json();
  const lista = extraerLista(datos);

  // ---------- Modo diagnóstico (solo para revisar los nombres de los campos) ----------
  if (diagnostico) {
    return json({
      aviso: "Modo diagnóstico. Cuando termines, borra la variable RELBASE_DIAGNOSTICO en Netlify.",
      estructuraRespuesta: Object.keys(datos || {}),
      totalPaginas: totalPaginas(datos),
      productosEnEstaPagina: lista.length,
      camposDelProducto: lista[0] ? Object.keys(lista[0]) : [],
      ejemploOriginal: lista.slice(0, 2),
      ejemploConvertido: lista.slice(0, 2).map(convertir)
    });
  }

  let productos = lista.map(convertir).filter(Boolean);
  if (siActivo("RELBASE_OCULTAR_SIN_STOCK")) {
    productos = productos.filter(p => p.stock === null || p.stock > 0);
  }

  const total = totalPaginas(datos);
  const hayMas = total ? pagina < total : lista.length >= POR_PAGINA;

  return json({ pagina, hayMas, productos }, 200, true);
};

export const config = { path: "/api/productos" };
