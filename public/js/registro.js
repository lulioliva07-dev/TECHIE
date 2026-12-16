const extra = document.getElementById("login-extra");
const titulo = document.getElementById("login-title");
const subtitulo = document.getElementById("login-subtitle");

// 🔥 APLICAR ACCESIBILIDAD DESDE REGISTRO

const fontSize = document.getElementById("font_size");


if(fontSize){

  fontSize.addEventListener("change", function(){


    document.documentElement.classList.remove(
      "texto-normal",
      "texto-grande",
      "texto-extra"
    );


    document.documentElement.classList.add(
      "texto-" + this.value
    );


  });

}

// 🔥 AL CARGAR
window.addEventListener("load", () => {

  // limpiar temp anterior
  localStorage.removeItem("usuarioTempId");

  // crear nuevo usuario temporal
  fetch('/iniciar-registro', {
    method: 'POST'
  })
  .then(res => res.json())
  .then(data => {

    localStorage.setItem(
      "usuarioTempId",
      data.usuarioTempId
    );

    console.log(
      "Nuevo usuarioTempId:",
      data.usuarioTempId
    );

  });



});


// 🔥 MOSTRAR / OCULTAR PASSWORD
function togglePassword(id) {

  const input = document.getElementById(id);
  const button = event.currentTarget;
  const icon = button.querySelector("i");

  if (input.type === "password") {
    input.type = "text";

    icon.classList.remove("bi-eye");
    icon.classList.add("bi-eye-slash");

  } else {

    input.type = "password";

    icon.classList.remove("bi-eye-slash");
    icon.classList.add("bi-eye");
  }
}

function resetPasswordFields() {

  const password = document.getElementById("password");
  const confirmPassword = document.getElementById("confirmPassword");

  if (password) {
    password.type = "password";
  }

  if (confirmPassword) {
    confirmPassword.type = "password";
  }

  const icons = document.querySelectorAll(".btn-password i");

  icons.forEach(icon => {
    icon.classList.remove("bi-eye-slash");
    icon.classList.add("bi-eye");
  });

}



// 🔥 VALIDAR PASSWORDS
function validarPasswords(){

  const pass =
    document.getElementById("password").value;

  const confirm =
    document.getElementById("confirmPassword").value;

  const error =
    document.getElementById("errorPassword");

  if(pass !== confirm){

    error.style.display = "block";

    return false;

  }

  error.style.display = "none";

  return true;

}


// 🔥 EDAD DINÁMICA
const edadRange =
  document.getElementById("edadRange");

const edadValor =
  document.getElementById("edadValor");

edadRange.addEventListener("input", () => {

  edadValor.textContent = edadRange.value;

});


// 🔥 UBICACIÓN
const cordoba =
  document.getElementById("cordoba");

const otraUbicacionContainer =
  document.getElementById(
    "otraUbicacionContainer"
  );

cordoba.addEventListener("change", () => {

  if(cordoba.value === "no"){

    otraUbicacionContainer.style.display = "block";

  }else{

    otraUbicacionContainer.style.display = "none";

    document.getElementById(
      "ubicacion"
    ).value = "cordoba";

  }

});


// 🔥 STEPS
const steps =
  document.querySelectorAll(".step");

let current = 0;


// 🔥 MOSTRAR PASO
function mostrarPaso(index){

  // ocultar todos
  steps.forEach(step => {

    step.classList.remove("active");

  });

  // mostrar actual
  steps[index].classList.add("active");

  // ocultar login extra desde step 2
  if(index >= 1){

    extra.style.display = "none";
    titulo.textContent = "¡Bienvenido/a a Techie!";
    subtitulo.textContent =
    "Ahora vamos a configurar tu experiencia de aprendizaje";

  }else{

    extra.style.display = "block";
    titulo.textContent = "Registrarse";
    subtitulo.textContent =
    "Creá tu cuenta en Techie para comenzar a aprender";

  }

  // Si estamos en el paso de contraseña, ocultar nuevamente las contraseñas
  if (index === 1) {
    resetPasswordFields();
  }

}


// 🔥 BOTONES SIGUIENTE
document.querySelectorAll(".next")
.forEach(btn => {

  btn.addEventListener("click", async () => {

    const pasoActual = steps[current];

    const inputs =
      pasoActual.querySelectorAll(
        "input[required], select[required]"
      );

    let valido = true;

    // limpiar errores anteriores
    pasoActual
      .querySelectorAll(".mensaje-error-step")
      .forEach(e => e.remove());

    // validar campos vacíos
    inputs.forEach(input => {

      if(input.value.trim() === ""){

        input.classList.add("is-invalid");

        valido = false;

        const mensaje =
          document.createElement("div");

        mensaje.className =
          "mensaje-error-step";

        mensaje.innerHTML =
          "⚠️ Por favor completá este campo para continuar.";

        input.parentNode.appendChild(mensaje);

      }else{

        input.classList.remove("is-invalid");

      }

    });


    // 🔥 VALIDAR PASSWORDS
    if(current === 1){

      if(!validarPasswords()){

        valido = false;

      }

    }


    // 🔥 SI TODO OK
    if(valido){

      console.log(
        "Current:",
        current,
        "Total:",
        steps.length
      );

      const usuarioTempId =
        localStorage.getItem("usuarioTempId");

      let data = {

        usuarioTempId

      };


      // PASO 1
      if(current === 0){

        data = {

          ...data,

          paso: "nombre-email",

          nombre:
            document.querySelector(
              'input[name="nombre"]'
            ).value,

          email:
            document.querySelector(
              'input[name="email"]'
            ).value

        };

      }


      // PASO 2
      if(current === 1){

        data = {

          ...data,

          paso: "password",

          password:
            document.getElementById(
              "password"
            ).value

        };

      }


      // PASO 3
      if(current === 2){

        data = {

          ...data,

          paso: "edad",

          edad:
            document.getElementById(
              "edadRange"
            ).value

        };

      }


      // PASO 4
      if(current === 3){

        data = {

          ...data,

          paso: "accesibilidad",

          dificultad_visual:
            document.querySelector(
              '[name="dificultad_visual"]'
            ).value,

          font_size:
            document.getElementById(
              "font_size"
            ).value

        };

      }


      // 🔥 ÚLTIMO PASO
      if(current === steps.length - 1){

        const dataFinal = {

          usuarioTempId,

          paso: "ubicacion",

          cordoba:
            document.getElementById(
              "cordoba"
            ).value,

          ubicacion:
            document.querySelector(
              '[name="ubicacion"]'
            )?.value || null

        };

        try{

          // guardar último paso
          await fetch('/guardar-paso-registro', {

            method: 'POST',

            headers: {
              'Content-Type': 'application/json'
            },

            body: JSON.stringify(dataFinal)

          });

          console.log("Último paso guardado");


          // finalizar registro
          await fetch('/registro-completo', {

            method: 'POST',

            headers: {
              'Content-Type': 'application/json'
            },

            credentials: 'include',

            body: JSON.stringify({
              usuarioTempId
            })

          });

          console.log("Registro completo OK");


          // redirigir
          window.location.href = "/";

        }catch(error){

          console.error(
            "Error en registro:",
            error
          );

        }

        return;

      }


      // 🔥 GUARDAR PASOS INTERMEDIOS
      fetch('/guardar-paso-registro', {

        method: 'POST',

        headers: {
          'Content-Type': 'application/json'
        },

        body: JSON.stringify(data)

      })
      .then(res => res.text())
      .then(res => {

        console.log("Guardado:", res);

      });


      // avanzar
      current++;

      mostrarPaso(current);

    }

  });

});


// 🔥 BOTONES ATRÁS
document.querySelectorAll(".prev")
.forEach(btn => {

  btn.addEventListener("click", () => {

    current--;

    mostrarPaso(current);

  });

});


// 🔥 INICIAR
mostrarPaso(0);