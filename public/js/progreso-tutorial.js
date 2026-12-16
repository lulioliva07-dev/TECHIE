document.addEventListener('DOMContentLoaded', () => {
  console.log("progreso-tutorial.js cargado");

  const contenedorTutorial = document.querySelector('.tutorial-progreso');
  console.log("Contenedor tutorial:", contenedorTutorial);

  if (!contenedorTutorial) return;

  const modulo = contenedorTutorial.dataset.modulo;
  const tema = contenedorTutorial.dataset.tema;

  console.log("Módulo:", modulo);
  console.log("Tema:", tema);

  const pasos = contenedorTutorial.querySelectorAll('.paso-tutorial');
  console.log("Cantidad de pasos encontrados:", pasos.length);

  pasos.forEach((item, index) => {
    item.addEventListener('shown.bs.collapse', () => {
      const paso = index + 1;
      console.log("Se abrió el paso:", paso);

      fetch('/guardar-paso', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          modulo,
          tema,
          paso
        })
      })
      .then(async res => {
        const data = await res.json().catch(() => ({}));
        console.log("Respuesta del servidor:", res.status, data);
        if (!res.ok) throw new Error(data.error || 'Error al guardar progreso');
        return data;
      })
      .then(data => {
        console.log("Paso guardado:", data);
      })
      .catch(err => {
        console.error("Error al guardar paso:", err);
      });
    });
  });
});