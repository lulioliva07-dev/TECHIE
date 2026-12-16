const chatHistory = document.getElementById("chatHistory");
const userInput = document.getElementById("userInput");
const sendBtn = document.getElementById("sendBtn");
const voiceBtn = document.getElementById("voiceBtn");

const conversationHistory = [];

function appendMessage(text, role) {
  const div = document.createElement("div");
  div.classList.add("message", role);
  div.textContent = text;
  chatHistory.appendChild(div);
  chatHistory.scrollTop = chatHistory.scrollHeight;
}

function speakText(text) {
  window.speechSynthesis.cancel();

  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = "es-AR";
  utterance.rate = 1;
  utterance.pitch = 1;

  window.speechSynthesis.speak(utterance);
}

async function sendMessage(customText = null) {
  const text = customText ? customText.trim() : userInput.value.trim();
  if (!text) return;

  appendMessage(text, "user");

  conversationHistory.push({
    role: "user",
    text: text
  });

  userInput.value = "";

  // 👉 Crear mensaje "Escribiendo..."
  const loading = document.createElement("div");
  loading.classList.add("message", "assistant");
  loading.textContent = "Escribiendo...";
  chatHistory.appendChild(loading);
  chatHistory.scrollTop = chatHistory.scrollHeight;

  try {
    const response = await fetch("/api/assistant", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        message: text,
        history: conversationHistory
      })
    });

    const data = await response.json();

    // 👉 Eliminar "Escribiendo..."
    chatHistory.removeChild(loading);

    appendMessage(data.reply, "assistant");

    conversationHistory.push({
      role: "assistant",
      text: data.reply
    });

    speakText(data.reply);

  } catch (error) {
    console.error(error);

    // 👉 También eliminar si hay error
    chatHistory.removeChild(loading);

    appendMessage("Ocurrió un error al conectar con el assistant.", "assistant");
  }
}

 

sendBtn.addEventListener("click", () => {
  sendMessage();
});

userInput.addEventListener("keypress", (e) => {
  if (e.key === "Enter") {
    sendMessage();
  }
});

const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;

if (SpeechRecognition) {
  const recognition = new SpeechRecognition();
  recognition.lang = "es-AR";
  recognition.continuous = false;
  recognition.interimResults = false;

  voiceBtn.addEventListener("click", () => {
    recognition.start();
  });

  recognition.onstart = () => {
    voiceBtn.textContent = "🎙️";
  };

  recognition.onresult = (event) => {
    const transcript = event.results[0][0].transcript;
    userInput.value = transcript;
    sendMessage(transcript);
  };

  recognition.onend = () => {
    voiceBtn.textContent = "🎤";
  };

  recognition.onerror = (event) => {
    console.error("Error de reconocimiento:", event.error);
    voiceBtn.textContent = "🎤";
  };
} else {
  voiceBtn.disabled = true;
  voiceBtn.textContent = "No compatible";
}


/***************************/


document.addEventListener("DOMContentLoaded", () => {
  const toggleBtn = document.querySelector(".toggle-btn");
  const chatBox = document.querySelector(".chat-box");

  if (!toggleBtn || !chatBox) {
    console.error("No se encontró el botón o el chat");
    return;
  }

toggleBtn.addEventListener("click", () => {
  chatBox.classList.toggle("activo");

  if (chatBox.classList.contains("activo")) {
    chatBox.style.display = "block";
    toggleBtn.textContent = "×";
  } else {
    chatBox.style.display = "none";
    toggleBtn.textContent = "💬";
  }
});
});

// Funcion de scroll
function scrollAlFinal() {
  const chatHistory = document.getElementById("chatHistory");

  setTimeout(() => {
    chatHistory.scrollTo({
      top: chatHistory.scrollHeight,
      behavior: "smooth"
    });
  }, 50);
}


