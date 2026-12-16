  // Buscador de instituciones
  const buscador = document.getElementById('buscador');
  const tarjetas = document.querySelectorAll('.tarjeta');

  buscador.addEventListener('input', function () {
    const valor = this.value.toLowerCase();
    console.log("Buscando:", valor);

    tarjetas.forEach(tarjeta => {
      const nombre = tarjeta.getAttribute('data-nombre');
      if (nombre.includes(valor)) {
        tarjeta.style.display = 'block';
      } else {
        tarjeta.style.display = 'none';
      }
    });
  });
