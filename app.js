require("dotenv").config();

const express = require("express");
const session = require("express-session");
const path = require("path");
const sqlite3 = require("sqlite3").verbose();
const crypto = require("crypto");
const nodemailer = require("nodemailer");
const bcrypt = require("bcrypt");
const { GoogleGenerativeAI } = require("@google/generative-ai");
const fs = require("fs");
const upload = require("./multer");

const app = express();
const db = new sqlite3.Database("./usuarios.db");



app.use(session({
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: { secure: false }
}));

const PORT = process.env.PORT || 3000;
const BASE_URL = process.env.BASE_URL || `http://localhost:${PORT}`;

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

// =========================
// CONFIGURACIÓN MAIL
// =========================
const transporter = nodemailer.createTransport({
  service: "gmail",
  auth: {
    user: process.env.GMAIL_USER,
    pass: process.env.GMAIL_APP_PASSWORD
  }
});

// =========================
// BASE DE DATOS
// =======================



function agregarColumna(sql) {
  db.run(sql, (err) => {
    if (!err) return;

    if (err.message.includes("duplicate column name")) {
      return;
    }

    console.error("Error al ejecutar:", sql);
    console.error(err.message);
  });
}


db.run(`
  CREATE TABLE IF NOT EXISTS usuarios (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nombre TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL
  )
`);


db.run(`
  CREATE TABLE IF NOT EXISTS password_resets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL,
    token TEXT NOT NULL,
    expires_at INTEGER NOT NULL
  )
`);

db.run(`
  CREATE TABLE IF NOT EXISTS progreso_pasos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    usuario_id INTEGER NOT NULL,
    modulo TEXT NOT NULL,
    tema TEXT NOT NULL,
    paso INTEGER NOT NULL,
    UNIQUE(usuario_id, modulo, tema, paso),
    FOREIGN KEY(usuario_id) REFERENCES usuarios(id)
  )
`);

db.run(`
  CREATE TABLE IF NOT EXISTS tutoriales (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    categoria TEXT NOT NULL,
    titulo TEXT NOT NULL,
    descripcion TEXT,
    video_url TEXT
  )
`);

db.run(`ALTER TABLE tutoriales ADD COLUMN evaluacion_url TEXT`, (err) => {
  if (err && !err.message.includes("duplicate column name")) {
    console.error("Error al agregar columna evaluacion_url:", err.message);
  }
});

db.run(`
  CREATE TABLE IF NOT EXISTS pasos_tutorial (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tutorial_id INTEGER NOT NULL,
    numero_paso INTEGER NOT NULL,
    titulo TEXT,
    contenido TEXT NOT NULL,
    FOREIGN KEY(tutorial_id) REFERENCES tutoriales(id)
  )
`);


db.run(`
  CREATE TABLE IF NOT EXISTS progreso_tutorial_dinamico (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    usuario_id INTEGER NOT NULL,
    tutorial_id INTEGER NOT NULL,
    paso INTEGER NOT NULL,
    UNIQUE(usuario_id, tutorial_id, paso),
    FOREIGN KEY(usuario_id) REFERENCES usuarios(id),
    FOREIGN KEY(tutorial_id) REFERENCES tutoriales(id)
  )
`);

db.run(`
  ALTER TABLE progreso_tutorial_dinamico
  ADD COLUMN fecha DATETIME
`, (err) => {

  if (
    err &&
    !err.message.includes("duplicate column name")
  ) {
    console.error(
      "Error agregando columna fecha:",
      err.message
    );
  }

});

// =========================
// MIDDLEWARES
// =========================

app.use(express.urlencoded({ extended: true }));
app.use(express.json());

app.use(
  session({
    secret: process.env.SESSION_SECRET || "techie_secret_temporal",
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      secure: false, // cambiar a true si usás https
      maxAge: 1000 * 60 * 60 * 2 // 2 horas
    }
  })
);

app.use((req, res, next) => {
  res.locals.usuario = req.session.usuario || null;
  next();
});

app.use(express.static(path.join(__dirname, "public")));


// =========================
// PROGRESO REGISTRO
// =========================

// Crear tabla
db.run(`
CREATE TABLE IF NOT EXISTS progreso_registro (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    usuario_temp_id TEXT,
    paso_actual TEXT,
    nombre TEXT,
    email TEXT,
    password TEXT,
    edad INTEGER,
    dificultad_visual TEXT,
    font_size TEXT,
    cordoba TEXT,
    ubicacion TEXT,
    fecha DATETIME DEFAULT CURRENT_TIMESTAMP
)
`, (err) => {
  if (err) console.error(err);
});

// (Opcional: evita error si ya existen)
db.run(`ALTER TABLE progreso_registro ADD COLUMN dificultad_visual TEXT`, () => { });
db.run(`ALTER TABLE progreso_registro ADD COLUMN font_size TEXT`, () => { });
db.run(`ALTER TABLE progreso_registro ADD COLUMN cordoba TEXT`, () => { });
db.run(`ALTER TABLE progreso_registro ADD COLUMN ubicacion TEXT`, () => { });

const { v4: uuidv4 } = require('uuid');


// =========================
// INICIAR REGISTRO
// =========================

app.post('/iniciar-registro', (req, res) => {
  const usuarioTempId = uuidv4();

  db.run(
    `INSERT INTO progreso_registro (usuario_temp_id, paso_actual)
     VALUES (?, ?)`,
    [usuarioTempId, 'inicio'],
    function (err) {
      if (err) return res.status(500).send(err);
      res.json({ usuarioTempId });
    }
  );
});

// =========================
// GUARDAR PASO
// =========================

app.post('/guardar-paso-registro', async (req, res) => {
  const {
    usuarioTempId, paso, nombre, email, password, edad,
    dificultad_visual, font_size, cordoba, ubicacion
  } = req.body;

  try {
    let hashedPassword = null;
    if (password) {
      hashedPassword = await bcrypt.hash(password, 10);
    }

    db.get(
      `SELECT * FROM progreso_registro WHERE usuario_temp_id = ?`,
      [usuarioTempId],
      (err, row) => {
        if (err) return res.status(500).send(err);

        if (!row) {
          // Crear
          db.run(
            `INSERT INTO progreso_registro 
            (usuario_temp_id, paso_actual, password)
            VALUES (?, ?, ?)`,
            [usuarioTempId, paso, hashedPassword],
            function (err) {
              if (err) return res.status(500).send(err);
              res.send("Creado");
            }
          );
        } else {
          // Actualizar
          db.run(
            `UPDATE progreso_registro SET 
              paso_actual = ?,
              nombre = COALESCE(?, nombre),
              email = COALESCE(?, email),
              password = COALESCE(?, password),
              edad = COALESCE(?, edad),
              dificultad_visual = COALESCE(?, dificultad_visual),
              font_size = COALESCE(?, font_size),
              cordoba = COALESCE(?, cordoba),
              ubicacion = COALESCE(?, ubicacion)
              WHERE usuario_temp_id = ?`,
            [
              paso,
              nombre || null,
              email || null,
              hashedPassword,
              edad || null,
              dificultad_visual || null,
              font_size || null,
              cordoba || null,
              ubicacion || null,
              usuarioTempId
            ],
            function (err) {
              if (err) return res.status(500).send(err);
              res.send("Actualizado");
            }
          );
        }
      }
    );

  } catch (error) {
    res.status(500).send(error);
  }
});



// =========================
// FINALIZAR REGISTRO
// =========================

app.post('/registro-completo', (req, res) => {
  const { usuarioTempId } = req.body;

  console.log("ID recibido:", usuarioTempId);

  db.get(
    `SELECT * FROM progreso_registro WHERE usuario_temp_id = ?`,
    [usuarioTempId],
    (err, row) => {

      if (err) {
        console.error(err);
        return res.status(500).send(err);
      }

      if (!row) {
        console.log("NO ENCONTRADO EN DB");
        return res.status(404).send("Usuario no encontrado");
      }

      // 🔥 INSERTAR USUARIO FINAL

      const nombreCapitalizado = row.nombre
        .trim()
        .split(" ")
        .map(palabra =>
          palabra.charAt(0).toUpperCase() +
          palabra.slice(1).toLowerCase()
        )
        .join(" ");




      db.run(
        `INSERT INTO usuarios (nombre, email, password, edad, dificultad_visual,
         font_size, cordoba, ubicacion)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          nombreCapitalizado,
          row.email,
          row.password,
          row.edad,
          row.dificultad_visual,
          row.font_size,
          row.cordoba,
          row.ubicacion
        ],
        function (err) {

          if (err) {
            console.error(err);
            return res.status(500).send(err);
          }


          // 🔥 CREAR SESIÓN AUTOMÁTICA
          req.session.usuario = {
            id: this.lastID,
            nombre: nombreCapitalizado,
            email: row.email
          };


          console.log("SESION CREADA:");
          console.log(req.session.usuario);



          // 🔥 GUARDAR SESIÓN ANTES DE RESPONDER
          req.session.save((err)=>{

            if(err){
              console.error(err);
              return res.status(500).send(err);
            }


            // marcar como completo
            db.run(
              `UPDATE progreso_registro 
               SET paso_actual = 'completo' 
               WHERE usuario_temp_id = ?`,
              [usuarioTempId]
            );


            res.send("Registro completo");


          });

        }
      );

    }
  );
});


app.get("/ver-registros-temp", (req, res) => {
  db.all("SELECT * FROM progreso_registro", [], (err, rows) => {
    if (err) {
      return res.status(500).send(err);
    }
    res.json(rows);
  });
});


// =========================
// VER ABANDONO
// =========================

app.get('/abandono-registro', (req, res) => {
  db.all(
    `SELECT * FROM progreso_registro WHERE paso_actual != 'completo'`,
    (err, rows) => {
      if (err) return res.status(500).send(err);
      res.json(rows);
    }
  );
});


// =========================
// DATOS DE PROGRESO
// =========================

const TUTORIALES = {
  administrativos: {
    "boleto-bus": 6
  },
  bancarios: {
    "como-transferir": 4,
    "agregar-contacto": 7,
    "crear-cuenta": 4,
    "comprobante-transferencia": 6,
    "home-banking": 10,
    "aumentar-limite-transferencias": 6
  },
  redes: {
    "agregar-contacto": 6
  }
};

// =========================
// HELPERS
// =========================
function verificarSesion(req, res, next) {
  if (req.session && req.session.usuario) {
    return next();
  }
  return res.redirect("/login");
}

function verificarAdmin(req, res, next) {
  if (req.session && req.session.usuario && req.session.usuario.rol === "admin") {
    return next();
  }
  return res.status(403).send("Acceso denegado. Solo administradores.");
}

function enviarArchivo(res, ...segmentos) {
  return res.sendFile(path.join(__dirname, "views", ...segmentos));
}

function esEmailValido(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

// =========================
// RUTAS PRINCIPALES
// =========================
app.get("/", (req, res) => {
  enviarArchivo(res, "index.html");
});

app.get("/registro", (req, res) => {
  enviarArchivo(res, "registro.html");
});

app.get("/login", (req, res) => {
  enviarArchivo(res, "login.html");
});

app.get("/sitiosoficiales", (req, res) => {
  enviarArchivo(res, "sitiosOficiales.html");
});


// =========================
// ASSISTANT
// =========================
app.get("/assistant", verificarSesion, (req, res) => {
  enviarArchivo(res, "assistant.html");
});

app.post("/api/assistant", verificarSesion, async (req, res) => {
  const { message, history } = req.body;

  if (!message || !message.trim()) {
    return res.status(400).json({ reply: "No llegó ningún mensaje." });
  }

  const historialTexto = (history || [])
    .map((item) => `${item.role === "user" ? "Usuario" : "Asistente"}: ${item.text}`)
    .join("\n");

  try {
    const model = genAI.getGenerativeModel({
      model: "gemini-2.5-flash"
    });

    const prompt = `
Sos el asistente virtual de Techie.
Respondé en español, claro, breve y amable.
Solo podés responder preguntas relacionadas con los cursos de Techie.
Si la pregunta no pertenece a los cursos, respondé amablemente que solo ayudás con temas de la plataforma.

Cursos disponibles:
- uso de redes sociales
- trámites administrativos
- trámites bancarios
- trámites financieros

Ejemplos de temas válidos:
- crear una cuenta de Facebook
- usar WhatsApp
- encontrar un comprobante
- hacer una transferencia
- usar home banking
- hacer trámites paso a paso

Historial de conversación:
${historialTexto}

Última pregunta del usuario:
${message}

Tené en cuenta el contexto anterior para responder.
Si el usuario dice cosas como "explicámelo", "no me lo podés explicar vos", "y después", o "cómo era",
debés entender a qué tema se refiere según el historial.
`;

    const result = await model.generateContent(prompt);
    const reply = result.response.text();

    return res.json({ reply });
  } catch (error) {
    console.error("Error con Gemini:", error);
    return res.status(500).json({
      reply: "Hubo un problema al obtener la respuesta del asistente."
    });
  }
});

// =========================
// ADMINISTRADOR
// =========================
app.get("/admin", verificarSesion, verificarAdmin, (req, res) => {
  enviarArchivo(res, "admin.html");
});

app.get("/admin/tutoriales/nuevo", verificarSesion, verificarAdmin, (req, res) => {
  enviarArchivo(res, "nuevo-tutorial.html");
});


app.get("/admin/tutoriales/pasos/:tutorialId", verificarSesion, verificarAdmin, (req, res) => {
  const { tutorialId } = req.params;

  db.get("SELECT * FROM tutoriales WHERE id = ?", [tutorialId], (err, tutorial) => {
    if (err || !tutorial) {
      console.error("Error al buscar tutorial:", err);
      return res.status(404).send("Tutorial no encontrado.");
    }

    db.all(
      "SELECT * FROM pasos_tutorial WHERE tutorial_id = ? ORDER BY numero_paso ASC",
      [tutorialId],
      (err, pasos) => {
        if (err) {
          console.error("Error al obtener pasos:", err);
          return res.status(500).send("Error al obtener pasos.");
        }

        let html = `
          <!DOCTYPE html>
          <html lang="es">
          <head>
            <meta charset="UTF-8">
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
            <title>Pasos del Tutorial</title>
            <link rel="stylesheet" href="/css/pasos.css">
            <link rel="stylesheet" href="/css/accesibilidad.css">
          </head>
          <body>
            <div class="container">
              <h1>Pasos del tutorial: ${tutorial.titulo}</h1>

              <a class="btn" href="/admin/tutoriales">Volver</a>
              <a class="btn" href="/admin/tutoriales/pasos/${tutorial.id}/nuevo">Agregar paso</a>
        `;

        if (!pasos || pasos.length === 0) {
          html += `<p>Este tutorial todavía no tiene pasos cargados.</p>`;
        } else {
          html += `
            <table>
              <thead>
                <tr>
                  <th>Número</th>
                  <th>Título</th>
                  <th>Contenido</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody>
          `;

          pasos.forEach((paso) => {
            html += `
              <tr>
                <td>${paso.numero_paso}</td>
                <td>${paso.titulo || "-"}</td>
                <td>${paso.contenido}</td>
                <td>
                  <a class="btn" href="/admin/tutoriales/pasos/editar/${paso.id}">Editar</a>
                  <form action="/admin/tutoriales/pasos/eliminar/${paso.id}" method="POST" style="display:inline;">
                    <button type="submit" class="btn" onclick="return confirm('¿Eliminar este paso?')">Eliminar</button>
                  </form>
                </td>
              </tr>
            `;
          });

          html += `
              </tbody>
            </table>
          `;
        }

        html += `
            </div>
            <script src="/js/accesibilidad.js"></script>
          </body>
          </html>
        `;

        res.send(html);
      }
    );
  });
});



app.get("/admin/tutoriales/pasos/:tutorialId/nuevo", verificarSesion, verificarAdmin, (req, res) => {
  const { tutorialId } = req.params;

  db.get("SELECT * FROM tutoriales WHERE id = ?", [tutorialId], (err, tutorial) => {
    if (err || !tutorial) {
      return res.status(404).send("Tutorial no encontrado.");
    }
    res.send(`
<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <title>Nuevo Paso</title>
  <link rel="stylesheet" href="/css/pasos.css">
  <link rel="stylesheet" href="/css/accesibilidad.css">
</head>
<body>
  <div class="container2">
    <h1>Agregar paso a: ${tutorial.titulo}</h1>

    <form action="/admin/tutoriales/pasos/${tutorial.id}/nuevo" method="POST">
      
      <label>Número de paso</label>
      <input type="number" name="numero_paso" required>

      <label>Título</label>
      <input type="text" name="titulo">

      <label>Contenido</label>
      <textarea name="contenido" required></textarea>

      <button type="submit">Guardar paso</button>

      <a class="btn" href="/admin/tutoriales/pasos/${tutorial.id}">
        Cancelar
      </a>

    </form>
  </div>
  <script src="/js/accesibilidad.js"></script>
</body>
</html>
`);
  });
});

app.get("/admin/tutoriales/pasos/editar/:id", verificarSesion, verificarAdmin, (req, res) => {
  const { id } = req.params;

  db.get("SELECT * FROM pasos_tutorial WHERE id = ?", [id], (err, paso) => {
    if (err || !paso) {
      return res.status(404).send("Paso no encontrado.");
    }

    res.send(`
      <!DOCTYPE html>
      <html lang="es">
      <head>
        <meta charset="UTF-8">
        <title>Editar Paso</title>
        <link rel="stylesheet" href="/css/pasos.css">
        <link rel="stylesheet" href="/css/accesibilidad.css">
      </head>
      <body>
        <div class="container2">
          <h1>Editar paso</h1>

          <form action="/admin/tutoriales/pasos/editar/${paso.id}" method="POST">
            
            <label>Número de paso</label>
            <input type="number" name="numero_paso" value="${paso.numero_paso}" required>

            <label>Título</label>
            <input type="text" name="titulo" value="${paso.titulo || ""}">

            <label>Contenido</label>
            <textarea name="contenido" required>${paso.contenido}</textarea>

            <button type="submit">Guardar cambios</button>

            <a class="btn" href="/admin/tutoriales/pasos/${paso.tutorial_id}">
              Cancelar
            </a>

          </form>
        </div>
        <script src="/js/accesibilidad.js"></script>
      </body>
      </html>
    `);
  });
});

app.post("/admin/tutoriales/pasos/editar/:id", verificarSesion, verificarAdmin, (req, res) => {
  const { id } = req.params;
  const { numero_paso, titulo, contenido } = req.body;

  db.get("SELECT * FROM pasos_tutorial WHERE id = ?", [id], (err, pasoActual) => {
    if (err || !pasoActual) {
      return res.status(404).send("Paso no encontrado.");
    }

    db.run(
      `UPDATE pasos_tutorial
       SET numero_paso = ?, titulo = ?, contenido = ?
       WHERE id = ?`,
      [numero_paso, titulo, contenido, id],
      function (err) {
        if (err) {
          console.error("Error al editar paso:", err);
          return res.status(500).send("Error al editar paso.");
        }

        return res.redirect(`/admin/tutoriales/pasos/${pasoActual.tutorial_id}`);
      }
    );
  });
});

app.post("/admin/tutoriales/pasos/eliminar/:id", verificarSesion, verificarAdmin, (req, res) => {
  const { id } = req.params;

  db.get("SELECT * FROM pasos_tutorial WHERE id = ?", [id], (err, paso) => {
    if (err || !paso) {
      return res.status(404).send("Paso no encontrado.");
    }

    db.run("DELETE FROM pasos_tutorial WHERE id = ?", [id], function (err) {
      if (err) {
        console.error("Error al eliminar paso:", err);
        return res.status(500).send("Error al eliminar paso.");
      }

      return res.redirect(`/admin/tutoriales/pasos/${paso.tutorial_id}`);
    });
  });
});

app.post("/admin/tutoriales/pasos/:tutorialId/nuevo", verificarSesion, verificarAdmin, upload.single("imagen"), (req, res) => {
  const { tutorialId } = req.params;
  const { numero_paso, titulo, contenido } = req.body;
  const imagen = req.file ? req.file.filename : null;

  console.log("Archivo recibido:", req.file);

  if (!numero_paso || !contenido) {
    return res.status(400).send("Número de paso y contenido son obligatorios.");
  }

  db.run(
    `INSERT INTO pasos_tutorial (tutorial_id, numero_paso, titulo, contenido, imagen)
     VALUES (?, ?, ?, ?, ?)`,
    [tutorialId, numero_paso, titulo, contenido, imagen],

    function (err) {
      if (err) {
        console.error("Error al guardar paso:", err);
        return res.status(500).send("Error al guardar paso.");
      }

      return res.redirect(`/admin/tutoriales/pasos/${tutorialId}`);
    }
  );
});

app.post("/admin/tutoriales/nuevo", verificarSesion, verificarAdmin, (req, res) => {
  const { categoria, titulo, descripcion, video_url, evaluacion_url } = req.body;

  if (!categoria || !titulo) {
    return res.status(400).send("Categoría y título son obligatorios.");
  }

  db.run(
    `INSERT INTO tutoriales (categoria, titulo, descripcion, video_url, evaluacion_url)
   VALUES (?, ?, ?, ?, ?)`,
    [categoria, titulo, descripcion, video_url, evaluacion_url],
    function (err) {
      if (err) {
        console.error("Error al guardar tutorial:", err);
        return res.status(500).send("Error al guardar tutorial.");
      }

      return res.redirect("/admin/tutoriales");
    }
  );
});

app.get("/admin/tutoriales", verificarSesion, verificarAdmin, (req, res) => {
  db.all("SELECT * FROM tutoriales ORDER BY id DESC", [], (err, rows) => {
    if (err) {
      console.error("Error al obtener tutoriales:", err);
      return res.status(500).send("Error al obtener tutoriales.");
    }

    let html = `
      <!DOCTYPE html>
      <html lang="es">
      <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Tutoriales - Admin</title>
        <link rel="stylesheet" href="/css/adminTuto.css">
        <link rel="stylesheet" href="/css/accesibilidad.css">
      </head>
      <body>
        <div class="container">
          <h1>Administrar tutoriales</h1>

          <div class="top-actions">
            <a class="btn" href="/admin">Volver al panel</a>
            <a class="btn" href="/admin/tutoriales/nuevo">Nuevo tutorial</a>
          </div>
    `;

    if (!rows || rows.length === 0) {
      html += `<p class="empty">Todavía no hay tutoriales cargados.</p>`;
    } else {
      html += `
        <table>
          <thead>
            <tr>
              <th>ID</th>
              <th>Categoría</th>
              <th>Título</th>
              <th>Descripción</th>
              <th>Video</th>
              <th>Acciones</th>
            </tr>
          </thead>
          <tbody>
      `;

      rows.forEach((tutorial) => {
        html += `
    <tr>
      <td>${tutorial.id}</td>
      <td>${tutorial.categoria}</td>
      <td>${tutorial.titulo}</td>
      <td>${tutorial.descripcion || "-"}</td>
      <td>${tutorial.video_url
            ? `<a href="${tutorial.video_url}" target="_blank">Ver video</a>`
            : "-"
          }</td>
      <td>
        <a class="btn" href="/admin/tutoriales/pasos/${tutorial.id}">Pasos</a>
        <a class="btn" href="/admin/tutoriales/editar/${tutorial.id}">Editar</a>
        <form action="/admin/tutoriales/eliminar/${tutorial.id}" method="POST" style="display:inline;">
          <button type="submit" class="btn" onclick="return confirm('¿Seguro que querés eliminar este tutorial?')">
            Eliminar
          </button>
        </form>
      </td>
    </tr>
  `;
      });

      html += `
          </tbody>
        </table>
      `;
    }

    html += `
        </div>
        <script src="/js/accesibilidad.js"></script>
      </body>
      </html>
    `;

    res.send(html);
  });
});
app.post("/admin/tutoriales/eliminar/:id", verificarSesion, verificarAdmin, (req, res) => {
  const { id } = req.params;

  db.run("DELETE FROM tutoriales WHERE id = ?", [id], function (err) {
    if (err) {
      console.error("Error al eliminar tutorial:", err);
      return res.status(500).send("Error al eliminar tutorial.");
    }

    return res.redirect("/admin/tutoriales");
  });
});

app.get("/admin/tutoriales/editar/:id", verificarSesion, verificarAdmin, (req, res) => {
  const { id } = req.params;

  db.get("SELECT * FROM tutoriales WHERE id = ?", [id], (err, tutorial) => {
    if (err) {
      console.error("Error al buscar tutorial:", err);
      return res.status(500).send("Error al buscar tutorial.");
    }

    if (!tutorial) {
      return res.status(404).send("Tutorial no encontrado.");
    }

    const html = `
      <!DOCTYPE html>
      <html lang="es">
      <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Editar Tutorial - Techie</title>
        <link rel="stylesheet" href="/css/tutoriales.css">
        <link rel="stylesheet" href="/css/accesibilidad.css">
      </head>
      <body>

      <div class="container">

        <a href="/admin/tutoriales" class="btn-volver">← Volver</a>

        <h1>Editar tutorial</h1>

        <form action="/admin/tutoriales/editar/${tutorial.id}" method="POST">

          <label>Categoría</label>

          <input type="text" name="categoria" value="${tutorial.categoria || ""}" required>

          <label>Título</label>
          <input type="text" name="titulo" value="${tutorial.titulo || ""}" required>

          <label>Descripción</label>
          <textarea name="descripcion">${tutorial.descripcion || ""}</textarea>

          <label>Video URL</label>
          <input type="text" name="video_url" value="${tutorial.video_url || ""}">

          <label>Link de evaluación (Google Forms)</label>
          <input type="text" name="evaluacion_url" value="${tutorial.evaluacion_url || ""}">

          <button type="submit" class="btn-guardar">Guardar cambios</button>
        </form>
      </div>  
        
        <script src="/js/accesibilidad.js"></script>
      
        </body>
      </html>
    `;

    res.send(html);
  });
});

app.post("/admin/tutoriales/editar/:id", verificarSesion, verificarAdmin, (req, res) => {
  const { id } = req.params;
  const { categoria, titulo, descripcion, video_url, evaluacion_url } = req.body;

  if (!categoria || !titulo) {
    return res.status(400).send("Categoría y título son obligatorios.");
  }

  db.run(
    `UPDATE tutoriales
   SET categoria = ?, titulo = ?, descripcion = ?, video_url = ?, evaluacion_url = ?
   WHERE id = ?`,
    [categoria, titulo, descripcion, video_url, evaluacion_url, id],
    function (err) {
      if (err) {
        console.error("Error al editar tutorial:", err);
        return res.status(500).send("Error al editar tutorial.");
      }

      return res.redirect("/admin/tutoriales");
    }
  );
});

app.get("/admin/usuarios", verificarSesion, verificarAdmin, (req, res) => {
  const totalPasosFijos = Object.values(TUTORIALES).reduce((acc, modulo) => {
    return acc + Object.values(modulo).reduce((suma, pasos) => suma + pasos, 0);
  }, 0);

  db.get("SELECT COUNT(*) AS total FROM pasos_tutorial", [], (err, totalDinamicosRow) => {
    if (err) {
      console.error("Error al contar pasos dinámicos:", err);
      return res.status(500).send("Error al obtener usuarios.");
    }

    const totalPasosSistema = totalPasosFijos + (totalDinamicosRow?.total || 0);

    db.all("SELECT id, nombre, email, rol FROM usuarios ORDER BY id DESC", [], (err, usuarios) => {
      if (err) {
        console.error("Error al obtener usuarios:", err);
        return res.status(500).send("Error al obtener usuarios.");
      }

      const consultas = usuarios.map((usuario) => {
        return new Promise((resolve) => {
          db.get(
            "SELECT COUNT(*) AS total FROM progreso_pasos WHERE usuario_id = ?",
            [usuario.id],
            (err, fijoRow) => {
              const completadosFijos = fijoRow?.total || 0;

              db.get(
                "SELECT COUNT(*) AS total FROM progreso_tutorial_dinamico WHERE usuario_id = ?",
                [usuario.id],
                (err, dinamicoRow) => {
                  const completadosDinamicos = dinamicoRow?.total || 0;
                  const completados = completadosFijos + completadosDinamicos;
                  const porcentaje = totalPasosSistema > 0
                    ? Math.round((completados / totalPasosSistema) * 100)
                    : 0;

                  resolve({
                    ...usuario,
                    completados,
                    porcentaje
                  });
                }
              );
            }
          );
        });
      });

      Promise.all(consultas).then((usuariosConProgreso) => {
        let html = `
          <!DOCTYPE html>
          <html lang="es">
          <head>
            <meta charset="UTF-8">
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
            <title>Usuarios - Admin</title>
            <link rel="stylesheet" href="/css/admin.css">
            <link rel="stylesheet" href="/css/accesibilidad.css">
          </head>
          <body>
            <div class="container">
              <h1>Usuarios registrados</h1>

              <div class="top-actions">
                <a class="btn" href="/admin">Volver al panel</a>
              </div>
        `;

        if (!usuariosConProgreso.length) {
          html += `<p class="empty">No hay usuarios registrados.</p>`;
        } else {
          html += `
            <table>
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Nombre</th>
                  <th>Email</th>
                  <th>Rol</th>
                  <th>Pasos completados</th>
                  <th>Progreso</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody>
          `;

          usuariosConProgreso.forEach((usuario) => {
            const nuevoRol = usuario.rol === "admin" ? "usuario" : "admin";
            const textoBoton = usuario.rol === "admin" ? "Pasar a usuario" : "Pasar a admin";

            html += `
    <tr>
      <td>${usuario.id}</td>
      <td>${usuario.nombre}</td>
      <td>${usuario.email}</td>
      <td class="${usuario.rol === "admin" ? "rol-admin" : "rol-usuario"}">
        ${usuario.rol}
      </td>
      <td>${usuario.completados} / ${totalPasosSistema}</td>
      <td>
        <div class="barra">
          <div class="barra-relleno" style="width: ${usuario.porcentaje}%;">
            ${usuario.porcentaje}%
          </div>
        </div>
      </td>
      <td>
        <form action="/admin/usuarios/cambiar-rol/${usuario.id}" method="POST" style="display:inline;">
          <input type="hidden" name="nuevoRol" value="${nuevoRol}">
          <button type="submit" class="btn" onclick="return confirm('¿Seguro que querés cambiar el rol de este usuario?')">
            ${textoBoton}
          </button>
        </form>
      </td>
    </tr>
  `;
          });

          html += `
              </tbody>
            </table>
          `;
        }

        html += `
            </div>
            <script src="/js/accesibilidad.js"></script>
          </body>
          </html>
        `;

        res.send(html);
      });
    });
  });
});

app.post("/admin/usuarios/cambiar-rol/:id", verificarSesion, verificarAdmin, (req, res) => {
  const { id } = req.params;
  const { nuevoRol } = req.body;

  if (!["admin", "usuario"].includes(nuevoRol)) {
    return res.status(400).send("Rol inválido.");
  }

  db.run(
    "UPDATE usuarios SET rol = ? WHERE id = ?",
    [nuevoRol, id],
    function (err) {
      if (err) {
        console.error("Error al cambiar rol:", err);
        return res.status(500).send("Error al cambiar rol.");
      }

      return res.redirect("/admin/usuarios");
    }
  );
});

app.get('/admin/abandono', verificarSesion, verificarAdmin, (req, res) => {
  res.sendFile(__dirname + '/views/admin-abandono.html');
});

// =========================
// SISTEMA DE DATOS: ENTRADA -> PROCESAMIENTO -> SALIDA
// (feedback de usuarios, indicadores y dashboard /admin/graficos)
// Ver feedback.js
// =========================

require("./feedback")(app, db, { verificarSesion, verificarAdmin });


////////////////////////////

// =========================
// TUTORIALES DINÁMICOS (USUARIO)
// =========================



app.get("/tutoriales/:categoria", verificarSesion, (req, res) => {
  const { categoria } = req.params;

  db.all(
    "SELECT * FROM tutoriales WHERE categoria = ? ORDER BY id DESC",
    [categoria],
    (err, tutoriales) => {
      if (err) {
        console.error("Error al obtener tutoriales:", err);
        return res.status(500).send("Error al obtener tutoriales.");
      }

      let tituloCategoria = categoria;
      let iconoCategoria = "📘";

      if (categoria === "administrativos") {
        tituloCategoria = "Trámites Administrativos";
        iconoCategoria = "📄";
      }
      if (categoria === "bancarios") {
        tituloCategoria = "Trámites Bancarios";
        iconoCategoria = "💳";
      }
      if (categoria === "redes") {
        tituloCategoria = "Redes Sociales";
        iconoCategoria = "💬";
      }
      if (categoria === "financieros") {
        tituloCategoria = "Financieros";
        iconoCategoria = "📈";
      }

      let html = `
        <!DOCTYPE html>
        <html lang="es">
        <head>
          <meta charset="UTF-8">
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
          <title>${tituloCategoria} - Techie</title>
          <link rel="stylesheet" href="/css/tutorialPasos.css">
          <link rel="stylesheet" href="/css/accesibilidad.css">
        </head>
        <body>
          <div class="container">
            <div class="topbar">
              <a class="btn" href="/">Volver al inicio</a>
            </div>

            <div class="hero">
              <h1>${iconoCategoria} ${tituloCategoria}</h1>
              <p>Explorá los tutoriales disponibles en esta categoría y seguí aprendiendo paso a paso.</p>

              <button id="btnAccesibilidad" class="btn-accesibilidad btn-accesibilidad-flotante">
              Ajustes
              </button> 
            </div>

      `;

      if (!tutoriales || tutoriales.length === 0) {
        html += `<div class="empty">Todavía no hay tutoriales cargados en esta categoría.</div>`;
      } else {
        html += `<div class="grid">`;

        tutoriales.forEach((tutorial) => {
          html += `
            <div class="card">
              <div class="card-top">
                <div class="card-icon">${iconoCategoria}</div>
                <h3>${tutorial.titulo}</h3>
                <p>${tutorial.descripcion || "Sin descripción."}</p>
              </div>

              <div class="card-actions">
                <a class="accion-btn btn" href="/tutorial-dinamico/${tutorial.id}/paso/1">Ver tutorial</a>
                ${tutorial.video_url
              ? `<a class="accion-btn btn video-link" href="${tutorial.video_url}" target="_blank">Ver video</a>`
              : ""
            }
              </div>
            </div>
          `;
        });

        html += `</div>`;
      }

      html += `
          </div>
          <div id="panelAccesibilidad" class="panel-accesibilidad">


                  <h5>
                  Accesibilidad
                  </h5>


                  <label>
                  🔤 Tamaño de letra
                  </label>


                  <select id="cambiarTexto">

                    <option value="texto-normal">
                    Normal
                    </option>

                    <option value="texto-grande">
                    Grande
                    </option>

                    <option value="texto-extra">
                    Extra grande
                    </option>

                  </select>



              <hr>



              <label>
              👁 Modo Accesible
              </label>


              <button id="modoDaltonismo">
              Activar
              </button>


          </div>


          <script src="/js/accesibilidad.js"></script>
        </body>
        </html>
      `;

      res.send(html);
    }
  );
});




// =========================
// REGISTRO
// =========================



app.post("/registro", (req, res) => {
  const { usuarioTempId } = req.body;

  db.get("SELECT * FROM usuarios_temp WHERE id = ?", [usuarioTempId], (err, tempUser) => {

    if (err || !tempUser) {
      return res.status(400).send("Usuario no encontrado");
    }

    // 🔥 insertás SOLO UNA VEZ en usuarios
    db.run(`
      INSERT INTO usuarios 
      (nombre, email, password, edad, dificultad_visual, font_size, cordoba, ubicacion)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `, [
      tempUser.nombre,
      tempUser.email,
      tempUser.password,
      tempUser.edad,
      tempUser.dificultad_visual,
      tempUser.font_size,
      tempUser.cordoba,
      tempUser.ubicacion
    ], function (err) {

      if (err) {
        return res.status(500).send("Error al registrar");
      }

      // 🔥 sesión automática
      req.session.usuario = {
        id: this.lastID,
        nombre: tempUser.nombre,
        email: tempUser.email
      };

      // 🧠 OPCIONAL (MUY BUENO PARA TESIS)
      db.run("UPDATE usuarios_temp SET completado = 1 WHERE id = ?", [usuarioTempId]);

      res.redirect("/");
    });

  });
});

// =========================
// LOGIN
// =========================

app.post("/login", (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.redirect("/login?error=campos");
  }

  db.get(
    "SELECT * FROM usuarios WHERE email = ?",
    [email.trim().toLowerCase()],
    async (err, row) => {
      if (err) {
        console.error("Error en login:", err);
        return res.status(500).send("Error del servidor.");
      }

      if (!row) {
        return res.redirect("/login?error=credenciales");
      }

      try {
        const coincide = await bcrypt.compare(password, row.password);

        if (!coincide) {
          return res.redirect("/login?error=credenciales");
        }

        req.session.usuario = {
          id: row.id,
          nombre: row.nombre,
          email: row.email,
          rol: row.rol || "usuario",
          font_size: row.font_size
        };

        if (row.rol === "admin") {
          return res.redirect("/admin");
        } else {
          return res.redirect("/?login=ok");
        }
      } catch (error) {
        console.error("Error al verificar contraseña:", error);
        return res.status(500).send("Error al verificar contraseña.");
      }
    }
  );
});

app.get("/mi-config", (req, res) => {
  if (!req.session.usuario) {
    return res.json({ font_size: "normal" });
  }

  res.json({
    font_size: req.session.usuario.font_size || "normal"
  });
});

// =========================
// PANEL / USUARIO / LOGOUT
// =========================


app.get("/panel", verificarSesion, (req, res) => {
  res.send(`
    <h1>Bienvenido ${req.session.usuario.nombre}</h1>
    <br>
    <a href="/logout">Cerrar sesión</a>
  `);
});

app.get("/usuario", (req, res) => {
  if (req.session.usuario) {
    return res.json({
      usuario: req.session.usuario.nombre,
      id: req.session.usuario.id,
      rol: req.session.usuario.rol
    });
  }

  return res.json({ usuario: null });
});

app.get("/logout", (req, res) => {
  req.session.destroy((err) => {
    if (err) {
      console.error("Error al cerrar sesión:", err);
      return res.status(500).send("No se pudo cerrar sesión.");
    }

    return res.redirect("/");
  });
});

// =========================
// RECUPERAR CONTRASEÑA
// =========================


app.get("/recuperar", (req, res) => {
  enviarArchivo(res, "recuperar.html");
});

app.get("/recuperar-enviado", (req, res) => {
  enviarArchivo(res, "recuperar-enviado.html");
});

app.post("/recuperar", (req, res) => {
  const { email } = req.body;

  if (!email) {
    return res.status(400).send("Ingresá un correo electrónico.");
  }

  db.get("SELECT * FROM usuarios WHERE email = ?", [email.trim().toLowerCase()], (err, usuario) => {
    if (err) {
      console.error("Error al buscar usuario:", err);
      return res.status(500).send("Error del servidor.");
    }

    // No revelar si el correo existe o no
    if (!usuario) {
      return res.redirect("/recuperar-enviado");
    }

    const token = crypto.randomBytes(32).toString("hex");
    const expiresAt = Date.now() + 1000 * 60 * 30;

    db.run(
      "INSERT INTO password_resets (email, token, expires_at) VALUES (?, ?, ?)",
      [email.trim().toLowerCase(), token, expiresAt],
      async function (err) {
        if (err) {
          console.error("Error al guardar token:", err);
          return res.status(500).send("Error al generar recuperación.");
        }

        const resetLink = `${BASE_URL}/reset-password/${token}`;

        try {
          await transporter.sendMail({
            from: process.env.GMAIL_USER,
            to: email.trim().toLowerCase(),
            subject: "Recuperación de contraseña - Techie",
            html: `
              <h2>Recuperación de contraseña</h2>
              <p>Hacé clic en el siguiente enlace para cambiar tu contraseña:</p>
              <a href="${resetLink}">${resetLink}</a>
              <p>Este enlace vence en 30 minutos.</p>
            `
          });

          return res.redirect("/recuperar-enviado");
        } catch (error) {
          console.error("Error al enviar correo:", error);
          return res.status(500).send("Error al enviar el correo.");
        }
      }
    );
  });
});

app.get("/reset-password/:token", (req, res) => {
  const { token } = req.params;

  db.get(
    "SELECT * FROM password_resets WHERE token = ?",
    [token],
    (err, resetRow) => {
      if (err || !resetRow) {
        return res.status(400).send("Token inválido.");
      }

      if (Date.now() > resetRow.expires_at) {
        return res.status(400).send("El enlace expiró.");
      }

      return enviarArchivo(res, "reset-password.html");
    }
  );
});

app.post("/reset-password/:token", (req, res) => {
  const { token } = req.params;
  const { password } = req.body;

  if (!password || password.length < 6) {
    return res.status(400).send("La nueva contraseña debe tener al menos 6 caracteres.");
  }

  db.get(
    "SELECT * FROM password_resets WHERE token = ?",
    [token],
    async (err, resetRow) => {
      if (err || !resetRow) {
        return res.status(400).send("Token inválido.");
      }

      if (Date.now() > resetRow.expires_at) {
        return res.status(400).send("El enlace expiró.");
      }

      try {
        const hash = await bcrypt.hash(password, 10);

        db.run(
          "UPDATE usuarios SET password = ? WHERE email = ?",
          [hash, resetRow.email],
          function (err) {
            if (err) {
              console.error("Error al actualizar contraseña:", err);
              return res.status(500).send("Error al actualizar contraseña.");
            }

            db.run("DELETE FROM password_resets WHERE token = ?", [token], (deleteErr) => {
              if (deleteErr) {
                console.error("Error al borrar token:", deleteErr);
              }

              return res.redirect("/password-cambiada");
            });
          }
        );
      } catch (error) {
        console.error("Error al proteger nueva contraseña:", error);
        return res.status(500).send("Error al proteger la nueva contraseña.");
      }
    }
  );
});

app.get("/password-cambiada", (req, res) => {
  enviarArchivo(res, "password-cambiada.html");
});

// =========================
// PROGRESO
// =========================


app.post("/guardar-progreso", (req, res) => {

  if (!req.session.usuario) {
    return res.status(401).json({ error: "No autenticado" });
  }

  const usuarioId = req.session.usuario.id;
  const { modulo, tema, paso } = req.body;

  if (!modulo || !tema || paso === undefined || paso === null) {
    return res.status(400).json({ error: "Faltan datos" });
  }

  db.run(
    `INSERT OR IGNORE INTO progreso_pasos (usuario_id, modulo, tema, paso)
     VALUES (?, ?, ?, ?)`,
    [usuarioId, modulo, tema, paso],
    function (err) {
      if (err) {
        console.error("Error al guardar paso:", err);
        return res.status(500).json({ error: "Error al guardar progreso" });
      }

      return res.json({ ok: true });
    }
  );
});

app.get("/progreso", (req, res) => {
  if (!req.session.usuario) {
    return res.status(401).json({ error: "No autenticado" });
  }

  const usuarioId = req.session.usuario.id;

  let totalPasosFijos = 0;
  for (const modulo in TUTORIALES) {
    for (const tema in TUTORIALES[modulo]) {
      totalPasosFijos += TUTORIALES[modulo][tema];
    }
  }

  db.get(
    "SELECT COUNT(*) AS total FROM pasos_tutorial",
    [],
    (err, totalDinamicosRow) => {
      if (err) {
        console.error("Error al contar pasos dinámicos:", err);
        return res.status(500).json({ error: "Error al obtener progreso" });
      }

      const totalPasosDinamicos = totalDinamicosRow?.total || 0;
      const totalPasos = totalPasosFijos + totalPasosDinamicos;

      db.get(
        "SELECT COUNT(*) AS total FROM progreso_pasos WHERE usuario_id = ?",
        [usuarioId],
        (err, completadosFijosRow) => {
          if (err) {
            console.error("Error al contar progreso fijo:", err);
            return res.status(500).json({ error: "Error al obtener progreso" });
          }

          const completadosFijos = completadosFijosRow?.total || 0;

          db.get(
            "SELECT COUNT(*) AS total FROM progreso_tutorial_dinamico WHERE usuario_id = ?",
            [usuarioId],
            (err, completadosDinamicosRow) => {
              if (err) {
                console.error("Error al contar progreso dinámico:", err);
                return res.status(500).json({ error: "Error al obtener progreso" });
              }

              const completadosDinamicos = completadosDinamicosRow?.total || 0;
              const completados = completadosFijos + completadosDinamicos;

              const porcentaje = totalPasos > 0
                ? Math.round((completados / totalPasos) * 100)
                : 0;

              return res.json({
                completados,
                total: totalPasos,
                porcentaje
              });
            }
          );
        }
      );
    }
  );
});

app.post("/guardar-paso-dinamico", (req, res) => {
  if (!req.session.usuario) {
    return res.status(401).json({ error: "No autenticado" });
  }

  const usuarioId = req.session.usuario.id;
  const { tutorial_id, paso } = req.body;

  if (!tutorial_id || paso === undefined || paso === null) {
    return res.status(400).json({ error: "Faltan datos" });
  }

db.run(
  `INSERT OR IGNORE INTO progreso_tutorial_dinamico
  (usuario_id, tutorial_id, paso, fecha)
  VALUES (?, ?, ?, CURRENT_TIMESTAMP)`,

  [usuarioId, tutorial_id, paso],

  function (err) {
    if (err) {
      console.error("Error al guardar paso dinámico:", err);
      return res.status(500).json({
        error: "Error al guardar progreso dinámico"
      });
    }

    return res.json({ ok: true });
  }
);
});

app.get("/mi-ultimo-progreso", (req, res) => {
  const usuarioId = req.session.usuario?.id; // 👈 CAMBIO CLAVE

  if (!usuarioId) {
    return res.json({ tutorial_id: null });
  }

  db.get(
    `SELECT p.tutorial_id, MAX(p.paso) as paso
   FROM progreso_tutorial_dinamico p
   JOIN tutoriales t ON p.tutorial_id = t.id
   JOIN (
     SELECT tutorial_id, COUNT(*) as total_pasos
     FROM pasos_tutorial
     GROUP BY tutorial_id
   ) totales ON p.tutorial_id = totales.tutorial_id
   WHERE p.usuario_id = ?
   GROUP BY p.tutorial_id
   HAVING paso < totales.total_pasos
   ORDER BY paso DESC
   LIMIT 1`,
    [usuarioId],
    (err, row) => {
      if (err) {
        console.error(err);
        return res.json({ tutorial_id: null });
      }

      res.json(row || { tutorial_id: null });
    }
  );
});




// =========================
// INICIAR SERVIDOR
// =========================


app.get("/tutorial-dinamico/:tutorialId/paso/:numero", verificarSesion, (req, res) => {
  const { tutorialId, numero } = req.params;
  const numeroPaso = parseInt(numero, 10);

  db.get("SELECT * FROM tutoriales WHERE id = ?", [tutorialId], (err, tutorial) => {
    if (err || !tutorial) {
      console.error("Error al obtener tutorial:", err);
      return res.status(404).send("Tutorial no encontrado.");
    }

    db.get(
      "SELECT * FROM pasos_tutorial WHERE tutorial_id = ? AND numero_paso = ?",
      [tutorialId, numeroPaso],
      (err, paso) => {
        if (err) {
          return res.status(500).send("Error al obtener el paso.");
        }


        db.get(
          "SELECT COUNT(*) AS total FROM pasos_tutorial WHERE tutorial_id = ?",
          [tutorialId],
          (err, totalRow) => {
            if (err) {
              console.error("Error al contar pasos:", err);
              return res.status(500).send("Error al obtener tutorial.");
            }

            const totalPasos = totalRow?.total || 0;
            const pasoAnterior = numeroPaso > 1 ? numeroPaso - 1 : null;
            const pasoSiguiente = numeroPaso < totalPasos ? numeroPaso + 1 : null;
            const porcentaje = totalPasos > 0 ? Math.round((numeroPaso / totalPasos) * 100) : 0;

            db.get(
              "SELECT confianza_antes FROM feedback_tutorial WHERE usuario_id = ? AND tutorial_id = ?",
              [req.session.usuario.id, tutorialId],
              (errFb, filaFb) => {
            // Se pregunta la confianza inicial una sola vez, al abrir el paso 1
            const preguntarInicio = numeroPaso === 1 && !(filaFb && filaFb.confianza_antes);

            res.send(`
              <!DOCTYPE html>
              <html lang="es">
              <head>
                <meta charset="UTF-8">
                <meta name="viewport" content="width=device-width, initial-scale=1.0">
                <title>${tutorial.titulo} - Paso ${numeroPaso}</title>
                <link rel="stylesheet" href="/css/tutorialPasos.css">
                <link rel="stylesheet" href="/css/accesibilidad.css">
                <link rel="stylesheet" href="/css/feedback.css">
                <link rel="stylesheet"href="https://cdn.jsdelivr.net/npm/bootstrap-icons@1.13.1/font/bootstrap-icons.min.css">
              </head>

              <body data-tutorial="${tutorialId}" data-paso="${numeroPaso}">
                <div class="header">
                  <div class="header-inner">
                    <a class="volver" href="/tutoriales/${tutorial.categoria}">← Volver a tutoriales</a>
                    <h1 class="titulo">${tutorial.titulo}</h1>
                    <p class="descripcion">${tutorial.descripcion || "Seguí este recorrido paso a paso para completar el tutorial."}</p>
                  </div>
                </div>

                <div class="contenedor">
                  ${preguntarInicio ? `
                  <section id="encuesta-inicio" class="encuesta" aria-labelledby="tituloInicio">
                    <div class="encuesta-contenido">
                      <h3 id="tituloInicio">Antes de empezar</h3>
                      <p class="encuesta-sub">Una pregunta rápida. Nos ayuda a saber si este tutorial les sirve a las personas que lo hacen.</p>
                      <fieldset>
                        <legend>¿Qué tan seguro/a te sentís para hacer este trámite por tu cuenta?</legend>
                        <div class="escala" role="group">
                          <button type="button" class="opcion" data-valor="1" aria-pressed="false"><span class="emoji">😟</span>1<small>Nada seguro/a</small></button>
                          <button type="button" class="opcion" data-valor="2" aria-pressed="false"><span class="emoji">🙁</span>2<small>Poco</small></button>
                          <button type="button" class="opcion" data-valor="3" aria-pressed="false"><span class="emoji">😐</span>3<small>Más o menos</small></button>
                          <button type="button" class="opcion" data-valor="4" aria-pressed="false"><span class="emoji">🙂</span>4<small>Bastante</small></button>
                          <button type="button" class="opcion" data-valor="5" aria-pressed="false"><span class="emoji">😄</span>5<small>Muy seguro/a</small></button>
                        </div>
                      </fieldset>
                      <button type="button" id="omitirInicio" class="btn-omitir">Prefiero no responder</button>
                    </div>
                    <p class="encuesta-gracias" hidden></p>
                  </section>` : ""}
                  <div id="tutorial-paso" class="paso-card">
                    <div class="paso-meta">
                      <div class="paso-numero">Paso ${numeroPaso} de ${totalPasos}</div>
                      <div class="porcentaje">${porcentaje}% completado</div>
                    </div>

                    <div class="barra">
                      <div class="barra-relleno" style="width: ${porcentaje}%"></div>
                    </div>

                    <h2 class="paso-titulo">${paso.titulo || ('Paso ' + numeroPaso)}</h2>

                      <div class="barra-accesibilidad">

                          <div class="fila-superior">

                              <button id="btnLeer" class="btn-voz">
                                  <i class="bi bi-volume-up-fill"></i>
                                  Escuchar este paso
                              </button>

                              <button id="btnPausa" class="btn-icono" title="Pausar">
                                  <i class="bi bi-pause-fill"></i>
                              </button>

                              <button id="btnDetener" class="btn-icono" title="Detener">
                                  <i class="bi bi-stop-fill"></i>
                              </button>

                          </div>

                          <div class="fila-inferior">

                              <div id="estadoLectura" class="estado-voz">
                                  <i class="bi bi-circle-fill"></i>
                                  <span>Listo para reproducir</span>
                              </div>

                              <div class="velocidad">

                                  <label for="velocidadLectura">
                                      <i class="bi bi-speedometer2"></i>
                                      Velocidad de lectura
                                  </label>

                                  <select id="velocidadLectura">

                                      <option value="0.4">🐢 Lenta</option>
                                      <option value="1" selected>🚶 Normal</option>
                                      <option value="1.7">🏃 Rápida</option>

                                  </select>

                              </div>

                          </div>

                      </div>

                    <div id="textoPaso" class="paso-contenido">${paso.contenido}
                    </div>                     

                    <div class="ayuda-paso">
                      <button type="button" id="btnNoEntendi" class="btn-feedback">🤔 No entendí este paso</button>
                      <p id="avisoNoEntendi" class="aviso-feedback" role="status" aria-live="polite" hidden></p>
                    </div>

                    <div class="acciones">
                      <div class="grupo-botones">
                        ${pasoAnterior
                          ? `<a class="btn btn-secundario" href="/tutorial-dinamico/${tutorialId}/paso/${pasoAnterior}">← Anterior</a>`
                          : ""
                        }
                      </div>

                        <div class="grupo-botones">
                          

                            ${pasoSiguiente
                              ? `<button class="btn btn-principal" onclick="guardarYSeguir(${tutorialId}, ${numeroPaso}, ${pasoSiguiente})">
                                  Siguiente →
                                </button>`
                              : `<button class="btn btn-principal" onclick="guardarYFinalizar(${tutorialId}, ${numeroPaso})">
                                  Finalizar tutorial 🎉
                                </button>`
                            }
                        </div>
                      </div>
                  </div>
                    <div id="tutorial-completado" class="paso-card" style="display:none;">
                      <h2>🎉 ¡Felicitaciones! ¡Tutorial completado!</h2>

                      <p>
                      Continúa con la evaluación para reforzar los conocimientos adquiridos.
                      </p>

                      <section id="encuesta-final" class="encuesta" aria-labelledby="tituloFinal">
                        <div class="encuesta-contenido">
                          <h3 id="tituloFinal">Contanos cómo te fue</h3>
                          <p class="encuesta-sub">Son preguntas cortas. Tus respuestas nos ayudan a mejorar los tutoriales para otras personas.</p>

                          <fieldset>
                            <legend>¿Pudiste hacerlo?</legend>
                            <div class="escala" role="group" data-campo="logro">
                              <button type="button" class="opcion" data-valor="si" aria-pressed="false"><span class="emoji">✅</span>Sí, solo/a</button>
                              <button type="button" class="opcion" data-valor="ayuda" aria-pressed="false"><span class="emoji">🤝</span>Sí, con ayuda</button>
                              <button type="button" class="opcion" data-valor="no" aria-pressed="false"><span class="emoji">❌</span>No pude</button>
                            </div>
                          </fieldset>

                          <fieldset>
                            <legend>¿Qué tan claro fue el tutorial?</legend>
                            <div data-campo="claridad" class="escala" role="group">
                          <button type="button" class="opcion" data-valor="1" aria-pressed="false"><span class="emoji">😟</span>1<small>Confuso</small></button>
                          <button type="button" class="opcion" data-valor="2" aria-pressed="false"><span class="emoji">🙁</span>2<small>Poco claro</small></button>
                          <button type="button" class="opcion" data-valor="3" aria-pressed="false"><span class="emoji">😐</span>3<small>Regular</small></button>
                          <button type="button" class="opcion" data-valor="4" aria-pressed="false"><span class="emoji">🙂</span>4<small>Claro</small></button>
                          <button type="button" class="opcion" data-valor="5" aria-pressed="false"><span class="emoji">😄</span>5<small>Muy claro</small></button>
                        </div>
                          </fieldset>

                          <fieldset>
                            <legend>Ahora, ¿qué tan seguro/a te sentís para hacerlo por tu cuenta? (opcional)</legend>
                            <div data-campo="confianza_despues" class="escala" role="group">
                          <button type="button" class="opcion" data-valor="1" aria-pressed="false"><span class="emoji">😟</span>1<small>Nada seguro/a</small></button>
                          <button type="button" class="opcion" data-valor="2" aria-pressed="false"><span class="emoji">🙁</span>2<small>Poco</small></button>
                          <button type="button" class="opcion" data-valor="3" aria-pressed="false"><span class="emoji">😐</span>3<small>Más o menos</small></button>
                          <button type="button" class="opcion" data-valor="4" aria-pressed="false"><span class="emoji">🙂</span>4<small>Bastante</small></button>
                          <button type="button" class="opcion" data-valor="5" aria-pressed="false"><span class="emoji">😄</span>5<small>Muy seguro/a</small></button>
                        </div>
                          </fieldset>

                          <fieldset>
                            <legend>¿Algo que quieras contarnos? (opcional)</legend>
                            <textarea id="comentarioFinal" maxlength="500" placeholder="Escribí acá si querés"></textarea>
                          </fieldset>

                          <button type="button" id="enviarEncuesta" class="btn btn-principal" disabled>Enviar respuestas</button>
                          <p id="encuestaEstado" class="encuesta-estado" role="status" aria-live="polite"></p>
                        </div>
                        <p class="encuesta-gracias" tabindex="-1" hidden>¡Gracias! Tus respuestas ya quedaron guardadas.</p>
                      </section>

                      <div class="acciones">

                        ${tutorial.evaluacion_url
                          ? `
                          <a class="btn btn-exito" href="${tutorial.evaluacion_url}" target="_blank">
                            📝 Realizar evaluación
                          </a>
                          `
                          : ""
                        }

                        <a class="btn btn-principal" href="/tutoriales/${tutorial.categoria}">
                          Volver a tutoriales
                        </a>

                      </div>
                    </div>


                </div>
                
                <script src="https://cdn.jsdelivr.net/npm/canvas-confetti@1.9.3/dist/confetti.browser.min.js"></script>
                <script src="/js/accesibilidad.js"></script>
                <script src="/js/vozTutorial.js"></script>
                <script src="/js/feedback.js"></script>
              </body>
              </html>
            `);
              }
            );
          }
        );
      }
    );
  });
});

app.listen(PORT, () => {
  console.log(`🚀 Servidor corriendo en ${BASE_URL}`);
});