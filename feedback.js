// =====================================================================
// TECHIE - SISTEMA DE RECOLECCIÓN Y ANÁLISIS DE DATOS
//
//   ENTRADA        →  PROCESAMIENTO              →  SALIDA
//   (feedback)        (consultas + indicadores)     (dashboard + informe Word/PDF)
//
// Este módulo agrupa las tres etapas para que el profe pueda ver el
// flujo completo en un solo archivo.
// =====================================================================

const ETIQUETAS_LOGRO = { si: "Lo hizo solo/a", ayuda: "Lo hizo con ayuda", no: "No pudo hacerlo" };

module.exports = function iniciarFeedback(app, db, { verificarSesion, verificarAdmin }) {

  // -------------------------------------------------------------------
  // Utilidades
  // -------------------------------------------------------------------
  const all = (sql, params = []) =>
    new Promise((resolve, reject) =>
      db.all(sql, params, (err, rows) => (err ? reject(err) : resolve(rows))));

  const run = (sql, params = []) =>
    new Promise((resolve, reject) =>
      db.run(sql, params, function (err) { err ? reject(err) : resolve(this); }));

  const entero = (v, min, max) => {
    const n = Number(v);
    return Number.isInteger(n) && n >= min && n <= max ? n : null;
  };

  const redondear = (n, d = 1) =>
    n === null || n === undefined || Number.isNaN(n) ? null : Math.round(n * 10 ** d) / 10 ** d;

  const promedio = (arr) => {
    const v = arr.filter((x) => x !== null && x !== undefined && !Number.isNaN(x));
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  };

  const porcentaje = (parte, total) => (total > 0 ? Math.round((parte / total) * 100) : null);

  // =====================================================================
  // 1) ENTRADA DE DATOS
  // =====================================================================

  const logErr = (e) => { if (e) console.error("feedback (crear tablas):", e.message); };

  // serialize: las tablas se crean una tras otra (el índice necesita que la tabla ya exista)
  db.serialize(() => {
    db.run(`
      CREATE TABLE IF NOT EXISTS feedback_tutorial (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        usuario_id INTEGER NOT NULL,
        tutorial_id INTEGER NOT NULL,
        confianza_antes INTEGER,          -- 1 a 5, antes de empezar
        logro TEXT,                       -- 'si' | 'ayuda' | 'no'
        claridad INTEGER,                 -- 1 a 5
        confianza_despues INTEGER,        -- 1 a 5, al terminar
        comentario TEXT,
        fecha DATETIME DEFAULT CURRENT_TIMESTAMP,
        fecha_final DATETIME,
        UNIQUE(usuario_id, tutorial_id)
      )
    `, logErr);

    db.run(`
      CREATE TABLE IF NOT EXISTS eventos_tutorial (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        usuario_id INTEGER NOT NULL,
        tutorial_id INTEGER NOT NULL,
        paso INTEGER,
        tipo TEXT NOT NULL,               -- 'no_entendi' | 'tiempo_paso' | 'uso_voz'
        valor INTEGER,                    -- segundos, si aplica
        fecha DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `, logErr);

    db.run(`CREATE INDEX IF NOT EXISTS idx_eventos_tutorial ON eventos_tutorial (tutorial_id, tipo)`, logErr);
  });

  // Antes de empezar un tutorial: "¿qué tan seguro/a te sentís?"
  app.post("/api/feedback/inicio", verificarSesion, async (req, res) => {
    const tutorialId = entero(req.body.tutorial_id, 1, 1e9);
    const confianza = entero(req.body.confianza_antes, 1, 5);
    if (!tutorialId || !confianza) return res.status(400).json({ error: "Datos inválidos" });

    try {
      await run(
        `INSERT INTO feedback_tutorial (usuario_id, tutorial_id, confianza_antes)
         VALUES (?, ?, ?)
         ON CONFLICT(usuario_id, tutorial_id) DO UPDATE SET
           confianza_antes = COALESCE(feedback_tutorial.confianza_antes, excluded.confianza_antes)`,
        [req.session.usuario.id, tutorialId, confianza]
      );
      res.json({ ok: true });
    } catch (err) {
      console.error("feedback/inicio:", err.message);
      res.status(500).json({ error: "No se pudo guardar" });
    }
  });

  // Al terminar un tutorial: encuesta final
  app.post("/api/feedback/final", verificarSesion, async (req, res) => {
    const tutorialId = entero(req.body.tutorial_id, 1, 1e9);
    const claridad = entero(req.body.claridad, 1, 5);
    const confianzaDespues = entero(req.body.confianza_despues, 1, 5);
    const logro = ["si", "ayuda", "no"].includes(req.body.logro) ? req.body.logro : null;
    const comentario = String(req.body.comentario || "").trim().slice(0, 500) || null;

    if (!tutorialId || !logro || !claridad) return res.status(400).json({ error: "Datos inválidos" });

    try {
      await run(
        `INSERT INTO feedback_tutorial
           (usuario_id, tutorial_id, logro, claridad, confianza_despues, comentario, fecha_final)
         VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
         ON CONFLICT(usuario_id, tutorial_id) DO UPDATE SET
           logro = excluded.logro,
           claridad = excluded.claridad,
           confianza_despues = excluded.confianza_despues,
           comentario = excluded.comentario,
           fecha_final = CURRENT_TIMESTAMP`,
        [req.session.usuario.id, tutorialId, logro, claridad, confianzaDespues, comentario]
      );
      res.json({ ok: true });
    } catch (err) {
      console.error("feedback/final:", err.message);
      res.status(500).json({ error: "No se pudo guardar" });
    }
  });

  // Eventos sueltos dentro de un paso
  const TIPOS_EVENTO = ["no_entendi", "tiempo_paso", "uso_voz"];

  app.post("/api/evento", verificarSesion, async (req, res) => {
    const tutorialId = entero(req.body.tutorial_id, 1, 1e9);
    const paso = entero(req.body.paso, 1, 1000);
    const tipo = req.body.tipo;
    if (!tutorialId || !paso || !TIPOS_EVENTO.includes(tipo)) {
      return res.status(400).json({ error: "Datos inválidos" });
    }

    let valor = null;
    if (tipo === "tiempo_paso") {
      valor = entero(Math.round(Number(req.body.valor)), 0, 1e6);
      // Pestañas abiertas y olvidadas distorsionan el promedio: se descartan.
      if (valor === null || valor > 1800) return res.json({ ok: true, descartado: true });
    }

    try {
      await run(
        `INSERT INTO eventos_tutorial (usuario_id, tutorial_id, paso, tipo, valor) VALUES (?, ?, ?, ?, ?)`,
        [req.session.usuario.id, tutorialId, paso, tipo, valor]
      );
      res.json({ ok: true });
    } catch (err) {
      console.error("evento:", err.message);
      res.status(500).json({ error: "No se pudo guardar" });
    }
  });

  // =====================================================================
  // 2) PROCESAMIENTO
  // =====================================================================

  const FILTROS = { "3dias": 3, semana: 7, mes: 30, trimestre: 90 };

  function fechaDesde(filtro) {
    const dias = FILTROS[filtro];
    if (!dias) return "0000-01-01 00:00:00";
    return new Date(Date.now() - dias * 86400000).toISOString().slice(0, 19).replace("T", " ");
  }

  function rangoEdad(edad) {
    if (edad === null || edad === undefined) return "Sin dato";
    if (edad < 40) return "Menos de 40";
    if (edad < 60) return "40 a 59";
    return "60 o más";
  }
  const ORDEN_EDAD = ["Menos de 40", "40 a 59", "60 o más", "Sin dato"];

  async function calcularDashboard(filtro) {
    const desde = fechaDesde(filtro);

    const [usuarios, tutoriales, avances, feedback, eventos] = await Promise.all([
      all(`SELECT id, edad, ubicacion, dificultad_visual, font_size
             FROM usuarios WHERE COALESCE(rol, '') != 'admin'`),
      all(`SELECT t.id, t.titulo, t.categoria,
                  (SELECT COUNT(*) FROM pasos_tutorial p WHERE p.tutorial_id = t.id) AS pasos
             FROM tutoriales t`),
      // un renglón por (usuario, tutorial): cuántos pasos hizo y cuándo fue lo último
      all(`SELECT usuario_id, tutorial_id, COUNT(DISTINCT paso) AS hechos, MAX(paso) AS ultimo,
                  MAX(fecha) AS ultima_fecha
             FROM progreso_tutorial_dinamico
            GROUP BY usuario_id, tutorial_id
           HAVING COALESCE(MAX(fecha), '9999') >= ?`, [desde]),
      all(`SELECT * FROM feedback_tutorial WHERE COALESCE(fecha_final, fecha) >= ?`, [desde]),
      all(`SELECT * FROM eventos_tutorial WHERE fecha >= ?`, [desde]),
    ]);

    const tut = new Map(tutoriales.map((t) => [t.id, t]));
    const usr = new Map(usuarios.map((u) => [u.id, u]));
    const esUsuarioReal = (id) => usr.has(id);

    const avancesReales = avances.filter((a) => esUsuarioReal(a.usuario_id) && tut.get(a.tutorial_id)?.pasos > 0);
    const completo = (a) => a.hechos >= tut.get(a.tutorial_id).pasos;

    const feedbackReal = feedback.filter((f) => esUsuarioReal(f.usuario_id) && tut.has(f.tutorial_id));
    const respuestas = feedbackReal.filter((f) => f.claridad !== null);
    const eventosReales = eventos.filter((e) => esUsuarioReal(e.usuario_id) && tut.has(e.tutorial_id));

    // ---------- Indicadores generales ----------
    const usuariosActivos = new Set(avancesReales.map((a) => a.usuario_id));
    const completados = avancesReales.filter(completo).length;
    const pares = respuestas.filter((f) => f.confianza_antes !== null && f.confianza_despues !== null);

    const kpis = {
      usuariosRegistrados: usuarios.length,
      usuariosActivos: usuariosActivos.size,
      tutorialesIniciados: avancesReales.length,
      tutorialesCompletados: completados,
      tasaFinalizacion: porcentaje(completados, avancesReales.length),
      respuestasEncuesta: respuestas.length,
      claridadPromedio: redondear(promedio(respuestas.map((f) => f.claridad))),
      logroSolo: porcentaje(respuestas.filter((f) => f.logro === "si").length, respuestas.length),
      confianzaAntes: redondear(promedio(pares.map((f) => f.confianza_antes))),
      confianzaDespues: redondear(promedio(pares.map((f) => f.confianza_despues))),
      parConfianza: pares.length,
      noEntendi: eventosReales.filter((e) => e.tipo === "no_entendi").length,
    };

    // ---------- Por tutorial ----------
    const porTutorial = tutoriales
      .filter((t) => t.pasos > 0)
      .map((t) => {
        const av = avancesReales.filter((a) => a.tutorial_id === t.id);
        const fb = respuestas.filter((f) => f.tutorial_id === t.id);
        const tiempos = eventosReales.filter((e) => e.tutorial_id === t.id && e.tipo === "tiempo_paso").map((e) => e.valor);
        return {
          id: t.id,
          titulo: t.titulo,
          categoria: t.categoria,
          pasos: t.pasos,
          iniciaron: av.length,
          completaron: av.filter(completo).length,
          tasa: porcentaje(av.filter(completo).length, av.length),
          respuestas: fb.length,
          claridad: redondear(promedio(fb.map((f) => f.claridad))),
          logroSolo: porcentaje(fb.filter((f) => f.logro === "si").length, fb.length),
          noEntendi: eventosReales.filter((e) => e.tutorial_id === t.id && e.tipo === "no_entendi").length,
          segundosPorPaso: redondear(promedio(tiempos), 0),
        };
      })
      .sort((a, b) => b.iniciaron - a.iniciaron);

    // ---------- Pasos problemáticos ----------
    const filasPaso = new Map(); // "tutorial:paso" -> datos
    const clavePaso = (t, p) => `${t}:${p}`;
    const asegurar = (t, p) => {
      const k = clavePaso(t, p);
      if (!filasPaso.has(k)) filasPaso.set(k, { tutorial_id: t, paso: p, noEntendi: 0, abandonos: 0, tiempos: [] });
      return filasPaso.get(k);
    };
    eventosReales.forEach((e) => {
      if (!e.paso) return;
      if (e.tipo === "no_entendi") asegurar(e.tutorial_id, e.paso).noEntendi++;
      if (e.tipo === "tiempo_paso") asegurar(e.tutorial_id, e.paso).tiempos.push(e.valor);
    });
    // Se detuvo en el paso siguiente al último que completó.
    avancesReales.filter((a) => !completo(a)).forEach((a) =>
      asegurar(a.tutorial_id, Math.min(a.ultimo + 1, tut.get(a.tutorial_id).pasos)).abandonos++);

    const titulosPaso = new Map(
      (await all(`SELECT tutorial_id, numero_paso, titulo FROM pasos_tutorial`))
        .map((p) => [clavePaso(p.tutorial_id, p.numero_paso), p.titulo])
    );

    const pasosProblema = [...filasPaso.values()]
      .filter((f) => f.noEntendi > 0 || f.abandonos > 0)
      .map((f) => ({
        tutorial: tut.get(f.tutorial_id).titulo,
        tutorial_id: f.tutorial_id,
        paso: f.paso,
        totalPasos: tut.get(f.tutorial_id).pasos,
        titulo: titulosPaso.get(clavePaso(f.tutorial_id, f.paso)) || `Paso ${f.paso}`,
        noEntendi: f.noEntendi,
        abandonos: f.abandonos,
        segundos: redondear(promedio(f.tiempos), 0),
      }))
      .sort((a, b) => (b.noEntendi + b.abandonos) - (a.noEntendi + a.abandonos))
      .slice(0, 10);

    // ---------- Por perfil ----------
    const statsUsuario = (id) => {
      const av = avancesReales.filter((a) => a.usuario_id === id);
      const fb = respuestas.filter((f) => f.usuario_id === id);
      return {
        iniciados: av.length,
        completados: av.filter(completo).length,
        claridad: fb.map((f) => f.claridad),
        usoVoz: eventosReales.some((e) => e.usuario_id === id && e.tipo === "uso_voz"),
      };
    };
    const base = usuarios.map((u) => ({ ...u, ...statsUsuario(u.id) }));

    const agrupar = (clave, orden) => {
      const grupos = new Map();
      base.forEach((u) => {
        const k = clave(u);
        if (!grupos.has(k)) grupos.set(k, []);
        grupos.get(k).push(u);
      });
      return [...grupos.entries()]
        .map(([nombre, us]) => {
          const activos = us.filter((u) => u.iniciados > 0);
          const ini = activos.reduce((s, u) => s + u.iniciados, 0);
          const comp = activos.reduce((s, u) => s + u.completados, 0);
          return {
            nombre,
            usuarios: us.length,
            activos: activos.length,
            tasa: porcentaje(comp, ini),
            completadosPorUsuario: activos.length ? redondear(comp / activos.length) : null,
            claridad: redondear(promedio(us.flatMap((u) => u.claridad))),
          };
        })
        .sort((a, b) => (orden ? orden.indexOf(a.nombre) - orden.indexOf(b.nombre) : b.usuarios - a.usuarios));
    };

    const porEdad = agrupar((u) => rangoEdad(u.edad), ORDEN_EDAD);
    const porVisual = agrupar((u) => u.dificultad_visual || "Sin dato",
      ["no", "leve", "moderada", "severa", "Sin dato"]);

    // ¿Sirve la lectura en voz alta?
    const conVoz = base.filter((u) => u.iniciados > 0 && u.usoVoz);
    const sinVoz = base.filter((u) => u.iniciados > 0 && !u.usoVoz);
    const tasaGrupo = (g) => porcentaje(g.reduce((s, u) => s + u.completados, 0), g.reduce((s, u) => s + u.iniciados, 0));
    const voz = {
      usuariosConVoz: conVoz.length,
      usuariosSinVoz: sinVoz.length,
      tasaConVoz: tasaGrupo(conVoz),
      tasaSinVoz: tasaGrupo(sinVoz),
    };

    // ---------- Histograma de pasos con problemas (todos los tutoriales juntos) ----------
    const porPaso = new Map();
    filasPaso.forEach((f) => {
      if (!f.noEntendi && !f.abandonos) return;
      if (!porPaso.has(f.paso)) porPaso.set(f.paso, { paso: f.paso, noEntendi: 0, abandonos: 0, detalle: [] });
      const p = porPaso.get(f.paso);
      p.noEntendi += f.noEntendi;
      p.abandonos += f.abandonos;
      p.detalle.push({ tutorial: tut.get(f.tutorial_id).titulo, noEntendi: f.noEntendi, abandonos: f.abandonos });
    });
    const maxPasos = Math.max(0, ...tutoriales.map((t) => t.pasos));
    const histPasos = Array.from({ length: maxPasos }, (_, i) => {
      const p = porPaso.get(i + 1) || { paso: i + 1, noEntendi: 0, abandonos: 0, detalle: [] };
      p.detalle = p.detalle.sort((a, b) => (b.noEntendi + b.abandonos) - (a.noEntendi + a.abandonos)).slice(0, 3);
      return p;
    });

    // ---------- Histograma de claridad (1 a 5) ----------
    const histClaridad = [1, 2, 3, 4, 5].map((v) => ({ valor: v, total: respuestas.filter((f) => f.claridad === v).length }));

    // ---------- Puntos para el gráfico 3D: una persona = un punto (anónimo) ----------
    const puntosUsuarios = base
      .filter((u) => u.edad !== null && u.edad !== undefined && u.iniciados > 0)
      .map((u) => ({ edad: u.edad, iniciados: u.iniciados, completados: u.completados }));

    // ---------- Distribución de "¿pudo hacerlo?" ----------
    const logro = ["si", "ayuda", "no"].map((k) => ({
      clave: k,
      nombre: ETIQUETAS_LOGRO[k],
      total: respuestas.filter((f) => f.logro === k).length,
    }));

    // ---------- Ubicación ----------
    const ubicaciones = [...usuarios.reduce((m, u) => {
      const nombre = (u.ubicacion || "").trim();
      if (!nombre || nombre === "-" || nombre.length < 3) return m;
      m.set(nombre, (m.get(nombre) || 0) + 1);
      return m;
    }, new Map()).entries()].map(([nombre, total]) => ({ nombre, total })).sort((a, b) => b.total - a.total);

    // ---------- Conclusiones en palabras ----------
    const conclusiones = [];
    const conMuestra = porTutorial.filter((t) => t.iniciaron >= 3);
    if (conMuestra.length >= 2) {
      const ord = [...conMuestra].sort((a, b) => b.tasa - a.tasa);
      const mejor = ord[0], peor = ord[ord.length - 1];
      conclusiones.push(`El tutorial que más gente termina es “${mejor.titulo}” (${mejor.tasa}% de quienes lo empezaron).`);
      if (peor.id !== mejor.id) {
        conclusiones.push(`El que menos terminan es “${peor.titulo}” (${peor.tasa}%): conviene revisarlo.`);
      }
    }
    if (pasosProblema.length) {
      const p = pasosProblema[0];
      const motivo = [p.noEntendi ? `${p.noEntendi} personas marcaron “no entendí”` : null,
                      p.abandonos ? `${p.abandonos} se detuvieron ahí` : null].filter(Boolean).join(" y ");
      conclusiones.push(`El paso más complicado es el ${p.paso} de “${p.tutorial}” (${motivo}).`);
    }
    if (kpis.parConfianza >= 3 && kpis.confianzaAntes !== null) {
      const dif = redondear(kpis.confianzaDespues - kpis.confianzaAntes);
      conclusiones.push(dif > 0
        ? `La confianza para hacer trámites subió de ${kpis.confianzaAntes} a ${kpis.confianzaDespues} sobre 5 después de los tutoriales.`
        : `La confianza declarada no mejoró después de los tutoriales (${kpis.confianzaAntes} → ${kpis.confianzaDespues}).`);
    }
    const edadMayor = porEdad.find((e) => e.nombre === "60 o más");
    if (edadMayor && edadMayor.activos >= 3 && edadMayor.tasa !== null) {
      conclusiones.push(`Los usuarios de 60 años o más terminan el ${edadMayor.tasa}% de los tutoriales que empiezan.`);
    }
    if (voz.usuariosConVoz >= 3 && voz.usuariosSinVoz >= 3 && voz.tasaConVoz !== null && voz.tasaSinVoz !== null) {
      conclusiones.push(`Quienes usan la lectura en voz alta terminan el ${voz.tasaConVoz}% de sus tutoriales, contra ${voz.tasaSinVoz}% de quienes no la usan.`);
    }
    if (!respuestas.length) {
      conclusiones.push("Todavía no hay respuestas a la encuesta final. Los indicadores de satisfacción y confianza aparecerán cuando los usuarios terminen tutoriales.");
    }

    // ---------- Comentarios escritos en la encuesta final (anónimos) ----------
    const comentarios = feedbackReal
      .filter((f) => f.comentario)
      .sort((a, b) => String(b.fecha_final || b.fecha).localeCompare(String(a.fecha_final || a.fecha)))
      .map((f) => ({
        tutorial: tut.get(f.tutorial_id).titulo,
        fecha: f.fecha_final || f.fecha,
        texto: f.comentario,
        claridad: f.claridad,
        logro: ETIQUETAS_LOGRO[f.logro] || null,
      }));

    return {
      filtro: FILTROS[filtro] ? filtro : "todo",
      generado: new Date().toISOString(),
      kpis, conclusiones, porTutorial, pasosProblema, porEdad, porVisual, voz, logro, ubicaciones,
      histPasos, histClaridad, puntosUsuarios,
      comentarios: comentarios.slice(0, 5), totalComentarios: comentarios.length,
    };
  }

  // =====================================================================
  // 3) SALIDA DE DATOS
  // =====================================================================

  app.get("/admin/api/dashboard", verificarSesion, verificarAdmin, async (req, res) => {
    try {
      res.json(await calcularDashboard(req.query.filtro));
    } catch (err) {
      console.error("dashboard:", err);
      res.status(500).json({ error: "No se pudo calcular el dashboard" });
    }
  });

  // ---------------------------------------------------------------------
  // Informe de comentarios y encuestas: se ve en pantalla, se imprime /
  // guarda como PDF desde el navegador y se descarga como Word (.doc).
  // No usa librerías extra: Word abre sin problema un HTML guardado como .doc.
  // ---------------------------------------------------------------------
  const h = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  const fechaAR = (f) => {
    if (!f) return "—";
    const d = new Date(String(f).replace(" ", "T") + "Z"); // SQLite guarda en UTC
    return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString("es-AR", {
      timeZone: "America/Argentina/Buenos_Aires", day: "2-digit", month: "2-digit", year: "numeric",
    });
  };

  const NOMBRE_FILTRO = {
    todo: "Todo el tiempo", "3dias": "Últimos 3 días", semana: "Última semana",
    mes: "Último mes", trimestre: "Último trimestre",
  };

  async function datosInforme(filtro) {
    const desde = fechaDesde(filtro);
    const filas = await all(
      `SELECT f.fecha, f.fecha_final, f.logro, f.claridad, f.confianza_antes, f.confianza_despues, f.comentario,
              t.titulo, t.categoria, u.edad
         FROM feedback_tutorial f
         JOIN tutoriales t ON t.id = f.tutorial_id
         JOIN usuarios u ON u.id = f.usuario_id AND COALESCE(u.rol, '') != 'admin'
        WHERE (f.claridad IS NOT NULL OR f.comentario IS NOT NULL)
          AND COALESCE(f.fecha_final, f.fecha) >= ?
        ORDER BY COALESCE(f.fecha_final, f.fecha) DESC`, [desde]);
    const respuestas = filas.filter((f) => f.claridad !== null);

    // Eventos registrados mientras se hacen los tutoriales (sin cuentas admin)
    const eventos = await all(
      `SELECT e.fecha, e.tipo, e.paso, e.valor, e.usuario_id, t.titulo, p.titulo AS titulo_paso, u.edad
         FROM eventos_tutorial e
         JOIN tutoriales t ON t.id = e.tutorial_id
         JOIN usuarios u ON u.id = e.usuario_id AND COALESCE(u.rol, '') != 'admin'
         LEFT JOIN pasos_tutorial p ON p.tutorial_id = e.tutorial_id AND p.numero_paso = e.paso
        WHERE e.fecha >= ?
        ORDER BY e.fecha DESC`, [desde]);
    const tiemposPorPaso = new Map();
    eventos.filter((e) => e.tipo === "tiempo_paso" && e.valor !== null).forEach((e) => {
      const k = e.titulo + "|" + e.paso;
      if (!tiemposPorPaso.has(k)) tiemposPorPaso.set(k, { titulo: e.titulo, paso: e.paso, titulo_paso: e.titulo_paso, valores: [] });
      tiemposPorPaso.get(k).valores.push(e.valor);
    });
    const resumenEventos = {
      total: eventos.length,
      noEntendi: eventos.filter((e) => e.tipo === "no_entendi"),
      personasVoz: new Set(eventos.filter((e) => e.tipo === "uso_voz").map((e) => e.usuario_id)).size,
      mediciones: eventos.filter((e) => e.tipo === "tiempo_paso").length,
      lentos: [...tiemposPorPaso.values()]
        .map((x) => ({ ...x, promedio: promedio(x.valores), veces: x.valores.length }))
        .sort((a, b) => b.promedio - a.promedio).slice(0, 10),
      detalle: eventos.slice(0, 100),
    };
    return {
      eventos: resumenEventos,
      filtro: FILTROS[filtro] ? filtro : "todo",
      filas,
      comentarios: filas.filter((f) => f.comentario),
      respuestas: respuestas.length,
      claridad: redondear(promedio(respuestas.map((f) => f.claridad))),
      logro: ["si", "ayuda", "no"].map((k) => ({ nombre: ETIQUETAS_LOGRO[k], total: respuestas.filter((f) => f.logro === k).length })),
    };
  }

  const durar = (s) => (s === null || s === undefined || Number.isNaN(s) ? "—" : s < 60 ? `${Math.round(s)} s` : `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`);
  const NOMBRE_EVENTO = { no_entendi: "Marcó “no entendí”", tiempo_paso: "Tiempo en el paso", uso_voz: "Usó la lectura en voz alta" };
  const nombrePaso = (e) => (e.paso === null || e.paso === undefined ? "—" : `Paso ${e.paso}${e.titulo_paso && String(e.titulo_paso).trim().toLowerCase() !== `paso ${e.paso}` ? ": " + e.titulo_paso : ""}`);

  const textoPersona = (edad) => (edad !== null && edad !== undefined ? `persona de ${edad} años` : "persona sin edad cargada");

  function cuerpoInforme(d) {
    const hoy = new Date().toLocaleDateString("es-AR", { timeZone: "America/Argentina/Buenos_Aires", day: "2-digit", month: "long", year: "numeric" });

    const resumen = `
      <table class="datos">
        <tr><th>Encuestas respondidas</th><td>${d.respuestas}</td></tr>
        <tr><th>Comentarios escritos</th><td>${d.comentarios.length}</td></tr>
        <tr><th>Claridad promedio (1 a 5)</th><td>${d.claridad === null ? "—" : String(d.claridad).replace(".", ",")}</td></tr>
        ${d.logro.map((l) => `<tr><th>${h(l.nombre)}</th><td>${l.total}</td></tr>`).join("")}
      </table>`;

    const comentarios = d.comentarios.length
      ? d.comentarios.map((f) => `
        <div class="comentario">
          <p class="tut">${h(f.titulo)}</p>
          <p class="meta">${fechaAR(f.fecha_final || f.fecha)} · ${textoPersona(f.edad)}${f.claridad ? ` · Claridad ${f.claridad}/5` : ""}${f.logro ? ` · ${h(ETIQUETAS_LOGRO[f.logro])}` : ""}</p>
          <p class="texto">“${h(f.comentario)}”</p>
        </div>`).join("")
      : `<p>Todavía no hay comentarios en este período.</p>`;

    const tabla = d.filas.filter((f) => f.claridad !== null).length
      ? `<table class="lista">
          <thead><tr><th>Fecha</th><th>Tutorial</th><th>Edad</th><th>¿Pudo hacerlo?</th><th>Claridad</th><th>Confianza (antes → después)</th></tr></thead>
          <tbody>${d.filas.filter((f) => f.claridad !== null).map((f) => `
            <tr>
              <td>${fechaAR(f.fecha_final || f.fecha)}</td>
              <td>${h(f.titulo)}</td>
              <td>${f.edad ?? "—"}</td>
              <td>${h(ETIQUETAS_LOGRO[f.logro] || "—")}</td>
              <td>${f.claridad}/5</td>
              <td>${f.confianza_antes ?? "—"} → ${f.confianza_despues ?? "—"}</td>
            </tr>`).join("")}</tbody></table>`
      : `<p>Todavía no hay encuestas respondidas en este período.</p>`;

    const ev = d.eventos;
    const tablaNoEntendi = ev.noEntendi.length
      ? `<table class="lista"><thead><tr><th>Fecha</th><th>Tutorial</th><th>Paso</th><th>Edad</th></tr></thead><tbody>${ev.noEntendi.map((e) => `
          <tr><td>${fechaAR(e.fecha)}</td><td>${h(e.titulo)}</td><td>${h(nombrePaso(e))}</td><td>${e.edad ?? "—"}</td></tr>`).join("")}</tbody></table>`
      : `<p>Nadie marcó “no entendí” en este período.</p>`;
    const tablaLentos = ev.lentos.length
      ? `<table class="lista"><thead><tr><th>Tutorial</th><th>Paso</th><th>Tiempo promedio</th><th>Mediciones</th></tr></thead><tbody>${ev.lentos.map((x) => `
          <tr><td>${h(x.titulo)}</td><td>${h(nombrePaso(x))}</td><td>${durar(x.promedio)}</td><td>${x.veces}</td></tr>`).join("")}</tbody></table>`
      : `<p>Todavía no hay tiempos medidos en este período.</p>`;
    const tablaDetalle = ev.detalle.length
      ? `<table class="lista"><thead><tr><th>Fecha</th><th>Tutorial</th><th>Paso</th><th>Evento</th><th>Dato</th></tr></thead><tbody>${ev.detalle.map((e) => `
          <tr><td>${fechaAR(e.fecha)}</td><td>${h(e.titulo)}</td><td>${h(nombrePaso(e))}</td><td>${h(NOMBRE_EVENTO[e.tipo] || e.tipo)}</td><td>${e.tipo === "tiempo_paso" ? durar(e.valor) : "—"}</td></tr>`).join("")}</tbody></table>
        ${ev.total > ev.detalle.length ? `<p class="meta">Se muestran los ${ev.detalle.length} eventos más recientes de ${ev.total}.</p>` : ""}`
      : `<p>No hay eventos registrados en este período.</p>`;
    const seccionEventos = `
      <h2>Eventos durante los tutoriales</h2>
      <table class="datos">
        <tr><th>Avisos “no entendí”</th><td>${ev.noEntendi.length}</td></tr>
        <tr><th>Personas que usaron la lectura en voz alta</th><td>${ev.personasVoz}</td></tr>
        <tr><th>Tiempos medidos por paso</th><td>${ev.mediciones}</td></tr>
      </table>
      <h3>Avisos “no entendí”</h3>${tablaNoEntendi}
      <h3>Pasos que más tiempo llevan (promedio)</h3>${tablaLentos}
      <h3>Detalle de eventos</h3>${tablaDetalle}`;

    return `
      <h1>Techie: encuestas, comentarios y eventos</h1>
      <p class="meta">Período: ${h(NOMBRE_FILTRO[d.filtro])} · Informe generado el ${hoy}</p>
      <h2>Resumen</h2>${resumen}
      <h2>Comentarios</h2>${comentarios}
      <h2>Todas las respuestas</h2>${tabla}
      ${seccionEventos}
      <p class="meta">Los datos son anónimos: no incluyen nombre ni email de las personas.</p>`;
  }

  const ESTILOS_INFORME = `
    body { font-family: Calibri, Arial, sans-serif; color: #111; line-height: 1.45; }
    h1 { font-size: 22pt; color: #4b2a8a; margin: 0 0 4pt; }
    h2 { font-size: 15pt; color: #4b2a8a; margin: 18pt 0 6pt; }
    h3 { font-size: 12pt; color: #4b2a8a; margin: 12pt 0 4pt; }
    .meta { color: #555; font-size: 10.5pt; margin: 2pt 0 8pt; }
    table { border-collapse: collapse; width: 100%; }
    th, td { border: 1px solid #c9c4d6; padding: 5pt 7pt; text-align: left; vertical-align: top; font-size: 10.5pt; }
    th { background: #efeaf8; }
    table.datos { width: 60%; }
    table.datos th { width: 70%; }
    .comentario { border: 1px solid #c9c4d6; border-left: 5px solid #6f42c1; padding: 6pt 10pt; margin: 0 0 8pt; page-break-inside: avoid; }
    .comentario p { margin: 2pt 0; }
    .tut { font-weight: bold; font-size: 11.5pt; }
    .texto { font-size: 12pt; }
    tr { page-break-inside: avoid; }`;

  function paginaInforme(d, { imprimir = false } = {}) {
    const f = d.filtro;
    const opciones = Object.entries(NOMBRE_FILTRO)
      .map(([k, v]) => `<option value="${k}"${k === f ? " selected" : ""}>${h(v)}</option>`).join("");
    return `<!DOCTYPE html>
<html lang="es"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Informe de encuestas y eventos - Techie</title>
<style>${ESTILOS_INFORME}
  body { background: #f4f7fb; margin: 0; }
  .barra { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; padding: 12px 20px; background: #fff; box-shadow: 0 2px 10px rgba(0,0,0,.08); }
  .barra select, .barra a, .barra button { font: inherit; font-size: 1rem; padding: 9px 14px; border-radius: 8px; border: 1px solid #6f42c1; background: #fff; color: #4b2a8a; text-decoration: none; cursor: pointer; }
  .barra .primario { background: #6f42c1; color: #fff; }
  .hoja { max-width: 900px; margin: 18px auto; background: #fff; padding: 28px 34px; border-radius: 12px; box-shadow: 0 4px 18px rgba(0,0,0,.08); }
  @media print { body { background: #fff; } .barra { display: none; } .hoja { box-shadow: none; margin: 0; padding: 0; max-width: none; } }
</style></head>
<body>
  <form class="barra" method="get" action="/admin/comentarios">
    <label for="filtro">Período:</label>
    <select id="filtro" name="filtro" onchange="this.form.submit()">${opciones}</select>
    <a class="primario" href="/admin/exportar/informe.doc?filtro=${encodeURIComponent(f)}">Descargar en Word</a>
    <button type="button" onclick="window.print()">Guardar como PDF / Imprimir</button>
    <a href="/admin/graficos">Volver al panel de resultados</a>
  </form>
  <main class="hoja">${cuerpoInforme(d)}</main>
  ${imprimir ? "<script>window.addEventListener('load', function () { window.print(); });</script>" : ""}
</body></html>`;
  }

  function documentoWord(d) {
    return `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
<head><meta charset="UTF-8"><title>Informe de encuestas y eventos - Techie</title>
<!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View><w:Zoom>100</w:Zoom></w:WordDocument></xml><![endif]-->
<style>${ESTILOS_INFORME}</style></head>
<body>${cuerpoInforme(d)}</body></html>`;
  }

  app.get("/admin/comentarios", verificarSesion, verificarAdmin, async (req, res) => {
    try {
      const d = await datosInforme(req.query.filtro);
      res.type("html").send(paginaInforme(d, { imprimir: req.query.imprimir === "1" }));
    } catch (err) {
      console.error("comentarios:", err);
      res.status(500).send("No se pudo armar el informe");
    }
  });

  app.get("/admin/exportar/informe.doc", verificarSesion, verificarAdmin, async (req, res) => {
    try {
      const d = await datosInforme(req.query.filtro);
      res.setHeader("Content-Type", "application/msword; charset=utf-8");
      res.setHeader("Content-Disposition", 'attachment; filename="techie-encuestas-y-eventos.doc"');
      res.send("﻿" + documentoWord(d));
    } catch (err) {
      console.error("informe word:", err);
      res.status(500).send("No se pudo exportar");
    }
  });

  app.get("/admin/graficos", verificarSesion, verificarAdmin, (req, res) => {
    res.sendFile(require("path").join(__dirname, "views", "dashboard.html"));
  });
};
