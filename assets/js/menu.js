(function () {
  "use strict";

  var bottone = document.querySelector(".menu-btn");
  var menu = document.getElementById("menu-mobile");
  if (!bottone || !menu) return;

  function apri() {
    menu.classList.add("aperto");
    menu.setAttribute("aria-hidden", "false");
    bottone.setAttribute("aria-expanded", "true");
    bottone.setAttribute("aria-label", "Chiudi il menu");
    document.body.classList.add("menu-aperto");

    var primo = menu.querySelector("a");
    if (primo) primo.focus();
  }

  function chiudi() {
    menu.classList.remove("aperto");
    menu.setAttribute("aria-hidden", "true");
    bottone.setAttribute("aria-expanded", "false");
    bottone.setAttribute("aria-label", "Apri il menu");
    document.body.classList.remove("menu-aperto");
  }

  bottone.addEventListener("click", function () {
    if (menu.classList.contains("aperto")) {
      chiudi();
      bottone.focus();
    } else {
      apri();
    }
  });

  Array.prototype.forEach.call(menu.querySelectorAll("a"), function (link) {
    link.addEventListener("click", chiudi);
  });

  document.addEventListener("keydown", function (evento) {
    if (evento.key === "Escape" && menu.classList.contains("aperto")) {
      chiudi();
      bottone.focus();
    }
  });
})();
