
document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('mi-boton').addEventListener('click', function() {
    window.location.href = "#cursos";
  });
});


document.getElementById('boton-cursos').addEventListener('click', function() {
  // Redirigir a la sección 2 de la página
  window.location.href = "#cursos";
});

document.getElementById('quienes-somos').addEventListener('click', function() {
  // Redirigir a la sección 2 de la página
  window.location.href = "#somos";
});

// document.getElementById('boton-integrantes').addEventListener('click', function() {
//   // Redirigir a la sección 2 de la página
//   window.location.href = "#integrantes";
// });


document.addEventListener("DOMContentLoaded", () => {
  const btn = document.getElementById("btn-continuar");

  if (!btn) return;

  btn.addEventListener("click", (e) => {
    e.preventDefault();

    fetch("/mi-ultimo-progreso")
      .then(res => res.json())
      .then(data => {
        if (data.tutorial_id) {
          window.location.href = `/tutorial-dinamico/${data.tutorial_id}/paso/${data.paso + 1}`;
        } else {
          mostrarAlert();
        }
      });
  });
});

function mostrarAlert() {
  document.getElementById("customAlert").classList.remove("hidden");
}

function cerrarAlert() {
  document.getElementById("customAlert").classList.add("hidden");
  window.location.href = "#cursos";
}