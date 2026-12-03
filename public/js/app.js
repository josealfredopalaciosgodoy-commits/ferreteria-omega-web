// =====================================================
//  Catálogo de la ferretería
//  1) Intenta traer los productos desde Relbase (/api/productos)
//  2) Si Relbase no está configurado, usa data/productos.json
//  (No necesitas tocar este archivo para cambiar productos)
// =====================================================

const POR_VISTA = 48; // productos que se muestran antes del botón "Ver más"

const estado = {
  tienda: null,
  iconos: {},          // íconos por categoría (desde data/productos.json)
  productos: [],
  categoria: "Todas",
  texto: "",
  mostrar: POR_VISTA,
  cargando: false,
  origen: "json"
};

// El chatbot usa este catálogo para buscar productos
window.catalogoOmega = estado;

function escapar(txt) {
  return String(txt ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function normalizar(txt) {
  return String(txt ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
}

function formatoPrecio(precio) {
  if (precio === null || precio === undefined || precio === "") return null;
  return "$" + Number(precio).toLocaleString("es-CL");
}

function linkWhatsapp(mensaje) {
  return `https://wa.me/${estado.tienda.whatsapp}?text=${encodeURIComponent(mensaje)}`;
}

function iconoDe(categoria) {
  return estado.iconos[normalizar(categoria)] || "🛠️";
}

// ---------- Datos de la tienda en la página ----------
function pintarTienda() {
  const t = estado.tienda;
  document.querySelectorAll("[data-tienda]").forEach(el => {
    const valor = t[el.dataset.tienda];
    if (valor) el.textContent = valor;
  });
  document.title = `${t.nombre} · ${t.ciudad.split(",")[0]}`;
  document.getElementById("anio").textContent = new Date().getFullYear();
  document.getElementById("btn-whatsapp-header").href = linkWhatsapp(`Hola ${t.nombre}, quiero hacer una consulta.`);
  document.getElementById("btn-mapa").href = t.mapaUrl;

  const lista = document.getElementById("lista-pdf");
  const pdfs = t.catalogosPdf || [];
  if (pdfs.length === 0) {
    document.getElementById("catalogos-pdf").hidden = true;
    document.getElementById("link-pdf").hidden = true;
  } else {
    lista.innerHTML = pdfs.map(p => `
      <a class="pdf" href="${escapar(p.archivo)}" target="_blank" rel="noopener">
        <span class="pdf__icono">📄</span>
        <span><strong>${escapar(p.titulo)}</strong><br><small>Abrir / descargar PDF</small></span>
      </a>`).join("");
  }
}

// ---------- Botones de categorías (se arman con los productos) ----------
function pintarCategorias() {
  const conteo = {};
  estado.productos.forEach(p => { conteo[p.categoria] = (conteo[p.categoria] || 0) + 1; });
  const nombres = Object.keys(conteo).sort((a, b) => a.localeCompare(b, "es"));

  const cont = document.getElementById("categorias");
  const chips = [{ nombre: "Todas", icono: "🏬" }, ...nombres.map(n => ({ nombre: n, icono: iconoDe(n) }))];
  cont.innerHTML = chips.map(c => `
    <button class="chip ${c.nombre === estado.categoria ? "chip--activo" : ""}" data-cat="${escapar(c.nombre)}">
      ${c.icono} ${escapar(c.nombre)}
    </button>`).join("");
  cont.querySelectorAll(".chip").forEach(b => b.addEventListener("click", () => {
    estado.categoria = b.dataset.cat;
    estado.mostrar = POR_VISTA;
    pintarCategorias();
    pintarProductos();
  }));
}

function filtrar() {
  const palabras = normalizar(estado.texto).split(/\s+/).filter(Boolean);
  return estado.productos.filter(p => {
    const okCat = estado.categoria === "Todas" || p.categoria === estado.categoria;
    if (!okCat) return false;
    if (!palabras.length) return true;
    const txt = normalizar(`${p.nombre} ${p.marca} ${p.descripcion} ${p.categoria} ${p.codigo || ""}`);
    return palabras.every(w => txt.includes(w));
  });
}

// ---------- Tarjetas de productos ----------
function pintarProductos() {
  const filtrados = filtrar();
  const visibles = filtrados.slice(0, estado.mostrar);

  document.getElementById("resultado-info").textContent =
    `${filtrados.length.toLocaleString("es-CL")} producto${filtrados.length === 1 ? "" : "s"}` +
    (estado.cargando ? " · cargando más productos…" : "");

  const grilla = document.getElementById("grilla");
  const btnMas = document.getElementById("btn-ver-mas");

  if (filtrados.length === 0) {
    btnMas.hidden = true;
    grilla.innerHTML = estado.cargando
      ? `<p>Buscando…</p>`
      : `<p>No encontramos ese producto en el catálogo web, pero puede que lo tengamos en tienda.
         <a href="${linkWhatsapp(`Hola, ¿tienen ${estado.texto}?`)}" target="_blank" rel="noopener">Pregúntanos por WhatsApp</a>.</p>`;
    return;
  }

  grilla.innerHTML = visibles.map(p => {
    const precio = formatoPrecio(p.precio);
    // Imagen: 1) la de Relbase  2) una foto en la carpeta img con el código del producto  3) un ícono
    const icono = iconoDe(p.categoria);
    const fuente = p.imagen || (p.codigo ? `img/${encodeURIComponent(String(p.codigo).trim())}.jpg` : "");
    const imagen = fuente
      ? `<img src="${escapar(fuente)}" alt="${escapar(p.nombre)}" loading="lazy" data-icono="${icono}"
           onerror="this.parentNode.textContent=this.dataset.icono">`
      : icono;
    const mensaje = `Hola, quiero consultar por: ${p.nombre}${p.codigo ? " (código " + p.codigo + ")" : ""}`;
    const agotado = p.stock === 0;
    return `
      <article class="tarjeta">
        <div class="tarjeta__imagen">${imagen}</div>
        <div class="tarjeta__cuerpo">
          <span class="tarjeta__categoria">${escapar(p.categoria)}</span>
          <h3 class="tarjeta__nombre">${escapar(p.nombre)}</h3>
          ${p.marca ? `<span class="tarjeta__marca">${escapar(p.marca)}</span>` : ""}
          ${p.codigo ? `<span class="tarjeta__marca">Código: ${escapar(p.codigo)}</span>` : ""}
          <p class="tarjeta__desc">${escapar(p.descripcion)}</p>
          <div class="tarjeta__precio">
            ${precio ? `${precio} <small>/ ${escapar(p.unidad || "unidad")}</small>` : `<small>Precio a consultar</small>`}
          </div>
          ${agotado ? `<span class="tarjeta__agotado">Sin stock por ahora</span>` : ""}
          <a class="boton boton--whatsapp boton--chico" target="_blank" rel="noopener" href="${linkWhatsapp(mensaje)}">
            Consultar por WhatsApp
          </a>
        </div>
      </article>`;
  }).join("");

  btnMas.hidden = filtrados.length <= estado.mostrar;
}

// ---------- Carga de productos ----------
const CONSULTAS_A_LA_VEZ = 4;

async function traerPagina(pagina) {
  for (let intento = 1; intento <= 2; intento++) {
    try {
      const r = await fetch(`/api/productos?pagina=${pagina}`);
      if (r.ok) return await r.json();
    } catch (e) { /* reintentamos */ }
    await new Promise(ok => setTimeout(ok, 1500));
  }
  return null; // si una página falla, seguimos con las demás
}

async function cargarDesdeRelbase() {
  const primera = await traerPagina(1);
  if (!primera) return false; // Relbase no disponible → usar JSON

  estado.origen = "relbase";
  const paginas = { 1: primera.productos || [] };
  const unir = () => {
    estado.productos = Object.keys(paginas).sort((a, b) => a - b).flatMap(k => paginas[k]);
  };
  unir();
  estado.cargando = !!primera.hayMas;
  pintarCategorias();
  pintarProductos();

  const total = Number(primera.totalPaginas) || 0;

  if (total > 1) {
    // Sabemos cuántas páginas hay: las pedimos de a varias a la vez
    let siguiente = 2, listas = 0;
    const trabajador = async () => {
      while (siguiente <= total) {
        const n = siguiente++;
        const datos = await traerPagina(n);
        if (datos) paginas[n] = datos.productos || [];
        if (++listas % 10 === 0) { unir(); pintarCategorias(); pintarProductos(); }
      }
    };
    await Promise.all(Array.from({ length: CONSULTAS_A_LA_VEZ }, trabajador));
  } else if (primera.hayMas) {
    // No sabemos el total: avanzamos de a una hasta que no haya más
    for (let n = 2; n <= 500; n++) {
      const datos = await traerPagina(n);
      if (!datos) break;
      paginas[n] = datos.productos || [];
      if (n % 10 === 0) { unir(); pintarProductos(); }
      if (!datos.hayMas) break;
    }
  }

  unir();
  estado.cargando = false;
  pintarCategorias();
  pintarProductos();
  return true;
}

async function iniciar() {
  try {
    const [tienda, catalogo] = await Promise.all([
      fetch("data/tienda.json").then(r => r.json()),
      fetch("data/productos.json").then(r => r.json())
    ]);
    estado.tienda = tienda;
    (catalogo.categorias || []).forEach(c => { estado.iconos[normalizar(c.nombre)] = c.icono; });
    pintarTienda();

    document.getElementById("buscador").addEventListener("input", e => {
      estado.texto = e.target.value;
      estado.mostrar = POR_VISTA;
      pintarProductos();
    });
    document.getElementById("btn-ver-mas").addEventListener("click", () => {
      estado.mostrar += POR_VISTA;
      pintarProductos();
    });

    estado.cargando = true;
    pintarProductos();

    let conRelbase = false;
    try { conRelbase = await cargarDesdeRelbase(); } catch (e) { console.warn("Relbase:", e); }

    if (!conRelbase) {
      estado.productos = catalogo.productos || [];
      estado.origen = "json";
      estado.cargando = false;
      pintarCategorias();
      pintarProductos();
    }
  } catch (err) {
    console.error(err);
    document.getElementById("grilla").innerHTML =
      "<p>No se pudo cargar el catálogo. Revisa que los archivos .json no tengan errores (una coma de más o de menos).</p>";
  }
}

iniciar();
