// Panel de telemetría (admin): pide los datos procesados y dibuja los gráficos.
const selTutorial = document.getElementById("selTutorial");
const selFiltro = document.getElementById("selFiltro");
const graficos = {};

const COLOR_NORMAL = "#4f7cac";
const COLOR_ALERTA = "#c0392b";

function dibujar(id, config) {
  if (graficos[id]) graficos[id].destroy();
  graficos[id] = new Chart(document.getElementById(id), config);
}

function barras(etiquetas, valores, colores, titulo) {
  return {
    type: "bar",
    data: {
      labels: etiquetas,
      datasets: [{ label: titulo, data: valores, backgroundColor: colores }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: { y: { beginAtZero: true, title: { display: true, text: "Segundos" } } },
    },
  };
}

function crearKpi(titulo, valor) {
  const div = document.createElement("div");
  div.className = "kpi";
  const s = document.createElement("span");
  s.textContent = titulo;
  const b = document.createElement("strong");
  b.textContent = valor;
  div.append(s, b);
  return div;
}

function celda(fila, texto, clase) {
  const td = document.createElement("td");
  td.textContent = texto;
  if (clase) td.className = clase;
  fila.appendChild(td);
}

function pintar(datos) {
  // Selector de tutoriales (se llena una sola vez)
  if (selTutorial.options.length === 1) {
    datos.tutoriales.forEach((t) => selTutorial.add(new Option(t.titulo, t.id)));
  }

  const pasos = datos.pasos;
  const visitas = pasos.reduce((a, p) => a + p.visitas, 0);
  const cuellos = pasos.filter((p) => p.cuello_botella);

  const kpis = document.getElementById("kpis");
  kpis.replaceChildren(
    crearKpi("Visitas a pasos registradas", visitas),
    crearKpi("Pasos con cuello de botella", cuellos.length),
    crearKpi(
      "Mayor tiempo promedio",
      pasos.length ? Math.max(...pasos.map((p) => p.promedio_seg)) + " s" : "-"
    )
  );

  // Gráfico principal: etiqueta incluye el tutorial si se están viendo todos
  const verTodos = !selTutorial.value;
  const etiquetas = pasos.map((p) => (verTodos ? p.titulo + " · P" : "Paso ") + p.paso_nro);
  dibujar(
    "graficoPasos",
    barras(
      etiquetas,
      pasos.map((p) => p.promedio_seg),
      pasos.map((p) => (p.cuello_botella ? COLOR_ALERTA : COLOR_NORMAL)),
      "Tiempo promedio"
    )
  );

  document.getElementById("notaCuello").textContent = cuellos.length
    ? "En rojo: pasos que superan " + datos.config.factor_cuello +
      " veces la mediana de su tutorial (mínimo " + datos.config.min_visitas + " visitas): " +
      cuellos.map((p) => p.titulo + ", paso " + p.paso_nro).join("; ") + "."
    : "No se detectaron cuellos de botella (se requieren al menos " +
      datos.config.min_visitas + " visitas por paso).";

  // Ranking de pasos confusos
  const cuerpo = document.getElementById("ranking");
  cuerpo.replaceChildren();
  if (!datos.ranking.length) {
    const fila = cuerpo.insertRow();
    const td = fila.insertCell();
    td.colSpan = 5;
    td.className = "vacio";
    td.textContent = "Todavía no hay datos suficientes.";
  }
  datos.ranking.forEach((p) => {
    const fila = cuerpo.insertRow();
    celda(fila, p.titulo);
    celda(fila, p.paso_nro);
    celda(fila, p.pct_retroceso + "%", p.pct_retroceso >= 30 ? "alerta" : "");
    celda(fila, p.promedio_seg + " s", p.cuello_botella ? "alerta" : "");
    celda(fila, p.pct_voz + "%");
  });

  // Cruces con el perfil del usuario
  dibujar("graficoLetra", barras(
    datos.porLetra.map((g) => g.grupo + " (" + g.visitas + ")"),
    datos.porLetra.map((g) => g.promedio_seg),
    datos.porLetra.map(() => COLOR_NORMAL),
    "Tiempo promedio"
  ));
  dibujar("graficoVisual", barras(
    datos.porVisual.map((g) => g.grupo + " (" + g.visitas + ")"),
    datos.porVisual.map((g) => g.promedio_seg),
    datos.porVisual.map(() => COLOR_NORMAL),
    "Tiempo promedio"
  ));
}

function cargar() {
  const params = new URLSearchParams({ filtro: selFiltro.value });
  if (selTutorial.value) params.set("tutorial_id", selTutorial.value);

  fetch("/admin/telemetria/datos?" + params)
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error("HTTP " + r.status))))
    .then(pintar)
    .catch((e) => {
      document.getElementById("kpis").replaceChildren(crearKpi("Error al cargar", e.message));
    });
}

selTutorial.addEventListener("change", cargar);
selFiltro.addEventListener("change", cargar);
cargar();
