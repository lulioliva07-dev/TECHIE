
(function () {
  const script = document.currentScript;
  const tutorialId = parseInt(script.dataset.tutorial, 10);
  const paso = parseInt(script.dataset.paso, 10);

  let acumuladoMs = 0;
  let inicio = null;
  let retrocesos = 0;
  let escuchado = 0;
  let enviado = false;

  function reiniciar() {
    acumuladoMs = 0;
    retrocesos = 0;
    escuchado = 0;
    enviado = false;
    inicio = document.visibilityState === "visible" ? Date.now() : null;
  }

  function pausarReloj() {
    if (inicio !== null) {
      acumuladoMs += Date.now() - inicio;
      inicio = null;
    }
  }

  function enviar() {
    if (enviado) return;
    pausarReloj();

    const segundos = Math.round(acumuladoMs / 1000);

    
    if (segundos < 1 && retrocesos === 0 && escuchado === 0) return;

    enviado = true;

    const cuerpo = JSON.stringify({
      tutorial_id: tutorialId,
      paso: paso,
      segundos: segundos,
      retrocesos: retrocesos,
      escuchado: escuchado,
    });

    try {
      const ok = navigator.sendBeacon(
        "/api/metricas",
        new Blob([cuerpo], { type: "application/json" })
      );
      if (ok) return;
    } catch (e) {
      /* se intenta con fetch */
    }

    fetch("/api/metricas", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: cuerpo,
      keepalive: true,
    }).catch(() => {});
  }

  
  window.telemetriaEnviar = enviar;

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      pausarReloj();
    } else if (inicio === null && !enviado) {
      inicio = Date.now();
    }
  });

  document.addEventListener("click", (e) => {
    if (e.target.closest("#btnLeer")) escuchado += 1;
    if (e.target.closest(".acciones a.btn-secundario")) retrocesos += 1;
  });

  window.addEventListener("pagehide", enviar);

  
  window.addEventListener("pageshow", (e) => {
    if (e.persisted) reiniciar();
  });

  reiniciar();
})();
