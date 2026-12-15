(function () {
  "use strict";

  // Con JavaScript attivo la vista ingrandita la governiamo noi ([open]).
  // Senza JavaScript resta in piedi il ripiego CSS su :target (<noscript>).
  document.documentElement.classList.add("js");

  var visore = document.getElementById("figura-visore");
  var modelli = Array.prototype.slice.call(
    document.querySelectorAll("template.figura-modello")
  );
  if (!visore || !modelli.length) return;

  var scena = visore.querySelector(".figura-scena");
  var righeBox = visore.querySelector(".figura-righe");
  var puntiBox = visore.querySelector(".punti");
  var titolo = visore.querySelector("#figura-titolo");
  var chiudiLink = visore.querySelector(".figura-chiudi");

  var figure = modelli.map(function (tpl) {
    return {
      id: tpl.getAttribute("data-id") || "",
      nome: tpl.getAttribute("data-nome") || "",
      tpl: tpl,
      quante: tpl.content.querySelectorAll(".slide").length,
    };
  });
  var perId = {};
  figure.forEach(function (f, i) {
    perId[f.id] = i;
  });

  var TRATTI = {
    su: "M5 15l7-7 7 7",
    giu: "M5 9l7 7 7-7",
    sinistra: "M15 5l-7 7 7 7",
    destra: "M9 5l7 7-7 7",
  };

  // Sovrapposizione delle freccine di suggerimento (spostata sulla slide attiva).
  var overlay = document.createElement("div");
  overlay.className = "figura-suggerimenti";
  var frecceSug = {};
  [
    ["su", "personaggio-precedente", "Personaggio precedente"],
    ["giu", "personaggio-successivo", "Personaggio successivo"],
    ["sinistra", "slide-precedente", "Slide precedente"],
    ["destra", "slide-successiva", "Slide successiva"],
  ].forEach(function (voce) {
    var bottone = document.createElement("button");
    bottone.type = "button";
    bottone.className = "figura-suggerimento sug-" + voce[0];
    bottone.setAttribute("data-azione", voce[1]);
    bottone.setAttribute("aria-label", voce[2]);
    bottone.innerHTML =
      '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false">' +
      '<path d="' +
      TRATTI[voce[0]] +
      '" fill="none" stroke="currentColor" stroke-width="2.4" ' +
      'stroke-linecap="round" stroke-linejoin="round"/></svg>';
    bottone.hidden = true;
    overlay.appendChild(bottone);
    frecceSug[voce[0]] = bottone;
  });

  var bottoniPiede = {};
  Array.prototype.forEach.call(
    visore.querySelectorAll(".figura-piede [data-azione]"),
    function (bottone) {
      bottoniPiede[bottone.getAttribute("data-azione")] = bottone;
      bottone.addEventListener("click", function (evento) {
        evento.preventDefault();
        eseguiAzione(bottone.getAttribute("data-azione"), false);
      });
    }
  );

  overlay.addEventListener("click", function (evento) {
    var bottone = evento.target.closest
      ? evento.target.closest("button[data-azione]")
      : null;
    if (!bottone) return;
    evento.preventDefault();
    eseguiAzione(bottone.getAttribute("data-azione"), true);
  });

  var indice = -1;
  var slide = 0;
  var righe = {}; // chiave = indice personaggio: {el, pista, slides, img, attiva, pos}
  var animando = false;
  var trascinamento = null;
  var sopprimiClick = false;
  var timerSuggerimenti = null;
  var timerVicini = null;
  var timerAnimazione = null;
  var timerResize = null;
  var larghezza = 0;
  var altezza = 0;

  var riduciMovimento =
    window.matchMedia &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var DURATA = riduciMovimento ? 1 : 280;

  function adesso() {
    return window.performance && performance.now
      ? performance.now()
      : Date.now();
  }

  function senzaHash() {
    if (history.replaceState) {
      history.replaceState(null, "", location.pathname + location.search);
    } else {
      location.hash = "";
    }
  }

  function aggiornaHash(id) {
    if (history.replaceState) {
      history.replaceState(null, "", "#" + id);
    } else {
      location.hash = id;
    }
  }

  // ---------- righe / finestra di 3 personaggi ----------

  function creaRiga(i, attiva) {
    var clone = figure[i].tpl.content.cloneNode(true);
    var el = document.createElement("div");
    el.className = "figura-riga";
    var pista = document.createElement("div");
    pista.className = "figura-pista";

    Array.prototype.slice
      .call(clone.querySelectorAll(".slide"))
      .forEach(function (s) {
        pista.appendChild(s);
      });

    var img = Array.prototype.slice.call(pista.querySelectorAll("img"));
    // Dentro il visualizzatore carichiamo noi le immagini (anche quelle fuori
    // schermo delle righe vicine): niente lazy loading del browser.
    img.forEach(function (immagine) {
      immagine.setAttribute("loading", "eager");
    });
    if (!attiva) {
      // Le vicine non scaricano nulla finché non servono davvero.
      img.forEach(function (immagine) {
        var src = immagine.getAttribute("src");
        var srcset = immagine.getAttribute("srcset");
        if (src) immagine.setAttribute("data-src", src);
        if (srcset) immagine.setAttribute("data-srcset", srcset);
        immagine.removeAttribute("src");
        immagine.removeAttribute("srcset");
      });
    }

    el.appendChild(pista);
    righeBox.appendChild(el);
    righe[i] = {
      el: el,
      pista: pista,
      slides: Array.prototype.slice.call(pista.querySelectorAll(".slide")),
      img: img,
      attiva: !!attiva,
      pos: 0,
    };
  }

  function attivaRiga(i) {
    var riga = righe[i];
    if (!riga || riga.attiva) return;
    riga.img.forEach(function (immagine) {
      var src = immagine.getAttribute("data-src");
      var srcset = immagine.getAttribute("data-srcset");
      immagine.removeAttribute("data-src");
      immagine.removeAttribute("data-srcset");
      if (srcset) immagine.setAttribute("srcset", srcset);
      if (src) immagine.setAttribute("src", src);
    });
    riga.attiva = true;
  }

  function programmaVicini() {
    clearTimeout(timerVicini);
    timerVicini = setTimeout(function () {
      if (!visore.open) return;
      [indice - 1, indice + 1].forEach(function (i) {
        if (righe[i] && !righe[i].attiva) attivaRiga(i);
      });
    }, 120);
  }

  function sistemaFinestra() {
    var desiderate = [indice - 1, indice, indice + 1].filter(function (i) {
      return i >= 0 && i < figure.length;
    });

    Object.keys(righe).forEach(function (chiave) {
      var i = parseInt(chiave, 10);
      if (desiderate.indexOf(i) === -1) {
        righe[i].el.remove();
        delete righe[i];
      }
    });

    desiderate.forEach(function (i) {
      if (!righe[i]) creaRiga(i, i === indice);
      if (i === indice && !righe[i].attiva) attivaRiga(i);
      if (i !== indice) righe[i].pos = 0;
    });

    programmaVicini();
  }

  function svuotaRighe() {
    clearTimeout(timerVicini);
    Object.keys(righe).forEach(function (chiave) {
      righe[chiave].el.remove();
    });
    righe = {};
    righeBox.innerHTML = "";
  }

  function layout(offsetX, offsetY) {
    larghezza = scena.clientWidth || window.innerWidth || 1;
    altezza = scena.clientHeight || 1;
    var ox = offsetX || 0;
    var oy = offsetY || 0;
    Object.keys(righe).forEach(function (chiave) {
      var i = parseInt(chiave, 10);
      var riga = righe[i];
      var y = (i - indice) * altezza + oy;
      riga.el.style.transform = "translate3d(0," + y + "px,0)";
      var x = -riga.pos * larghezza;
      if (i === indice) x += ox;
      riga.pista.style.transform = "translate3d(" + x + "px,0,0)";
    });
  }

  // ---------- puntini, frecce, suggerimenti ----------

  function costruisciPunti() {
    puntiBox.innerHTML = "";
    var quante = figure[indice].quante;
    if (quante <= 1) return;
    for (var i = 0; i < quante; i++) {
      (function (pos) {
        var bottone = document.createElement("button");
        bottone.type = "button";
        bottone.setAttribute("aria-label", "Slide " + (pos + 1) + " di " + quante);
        bottone.addEventListener("click", function () {
          if (animando) return;
          animaColonna(pos, false);
        });
        puntiBox.appendChild(bottone);
      })(i);
    }
  }

  function aggiornaPunti() {
    Array.prototype.forEach.call(
      puntiBox.querySelectorAll("button"),
      function (bottone, i) {
        if (i === slide) bottone.setAttribute("aria-current", "true");
        else bottone.removeAttribute("aria-current");
      }
    );
  }

  function aggiornaFrecce() {
    var quante = figure[indice] ? figure[indice].quante : 1;
    if (bottoniPiede["personaggio-precedente"])
      bottoniPiede["personaggio-precedente"].disabled = indice <= 0;
    if (bottoniPiede["personaggio-successivo"])
      bottoniPiede["personaggio-successivo"].disabled =
        indice >= figure.length - 1;
    if (bottoniPiede["slide-precedente"])
      bottoniPiede["slide-precedente"].disabled = slide <= 0;
    if (bottoniPiede["slide-successiva"])
      bottoniPiede["slide-successiva"].disabled = slide >= quante - 1;
  }

  function aggiornaOverlay() {
    var riga = righe[indice];
    if (!riga || !riga.slides[slide]) return;
    var contenuto = riga.slides[slide].querySelector(".slide-contenuto");
    if (!contenuto) return;
    if (overlay.parentNode !== contenuto) contenuto.appendChild(overlay);

    var quante = figure[indice].quante;
    frecceSug.su.hidden = indice <= 0;
    frecceSug.giu.hidden = indice >= figure.length - 1;
    frecceSug.sinistra.hidden = slide <= 0;
    frecceSug.destra.hidden = slide >= quante - 1;
  }

  function aggiornaTutto(ricreaPunti) {
    if (!figure[indice]) return;
    titolo.textContent = figure[indice].nome;
    if (ricreaPunti) costruisciPunti();
    aggiornaPunti();
    aggiornaFrecce();
    aggiornaOverlay();
  }

  function mostraSuggerimenti() {
    if (!visore.open) return;
    clearTimeout(timerSuggerimenti);
    visore.classList.add("suggerimenti");
    timerSuggerimenti = setTimeout(function () {
      visore.classList.remove("suggerimenti");
    }, 1500);
  }

  function nascondiSuggerimenti() {
    clearTimeout(timerSuggerimenti);
    visore.classList.remove("suggerimenti");
  }

  // ---------- animazioni e navigazione ----------

  function animaRiga(nuovo, mostraDopo) {
    if (animando || !visore.open) return;
    var cambiato = nuovo !== indice;
    animando = true;
    if (cambiato) {
      if (!righe[nuovo]) creaRiga(nuovo, true);
      else attivaRiga(nuovo);
    }

    righeBox.classList.add("animando");
    // forza il calcolo dello stile di partenza prima di cambiare le transform
    void righeBox.offsetWidth;

    if (cambiato) {
      indice = nuovo;
      slide = 0;
      if (righe[indice]) righe[indice].pos = 0;
    }
    layout(0, 0);

    clearTimeout(timerAnimazione);
    timerAnimazione = setTimeout(function () {
      righeBox.classList.remove("animando");
      sistemaFinestra();
      layout(0, 0);
      aggiornaTutto(cambiato);
      if (cambiato) aggiornaHash(figure[indice].id);
      animando = false;
      if (mostraDopo) mostraSuggerimenti();
    }, DURATA);
  }

  function animaColonna(nuova, mostraDopo) {
    if (animando || !visore.open) return;
    var riga = righe[indice];
    if (!riga) return;
    animando = true;
    riga.pista.classList.add("animando");
    void riga.pista.offsetWidth;

    slide = nuova;
    riga.pos = nuova;
    layout(0, 0);

    clearTimeout(timerAnimazione);
    timerAnimazione = setTimeout(function () {
      riga.pista.classList.remove("animando");
      layout(0, 0);
      aggiornaTutto(false);
      animando = false;
      if (mostraDopo) mostraSuggerimenti();
    }, DURATA);
  }

  function eseguiAzione(azione, daSuggerimento) {
    if (!visore.open || animando) return;
    var quante = figure[indice] ? figure[indice].quante : 1;
    if (azione === "personaggio-precedente") {
      if (indice > 0) animaRiga(indice - 1, daSuggerimento);
    } else if (azione === "personaggio-successivo") {
      if (indice < figure.length - 1) animaRiga(indice + 1, daSuggerimento);
    } else if (azione === "slide-precedente") {
      if (slide > 0) animaColonna(slide - 1, daSuggerimento);
    } else if (azione === "slide-successiva") {
      if (slide < quante - 1) animaColonna(slide + 1, daSuggerimento);
    }
  }

  // ---------- apertura / chiusura ----------

  function apriIndice(i) {
    if (!figure[i]) return;
    clearTimeout(timerAnimazione);
    animando = false;
    trascinamento = null;
    sopprimiClick = false;

    indice = i;
    slide = 0;
    svuotaRighe();

    if (!visore.open) {
      if (typeof visore.showModal === "function") {
        visore.showModal();
      } else {
        visore.setAttribute("open", "");
      }
    }

    sistemaFinestra();
    if (righe[indice]) righe[indice].pos = 0;
    layout(0, 0);
    aggiornaTutto(true);
    mostraSuggerimenti();
  }

  function chiudi() {
    if (!visore.open) return;
    visore.close();
  }

  visore.addEventListener("close", function () {
    var id = figure[indice] ? figure[indice].id : "";
    if (id && location.hash === "#" + id) senzaHash();
    clearTimeout(timerAnimazione);
    nascondiSuggerimenti();
    svuotaRighe();
    animando = false;
    trascinamento = null;
    sopprimiClick = false;
    indice = -1;
    slide = 0;
    if (id) {
      var card = document.querySelector('.album a[href="#' + id + '"]');
      if (card && typeof card.focus === "function") {
        try {
          card.focus({ preventScroll: true });
        } catch (err) {
          card.focus();
        }
      }
    }
  });

  if (chiudiLink) {
    chiudiLink.addEventListener("click", function (evento) {
      evento.preventDefault();
      chiudi();
    });
  }

  visore.addEventListener("click", function (evento) {
    if (evento.target === visore) {
      chiudi();
      return;
    }
    if (
      evento.target.classList &&
      evento.target.classList.contains("figura-barra")
    ) {
      chiudi();
    }
  });

  // Un trascinamento non deve mai diventare un clic (link, frecce, ecc.).
  scena.addEventListener(
    "click",
    function (evento) {
      if (!sopprimiClick) return;
      sopprimiClick = false;
      evento.preventDefault();
      evento.stopPropagation();
    },
    true
  );

  // tap sul contenuto = suggerimenti; tap sul nero attorno = chiudi
  scena.addEventListener("click", function (evento) {
    if (evento.target.closest && evento.target.closest("a, button")) return;
    if (
      evento.target.closest &&
      evento.target.closest(".slide-contenuto, .pannello")
    ) {
      mostraSuggerimenti();
      return;
    }
    chiudi();
  });

  // ---------- gesti: trascinamento touch e mouse ----------

  function resist(valore, limite) {
    if (!limite) return 0;
    return limite * Math.tanh((valore * 0.55) / limite);
  }

  scena.addEventListener("dragstart", function (evento) {
    evento.preventDefault();
  });

  scena.addEventListener("pointerdown", function (evento) {
    if (!visore.open || animando || trascinamento) return;
    if (evento.pointerType === "mouse" && evento.button !== 0) return;
    if (evento.isPrimary === false) return;

    sopprimiClick = false;

    var pannello =
      evento.target.closest && evento.target.closest(".pannello");
    var scrollabile =
      pannello && pannello.scrollHeight > pannello.clientHeight + 1;

    trascinamento = {
      id: evento.pointerId,
      x0: evento.clientX,
      y0: evento.clientY,
      ultimoX: evento.clientX,
      ultimoY: evento.clientY,
      ultimoT: adesso(),
      vx: 0,
      vy: 0,
      asse: null,
      dx: 0,
      rawY: 0,
      offsetX: 0,
      offsetY: 0,
      pannello: scrollabile ? pannello : null,
      catturato: false,
    };
  });

  window.addEventListener(
    "pointermove",
    function (evento) {
      var s = trascinamento;
      if (!s || evento.pointerId !== s.id) return;

      var t = adesso();
      var dxTot = evento.clientX - s.x0;
      var dyTot = evento.clientY - s.y0;

      if (!s.asse) {
        if (Math.max(Math.abs(dxTot), Math.abs(dyTot)) < 8) return;
        s.asse =
          Math.abs(dxTot) >= Math.abs(dyTot) ? "x" : "y";
        if (s.asse === "y") {
          attivaRiga(indice - 1);
          attivaRiga(indice + 1);
        }
        nascondiSuggerimenti();
        sopprimiClick = true;
        try {
          scena.setPointerCapture(evento.pointerId);
          s.catturato = true;
        } catch (err) {}
      }

      if (evento.cancelable) evento.preventDefault();

      var dxEvento = evento.clientX - s.ultimoX;
      var dyEvento = evento.clientY - s.ultimoY;
      var dt = t - s.ultimoT;
      if (dt > 0) {
        var vxIst = dxEvento / dt;
        var vyIst = dyEvento / dt;
        s.vx = s.vx * 0.4 + vxIst * 0.6;
        s.vy = s.vy * 0.4 + vyIst * 0.6;
      }
      s.ultimoX = evento.clientX;
      s.ultimoY = evento.clientY;
      s.ultimoT = t;

      if (s.asse === "x") {
        var quante = figure[indice].quante;
        var dx = dxTot;
        s.dx = dx;
        var offset = dx;
        if (dx > 0) {
          if (slide === 0) {
            offset = resist(dx, larghezza * 0.35);
          } else if (dx > larghezza) {
            offset = larghezza + resist(dx - larghezza, larghezza * 0.25);
          }
        } else if (dx < 0) {
          if (slide === quante - 1) {
            offset = resist(dx, larghezza * 0.35);
          } else if (dx < -larghezza) {
            offset = -larghezza + resist(dx + larghezza, larghezza * 0.25);
          }
        }
        s.offsetX = offset;
        layout(offset, 0);
        return;
      }

      // asse verticale: prima scorre il pannello (se lungo), poi la riga
      var resto = dyEvento;
      var pan = s.pannello;
      if (pan) {
        var massimo = pan.scrollHeight - pan.clientHeight;
        if (resto < 0) {
          var disponibile = Math.max(0, massimo - pan.scrollTop);
          var usato = Math.min(-resto, disponibile);
          pan.scrollTop += usato;
          resto += usato;
        } else if (resto > 0) {
          var usato2 = Math.min(resto, pan.scrollTop);
          pan.scrollTop -= usato2;
          resto -= usato2;
        }
      }

      s.rawY += resto;
      var oy = s.rawY;
      if (oy > 0) {
        if (indice === 0) {
          oy = resist(oy, altezza * 0.35);
        } else if (oy > altezza) {
          oy = altezza + resist(oy - altezza, altezza * 0.25);
        }
      } else if (oy < 0) {
        if (indice === figure.length - 1) {
          oy = resist(oy, altezza * 0.35);
        } else if (oy < -altezza) {
          oy = -altezza + resist(oy + altezza, altezza * 0.25);
        }
      }
      s.offsetY = oy;
      layout(0, oy);
    },
    { passive: false }
  );

  function concludiTrascinamento(evento) {
    var s = trascinamento;
    if (!s) return;
    if (evento && evento.pointerId !== s.id) return;
    trascinamento = null;

    if (s.catturato) {
      try {
        scena.releasePointerCapture(s.id);
      } catch (err) {}
    }

    if (!s.asse) return;

    if (sopprimiClick) {
      setTimeout(function () {
        sopprimiClick = false;
      }, 80);
    }

    var t = adesso();
    var fermo = t - s.ultimoT > 100;
    var vx = fermo ? 0 : s.vx;
    var vy = fermo ? 0 : s.vy;

    if (s.asse === "x") {
      var quante = figure[indice].quante;
      var sogliaX = Math.min(larghezza * 0.25, 120);
      var destinazione = slide;
      if (
        (s.dx < -sogliaX || (vx < -0.45 && s.dx < -24)) &&
        slide < quante - 1
      ) {
        destinazione = slide + 1;
      } else if (
        (s.dx > sogliaX || (vx > 0.45 && s.dx > 24)) &&
        slide > 0
      ) {
        destinazione = slide - 1;
      }
      animaColonna(destinazione, false);
      return;
    }

    var sogliaY = Math.min(altezza * 0.25, 130);
    var destY = indice;
    if (
      (s.offsetY < -sogliaY || (vy < -0.45 && s.offsetY < -24)) &&
      indice < figure.length - 1
    ) {
      destY = indice + 1;
    } else if (
      (s.offsetY > sogliaY || (vy > 0.45 && s.offsetY > 24)) &&
      indice > 0
    ) {
      destY = indice - 1;
    }
    animaRiga(destY, false);
  }

  window.addEventListener("pointerup", concludiTrascinamento);
  window.addEventListener("pointercancel", concludiTrascinamento);

  // ---------- tastiera ----------

  document.addEventListener("keydown", function (evento) {
    if (!visore.open) return;
    var tasto = evento.key;
    if (
      tasto !== "ArrowLeft" &&
      tasto !== "ArrowRight" &&
      tasto !== "ArrowUp" &&
      tasto !== "ArrowDown"
    ) {
      return;
    }
    evento.preventDefault();
    if (tasto === "ArrowLeft") eseguiAzione("slide-precedente", false);
    else if (tasto === "ArrowRight") eseguiAzione("slide-successiva", false);
    else if (tasto === "ArrowUp") eseguiAzione("personaggio-precedente", false);
    else if (tasto === "ArrowDown")
      eseguiAzione("personaggio-successivo", false);
  });

  // ---------- ridimensionamento ----------

  window.addEventListener("resize", function () {
    if (!visore.open) return;
    clearTimeout(timerResize);
    timerResize = setTimeout(function () {
      if (!visore.open || animando || trascinamento) return;
      layout(0, 0);
    }, 80);
  });

  // ---------- collegamenti dall'album e hash ----------

  function daHash() {
    var id = location.hash ? location.hash.slice(1) : "";
    if (id && perId.hasOwnProperty(id)) {
      var i = perId[id];
      if (!visore.open || indice !== i) apriIndice(i);
      return;
    }
    if (visore.open) visore.close();
  }

  Array.prototype.forEach.call(
    document.querySelectorAll(".album a"),
    function (link) {
      link.addEventListener("click", function (evento) {
        if (evento.metaKey || evento.ctrlKey || evento.shiftKey || evento.altKey) {
          return;
        }
        if (evento.button) return;
        var id = (link.getAttribute("href") || "").slice(1);
        if (!perId.hasOwnProperty(id)) return;
        evento.preventDefault();
        if (location.hash === "#" + id) {
          apriIndice(perId[id]);
        } else {
          location.hash = id;
        }
      });
    }
  );

  window.addEventListener("hashchange", daHash);

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", daHash);
  } else {
    daHash();
  }
})();
