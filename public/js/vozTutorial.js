// ===============================
// LECTOR DE VOZ - TECHIE
// ===============================

let lectura = null;
let hablando = false;
let pausado = false;
let detenidoManual = false;

// Obtener la mejor voz disponible
function obtenerVoz() {
    const voces = speechSynthesis.getVoices();

    return (
        voces.find(v => v.lang === "es-AR") ||
        voces.find(v => v.lang === "es_MX") ||
        voces.find(v => v.lang === "es-419") ||
        voces.find(v => v.lang.startsWith("es")) ||
        null
    );
}

function actualizarEstado(texto) {

    const estado = document.getElementById("estadoLectura");

    if (!estado) return;

    estado.innerHTML = `
        <i class="bi bi-circle-fill"></i>
        <span>${texto}</span>
    `;

}

function iniciarLectura() {

    const textoPaso = document.getElementById("textoPaso");
    const selectorVelocidad = document.getElementById("velocidadLectura");

    if (!textoPaso) return;

    speechSynthesis.cancel();

    let texto = textoPaso.innerText;

    // ===============================
    // LIMPIAR EL TEXTO PARA LA LECTURA
    // ===============================

    // Eliminar emojis
    texto = texto.replace(
        /[\p{Extended_Pictographic}\p{Emoji_Presentation}]/gu,
        ""
    );

    // Reemplazar símbolos comunes por palabras
    texto = texto
        .replace(/\$/g, " pesos ")
        .replace(/€/g, " euros ")
        .replace(/%/g, " por ciento ")
        .replace(/#/g, " número ")
        .replace(/&/g, " y ")
        .replace(/@/g, " arroba ")
        .replace(/°/g, " grados ");

    // Reemplazar viñetas por una pausa
    texto = texto.replace(/[•▪◦◉●]/g, ". ");

    // Convertir saltos de línea en pausas
    texto = texto.replace(/\n+/g, ". ");

    // Reemplazar múltiples puntos por uno solo
    texto = texto.replace(/\.{2,}/g, ".");

    // Eliminar espacios repetidos
    texto = texto.replace(/\s+/g, " ").trim();

    lectura = new SpeechSynthesisUtterance(texto);

    lectura.lang = "es-AR";
    lectura.rate = selectorVelocidad
    ? parseFloat(selectorVelocidad.value)
    : 0.85;
    lectura.pitch = 1;
    lectura.volume = 1;

    const voz = obtenerVoz();

    if (voz) {
        lectura.voice = voz;
    }

    lectura.onstart = () => {
        hablando = true;
        pausado = false;

        actualizarEstado("🔊 Leyendo...");
        document.body.classList.add("leyendo");
        actualizarBotones("leyendo");
    };

    lectura.onend = () => {

        if (detenidoManual) {

            detenidoManual = false;
            return;

        }

        hablando = false;
        pausado = false;

        actualizarEstado("✅ Lectura finalizada");

        document.body.classList.remove("leyendo");
        actualizarBotones("finalizado");
    };

    lectura.onerror = () => {

        if (detenidoManual) {

            detenidoManual = false;
            return;

        }

        hablando = false;
        pausado = false;

        actualizarEstado("❌ Error en la lectura");

        document.body.classList.remove("leyendo");
        actualizarBotones("detenido");
    };

    speechSynthesis.speak(lectura);
}

function pausarReanudar() {

    if (!hablando) return;

    if (!pausado) {

        speechSynthesis.pause();

        pausado = true;

        actualizarEstado("⏸ Lectura en pausa");

        document.body.classList.remove("leyendo");

        actualizarBotones("pausa");

    } else {

        speechSynthesis.resume();

        pausado = false;

        actualizarEstado("🔊 Leyendo...");

        document.body.classList.add("leyendo");

        actualizarBotones("leyendo");
    }

}

function detenerLectura() {

    detenidoManual = true;

    speechSynthesis.cancel();

    lectura = null; 
    
    hablando = false;
    pausado = false;

    actualizarEstado("■ Lectura detenida");

    document.body.classList.remove("leyendo");
    actualizarBotones("detenido");

}

window.addEventListener("beforeunload", () => {
    speechSynthesis.cancel();
});

window.addEventListener("load", () => {

    if (speechSynthesis.onvoiceschanged !== undefined) {
        speechSynthesis.onvoiceschanged = obtenerVoz;
    }

    document.getElementById("btnLeer")?.addEventListener("click", iniciarLectura);

    document.getElementById("btnPausa")?.addEventListener("click", pausarReanudar);

    document.getElementById("btnDetener")?.addEventListener("click", detenerLectura);

    actualizarBotones("listo");
});

function actualizarBotones(estado) {

    const btnLeer = document.getElementById("btnLeer");
    const btnPausa = document.getElementById("btnPausa");
    const btnDetener = document.getElementById("btnDetener");
    const velocidad = document.getElementById("velocidadLectura");

    switch (estado) {

        case "listo":

            btnLeer.innerHTML = '<i class="bi bi-volume-up-fill"></i> Escuchar este paso';
            btnLeer.disabled = false;

            btnPausa.innerHTML = '<i class="bi bi-pause-fill"></i>';
            btnPausa.title = "Pausar";
            btnPausa.disabled = true;

            btnDetener.innerHTML = '<i class="bi bi-stop-fill"></i>';
            btnDetener.title = "Detener";

            btnDetener.disabled = true;

            velocidad.disabled = false;

            break;

        case "leyendo":


            btnLeer.innerHTML = '<i class="bi bi-volume-up-fill"></i> Leyendo...';
            btnLeer.disabled = true;

            btnPausa.innerHTML = '<i class="bi bi-pause-fill"></i>';
            btnPausa.title = "Pausar";
            btnPausa.disabled = false;

            btnDetener.innerHTML = '<i class="bi bi-stop-fill"></i>';
            btnDetener.title = "Detener";
            btnDetener.disabled = false;

            velocidad.disabled = true;

            break;

        case "pausa":

            btnPausa.innerHTML = '<i class="bi bi-play-fill"></i>';
            btnPausa.title = "Continuar";

            velocidad.disabled = true;

            break;

        case "finalizado":

            btnLeer.innerHTML = '<i class="bi bi-arrow-repeat"></i> Volver a escuchar';
            btnLeer.disabled = false;

            btnPausa.innerHTML = '<i class="bi bi-pause-fill"></i>';
            btnPausa.title = "Pausar";
            btnPausa.disabled = true;

            btnDetener.innerHTML = '<i class="bi bi-stop-fill"></i>';
            btnDetener.title = "Detener";
            btnDetener.disabled = true;

            velocidad.disabled = false;

            break;

        case "detenido":

            btnLeer.innerHTML = '<i class="bi bi-volume-up-fill"></i> Escuchar este paso';
            btnLeer.disabled = false;

            btnPausa.innerHTML = '<i class="bi bi-pause-fill"></i>';
            btnPausa.title = "Pausar";
            btnPausa.disabled = true;

            btnDetener.innerHTML = '<i class="bi bi-stop-fill"></i>';
            btnDetener.title = "Detener";
            btnDetener.disabled = true;

            velocidad.disabled = false;

            break;

    }

}