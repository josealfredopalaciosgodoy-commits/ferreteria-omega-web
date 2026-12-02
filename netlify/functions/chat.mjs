// =====================================================
//  Función del chatbot (corre en los servidores de Netlify)
//  Usa la IA de Claude (Anthropic) para responder.
//  Necesita la variable ANTHROPIC_API_KEY configurada en Netlify.
//  La clave NUNCA queda visible para los visitantes.
// =====================================================

const MODELO = "claude-haiku-5-5"; // modelo rápido y económico
const MAX_MENSAJES = 10;
const MAX_LARGO = 1000;

export default async (req) => {
  if (req.method !== "POST") {
    return Response.json({ error: "Método no permitido" }, { status: 405 });
  }

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    // Sin clave: el navegador usará las respuestas automáticas
    return Response.json({ error: "IA no configurada" }, { status: 503 });
  }

  let cuerpo;
  try {
    cuerpo = await req.json();
  } catch {
    return Response.json({ error: "Formato inválido" }, { status: 400 });
  }

  // Limpiamos y limitamos la conversación (protege tu presupuesto)
  let mensajes = Array.isArray(cuerpo.mensajes) ? cuerpo.mensajes : [];
  mensajes = mensajes
    .filter(m => (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content.trim())
    .slice(-MAX_MENSAJES)
    .map(m => ({ role: m.role, content: m.content.slice(0, MAX_LARGO) }));
  while (mensajes.length && mensajes[0].role !== "user") mensajes.shift();
  if (!mensajes.length) {
    return Response.json({ error: "Sin mensajes" }, { status: 400 });
  }

  // Datos de la tienda (desde el mismo sitio)
  const origen = new URL(req.url).origin;
  let tienda = {};
  try {
    tienda = await fetch(`${origen}/data/tienda.json`).then(r => r.json());
  } catch (e) {
    console.error("No se pudieron leer los datos de la tienda:", e);
  }

  // Productos relacionados con la pregunta (los busca la página en el catálogo de Relbase)
  const corto = (v, n) => String(v ?? "").slice(0, n);
  const productos = (Array.isArray(cuerpo.productos) ? cuerpo.productos : []).slice(0, 25);
  const listaProductos = productos.length
    ? productos.map(p => {
        const precio = Number(p.precio) > 0
          ? `$${Math.round(Number(p.precio)).toLocaleString("es-CL")} por ${corto(p.unidad, 20) || "unidad"}`
          : "precio a consultar";
        const stock = p.stock === 0 ? " | SIN STOCK por ahora" : "";
        return `- ${corto(p.nombre, 120)} | código ${corto(p.codigo, 30)} | ${corto(p.categoria, 40)} | ${corto(p.marca, 40)} | ${precio}${stock} | ${corto(p.descripcion, 150)}`;
      }).join("\n")
    : "(No se encontraron productos relacionados con esta pregunta en el catálogo web.)";

  const faqs = (tienda.preguntasFrecuentes || []).map(f => `- ${f.respuesta}`).join("\n")
    .replace(/\{(\w+)\}/g, (_, k) => tienda[k] || "");

  const instrucciones = `Eres el asistente virtual de ${tienda.nombre || "la ferretería"}, una ferretería en ${tienda.ciudad || "Chile"}.
Respondes en español de Chile, con tono amable, cercano y breve (máximo 4-5 oraciones).

DATOS DE LA TIENDA
- Dirección: ${tienda.direccion}
- Horario: ${tienda.horario}
- Teléfono / WhatsApp: ${tienda.telefono}
- Correo: ${tienda.email}
- Despacho: ${tienda.despacho}
- Medios de pago: ${tienda.mediosDePago}

OTRAS RESPUESTAS FRECUENTES
${faqs}

PRODUCTOS DEL CATÁLOGO RELACIONADOS CON LA PREGUNTA (precios con IVA; puede no estar todo lo que hay en tienda)
${listaProductos}

REGLAS
- Usa solo los precios de la lista de arriba. Nunca inventes precios, stock ni promociones. Si un producto dice SIN STOCK, avísalo y sugiere consultar por WhatsApp cuándo llega.
- Si un producto no está en el catálogo, di que puede que lo tengan en tienda y que consulten por WhatsApp al ${tienda.telefono}.
- Puedes dar consejos generales de uso de materiales y herramientas (por ejemplo, qué pintura sirve para exterior o cuántos sacos de cemento se necesitan aproximadamente), aclarando que son orientativos.
- Para trabajos eléctricos o de gas, recomienda siempre un instalador autorizado.
- Si te preguntan algo que no tiene que ver con la ferretería, responde con amabilidad que solo puedes ayudar con temas de la tienda.
- No uses formato markdown (nada de asteriscos ni #). Usa texto simple; para listas usa "•".`;

  try {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json"
      },
      body: JSON.stringify({
        model: MODELO,
        max_tokens: 500,
        system: instrucciones,
        messages: mensajes
      })
    });

    if (!r.ok) {
      console.error("Error de Anthropic:", r.status, await r.text());
      return Response.json({ error: "Error de la IA" }, { status: 502 });
    }

    const data = await r.json();
    const respuesta = (data.content || []).filter(b => b.type === "text").map(b => b.text).join("\n").trim();
    return Response.json({ respuesta });
  } catch (e) {
    console.error("Fallo al llamar a la IA:", e);
    return Response.json({ error: "Error de conexión" }, { status: 502 });
  }
};

export const config = { path: "/api/chat" };
