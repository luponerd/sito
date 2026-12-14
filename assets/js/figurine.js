(function () {
  "use strict";

  // Con JavaScript attivo la vista ingrandita la governiamo noi ([open]).
  // Senza JavaScript resta in piedi il ripiego CSS su :target.
  document.documentElement.classList.add("js");

  var figurine = Array.prototype.slice.call(
    document.querySelectorAll("dialog.figura")
  );
  if (!figurine.length) return;

  var perId = {};
  figurine.forEach(function (figurina) {
    perId[figurina.id] = figurina;
  });

  function senzaHash() {
    if (history.replaceState) {
      history.replaceState(null, "", location.pathname + location.search);
    } else {
      location.hash = "";
    }
  }

  function chiudi(figurina) {
    if (location.hash === "#" + figurina.id) senzaHash();
    if (figurina.open) figurina.close();
  }

  function aggiornaPunti(figurina) {
    var pista = figurina.querySelector(".figura-pista");
    var punti = figurina.querySelectorAll(".punti button");
    if (!pista || !punti.length) return;
    var indice = Math.round(pista.scrollLeft / (pista.clientWidth || 1));
    Array.prototype.forEach.call(punti, function (bottone, i) {
      if (i === indice) {
        bottone.setAttribute("aria-current", "true");
      } else {
        bottone.removeAttribute("aria-current");
      }
    });
  }

  function apri(figurina) {
    if (figurina.open) return;

    figurine.forEach(function (altra) {
      if (altra !== figurina && altra.open) altra.close();
    });

    if (typeof figurina.showModal === "function") {
      figurina.showModal();
    } else {
      figurina.setAttribute("open", "");
    }

    var pista = figurina.querySelector(".figura-pista");
    if (pista) pista.scrollLeft = 0;
    aggiornaPunti(figurina);
  }

  function daHash() {
    var id = location.hash ? location.hash.slice(1) : "";
    if (id && perId[id]) {
      apri(perId[id]);
      return;
    }
    figurine.forEach(function (figurina) {
      if (figurina.open) figurina.close();
    });
  }

  figurine.forEach(function (figurina) {
    figurina.addEventListener("close", function () {
      if (location.hash === "#" + figurina.id) senzaHash();
      aggiornaPunti(figurina);
    });

    // clic sullo sfondo nero (fuori dalle slide) = chiudi
    figurina.addEventListener("click", function (evento) {
      if (evento.target === figurina) chiudi(figurina);
    });

    var chiudiLink = figurina.querySelector(".figura-chiudi");
    if (chiudiLink) {
      chiudiLink.addEventListener("click", function (evento) {
        evento.preventDefault();
        chiudi(figurina);
        var card = document.querySelector('.album a[href="#' + figurina.id + '"]');
        if (card) card.focus();
      });
    }

    var pista = figurina.querySelector(".figura-pista");
    if (!pista) return;

    var inSospeso = false;
    pista.addEventListener("scroll", function () {
      if (inSospeso) return;
      inSospeso = true;
      window.requestAnimationFrame(function () {
        inSospeso = false;
        aggiornaPunti(figurina);
      });
    });

    Array.prototype.forEach.call(
      figurina.querySelectorAll(".punti button"),
      function (bottone, indice) {
        bottone.addEventListener("click", function () {
          pista.scrollTo({
            left: indice * pista.clientWidth,
            behavior: "smooth",
          });
        });
      }
    );
  });

  Array.prototype.forEach.call(
    document.querySelectorAll(".album a"),
    function (link) {
      link.addEventListener("click", function (evento) {
        if (evento.metaKey || evento.ctrlKey || evento.shiftKey || evento.altKey) {
          return;
        }
        if (evento.button) return;
        var id = (link.getAttribute("href") || "").slice(1);
        if (!perId[id]) return;
        evento.preventDefault();
        if (location.hash === "#" + id) {
          apri(perId[id]);
        } else {
          location.hash = id;
        }
      });
    }
  );

  document.addEventListener("keydown", function (evento) {
    if (evento.key !== "ArrowLeft" && evento.key !== "ArrowRight") return;
    var aperta = null;
    figurine.forEach(function (figurina) {
      if (figurina.open) aperta = figurina;
    });
    if (!aperta) return;

    var link = aperta.querySelector(
      evento.key === "ArrowLeft" ? ".figura-indietro" : ".figura-avanti"
    );
    if (!link) return;

    evento.preventDefault();
    location.hash = (link.getAttribute("href") || "").slice(1);
  });

  window.addEventListener("hashchange", daHash);

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", daHash);
  } else {
    daHash();
  }
})();
