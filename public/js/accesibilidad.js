window.addEventListener("DOMContentLoaded", () => {


  fetch("/mi-config")
    .then(res => res.json())
    .then(data => {

      // ===== CARGAR TAMAÑO DE LETRA DESDE USUARIO =====

      document.documentElement.classList.remove(
        "texto-normal",
        "texto-grande",
        "texto-extra"
      );


      if (data.font_size === "grande") {

        document.documentElement.classList.add(
          "texto-grande"
        );

      } else if (data.font_size === "extra") {

        document.documentElement.classList.add(
          "texto-extra"
        );

      } else {

        document.documentElement.classList.add(
          "texto-normal"
        );

      }


      // ===== CARGAR DALTONISMO DESDE SESSION =====

      let daltonismo =
      sessionStorage.getItem("daltonismo");


      if(daltonismo === "true"){

        document.documentElement.classList.add(
          "modo-daltonismo"
        );

      }

      // ===== SINCRONIZAR SELECT DE LETRA =====

      let textoGuardado =
      sessionStorage.getItem("tamañoTexto");


      const selector =
      document.getElementById("cambiarTexto");


      if(selector && textoGuardado){

        selector.value = textoGuardado;

      }


    })
    .catch(err => console.error("Error accesibilidad:", err));

});

/******************************************/

function guardarYSeguir(tutorialId, pasoActual, pasoSiguiente) {

  fetch("/guardar-paso-dinamico", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      tutorial_id: tutorialId,
      paso: pasoActual
    })
  })
  .then(res => res.json())
  .then(() => {
    window.location.href =
      "/tutorial-dinamico/" + tutorialId + "/paso/" + pasoSiguiente;
  })
  .catch(err => {
    console.error("Error al guardar progreso:", err);
    alert("No se pudo guardar el progreso.");
  });

}


function guardarYFinalizar(tutorialId, pasoActual) {

  fetch("/guardar-paso-dinamico", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      tutorial_id: tutorialId,
      paso: pasoActual
    })
  })
  .then(res => res.json())
  .then(() => {

    lanzarConfeti();

    document.getElementById("tutorial-paso").style.display = "none";

    document.getElementById("tutorial-completado").style.display = "block";

    window.scrollTo({
      top: 0,
      behavior: "smooth"
    });

  })
  .catch(err => {
    console.error("Error al guardar progreso:", err);
    alert("No se pudo guardar el progreso.");
  });

}


  function lanzarConfeti() {

      const duration = 3000;
      const end = Date.now() + duration;

      (function frame() {

        confetti({
          particleCount: 4,
          angle: 60,
          spread: 80,
          origin: { x: 0 }
        });

        confetti({
          particleCount: 4,
          angle: 120,
          spread: 80,
          origin: { x: 1 }
        });

        if (Date.now() < end) {
          requestAnimationFrame(frame);
        }

      })();
  }



///*************************/

const btnAccesibilidad =
document.getElementById("btnAccesibilidad");


const panel =
document.getElementById("panelAccesibilidad");



if(btnAccesibilidad && panel){

  btnAccesibilidad.addEventListener("click",()=>{

    panel.classList.toggle("activo");

  });

}

// Cerrar panel al hacer click fuera

document.addEventListener("click", (e)=>{


  if(
    panel &&
    btnAccesibilidad &&
    !panel.contains(e.target) &&
    !btnAccesibilidad.contains(e.target)
  ){

    panel.classList.remove("activo");

  }


});


// CAMBIO DE LETRA

const selector =
document.getElementById("cambiarTexto");



if(selector){

selector.addEventListener("change",()=>{


let tamaño =
selector.value;



document.documentElement.classList.remove(
"texto-normal",
"texto-grande",
"texto-extra"
);



document.documentElement.classList.add(
tamaño
);



// guardamos elección

sessionStorage.setItem(
"tamañoTexto",
tamaño
);


});
}

const btnDaltonismo =
document.getElementById("modoDaltonismo");


if(btnDaltonismo){

btnDaltonismo.addEventListener("click",()=>{


document.documentElement.classList.toggle(
"modo-daltonismo"
);



let activo =
document.documentElement.classList.contains(
"modo-daltonismo"
);



sessionStorage.setItem(
"daltonismo",
activo
);



if(activo){

btnDaltonismo.innerHTML =
"Desactivar";

}else{

btnDaltonismo.innerHTML =
"Activar";

}



});

}

