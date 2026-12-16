document.addEventListener("DOMContentLoaded", () => {
    try {
        const params = new URLSearchParams(window.location.search);
        const modalElement = document.getElementById("videoModal");

        if (!modalElement || typeof bootstrap?.Modal !== "function") {
            return;
        }

        const showVideoModal = () => {
            const videoModal = new bootstrap.Modal(modalElement);
            videoModal.show();
        };

        // PRIORIDAD 1: Si viene de Login (siempre debe mostrarse)
        if (params.get("login") === "ok") {
            showVideoModal();
            // Limpieza de URL
            params.delete("login");
            const newUrl = `${window.location.pathname}${params.toString() ? "?" + params.toString() : ""}`;
            window.history.replaceState({}, document.title, newUrl);
            return; // Salimos para no ejecutar la lógica de sessionStorage
        }

        // PRIORIDAD 2: Primera vez que entra en esta sesión de navegador
        // Usamos sessionStorage para que si cierra la pestaña y vuelve, salga de nuevo.
        // Si prefieres que SOLO salga una vez en la vida del usuario, usa localStorage.
        if (!sessionStorage.getItem("videoMostradoEnSesion")) {
            showVideoModal();
            sessionStorage.setItem("videoMostradoEnSesion", "true");
        }

        // Detener video al cerrar
        modalElement.addEventListener("hidden.bs.modal", () => {
            const iframe = document.getElementById("introVideo");
            if (iframe && iframe.tagName === "IFRAME") {
                const currentSrc = iframe.src;
                iframe.src = ""; // Corta el flujo
                iframe.src = currentSrc; // Lo recarga para la próxima vez
            }
        });

    } catch (error) {
        console.error("Error inicializando el modal:", error);
    }
});