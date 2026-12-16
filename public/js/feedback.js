// =====================================================================
// TECHIE - ENTRADA DE DATOS DENTRO DE LOS TUTORIALES
// Registra: confianza inicial, "no entendí", tiempo por paso, uso de la
// lectura en voz alta y la encuesta final. Todo se envía a /api/*.
// =====================================================================
(function () {
  const cuerpo = document.body;
  const tutorialId = Number(cuerpo.dataset.tutorial);
  const paso = Number(cuerpo.dataset.paso);
  if (!tutorialId || !paso) return;

  function enviar(url, datos) {
    return fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify(datos),
    })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
  }

  // ---------- Escalas de botones (1 a 5, o sí / con ayuda / no) ----------
  function activarEscalas(raiz) {
    raiz.querySelectorAll(".escala").forEach((grupo) => {
      grupo.querySelectorAll(".opcion").forEach((boton) => {
        boton.addEventListener("click", () => {
          grupo.querySelectorAll(".opcion").forEach((b) => b.setAttribute("aria-pressed", "false"));
          boton.setAttribute("aria-pressed", "true");
          grupo.dataset.valor = boton.dataset.valor;
          grupo.dispatchEvent(new CustomEvent("elegido", { bubbles: true }));
        });
      });
    });
  }
  activarEscalas(document);

  // ---------- Pregunta antes de empezar (solo paso 1) ----------
  const inicio = document.getElementById("encuesta-inicio");
  if (inicio) {
    const escala = inicio.querySelector(".escala");
    escala.addEventListener("elegido", async () => {
      const guardado = await enviar("/api/feedback/inicio", {
        tutorial_id: tutorialId,
        confianza_antes: Number(escala.dataset.valor),
      });
      inicio.querySelector(".encuesta-contenido").hidden = true;
      const gracias = inicio.querySelector(".encuesta-gracias");
      gracias.textContent = guardado ? "¡Gracias! Empecemos." : "No pudimos guardar tu respuesta, pero podés seguir igual.";
      gracias.hidden = false;
      setTimeout(() => { inicio.hidden = true; }, 1800);
    });
    const omitir = document.getElementById("omitirInicio");
    if (omitir) omitir.addEventListener("click", () => { inicio.hidden = true; });
  }

  // ---------- "No entendí este paso" ----------
  const botonNoEntendi = document.getElementById("btnNoEntendi");
  if (botonNoEntendi) {
    botonNoEntendi.addEventListener("click", async () => {
      botonNoEntendi.disabled = true;
      const r = await enviar("/api/evento", { tutorial_id: tutorialId, paso, tipo: "no_entendi" });
      const aviso = document.getElementById("avisoNoEntendi");
      aviso.textContent = r
        ? "Gracias, lo anotamos para mejorar este paso. Podés escucharlo de nuevo con el botón “Escuchar este paso”."
        : "No pudimos guardar tu aviso. Probá de nuevo en unos segundos.";
      aviso.hidden = false;
      if (!r) botonNoEntendi.disabled = false;
    });
  }

  // ---------- Uso de la lectura en voz alta ----------
  const botonLeer = document.getElementById("btnLeer");
  if (botonLeer) {
    let registrado = false;
    botonLeer.addEventListener("click", () => {
      if (registrado) return;
      registrado = true;
      enviar("/api/evento", { tutorial_id: tutorialId, paso, tipo: "uso_voz" });
    });
  }

  // ---------- Tiempo en el paso (solo cuenta cuando la pestaña está visible) ----------
  let acumulado = 0;
  let desde = document.visibilityState === "visible" ? Date.now() : null;
  let tiempoEnviado = false;

  function pausar() {
    if (desde !== null) { acumulado += Date.now() - desde; desde = null; }
  }
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") desde = Date.now(); else pausar();
  });

  function enviarTiempo() {
    if (tiempoEnviado) return;
    pausar();
    const segundos = Math.round(acumulado / 1000);
    if (segundos < 1) return;
    tiempoEnviado = true;
    const datos = JSON.stringify({ tutorial_id: tutorialId, paso, tipo: "tiempo_paso", valor: segundos });
    const blob = new Blob([datos], { type: "application/json" });
    if (!(navigator.sendBeacon && navigator.sendBeacon("/api/evento", blob))) {
      fetch("/api/evento", { method: "POST", headers: { "Content-Type": "application/json" }, body: datos, keepalive: true });
    }
  }
  window.addEventListener("pagehide", enviarTiempo);
  // "Finalizar" no cambia de página, por eso se envía también al hacer clic.
  document.querySelectorAll(".acciones .btn-principal").forEach((b) => b.addEventListener("click", enviarTiempo));

  // ---------- Encuesta final ----------
  const final = document.getElementById("encuesta-final");
  if (final) {
    const boton = document.getElementById("enviarEncuesta");
    const estado = document.getElementById("encuestaEstado");
    const campo = (nombre) => final.querySelector(`[data-campo="${nombre}"]`);

    const actualizar = () => {
      // "¿Pudiste hacerlo?" y "claridad" son obligatorias; el resto, opcional.
      boton.disabled = !(campo("logro").dataset.valor && campo("claridad").dataset.valor);
    };
    final.addEventListener("elegido", actualizar);

    boton.addEventListener("click", async () => {
      boton.disabled = true;
      estado.textContent = "Enviando…";
      const confianza = campo("confianza_despues").dataset.valor;
      const r = await enviar("/api/feedback/final", {
        tutorial_id: tutorialId,
        logro: campo("logro").dataset.valor,
        claridad: Number(campo("claridad").dataset.valor),
        confianza_despues: confianza ? Number(confianza) : null,
        comentario: document.getElementById("comentarioFinal").value,
      });
      if (r) {
        final.querySelector(".encuesta-contenido").hidden = true;
        const gracias = final.querySelector(".encuesta-gracias");
        gracias.hidden = false;
        gracias.focus();
      } else {
        estado.textContent = "No pudimos guardar tus respuestas. Probá de nuevo.";
        boton.disabled = false;
      }
    });
  }
})();
