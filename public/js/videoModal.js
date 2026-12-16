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


        if (params.get("login") === "ok") {
            showVideoModal();
            // Limpieza de URL
            params.delete("login");
            const newUrl = `${window.location.pathname}${params.toString() ? "?" + params.toString() : ""}`;
            window.history.replaceState({}, document.title, newUrl);
            return; // Salimos para no ejecutar la lógica de sessionStorage
        }

        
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
