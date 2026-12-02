// =====================================================
//  Chatbot de la ferretería
//  1) Intenta responder con inteligencia artificial (/api/chat)
//  2) Si la IA no está activada, responde con las
//     "preguntasFrecuentes" de data/tienda.json y busca en el catálogo
// =====================================================

(function () {
  const burbuja = document.getElementById("chat-burbuja");
  const ventana = document.getElementById("chat");
  const cerrar = document.getElementById("chat-cerrar");
  const form = document.getElementById("chat-form");
  const input = document.getElementById("chat-input");
  const lista = document.getElementById("chat-mensajes");
  const btnPortada = document.getElementById("btn-abrir-chat-portada");

  let historial = [];       // conversación que se envía a la IA
  let tienda = null;
  let iaDisponible = true;  // si falla una vez, usamos el modo sin IA
  let saludado = false;

  const sinTildes = t => String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

  async function cargarDatos() {
    if (tienda) return;
    try { tienda = await fetch("data/tienda.json").then(r => r.json()); }
    catch (e) { tienda = {}; }
  }

  // Busca en el catálogo ya cargado en la página (Relbase o JSON)
  const IGNORAR = new Set(["tienen", "tiene", "quiero", "necesito", "precio", "cuanto", "cuesta", "valor", "busco", "para", "como", "donde", "hola", "venden", "algun", "alguna", "favor"]);
  function buscarProductos(consulta, max) {
    const productos = (window.catalogoOmega && window.catalogoOmega.productos) || [];
    const palabras = sinTildes(consulta).split(/[^a-z0-9ñ]+/).filter(w => w.length > 2 && !IGNORAR.has(w));
    if (!palabras.length) return [];
    return productos
      .map(p => {
        const txt = sinTildes(`${p.nombre} ${p.categoria} ${p.marca} ${p.descripcion} ${p.codigo || ""}`);
        const puntos = palabras.reduce((n, w) => n + (txt.includes(w) ? 1 : 0), 0);
        return { p, puntos };
      })
      .filter(x => x.puntos > 0)
      .sort((a, b) => b.puntos - a.puntos)
      .slice(0, max)
      .map(x => x.p);
  }

  function agregar(texto, quien) {
    const div = document.createElement("div");
    div.className = `msg msg--${quien}`;
    div.textContent = texto;
    lista.appendChild(div);
    lista.scrollTop = lista.scrollHeight;
    return div;
  }

  function abrir() {
    ventana.hidden = false;
    input.focus();
    if (!saludado) {
      saludado = true;
      agregar("¡Hola! 👋 Soy el asistente de la ferretería. Pregúntame por productos, horarios, despacho o medios de pago.", "bot");
    }
  }

  // ---------- Modo sin IA (respuestas automáticas) ----------
  function rellenar(texto) {
    return texto.replace(/\{(\w+)\}/g, (_, k) => tienda[k] || "");
  }

  function respuestaLocal(pregunta) {
    const q = sinTildes(pregunta);

    for (const faq of tienda.preguntasFrecuentes || []) {
      if (faq.claves.some(c => q.includes(sinTildes(c)))) return rellenar(faq.respuesta);
    }

    const encontrados = buscarProductos(pregunta, 4);

    if (encontrados.length) {
      const lineas = encontrados.map(p => {
        const precio = p.precio ? `$${Number(p.precio).toLocaleString("es-CL")}` : "precio a consultar";
        return `• ${p.nombre} — ${precio}`;
      });
      return `Encontré esto en el catálogo:\n${lineas.join("\n")}\n\nPara confirmar stock, escríbenos al WhatsApp ${tienda.telefono || ""}.`;
    }

    return `No tengo esa respuesta, pero el equipo te puede ayudar. Escríbenos al WhatsApp ${tienda.telefono || ""} 😊`;
  }

  // ---------- Modo con IA ----------
  async function respuestaIA(pregunta) {
    // Productos relacionados con la pregunta (y con la anterior, por si dice "¿y ese cuánto cuesta?")
    const previas = historial.filter(m => m.role === "user").slice(-2).map(m => m.content).join(" ");
    const productos = buscarProductos(`${pregunta} ${previas}`, 25).map(p => ({
      nombre: p.nombre, codigo: p.codigo || "", categoria: p.categoria, marca: p.marca || "",
      precio: p.precio ?? null, unidad: p.unidad || "", descripcion: p.descripcion || "",
      stock: p.stock ?? null
    }));
    const r = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mensajes: historial.slice(-10), productos })
    });
    if (!r.ok) throw new Error("IA no disponible: " + r.status);
    const data = await r.json();
    if (!data.respuesta) throw new Error("Respuesta vacía");
    return data.respuesta;
  }

  async function enviar(e) {
    e.preventDefault();
    const texto = input.value.trim();
    if (!texto) return;
    input.value = "";
    agregar(texto, "usuario");
    historial.push({ role: "user", content: texto });

    const escribiendo = agregar("Escribiendo…", "bot");
    escribiendo.classList.add("msg--escribiendo");
    await cargarDatos();

    let respuesta;
    if (iaDisponible) {
      try {
        respuesta = await respuestaIA(texto);
      } catch (err) {
        console.warn(err);
        iaDisponible = false;
      }
    }
    if (!respuesta) respuesta = respuestaLocal(texto);

    escribiendo.remove();
    agregar(respuesta, "bot");
    historial.push({ role: "assistant", content: respuesta });
  }

  burbuja.addEventListener("click", () => (ventana.hidden ? abrir() : (ventana.hidden = true)));
  cerrar.addEventListener("click", () => (ventana.hidden = true));
  btnPortada.addEventListener("click", abrir);
  form.addEventListener("submit", enviar);
})();
